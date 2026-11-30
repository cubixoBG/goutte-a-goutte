// Alertes : délais, marge autour des seuils, anti-répétition et données inconnues.
import { describe, expect, it } from 'vitest';

import { buildConditions, describeRule, initialState, step, type AlertInput, type AlertState, type Condition } from '../src/rules/alerts.ts';

const T0 = new Date('2026-07-01T12:00:00Z').getTime();
const at = (min: number) => new Date(T0 + min * 60_000);

function input(over: Partial<AlertInput> = {}): AlertInput {
  return {
    rules: {
      frost_alert: { temperatureBelow: 2 },
      heat_alert: { above: 35, minutes: 10 },
      humid_alert: { above: 85, minutes: 360 },
      dry_air_alert: { below: 30, minutes: 120 },
      soil_dry_alert: { below: 30, minutes: 30 },
      battery_alert: { below: 20 },
      device_offline_alert: { minutes: 1 },
      terminal_offline_alert: { minutes: 5 },
      watering_done_alert: {},
      rain_postponed_alert: {},
      recovery_alert: {},
    },
    isOpen: () => false,
    soilMoisture: 40,
    soilTemperature: null,
    airTemperature: 20,
    airHumidity: 55,
    terminal: { down: false },
    devices: [{ id: 'd1', name: 'Capteur d’air', online: true, battery: 80, batteryLow: null }],
    rainPostponed: null,
    pumpStuck: { active: false },
    ...over,
  };
}
const find = (i: AlertInput, key: string) => buildConditions(i).find((c) => c.key === key);

/** Rejoue une suite de mesures (minute, valeur) et renvoie les alertes envoyées. */
function play(key: string, steps: [min: number, over: Partial<AlertInput>][]) {
  let state: AlertState = initialState;
  const events: string[] = [];
  for (const [min, over] of steps) {
    const condition = find(input({ ...over, isOpen: (k) => k === key && state.open }), key) as Condition;
    const result = step(condition, state, at(min));
    state = result.state;
    if (result.notify) events.push(`${min}:${result.notify}`);
  }
  return events;
}

describe('délais et retour à la normale', () => {
  it('tout va bien : aucune condition active', () => {
    expect(buildConditions(input()).filter((c) => c.active)).toEqual([]);
  });

  it('chaleur : après 10 min seulement, une fois, puis retour à la normale', () => {
    const hot = { airTemperature: 36 };
    expect(play('heat', [[0, hot], [9, hot], [10, hot], [11, hot], [200, hot], [201, { airTemperature: 30 }]])).toEqual(['10:raise', '201:recover']);
  });

  it('une interruption remet le délai à zéro', () => {
    const hot = { airTemperature: 36 };
    expect(play('heat', [[0, hot], [5, { airTemperature: 30 }], [6, hot], [12, hot], [16, hot]])).toEqual(['16:raise']);
  });

  it('une oscillation autour du seuil ne répète pas l’alerte (marge de 1 °C)', () => {
    expect(
      play('heat', [[0, { airTemperature: 36 }], [10, { airTemperature: 36 }], [11, { airTemperature: 34.5 }], [12, { airTemperature: 35.5 }], [13, { airTemperature: 34 }]]),
    ).toEqual(['10:raise', '13:recover']);
  });

  it('gel : au plus une alerte toutes les 12 h, même après un retour à la normale', () => {
    const cold = { airTemperature: 1 };
    expect(play('frost', [[0, cold], [60, { airTemperature: 5 }], [120, cold], [719, cold], [720, cold]])).toEqual(['0:raise', '60:recover', '720:raise']);
  });

  it('gel : le sol est prioritaire sur l’air', () => {
    expect(find(input({ soilTemperature: 6, airTemperature: 0 }), 'frost')?.active).toBe(false);
    expect(find(input({ soilTemperature: null, airTemperature: 0 }), 'frost')?.message).toContain('L’air');
    expect(find(input({ soilTemperature: 2 }), 'frost')?.active).toBe(false); // 2 °C pile
  });
});

