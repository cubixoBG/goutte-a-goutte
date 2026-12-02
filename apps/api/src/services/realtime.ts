// Connexions WebSocket ouvertes : apps (utilisateurs) et passerelles (terminaux).
import type { WebSocket } from 'ws';

import { db } from '../db.ts';
import type { Alert, Device, DeviceState, Role } from '../schemas.ts';

export type ServerMessage =
  | { type: 'device.state'; deviceId: string; state: DeviceState; ts: string }
  | { type: 'device.status'; deviceId: string; online: boolean; battery: number | null; lastSeen: string }
  | { type: 'device.added'; device: Device }
  | { type: 'alert'; alert: Alert }
  | { type: 'command.result'; commandId: string; ok: boolean; error?: string };

export type TerminalMessage =
  | { type: 'command'; commandId: string; ieee: string; payload: DeviceState }
  | { type: 'permit_join'; seconds: number };

const apps = new Set<{ socket: WebSocket; userId: string; role: Role }>();
const terminals = new Map<string, WebSocket>();

export function addAppClient(socket: WebSocket, user: { id: string; role: Role }) {
  const client = { socket, userId: user.id, role: user.role };
  apps.add(client);
  socket.on('close', () => apps.delete(client));
}

/** Compte supprimé ou mot de passe changé : ses connexions ouvertes sont fermées. */
export function closeUserClients(userId: string) {
  for (const client of apps) {
    if (client.userId !== userId) continue;
    apps.delete(client); // plus aucun message, même si la fermeture prend du temps
    client.socket.close(4401, 'auth');
  }
}

/** Le nouveau rôle s'applique aussi aux connexions déjà ouvertes. */
export function setClientRole(userId: string, role: Role) {
  for (const client of apps) if (client.userId === userId) client.role = role;
}

export function addTerminalClient(terminalId: string, socket: WebSocket) {
  terminals.get(terminalId)?.close(4000, 'remplacée'); // une seule connexion par terminal
  terminals.set(terminalId, socket);
  socket.on('close', () => {
    if (terminals.get(terminalId) === socket) terminals.delete(terminalId);
  });
}

/** Envoie aux apps qui ont le droit de voir ce terminal (propriétaire + admins). */
export function broadcast(terminalId: string, message: ServerMessage) {
  const row = db.prepare('SELECT owner_id FROM terminals WHERE id = ?').get(terminalId) as { owner_id: string | null } | undefined;
  const data = JSON.stringify(message);
  for (const client of apps) {
    if (client.role === 'admin' || client.userId === row?.owner_id) client.socket.send(data);
  }
}

/** false si la passerelle n'est pas connectée. */
export function sendToTerminal(terminalId: string, message: TerminalMessage): boolean {
  const socket = terminals.get(terminalId);
  if (!socket || socket.readyState !== socket.OPEN) return false;
  socket.send(JSON.stringify(message));
  return true;
}

// Ping régulier : les proxys HTTPS des hébergeurs coupent les connexions silencieuses.
export function keepAlive() {
  for (const socket of [...[...apps].map((c) => c.socket), ...terminals.values()]) {
    if (socket.readyState === socket.OPEN) socket.ping();
  }
}
