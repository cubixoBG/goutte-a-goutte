// Tests des parties qui protègent l'app : affichage générique, validation des données serveur, configuration.
import { describe, expect, it } from '@jest/globals';

import { parseServerMessage, reconnectDelay } from '../api/realtime';
import { deviceSchema, TERMINAL_CODE, type Capability, type Device } from '../api/schemas';
import { capabilityLabel, deviceValue, formatValue, primaryCapability } from '../capabilities';
import { findPump, hideStale, isPumpOn, numeric } from '../live/garden';
import { readConfig } from '../config';

const cap = (c: Partial<Capability> & { name: string }): Capability => ({ type: 'numeric', access: 'read', ...c });

describe('affichage générique des capacités', () => {
  it('traduit une capacité connue', () => {
    expect(capabilityLabel('soil_moisture')).toBe('Humidité du sol');
    // Espace insécable avant l'unité (typographie française).
    expect(formatValue(cap({ name: 'soil_moisture', unit: '%' }), 28)).toBe('28 %');
  });

  it('affiche un capteur inconnu sans code dédié', () => {
    expect(capabilityLabel('leaf_wetness')).toBe('Leaf wetness');
    expect(formatValue(cap({ name: 'leaf_wetness', unit: 'mm' }), 3.25)).toBe('3,3 mm');
  });

  it('libelle les binaires et les énumérations', () => {
    const state = cap({ name: 'state', type: 'binary', access: 'readwrite', valueOn: 'ON', valueOff: 'OFF' });
    expect(formatValue(state, 'ON')).toBe('Allumée');
    expect(formatValue(state, 'OFF')).toBe('Éteinte');
    expect(formatValue(cap({ name: 'mode', type: 'enum' }), 'eco_mode')).toBe('Eco mode');
    expect(formatValue(state, null)).toBe('N/A');
  });

  it('affiche « N/A » pour un capteur hors ligne, jamais sa dernière mesure', () => {
    const soil = cap({ name: 'soil_moisture', unit: '%' });
    const device = { online: true, state: { soil_moisture: 28 }, capabilities: [soil] } as unknown as Device;
    expect(deviceValue(device, soil)).toBe('28 %');
    expect(deviceValue({ ...device, online: false }, soil)).toBe('N/A');
    expect(numeric({ ...device, online: false }, 'soil_moisture')).toBeNull();
    expect(deviceValue(device, undefined)).toBe('N/A');
  });

  it('connexion perdue : toutes les valeurs passent en « N/A »', () => {
    const soil = cap({ name: 'soil_moisture', unit: '%' });
    const device = { online: true, state: { soil_moisture: 28 }, capabilities: [soil] } as unknown as Device;
    expect(deviceValue(hideStale([device], true)![0]!, soil)).toBe('28\u00A0%');
    expect(deviceValue(hideStale([device], false)![0]!, soil)).toBe('N/A');
  });

  it('capteur d’ouverture : true = fermé, même si Zigbee2MQTT annonce value_on = false', () => {
    const contact = cap({ name: 'contact', type: 'binary', valueOn: false, valueOff: true });
    expect(formatValue(contact, true)).toBe('Fermé');
    expect(formatValue(contact, false)).toBe('Ouvert');
  });

  it('la pompe est la prise (state), pas un réglage, et n’est jamais « allumée » hors ligne', () => {
    const lock = cap({ name: 'child_lock', type: 'binary', access: 'readwrite', valueOn: 'LOCK', valueOff: 'UNLOCK' });
    const state = cap({ name: 'state', type: 'binary', access: 'readwrite', valueOn: 'ON', valueOff: 'OFF' });
    const plug = { online: true, state: { state: 'ON', child_lock: 'LOCK' }, capabilities: [lock, state] } as unknown as Device;
    expect(findPump([plug])?.capability.name).toBe('state');
    expect(isPumpOn(findPump([plug]))).toBe(true);
    expect(isPumpOn(findPump([{ ...plug, online: false }]))).toBe(false);
    expect(findPump([{ ...plug, capabilities: [lock] }])).toBeUndefined();
  });

  it('ne met jamais la qualité du signal en vedette', () => {
    const device = { capabilities: [cap({ name: 'linkquality', unit: 'lqi' }), cap({ name: 'temperature', unit: '°C' })] } as Device;
    expect(primaryCapability(device)?.name).toBe('temperature');
  });
});

describe('validation des données du serveur', () => {
  const device = {
    id: 'd1', name: 'Sonde', model: 'X', terminalId: 't1', zone: null, online: true,
    lastSeen: '2026-11-12T09:00:00.000Z', battery: 87,
    capabilities: [{ name: 'soil_moisture', type: 'numeric', unit: '%', access: 'read' }],
    state: { soil_moisture: 28 },
  };

  it('accepte un appareil valide', () => {
    expect(deviceSchema.safeParse(device).success).toBe(true);
  });

  it('refuse un appareil mal formé', () => {
    expect(deviceSchema.safeParse({ ...device, online: 'oui' }).success).toBe(false);
    expect(deviceSchema.safeParse({ ...device, capabilities: [{ name: 'x', type: 'bizarre', access: 'read' }] }).success).toBe(false);
  });

  it('ignore les messages temps réel invalides au lieu de planter', () => {
    expect(parseServerMessage('pas du json')).toBeNull();
    expect(parseServerMessage(JSON.stringify({ type: 'inconnu' }))).toBeNull();
    expect(parseServerMessage(42)).toBeNull();
  });

  it('vérifie le format du code terminal', () => {
    expect(TERMINAL_CODE.test('GAG-AB12-CD34')).toBe(true);
    expect(TERMINAL_CODE.test('gag-ab12-cd34')).toBe(false);
    expect(TERMINAL_CODE.test('GAG-AB12-CD34; rm')).toBe(false);
  });
});

describe('configuration', () => {
  it('sans URL d’API : erreur, jamais de données fictives par défaut', () => {
    expect(readConfig({ dev: true }).ok).toBe(false);
    expect(readConfig({ mode: 'mock', dev: true })).toMatchObject({ ok: true, mode: 'mock' });
  });

  it('refuse HTTP en production', () => {
    expect(readConfig({ apiUrl: 'http://api.exemple.fr', dev: false }).ok).toBe(false);
    expect(readConfig({ apiUrl: 'https://api.exemple.fr', dev: false })).toMatchObject({ ok: true, wsUrl: 'wss://api.exemple.fr/realtime' });
  });

  it('tolère HTTP en développement (API sur le réseau local)', () => {
    expect(readConfig({ apiUrl: 'http://192.168.1.10:3000', dev: true }).ok).toBe(true);
  });
});

describe('reconnexion temps réel', () => {
  it('attend de plus en plus longtemps, sans dépasser 30 s', () => {
    expect(reconnectDelay(0, () => 0)).toBe(500);
    expect(reconnectDelay(3, () => 1)).toBe(8000);
    expect(reconnectDelay(20, () => 1)).toBe(30000);
  });
});
