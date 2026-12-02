// Règles du back-office : lecture, vérification à l'enregistrement, déclenchement.
import { httpError } from '../auth.ts';
import { db, journal } from '../db.ts';
import { initialState, step, type AlertState } from '../rules/alerts.ts';
import { customRuleBody, matches, type CustomRule } from '../rules/custom.ts';
import type { Device } from '../schemas.ts';
import { createAlert } from './alerts.ts';
import { commandPending, sendDeviceCommand } from './commands.ts';
import { devicesOfTerminal, findDevice, findPump, isOn, isValidValue } from './devices.ts';
import { parseJson } from './json.ts';

const FRESH_MS = 3 * 3_600_000; // une mesure numérique plus ancienne ne décrit plus la situation actuelle
const SNAPSHOT_MS = 60_000; // un événement plus ancien (rejoué après une coupure) ne déclenche rien après coup

export type StoredRule = CustomRule & { id: string };
type Row = { id: string; definition: string };

function toRule(row: Row): StoredRule | null {
  const parsed = customRuleBody.safeParse(parseJson(row.definition));
  return parsed.success ? { id: row.id, ...parsed.data } : null;
}

export function listCustomRules(): StoredRule[] {
  return (db.prepare('SELECT id, definition FROM custom_rules ORDER BY created_at').all() as Row[]).map(toRule).filter((r) => r !== null);
}

/** Refuse une règle qui ne correspond pas aux vrais appareils (400). */
export function checkCustomRule(rule: CustomRule) {
  const device = findDevice(rule.when.deviceId);
  const cap = device?.capabilities.find((c) => c.name === rule.when.capability);
  if (!device || !cap || cap.access === 'write') throw httpError(400, 'Choisissez un capteur actif et une de ses mesures.');
  const { operator, value } = rule.when;
  const comparable = operator === 'lt' || operator === 'gt' ? cap.type === 'numeric' : true;
  if (!comparable || !isValidValue(cap, value)) throw httpError(400, 'La valeur choisie ne correspond pas à cette mesure.');
  // Seule la prise suivie par les sécurités (durée maximale, marche à sec, arrêt programmé) peut être pilotée.
  if (rule.pump && !findPump(devicesOfTerminal(device.terminalId))) throw httpError(400, 'Aucune pompe n’est associée au Raspberry de ce capteur.');
}

const stateKey = (id: string) => `custom:${id}`;

/** Après une modification, la règle repart de zéro. */
export function resetCustomRule(id: string) {
  db.prepare('DELETE FROM alert_states WHERE key = ?').run(stateKey(id));
}

/** Commande la pompe. Renvoie la raison si rien n'a été envoyé, sinon null. */
function runPump(terminalId: string, action: NonNullable<CustomRule['pump']>): string | null {
  const pump = findPump(devicesOfTerminal(terminalId));
  if (!pump) return 'aucune pompe trouvée';
  const { device, capability } = pump;
  if (action.on) {
    if (!device.online) return 'la prise est hors ligne';
    if (isOn(capability, device.state[capability.name])) return 'la pompe est déjà allumée';
    if (commandPending(device.id)) return 'une autre commande est en cours';
  }
  const { ieee } = db.prepare('SELECT ieee FROM devices WHERE id = ?').get(device.id) as { ieee: string };
  try {
    if (action.on) sendDeviceCommand(device, ieee, capability.name, capability.valueOn ?? true, { mode: 'auto', durationMin: action.durationMin });
    else sendDeviceCommand(device, ieee, capability.name, capability.valueOff ?? false); // un arrêt est toujours tenté
    return null;
  } catch (error) {
    return (error as Error).message;
  }
}

function trigger(terminalId: string, rule: StoredRule) {
  journal('rule.triggered', `Règle déclenchée : ${rule.name}`, terminalId, rule.when.deviceId);
  const failure = rule.pump ? runPump(terminalId, rule.pump) : null;
  if (failure) journal('rule.error', `${rule.name} : commande de la pompe non envoyée (${failure})`, terminalId, rule.when.deviceId);
  // Une commande non envoyée est toujours signalée, même si la règle ne prévoit pas de notification.
  const text = [rule.message, failure && `Commande de la pompe non envoyée : ${failure}.`].filter(Boolean).join(' ');
  // Le délai entre deux déclenchements est déjà géré par la règle.
  if (text) createAlert(terminalId, stateKey(rule.id), failure ? 'warning' : 'info', rule.name, text, { dedupe: false });
}

/**
 * Vérifie les règles d'un terminal. `snapshot` = état d'un appareil juste après un événement :
 * une porte ouverte puis refermée dans le même envoi déclenche quand même sa règle.
 */
export function runCustomRules(terminalId: string, snapshot?: { device: Device; ts: string }) {
  const now = new Date();
  if (snapshot && now.getTime() - Date.parse(snapshot.ts) > SNAPSHOT_MS) return;
  const devices = devicesOfTerminal(terminalId);
  for (const rule of listCustomRules()) {
    const { deviceId, capability, forMinutes } = rule.when;
    if (!rule.enabled || (snapshot && snapshot.device.id !== deviceId)) continue;
    const device = snapshot?.device ?? devices.find((d) => d.id === deviceId);
    if (!device) continue;

    const value = device.state[capability];
    // Un capteur d'ouverture n'envoie rien tant que rien ne change : seules les mesures numériques vieillissent.
    const known = device.online && (typeof value !== 'number' || now.getTime() - Date.parse(device.lastSeen) < FRESH_MS);
    const key = stateKey(rule.id);
    const row = db.prepare('SELECT since, raised_at, open FROM alert_states WHERE terminal_id = ? AND key = ?').get(terminalId, key) as
      | { since: string | null; raised_at: string | null; open: number }
      | undefined;
    const previous: AlertState = row
      ? { since: row.since ? new Date(row.since) : null, raisedAt: row.raised_at ? new Date(row.raised_at) : null, open: row.open === 1 }
      : initialState;
    const { state, notify } = step(
      { active: matches(rule, known ? value : null, now), forMs: forMinutes * 60_000, cooldownMs: rule.cooldownMinutes * 60_000, repeat: false },
      previous,
      now,
    );
    if (JSON.stringify(state) !== JSON.stringify(previous)) {
      // Enregistré avant l'action : un redémarrage ne peut pas la relancer.
      db.prepare('INSERT OR REPLACE INTO alert_states (terminal_id, key, since, raised_at, open) VALUES (?, ?, ?, ?, ?)').run(
        terminalId,
        key,
        state.since?.toISOString() ?? null,
        state.raisedAt?.toISOString() ?? null,
        Number(state.open),
      );
    }
    if (notify === 'raise') trigger(terminalId, rule);
  }
}
