// Construction du serveur Fastify : plugins, sécurité, validation zod, routes.
import cors from '@fastify/cors';
import jwt from '@fastify/jwt';
import rateLimit from '@fastify/rate-limit';
import swagger from '@fastify/swagger';
import swaggerUi from '@fastify/swagger-ui';
import websocket from '@fastify/websocket';
import Fastify, { type FastifyBaseLogger, type FastifyError, type FastifyInstance, type FastifyTypeProvider, type RawServerDefault } from 'fastify';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { z } from 'zod';

import type { Config } from './config.ts';
import { registerAccountRoutes } from './routes/account.ts';
import { registerAdminRoutes } from './routes/admin.ts';
import { registerDemoRoutes } from './routes/demo.ts';
import { registerDeviceRoutes } from './routes/devices.ts';
import { registerGardenRoutes } from './routes/garden.ts';
import { registerPublicRoutes } from './routes/public.ts';
import { registerRealtimeRoute } from './routes/realtime.ts';
import { registerTerminalApiRoutes } from './routes/terminal-api.ts';
import { registerTerminalRoutes } from './routes/terminals.ts';
import { createAutomation, type Automation } from './services/automation.ts';

// Les schémas des routes sont des schémas zod : `request.body` est typé et validé automatiquement.
interface ZodTypeProvider extends FastifyTypeProvider {
  validator: this['schema'] extends z.ZodType ? z.output<this['schema']> : unknown;
  serializer: this['schema'] extends z.ZodType ? z.input<this['schema']> : unknown;
}

export type App = FastifyInstance<RawServerDefault, IncomingMessage, ServerResponse, FastifyBaseLogger, ZodTypeProvider>;

const MESSAGES: Record<number, string> = {
  400: 'Requête invalide.',
  401: 'Authentification requise.',
  403: 'Accès refusé.',
  404: 'Introuvable.',
  409: 'Conflit.',
  413: 'Requête trop volumineuse.',
  429: 'Trop de tentatives. Réessayez plus tard.',
};

export async function buildApp(config: Config): Promise<{ app: App; automation: Automation }> {
  const app = Fastify({
    logger: {
      level: config.LOG_LEVEL,
      // Jamais de jeton ni de clé dans les journaux.
      redact: ['req.headers.authorization'],
    },
    trustProxy: config.trustProxy,
    bodyLimit: 512 * 1024,
  }).withTypeProvider<ZodTypeProvider>();

  app.setValidatorCompiler(({ schema }) => (data) => {
    const result = (schema as z.ZodType).safeParse(data);
    return result.success ? { value: result.data } : { error: result.error };
  });
  app.setSerializerCompiler(() => (data) => JSON.stringify(data));

  // Réponse d'erreur générique : aucun détail interne (pile, SQL, message zod) ne sort de l'API.
  app.setErrorHandler((error: FastifyError & { publicMessage?: string }, request, reply) => {
    const status = error.statusCode && error.statusCode >= 400 && error.statusCode < 500 ? error.statusCode : 500;
    if (status === 500) request.log.error(error);
    return reply.code(status).send({ error: error.publicMessage ?? MESSAGES[status] ?? 'Erreur interne.' });
  });
  app.setNotFoundHandler((_request, reply) => reply.code(404).send({ error: MESSAGES[404] }));

  // En-têtes de sécurité basiques (l'API ne sert que du JSON, sauf la doc /docs).
  app.addHook('onSend', async (_request, reply) => {
    reply.header('X-Content-Type-Options', 'nosniff');
    reply.header('X-Frame-Options', 'DENY');
    reply.header('Referrer-Policy', 'no-referrer');
    reply.header('Strict-Transport-Security', 'max-age=31536000');
  });

  // Pas d'origine listée = aucun site web n'est autorisé (l'app mobile n'est pas concernée par CORS).
  await app.register(cors, {
    origin: config.corsOrigins.length ? config.corsOrigins : false,
    methods: ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE'], // par défaut : GET, HEAD et POST seulement
  });
  // Clé = IP du client (la vraie IP derrière le proxy si TRUST_PROXY=true). Repli si absente (connexion déjà fermée, tests).
  await app.register(rateLimit, { global: false, keyGenerator: (request) => request.ip ?? 'inconnue' });
  await app.register(jwt, { secret: config.JWT_SECRET, sign: { expiresIn: config.JWT_EXPIRES_IN } });
  await app.register(websocket, { options: { maxPayload: 64 * 1024 } });

  await app.register(swagger, {
    openapi: {
      info: { title: 'Goutte à Goutte – API', version: '1.0.0', description: 'Contrat complet : Docs/api-contrat.md' },
      components: {
        securitySchemes: {
          bearer: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' },
          terminal: { type: 'apiKey', in: 'header', name: 'Authorization', description: 'Terminal <TERMINAL_ID>:<TERMINAL_KEY>' },
        },
      },
    },
    // Convertit les schémas zod en JSON Schema pour la documentation.
    transform: ({ schema, url }) => {
      if (!schema) return { schema, url };
      const toJson = (s: unknown, io: 'input' | 'output') =>
        s instanceof z.ZodType ? z.toJSONSchema(s, { io, unrepresentable: 'any' }) : s;
      const { body, querystring, params, response, ...rest } = schema as Record<string, unknown>;
      return {
        url,
        schema: {
          ...rest,
          ...(body !== undefined && { body: toJson(body, 'input') }),
          ...(querystring !== undefined && { querystring: toJson(querystring, 'input') }),
          ...(params !== undefined && { params: toJson(params, 'input') }),
          ...(response !== undefined && {
            response: Object.fromEntries(Object.entries(response as object).map(([code, s]) => [code, toJson(s, 'output')])),
          }),
        },
      };
    },
  });
  await app.register(swaggerUi, { routePrefix: '/docs' });

  const automation = createAutomation(config);

  app.get('/health', { schema: { tags: ['système'], summary: 'État du service (sans authentification)' } }, async () => ({ status: 'ok' }));
  registerAccountRoutes(app);
  registerDeviceRoutes(app);
  registerGardenRoutes(app, automation, config);
  registerTerminalRoutes(app);
  registerTerminalApiRoutes(app, automation);
  registerAdminRoutes(app);
  registerDemoRoutes(app);
  registerPublicRoutes(app, config);
  registerRealtimeRoute(app);

  return { app, automation };
}
