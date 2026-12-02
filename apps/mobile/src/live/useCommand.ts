// Commande d'un actionneur avec retour d'état réel : on n'affiche rien d'« optimiste »,
// on attend que le temps réel confirme le nouvel état (ou signale un échec).
import { useRef, useState } from 'react';

import { api, realtime, userMessage, type StateValue } from '../api';

const CONFIRM_TIMEOUT_MS = 10_000;

class CommandError extends Error {}

export async function sendAndConfirm(deviceId: string, capability: string, value: StateValue, durationMin?: number) {
  let commandId: string | undefined;
  let off = () => {};
  let timer: ReturnType<typeof setTimeout> | undefined;
  const confirmation = new Promise<void>((resolve, reject) => {
    timer = setTimeout(() => reject(new CommandError('La prise n’a pas confirmé. Vérifiez qu’elle est branchée, puis réessayez.')), CONFIRM_TIMEOUT_MS);
    off = realtime.onMessage((m) => {
      if (m.type === 'device.state' && m.deviceId === deviceId && m.state[capability] === value) resolve();
      if (m.type === 'command.result' && m.commandId === commandId && !m.ok) reject(new CommandError('La prise a refusé la commande.'));
    });
  });
  confirmation.catch(() => {}); // évite un rejet non géré si l'envoi échoue avant
  try {
    commandId = await api.sendCommand(deviceId, capability, value, durationMin);
    await confirmation;
  } finally {
    clearTimeout(timer);
    off();
  }
}

export function useCommand() {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const busy = useRef(false); // anti double-tap, même entre deux rendus

  const send = async (deviceId: string, capability: string, value: StateValue, durationMin?: number) => {
    if (busy.current) return;
    busy.current = true;
    setPending(true);
    setError(null);
    try {
      await sendAndConfirm(deviceId, capability, value, durationMin);
    } catch (e) {
      setError(e instanceof CommandError ? e.message : userMessage(e));
    } finally {
      busy.current = false;
      setPending(false);
    }
  };

  return { send, pending, error };
}
