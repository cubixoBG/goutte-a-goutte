// Tests d'intégration : authentification, entrées du terminal (validation, idempotence), droits d'accès.
// Base SQLite en mémoire (vitest.config.ts), aucun réseau.
import { randomUUID } from 'node:crypto';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { buildApp, type App } from '../src/app.ts';
import { hashPassword, sha256, verifyPassword } from '../src/auth.ts';
import { loadConfig } from '../src/config.ts';
import { db, now } from '../src/db.ts';
import { eventsBody } from '../src/schemas.ts';

let app: App;
const KEY = 'cle-de-test-suffisamment-longue-0123456789';
const terminalId = randomUUID();
const otherTerminalId = randomUUID();
const auth = { authorization: `Terminal ${terminalId}:${KEY}` };

function createTerminal(id: string, ownerId: string | null, code: string) {
  db.prepare('INSERT INTO terminals (id, name, key_hash, claim_code_hash, owner_id, created_at) VALUES (?, ?, ?, ?, ?, ?)').run(
    id,
    'Test',
    sha256(KEY).toString('hex'),
    sha256(code).toString('hex'),
    ownerId,
    now(),
  );
}
async function createUser(email: string, role: 'admin' | 'user') {
  const id = randomUUID();
  db.prepare('INSERT INTO users (id, email, name, role, password_hash, created_at) VALUES (?, ?, ?, ?, ?, ?)').run(
    id,
    email,
    'Test',
    role,
    await hashPassword('mot-de-passe-solide'),
    now(),
  );
  return id;
}
async function login(email: string) {
  // IP différente à chaque fois : la limite de 5 connexions/min par IP est testée à part.
  const remoteAddress = `10.0.0.${Math.floor(Math.random() * 250)}`;
  const res = await app.inject({ method: 'POST', url: '/auth/login', remoteAddress, payload: { email, password: 'mot-de-passe-solide' } });
  return { authorization: `Bearer ${res.json().token}` };
}

const soilProbe = {
  ieee: '0x00158d0001',
  friendlyName: 'Sonde du potager',
  model: 'TS0601_soil',
  capabilities: [
    { name: 'soil_moisture', type: 'numeric', unit: '%', access: 'read', min: 0, max: 100 },
    { name: 'temperature', type: 'numeric', unit: '°C', access: 'read' },
  ],
};

beforeAll(async () => {
  ({ app } = await buildApp(loadConfig({ JWT_SECRET: 'x'.repeat(32), LOG_LEVEL: 'silent' })));
  const ownerId = await createUser('jardinier@exemple.fr', 'user');
  await createUser('voisin@exemple.fr', 'user');
  createTerminal(terminalId, ownerId, 'GAG-AAAA-AAAA');
  createTerminal(otherTerminalId, null, 'GAG-BBBB-BBBB');
});
afterAll(() => app.close());

describe('mots de passe', () => {
  it('hachage salé et vérification', async () => {
    const a = await hashPassword('secret-123456');
    expect(a).not.toContain('secret');
    expect(a).not.toBe(await hashPassword('secret-123456')); // sel différent
    expect(await verifyPassword('secret-123456', a)).toBe(true);
    expect(await verifyPassword('mauvais', a)).toBe(false);
  });

  it('connexion : 401 générique si mauvais mot de passe ou email inconnu', async () => {
    const bad = await app.inject({ method: 'POST', url: '/auth/login', payload: { email: 'jardinier@exemple.fr', password: 'faux' } });
    const unknown = await app.inject({ method: 'POST', url: '/auth/login', payload: { email: 'inconnu@exemple.fr', password: 'faux' } });
    expect(bad.statusCode).toBe(401);
    expect(unknown.json()).toEqual(bad.json());
  });

  it('limite les tentatives de connexion (5 par minute et par IP)', async () => {
    const statuses = [];
    for (let i = 0; i < 6; i++) {
      const res = await app.inject({ method: 'POST', url: '/auth/login', remoteAddress: '192.0.2.1', payload: { email: 'x@exemple.fr', password: 'x' } });
      statuses.push(res.statusCode);
    }
    expect(statuses).toEqual([401, 401, 401, 401, 401, 429]);
  });
});

