// Effets du moteur de règles : construit l'entrée depuis la base, applique les actions,
// suit les arrosages et lance les tâches périodiques (hors ligne, règles, purge RGPD).
import { randomUUID } from 'node:crypto';

import type { Config } from '../config.ts';
import { db, journal, now } from '../db.ts';
import { evaluate, MAX_PUMP_MIN, ruleParams, wateringDecision, type Action, type EngineInput, type RuleId } from '../rules/engine.ts';
import type { Capability, Device } from '../schemas.ts';
import type { AlertInput } from '../rules/alerts.ts';
import { alertWateringDone, checkAlerts } from './alert-monitor.ts';
import { createAlert } from './alerts.ts';
import { runCustomRules } from './custom-rules.ts';
import { commandPending, pendingStarts, sendDeviceCommand, stopRequests } from './commands.ts';
import { broadcastTerminalStatus, devicesOfTerminal, findPump, findSoilProbe, isOn, numeric } from './devices.ts';
import { parseJson } from './json.ts';
import { keepAlive } from './realtime.ts';
import { gardenPosition, getWeather } from './weather.ts';

const OFFLINE_AFTER_MS = 90_000;
const TICK_MS = 5_000;

type RunRow = { id: string; mode: 'auto' | 'manual'; started_at: string; planned_stop_at: string | null };
type Pump = { device: Device; capability: Capability };

const openRun = (deviceId: string) =>
  db.prepare('SELECT id, mode, started_at, planned_stop_at FROM waterings WHERE device_id = ? AND ended_at IS NULL').get(deviceId) as
    | RunRow
    | undefined;
const latest = (...dates: (string | Date | null | undefined)[]) => {
  const times = dates.filter((d) => d != null).map((d) => new Date(d).getTime());
  return times.length ? new Date(Math.max(...times)) : null;
};

/** Règles actives, avec leurs paramètres validés (une règle mal configurée en base est ignorée). */
export function loadRules(): EngineInput['rules'] {
  const rules: Record<RuleId, unknown> = { smart_watering: null, pump_safety: null };
  for (const row of db.prepare('SELECT id, enabled, params FROM rules').all() as { id: RuleId; enabled: number; params: string }[]) {
    if (!row.enabled || !(row.id in ruleParams)) continue;
    const parsed = ruleParams[row.id].safeParse(parseJson(row.params));
    if (parsed.success) rules[row.id] = parsed.data;
    else journal('rule.invalid', `Paramètres invalides pour la règle ${row.id} : règle ignorée.`);
  }
  return rules as EngineInput['rules'];
}

