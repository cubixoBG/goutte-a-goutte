// Jardin : résumé, règles, historique d'arrosage, alertes.
import { z } from 'zod';

import type { App } from '../app.ts';
import { authenticate, httpError } from '../auth.ts';
import { db } from '../db.ts';
import { ruleParams } from '../rules/engine.ts';
import { parseJson } from '../services/automation.ts';
import { alertSchema, idParams, limitQuery, ruleSchema } from '../schemas.ts';
import type { Automation } from '../services/automation.ts';
import { findAirSensor, findPump, findSoilProbe, numeric, visibleDevices } from '../services/devices.ts';

const tags = ['jardin'];
// Filtre SQL réutilisé : terminaux visibles par l'utilisateur (paramètres : rôle, id).
const VISIBLE = "(? = 'admin' OR t.owner_id = ?)";

const summarySchema = z.object({
  soilMoisture: z.number().nullable(),
  soilTemperature: z.number().nullable(),
  airTemperature: z.number().nullable(),
  ideal: z.object({ min: z.number(), max: z.number() }),
  nextWatering: z.object({ status: z.enum(['scheduled', 'postponed', 'none']), reason: z.string().nullable() }),
  month: z.object({ waterLiters: z.number().nullable(), energyKwh: z.number().nullable() }),
});
const wateringSchema = z.object({
  id: z.string(),
  startedAt: z.string(),
  durationMin: z.number(),
  mode: z.enum(['auto', 'manual']),
  waterLiters: z.number().nullable(),
});

type RuleRow = { id: string; name: string; description: string; enabled: number };
const toRule = (r: RuleRow) => ({ id: r.id, name: r.name, description: r.description, enabled: r.enabled === 1 });

/** Énergie du mois = compteur `energy` (kWh cumulés) en fin de période − en début de période. */
function monthEnergy(deviceId: string, since: string): number | null {
  const q = (order: 'ASC' | 'DESC') =>
    db
      .prepare(`SELECT value FROM measurements WHERE device_id = ? AND capability = 'energy' AND ts >= ? ORDER BY ts ${order} LIMIT 1`)
      .get(deviceId, since) as { value: unknown } | undefined;
  const first = q('ASC')?.value;
  const last = q('DESC')?.value;
  if (typeof first !== 'number' || typeof last !== 'number') return null;
  // Compteur remis à zéro (prise débranchée) : on garde la dernière valeur.
  return Math.round((last >= first ? last - first : last) * 1000) / 1000;
}

export function registerGardenRoutes(app: App, automation: Automation) {
  const auth = authenticate(app);

  app.get('/garden/summary', { schema: { tags, summary: 'Résumé du jardin', response: { 200: summarySchema } }, preHandler: auth }, async (request) => {
    const user = request.user;
    const devices = visibleDevices(user);
    const probe = findSoilProbe(devices);
    const pump = findPump(devices);
    const terminalId = probe?.terminalId ?? pump?.device.terminalId;
    const nextWatering = terminalId ? await automation.nextWatering(terminalId) : { status: 'none' as const, reason: 'Aucun terminal associé.' };

    const params = db.prepare("SELECT params FROM rules WHERE id = 'smart_watering'").get() as { params: string } | undefined;
    const smart = ruleParams.smart_watering.safeParse(parseJson(params?.params));
    const monthStart = new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString();
    const water = db
      .prepare(`SELECT SUM(w.water_liters) AS liters FROM waterings w JOIN terminals t ON t.id = w.terminal_id WHERE ${VISIBLE} AND w.started_at >= ?`)
      .get(user.role, user.id, monthStart) as { liters: number | null };

    return {
      soilMoisture: numeric(probe, 'soil_moisture'),
      soilTemperature: numeric(probe, 'temperature'),
      airTemperature: numeric(findAirSensor(devices), 'temperature'),
      ideal: smart.success ? { min: smart.data.moistureBelow, max: smart.data.stopAbove } : { min: 30, max: 45 },
      nextWatering: { status: nextWatering.status, reason: nextWatering.reason },
      month: { waterLiters: water.liters ?? 0, energyKwh: pump ? monthEnergy(pump.device.id, monthStart) : null },
    };
  });

  app.get('/rules', { schema: { tags, summary: 'Règles automatiques', response: { 200: z.array(ruleSchema) } }, preHandler: auth }, async () =>
    (db.prepare('SELECT id, name, description, enabled FROM rules ORDER BY rowid').all() as RuleRow[]).map(toRule),
  );

  app.patch(
    '/rules/:id',
    {
      schema: { tags, summary: 'Active / désactive une règle', params: idParams, body: z.object({ enabled: z.boolean() }), response: { 200: ruleSchema } },
      preHandler: auth,
    },
    async (request) => {
      const { changes } = db.prepare('UPDATE rules SET enabled = ? WHERE id = ?').run(Number(request.body.enabled), request.params.id);
      if (!changes) throw httpError(404);
      return toRule(db.prepare('SELECT id, name, description, enabled FROM rules WHERE id = ?').get(request.params.id) as RuleRow);
    },
  );

  app.get(
    '/watering-history',
    { schema: { tags, summary: 'Derniers arrosages', querystring: limitQuery(100, 20), response: { 200: z.array(wateringSchema) } }, preHandler: auth },
    async (request) => {
      const { role, id } = request.user;
      const rows = db
        .prepare(
          `SELECT w.id, w.started_at, w.planned_stop_at, w.duration_min, w.mode, w.water_liters
           FROM waterings w JOIN terminals t ON t.id = w.terminal_id WHERE ${VISIBLE} ORDER BY w.started_at DESC LIMIT ?`,
        )
        .all(role, id, request.query.limit) as {
        id: string;
        started_at: string;
        planned_stop_at: string | null;
        duration_min: number | null;
        mode: 'auto' | 'manual';
        water_liters: number | null;
      }[];
      return rows.map((w) => ({
        id: w.id,
        startedAt: w.started_at,
        // Arrosage en cours : durée prévue, sinon durée écoulée.
        durationMin:
          w.duration_min ??
          Math.max(1, Math.round(((w.planned_stop_at ? Date.parse(w.planned_stop_at) : Date.now()) - Date.parse(w.started_at)) / 60_000)),
        mode: w.mode,
        waterLiters: w.water_liters,
      }));
    },
  );

  app.get(
    '/alerts',
    { schema: { tags, summary: 'Dernières alertes', querystring: limitQuery(200, 50), response: { 200: z.array(alertSchema) } }, preHandler: auth },
    async (request) => {
      const { role, id } = request.user;
      return db
        .prepare(
          `SELECT a.id, a.kind, a.title, a.message, a.created_at AS createdAt FROM alerts a JOIN terminals t ON t.id = a.terminal_id
           WHERE ${VISIBLE} ORDER BY a.created_at DESC LIMIT ?`,
        )
        .all(role, id, request.query.limit) as z.infer<typeof alertSchema>[];
    },
  );
}
