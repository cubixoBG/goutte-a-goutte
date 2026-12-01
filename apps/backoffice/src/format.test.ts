import { describe, expect, it } from 'vitest';

import { describeRule, deviceValue, formatValue, mainReading, readings, relativeTime } from './format';
import type { Capability, Device } from './schemas';

const cap = (over: Partial<Capability>): Capability => ({ name: 'x', type: 'numeric', access: 'read', ...over });
const contact = cap({ name: 'contact', type: 'binary', valueOn: false, valueOff: true });
const device = (over: Partial<Device>): Device => ({
  id: 'd', name: 'Portillon', model: 'M', terminalId: 't', zone: null, online: true, lastSeen: '', battery: null,
  capabilities: [contact], state: { contact: false }, ieee: '0x', disabled: false, originalName: 'x', ...over,
});

describe('affichage des mesures', () => {
  it('capteur d’ouverture : false = ouvert, true = fermé', () => {
    expect(formatValue(contact, false)).toBe('Ouvert');
    expect(formatValue(contact, true)).toBe('Fermé');
  });

  it('capteur inconnu affiché sans code dédié', () => {
    expect(formatValue(cap({ name: 'leaf_wetness', unit: 'lx' }), 12.34)).toBe('12,3 lx');
    expect(formatValue(cap({ name: 'inconnu', type: 'binary' }), true)).toBe('Oui');
    expect(mainReading(device({ capabilities: [cap({ name: 'battery' }), cap({ name: 'leaf_wetness' })] }))?.name).toBe('leaf_wetness');
  });

  it('hors ligne ou sans mesure : N/A ; réglages masqués', () => {
    expect(deviceValue(device({}), contact)).toBe('Ouvert');
    expect(deviceValue(device({ online: false }), contact)).toBe('N/A');
    expect(deviceValue(device({ state: {} }), contact)).toBe('N/A');
    expect(readings(device({ capabilities: [contact, cap({ name: 'child_lock', access: 'readwrite' }), cap({ name: 'state', access: 'readwrite' })] })).map((c) => c.name)).toEqual(['contact', 'state']);
  });
});

it('résume une règle en français', () => {
  const rule = {
    when: { deviceId: 'd', capability: 'contact', operator: 'eq' as const, value: false, forMinutes: 2 },
    between: { from: '22:00', to: '06:00' }, cooldownMinutes: 60, message: 'x', pump: { on: true as const, durationMin: 5 },
  };
  expect(describeRule(rule, [device({})])).toBe(
    'Si Portillon · Ouverture est « Ouvert », pendant 2 min, entre 22:00 et 06:00, alors envoyer une notification et allumer la pompe 5 min.',
  );
  expect(describeRule(rule, [device({ disabled: true })])).toContain('capteur désactivé');
  expect(describeRule(rule, [])).toContain('plus disponible');
});

it('temps écoulé', () => {
  const now = Date.parse('2026-12-01T12:00:00Z');
  expect(relativeTime('2026-12-01T12:00:20Z', now)).toBe('à l’instant');
  expect(relativeTime('2026-12-01T11:53:00Z', now)).toBe('il y a 7 min');
  expect(relativeTime('2026-11-30T12:00:00Z', now)).toBe('il y a 24 h');
});
