// Appareils de l'utilisateur : liste, historique, commandes.
import { z } from 'zod';

import type { App } from '../app.ts';
import { authenticate, httpError } from '../auth.ts';
import { db } from '../db.ts';
import { MAX_PUMP_MIN } from '../rules/engine.ts';
import { deviceSchema, idParams, stateValue, type Capability, type StateValue } from '../schemas.ts';
import { sendDeviceCommand } from '../services/commands.ts';
import { getVisibleDevice, visibleDevices } from '../services/devices.ts';

const historyQuery = z.object({ capability: z.string().min(1).max(64), period: z.enum(['24h', '7d']) });
const commandBody = z.object({
  capability: z.string().min(1).max(64),
  value: stateValue,
  durationMin: z.number().int().min(1).max(MAX_PUMP_MIN).optional(),
});
const tags = ['appareils'];

// 24 h → un point par 5 min, 7 j → un point par heure : assez pour une courbe sur téléphone.
const PERIODS = { '24h': { ms: 86_400_000, bucketMs: 5 * 60_000 }, '7d': { ms: 7 * 86_400_000, bucketMs: 3_600_000 } };

/** La valeur envoyée correspond-elle à ce que la capacité accepte ? */
function isValidValue(cap: Capability, value: StateValue): boolean {
  switch (cap.type) {
    case 'binary':
      return value === (cap.valueOn ?? true) || value === (cap.valueOff ?? false);
    case 'numeric':
      return typeof value === 'number' && (cap.min === undefined || value >= cap.min) && (cap.max === undefined || value <= cap.max);
    case 'enum':
      return typeof value === 'string' && (cap.values ?? []).includes(value);
    case 'text':
      return typeof value === 'string';
  }
}

/** Valeur stockée → nombre pour la courbe (binaire = 0/1), null si non convertible. */
function toNumber(cap: Capability | undefined, value: unknown): number | null {
  if (cap?.type === 'binary') return value === (cap.valueOn ?? true) || (cap.valueOn === true && value === 1) ? 1 : 0;
  return typeof value === 'number' ? value : null;
}

export function registerDeviceRoutes(app: App) {
  const auth = authenticate(app);

  app.get('/devices', { schema: { tags, summary: 'Appareils visibles', response: { 200: z.array(deviceSchema) } }, preHandler: auth }, async (request) =>
    visibleDevices(request.user),
  );

  app.get(
    '/devices/:id/history',
    {
      schema: {
        tags,
        summary: 'Historique numérique d’une capacité',
        params: idParams,
        querystring: historyQuery,
        response: { 200: z.object({ points: z.array(z.object({ ts: z.string(), value: z.number() })) }) },
      },
      preHandler: auth,
    },
    async (request) => {
      const { device } = getVisibleDevice(request.user, request.params.id);
      const { capability, period } = request.query;
      const cap = device.capabilities.find((c) => c.name === capability);
      const { ms, bucketMs } = PERIODS[period];
      const rows = db
        .prepare('SELECT ts, value FROM measurements WHERE device_id = ? AND capability = ? AND ts >= ? ORDER BY ts')
        .all(device.id, capability, new Date(Date.now() - ms).toISOString()) as { ts: string; value: unknown }[];

      // Moyenne par tranche de temps, horodatée au début de la tranche.
      const buckets = new Map<number, { sum: number; count: number }>();
      for (const row of rows) {
        const value = toNumber(cap, row.value);
        if (value === null) continue;
        const key = Math.floor(Date.parse(row.ts) / bucketMs) * bucketMs;
        const b = buckets.get(key) ?? { sum: 0, count: 0 };
        b.sum += value;
        b.count++;
        buckets.set(key, b);
      }
      const points = [...buckets].map(([key, b]) => ({ ts: new Date(key).toISOString(), value: Math.round((b.sum / b.count) * 100) / 100 }));
      return { points };
    },
  );

  app.post(
    '/devices/:id/commands',
    {
      schema: {
        tags,
        summary: 'Commande un actionneur (202 = reçue, pas exécutée)',
        description: '`durationMin` : l’API programme elle-même l’arrêt de la pompe (15 min maximum).',
        params: idParams,
        body: commandBody,
        response: { 202: z.object({ commandId: z.string() }) },
      },
      preHandler: auth,
    },
    async (request, reply) => {
      const { device, ieee } = getVisibleDevice(request.user, request.params.id);
      const { capability, value, durationMin } = request.body;
      const cap = device.capabilities.find((c) => c.name === capability);
      if (!cap || cap.access === 'read' || !isValidValue(cap, value)) throw httpError(400);
      // Un arrêt est toujours tenté : un statut « hors ligne » erroné ne doit pas laisser la pompe allumée.
      const turningOff = cap.type === 'binary' && value === (cap.valueOff ?? false);
      if (!device.online && !turningOff) throw httpError(409, 'L’appareil ou le terminal est hors ligne : commande impossible.');
      // Allumage d'un binaire : on mémorise la durée prévue, l'arrosage démarre à la confirmation réelle.
      const start = cap.type === 'binary' && value === (cap.valueOn ?? true) ? { mode: 'manual' as const, durationMin: durationMin ?? null } : undefined;
      const commandId = sendDeviceCommand(device, ieee, capability, value, start);
      return reply.code(202).send({ commandId });
    },
  );
}