describe('authentification du terminal', () => {
  const heartbeat = { pendingEvents: 0, z2mOnline: true };

  it('refuse une mauvaise clé', async () => {
    const res = await app.inject({ method: 'POST', url: '/terminal/heartbeat', headers: { authorization: `Terminal ${terminalId}:mauvaise-cle` }, payload: heartbeat });
    expect(res.statusCode).toBe(401);
  });

  it('refuse un terminal inconnu, un JWT ou l’absence d’en-tête', async () => {
    for (const authorization of [`Terminal ${randomUUID()}:${KEY}`, 'Bearer abc', '']) {
      const res = await app.inject({ method: 'POST', url: '/terminal/heartbeat', headers: { authorization }, payload: heartbeat });
      expect(res.statusCode).toBe(401);
    }
  });

  it('accepte la bonne clé et passe le terminal en ligne', async () => {
    const res = await app.inject({ method: 'POST', url: '/terminal/heartbeat', headers: auth, payload: heartbeat });
    expect(res.statusCode).toBe(204);
    expect(db.prepare('SELECT online FROM terminals WHERE id = ?').get(terminalId)).toEqual({ online: 1 });
  });
});

describe('validation des événements du terminal', () => {
  const event = { ieee: soilProbe.ieee, readings: { soil_moisture: 42, temperature: 13.5 }, ts: '2026-11-12T08:30:00.000Z' };

  it('accepte un lot valide et normalise la date en UTC', () => {
    const parsed = eventsBody.parse({ events: [{ ...event, ts: '2026-11-12T09:30:00+01:00' }] });
    expect(parsed.events[0]!.ts).toBe('2026-11-12T08:30:00.000Z');
  });

  it.each([
    ['lot vide', { events: [] }],
    ['date invalide', { events: [{ ...event, ts: 'hier' }] }],
    ['valeur objet', { events: [{ ...event, readings: { soil_moisture: { v: 1 } } }] }],
    ['ieee manquant', { events: [{ readings: event.readings, ts: event.ts }] }],
    ['lot trop gros', { events: Array.from({ length: 501 }, () => event) }],
  ])('refuse : %s', async (_name, payload) => {
    expect(eventsBody.safeParse(payload).success).toBe(false);
    const res = await app.inject({ method: 'POST', url: '/terminal/events', headers: auth, payload });
    expect(res.statusCode).toBe(400);
    expect(res.json()).toEqual({ error: 'Requête invalide.' }); // aucun détail interne
  });

  it('synchronise un appareil inconnu sans code spécifique, puis enregistre ses mesures', async () => {
    const sync = await app.inject({ method: 'PUT', url: '/terminal/devices', headers: auth, payload: { devices: [soilProbe] } });
    expect(sync.json()).toEqual({ created: 1, updated: 0 });

    const res = await app.inject({ method: 'POST', url: '/terminal/events', headers: auth, payload: { events: [event] } });
    expect(res.json()).toEqual({ accepted: 1, duplicates: 0, unknown: 0 });
  });

  it('idempotent : un lot rejoué après coupure ne crée pas de doublon', async () => {
    const res = await app.inject({ method: 'POST', url: '/terminal/events', headers: auth, payload: { events: [event, event] } });
    expect(res.json()).toEqual({ accepted: 0, duplicates: 2, unknown: 0 });
    expect(db.prepare('SELECT COUNT(*) AS n FROM measurements').get()).toEqual({ n: 2 });
  });

  it('ignore (sans erreur) un appareil pas encore synchronisé', async () => {
    const res = await app.inject({ method: 'POST', url: '/terminal/events', headers: auth, payload: { events: [{ ...event, ieee: '0xinconnu' }] } });
    expect(res.json()).toEqual({ accepted: 0, duplicates: 0, unknown: 1 });
  });
});

