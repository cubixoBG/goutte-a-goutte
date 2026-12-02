// Back-office : parc, utilisateurs, règles « si … alors … » et journal. Réservé aux administrateurs.
import { randomUUID } from 'node:crypto';

import { z } from 'zod';

import type { App } from '../app.ts';
import { authenticate, hashPassword, httpError, requireAdmin } from '../auth.ts';
import { db, journal, now } from '../db.ts';
import { customRuleBody } from '../rules/custom.ts';
import { deviceSchema, idParams, MIN_PASSWORD, terminalSchema, userSchema } from '../schemas.ts';
import { checkCustomRule, listCustomRules, resetCustomRule } from '../services/custom-rules.ts';
import { adminDevices, pumpCapability } from '../services/devices.ts';
import { closeUserClients, setClientRole } from '../services/realtime.ts';
import { listTerminals } from './terminals.ts';

const tags = ['back-office (admin)'];
const name = z.string().trim().min(1).max(60);
const role = z.enum(['admin', 'user']);
const password = z.string().min(MIN_PASSWORD).max(200);
const notEmpty = (body: object) => Object.values(body).some((v) => v !== undefined);

const adminDeviceSchema = deviceSchema.extend({ ieee: z.string(), disabled: z.boolean(), originalName: z.string() });
const adminTerminalSchema = terminalSchema.extend({ ownerId: z.string().nullable() });
const adminUserSchema = userSchema.extend({ createdAt: z.string() });
const customRuleSchema = customRuleBody.safeExtend({ id: z.string() });

const isoDate = z.iso.datetime({ offset: true }).transform((d) => new Date(d).toISOString());
const journalQuery = z.object({
  type: z.string().max(64).optional(),
  deviceId: z.string().max(100).optional(),
  from: isoDate.optional(),
  to: isoDate.optional(),
  before: z.coerce.number().int().positive().optional(), // page suivante : identifiant de la dernière ligne reçue
  limit: z.coerce.number().int().min(1).max(200).default(50),
});
const journalEntry = z.object({
  id: z.number(),
  ts: z.string(),
  type: z.string(),
  deviceId: z.string().nullable(),
  deviceName: z.string().nullable(),
  message: z.string(),
});

const USER_COLUMNS = 'id, email, name, role, created_at AS createdAt';
type AdminUser = z.infer<typeof adminUserSchema>;

