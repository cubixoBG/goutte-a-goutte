// Mode démo : même interface que le client live, données en mémoire.
// Joue le rôle du serveur : il émet sur le même bus temps réel que le WebSocket.
import type { ApiClient, Realtime, RealtimeStatus } from '../client';
import { ApiError } from '../http';
import { createEmitter } from '../realtime';
import { emailSchema, TERMINAL_CODE, type Device, type HistoryPoint, type ServerMessage, type StateValue } from '../schemas';
import { initialAlerts, initialDevices, initialRules, initialTerminals, initialWaterings } from './data';

const db = {
  user: { id: 'u1', email: 'vous@exemple.fr', name: 'Jardinier', role: 'user' as const },
  devices: initialDevices(),
  rules: initialRules(),
  waterings: initialWaterings(),
  alerts: initialAlerts(),
  terminals: initialTerminals(),
};

const messages = createEmitter<ServerMessage>();
const statuses = createEmitter<RealtimeStatus>();
const wait = (ms = 300) => new Promise<void>((resolve) => setTimeout(resolve, ms));
const now = () => new Date().toISOString();
const round = (v: number) => Math.round(v * 10) / 10;
const copy = <T,>(value: T): T => JSON.parse(JSON.stringify(value));

function findDevice(id: string): Device {
  const device = db.devices.find((d) => d.id === id);
  if (!device) throw new ApiError('notFound');
  return device;
}

function setState(device: Device, patch: Record<string, StateValue>) {
  device.state = { ...device.state, ...patch };
  device.lastSeen = now();
  messages.emit({ type: 'device.state', deviceId: device.id, state: patch, ts: device.lastSeen });
}

// Courbe plausible qui se termine sur la valeur actuelle.
function fakeHistory(device: Device, capability: string, period: '24h' | '7d'): HistoryPoint[] {
  const cap = device.capabilities.find((c) => c.name === capability);
  const raw = device.state[capability];
  const current = typeof raw === 'number' ? raw : raw === cap?.valueOn ? 1 : 0;
  const count = period === '24h' ? 25 : 29;
  const stepMs = (period === '24h' ? 24 : 168) * 3_600_000 / (count - 1);
  const amplitude = Math.max(1, Math.abs(current) * 0.3);
  return Array.from({ length: count }, (_, i) => {
    const age = (count - 1 - i) / (count - 1);
    let value = i === count - 1 ? current : current + amplitude * age + amplitude * 0.3 * Math.sin(i * 1.3);
    if (cap?.min !== undefined) value = Math.max(cap.min, value);
    if (cap?.max !== undefined) value = Math.min(cap.max, value);
    return { ts: new Date(Date.now() - (count - 1 - i) * stepMs).toISOString(), value: round(value) };
  });
}

const VARYING_SKIP = ['battery', 'linkquality', 'power', 'energy'];
let ticker: ReturnType<typeof setInterval> | undefined;
let autoOff: ReturnType<typeof setTimeout> | undefined;

function tick() {
  for (const device of db.devices) {
    const patch: Record<string, StateValue> = {};
    for (const cap of device.capabilities) {
      const value = device.state[cap.name];
      if (cap.type === 'numeric' && typeof value === 'number' && !VARYING_SKIP.includes(cap.name)) {
        patch[cap.name] = round(value + (Math.random() - 0.5) * 0.6);
      }
    }
    if (Object.keys(patch).length) setState(device, patch);
  }
}

export const mockRealtime: Realtime = {
  connect() {
    clearInterval(ticker);
    ticker = setInterval(tick, 4000);
    statuses.emit('open');
  },
  disconnect() {
    clearInterval(ticker);
    statuses.emit('closed');
  },
  onMessage: messages.on,
  onStatus: statuses.on,
};

