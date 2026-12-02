// Démonstration (admin) : des valeurs choisies à la main passent dans les VRAIES règles d'alerte.
// Elles ne sont jamais enregistrées comme mesures et n'atteignent ni le moteur d'arrosage ni la pompe.
import { z } from 'zod';

import type { App } from '../app.ts';
import { authenticate, canSeeTerminal, httpError, requireAdmin } from '../auth.ts';
import { db } from '../db.ts';
import { buildConditions } from '../rules/alerts.ts';
import { alertSchema, idParams } from '../schemas.ts';
import { loadAlertRules } from '../services/alert-monitor.ts';
import { createAlert } from '../services/alerts.ts';

const DELAY_SECONDS = 5; // le temps de verrouiller le téléphone
const DEMO_RULE_ID = 'demo'; // repère les alertes de démo, pour les effacer sans toucher aux vraies

const percent = z.number().min(0).max(100);
const demoBody = z.strictObject({
  airTemperature: z.number().min(-30).max(60),
  airHumidity: percent,
  soilMoisture: percent,
  battery: percent,
  sensorOffline: z.boolean(),
  terminalOffline: z.boolean(),
  pumpStuck: z.boolean(),
  rainPostponed: z.boolean(),
  wateringDone: z.boolean(),
});

type DemoAlert = Pick<z.infer<typeof alertSchema>, 'kind' | 'title' | 'message'>;

/** Alertes que ces valeurs déclencheraient, sans attendre les durées (« pendant 10 min »…). */
function demoAlerts(v: z.infer<typeof demoBody>): DemoAlert[] {
  const rules = loadAlertRules();
  const sensor = { name: 'Capteur de démo', batteryLow: null };
  const alerts: DemoAlert[] = buildConditions({
    rules,
    isOpen: () => false,
    soilMoisture: v.soilMoisture,
    soilTemperature: null,
    airTemperature: v.airTemperature,
    airHumidity: v.airHumidity,
    terminal: { down: v.terminalOffline },
    devices: [
      { ...sensor, id: 'pile', online: true, battery: v.battery },
      { ...sensor, id: 'connexion', online: !v.sensorOffline, battery: null },
    ],
    rainPostponed: v.rainPostponed ? 'Pluie prévue dans les 12 h : on économise l’eau.' : null,
    pumpStuck: { active: v.pumpStuck },
  }).filter((c) => c.active);
  if (v.wateringDone && rules.watering_done_alert) {
    alerts.push({ kind: 'success', title: 'Arrosage terminé', message: '10 min, environ 12 L (estimation).' });
  }
  return alerts.map(({ kind, title, message }) => ({ kind, title: `Démo : ${title}`, message }));
}

export function registerDemoRoutes(app: App) {
  const preHandler = [authenticate(app), requireAdmin];
  const tags = ['démonstration'];

  app.post(
    '/terminals/:id/demo-alerts',
    {
      schema: {
        tags,
        summary: 'Déclenche dans 5 s les alertes correspondant à des valeurs fictives (admin)',
        params: idParams,
        body: demoBody,
        response: { 202: z.object({ delaySeconds: z.number(), alerts: z.array(alertSchema.pick({ kind: true, title: true, message: true })) }) },
      },
      preHandler,
      config: { rateLimit: { max: 20, timeWindow: '1 minute' } },
    },
    async (request, reply) => {
      const { id } = request.params;
      if (!canSeeTerminal(request.user, id)) throw httpError(404);
      const alerts = demoAlerts(request.body);
      const timer = setTimeout(() => {
        for (const a of alerts) createAlert(id, DEMO_RULE_ID, a.kind, a.title, a.message, { dedupe: false });
      }, DELAY_SECONDS * 1000);
      timer.unref(); // n'empêche pas l'API de s'arrêter
      return reply.code(202).send({ delaySeconds: DELAY_SECONDS, alerts });
    },
  );

  app.delete(
    '/terminals/:id/demo-alerts',
    { schema: { tags, summary: 'Efface les alertes de démonstration, jamais les vraies (admin)', params: idParams }, preHandler },
    async (request, reply) => {
      if (!canSeeTerminal(request.user, request.params.id)) throw httpError(404);
      db.prepare('DELETE FROM alerts WHERE terminal_id = ? AND rule_id = ?').run(request.params.id, DEMO_RULE_ID);
      return reply.code(204).send();
    },
  );
}