export function registerAdminRoutes(app: App) {
  const preHandler = [authenticate(app), requireAdmin];

  // --- Parc ---

  app.get('/admin/devices', { schema: { tags, summary: 'Tous les appareils, même désactivés', response: { 200: z.array(adminDeviceSchema) } }, preHandler }, async () =>
    adminDevices(),
  );

  app.patch(
    '/admin/devices/:id',
    {
      schema: {
        tags,
        summary: 'Renomme un appareil, change son lieu ou le désactive',
        description: '`name: null` reprend le nom de Zigbee2MQTT. La prise de la pompe ne peut pas être désactivée.',
        params: idParams,
        body: z.strictObject({ name: name.nullable().optional(), zone: name.nullable().optional(), disabled: z.boolean().optional() }).refine(notEmpty),
        response: { 200: adminDeviceSchema },
      },
      preHandler,
    },
    async (request) => {
      const find = () => adminDevices().find((d) => d.id === request.params.id);
      const device = find();
      if (!device) throw httpError(404);
      const { body } = request;
      // Désactivée, elle ne serait plus suivie par les arrêts automatiques et les sécurités.
      if (body.disabled && pumpCapability(device)) throw httpError(409, 'La prise de la pompe ne peut pas être désactivée, par sécurité.');
      const customName = body.name === undefined ? (device.name === device.originalName ? null : device.name) : body.name;
      db.prepare('UPDATE devices SET custom_name = ?, zone = ?, disabled = ? WHERE id = ?').run(
        customName,
        body.zone === undefined ? device.zone : body.zone,
        Number(body.disabled ?? device.disabled),
        device.id,
      );
      journal('device.updated', `${device.name} modifié par ${request.user.id}`, device.terminalId, device.id);
      return find()!;
    },
  );

  const terminals = () => {
    const owners = new Map((db.prepare('SELECT id, owner_id FROM terminals').all() as { id: string; owner_id: string | null }[]).map((t) => [t.id, t.owner_id]));
    return listTerminals({ id: '', role: 'admin' }).map((t) => ({ ...t, ownerId: owners.get(t.id) ?? null }));
  };

  app.get('/admin/terminals', { schema: { tags, summary: 'Tous les terminaux et leur propriétaire', response: { 200: z.array(adminTerminalSchema) } }, preHandler }, async () =>
    terminals(),
  );

  app.patch(
    '/admin/terminals/:id',
    {
      schema: {
        tags,
        summary: 'Renomme un terminal ou change son propriétaire (droits d’accès)',
        params: idParams,
        body: z.strictObject({ name: name.max(40).optional(), ownerId: z.string().max(100).nullable().optional() }).refine(notEmpty),
        response: { 200: adminTerminalSchema },
      },
      preHandler,
    },
    async (request) => {
      const find = () => terminals().find((t) => t.id === request.params.id);
      const terminal = find();
      if (!terminal) throw httpError(404);
      const { name: newName = terminal.name, ownerId = terminal.ownerId } = request.body;
      if (ownerId && !db.prepare('SELECT 1 FROM users WHERE id = ?').get(ownerId)) throw httpError(400, 'Ce compte n’existe pas.');
      db.prepare('UPDATE terminals SET name = ?, owner_id = ? WHERE id = ?').run(newName, ownerId, terminal.id);
      journal('terminal.updated', `Terminal modifié par ${request.user.id}`, terminal.id);
      return find()!;
    },
  );

  // --- Utilisateurs ---

  const findUser = (id: string) => db.prepare(`SELECT ${USER_COLUMNS} FROM users WHERE id = ?`).get(id) as AdminUser | undefined;

  app.get('/admin/users', { schema: { tags, summary: 'Comptes', response: { 200: z.array(adminUserSchema) } }, preHandler }, async () =>
    db.prepare(`SELECT ${USER_COLUMNS} FROM users ORDER BY created_at`).all() as AdminUser[],
  );

  app.post(
    '/admin/users',
    {
      schema: { tags, summary: 'Crée un compte', body: z.strictObject({ email: z.email().max(254), name, role, password }), response: { 201: adminUserSchema } },
      preHandler,
    },
    async (request, reply) => {
      const { email, name: userName, role: userRole, password: secret } = request.body;
      const id = randomUUID();
      const hash = await hashPassword(secret);
      // L'unicité est vérifiée par la base : deux créations simultanées ne peuvent pas passer toutes les deux.
      const { changes } = db
        .prepare('INSERT INTO users (id, email, name, role, password_hash, created_at) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT (email) DO NOTHING')
        .run(id, email.toLowerCase(), userName, userRole, hash, now());
      if (!changes) throw httpError(409, 'Un compte existe déjà avec cet e-mail.');
      journal('user.created', `Compte ${userRole} ${id} créé par ${request.user.id}`);
      return reply.code(201).send(findUser(id)!);
    },
  );

  app.patch(
    '/admin/users/:id',
    {
      schema: {
        tags,
        summary: 'Modifie le nom, le rôle ou le mot de passe',
        description: 'Un nouveau mot de passe déconnecte toutes les sessions du compte. On ne peut pas changer son propre rôle.',
        params: idParams,
        body: z.strictObject({ name: name.optional(), role: role.optional(), password: password.optional() }).refine(notEmpty),
        response: { 200: adminUserSchema },
      },
      preHandler,
    },
    async (request) => {
      const { id } = request.params;
      const { name: newName, role: newRole, password: secret } = request.body;
      const hash = secret ? await hashPassword(secret) : null;
      const user = findUser(id);
      if (!user) throw httpError(404);
      // Garde-fou : il reste toujours au moins un administrateur.
      if (id === request.user.id && newRole && newRole !== user.role) throw httpError(409, 'Vous ne pouvez pas changer votre propre rôle.');
      db.prepare('UPDATE users SET name = ?, role = ? WHERE id = ?').run(newName ?? user.name, newRole ?? user.role, id);
      if (newRole) setClientRole(id, newRole);
      if (hash) {
        db.transaction(() => {
          db.prepare('UPDATE users SET password_hash = ?, token_version = token_version + 1 WHERE id = ?').run(hash, id);
          db.prepare('DELETE FROM push_tokens WHERE user_id = ?').run(id); // l'ancien téléphone ne reçoit plus rien
        })();
        closeUserClients(id);
      }
      journal('user.updated', `Compte ${id} modifié par ${request.user.id}${hash ? ' (mot de passe changé)' : ''}`);
      return findUser(id)!;
    },
  );

  app.delete('/admin/users/:id', { schema: { tags, summary: 'Supprime un compte', params: idParams }, preHandler }, async (request, reply) => {
    const { id } = request.params;
    if (id === request.user.id) throw httpError(409, 'Vous ne pouvez pas supprimer votre propre compte.');
    const deleted = db.transaction(() => {
      db.prepare('UPDATE terminals SET lat = NULL, lon = NULL WHERE owner_id = ?').run(id); // la position de son jardin aussi
      return db.prepare('DELETE FROM users WHERE id = ?').run(id).changes;
    })();
    if (!deleted) throw httpError(404);
    closeUserClients(id);
    journal('user.deleted', `Compte ${id} supprimé par ${request.user.id}`);
    return reply.code(204).send();
  });

  // --- Règles « si … alors … » ---

  app.get('/admin/rules', { schema: { tags, summary: 'Règles personnalisées', response: { 200: z.array(customRuleSchema) } }, preHandler }, async () =>
    listCustomRules(),
  );

  app.post(
    '/admin/rules',
    { schema: { tags, summary: 'Crée une règle « si … alors … »', body: customRuleBody, response: { 201: customRuleSchema } }, preHandler },
    async (request, reply) => {
      checkCustomRule(request.body);
      const id = randomUUID();
      db.prepare('INSERT INTO custom_rules (id, device_id, definition, created_at) VALUES (?, ?, ?, ?)').run(
        id,
        request.body.when.deviceId,
        JSON.stringify(request.body),
        now(),
      );
      journal('rule.created', `Règle créée : ${request.body.name}`, null, request.body.when.deviceId);
      return reply.code(201).send({ id, ...request.body });
    },
  );

  app.put(
    '/admin/rules/:id',
    { schema: { tags, summary: 'Remplace une règle', params: idParams, body: customRuleBody, response: { 200: customRuleSchema } }, preHandler },
    async (request) => {
      const { id } = request.params;
      if (!db.prepare('SELECT 1 FROM custom_rules WHERE id = ?').get(id)) throw httpError(404);
      // Une règle dont le capteur n'est plus disponible doit pouvoir être désactivée.
      if (request.body.enabled) checkCustomRule(request.body);
      const known = db.prepare('SELECT 1 FROM devices WHERE id = ?').get(request.body.when.deviceId);
      if (!known) throw httpError(400, 'Ce capteur n’existe pas.');
      db.prepare('UPDATE custom_rules SET device_id = ?, definition = ? WHERE id = ?').run(request.body.when.deviceId, JSON.stringify(request.body), id);
      resetCustomRule(id);
      journal('rule.updated', `Règle modifiée : ${request.body.name}`, null, request.body.when.deviceId);
      return { id, ...request.body };
    },
  );

  app.delete('/admin/rules/:id', { schema: { tags, summary: 'Supprime une règle', params: idParams }, preHandler }, async (request, reply) => {
    const { id } = request.params;
    if (!db.prepare('DELETE FROM custom_rules WHERE id = ?').run(id).changes) throw httpError(404);
    resetCustomRule(id);
    journal('rule.deleted', `Règle ${id} supprimée`);
    return reply.code(204).send();
  });

  // --- Journal ---

  app.get(
    '/admin/journal',
    {
      schema: {
        tags,
        summary: 'Journal des événements, filtrable par type, capteur et période',
        querystring: journalQuery,
        response: { 200: z.object({ entries: z.array(journalEntry), types: z.array(z.string()) }) },
      },
      preHandler,
    },
    async (request) => {
      const { type = null, deviceId = null, from = null, to = null, before = null, limit } = request.query;
      const entries = db
        .prepare(
          `SELECT j.id, j.ts, j.type, j.device_id AS deviceId, COALESCE(d.custom_name, d.name) AS deviceName, j.message
           FROM journal j LEFT JOIN devices d ON d.id = j.device_id
           WHERE (@type IS NULL OR j.type = @type) AND (@deviceId IS NULL OR j.device_id = @deviceId)
             AND (@from IS NULL OR j.ts >= @from) AND (@to IS NULL OR j.ts <= @to) AND (@before IS NULL OR j.id < @before)
           ORDER BY j.id DESC LIMIT @limit`,
        )
        .all({ type, deviceId, from, to, before, limit }) as z.infer<typeof journalEntry>[];
      const types = (db.prepare('SELECT DISTINCT type FROM journal ORDER BY type').all() as { type: string }[]).map((t) => t.type);
      return { entries, types };
    },
  );
}
