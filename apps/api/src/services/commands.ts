// Commandes vers les actionneurs : API → passerelle (WebSocket) → Zigbee2MQTT.
import { randomUUID } from 'node:crypto';

import { httpError } from '../auth.ts';
import { journal } from '../db.ts';
import type { Device, StateValue } from '../schemas.ts';
import { broadcast, sendToTerminal } from './realtime.ts';

const PENDING_MS = 15_000;
const ackRoutes = new Map<string, string>(); // commandId → terminalId (pour renvoyer le résultat aux bonnes apps)
const lastCommandAt = new Map<string, number>(); // deviceId → date d'envoi

/** Mode et durée prévus du prochain arrosage, appliqués quand la pompe confirme qu'elle est allumée. */
export const pendingStarts = new Map<string, { mode: 'auto' | 'manual'; durationMin: number | null }>();

/** Arrêts demandés et pas encore confirmés : appareil → date de la première demande (alerte « la pompe ne s'arrête pas »). */
export const stopRequests = new Map<string, Date>();

export function sendDeviceCommand(
  device: Device,
  ieee: string,
  capability: string,
  value: StateValue,
  start?: { mode: 'auto' | 'manual'; durationMin: number | null },
): string {
  // Noté avant l'envoi : un arrêt qui ne peut pas partir doit aussi déclencher l'alerte.
  if (start) stopRequests.delete(device.id);
  else if (capability === 'state' && value === (device.capabilities.find((c) => c.name === 'state')?.valueOff ?? false)) {
    if (!stopRequests.has(device.id)) stopRequests.set(device.id, new Date());
  }
  const commandId = randomUUID();
  lastCommandAt.set(device.id, Date.now()); // même en cas d'échec : le moteur ne réessaie pas en boucle
  const sent = sendToTerminal(device.terminalId, { type: 'command', commandId, ieee, payload: { [capability]: value } });
  if (!sent) throw httpError(409, 'Le terminal est hors ligne : commande impossible.');

  ackRoutes.set(commandId, device.terminalId);
  setTimeout(() => ackRoutes.delete(commandId), 60_000).unref(); // ack jamais reçu : on oublie
  if (start) pendingStarts.set(device.id, start);
  journal('command', `${device.name} : ${capability} = ${JSON.stringify(value)}`, device.terminalId, device.id);
  return commandId;
}

/** Une commande vient d'être envoyée à cet appareil : le moteur attend sa confirmation avant d'en renvoyer. */
export const commandPending = (deviceId: string) => Date.now() - (lastCommandAt.get(deviceId) ?? 0) < PENDING_MS;

/** Accusé de réception de la passerelle → `command.result` vers les apps. */
export function handleAck(terminalId: string, ack: { commandId: string; ok: boolean; error?: string }) {
  if (ackRoutes.get(ack.commandId) !== terminalId) return; // inconnu ou envoyé par un autre terminal
  ackRoutes.delete(ack.commandId);
  if (!ack.ok) journal('command.error', `Commande refusée par le terminal : ${ack.error ?? 'sans détail'}`, terminalId);
  broadcast(terminalId, { type: 'command.result', commandId: ack.commandId, ok: ack.ok, ...(ack.error && { error: ack.error }) });
}
