// Alertes : fonctions PURES (sans base, sans réseau, sans horloge), comme le moteur d'arrosage.
// 1. buildConditions : état du jardin → liste de conditions (« il fait trop chaud », « pile faible »…).
// 2. step : une condition + son état précédent → faut-il prévenir, ou annoncer le retour à la normale ?
// Les effets (base, temps réel, push) sont dans services/alert-monitor.ts.
import { z } from 'zod';

import { ruleParams } from './engine.ts';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

const minutes = z.number().min(0).max(1440);
// Seuils stockés en JSON dans la table `rules`, modifiables par un admin (PATCH /rules/:id).
export const alertParams = {
  frost_alert: z.object({ temperatureBelow: z.number() }),
  heat_alert: z.object({ above: z.number(), minutes }),
  humid_alert: z.object({ above: z.number(), minutes }),
  dry_air_alert: z.object({ below: z.number(), minutes }),
  soil_dry_alert: z.object({ below: z.number(), minutes }),
  battery_alert: z.object({ below: z.number() }),
  device_offline_alert: z.object({ minutes }),
  terminal_offline_alert: z.object({ minutes }),
  watering_done_alert: z.object({}),
  rain_postponed_alert: z.object({}),
  recovery_alert: z.object({}),
};
export type AlertId = keyof typeof alertParams;
/** null = alerte désactivée */
export type AlertRules = { [K in AlertId]: z.infer<(typeof alertParams)[K]> | null };

export const allParams = { ...ruleParams, ...alertParams };

const duration = (min: number) => (min === 0 ? '' : min >= 60 && min % 60 === 0 ? ` pendant ${min / 60} h` : ` pendant ${min} min`);

/** Description calculée avec les vrais seuils : elle reste juste s'ils changent. */
export function describeRule(id: string, params: Record<string, number>, fallback: string): string {
  const p = (name: string) => params[name] ?? 0;
  switch (id) {
    case 'smart_watering':
      return `Sol sous ${p('moistureBelow')} % et pas de pluie prévue sous 12 h : arrosage de ${p('durationMin')} min.`;
    case 'frost_alert':
      return `Température du sol (ou de l’air sans sonde de température) sous ${p('temperatureBelow')} °C.`;
    case 'heat_alert':
      return `Air à plus de ${p('above')} °C${duration(p('minutes'))}.`;
    case 'humid_alert':
      return `Humidité de l’air au-dessus de ${p('above')} %${duration(p('minutes'))} : risque de maladies.`;
    case 'dry_air_alert':
      return `Humidité de l’air sous ${p('below')} %${duration(p('minutes'))}.`;
    case 'soil_dry_alert':
      return `Humidité du sol sous ${p('below')} %${duration(p('minutes'))}. Ne démarre jamais la pompe.`;
    case 'battery_alert':
      return `Batterie d’un capteur sous ${p('below')} %, ou pile faible signalée.`;
    case 'device_offline_alert':
      return `Un capteur ne répond plus${duration(p('minutes'))}.`;
    case 'terminal_offline_alert':
      return `Le Raspberry ou Zigbee2MQTT ne répond plus${duration(p('minutes'))}.`;
    default:
      return fallback;
  }
}

export type Condition = {
  /** Identifiant stable de la condition pour ce terminal (ex. « battery:<id appareil> ») */
  key: string;
  ruleId: AlertId | null;
  /** null = inconnu (capteur absent, hors ligne ou mesure trop ancienne) */
  active: boolean | null;
  /** Début réel s'il est connu ; sinon, premier instant où la condition a été vue */
  since?: Date;
  /** Durée pendant laquelle la condition doit rester vraie */
  forMs: number;
  /** Délai minimal entre deux alertes de cette condition */
  cooldownMs: number;
  /** Rappeler tant que le problème dure (au rythme de cooldownMs) */
  repeat: boolean;
  kind: 'info' | 'warning';
  title: string;
  message: string;
  recovery?: { title: string; message: string };
};

/** open = alerte envoyée et problème toujours en cours */
export type AlertState = { since: Date | null; raisedAt: Date | null; open: boolean };
export const initialState: AlertState = { since: null, raisedAt: null, open: false };

type StepInput = Pick<Condition, 'active' | 'since' | 'forMs' | 'cooldownMs' | 'repeat' | 'recovery'>;

