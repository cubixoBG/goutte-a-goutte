import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createFailsafe } from '../src/failsafe.js';
import { parseAvailability } from '../src/normalize.js';

describe('arrêt de secours de la pompe', () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it('coupe après le délai, sans que les mesures suivantes le prolongent, et insiste jusqu’à la confirmation', () => {
    const turnOff = vi.fn();
    const observe = createFailsafe(turnOff, 1000, 100);
    observe('0x01', true);
    vi.advanceTimersByTime(900);
    observe('0x01', true);
    expect(turnOff).not.toHaveBeenCalled();
    vi.advanceTimersByTime(100);
    expect(turnOff).toHaveBeenCalledExactlyOnceWith('0x01');
    vi.advanceTimersByTime(200);
    expect(turnOff).toHaveBeenCalledTimes(3);
    observe('0x01', false);
    vi.advanceTimersByTime(5000);
    expect(turnOff).toHaveBeenCalledTimes(3);
  });

  it('ne fait rien si la pompe s’arrête avant le délai', () => {
    const turnOff = vi.fn();
    const observe = createFailsafe(turnOff, 1000, 100);
    observe('0x01', true);
    observe('0x01', false);
    vi.advanceTimersByTime(5000);
    expect(turnOff).not.toHaveBeenCalled();
  });
});

describe('parseAvailability', () => {
  it.each([
    ['zigbee2mqtt/sonde/availability', '{"state":"offline"}', { name: 'sonde', online: false }],
    ['zigbee2mqtt/jardin/pompe/availability', 'online', { name: 'jardin/pompe', online: true }],
    ['zigbee2mqtt/sonde/availability', '', { name: 'sonde', online: true }], // message retenu effacé (renommage)
    ['zigbee2mqtt/sonde', '{"state":"offline"}', null],
    ['autre/sonde/availability', 'offline', null],
  ])('%s %s', (topic, payload, expected) => {
    expect(parseAvailability(topic, payload, 'zigbee2mqtt')).toEqual(expected);
  });
});
