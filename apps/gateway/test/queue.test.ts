import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import type { GatewayEvent } from '../src/normalize.js';
import { HttpError } from '../src/api.js';
import { EventQueue, flushQueue } from '../src/queue.js';

vi.mock('../src/log.js', () => ({ log: () => {}, logError: () => {} }));

const tmpQueue = () => join(mkdtempSync(join(tmpdir(), 'gateway-')), 'data', 'queue.jsonl');
const ev = (n: number): GatewayEvent => ({ ieee: '0x01', readings: { n }, ts: '2026-11-12T10:00:00.000Z' });

describe('EventQueue', () => {
  it('relit la file après un redémarrage', () => {
    const path = tmpQueue();
    const q = new EventQueue(path);
    q.push(ev(1));
    q.push(ev(2));
    const reloaded = new EventQueue(path);
    expect(reloaded.peek(10)).toEqual([ev(1), ev(2)]);
  });

  it('ignore une dernière ligne tronquée (coupure de courant)', () => {
    const path = tmpQueue();
    new EventQueue(path).push(ev(1));
    writeFileSync(path, readFileSync(path, 'utf8') + '{"ieee":"0x0');
    expect(new EventQueue(path).size).toBe(1);
  });

  it('jette les plus anciens au-delà de la taille maximale', () => {
    const path = tmpQueue();
    const q = new EventQueue(path, 3);
    for (let i = 1; i <= 5; i++) q.push(ev(i));
    expect(q.peek(10)).toEqual([ev(3), ev(4), ev(5)]);
    expect(new EventQueue(path, 3).size).toBe(3);
  });
});

describe('flushQueue', () => {
  it('retire les événements seulement après un envoi réussi, par lots', async () => {
    const path = tmpQueue();
    const q = new EventQueue(path);
    for (let i = 1; i <= 120; i++) q.push(ev(i));
    const send = vi.fn(async (_batch: GatewayEvent[]) => {});
    expect(await flushQueue(q, send, 50)).toBe(120);
    expect(send.mock.calls.map(([batch]) => batch.length)).toEqual([50, 50, 20]);
    expect(q.size).toBe(0);
    expect(new EventQueue(path).size).toBe(0);
  });

  it('garde tout en file si l\'API ne répond pas', async () => {
    const path = tmpQueue();
    const q = new EventQueue(path);
    for (let i = 1; i <= 3; i++) q.push(ev(i));
    await expect(flushQueue(q, async () => { throw new Error('réseau coupé'); })).rejects.toThrow('réseau coupé');
    expect(q.size).toBe(3);
    expect(new EventQueue(path).size).toBe(3);
  });

  it('garde le lot en échec quand un lot précédent est passé', async () => {
    const q = new EventQueue(tmpQueue());
    for (let i = 1; i <= 60; i++) q.push(ev(i));
    let calls = 0;
    const send = async () => { if (++calls === 2) throw new Error('HTTP 503'); };
    await expect(flushQueue(q, send, 50)).rejects.toThrow();
    expect(q.peek(1)).toEqual([ev(51)]);
    expect(q.size).toBe(10);
  });

  it('écarte un lot refusé définitivement (400) pour ne pas bloquer les suivants', async () => {
    const q = new EventQueue(tmpQueue());
    for (let i = 1; i <= 60; i++) q.push(ev(i));
    let calls = 0;
    const send = async () => { if (++calls === 1) throw new HttpError('HTTP 400', 400); };
    const onRejected = vi.fn();
    expect(await flushQueue(q, send, 50, onRejected)).toBe(10);
    expect(onRejected).toHaveBeenCalledWith(50, expect.any(HttpError));
    expect(q.size).toBe(0);
  });

  it('garde le lot sur une panne temporaire de l\'API (503, 429, 401)', async () => {
    for (const status of [503, 429, 401]) {
      const q = new EventQueue(tmpQueue());
      q.push(ev(1));
      await expect(flushQueue(q, async () => { throw new HttpError(`HTTP ${status}`, status); })).rejects.toThrow();
      expect(q.size).toBe(1);
    }
  });
});
