// Appareils : lecture, synchronisation depuis le terminal, enregistrement des mesures.
import { randomUUID } from 'node:crypto';

import { httpError } from '../auth.ts';
import { db, journal, now } from '../db.ts';
import type { Capability, Device, DeviceState, Role, StateValue, TerminalEvent } from '../schemas.ts';
import { broadcast } from './realtime.ts';

type DeviceRow = {
  id: string;
  terminal_id: string;
  ieee: string;
  name: string;
  custom_name: string | null;
  zone: string | null;
  disabled: number;
  model: string;
  capabilities: string;
  state: string;
  last_seen: string;
  state_ts: string | null;
  available: number;
  terminal_online: number;
  z2m_online: number | null;
};

const SELECT_ALL = 'SELECT d.*, t.online AS terminal_online, t.z2m_online FROM devices d JOIN terminals t ON t.id = d.terminal_id';
// Les appareils désactivés sont exclus partout (app, règles, alertes, enregistrement des mesures), sauf dans la liste du back-office.
const SELECT = `${SELECT_ALL} AND d.disabled = 0`;

export function toDevice(row: DeviceRow): Device {
  const state = JSON.parse(row.state) as DeviceState;
  return {
    id: row.id,
    name: row.custom_name ?? row.name,
    model: row.model,
    terminalId: row.terminal_id,
    zone: row.zone,
    // Joignable seulement si le terminal, Zigbee2MQTT et l'appareil lui-même répondent.
    online: row.terminal_online === 1 && row.z2m_online !== 0 && row.available === 1,
    lastSeen: row.last_seen,
    battery: typeof state.battery === 'number' ? state.battery : null, // null = secteur
    capabilities: JSON.parse(row.capabilities) as Capability[],
    state,
  };
}

export function devicesOfTerminal(terminalId: string): Device[] {
  return (db.prepare(`${SELECT} WHERE d.terminal_id = ? ORDER BY d.created_at`).all(terminalId) as DeviceRow[]).map(toDevice);
}

export function visibleDevices(user: { id: string; role: Role }): Device[] {
  const rows = db.prepare(`${SELECT} WHERE ? = 'admin' OR t.owner_id = ? ORDER BY d.created_at`).all(user.role, user.id) as DeviceRow[];
  return rows.map(toDevice);
}

/** Back-office : tous les appareils, avec leur adresse Zigbee et leur nom d'origine. */
export function adminDevices() {
  const rows = db.prepare(`${SELECT_ALL} ORDER BY d.created_at`).all() as DeviceRow[];
  return rows.map((row) => ({ ...toDevice(row), ieee: row.ieee, disabled: row.disabled === 1, originalName: row.name }));
}

export function findDevice(id: string): Device | undefined {
  const row = db.prepare(`${SELECT} WHERE d.id = ?`).get(id) as DeviceRow | undefined;
  return row && toDevice(row);
}

/** Appareil visible par l'utilisateur, avec son adresse Zigbee ; 404 sinon (même s'il existe ailleurs). */
export function getVisibleDevice(user: { id: string; role: Role }, id: string): { device: Device; ieee: string } {
  const row = db.prepare(`${SELECT} WHERE d.id = ? AND (? = 'admin' OR t.owner_id = ?)`).get(id, user.role, user.id) as DeviceRow | undefined;
  if (!row) throw httpError(404);
  return { device: toDevice(row), ieee: row.ieee };
}

const broadcastStatus = (terminalId: string, d: Device) =>
  broadcast(terminalId, { type: 'device.status', deviceId: d.id, online: d.online, battery: d.battery, lastSeen: d.lastSeen });

/** Terminal passé hors ligne : chacun de ses appareils change de statut côté app. */
export function broadcastTerminalStatus(terminalId: string) {
  for (const d of devicesOfTerminal(terminalId)) broadcastStatus(terminalId, d);
}

