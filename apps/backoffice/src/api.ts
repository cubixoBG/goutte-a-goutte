// Appels HTTP et temps réel. Le back-office ne parle qu'à l'API, jamais au Raspberry.
import { z } from 'zod';

import {
  accountSchema,
  alertSchema,
  builtinRuleSchema,
  deviceSchema,
  historySchema,
  journalSchema,
  liveMessageSchema,
  ruleSchema,
  terminalSchema,
  userSchema,
  type LiveMessage,
  type Rule,
} from './schemas';

const API = (import.meta.env.VITE_API_URL || '/api').replace(/\/$/, '');

// sessionStorage : la session disparaît à la fermeture de l'onglet (l'ordinateur peut être partagé).
const TOKEN_KEY = 'token';
let token = sessionStorage.getItem(TOKEN_KEY);
let onExpired = () => {};

export const hasSession = () => token !== null;
export const setOnExpired = (handler: () => void) => void (onExpired = handler);

function setToken(next: string | null) {
  token = next;
  if (next) sessionStorage.setItem(TOKEN_KEY, next);
  else sessionStorage.removeItem(TOKEN_KEY);
}

function expire() {
  setToken(null);
  onExpired();
}

/** Message affichable tel quel : l'API renvoie des textes en français, sans détail technique. */
export class ApiError extends Error {}

