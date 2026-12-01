// Connexion, déconnexion, compte et jetons push.
import { randomUUID } from 'node:crypto';

import { z } from 'zod';

import type { App } from '../app.ts';
import { authenticate, DUMMY_HASH, httpError, verifyPassword } from '../auth.ts';
import { db, journal, now } from '../db.ts';
import { userSchema, type Role } from '../schemas.ts';

const loginBody = z.object({ email: z.string().trim().max(254), password: z.string().min(1).max(200) });
const pushTokenBody = z.object({ token: z.string().regex(/^Expo(nent)?PushToken\[.+\]$/).max(200), platform: z.enum(['android', 'ios']) });
const tags = ['compte'];

export function registerAccountRoutes(app: App) {
  const auth = authenticate(app);

  app.post(
    '/auth/login',
    {
      schema: { tags, summary: 'Connexion', body: loginBody, response: { 200: z.object({ token: z.string(), user: userSchema }) } },
      // Limite stricte : freine les essais de mots de passe en série.
      config: { rateLimit: { max: 5, timeWindow: '1 minute' } },
    },
    async (request) => {
      const { email, password } = request.body;
      const user = db.prepare('SELECT id, email, name, role, password_hash, token_version FROM users WHERE email = ?').get(email) as
        | { id: string; email: string; name: string; role: Role; password_hash: string; token_version: number }
        | undefined;
      // On vérifie toujours un hash (factice si l'email est inconnu) : même temps de réponse dans les deux cas.
      const ok = await verifyPassword(password, user?.password_hash ?? DUMMY_HASH);
      if (!user || !ok) throw httpError(401, 'Email ou mot de passe incorrect.');
      const token = app.jwt.sign({ sub: user.id, jti: randomUUID(), v: user.token_version });
      journal('auth.login', `Connexion de l'utilisateur ${user.id}`);
      return { token, user: { id: user.id, email: user.email, name: user.name, role: user.role } };
    },
  );

  app.post('/auth/logout', { schema: { tags, summary: 'Déconnexion (révoque le jeton)' }, preHandler: auth }, async (request, reply) => {
    db.prepare('INSERT OR IGNORE INTO revoked_tokens (jti, expires_at) VALUES (?, ?)').run(
      request.user.jti,
      new Date(request.user.exp * 1000).toISOString(),
    );
    return reply.code(204).send();
  });

  app.get('/me', { schema: { tags, summary: 'Compte connecté', response: { 200: userSchema } }, preHandler: auth }, async (request) => {
    const { id, email, name, role } = request.user;
    return { id, email, name, role };
  });

  app.post('/me/push-tokens', { schema: { tags, summary: 'Enregistre un jeton Expo Push', body: pushTokenBody }, preHandler: auth }, async (request, reply) => {
    const { token, platform } = request.body;
    // Idempotent ; si le téléphone change de compte, le jeton suit le nouveau compte.
    db.prepare(
      `INSERT INTO push_tokens (token, user_id, platform, created_at) VALUES (?, ?, ?, ?)
       ON CONFLICT(token) DO UPDATE SET user_id = excluded.user_id, platform = excluded.platform`,
    ).run(token, request.user.id, platform, now());
    return reply.code(204).send();
  });

  app.delete(
    '/me/push-tokens/:token',
    { schema: { tags, summary: 'Supprime un jeton push', params: z.object({ token: z.string().max(200) }) }, preHandler: auth },
    async (request, reply) => {
      db.prepare('DELETE FROM push_tokens WHERE token = ? AND user_id = ?').run(request.params.token, request.user.id);
      return reply.code(204).send();
    },
  );
}
