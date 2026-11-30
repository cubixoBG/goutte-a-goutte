// Pluie prévue sur les 12 prochaines heures, via Open-Meteo (gratuit, sans clé).
import { journal } from '../db.ts';

const CACHE_MS = 30 * 60_000;
const RETRY_MS = 5 * 60_000; // après un échec, on réessaie plus tôt
let cache: { at: number; mm: number | null } | null = null;

/** Cumul de pluie prévu en mm, ou null si inconnu (pas de coordonnées, API injoignable). */
export async function rainNext12h(garden: { lat: number; lon: number } | null): Promise<number | null> {
  if (!garden) return null;
  if (cache && Date.now() - cache.at < (cache.mm === null ? RETRY_MS : CACHE_MS)) return cache.mm;

  let mm: number | null = null;
  try {
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${garden.lat}&longitude=${garden.lon}&hourly=precipitation&forecast_hours=12`;
    const response = await fetch(url, { signal: AbortSignal.timeout(5_000) });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const body = (await response.json()) as { hourly?: { precipitation?: (number | null)[] } };
    const hours = body.hourly?.precipitation;
    if (!Array.isArray(hours)) throw new Error('réponse inattendue');
    mm = hours.reduce<number>((sum, v) => sum + (v ?? 0), 0);
  } catch (error) {
    // Météo indisponible : on continue comme s'il n'y avait « pas de pluie connue ».
    journal('weather.error', `Météo indisponible : ${(error as Error).message}`);
  }
  cache = { at: Date.now(), mm };
  return mm;
}