type Options = { method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'; body?: unknown };

async function request<S extends z.ZodType>(path: string, schema: S, options?: Options): Promise<z.infer<S>>;
async function request(path: string, schema: null, options?: Options): Promise<void>;
async function request(path: string, schema: z.ZodType | null, { method = 'GET', body }: Options = {}) {
  const sentToken = token;
  let response: Response;
  try {
    response = await fetch(API + path, {
      method,
      signal: AbortSignal.timeout(10_000),
      headers: {
        ...(body !== undefined && { 'Content-Type': 'application/json' }),
        ...(sentToken && { Authorization: `Bearer ${sentToken}` }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError('Impossible de joindre l’API. Vérifiez qu’elle est démarrée.');
  }
  const json: unknown = response.status === 204 || response.status === 202 ? null : await response.json().catch(() => null);
  if (!response.ok) {
    // Réponse à une ancienne session : elle ne doit pas fermer la nouvelle.
    if (response.status === 401 && sentToken && sentToken === token) expire();
    const parsed = z.object({ error: z.string() }).safeParse(json);
    // Sans message de l'API, l'erreur vient du proxy : l'API est probablement arrêtée.
    throw new ApiError(parsed.success ? parsed.data.error : 'L’API ne répond pas correctement. Vérifiez qu’elle est démarrée.');
  }
  if (!schema) return;
  const parsed = schema.safeParse(json);
  if (!parsed.success) throw new ApiError('Les données reçues sont illisibles.');
  return parsed.data;
}

const enc = encodeURIComponent;
type RuleBody = Omit<Rule, 'id'>;
type JournalFilters = { type?: string; deviceId?: string; from?: string; to?: string; before?: number };

export const api = {
  async login(email: string, password: string) {
    const result = await request('/auth/login', z.object({ token: z.string(), user: userSchema }), { method: 'POST', body: { email, password } });
    setToken(result.token);
    if (result.user.role !== 'admin') {
      await api.logout();
      throw new ApiError('Ce compte n’est pas administrateur. Utilisez l’application mobile.');
    }
    return result.user;
  },
  async logout() {
    await request('/auth/logout', null, { method: 'POST' }).catch(() => {}); // la session locale est effacée dans tous les cas
    setToken(null);
  },
  me: () => request('/me', userSchema),

  devices: () => request('/admin/devices', z.array(deviceSchema)),
  updateDevice: (id: string, body: { name?: string | null; zone?: string | null; disabled?: boolean }) =>
    request(`/admin/devices/${enc(id)}`, deviceSchema, { method: 'PATCH', body }),
  history: async (id: string, capability: string, period: '24h' | '7d') =>
    (await request(`/devices/${enc(id)}/history?capability=${enc(capability)}&period=${period}`, historySchema)).points,

  terminals: () => request('/admin/terminals', z.array(terminalSchema)),
  updateTerminal: (id: string, body: { name?: string; ownerId?: string | null }) =>
    request(`/admin/terminals/${enc(id)}`, terminalSchema, { method: 'PATCH', body }),
  permitJoin: (id: string, seconds: number) => request(`/terminals/${enc(id)}/permit-join`, null, { method: 'POST', body: { seconds } }),

  users: () => request('/admin/users', z.array(accountSchema)),
  createUser: (body: { email: string; name: string; role: 'admin' | 'user'; password: string }) =>
    request('/admin/users', accountSchema, { method: 'POST', body }),
  updateUser: (id: string, body: { name?: string; role?: 'admin' | 'user'; password?: string }) =>
    request(`/admin/users/${enc(id)}`, accountSchema, { method: 'PATCH', body }),
  deleteUser: (id: string) => request(`/admin/users/${enc(id)}`, null, { method: 'DELETE' }),

  rules: () => request('/admin/rules', z.array(ruleSchema)),
  createRule: (body: RuleBody) => request('/admin/rules', ruleSchema, { method: 'POST', body }),
  updateRule: (id: string, body: RuleBody) => request(`/admin/rules/${enc(id)}`, ruleSchema, { method: 'PUT', body }),
  deleteRule: (id: string) => request(`/admin/rules/${enc(id)}`, null, { method: 'DELETE' }),
  builtinRules: () => request('/rules', z.array(builtinRuleSchema)),
  updateBuiltinRule: (id: string, body: { enabled?: boolean; params?: Record<string, number> }) =>
    request(`/rules/${enc(id)}`, builtinRuleSchema, { method: 'PATCH', body }),

  alerts: () => request('/alerts?limit=8', z.array(alertSchema)),
  journal: (filters: JournalFilters) => {
    const query = new URLSearchParams();
    for (const [key, value] of Object.entries(filters)) if (value) query.set(key, String(value));
    return request(`/admin/journal?${query}`, journalSchema);
  },
};

// --- Temps réel ---

/** `resync` : connexion rétablie, les pages rechargent ce qu'elles ont manqué. */
export type LiveEvent = LiveMessage | { type: 'resync' };
const listeners = new Set<(event: LiveEvent) => void>();
const emit = (event: LiveEvent) => listeners.forEach((listener) => listener(event));

export function onLive(listener: (event: LiveEvent) => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

/** Ouvre la connexion et la rétablit si elle tombe. Renvoie la fonction qui l'arrête. */
export function connectLive(onStatus: (connected: boolean) => void) {
  let socket: WebSocket;
  let timer: ReturnType<typeof setTimeout>;
  let attempts = 0;
  let stopped = false;
  let lost = false;

  const open = () => {
    const url = new URL(`${API}/realtime`, location.href);
    url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
    const current = (socket = new WebSocket(url));
    const sentToken = token;
    current.onopen = () => {
      // Jeton dans le premier message, jamais dans l'adresse (elle finirait dans les journaux des serveurs).
      current.send(JSON.stringify({ type: 'auth', token: sentToken }));
      attempts = 0;
      onStatus(true);
      if (lost) emit({ type: 'resync' });
    };
    current.onmessage = (event) => {
      let data: unknown;
      try {
        data = JSON.parse(String(event.data));
      } catch {
        return;
      }
      const parsed = liveMessageSchema.safeParse(data);
      if (parsed.success && !stopped) emit(parsed.data);
    };
    current.onclose = (event) => {
      if (stopped) return;
      onStatus(false);
      if (event.code === 4401) return sentToken === token ? expire() : undefined;
      lost = true;
      timer = setTimeout(open, Math.min(30_000, 1000 * 2 ** attempts++));
    };
  };
  open();
  return () => {
    stopped = true;
    clearTimeout(timer);
    socket.close();
  };
}