/** Battement de cœur : met à jour le terminal et ses appareils, puis annonce aux apps ceux qui changent de statut. */
export function recordHeartbeat(terminalId: string, beat: { pendingEvents: number; z2mOnline: boolean; offlineDevices: string[] }) {
  const before = new Map(devicesOfTerminal(terminalId).map((d) => [d.id, d.online]));
  db.transaction(() => {
    db.prepare('UPDATE terminals SET online = 1, last_heartbeat = ?, pending_events = ?, z2m_online = ? WHERE id = ?').run(
      now(),
      beat.pendingEvents,
      Number(beat.z2mOnline),
      terminalId,
    );
    db.prepare('UPDATE devices SET available = 1 WHERE terminal_id = ?').run(terminalId);
    const markOffline = db.prepare('UPDATE devices SET available = 0 WHERE terminal_id = ? AND ieee = ?');
    for (const ieee of beat.offlineDevices) markOffline.run(terminalId, ieee);
  })();
  for (const d of devicesOfTerminal(terminalId)) {
    if (before.get(d.id) === d.online) continue;
    journal(d.online ? 'device.online' : 'device.offline', `${d.name} ${d.online ? 'en ligne' : 'hors ligne'}`, terminalId, d.id);
    broadcastStatus(terminalId, d);
  }
}

// --- Repérage par capacités, jamais par modèle (même logique que l'app) ---
const has = (d: Device, name: string) => d.capabilities.some((c) => c.name === name);
export const findSoilProbe = (devices: Device[]) => devices.find((d) => has(d, 'soil_moisture'));
export const findAirSensor = (devices: Device[]) => devices.find((d) => has(d, 'temperature') && !has(d, 'soil_moisture'));
// « state » = la prise elle-même ; les autres binaires modifiables sont des réglages (verrouillage enfant, LED…).
export const pumpCapability = (d: Device) => d.capabilities.find((c) => c.name === 'state' && c.type === 'binary' && c.access !== 'read');
export function findPump(devices: Device[]) {
  for (const device of devices) {
    const capability = pumpCapability(device);
    if (capability) return { device, capability };
  }
}
export const isOn = (cap: Capability, value: StateValue | undefined) => value === (cap.valueOn ?? true);
/** Mesure actuelle ; null si l'appareil est hors ligne : une règle ne doit jamais agir sur une vieille mesure. */
export const numeric = (d: Device | undefined, name: string) => (d?.online && typeof d.state[name] === 'number' ? (d.state[name] as number) : null);

/** La valeur correspond-elle à ce que la capacité accepte ? (commandes et règles) */
export function isValidValue(cap: Capability, value: StateValue): boolean {
  switch (cap.type) {
    case 'binary':
      return value === (cap.valueOn ?? true) || value === (cap.valueOff ?? false);
    case 'numeric':
      return typeof value === 'number' && (cap.min === undefined || value >= cap.min) && (cap.max === undefined || value <= cap.max);
    case 'enum':
      return typeof value === 'string' && (cap.values ?? []).includes(value);
    case 'text':
      return typeof value === 'string';
  }
}

/** Journal lisible. Zigbee2MQTT : contact = true veut dire « fermé ». */
function describeValue(capability: string, value: StateValue) {
  if (capability === 'contact') return value ? 'fermé' : 'ouvert';
  return typeof value === 'boolean' ? (value ? 'oui' : 'non') : String(value);
}

// --- Synchronisation depuis la passerelle ---

type SyncedDevice = { ieee: string; friendlyName: string; model: string; vendor?: string; description?: string; capabilities: Capability[] };

