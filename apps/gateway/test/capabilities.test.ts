import { describe, expect, it } from 'vitest';
import { devicesFromBridge, toAccess } from '../src/capabilities.js';

// Extraits réalistes de `zigbee2mqtt/bridge/devices` (champs inutiles retirés).
const bridgeDevices = [
  {
    ieee_address: '0x00124b0029000000',
    type: 'Coordinator',
    friendly_name: 'Coordinator',
    definition: null,
  },
  {
    // Capteur de sol Tuya (humidité + température)
    ieee_address: '0xa4c1380000000001',
    type: 'EndDevice',
    friendly_name: 'sonde_potager',
    definition: {
      model: 'TS0601_soil',
      vendor: 'Tuya',
      description: 'Soil sensor',
      exposes: [
        { type: 'numeric', name: 'temperature', property: 'temperature', access: 1, unit: '°C' },
        { type: 'numeric', name: 'soil_moisture', property: 'soil_moisture', access: 1, unit: '%' },
        { type: 'numeric', name: 'battery', property: 'battery', access: 1, unit: '%', value_min: 0, value_max: 100 },
        { type: 'enum', name: 'battery_state', property: 'battery_state', access: 1, values: ['low', 'middle', 'high'] },
        { type: 'enum', name: 'temperature_unit', property: 'temperature_unit', access: 3, values: ['celsius', 'fahrenheit'] },
        { type: 'numeric', name: 'linkquality', property: 'linkquality', access: 1, unit: 'lqi', value_min: 0, value_max: 255 },
      ],
    },
  },
  {
    // Capteur température / humidité Aqara
    ieee_address: '0x00158d0000000002',
    type: 'EndDevice',
    friendly_name: 'serre',
    definition: {
      model: 'WSDCGQ11LM',
      vendor: 'Aqara',
      description: 'Temperature, humidity and pressure sensor',
      exposes: [
        { type: 'numeric', name: 'temperature', property: 'temperature', access: 1, unit: '°C' },
        { type: 'numeric', name: 'humidity', property: 'humidity', access: 1, unit: '%' },
      ],
    },
  },
  {
    // Prise mesurante (pompe) : composite « switch » + mesures
    ieee_address: '0xa4c1380000000003',
    type: 'Router',
    friendly_name: 'pompe',
    definition: {
      model: 'TS011F_plug_1',
      vendor: 'Tuya',
      description: 'Smart plug (with power monitoring)',
      exposes: [
        {
          type: 'switch',
          features: [
            { type: 'binary', name: 'state', property: 'state', access: 7, value_on: 'ON', value_off: 'OFF', value_toggle: 'TOGGLE' },
          ],
        },
        { type: 'numeric', name: 'power', property: 'power', access: 5, unit: 'W' },
        { type: 'numeric', name: 'energy', property: 'energy', access: 5, unit: 'kWh' },
        { type: 'enum', name: 'power_outage_memory', property: 'power_outage_memory', access: 7, values: ['on', 'off', 'restore'] },
      ],
    },
  },
  {
    // Capteur inventé, inconnu de nous : doit être décrit sans aucun code spécifique
    ieee_address: '0x0000000000000004',
    type: 'EndDevice',
    friendly_name: 'jardin/capteur mystere',
    definition: {
      model: 'GX-3000',
      vendor: 'GardenX',
      exposes: [
        { type: 'numeric', name: 'illuminance', property: 'illuminance_lux', access: 1, unit: 'lx' },
        { type: 'text', name: 'firmware_note', property: 'firmware_note', access: 1 },
        { type: 'switch', endpoint: 'l2', features: [{ type: 'binary', name: 'state', property: 'state_l2', access: 2, value_on: 'ON', value_off: 'OFF' }] },
        { type: 'list', name: 'schedule', property: 'schedule', access: 3 },
      ],
    },
  },
  {
    // Appairage en cours : pas encore de définition
    ieee_address: '0x0000000000000005',
    type: 'EndDevice',
    friendly_name: '0x0000000000000005',
    definition: null,
  },
];

describe('toAccess', () => {
  it('traduit le masque de bits Z2M', () => {
    expect(toAccess(1)).toBe('read');
    expect(toAccess(5)).toBe('read');
    expect(toAccess(2)).toBe('write');
    expect(toAccess(3)).toBe('readwrite');
    expect(toAccess(7)).toBe('readwrite');
  });
});

describe('devicesFromBridge', () => {
  const devices = devicesFromBridge(bridgeDevices);
  const byName = (n: string) => devices.find((d) => d.friendlyName === n)!;

  it('ignore le coordinateur et les appareils sans définition', () => {
    expect(devices.map((d) => d.friendlyName)).toEqual(['sonde_potager', 'serre', 'pompe', 'jardin/capteur mystere']);
  });

  it('décrit le capteur de sol Tuya', () => {
    const d = byName('sonde_potager');
    expect(d).toMatchObject({ ieee: '0xa4c1380000000001', model: 'TS0601_soil', vendor: 'Tuya', description: 'Soil sensor' });
    expect(d.capabilities).toContainEqual({ name: 'soil_moisture', type: 'numeric', unit: '%', access: 'read' });
    expect(d.capabilities).toContainEqual({ name: 'temperature', type: 'numeric', unit: '°C', access: 'read' });
    expect(d.capabilities).toContainEqual({ name: 'battery', type: 'numeric', unit: '%', access: 'read', min: 0, max: 100 });
    expect(d.capabilities).toContainEqual({ name: 'temperature_unit', type: 'enum', access: 'readwrite', values: ['celsius', 'fahrenheit'] });
  });

  it('décrit le capteur température / humidité', () => {
    expect(byName('serre').capabilities).toEqual([
      { name: 'temperature', type: 'numeric', unit: '°C', access: 'read' },
      { name: 'humidity', type: 'numeric', unit: '%', access: 'read' },
    ]);
  });

  it('aplatit le switch de la prise en capacité « state » pilotable', () => {
    const caps = byName('pompe').capabilities;
    expect(caps[0]).toEqual({ name: 'state', type: 'binary', access: 'readwrite', valueOn: 'ON', valueOff: 'OFF' });
    expect(caps).toContainEqual({ name: 'power', type: 'numeric', unit: 'W', access: 'read' });
    expect(caps).toContainEqual({ name: 'energy', type: 'numeric', unit: 'kWh', access: 'read' });
  });

  it('décrit un capteur inconnu à partir de ses seuls exposes', () => {
    const d = byName('jardin/capteur mystere');
    expect(d.vendor).toBe('GardenX');
    expect(d.description).toBeUndefined();
    expect(d.capabilities).toEqual([
      { name: 'illuminance_lux', type: 'numeric', unit: 'lx', access: 'read' },
      { name: 'firmware_note', type: 'text', access: 'read' },
      { name: 'state_l2', type: 'binary', access: 'write', valueOn: 'ON', valueOff: 'OFF' },
    ]); // le type « list » est ignoré
  });

  it('renvoie une liste vide si le message n\'est pas un tableau', () => {
    expect(devicesFromBridge({})).toEqual([]);
  });
});