describe('données inconnues', () => {
  it('ne déclenche rien et remet le délai à zéro', () => {
    const dry = { soilMoisture: 20 };
    expect(play('soil_dry', [[0, dry], [20, { soilMoisture: null }], [31, dry], [60, dry], [61, dry]])).toEqual(['61:raise']);
  });

  it('une alerte ouverte n’est pas déclarée résolue si la mesure disparaît', () => {
    const dry = { soilMoisture: 20 };
    expect(play('soil_dry', [[0, dry], [30, dry], [40, { soilMoisture: null }], [50, { soilMoisture: 45 }]])).toEqual(['30:raise', '50:recover']);
  });

  it('terminal en panne : une seule alerte, rien pour chaque capteur', () => {
    const i = input({ terminal: { down: true }, devices: [{ id: 'd1', name: 'Air', online: false, battery: 5, batteryLow: true }] });
    expect(find(i, 'terminal')?.active).toBe(true);
    expect(find(i, 'offline:d1')?.active).toBeNull();
    expect(find(i, 'battery:d1')?.active).toBeNull();
  });

  it('terminal jamais connecté : pas une panne', () => {
    expect(find(input({ terminal: null }), 'terminal')?.active).toBeNull();
  });
});

describe('appareils, pluie et pompe', () => {
  it('pile faible : pourcentage ou signal du capteur, rien sans information de pile', () => {
    const battery = (battery: number | null, batteryLow: boolean | null) =>
      find(input({ devices: [{ id: 'd1', name: 'X', online: true, battery, batteryLow }] }), 'battery:d1')?.active;
    expect(battery(19, null)).toBe(true);
    expect(battery(20, null)).toBe(false);
    expect(battery(null, true)).toBe(true);
    expect(battery(90, true)).toBe(true);
    expect(battery(null, null)).toBeUndefined();
  });

  it('capteur hors ligne depuis 1 min, puis de retour', () => {
    const device = (online: boolean) => ({ devices: [{ id: 'd1', name: 'Air', online, battery: null, batteryLow: null }] });
    expect(play('offline:d1', [[0, device(false)], [1, device(false)], [5, device(true)]])).toEqual(['1:raise', '5:recover']);
  });

  it('Raspberry : le délai part du dernier signal connu', () => {
    const down = { terminal: { down: true, since: at(0) } };
    expect(play('terminal', [[2, down], [4, down], [5, down], [8, { terminal: { down: false } }]])).toEqual(['5:raise', '8:recover']);
  });

  it('pompe qui ne s’arrête pas : après 1 min, rappelée, même si toutes les alertes sont désactivées', () => {
    const rules = Object.fromEntries(Object.keys(input().rules).map((id) => [id, null])) as AlertInput['rules'];
    expect(buildConditions(input({ rules })).map((c) => c.key)).toEqual(['pump_stop']);
    const stuck = { rules, pumpStuck: { active: true, since: at(0) } };
    expect(play('pump_stop', [[0.5, stuck], [1, stuck], [5, stuck], [12, stuck], [13, { rules }]])).toEqual(['1:raise', '12:raise', '13:recover']);
  });

  it('pompe : un état inconnu n’annonce jamais un arrêt', () => {
    const stuck = { pumpStuck: { active: true, since: at(0) } };
    expect(play('pump_stop', [[1, stuck], [5, { pumpStuck: { active: null } }], [9, {}]])).toEqual(['1:raise', '9:recover']);
  });

  it('arrosage reporté à cause de la pluie : une fois par 12 h, sans retour à la normale', () => {
    const rain = { rainPostponed: 'Pluie prévue' };
    expect(play('rain', [[0, rain], [60, {}], [120, rain], [720, rain]])).toEqual(['0:raise', '720:raise']);
  });

  it('la description suit les seuils choisis', () => {
    expect(describeRule('heat_alert', { above: 30, minutes: 10 }, '')).toBe('Air à plus de 30 °C pendant 10 min.');
    expect(describeRule('humid_alert', { above: 85, minutes: 360 }, '')).toContain('pendant 6 h');
    expect(describeRule('recovery_alert', {}, 'texte en base')).toBe('texte en base');
  });
});
