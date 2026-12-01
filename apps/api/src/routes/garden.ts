// Jardin : résumé, règles, historique d'arrosage, alertes.
import { z } from 'zod';

import type { App } from '../app.ts';
import { authenticate, httpError } from '../auth.ts';
import type { Config } from '../config.ts';
import { db } from '../db.ts';
import { allParams, describeRule } from '../rules/alerts.ts';
import { ruleParams } from '../rules/engine.ts';
import { parseJson } from '../services/json.ts';
import { alertSchema, idParams, limitQuery, ruleSchema } from '../schemas.ts';
import type { Automation } from '../services/automation.ts';
import { findAirSensor, findPump, findSoilProbe, numeric, visibleDevices } from '../services/devices.ts';
import { gardenPosition, getWeather } from '../services/weather.ts';
import { listTerminals } from './terminals.ts';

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
const weatherSchema = z.object({
  located: z.boolean(),
  /** null = météo indisponible. `code` : code météo WMO. */
  weather: z.object({ rainMm: z.number(), temperature: z.number().nullable(), code: z.number().nullable(), updatedAt: z.string() }).nullable(),
});
const wateringSchema = z.object({
  id: z.string(),
  startedAt: z.string(),
  durationMin: z.number(),
  mode: z.enum(['auto', 'manual']),
  waterLiters: z.number().nullable(),
});

type RuleRow = { id: string; name: string; description: string; enabled: number; params: string; category: 'watering' | 'alert' };
const RULE_COLUMNS = 'id, name, description, enabled, params, category';
const ruleValues = z.record(z.string(), z.number()).catch({}); // seuils illisibles en base : aucun
function toRule(r: RuleRow) {
  const params = ruleValues.parse(parseJson(r.params));
  return { id: r.id, name: r.name, description: describeRule(r.id, params, r.description), enabled: r.enabled === 1, category: r.category, params };
}
const ruleBody = z
  .object({ enabled: z.boolean().optional(), params: z.record(z.string().max(40), z.number()).optional() })
  .refine((b) => b.enabled !== undefined || b.params !== undefined);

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

export function registerGardenRoutes(app: App, automation: Automation, config: Config) {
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

  app.get(
    '/garden/weather',
    { schema: { tags, summary: 'Météo du jardin (position jamais renvoyée)', response: { 200: weatherSchema } }, preHandler: auth },
    async (request) => {
      // Même jardin que le résumé ; à défaut, le premier terminal visible.
      const devices = visibleDevices(request.user);
      const terminalId = (findSoilProbe(devices) ?? findPump(devices)?.device)?.terminalId ?? listTerminals(request.user)[0]?.id;
      const position = terminalId ? gardenPosition(terminalId, config) : null;
      return { located: position !== null, weather: await getWeather(position) };
    },
  );

  app.get('/rules', { schema: { tags, summary: 'Règles automatiques', response: { 200: z.array(ruleSchema) } }, preHandler: auth }, async () =>
    (db.prepare(`SELECT ${RULE_COLUMNS} FROM rules ORDER BY rowid`).all() as RuleRow[]).map(toRule),
  );

  app.patch(
    '/rules/:id',
    {
      schema: { tags, summary: 'Active / désactive une règle ou une alerte ; seuils (params) : admin uniquement', params: idParams, body: ruleBody, response: { 200: ruleSchema } },
      preHandler: auth,
    },
    async (request) => {
      const read = () => db.prepare(`SELECT ${RULE_COLUMNS} FROM rules WHERE id = ?`).get(request.params.id) as RuleRow | undefined;
      const rule = read();
      if (!rule || !(rule.id in allParams)) throw httpError(404);
      const { enabled = rule.enabled === 1, params } = request.body;
      let json = rule.params;
      if (params) {
        if (request.user.role !== 'admin') throw httpError(403);
        // Seuls les seuils connus de cette règle sont acceptés, avec des valeurs valides.
        const schema: z.ZodObject = allParams[rule.id as keyof typeof allParams];
        const parsed = schema.strict().safeParse({ ...ruleValues.parse(parseJson(rule.params)), ...params });
        if (!parsed.success) throw httpError(400);
        json = JSON.stringify(parsed.data);
      }
      db.prepare('UPDATE rules SET enabled = ?, params = ? WHERE id = ?').run(Number(enabled), json, rule.id);
      return toRule(read()!);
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
