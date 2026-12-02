// Notifications push via l'API Expo Push. Jamais bloquant : une erreur est journalisée, pas propagée.
import { db, journal } from '../db.ts';

const EXPO_PUSH_URL = 'https://exp.host/--/api/v2/push/send';

type Ticket = { status: 'ok' | 'error'; details?: { error?: string } };

/** Envoie la notification au propriétaire du terminal et aux admins. */
export async function pushToTerminalAudience(terminalId: string | null, title: string, body: string) {
  const tokens = (
    db
      .prepare(
        `SELECT DISTINCT p.token FROM push_tokens p JOIN users u ON u.id = p.user_id
         WHERE u.role = 'admin' OR u.id = (SELECT owner_id FROM terminals WHERE id = ?)`,
      )
      .all(terminalId) as { token: string }[]
  ).map((r) => r.token);
  if (tokens.length === 0) return;

  try {
    // shortcut: Expo accepte 100 messages par requête ; au-delà il faudrait découper (inutile pour un jardin).
    const response = await fetch(EXPO_PUSH_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(tokens.map((to) => ({ to, title, body, sound: 'default' }))),
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) throw new Error(`Expo Push HTTP ${response.status}`);
    const { data } = (await response.json()) as { data: Ticket[] };
    // Les tickets sont dans le même ordre que les messages envoyés.
    data.forEach((ticket, i) => {
      if (ticket.details?.error === 'DeviceNotRegistered') db.prepare('DELETE FROM push_tokens WHERE token = ?').run(tokens[i]);
    });
  } catch (error) {
    journal('push.error', `Échec de l'envoi push : ${(error as Error).message}`, terminalId);
  }
}
