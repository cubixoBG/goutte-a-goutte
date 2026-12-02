import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { parseConfig } from '../src/config.js';

// Valeurs tirées au hasard à chaque lancement : aucun identifiant écrit dans le code.
const TERMINAL_KEY = randomUUID();
const MQTT_PASSWORD = randomUUID();
const valid = {
  API_URL: 'https://api.exemple.fr/',
  TERMINAL_ID: 't1',
  TERMINAL_KEY,
  MQTT_USER: 'gateway',
  MQTT_PASSWORD,
};

describe('parseConfig', () => {
  it('applique les valeurs par défaut et retire le / final', () => {
    expect(parseConfig(valid)).toMatchObject({
      API_URL: 'https://api.exemple.fr',
      MQTT_URL: 'mqtt://localhost:1883',
      Z2M_BASE_TOPIC: 'zigbee2mqtt',
      QUEUE_PATH: './data/queue.jsonl',
    });
  });

  it('refuse http:// sauf ALLOW_INSECURE_API=true', () => {
    expect(() => parseConfig({ ...valid, API_URL: 'http://192.168.1.10:3000' })).toThrow(/https/);
    expect(parseConfig({ ...valid, API_URL: 'http://192.168.1.10:3000', ALLOW_INSECURE_API: 'true' }).API_URL).toBe('http://192.168.1.10:3000');
  });

  it('nomme la variable manquante sans afficher les secrets', () => {
    let message = '';
    try {
      parseConfig({ ...valid, TERMINAL_ID: '' });
    } catch (err) {
      message = (err as Error).message;
    }
    expect(message).toContain('TERMINAL_ID');
    expect(message).not.toContain(TERMINAL_KEY);
    expect(message).not.toContain(MQTT_PASSWORD);
  });
});
