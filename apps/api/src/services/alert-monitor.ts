// Surveillance des alertes : lit l'état en base, applique les fonctions pures de rules/alerts.ts,
// garde l'état de chaque alerte (il survit à un redémarrage) et prévient l'utilisateur.
import { db, journal } from '../db.ts';
import { alertParams, buildConditions, initialState, step, type AlertId, type AlertInput, type AlertRules, type AlertState } from '../rules/alerts.ts';
import type { Device } from '../schemas.ts';
import { createAlert } from './alerts.ts';
import { devicesOfTerminal, findAirSensor, findSoilProbe, numeric } from './devices.ts';
import { parseJson } from './json.ts';

// Au-delà, une mesure ne décrit plus la situation actuelle : elle ne déclenche rien.
const FRESH_MS = 3 * 3_600_000;
const startedAt = new Date();

// Le temps où l'API était éteinte ne compte pas dans les délais « pendant X minutes ».
db.prepare('UPDATE alert_states SET since = NULL WHERE open = 0').run();

/** Alertes actives, avec leurs seuils validés (une alerte mal configurée en base est ignorée). */
export function loadAlertRules(): AlertRules {
  const rules = Object.fromEntries(Object.keys(alertParams).map((id) => [id, null])) as Record<AlertId, unknown>;
  for (const row of db.prepare('SELECT id, params FROM rules WHERE enabled = 1').all() as { id: AlertId; params: string }[]) {
    if (!(row.id in alertParams)) continue;
    const parsed = alertParams[row.id].safeParse(parseJson(row.params));
    if (parsed.success) rules[row.id] = parsed.data;
    else journal('rule.invalid', `Seuils invalides pour l'alerte ${row.id} : alerte ignorée.`);
  }
  return rules as AlertRules;
}

type StateRow = { key: string; since: string | null; raised_at: string | null; open: number };
const date = (iso: string | null) => (iso ? new Date(iso) : null);

function terminalStatus(terminalId: string) {
  const t = db.prepare('SELECT online, z2m_online, last_heartbeat FROM terminals WHERE id = ?').get(terminalId) as {
    online: number;
    z2m_online: number | null;
    last_heartbeat: string | null;
  };
  if (!t.last_heartbeat) return null; // jamais connecté : ce n'est pas une panne
  if (t.online === 1) return { down: t.z2m_online === 0 };
  const lastBeat = new Date(t.last_heartbeat);
  return { down: true, since: lastBeat > startedAt ? lastBeat : startedAt };
}

export function checkAlerts(terminalId: string, context: Pick<AlertInput, 'rainPostponed' | 'pumpStuck'>) {
  const now = new Date();
  const devices = devicesOfTerminal(terminalId);
  const fresh = (d: Device | undefined) => (d && now.getTime() - Date.parse(d.lastSeen) < FRESH_MS ? d : undefined);
  const probe = fresh(findSoilProbe(devices));
  const air = fresh(findAirSensor(devices));

  const states = new Map<string, AlertState>();
  for (const r of db.prepare("SELECT key, since, raised_at, open FROM alert_states WHERE terminal_id = ? AND key NOT LIKE 'custom:%'").all(terminalId) as StateRow[]) {
    states.set(r.key, { since: date(r.since), raisedAt: date(r.raised_at), open: r.open === 1 });
  }

  const rules = loadAlertRules();
  const conditions = buildConditions({
    rules,
    isOpen: (key) => states.get(key)?.open ?? false,
    soilMoisture: numeric(probe, 'soil_moisture'),
    soilTemperature: numeric(probe, 'temperature'),
    airTemperature: numeric(air, 'temperature'),
    airHumidity: numeric(air, 'humidity'),
    terminal: terminalStatus(terminalId),
    devices: devices.map((d) => ({
      id: d.id,
      name: d.name,
      online: d.online,
      battery: d.battery,
      batteryLow: typeof d.state.battery_low === 'boolean' ? d.state.battery_low : null,
    })),
    ...context,
  });

  for (const condition of conditions) {
    const previous = states.get(condition.key) ?? initialState;
    states.delete(condition.key);
    const { state, notify } = step(condition, previous, now);
    if (JSON.stringify(state) !== JSON.stringify(previous)) {
      db.prepare('INSERT OR REPLACE INTO alert_states (terminal_id, key, since, raised_at, open) VALUES (?, ?, ?, ?, ?)').run(
        terminalId,
        condition.key,
        state.since?.toISOString() ?? null,
        state.raisedAt?.toISOString() ?? null,
        Number(state.open),
      );
    }
    if (notify === 'raise') createAlert(terminalId, condition.ruleId, condition.kind, condition.title, condition.message);
    // L'arrêt de la pompe est toujours confirmé ; les autres retours à la normale sont au choix.
    if (notify === 'recover' && condition.recovery && (rules.recovery_alert || condition.ruleId === null)) {
      createAlert(terminalId, condition.ruleId, 'success', condition.recovery.title, condition.recovery.message);
    }
  }
  // Alerte désactivée ou appareil retiré : on repart de zéro.
  for (const key of states.keys()) db.prepare('DELETE FROM alert_states WHERE terminal_id = ? AND key = ?').run(terminalId, key);
}

export function alertWateringDone(terminalId: string, endedAt: string, minutes: number, liters: number) {
  if (!loadAlertRules().watering_done_alert) return;
  const time = minutes < 1 ? 'moins d’une minute' : `${Math.round(minutes)} min`;
  const at = new Date(endedAt).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Paris' });
  // L'heure rend chaque titre unique : deux arrosages rapprochés donnent bien deux alertes.
  createAlert(terminalId, 'watering_done_alert', 'success', `Arrosage terminé à ${at}`, `${time}, environ ${liters.toLocaleString('fr-FR')} L (estimation).`);
}
