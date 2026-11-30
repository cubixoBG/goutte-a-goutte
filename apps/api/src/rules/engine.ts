// Moteur de règles « si… alors… » : fonction PURE, sans base, sans réseau, sans horloge.
// Entrée : état du jardin + historique + météo + heure. Sortie : liste d'actions.
// Les effets (envoyer la commande, créer l'alerte) sont faits ailleurs (services/automation.ts).
import { z } from 'zod';

/** Durée maximale absolue d'un arrosage, quelle que soit son origine (ADR 0002 : éviter l'inondation). */
export const MAX_PUMP_MIN = 15;

// Paramètres stockés en JSON dans la table `rules` : validés avant usage, car modifiables à la main.
export const ruleParams = {
  smart_watering: z.object({
    moistureBelow: z.number(),
    stopAbove: z.number(),
    durationMin: z.number().positive().max(MAX_PUMP_MIN),
    minHoursBetween: z.number().min(0),
    rainMm: z.number().min(0),
  }),
  pump_safety: z.object({ minPowerW: z.number(), seconds: z.number().positive() }),
  frost_alert: z.object({ temperatureBelow: z.number() }),
};
export type RuleId = keyof typeof ruleParams;
type Params<K extends RuleId> = z.infer<(typeof ruleParams)[K]>;

export type EngineInput = {
  now: Date;
  /** null = règle désactivée */
  rules: { [K in RuleId]: Params<K> | null };
  soilMoisture: number | null;
  soilTemperature: number | null;
  airTemperature: number | null;
  /** Pluie prévue sur 12 h en mm ; null = météo inconnue */
  rainMm: number | null;
  lastWateringAt: Date | null;
  lastFrostAlertAt: Date | null;
  pump: null | {
    online: boolean;
    on: boolean;
    power: number | null;
    /** Depuis quand la pompe est allumée avec une puissance sous le seuil */
    lowPowerSince: Date | null;
    /** Une commande vient d'être envoyée : on attend sa confirmation avant d'en renvoyer une */
    commandPending: boolean;
    run: null | { mode: 'auto' | 'manual'; startedAt: Date; plannedStopAt: Date | null };
  };
};

export type Action =
  | { type: 'pump'; on: boolean; durationMin?: number }
  | { type: 'alert'; ruleId: RuleId | null; kind: 'info' | 'success' | 'warning'; title: string; message: string };

export type WateringDecision = { status: 'scheduled' | 'postponed' | 'none'; reason: string; water: boolean };

const hoursSince = (date: Date, now: Date) => (now.getTime() - date.getTime()) / 3_600_000;
const fmt = (n: number) => n.toLocaleString('fr-FR', { maximumFractionDigits: 1 });

/** Prochaine décision d'arrosage automatique (aussi affichée dans GET /garden/summary). */
export function wateringDecision(input: EngineInput): WateringDecision {
  const rule = input.rules.smart_watering;
  const { pump, soilMoisture: soil, rainMm } = input;
  const wait = (status: 'postponed' | 'none', reason: string): WateringDecision => ({ status, reason, water: false });

  if (!rule) return wait('none', 'Arrosage automatique désactivé.');
  if (!pump) return wait('none', 'Aucune pompe détectée.');
  if (soil === null) return wait('none', 'Aucune mesure d’humidité du sol.');
  if (pump.on) return { status: 'scheduled', reason: 'Arrosage en cours.', water: false };
  if (!pump.online) return wait('postponed', 'La prise de la pompe est hors ligne.');
  if (soil >= rule.moistureBelow) return wait('none', `Sol assez humide (${fmt(soil)} %).`);
  if (input.lastWateringAt && hoursSince(input.lastWateringAt, input.now) < rule.minHoursBetween) {
    return wait('postponed', `Déjà arrosé il y a moins de ${rule.minHoursBetween} h.`);
  }
  if (rainMm !== null && rainMm >= rule.rainMm) {
    return wait('postponed', `Pluie prévue dans les 12 h (${fmt(rainMm)} mm) : on économise l’eau.`);
  }
  const weather = rainMm === null ? 'météo indisponible' : 'pas de pluie prévue';
  return { status: 'scheduled', reason: `Sol à ${fmt(soil)} %, ${weather} : arrosage de ${rule.durationMin} min.`, water: true };
}

/** Faut-il arrêter la pompe allumée ? Renvoie l'alerte éventuelle, ou null pour la laisser tourner. */
function stopReason(input: EngineInput, pump: NonNullable<EngineInput['pump']>): { alert: Action | null } | null {
  const { now, rules } = input;
  const safety = rules.pump_safety;
  if (safety && pump.lowPowerSince && (now.getTime() - pump.lowPowerSince.getTime()) / 1000 >= safety.seconds) {
    return {
      alert: {
        type: 'alert',
        ruleId: 'pump_safety',
        kind: 'warning',
        title: 'Pompe coupée',
        message: `La pompe ne consomme que ${fmt(pump.power ?? 0)} W : elle tourne peut-être à sec. Vérifiez la réserve d’eau.`,
      },
    };
  }
  const run = pump.run;
  if (!run) return null;
  if (hoursSince(run.startedAt, now) * 60 >= MAX_PUMP_MIN) {
    return {
      alert: {
        type: 'alert',
        ruleId: null,
        kind: 'warning',
        title: 'Arrosage arrêté',
        message: `Durée maximale de ${MAX_PUMP_MIN} min atteinte : la pompe a été coupée par sécurité.`,
      },
    };
  }
  if (run.plannedStopAt && now >= run.plannedStopAt) return { alert: null };
  // Arrêt anticipé d'un arrosage automatique : le sol a assez bu.
  const smart = rules.smart_watering;
  if (run.mode === 'auto' && smart && input.soilMoisture !== null && input.soilMoisture >= smart.stopAbove) return { alert: null };
  return null;
}

export function evaluate(input: EngineInput): Action[] {
  const actions: Action[] = [];
  const { pump, rules } = input;

  // Alerte gel : au plus une fois par nuit (12 h).
  const frost = rules.frost_alert;
  // Sans sonde de température dans le sol, on surveille l'air.
  const t = input.soilTemperature ?? input.airTemperature;
  if (frost && t !== null && t < frost.temperatureBelow && !(input.lastFrostAlertAt && hoursSince(input.lastFrostAlertAt, input.now) < 12)) {
    actions.push({ type: 'alert', ruleId: 'frost_alert', kind: 'warning', title: 'Risque de gel', message: `${input.soilTemperature === null ? 'L’air' : 'Le sol'} est à ${fmt(t)} °C : protégez les semis.` });
  }

  if (!pump || pump.commandPending) return actions;

  // L'arrêt est tenté même si la prise est signalée hors ligne ; seul le démarrage exige qu'elle réponde.
  if (pump.on) {
    const stop = stopReason(input, pump);
    if (stop) actions.push({ type: 'pump', on: false }, ...(stop.alert ? [stop.alert] : []));
    return actions;
  }

  const decision = wateringDecision(input);
  if (decision.water && rules.smart_watering) {
    actions.push(
      { type: 'pump', on: true, durationMin: rules.smart_watering.durationMin },
      { type: 'alert', ruleId: 'smart_watering', kind: 'info', title: 'Arrosage automatique', message: decision.reason },
    );
  }
  return actions;
}
