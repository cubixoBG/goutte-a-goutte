// Alerte = ligne en base + message temps réel + notification push.
import { randomUUID } from 'node:crypto';

import { db, journal, now } from '../db.ts';
import type { Alert } from '../schemas.ts';
import { pushToTerminalAudience } from './push.ts';
import { broadcast } from './realtime.ts';

const DEDUP_MINUTES = 10;

export function createAlert(
  terminalId: string,
  ruleId: string | null,
  kind: Alert['kind'],
  title: string,
  message: string,
  { dedupe = true } = {}, // false : démonstration, qu'on doit pouvoir rejouer tout de suite
) {
  // Anti-spam : une commande non confirmée est renvoyée, mais l'alerte ne part qu'une fois.
  const since = new Date(Date.now() - DEDUP_MINUTES * 60_000).toISOString();
  if (dedupe && db.prepare('SELECT 1 FROM alerts WHERE terminal_id = ? AND title = ? AND created_at > ?').get(terminalId, title, since)) return;

  const alert: Alert = { id: randomUUID(), kind, title, message, createdAt: now() };
  db.prepare('INSERT INTO alerts (id, terminal_id, rule_id, kind, title, message, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)').run(
    alert.id,
    terminalId,
    ruleId,
    kind,
    title,
    message,
    alert.createdAt,
  );
  journal('alert', `${title} : ${message}`, terminalId);
  broadcast(terminalId, { type: 'alert', alert });
  void pushToTerminalAudience(terminalId, title, message);
}
