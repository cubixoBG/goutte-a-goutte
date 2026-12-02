// Appels HTTPS sortants vers l'API, authentifiés par la clé du terminal.
import type { Device } from './capabilities.js';
import type { Config } from './config.js';
import type { GatewayEvent } from './normalize.js';

/** Erreur HTTP avec son statut, pour distinguer un refus définitif d'une panne temporaire. */
export class HttpError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

export function createApi(config: Config) {
  const authorization = `Terminal ${config.TERMINAL_ID}:${config.TERMINAL_KEY}`;

  async function request(method: string, path: string, body: unknown): Promise<void> {
    const res = await fetch(config.API_URL + path, {
      method,
      headers: { Authorization: authorization, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(10_000),
    });
    // Seul le statut compte ; on libère le corps pour que la connexion soit réutilisée.
    await res.body?.cancel();
    if (!res.ok) throw new HttpError(`${method} ${path} → HTTP ${res.status}`, res.status);
  }

  return {
    putDevices: (devices: Device[]) => request('PUT', '/terminal/devices', { devices }),
    postEvents: (events: GatewayEvent[]) => request('POST', '/terminal/events', { events }),
    heartbeat: (pendingEvents: number, z2mOnline: boolean, offlineDevices: string[]) =>
      request('POST', '/terminal/heartbeat', { pendingEvents, z2mOnline, offlineDevices }),
  };
}
