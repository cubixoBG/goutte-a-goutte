// Commandes reçues de l'API par WebSocket sortant (le Pi n'ouvre aucun port).
import WebSocket from 'ws';
import { z } from 'zod';
import type { Config } from './config.js';
import { log, logError } from './log.js';

// Seuls ces deux messages peuvent déclencher une publication MQTT ; tout le reste est refusé.
export const serverMessageSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('command'),
    commandId: z.string().min(1),
    ieee: z.string().min(1),
    payload: z.record(z.string(), z.unknown()),
  }),
  z.object({
    type: z.literal('permit_join'),
    seconds: z.number().int().min(0).max(254), // 254 = maximum accepté par Zigbee2MQTT
  }),
]);

export type ServerMessage = z.infer<typeof serverMessageSchema>;

/** Texte brut reçu → message validé, ou null s'il est invalide. */
export function parseServerMessage(raw: string): ServerMessage | null {
  try {
    const result = serverMessageSchema.safeParse(JSON.parse(raw));
    return result.success ? result.data : null;
  } catch {
    return null;
  }
}

/** Message validé → publication MQTT à faire, ou erreur (ieee inconnu). */
export function toMqttPublish(
  msg: ServerMessage,
  baseTopic: string,
  nameByIeee: ReadonlyMap<string, string>,
): { topic: string; payload: string } | { error: string } {
  if (msg.type === 'permit_join') {
    return { topic: `${baseTopic}/bridge/request/permit_join`, payload: JSON.stringify({ time: msg.seconds }) };
  }
  const name = nameByIeee.get(msg.ieee);
  if (!name) return { error: `appareil inconnu : ${msg.ieee}` };
  return { topic: `${baseTopic}/${name}/set`, payload: JSON.stringify(msg.payload) };
}

/**
 * Garde une connexion WebSocket ouverte vers l'API, avec reconnexion automatique.
 * `onMessage` reçoit chaque message validé et une fonction pour répondre.
 */
export function connectRealtime(
  config: Config,
  onMessage: (msg: ServerMessage, reply: (data: object) => void) => void,
): void {
  const url = config.API_URL.replace(/^http/, 'ws') + '/terminal/realtime';
  let attempt = 0;

  function connect(): void {
    const ws = new WebSocket(url);

    ws.on('open', () => {
      // La clé passe dans le premier message, jamais dans l'URL (qui finirait dans les journaux).
      ws.send(JSON.stringify({ type: 'auth', terminalId: config.TERMINAL_ID, key: config.TERMINAL_KEY }));
      attempt = 0;
      log('Temps réel : connexion ouverte, authentification envoyée');
    });

    ws.on('message', (data) => {
      const msg = parseServerMessage(data.toString());
      if (!msg) {
        log('Temps réel : message ignoré (format non reconnu)');
        return;
      }
      onMessage(msg, (reply) => {
        if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(reply));
      });
    });

    ws.on('error', (err) => logError('Temps réel : erreur', err));

    ws.on('close', (code) => {
      let delay: number;
      if (code === 4401) {
        // Clé refusée : inutile d'insister toutes les secondes, il faut corriger le .env.
        delay = 5 * 60_000;
        logError('Temps réel : clé du terminal refusée (4401). Vérifiez TERMINAL_ID et TERMINAL_KEY. Nouvel essai dans 5 min');
      } else {
        // Backoff exponentiel plafonné à 60 s + hasard pour éviter que tous les terminaux reviennent ensemble.
        delay = Math.min(1000 * 2 ** attempt, 60_000) + Math.random() * 1000;
        attempt++;
        log(`Temps réel : déconnecté (code ${code}), reconnexion dans ${Math.round(delay / 1000)} s`);
      }
      setTimeout(connect, delay);
    });
  }

  connect();
}
