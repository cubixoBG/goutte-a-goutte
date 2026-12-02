import { z } from 'zod';

z.config(z.locales.fr()); // messages de validation en français

const schema = z.object({
  API_URL: z.url(),
  TERMINAL_ID: z.string().min(1),
  TERMINAL_KEY: z.string().min(1),
  MQTT_URL: z.string().min(1).default('mqtt://localhost:1883'),
  MQTT_USER: z.string().min(1),
  MQTT_PASSWORD: z.string().min(1),
  Z2M_BASE_TOPIC: z.string().min(1).default('zigbee2mqtt'),
  QUEUE_PATH: z.string().min(1).default('./data/queue.jsonl'),
  ALLOW_INSECURE_API: z.enum(['true', 'false']).default('false'),
});

export type Config = z.infer<typeof schema>;

/** Valide la configuration ; lève une erreur lisible (sans jamais recopier les valeurs secrètes). */
export function parseConfig(env: Record<string, string | undefined>): Config {
  const result = schema.safeParse(env);
  if (!result.success) {
    const lines = result.error.issues.map((i) => `  - ${i.path.join('.')} : ${i.message}`);
    throw new Error(`Configuration invalide (fichier .env) :\n${lines.join('\n')}`);
  }
  const config = result.data;
  // Sans HTTPS, la clé du terminal circulerait en clair sur le réseau.
  if (!config.API_URL.startsWith('https://') && config.ALLOW_INSECURE_API !== 'true') {
    throw new Error(
      'API_URL doit commencer par https://. Pour un test local uniquement, ajoutez ALLOW_INSECURE_API=true.',
    );
  }
  // Retire le « / » final pour pouvoir écrire API_URL + '/terminal/...'
  config.API_URL = config.API_URL.replace(/\/+$/, '');
  return config;
}
