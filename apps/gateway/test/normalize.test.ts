import { describe, expect, it } from 'vitest';
import { normalizeMessage } from '../src/normalize.js';

const names = new Map([
  ['sonde_potager', '0xa4c1380000000001'],
  ['jardin/pompe', '0xa4c1380000000003'],
]);
const now = new Date('2026-11-12T10:00:00.000Z');

describe('normalizeMessage', () => {
  it('normalise un message de capteur de sol', () => {
    const payload = JSON.stringify({ soil_moisture: 42, temperature: 12.5, battery: 87, linkquality: 120 });
    expect(normalizeMessage('zigbee2mqtt/sonde_potager', payload, 'zigbee2mqtt', names, now)).toEqual({
      ieee: '0xa4c1380000000001',
      readings: { soil_moisture: 42, temperature: 12.5, battery: 87, linkquality: 120 },
      ts: '2026-11-12T10:00:00.000Z',
    });
  });

  it('garde chaînes, booléens et null, ignore les objets imbriqués', () => {
    const payload = JSON.stringify({ state: 'ON', power: 35.2, child_lock: false, energy: null, update: { state: 'idle' }, list: [1] });
    expect(normalizeMessage('zigbee2mqtt/jardin/pompe', payload, 'zigbee2mqtt', names, now)?.readings).toEqual({
      state: 'ON',
      power: 35.2,
      child_lock: false,
      energy: null,
    });
  });

  it.each([
    'zigbee2mqtt/bridge/state',
    'zigbee2mqtt/bridge/devices',
    'zigbee2mqtt/sonde_potager/set',
    'zigbee2mqtt/sonde_potager/get',
    'zigbee2mqtt/sonde_potager/availability',
    'zigbee2mqtt/appareil_inconnu',
    'autre/sonde_potager',
  ])('ignore %s', (topic) => {
    expect(normalizeMessage(topic, '{"temperature":20}', 'zigbee2mqtt', names, now)).toBeNull();
  });

  it('ignore un message illisible ou sans valeur', () => {
    expect(normalizeMessage('zigbee2mqtt/sonde_potager', 'pas du json', 'zigbee2mqtt', names, now)).toBeNull();
    expect(normalizeMessage('zigbee2mqtt/sonde_potager', '[1,2]', 'zigbee2mqtt', names, now)).toBeNull();
    expect(normalizeMessage('zigbee2mqtt/sonde_potager', '{"update":{}}', 'zigbee2mqtt', names, now)).toBeNull();
  });
});
