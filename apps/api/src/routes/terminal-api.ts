// API du terminal (passerelle du Raspberry Pi). Authentification par clé de terminal, jamais par JWT.
import { z } from 'zod';

import type { App } from '../app.ts';
import { authenticateTerminal, verifyTerminalKey } from '../auth.ts';
import { db, journal } from '../db.ts';
import { devicesSyncBody, eventsBody, heartbeatBody } from '../schemas.ts';
import type { Automation } from '../services/automation.ts';
import { handleAck } from '../services/commands.ts';
import { runCustomRules } from '../services/custom-rules.ts';
import { ingestEvents, recordHeartbeat, syncDevices } from '../services/devices.ts';
import { addTerminalClient } from '../services/realtime.ts';

const tags = ['terminal (passerelle)'];
// Limite par IP : large pour un usage normal (battement toutes les 30 s), bloque le forçage de clé.
const rateLimit = { max: 120, timeWindow: '1 minute' };
const security = [{ terminal: [] }];

const wsMessage = z.discriminatedUnion('type', [
  z.object({ type: z.literal('auth'), terminalId: z.string().max(100), key: z.string().max(200) }),
  z.object({ type: z.literal('command.ack'), commandId: z.string().max(100), ok: z.boolean(), error: z.string().max(200).optional() }),
]);

function parseMessage(raw: unknown) {
  try {
    const parsed = wsMessage.safeParse(JSON.parse(String(raw)));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

export function registerTerminalApiRoutes(app: App, automation: Automation) {
  app.post(
    '/terminal/heartbeat',
    { schema: { tags, security, summary: 'Battement de cœur (toutes les 30 s)', body: heartbeatBody }, preHandler: authenticateTerminal, config: { rateLimit } },
    async (request, reply) => {
      const id = request.terminalId;
      const wasOnline = (db.prepare('SELECT online FROM terminals WHERE id = ?').get(id) as { online: number }).online === 1;
      recordHeartbeat(id, request.body);
      if (!wasOnline) journal('terminal.online', 'Terminal de nouveau en ligne', id);
      return reply.code(204).send();
    },
  );

  app.put(
    '/terminal/devices',
    {
      schema: {
        tags,
        security,
        summary: 'Synchronise les appareils et leurs capacités',
        body: devicesSyncBody,
        response: { 200: z.object({ created: z.number(), updated: z.number() }) },
      },
      preHandler: authenticateTerminal,
      config: { rateLimit },
    },
    async (request) => syncDevices(request.terminalId, request.body.devices),
  );

  app.post(
    '/terminal/events',
    {
      schema: {
        tags,
        security,
        summary: 'Lot de mesures (idempotent : même ieee + ts ignoré)',
        body: eventsBody,
        response: { 200: z.object({ accepted: z.number(), duplicates: z.number(), unknown: z.number() }) },
      },
      preHandler: authenticateTerminal,
      config: { rateLimit },
    },
    async (request) => {
      const { changed, ...result } = ingestEvents(request.terminalId, request.body.events);
      if (changed.length) {
        automation.trackPump(request.terminalId, changed);
        // Chaque état compte : une porte ouverte puis refermée dans le même lot doit déclencher sa règle.
        for (const snapshot of changed) runCustomRules(request.terminalId, snapshot);
        // Sans attendre : la passerelle n'a pas à patienter pendant l'appel météo.
        automation.evaluateTerminal(request.terminalId).catch((error: Error) => request.log.error(error));
      }
      return result;
    },
  );

  // Commandes vers la passerelle. Authentification par premier message, comme pour l'app.
  app.get('/terminal/realtime', { websocket: true, config: { rateLimit } }, (socket) => {
    let terminalId: string | null = null;
    const timeout = setTimeout(() => socket.close(4401, 'auth'), 10_000);
    socket.on('message', (raw) => {
      const message = parseMessage(raw);
      if (!terminalId) {
        clearTimeout(timeout);
        if (message?.type !== 'auth' || !verifyTerminalKey(message.terminalId, message.key)) return socket.close(4401, 'auth');
        terminalId = message.terminalId;
        addTerminalClient(terminalId, socket);
        journal('terminal.connected', 'Passerelle connectée en temps réel', terminalId);
        return;
      }
      if (message?.type === 'command.ack') handleAck(terminalId, message);
    });
    socket.on('close', () => clearTimeout(timeout));
  });
}
