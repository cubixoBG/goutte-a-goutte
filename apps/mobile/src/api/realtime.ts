// Temps réel par WebSocket. Le jeton part dans le premier message, jamais dans l'URL
// (une URL finit dans les journaux des proxys).
import type { Realtime, RealtimeStatus } from './client';
import { serverMessageSchema, type ServerMessage } from './schemas';

export function createEmitter<T>() {
  const listeners = new Set<(value: T) => void>();
  return {
    emit: (value: T) => listeners.forEach((l) => l(value)),
    on: (listener: (value: T) => void) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  };
}

/** Message brut → message validé, ou null s'il ne respecte pas le contrat. */
export function parseServerMessage(raw: unknown): ServerMessage | null {
  if (typeof raw !== 'string') return null;
  try {
    const parsed = serverMessageSchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

/** Backoff exponentiel plafonné à 30 s, avec jitter pour ne pas reconnecter tous les téléphones en même temps. */
export function reconnectDelay(attempt: number, random = Math.random): number {
  const max = Math.min(30_000, 1_000 * 2 ** attempt);
  return Math.round(max / 2 + random() * (max / 2));
}

export function createLiveRealtime(url: string): Realtime {
  const messages = createEmitter<ServerMessage>();
  const statuses = createEmitter<RealtimeStatus>();
  let socket: WebSocket | null = null;
  let token: string | null = null;
  let attempt = 0;
  let retryTimer: ReturnType<typeof setTimeout> | undefined;

  const open = () => {
    if (!token) return;
    statuses.emit('connecting');
    const ws = new WebSocket(url);
    socket = ws;
    ws.onopen = () => {
      ws.send(JSON.stringify({ type: 'auth', token }));
      attempt = 0;
      statuses.emit('open');
    };
    ws.onmessage = (event) => {
      const message = parseServerMessage(event.data);
      if (message) messages.emit(message);
    };
    ws.onclose = () => {
      if (socket !== ws) return; // fermeture volontaire
      socket = null;
      statuses.emit('closed');
      retryTimer = setTimeout(open, reconnectDelay(attempt++));
    };
  };

  return {
    connect(nextToken) {
      token = nextToken;
      clearTimeout(retryTimer);
      if (!socket) open();
    },
    disconnect() {
      token = null;
      clearTimeout(retryTimer);
      const ws = socket;
      socket = null;
      ws?.close();
      statuses.emit('closed');
    },
    onMessage: messages.on,
    onStatus: statuses.on,
  };
}