export function step(c: StepInput, s: AlertState, now: Date): { state: AlertState; notify: 'raise' | 'recover' | null } {
  // Inconnu : on ne conclut rien. Une alerte ouverte le reste, un délai en cours repart de zéro.
  if (c.active === null) return { state: s.open ? s : { ...s, since: null }, notify: null };
  // raisedAt est gardé : il évite une nouvelle alerte trop rapprochée.
  if (!c.active) return { state: { since: null, raisedAt: s.raisedAt, open: false }, notify: s.open && c.recovery ? 'recover' : null };

  const since = c.since ?? s.since ?? now;
  const longEnough = now.getTime() - since.getTime() >= c.forMs;
  const cooled = !s.raisedAt || now.getTime() - s.raisedAt.getTime() >= c.cooldownMs;
  if (longEnough && cooled && (!s.open || c.repeat)) return { state: { since, raisedAt: now, open: true }, notify: 'raise' };
  return { state: { ...s, since }, notify: null };
}

export type AlertInput = {
  rules: AlertRules;
  /** Cette alerte est-elle déjà ouverte ? (sert à la marge autour des seuils) */
  isOpen: (key: string) => boolean;
  /** Mesures récentes uniquement ; null = inconnue */
  soilMoisture: number | null;
  soilTemperature: number | null;
  airTemperature: number | null;
  airHumidity: number | null;
  /** Le terminal et Zigbee2MQTT répondent-ils ? `since` = début de la panne s'il est connu. null = terminal jamais connecté */
  terminal: { down: boolean; since?: Date } | null;
  devices: { id: string; name: string; online: boolean; battery: number | null; batteryLow: boolean | null }[];
  /** Raison du report si la pluie empêche un arrosage automatique */
  rainPostponed: string | null;
  /** Pompe allumée alors que son arrêt était demandé ou prévu ; false = arrêt CONFIRMÉ, null = on ne sait pas */
  pumpStuck: { active: boolean | null; since?: Date };
};

const fmt = (n: number) => n.toLocaleString('fr-FR', { maximumFractionDigits: 1 });