export function createAutomation(config: Config) {
  const lowPowerSince = new Map<string, Date>(); // deviceId → début de la puissance anormalement basse
  const lastAutoAttempt = new Map<string, Date>(); // terminalId → dernier arrosage auto demandé

  /** Synchrone (la météo est lue avant) : deux évaluations ne peuvent pas s'entrelacer et doubler une commande. */
  function buildInput(terminalId: string, rainMm: number | null): { input: EngineInput; pump: Pump | undefined } {
    const devices = devicesOfTerminal(terminalId);
    const probe = findSoilProbe(devices);
    const pump = findPump(devices);
    const run = pump && openRun(pump.device.id);
    const lastRun = db.prepare('SELECT MAX(started_at) AS at FROM waterings WHERE terminal_id = ?').get(terminalId) as { at: string | null };
    const input: EngineInput = {
      now: new Date(),
      rules: loadRules(),
      soilMoisture: numeric(probe, 'soil_moisture'),
      rainMm,
      lastWateringAt: latest(lastRun.at, lastAutoAttempt.get(terminalId)),
      pump: pump
        ? {
            online: pump.device.online,
            on: isOn(pump.capability, pump.device.state[pump.capability.name]),
            power: numeric(pump.device, 'power'),
            lowPowerSince: lowPowerSince.get(pump.device.id) ?? null,
            commandPending: commandPending(pump.device.id),
            run: run
              ? { mode: run.mode, startedAt: new Date(run.started_at), plannedStopAt: latest(run.planned_stop_at) }
              : null,
          }
        : null,
    };
    return { input, pump };
  }

  function apply(terminalId: string, actions: Action[], pump: Pump | undefined) {
    let startFailed = false;
    for (const action of actions) {
      if (action.type === 'alert') {
        // Pas d'alerte « arrosage lancé » si la commande n'est pas partie.
        if (!(startFailed && action.ruleId === 'smart_watering')) createAlert(terminalId, action.ruleId, action.kind, action.title, action.message);
        continue;
      }
      if (!pump) continue;
      const { device, capability } = pump;
      const { ieee } = db.prepare('SELECT ieee FROM devices WHERE id = ?').get(device.id) as { ieee: string };
      // Une tentative compte comme un arrosage pour la règle des 24 h : mieux vaut sous-arroser qu'inonder.
      if (action.on) lastAutoAttempt.set(terminalId, new Date());
      try {
        const value = action.on ? (capability.valueOn ?? true) : (capability.valueOff ?? false);
        sendDeviceCommand(device, ieee, capability.name, value, action.on ? { mode: 'auto', durationMin: action.durationMin ?? null } : undefined);
      } catch (error) {
        startFailed = action.on;
        journal('rule.error', `Commande automatique impossible : ${(error as Error).message}`, terminalId);
      }
    }
  }

  const rain = async (terminalId: string) =>
    loadRules().smart_watering ? ((await getWeather(gardenPosition(terminalId, config)))?.rainMm ?? null) : null;

  async function evaluateTerminal(terminalId: string) {
    const rainMm = await rain(terminalId);
    const { input, pump } = buildInput(terminalId, rainMm);
    apply(terminalId, evaluate(input), pump);
  }

  /** Pompe encore allumée après un arrêt demandé, l'heure prévue ou la durée maximale. */
  function pumpStuck(terminalId: string): AlertInput['pumpStuck'] {
    const pump = findPump(devicesOfTerminal(terminalId));
    // Dernier état connu, même si la prise est hors ligne : c'est justement le cas dangereux.
    const state = pump?.device.state[pump.capability.name];
    if (!pump || state === undefined || state === null) return { active: null };
    if (!isOn(pump.capability, state)) return { active: false };
    const run = openRun(pump.device.id);
    const due = [stopRequests.get(pump.device.id)?.getTime()];
    if (run) due.push(Date.parse(run.started_at) + MAX_PUMP_MIN * 60_000, run.planned_stop_at ? Date.parse(run.planned_stop_at) : undefined);
    const past = due.filter((t) => t !== undefined && t <= Date.now()) as number[];
    // Allumée sans retard connu (ex. demande perdue au redémarrage de l'API) : surtout ne pas annoncer un arrêt.
    return past.length ? { active: true, since: new Date(Math.min(...past)) } : { active: null };
  }

  async function monitorTerminal(terminalId: string) {
    const rainMm = await rain(terminalId);
    const decision = wateringDecision(buildInput(terminalId, rainMm).input);
    checkAlerts(terminalId, { rainPostponed: decision.rain ? decision.reason : null, pumpStuck: pumpStuck(terminalId) });
  }

  /** Décision affichée dans GET /garden/summary. */
  async function nextWatering(terminalId: string) {
    const rainMm = await rain(terminalId);
    return wateringDecision(buildInput(terminalId, rainMm).input);
  }

  /** Après de nouveaux états : ouvre/ferme l'arrosage en cours et suit la puissance de la pompe. */
  function trackPump(terminalId: string, changed: { device: Device; ts: string }[]) {
    const pump = findPump(devicesOfTerminal(terminalId));
    for (const { device, ts } of changed) {
      if (device.id !== pump?.device.id) continue;
      const on = isOn(pump.capability, device.state[pump.capability.name]);
      const run = openRun(device.id);
      const safety = loadRules().pump_safety;
      // Arrêt confirmé, ou nouvel allumage : l'ancienne demande d'arrêt ne compte plus.
      if (!on || !run) stopRequests.delete(device.id);
      if (on && !run) {
        const start = pendingStarts.get(device.id); // sinon : allumée à la main sur la prise
        pendingStarts.delete(device.id);
        const plannedStop = start?.durationMin ? new Date(Date.parse(ts) + start.durationMin * 60_000).toISOString() : null;
        db.prepare('INSERT INTO waterings (id, terminal_id, device_id, mode, started_at, planned_stop_at) VALUES (?, ?, ?, ?, ?, ?)').run(
          randomUUID(),
          terminalId,
          device.id,
          start?.mode ?? 'manual',
          ts,
          plannedStop,
        );
        journal('watering.start', `Arrosage ${start?.mode === 'auto' ? 'automatique' : 'manuel'} démarré`, terminalId, device.id);
      } else if (!on && run) {
        const minutes = Math.max(0, (Date.parse(ts) - Date.parse(run.started_at)) / 60_000);
        // Eau estimée = durée × débit de la pompe (pas de débitmètre).
        const liters = Math.round(minutes * config.PUMP_FLOW_L_PER_MIN * 10) / 10;
        db.prepare('UPDATE waterings SET ended_at = ?, duration_min = ?, water_liters = ? WHERE id = ?').run(
          ts,
          Math.max(1, Math.round(minutes)),
          liters,
          run.id,
        );
        journal('watering.end', `Arrosage terminé : ${minutes.toFixed(1)} min, ${liters} L estimés`, terminalId, device.id);
        // Pompe à sec : rien n'a été arrosé, l'alerte « Pompe coupée » suffit. Un bref 0 W juste avant l'arrêt est normal.
        const low = lowPowerSince.get(device.id);
        if (!low || !safety || Date.now() - low.getTime() < safety.seconds * 1000) alertWateringDone(terminalId, ts, minutes, liters);
      }
      const minPower = safety?.minPowerW;
      const power = device.state.power;
      if (on && minPower !== undefined && typeof power === 'number' && power < minPower) {
        if (!lowPowerSince.has(device.id)) lowPowerSince.set(device.id, new Date());
      } else lowPowerSince.delete(device.id);
    }
  }

  /** Terminal sans battement de cœur depuis 90 s : hors ligne, ainsi que ses appareils. */
  function markOfflineTerminals() {
    const limit = new Date(Date.now() - OFFLINE_AFTER_MS).toISOString();
    const stale = db.prepare('SELECT id FROM terminals WHERE online = 1 AND (last_heartbeat IS NULL OR last_heartbeat < ?)').all(limit) as {
      id: string;
    }[];
    for (const { id } of stale) {
      db.prepare('UPDATE terminals SET online = 0 WHERE id = ?').run(id);
      journal('terminal.offline', 'Terminal hors ligne (plus de battement de cœur)', id);
      broadcastTerminalStatus(id);
    }
  }

  /** RGPD : mesures, journal, alertes et arrosages terminés ne sont gardés que RETENTION_DAYS jours. */
  function purge() {
    const limit = new Date(Date.now() - config.RETENTION_DAYS * 86_400_000).toISOString();
    const { changes } = db.prepare('DELETE FROM measurements WHERE ts < ?').run(limit);
    db.prepare('DELETE FROM journal WHERE ts < ?').run(limit);
    db.prepare('DELETE FROM alerts WHERE created_at < ?').run(limit);
    db.prepare('DELETE FROM waterings WHERE ended_at < ?').run(limit); // un arrosage en cours (ended_at vide) est gardé
    db.prepare('DELETE FROM revoked_tokens WHERE expires_at < ?').run(now());
    if (changes) journal('purge', `${changes} mesures de plus de ${config.RETENTION_DAYS} jours supprimées`);
  }

  async function tick() {
    markOfflineTerminals();
    for (const { id } of db.prepare('SELECT id FROM terminals WHERE online = 1').all() as { id: string }[]) {
      await evaluateTerminal(id).catch((error: Error) => journal('rule.error', error.message, id));
    }
    // Les alertes concernent aussi les terminaux hors ligne.
    for (const { id } of db.prepare('SELECT id FROM terminals').all() as { id: string }[]) {
      await monitorTerminal(id).catch((error: Error) => journal('alert.error', error.message, id));
      try {
        runCustomRules(id); // durées (« depuis 10 min ») et plages horaires
      } catch (error) {
        journal('rule.error', (error as Error).message, id);
      }
    }
  }

  function start() {
    purge();
    const timers = [
      // Le tick fait aussi l'arrêt programmé (durationMin) : il survit à un redémarrage de l'API.
      setInterval(() => void tick(), TICK_MS),
      setInterval(keepAlive, 30_000),
      setInterval(purge, 86_400_000),
    ];
    return () => timers.forEach(clearInterval);
  }

  return { evaluateTerminal, nextWatering, trackPump, purge, start };
}

export type Automation = ReturnType<typeof createAutomation>;
