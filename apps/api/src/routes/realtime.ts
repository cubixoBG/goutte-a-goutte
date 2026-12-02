// Temps réel des apps : GET /realtime (WebSocket). Le jeton arrive dans le premier message,
// jamais dans l'URL (elle finirait dans les journaux des proxys).
import { z } from 'zod';

import type { App } from '../app.ts';
import { userFromToken } from '../auth.ts';
import { addAppClient } from '../services/realtime.ts';

const authMessage = z.object({ type: z.literal('auth'), token: z.string().max(4096) });

export function registerRealtimeRoute(app: App) {
  app.get('/realtime', { websocket: true }, (socket) => {
    const timeout = setTimeout(() => socket.close(4401, 'auth'), 10_000);
    socket.once('message', (raw) => {
      clearTimeout(timeout);
      let parsed;
      try {
        parsed = authMessage.safeParse(JSON.parse(String(raw)));
      } catch {}
      const user = parsed?.success ? userFromToken(app, parsed.data.token) : null;
      if (!user) return socket.close(4401, 'auth');
      addAppClient(socket, user); // les messages suivants du client sont ignorés
    });
    socket.on('close', () => clearTimeout(timeout));
  });
}