export const mockClient: ApiClient = {
  async login(email, password) {
    await wait(600);
    if (!emailSchema.safeParse(email).success || password.length === 0) throw new ApiError('unauthorized');
    db.user = { ...db.user, email };
    return { token: `demo-${Date.now()}`, user: db.user };
  },
  logout: () => wait(100),
  me: async () => (await wait(), db.user),
  registerPushToken: () => wait(100),
  deletePushToken: () => wait(100),
  getDevices: async () => (await wait(), copy(db.devices)),
  getHistory: async (id, capability, period) => (await wait(), fakeHistory(findDevice(id), capability, period)),

  async sendCommand(id, capability, value, durationMin) {
    const device = findDevice(id);
    const cap = device.capabilities.find((c) => c.name === capability);
    if (!cap || cap.access === 'read') throw new ApiError('invalidRequest');
    await wait(200);
    const commandId = `cmd-${Date.now()}`;
    // La prise confirme environ 1 s plus tard, comme un vrai appareil Zigbee.
    setTimeout(() => {
      const on = value === cap.valueOn;
      setState(device, { [capability]: value, ...(capability === 'state' && { power: on ? 6 : 0 }) });
      messages.emit({ type: 'command.result', commandId, ok: true });
      clearTimeout(autoOff);
      if (on && durationMin) {
        db.waterings.unshift({ id: commandId, startedAt: now(), durationMin, mode: 'manual', waterLiters: Math.round(durationMin * 1.2) });
        autoOff = setTimeout(() => setState(device, { [capability]: cap.valueOff ?? false, power: 0 }), durationMin * 60_000);
      }
    }, 1000);
    return commandId;
  },

  async getGardenSummary() {
    await wait();
    const read = (name: string, exclude?: string) => {
      const d = db.devices.find((x) => name in x.state && !(exclude && exclude in x.state));
      const v = d?.state[name];
      return typeof v === 'number' ? v : null;
    };
    return {
      soilMoisture: read('soil_moisture'),
      soilTemperature: null, // la sonde de la démo ne mesure que l'humidité
      airTemperature: read('temperature', 'soil_moisture'),
      ideal: { min: 30, max: 45 },
      nextWatering: { status: 'postponed' as const, reason: 'Pluie prévue cette nuit (70 %). On économise l’eau.' },
      month: { waterLiters: 180, energyKwh: read('energy') },
    };
  },

  async getWeather() {
    await wait();
    const located = db.terminals.some((t) => t.hasLocation);
    return { located, weather: located ? { rainMm: 3, temperature: 12.4, code: 61, updatedAt: now() } : null };
  },

  getRules: async () => (await wait(), copy(db.rules)),
  async setRuleEnabled(id, enabled) {
    await wait();
    const rule = db.rules.find((r) => r.id === id);
    if (!rule) throw new ApiError('notFound');
    rule.enabled = enabled;
    return { ...rule };
  },
  getWateringHistory: async () => (await wait(), copy(db.waterings)),
  getAlerts: async () => (await wait(), copy(db.alerts)),
  getTerminals: async () => (await wait(), copy(db.terminals)),

  async claimTerminal(code, name) {
    await wait(800);
    if (!TERMINAL_CODE.test(code)) throw new ApiError('notFound');
    if (db.terminals.some((t) => t.id === code)) throw new ApiError('conflict');
    const terminal = { id: code, name, online: true, lastHeartbeat: now(), pendingEvents: 0, deviceCount: 3, hasLocation: false };
    db.terminals.push(terminal);
    // Les capteurs déjà appairés au terminal arrivent par le temps réel, sans rafraîchir.
    if (db.devices.length === 0) {
      db.devices = initialDevices().map((d) => ({ ...d, terminalId: code }));
      setTimeout(() => db.devices.forEach((device) => messages.emit({ type: 'device.added', device: copy(device) })), 1500);
    }
    return { ...terminal };
  },

  async deleteTerminal(id) {
    await wait();
    db.terminals = db.terminals.filter((t) => t.id !== id);
    db.devices = db.devices.filter((d) => d.terminalId !== id);
  },

  // La position elle-même n'est pas gardée : la météo du mode démo est fictive.
  async setLocation(id) {
    await wait();
    db.terminals = db.terminals.map((t) => (t.id === id ? { ...t, hasLocation: true } : t));
  },
  async deleteLocation(id) {
    await wait();
    db.terminals = db.terminals.map((t) => (t.id === id ? { ...t, hasLocation: false } : t));
  },

  // Page réservée aux admins : le compte simulé n'en est pas un, et les vraies règles sont dans l'API.
  triggerDemo: () => Promise.reject(new ApiError('invalidRequest')),
  clearDemo: () => Promise.reject(new ApiError('invalidRequest')),
};