describe('droits d’accès', () => {
  it('le propriétaire voit son appareil et son état ; un autre utilisateur ne voit rien', async () => {
    const owner = await login('jardinier@exemple.fr');
    const devices = (await app.inject({ url: '/devices', headers: owner })).json();
    expect(devices).toHaveLength(1);
    expect(devices[0].state).toEqual({ soil_moisture: 42, temperature: 13.5 });

    const neighbour = await login('voisin@exemple.fr');
    expect((await app.inject({ url: '/devices', headers: neighbour })).json()).toEqual([]);
    const history = await app.inject({ url: `/devices/${devices[0].id}/history?capability=soil_moisture&period=24h`, headers: neighbour });
    expect(history.statusCode).toBe(404);
  });

  it('un seul capteur déconnecté : hors ligne et sans mesure dans le résumé, puis de retour', async () => {
    const owner = await login('jardinier@exemple.fr');
    const beat = (body: object) =>
      app.inject({ method: 'POST', url: '/terminal/heartbeat', headers: auth, payload: { pendingEvents: 0, z2mOnline: true, ...body } });
    const read = async () => ({
      online: (await app.inject({ url: '/devices', headers: owner })).json()[0].online,
      soil: (await app.inject({ url: '/garden/summary', headers: owner })).json().soilMoisture,
    });

    await beat({ offlineDevices: [soilProbe.ieee] });
    expect(await read()).toEqual({ online: false, soil: null });
    await beat({}); // ancienne passerelle, sans offlineDevices
    expect(await read()).toEqual({ online: true, soil: expect.any(Number) });
    await beat({ z2mOnline: false });
    expect(await read()).toEqual({ online: false, soil: null });
    await beat({});
  });

  it('route protégée sans jeton : 401 ; jeton révoqué après déconnexion : 401', async () => {
    expect((await app.inject({ url: '/me' })).statusCode).toBe(401);
    const headers = await login('voisin@exemple.fr');
    expect((await app.inject({ url: '/me', headers })).statusCode).toBe(200);
    expect((await app.inject({ method: 'POST', url: '/auth/logout', headers })).statusCode).toBe(204);
    expect((await app.inject({ url: '/me', headers })).statusCode).toBe(401);
  });

  it('association par code : 201, puis 409 si déjà associé, 404 si inconnu', async () => {
    const headers = await login('voisin@exemple.fr');
    const claim = (code: string) => app.inject({ method: 'POST', url: '/terminals/claim', headers, payload: { code, name: 'Mon jardin' } });
    expect((await claim('GAG-BBBB-BBBB')).statusCode).toBe(201);
    expect((await claim('GAG-BBBB-BBBB')).statusCode).toBe(409);
    expect((await claim('GAG-ZZZZ-ZZZZ')).statusCode).toBe(404);
  });

  it('commande vers un terminal sans passerelle connectée : 409', async () => {
    const owner = await login('jardinier@exemple.fr');
    db.prepare("UPDATE devices SET capabilities = ? WHERE ieee = ?").run(
      JSON.stringify([{ name: 'state', type: 'binary', access: 'readwrite', valueOn: 'ON', valueOff: 'OFF' }]),
      soilProbe.ieee,
    );
    const [device] = (await app.inject({ url: '/devices', headers: owner })).json();
    const res = await app.inject({ method: 'POST', url: `/devices/${device.id}/commands`, headers: owner, payload: { capability: 'state', value: 'ON', durationMin: 5 } });
    expect(res.statusCode).toBe(409);
    const invalid = await app.inject({ method: 'POST', url: `/devices/${device.id}/commands`, headers: owner, payload: { capability: 'state', value: 'PEUT-ETRE' } });
    expect(invalid.statusCode).toBe(400);
  });
});

describe('temps réel et commande de la pompe', () => {
  const nextMessage = (ws: { once: (e: 'message', cb: (raw: unknown) => void) => void }) =>
    new Promise<any>((resolve) => ws.once('message', (raw) => resolve(JSON.parse(String(raw)))));

  it('ferme en 4401 une connexion avec un jeton invalide', async () => {
    const ws = await app.injectWS('/realtime');
    const closed = new Promise<number>((resolve) => ws.once('close', (code) => resolve(code)));
    ws.send(JSON.stringify({ type: 'auth', token: 'faux' }));
    expect(await closed).toBe(4401);
  });

  it('app → API → passerelle → ack → command.result, puis état réel → arrosage enregistré', async () => {
    const owner = await login('jardinier@exemple.fr');
    const [device] = (await app.inject({ url: '/devices', headers: owner })).json();

    const gateway = await app.injectWS('/terminal/realtime');
    gateway.send(JSON.stringify({ type: 'auth', terminalId, key: KEY }));
    const phone = await app.injectWS('/realtime');
    phone.send(JSON.stringify({ type: 'auth', token: owner.authorization.slice(7) }));
    await new Promise((r) => setTimeout(r, 50)); // laisse le temps aux deux authentifications

    const command = nextMessage(gateway);
    const res = await app.inject({ method: 'POST', url: `/devices/${device.id}/commands`, headers: owner, payload: { capability: 'state', value: 'ON', durationMin: 5 } });
    expect(res.statusCode).toBe(202);
    const { commandId } = res.json();
    expect(await command).toEqual({ type: 'command', commandId, ieee: soilProbe.ieee, payload: { state: 'ON' } });

    const result = nextMessage(phone);
    gateway.send(JSON.stringify({ type: 'command.ack', commandId, ok: true }));
    expect(await result).toEqual({ type: 'command.result', commandId, ok: true });

    // L'état réel confirmé arrive par /terminal/events et part vers l'app.
    const state = nextMessage(phone);
    const ts = new Date().toISOString();
    await app.inject({ method: 'POST', url: '/terminal/events', headers: auth, payload: { events: [{ ieee: soilProbe.ieee, readings: { state: 'ON' }, ts }] } });
    expect(await state).toEqual({ type: 'device.state', deviceId: device.id, state: { state: 'ON' }, ts });

    const [watering] = (await app.inject({ url: '/watering-history', headers: owner })).json();
    expect(watering).toMatchObject({ startedAt: ts, durationMin: 5, mode: 'manual' });
    gateway.terminate();
    phone.terminate();
  });
});
