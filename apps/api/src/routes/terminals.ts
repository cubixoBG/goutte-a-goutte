// Terminaux côté utilisateur : liste, association par code, dissociation, appairage (admin).
import { z } from 'zod';

import type { App } from '../app.ts';
import { authenticate, canSeeTerminal, httpError, requireAdmin, sha256 } from '../auth.ts';
import { db, journal } from '../db.ts';
import { idParams, terminalSchema, type Role } from '../schemas.ts';
import { sendToTerminal } from '../services/realtime.ts';
import { roundPosition } from '../services/weather.ts';

const claimBody = z.object({
  code: z.string().regex(/^GAG-[A-Z0-9]{4}-[A-Z0-9]{4}$/),
  name: z.string().trim().min(1).max(40),
});
const locationBody = z.strictObject({ lat: z.number().min(-90).max(90), lon: z.number().min(-180).max(180) });
const tags = ['terminaux'];

const SELECT = `SELECT t.id, t.name, t.online, COALESCE(t.last_heartbeat, t.created_at) AS lastHeartbeat, t.pending_events AS pendingEvents,
  t.lat IS NOT NULL AS hasLocation,
  (SELECT COUNT(*) FROM devices d WHERE d.terminal_id = t.id AND d.disabled = 0) AS deviceCount FROM terminals t`;
type Row = { id: string; name: string; online: number; lastHeartbeat: string; pendingEvents: number; deviceCount: number; hasLocation: number };
const toTerminal = (r: Row) => ({ ...r, online: r.online === 1, hasLocation: r.hasLocation === 1 });

export const listTerminals = (user: { id: string; role: Role }) =>
  (db.prepare(`${SELECT} WHERE ? = 'admin' OR t.owner_id = ? ORDER BY t.created_at`).all(user.role, user.id) as Row[]).map(toTerminal);

export function registerTerminalRoutes(app: App) {
  const auth = authenticate(app);

  app.get('/terminals', { schema: { tags, summary: 'Terminaux visibles', response: { 200: z.array(terminalSchema) } }, preHandler: auth }, async (request) =>
    listTerminals(request.user),
  );

  app.post(
    '/terminals/claim',
    {
      schema: { tags, summary: 'Associe un terminal à son compte avec le code GAG-XXXX-XXXX', body: claimBody, response: { 201: terminalSchema } },
      preHandler: auth,
      config: { rateLimit: { max: 10, timeWindow: '1 minute' } }, // freine la recherche de codes au hasard
    },
    async (request, reply) => {
      const { code, name } = request.body;
      const terminal = db.prepare('SELECT id, owner_id FROM terminals WHERE claim_code_hash = ?').get(sha256(code).toString('hex')) as
        | { id: string; owner_id: string | null }
        | undefined;
      if (!terminal) throw httpError(404);
      if (terminal.owner_id) throw httpError(409, 'Ce terminal est déjà associé à un compte.');
      db.prepare('UPDATE terminals SET owner_id = ?, name = ? WHERE id = ?').run(request.user.id, name, terminal.id);
      journal('terminal.claimed', `Terminal associé à l'utilisateur ${request.user.id}`, terminal.id);
      return reply.code(201).send(toTerminal(db.prepare(`${SELECT} WHERE t.id = ?`).get(terminal.id) as Row));
    },
  );

  app.delete('/terminals/:id', { schema: { tags, summary: 'Dissocie un terminal de son compte', params: idParams }, preHandler: auth }, async (request, reply) => {
    if (!canSeeTerminal(request.user, request.params.id)) throw httpError(404);
    db.prepare('UPDATE terminals SET owner_id = NULL, lat = NULL, lon = NULL WHERE id = ?').run(request.params.id);
    journal('terminal.released', `Terminal dissocié par l'utilisateur ${request.user.id}`, request.params.id);
    return reply.code(204).send();
  });

  app.put(
    '/terminals/:id/location',
    {
      schema: { tags, summary: 'Enregistre la position du jardin pour la météo (arrondie à environ 1 km)', params: idParams, body: locationBody },
      preHandler: auth,
      config: { rateLimit: { max: 10, timeWindow: '1 minute' } },
    },
    async (request, reply) => {
      const { id } = request.params;
      if (!canSeeTerminal(request.user, id)) throw httpError(404);
      const { lat, lon } = roundPosition(request.body); // arrondie ici aussi : on ne dépend pas de l'app
      db.prepare('UPDATE terminals SET lat = ?, lon = ? WHERE id = ?').run(lat, lon, id);
      journal('terminal.location', 'Position du jardin enregistrée', id);
      return reply.code(204).send();
    },
  );

  app.delete('/terminals/:id/location', { schema: { tags, summary: 'Supprime la position du jardin', params: idParams }, preHandler: auth }, async (request, reply) => {
    const { id } = request.params;
    if (!canSeeTerminal(request.user, id)) throw httpError(404);
    db.prepare('UPDATE terminals SET lat = NULL, lon = NULL WHERE id = ?').run(id);
    journal('terminal.location', 'Position du jardin supprimée', id);
    return reply.code(204).send();
  });

  app.post(
    '/terminals/:id/permit-join',
    {
      schema: {
        tags,
        summary: 'Ouvre l’appairage Zigbee (admin)',
        params: idParams,
        body: z.object({ seconds: z.number().int().min(1).max(254) }),
      },
      preHandler: [auth, requireAdmin],
    },
    async (request, reply) => {
      if (!canSeeTerminal(request.user, request.params.id)) throw httpError(404);
      if (!sendToTerminal(request.params.id, { type: 'permit_join', seconds: request.body.seconds })) {
        throw httpError(409, 'Le terminal est hors ligne.');
      }
      journal('terminal.permit_join', `Appairage ouvert ${request.body.seconds} s`, request.params.id);
      return reply.code(202).send();
    },
  );
}
