// Configuration lue dans les variables d'environnement, validée une fois au démarrage.
import { z } from 'zod';

const optionalNumber = z.preprocess((v) => (v === '' ? undefined : v), z.coerce.number().optional());

const envSchema = z.object({
  PORT: z.coerce.number().int().default(3000),
  HOST: z.string().default('0.0.0.0'),
  // Secret de signature des JWT : trop court, il serait devinable.
  JWT_SECRET: z.string().min(32, 'JWT_SECRET doit faire au moins 32 caractères'),
  JWT_EXPIRES_IN: z.string().default('7d'),
  CORS_ORIGINS: z.string().default(''),
  TRUST_PROXY: z.string().default('false'),
  GARDEN_LAT: optionalNumber,
  GARDEN_LON: optionalNumber,
  PUMP_FLOW_L_PER_MIN: z.coerce.number().positive().default(1.2),
  PUBLIC_TERMINAL_ID: z.string().default(''),
  RETENTION_DAYS: z.coerce.number().int().positive().default(90),
  LOG_LEVEL: z.string().default('info'),
});

export type Config = ReturnType<typeof loadConfig>;

export function loadConfig(env: NodeJS.ProcessEnv = process.env) {
  const parsed = envSchema.safeParse(env);
  if (!parsed.success) {
    // On ne cite que les noms de variables, jamais leur valeur.
    throw new Error(`Configuration invalide : ${parsed.error.issues.map((i) => `${i.path.join('.')} (${i.message})`).join(', ')}`);
  }
  const c = parsed.data;
  return {
    ...c,
    corsOrigins: c.CORS_ORIGINS.split(',').map((o) => o.trim()).filter(Boolean),
    // true = derrière un proxy (hébergeur HTTPS) : l'IP réelle vient de X-Forwarded-For.
    trustProxy: c.TRUST_PROXY === 'true',
    garden: c.GARDEN_LAT !== undefined && c.GARDEN_LON !== undefined ? { lat: c.GARDEN_LAT, lon: c.GARDEN_LON } : null,
  };
}