/** Crée ou met à jour les appareils. Un nouvel appareil est annoncé aux apps, sans aucun code spécifique. */
export function syncDevices(terminalId: string, devices: SyncedDevice[]) {
  let created = 0;
  for (const d of devices) {
    const existing = db.prepare('SELECT id FROM devices WHERE terminal_id = ? AND ieee = ?').get(terminalId, d.ieee) as { id: string } | undefined;
    const caps = JSON.stringify(d.capabilities);
    if (existing) {
      db.prepare('UPDATE devices SET name = ?, model = ?, vendor = ?, description = ?, capabilities = ? WHERE id = ?').run(
        d.friendlyName,
        d.model,
        d.vendor ?? null,
        d.description ?? null,
        caps,
        existing.id,
      );
      continue;
    }
    const id = randomUUID();
    const ts = now();
    db.prepare(
      `INSERT INTO devices (id, terminal_id, ieee, name, model, vendor, description, capabilities, last_seen, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(id, terminalId, d.ieee, d.friendlyName, d.model, d.vendor ?? null, d.description ?? null, caps, ts, ts);
    created++;
    journal('device.added', `Nouvel appareil : ${d.friendlyName} (${d.model})`, terminalId, id);
    const row = db.prepare(`${SELECT} WHERE d.id = ?`).get(id) as DeviceRow;
    broadcast(terminalId, { type: 'device.added', device: toDevice(row) });
  }
  return { created, updated: devices.length - created };
}

// --- Mesures ---

// SQLite ne stocke pas de booléen : true/false deviennent 1/0.
const toSql = (v: StateValue) => (typeof v === 'boolean' ? Number(v) : v);

/**
 * Enregistre un lot d'événements. Idempotent : un événement déjà reçu (même appareil + même ts) est ignoré,
 * ce qui permet à la passerelle de rejouer sa file locale après une coupure sans créer de doublon.
 */
export function ingestEvents(terminalId: string, events: TerminalEvent[]) {
  const result = { accepted: 0, duplicates: 0, unknown: 0 };
  const changed: { device: Device; readings: DeviceState; ts: string }[] = [];
  const log: { device: Device; capability: string; value: StateValue }[] = [];

  db.transaction(() => {
    for (const event of events) {
      const row = db.prepare(`${SELECT} WHERE d.terminal_id = ? AND d.ieee = ?`).get(terminalId, event.ieee) as DeviceRow | undefined;
      if (!row) {
        result.unknown++; // appareil pas encore synchronisé (PUT /terminal/devices)
        continue;
      }
      if (db.prepare('SELECT 1 FROM measurements WHERE device_id = ? AND ts = ? LIMIT 1').get(row.id, event.ts)) {
        result.duplicates++;
        continue;
      }
      const insert = db.prepare('INSERT OR IGNORE INTO measurements (device_id, capability, ts, value) VALUES (?, ?, ?, ?)');
      for (const [capability, value] of Object.entries(event.readings)) {
        if (value !== null) insert.run(row.id, capability, event.ts, toSql(value));
      }
      result.accepted++;

      // Un événement rejoué plus ancien que l'état actuel va dans l'historique, mais ne l'écrase pas.
      if (row.state_ts && event.ts < row.state_ts) continue;
      const before = JSON.parse(row.state) as DeviceState;
      const state = { ...before, ...event.readings };
      db.prepare('UPDATE devices SET state = ?, last_seen = ?, state_ts = ? WHERE id = ?').run(JSON.stringify(state), event.ts, event.ts, row.id);
      const device = toDevice({ ...row, state: JSON.stringify(state), last_seen: event.ts, state_ts: event.ts });
      changed.push({ device, readings: event.readings, ts: event.ts });
      // Les changements d'état (porte, prise…) vont au journal ; les mesures numériques ont déjà leur historique.
      for (const [capability, value] of Object.entries(event.readings)) {
        const binary = device.capabilities.some((c) => c.name === capability && c.type === 'binary');
        if (binary && value !== null && value !== before[capability]) log.push({ device, capability, value });
      }
    }
  })();

  for (const { device, capability, value } of log) {
    journal('device.state', `${device.name} : ${capability} = ${describeValue(capability, value)}`, terminalId, device.id);
  }
  // Diffusé après l'écriture en base : l'app ne reçoit que des états réellement enregistrés.
  for (const c of changed) broadcast(terminalId, { type: 'device.state', deviceId: c.device.id, state: c.readings, ts: c.ts });

  return { ...result, changed };
}
