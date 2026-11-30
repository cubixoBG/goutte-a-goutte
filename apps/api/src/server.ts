// Point d'entrée : `npm run dev` / `npm start`.
import { buildApp } from './app.ts';
import { loadConfig } from './config.ts';

let config;
try {
  config = loadConfig();
} catch (error) {
  // Refus de démarrer avec une configuration dangereuse (ex. JWT_SECRET absent ou trop court).
  console.error((error as Error).message);
  process.exit(1);
}

const { app, automation } = await buildApp(config);
const stopJobs = automation.start();

// Arrêt propre (redéploiement chez l'hébergeur) : on termine les requêtes en cours.
for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, async () => {
    stopJobs();
    await app.close();
    process.exit(0);
  });
}

await app.listen({ port: config.PORT, host: config.HOST });
