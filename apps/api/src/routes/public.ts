// Données publiques du site vitrine, sans connexion. Désactivées tant que PUBLIC_TERMINAL_ID est vide.
// Uniquement des mesures du jardin : ni identifiant, ni nom, ni position, ni horaires d'arrosage.
import { z } from 'zod';

import type { App } from '../app.ts';
import { httpError } from '../auth.ts';
import type { Config } from '../config.ts';
import { db } from '../db.ts';
import { devicesOfTerminal, findAirSensor, findSoilProbe, numeric } from '../services/devices.ts';

const publicGardenSchema = z.object({
  soilMoisture: z.number().nullable(),
  soilTemperature: z.number().nullable(),
  airTemperature: z.number().nullable(),
  monthWaterLiters: z.number(),
  measuredAt: z.string().nullable(),
});

export function registerPublicRoutes(app: App, config: Config) {
  app.get(
    '/public/garden',
    {
      schema: { tags: ['public'], summary: 'Mesures du jardin pour le site vitrine (sans connexion)', response: { 200: publicGardenSchema } },
      config: { rateLimit: { max: 60, timeWindow: '1 minute' } },
    },
    async () => {
      const id = config.PUBLIC_TERMINAL_ID;
      if (!id || !db.prepare('SELECT 1 FROM terminals WHERE id = ?').get(id)) throw httpError(404);
      const devices = devicesOfTerminal(id);
      const soil = findSoilProbe(devices);
      const air = findAirSensor(devices);
      const soilMoisture = numeric(soil, 'soil_moisture');
      const soilTemperature = numeric(soil, 'temperature');
      const airTemperature = numeric(air, 'temperature');
      // La plus ancienne des dates affichées : on n'annonce jamais une mesure plus récente qu'elle ne l'est.
      const dates = [
        soil && (soilMoisture !== null || soilTemperature !== null) ? soil.lastSeen : null,
        air && airTemperature !== null ? air.lastSeen : null,
      ].filter((d) => d !== null);
      const monthStart = new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString();
      const water = db.prepare('SELECT SUM(water_liters) AS liters FROM waterings WHERE terminal_id = ? AND started_at >= ?').get(id, monthStart) as {
        liters: number | null;
      };
      return { soilMoisture, soilTemperature, airTemperature, monthWaterLiters: water.liters ?? 0, measuredAt: dates.sort()[0] ?? null };
    },
  );
}
