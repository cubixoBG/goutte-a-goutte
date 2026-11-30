// Transforme un message MQTT d'appareil en événement au format commun envoyé à l'API.

export type Reading = number | boolean | string | null;

export type GatewayEvent = {
  ieee: string;
  readings: Record<string, Reading>;
  ts: string; // ISO, heure de réception sur le Pi
};

/** `<base>/<nom>/availability` → nom et disponibilité ; null pour tout autre message. */
export function parseAvailability(topic: string, payload: string, baseTopic: string): { name: string; online: boolean } | null {
  const suffix = '/availability';
  if (!topic.startsWith(baseTopic + '/') || !topic.endsWith(suffix)) return null;
  const name = topic.slice(baseTopic.length + 1, -suffix.length);
  if (!name) return null;
  let state: unknown = payload;
  try {
    state = (JSON.parse(payload) as { state?: unknown }).state;
  } catch {} // anciennes versions : texte brut
  return { name, online: state !== 'offline' };
}

/**
 * Retourne null si le message ne vient pas d'un appareil connu
 * (bridge/*, /set, /get, /availability, appareil pas encore listé…) ou ne contient aucune valeur utile.
 */
export function normalizeMessage(
  topic: string,
  payload: string,
  baseTopic: string,
  ieeeByName: ReadonlyMap<string, string>,
  now: Date = new Date(),
): GatewayEvent | null {
  if (!topic.startsWith(baseTopic + '/')) return null;
  const name = topic.slice(baseTopic.length + 1);
  if (name.startsWith('bridge/') || /\/(set|get|availability)(\/|$)/.test(name)) return null;
  // Un friendly_name peut contenir des « / » : on compare donc au nom complet.
  const ieee = ieeeByName.get(name);
  if (!ieee) return null;

  let data: unknown;
  try {
    data = JSON.parse(payload);
  } catch {
    return null;
  }
  if (typeof data !== 'object' || data === null || Array.isArray(data)) return null;

  // On ne garde que les valeurs simples ; les objets imbriqués (ex. « update ») sont ignorés.
  const readings: Record<string, Reading> = {};
  for (const [key, value] of Object.entries(data)) {
    if (value === null || ['number', 'boolean', 'string'].includes(typeof value)) {
      readings[key] = value as Reading;
    }
  }
  if (Object.keys(readings).length === 0) return null;
  return { ieee, readings, ts: now.toISOString() };
}
