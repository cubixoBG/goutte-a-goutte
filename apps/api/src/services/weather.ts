// Météo du jardin, via Open-Meteo (gratuit, sans clé) : temps actuel et pluie prévue sur 12 heures.
import { z } from 'zod';

import type { Config } from '../config.ts';
import { db, journal } from '../db.ts';

const CACHE_MS = 30 * 60_000;
const RETRY_MS = 5 * 60_000; // après un échec, on réessaie plus tôt
const CACHE_SIZE = 50;

export type Position = { lat: number; lon: number };
export type Weather = { rainMm: number; temperature: number | null; code: number | null; updatedAt: string };

/** Environ 1 km : assez précis pour la météo, sans donner l'adresse exacte. */
export const roundPosition = ({ lat, lon }: Position): Position => ({ lat: Math.round(lat * 100) / 100, lon: Math.round(lon * 100) / 100 });

/** Position enregistrée depuis l'app, sinon celle de la configuration (GARDEN_LAT / GARDEN_LON). */
export function gardenPosition(terminalId: string, config: Config): Position | null {
  const row = db.prepare('SELECT lat, lon FROM terminals WHERE id = ?').get(terminalId) as { lat: number | null; lon: number | null } | undefined;
  const position = row && row.lat !== null && row.lon !== null ? { lat: row.lat, lon: row.lon } : config.garden;
  return position && roundPosition(position);
}

const number = z.number().nullish().transform((v) => v ?? null);
const responseSchema = z.object({
  current: z.object({ temperature_2m: number, weather_code: number }),
  hourly: z.object({ precipitation: z.array(z.number().nullable()) }),
});

async function load({ lat, lon }: Position): Promise<Weather | null> {
  try {
    const query = `latitude=${lat}&longitude=${lon}&current=temperature_2m,weather_code&hourly=precipitation&forecast_hours=12`;
    const response = await fetch(`https://api.open-meteo.com/v1/forecast?${query}`, { signal: AbortSignal.timeout(5_000) });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const { current, hourly } = responseSchema.parse(await response.json());
    return {
      rainMm: hourly.precipitation.reduce<number>((sum, v) => sum + (v ?? 0), 0),
      temperature: current.temperature_2m,
      code: current.weather_code,
      updatedAt: new Date().toISOString(),
    };
  } catch (error) {
    // Météo indisponible : on continue comme s'il n'y avait « pas de pluie connue ». Jamais de position dans le journal.
    journal('weather.error', `Météo indisponible : ${error instanceof z.ZodError ? 'réponse inattendue' : (error as Error).message}`);
    return null;
  }
}

// La requête elle-même est gardée : plusieurs demandes simultanées n'en envoient qu'une.
const cache = new Map<string, { expires: number; weather: Promise<Weather | null> }>();

/** Météo actuelle, ou null si la position ou la météo est inconnue. */
export async function getWeather(position: Position | null): Promise<Weather | null> {
  if (!position) return null;
  const key = `${position.lat},${position.lon}`;
  const cached = cache.get(key);
  if (cached && cached.expires > Date.now()) return cached.weather;

  if (cache.size >= CACHE_SIZE) cache.clear();
  const entry = { expires: Date.now() + CACHE_MS, weather: load(position) };
  cache.set(key, entry);
  const weather = await entry.weather;
  if (!weather) entry.expires = Date.now() + RETRY_MS;
  return weather;
}