export function buildConditions(input: AlertInput): Condition[] {
  const { rules, isOpen } = input;
  const conditions: Condition[] = [];
  // Marge : une alerte ouverte ne se referme que nettement de l'autre côté du seuil.
  const above = (key: string, value: number | null, limit: number, margin: number) =>
    value === null ? null : isOpen(key) ? value > limit - margin : value > limit;
  const below = (key: string, value: number | null, limit: number, margin: number) =>
    value === null ? null : isOpen(key) ? value < limit + margin : value < limit;

  // Sans sonde de température dans le sol, on surveille l'air.
  const frostTemp = input.soilTemperature ?? input.airTemperature;
  if (rules.frost_alert) {
    const where = input.soilTemperature === null ? 'L’air' : 'Le sol';
    conditions.push({
      key: 'frost', ruleId: 'frost_alert', active: below('frost', frostTemp, rules.frost_alert.temperatureBelow, 1),
      forMs: 0, cooldownMs: 12 * HOUR, repeat: true, kind: 'warning',
      title: 'Risque de gel', message: `${where} est à ${fmt(frostTemp ?? 0)} °C : protégez les semis.`,
      recovery: { title: 'Fin du risque de gel', message: `${where} est remonté à ${fmt(frostTemp ?? 0)} °C.` },
    });
  }
  const t = input.airTemperature;
  if (rules.heat_alert) {
    conditions.push({
      key: 'heat', ruleId: 'heat_alert', active: above('heat', t, rules.heat_alert.above, 1),
      forMs: rules.heat_alert.minutes * MINUTE, cooldownMs: HOUR, repeat: false, kind: 'warning',
      title: 'Forte chaleur', message: `L’air est à ${fmt(t ?? 0)} °C : ombrez les plantes et vérifiez l’arrosage.`,
      recovery: { title: 'Chaleur retombée', message: `L’air est redescendu à ${fmt(t ?? 0)} °C.` },
    });
  }
  const h = input.airHumidity;
  if (rules.humid_alert) {
    conditions.push({
      key: 'humid', ruleId: 'humid_alert', active: above('humid', h, rules.humid_alert.above, 3),
      forMs: rules.humid_alert.minutes * MINUTE, cooldownMs: 24 * HOUR, repeat: false, kind: 'warning',
      title: 'Air trop humide', message: `${fmt(h ?? 0)} % d’humidité : risque de maladies (mildiou). Évitez de mouiller les feuilles.`,
      recovery: { title: 'Humidité de l’air normale', message: `L’humidité de l’air est redescendue à ${fmt(h ?? 0)} %.` },
    });
  }
  if (rules.dry_air_alert) {
    conditions.push({
      key: 'dry_air', ruleId: 'dry_air_alert', active: below('dry_air', h, rules.dry_air_alert.below, 3),
      forMs: rules.dry_air_alert.minutes * MINUTE, cooldownMs: 24 * HOUR, repeat: false, kind: 'warning',
      title: 'Air très sec', message: `${fmt(h ?? 0)} % d’humidité : les plantes risquent de se dessécher plus vite.`,
      recovery: { title: 'Humidité de l’air normale', message: `L’humidité de l’air est remontée à ${fmt(h ?? 0)} %.` },
    });
  }
  const soil = input.soilMoisture;
  if (rules.soil_dry_alert) {
    conditions.push({
      key: 'soil_dry', ruleId: 'soil_dry_alert', active: below('soil_dry', soil, rules.soil_dry_alert.below, 3),
      forMs: rules.soil_dry_alert.minutes * MINUTE, cooldownMs: 24 * HOUR, repeat: true, kind: 'warning',
      title: 'Sol trop sec', message: `Le sol est à ${fmt(soil ?? 0)} % : pensez à arroser.`,
      recovery: { title: 'Sol de nouveau humide', message: `Le sol est remonté à ${fmt(soil ?? 0)} %.` },
    });
  }

  if (rules.terminal_offline_alert) {
    conditions.push({
      key: 'terminal', ruleId: 'terminal_offline_alert', active: input.terminal ? input.terminal.down : null,
      ...(input.terminal?.since && { since: input.terminal.since }),
      forMs: rules.terminal_offline_alert.minutes * MINUTE, cooldownMs: 11 * MINUTE, repeat: false, kind: 'warning',
      title: 'Raspberry hors ligne', message: 'Le Raspberry ou Zigbee2MQTT ne répond plus. Vérifiez son alimentation et sa connexion.',
      recovery: { title: 'Raspberry de nouveau en ligne', message: 'Les mesures arrivent à nouveau.' },
    });
  }
  for (const d of input.devices) {
    if (rules.device_offline_alert) {
      conditions.push({
        key: `offline:${d.id}`, ruleId: 'device_offline_alert',
        // Si tout le terminal est en panne, on ne sait rien de chaque capteur : une seule alerte suffit.
        active: !input.terminal || input.terminal.down ? null : !d.online,
        forMs: rules.device_offline_alert.minutes * MINUTE, cooldownMs: 11 * MINUTE, repeat: false, kind: 'warning',
        title: `Hors ligne : ${d.name}`, message: 'Cet appareil ne répond plus. Vérifiez sa pile ou son alimentation, et sa distance au Raspberry.',
        recovery: { title: `De nouveau en ligne : ${d.name}`, message: 'Cet appareil répond à nouveau.' },
      });
    }
    if (rules.battery_alert && (d.battery !== null || d.batteryLow !== null)) {
      const key = `battery:${d.id}`;
      const low = below(key, d.battery, rules.battery_alert.below, 5) === true || d.batteryLow === true;
      conditions.push({
        key, ruleId: 'battery_alert', active: d.online ? low : null,
        forMs: 0, cooldownMs: 24 * HOUR, repeat: true, kind: 'warning',
        title: `Pile faible : ${d.name}`,
        message: d.battery === null ? 'Pensez à remplacer la pile.' : `Batterie à ${fmt(d.battery)} % : pensez à remplacer la pile.`,
      });
    }
  }

  if (rules.rain_postponed_alert) {
    conditions.push({
      key: 'rain', ruleId: 'rain_postponed_alert', active: input.rainPostponed !== null,
      forMs: 0, cooldownMs: 12 * HOUR, repeat: false, kind: 'info',
      title: 'Arrosage reporté', message: input.rainPostponed ?? '',
    });
  }

  // Sécurité : cette alerte ne peut pas être désactivée.
  conditions.push({
    key: 'pump_stop', ruleId: null, ...input.pumpStuck,
    forMs: MINUTE, cooldownMs: 11 * MINUTE, repeat: true, kind: 'warning',
    title: 'La pompe ne s’arrête pas', message: 'La prise n’a pas confirmé l’arrêt. Débranchez la pompe sur place dès que possible.',
    recovery: { title: 'Pompe arrêtée', message: 'La prise a confirmé l’arrêt de la pompe.' },
  });
  return conditions;
}
