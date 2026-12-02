import { describe, expect, it } from 'vitest';
import { parseServerMessage, toMqttPublish } from '../src/commands.js';

const names = new Map([['0xa4c1380000000003', 'pompe']]);

describe('parseServerMessage', () => {
  it('accepte une commande valide', () => {
    const raw = JSON.stringify({ type: 'command', commandId: 'c1', ieee: '0xa4c1380000000003', payload: { state: 'ON' } });
    expect(parseServerMessage(raw)).toEqual({ type: 'command', commandId: 'c1', ieee: '0xa4c1380000000003', payload: { state: 'ON' } });
  });

  it('accepte permit_join', () => {
    expect(parseServerMessage('{"type":"permit_join","seconds":120}')).toEqual({ type: 'permit_join', seconds: 120 });
  });

  it.each([
    ['type inconnu', '{"type":"publish","topic":"zigbee2mqtt/bridge/request/device/remove"}'],
    ['commande sans payload', '{"type":"command","commandId":"c1","ieee":"0x1"}'],
    ['payload non objet', '{"type":"command","commandId":"c1","ieee":"0x1","payload":"ON"}'],
    ['permit_join trop long', '{"type":"permit_join","seconds":9999}'],
    ['JSON invalide', 'pas du json'],
  ])('refuse : %s', (_, raw) => {
    expect(parseServerMessage(raw)).toBeNull();
  });
});

describe('toMqttPublish', () => {
  it('publie la commande sur <friendlyName>/set', () => {
    const msg = { type: 'command' as const, commandId: 'c1', ieee: '0xa4c1380000000003', payload: { state: 'ON' } };
    expect(toMqttPublish(msg, 'zigbee2mqtt', names)).toEqual({ topic: 'zigbee2mqtt/pompe/set', payload: '{"state":"ON"}' });
  });

  it('publie permit_join sur la requête du bridge', () => {
    expect(toMqttPublish({ type: 'permit_join', seconds: 60 }, 'zigbee2mqtt', names)).toEqual({
      topic: 'zigbee2mqtt/bridge/request/permit_join',
      payload: '{"time":60}',
    });
  });

  it('renvoie une erreur pour un ieee inconnu', () => {
    const msg = { type: 'command' as const, commandId: 'c2', ieee: '0xdead', payload: { state: 'ON' } };
    expect(toMqttPublish(msg, 'zigbee2mqtt', names)).toEqual({ error: 'appareil inconnu : 0xdead' });
  });
});
