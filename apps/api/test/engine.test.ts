// Moteur de règles : fonction pure, testée sans base ni réseau.
import { describe, expect, it } from 'vitest';

import { evaluate, MAX_PUMP_MIN, wateringDecision, type EngineInput } from '../src/rules/engine.ts';

const NOW = new Date('2026-11-12T10:00:00.000Z');
const minutesAgo = (m: number) => new Date(NOW.getTime() - m * 60_000);

type Pump = NonNullable<EngineInput['pump']>;
function input(over: Partial<Omit<EngineInput, 'pump'>> = {}, pump: Partial<Pump> | null = {}): EngineInput {
  return {
    now: NOW,
    rules: {
      smart_watering: { moistureBelow: 30, stopAbove: 45, durationMin: 10, minHoursBetween: 24, rainMm: 1 },
      pump_safety: { minPowerW: 2, seconds: 30 },
      frost_alert: { temperatureBelow: 2 },
    },
    soilMoisture: 25,
    soilTemperature: 12,
    airTemperature: 15,
    rainMm: 0,
    lastWateringAt: minutesAgo(48 * 60),
    lastFrostAlertAt: null,
    pump: pump && { online: true, on: false, power: 0, lowPowerSince: null, commandPending: false, run: null, ...pump },
    ...over,
  };
}
const pumpActions = (i: EngineInput) => evaluate(i).filter((a) => a.type === 'pump');

describe('arrosage intelligent', () => {
  it('arrose 10 min quand le sol est sec, sans pluie, sans arrosage récent', () => {
    const actions = evaluate(input());
    expect(actions).toContainEqual({ type: 'pump', on: true, durationMin: 10 });
    expect(actions.some((a) => a.type === 'alert' && a.ruleId === 'smart_watering')).toBe(true);
    expect(wateringDecision(input()).status).toBe('scheduled');
  });

  it('reporte si de la pluie est prévue', () => {
    expect(pumpActions(input({ rainMm: 4 }))).toEqual([]);
    expect(wateringDecision(input({ rainMm: 4 })).status).toBe('postponed');
  });

  it('météo indisponible : considère « pas de pluie connue » et arrose', () => {
    expect(pumpActions(input({ rainMm: null }))).toEqual([{ type: 'pump', on: true, durationMin: 10 }]);
    expect(wateringDecision(input({ rainMm: null })).reason).toContain('météo indisponible');
  });

  it('n’arrose pas si un arrosage a eu lieu il y a moins de 24 h', () => {
    expect(pumpActions(input({ lastWateringAt: minutesAgo(23 * 60) }))).toEqual([]);
    expect(wateringDecision(input({ lastWateringAt: minutesAgo(23 * 60) })).status).toBe('postponed');
  });

  it('n’arrose pas si le sol est assez humide (seuil exclu)', () => {
    expect(pumpActions(input({ soilMoisture: 30 }))).toEqual([]);
  });

  it('ne fait rien si la règle est désactivée', () => {
    const i = input();
    i.rules.smart_watering = null;
    expect(evaluate(i)).toEqual([]);
    expect(wateringDecision(i).status).toBe('none');
  });

  it('pompe déjà en marche : pas de second démarrage', () => {
    const i = input({}, { on: true, power: 6, run: { mode: 'manual', startedAt: minutesAgo(2), plannedStopAt: null } });
    expect(pumpActions(i)).toEqual([]);
  });

  it('commande en attente de confirmation : rien n’est renvoyé', () => {
    expect(evaluate(input({}, { commandPending: true }))).toEqual([]);
  });

  it('pompe hors ligne : jamais démarrée, mais toujours arrêtée', () => {
    expect(pumpActions(input({}, { online: false }))).toEqual([]);
    const run = { mode: 'manual' as const, startedAt: minutesAgo(10), plannedStopAt: minutesAgo(1) };
    expect(pumpActions(input({}, { online: false, on: true, run }))).toEqual([{ type: 'pump', on: false }]);
  });

  it('sonde de sol hors ligne : aucun arrosage automatique', () => {
    expect(pumpActions(input({ soilMoisture: null }))).toEqual([]);
  });

  it('alerte gel sur la température de l’air si le sol n’en donne pas', () => {
    const [alert] = evaluate(input({ soilTemperature: null, airTemperature: 1, soilMoisture: 50 }));
    expect(alert).toMatchObject({ type: 'alert', ruleId: 'frost_alert', message: expect.stringContaining('L’air') });
  });

  it('arrêt anticipé d’un arrosage auto quand le sol atteint 45 %', () => {
    const run = { mode: 'auto' as const, startedAt: minutesAgo(4), plannedStopAt: minutesAgo(-6) };
    expect(pumpActions(input({ soilMoisture: 45 }, { on: true, power: 6, run }))).toEqual([{ type: 'pump', on: false }]);
    expect(pumpActions(input({ soilMoisture: 40 }, { on: true, power: 6, run }))).toEqual([]);
  });

  it('arrêt à la fin de la durée prévue (durationMin)', () => {
    const run = { mode: 'manual' as const, startedAt: minutesAgo(5), plannedStopAt: minutesAgo(0) };
    expect(pumpActions(input({ soilMoisture: 10 }, { on: true, power: 6, run }))).toEqual([{ type: 'pump', on: false }]);
  });

  it(`durée max absolue de ${MAX_PUMP_MIN} min, même sans durée prévue, avec alerte`, () => {
    const run = { mode: 'manual' as const, startedAt: minutesAgo(MAX_PUMP_MIN), plannedStopAt: null };
    const actions = evaluate(input({ soilMoisture: 10 }, { on: true, power: 6, run }));
    expect(actions).toContainEqual({ type: 'pump', on: false });
    expect(actions.some((a) => a.type === 'alert' && a.title === 'Arrosage arrêté')).toBe(true);
    const before = { ...run, startedAt: minutesAgo(MAX_PUMP_MIN - 1) };
    expect(pumpActions(input({ soilMoisture: 10 }, { on: true, power: 6, run: before }))).toEqual([]);
  });
});

describe('sécurité de la pompe', () => {
  const run = { mode: 'manual' as const, startedAt: minutesAgo(1), plannedStopAt: null };

  it('coupe et alerte si la puissance reste sous le seuil 30 s', () => {
    const actions = evaluate(input({}, { on: true, power: 0.5, lowPowerSince: new Date(NOW.getTime() - 30_000), run }));
    expect(actions).toContainEqual({ type: 'pump', on: false });
    expect(actions.some((a) => a.type === 'alert' && a.ruleId === 'pump_safety')).toBe(true);
  });

  it('attend avant 30 s (démarrage du moteur)', () => {
    expect(pumpActions(input({}, { on: true, power: 0.5, lowPowerSince: new Date(NOW.getTime() - 29_000), run }))).toEqual([]);
  });

  it('règle désactivée : pas de coupure', () => {
    const i = input({}, { on: true, power: 0.5, lowPowerSince: minutesAgo(5), run });
    i.rules.pump_safety = null;
    expect(pumpActions(i)).toEqual([]);
  });
});

describe('alerte gel', () => {
  it('alerte sous 2 °C', () => {
    const actions = evaluate(input({ soilTemperature: 1.5, soilMoisture: 50 }));
    expect(actions).toEqual([expect.objectContaining({ type: 'alert', ruleId: 'frost_alert', kind: 'warning' })]);
  });

  it('une seule fois par nuit', () => {
    expect(evaluate(input({ soilTemperature: 1, soilMoisture: 50, lastFrostAlertAt: minutesAgo(6 * 60) }))).toEqual([]);
    expect(evaluate(input({ soilTemperature: 1, soilMoisture: 50, lastFrostAlertAt: minutesAgo(13 * 60) }))).toHaveLength(1);
  });

  it('pas d’alerte à 2 °C pile', () => {
    expect(evaluate(input({ soilTemperature: 2, soilMoisture: 50 }))).toEqual([]);
  });
});

describe('cas sans capteur', () => {
  it('sans pompe ni mesure : aucune action', () => {
    expect(evaluate(input({ soilMoisture: null }, null))).toEqual([]);
    expect(wateringDecision(input({}, null)).status).toBe('none');
  });
});
