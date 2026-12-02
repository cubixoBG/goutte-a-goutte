// Back-office : droits, comptes, parc, journal et règles « si … alors … ».
import { randomUUID } from 'node:crypto';

import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { buildApp, type App } from '../src/app.ts';
import { hashPassword, sha256 } from '../src/auth.ts';
import { loadConfig } from '../src/config.ts';
import { db, journal, now } from '../src/db.ts';
import { customRuleBody, matches, type CustomRule } from '../src/rules/custom.ts';
import type { Automation } from '../src/services/automation.ts';
import { runCustomRules } from '../src/services/custom-rules.ts';

let app: App;
let automation: Automation;
let admin: { authorization: string };
let user: { authorization: string };
let adminId: string;
let userId: string;
let door: string;
let air: string;
let plug: string;

// Valeurs tirées au hasard à chaque lancement : aucun identifiant écrit dans le code.
const KEY = `${randomUUID()}${randomUUID()}`;
const PASSWORD = randomUUID();
const NEW_PASSWORD = randomUUID();
const terminalId = randomUUID();
const terminalAuth = { authorization: `Terminal ${terminalId}:${KEY}` };
const ORIGIN = 'https://admin.exemple.fr';

let ip = 0;
async function login(email: string, password = PASSWORD) {
  const res = await app.inject({ method: 'POST', url: '/auth/login', remoteAddress: `10.1.0.${++ip}`, payload: { email, password } });
  return { status: res.statusCode, headers: { authorization: `Bearer ${res.json().token}` } };
}
type Method = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
const call = (method: Method, url: string, payload?: object, headers = admin) => app.inject({ method, url, headers, ...(payload && { payload }) });

async function createUser(email: string, role: 'admin' | 'user') {
  const id = randomUUID();
  db.prepare('INSERT INTO users (id, email, name, role, password_hash, created_at) VALUES (?, ?, ?, ?, ?, ?)').run(id, email, 'Test', role, await hashPassword(PASSWORD), now());
  return id;
}
const devices = [
  { ieee: '0xporte', friendlyName: 'Portillon', model: 'PORTE', capabilities: [{ name: 'contact', type: 'binary', access: 'read', valueOn: false, valueOff: true }] },
  { ieee: '0xair', friendlyName: 'Air', model: 'AIR', capabilities: [{ name: 'temperature', type: 'numeric', unit: '°C', access: 'read' }] },
  { ieee: '0xprise', friendlyName: 'Prise', model: 'PRISE', capabilities: [{ name: 'state', type: 'binary', access: 'readwrite', valueOn: 'ON', valueOff: 'OFF' }] },
];
const sync = () => app.inject({ method: 'PUT', url: '/terminal/devices', headers: terminalAuth, payload: { devices } });
let clock = 0;
const send = (...events: [ieee: string, readings: object, ageMs?: number][]) =>
  app.inject({
    method: 'POST', url: '/terminal/events', headers: terminalAuth,
    payload: { events: events.map(([ieee, readings, age = 0]) => ({ ieee, readings, ts: new Date(Date.now() - age + clock++).toISOString() })) },
  });
const alerts = () => (db.prepare("SELECT title, message, kind FROM alerts WHERE rule_id LIKE 'custom:%' ORDER BY rowid").all() as { title: string; message: string; kind: string }[]);

const rule = (over: object = {}, when: object = {}) => ({
  name: 'Portillon ouvert',
  enabled: true,
  when: { deviceId: door, capability: 'contact', operator: 'eq', value: false, forMinutes: 0, ...when },
  between: null,
  cooldownMinutes: 1,
  message: 'Le portillon est ouvert.',
  pump: null,
  ...over,
});

beforeAll(async () => {
  ({ app, automation } = await buildApp(loadConfig({ JWT_SECRET: 'x'.repeat(32), LOG_LEVEL: 'silent', CORS_ORIGINS: ORIGIN })));
  adminId = await createUser('admin@exemple.fr', 'admin');
  userId = await createUser('user@exemple.fr', 'user');
  db.prepare('INSERT INTO terminals (id, name, key_hash, claim_code_hash, owner_id, created_at) VALUES (?, ?, ?, ?, ?, ?)').run(
    terminalId, 'Jardin', sha256(KEY).toString('hex'), sha256('GAG-AAAA-AAAA').toString('hex'), userId, now(),
  );
  admin = (await login('admin@exemple.fr')).headers;
  user = (await login('user@exemple.fr')).headers;
  await app.inject({ method: 'POST', url: '/terminal/heartbeat', headers: terminalAuth, payload: { pendingEvents: 0, z2mOnline: true } });
  await sync();
  const id = (ieee: string) => (db.prepare('SELECT id FROM devices WHERE ieee = ?').get(ieee) as { id: string }).id;
  [door, air, plug] = [id('0xporte'), id('0xair'), id('0xprise')];
});
afterAll(() => app.close());

describe('droits', () => {
  it('toutes les routes admin : 401 sans jeton, 403 pour un utilisateur', async () => {
    const routes: [Method, string, object?][] = [
      ['GET', '/admin/devices'], ['PATCH', `/admin/devices/${door}`, { zone: 'x' }],
      ['GET', '/admin/terminals'], ['PATCH', `/admin/terminals/${terminalId}`, { name: 'x' }],
      ['GET', '/admin/users'], ['POST', '/admin/users', { email: 'a@b.fr', name: 'A', role: 'admin', password: PASSWORD }],
      ['PATCH', `/admin/users/${userId}`, { role: 'admin' }], ['DELETE', `/admin/users/${adminId}`],
      ['GET', '/admin/rules'], ['POST', '/admin/rules', rule()], ['PUT', '/admin/rules/x', rule()], ['DELETE', '/admin/rules/x'],
      ['GET', '/admin/journal'],
    ];
    for (const [method, url, payload] of routes) {
      expect((await call(method, url, payload, {} as typeof admin)).statusCode, `${method} ${url}`).toBe(401);
      expect((await call(method, url, payload, user)).statusCode, `${method} ${url}`).toBe(403);
    }
    expect(db.prepare('SELECT role FROM users WHERE id = ?').get(userId)).toEqual({ role: 'user' });
  });

  it('CORS : PUT, PATCH et DELETE autorisés pour le back-office, rien pour un autre site', async () => {
    const preflight = (origin: string) =>
      app.inject({ method: 'OPTIONS', url: '/admin/rules/x', headers: { origin, 'access-control-request-method': 'PATCH' } });
    const ok = await preflight(ORIGIN);
    expect(ok.headers['access-control-allow-origin']).toBe(ORIGIN);
    expect(ok.headers['access-control-allow-methods']).toMatch(/PUT.*PATCH.*DELETE/);
    expect((await preflight('https://pirate.exemple')).headers['access-control-allow-origin']).toBeUndefined();
  });
});

describe('comptes', () => {
  it('création, doublon, mot de passe trop court, et jamais de hash dans les réponses', async () => {
    const body = { email: 'Nouveau@Exemple.fr', name: 'Nouveau', role: 'user', password: PASSWORD };
    const res = await call('POST', '/admin/users', body);
    expect(res.statusCode).toBe(201);
    expect(Object.keys(res.json()).sort()).toEqual(['createdAt', 'email', 'id', 'name', 'role']);
    expect((await call('POST', '/admin/users', body)).statusCode).toBe(409);
    expect((await call('POST', '/admin/users', { ...body, email: 'b@b.fr', password: 'court' })).statusCode).toBe(400);
    expect((await login('nouveau@exemple.fr')).status).toBe(200);
    expect((await call('GET', '/admin/users')).body).not.toContain('scrypt$');
  });

  it('on ne peut ni retirer son propre rôle, ni supprimer son propre compte', async () => {
    expect((await call('PATCH', `/admin/users/${adminId}`, { role: 'user' })).statusCode).toBe(409);
    expect((await call('DELETE', `/admin/users/${adminId}`)).statusCode).toBe(409);
    expect((await call('PATCH', `/admin/users/${adminId}`, {})).statusCode).toBe(400);
    expect((await call('GET', '/admin/users')).statusCode).toBe(200);
  });

  it('nouveau mot de passe : anciennes sessions et connexion temps réel fermées', async () => {
    const id = await createUser('session@exemple.fr', 'user');
    const old = (await login('session@exemple.fr')).headers;
    const ws = await app.injectWS('/realtime');
    const closed = new Promise<number>((resolve) => ws.once('close', (code) => resolve(code)));
    ws.send(JSON.stringify({ type: 'auth', token: old.authorization.slice(7) }));
    await new Promise((resolve) => setTimeout(resolve, 50));

    expect((await call('PATCH', `/admin/users/${id}`, { password: NEW_PASSWORD })).statusCode).toBe(200);
    expect(await closed).toBe(4401);
    expect((await call('GET', '/me', undefined, old)).statusCode).toBe(401);
    expect((await login('session@exemple.fr')).status).toBe(401);
    const fresh = await login('session@exemple.fr', NEW_PASSWORD);
    expect((await call('GET', '/me', undefined, fresh.headers)).statusCode).toBe(200);

    // Le rôle s'applique tout de suite, et la suppression coupe l'accès.
    await call('PATCH', `/admin/users/${id}`, { role: 'admin' });
    expect((await call('GET', '/admin/users', undefined, fresh.headers)).statusCode).toBe(200);
    expect((await call('DELETE', `/admin/users/${id}`)).statusCode).toBe(204);
    expect((await call('GET', '/me', undefined, fresh.headers)).statusCode).toBe(401);
  });
});

describe('parc', () => {
  it('nom et lieu gardés après une synchronisation, visibles dans l’app ; nom d’origine récupérable', async () => {
    expect((await call('PATCH', `/admin/devices/${air}`, { name: 'Air du potager', zone: 'Potager' })).json()).toMatchObject({
      name: 'Air du potager', zone: 'Potager', originalName: 'Air', disabled: false,
    });
    await sync();
    const seen = (await call('GET', '/devices', undefined, user)).json().find((d: { id: string }) => d.id === air);
    expect(seen).toMatchObject({ name: 'Air du potager', zone: 'Potager' });
    expect((await call('PATCH', `/admin/devices/${air}`, { name: null })).json()).toMatchObject({ name: 'Air', zone: 'Potager' });
    expect((await call('PATCH', '/admin/devices/inconnu', { zone: 'x' })).statusCode).toBe(404);
  });

  it('appareil désactivé : absent de l’app, réactivable ; la prise de la pompe ne peut pas l’être', async () => {
    const ids = async () => (await call('GET', '/devices', undefined, user)).json().map((d: { id: string }) => d.id);
    expect((await call('PATCH', `/admin/devices/${air}`, { disabled: true })).json().disabled).toBe(true);
    expect(await ids()).not.toContain(air);
    await call('PATCH', `/admin/devices/${air}`, { disabled: false });
    expect(await ids()).toContain(air);
    expect((await call('PATCH', `/admin/devices/${plug}`, { disabled: true })).statusCode).toBe(409);
    expect(await ids()).toContain(plug);
  });

  it('propriétaire d’un terminal = droit d’accès à ses appareils', async () => {
    const count = async () => (await call('GET', '/devices', undefined, user)).json().length;
    expect((await call('PATCH', `/admin/terminals/${terminalId}`, { ownerId: 'inconnu' })).statusCode).toBe(400);
    expect((await call('PATCH', `/admin/terminals/${terminalId}`, { ownerId: null })).json().ownerId).toBeNull();
    expect(await count()).toBe(0);
    await call('PATCH', `/admin/terminals/${terminalId}`, { ownerId: userId, name: 'Jardin de test' });
    expect(await count()).toBe(3);
    expect((await call('GET', '/admin/terminals')).json()[0]).toMatchObject({ name: 'Jardin de test', ownerId: userId });
  });
});

describe('météo du jardin', () => {
  const url = () => `/terminals/${terminalId}/location`;
  const weather = async (headers = user) => (await call('GET', '/garden/weather', undefined, headers)).json();
  const reply = (body: object, status = 200) => vi.fn(async (_url: string) => new Response(JSON.stringify(body), { status }));
  const good = { current: { temperature_2m: 8.4, weather_code: 61 }, hourly: { precipitation: [0.5, null, 1.5] } };

  it('position : droits, validation, arrondie à environ 1 km, jamais renvoyée ni notée dans le journal', async () => {
    const neighbour = (await login('voisin-meteo@exemple.fr').catch(() => null))?.status;
    expect(neighbour).toBe(401);
    const id = await createUser('voisin-meteo@exemple.fr', 'user');
    const other = (await login('voisin-meteo@exemple.fr')).headers;
    const position = { lat: 45.043219, lon: 3.885678 };
    expect((await call('PUT', url(), position, {} as typeof admin)).statusCode).toBe(401);
    expect((await call('PUT', url(), position, other)).statusCode).toBe(404);
    expect((await call('PUT', url(), { lat: 91, lon: 0 }, user)).statusCode).toBe(400);
    expect((await call('PUT', url(), { ...position, altitude: 1 }, user)).statusCode).toBe(400);
    expect(await weather()).toEqual({ located: false, weather: null });

    expect((await call('PUT', url(), position, user)).statusCode).toBe(204);
    expect(db.prepare('SELECT lat, lon FROM terminals WHERE id = ?').get(terminalId)).toEqual({ lat: 45.04, lon: 3.89 });
    const terminals = await call('GET', '/terminals', undefined, user);
    expect(terminals.json()[0].hasLocation).toBe(true);
    const all = terminals.body + (await call('GET', '/admin/terminals')).body + (await call('GET', '/admin/journal')).body;
    expect(all).not.toMatch(/45\.04|3\.88|3\.89/);
    expect(all).toContain('Position du jardin enregistrée');
    await call('DELETE', `/admin/users/${id}`);
  });

  it('une seule requête pour plusieurs demandes, avec la position arrondie ; l’app ne reçoit que la météo', async () => {
    const fetchMock = reply(good);
    vi.stubGlobal('fetch', fetchMock);
    try {
      const results = await Promise.all([weather(), weather(admin), weather()]);
      for (const r of results) {
        expect(r).toEqual({ located: true, weather: { rainMm: 2, temperature: 8.4, code: 61, updatedAt: expect.any(String) } });
      }
      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(fetchMock.mock.calls[0]![0]).toContain('latitude=45.04&longitude=3.89&');
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('arrosage automatique : reporté selon la pluie prévue à la position du jardin', async () => {
    const other = randomUUID();
    db.prepare('INSERT INTO terminals (id, name, key_hash, claim_code_hash, created_at, lat, lon) VALUES (?, ?, ?, ?, ?, ?, ?)').run(
      other, 'Pluie', sha256(KEY).toString('hex'), sha256('GAG-PLUI-PLUI').toString('hex'), now(), 48.85, 2.35,
    );
    const headers = { authorization: `Terminal ${other}:${KEY}` };
    const fetchMock = reply(good);
    vi.stubGlobal('fetch', fetchMock);
    db.prepare("UPDATE rules SET enabled = 1 WHERE id = 'smart_watering'").run();
    try {
      await app.inject({ method: 'POST', url: '/terminal/heartbeat', headers, payload: { pendingEvents: 0, z2mOnline: true } });
      const soil = { ieee: '0xsol', friendlyName: 'Sol', model: 'SOL', capabilities: [{ name: 'soil_moisture', type: 'numeric', access: 'read' }] };
      await app.inject({ method: 'PUT', url: '/terminal/devices', headers, payload: { devices: [soil, devices[2]] } });
      const ts = new Date().toISOString();
      await app.inject({
        method: 'POST', url: '/terminal/events', headers,
        payload: { events: [{ ieee: '0xprise', readings: { state: 'OFF' }, ts }, { ieee: '0xsol', readings: { soil_moisture: 10 }, ts }] },
      });
      expect(await automation.nextWatering(other)).toMatchObject({ status: 'postponed', rain: true, water: false });
      expect(fetchMock.mock.calls.every(([u]) => u.includes('latitude=48.85&longitude=2.35&'))).toBe(true);
    } finally {
      vi.unstubAllGlobals();
      db.prepare("UPDATE rules SET enabled = 0 WHERE id = 'smart_watering'").run();
      db.prepare('DELETE FROM terminals WHERE id = ?').run(other);
    }
  });

  it('météo en panne ou illisible : « indisponible », sans position dans le journal', async () => {
    for (const [lat, mock] of [[10, reply({}, 500)], [11, reply({ surprise: true })], [12, vi.fn(async () => Promise.reject(new Error('réseau')))]] as const) {
      await call('PUT', url(), { lat, lon: 20.5 }, user);
      vi.stubGlobal('fetch', mock);
      try {
        expect(await weather()).toEqual({ located: true, weather: null });
        await weather();
        expect(mock).toHaveBeenCalledTimes(1); // nouvel essai dans 5 min seulement
      } finally {
        vi.unstubAllGlobals();
      }
    }
    const errors = db.prepare("SELECT message FROM journal WHERE type = 'weather.error'").all() as { message: string }[];
    expect(errors).toHaveLength(3);
    expect(JSON.stringify(errors)).not.toContain('20.5');
  });

  it('position supprimée sur demande, à la dissociation et avec le compte', async () => {
    const saved = () => (db.prepare('SELECT lat FROM terminals WHERE id = ?').get(terminalId) as { lat: number | null }).lat;
    expect((await call('DELETE', url(), undefined, user)).statusCode).toBe(204);
    expect(saved()).toBeNull();
    expect(await weather()).toEqual({ located: false, weather: null });

    await call('PUT', url(), { lat: 1, lon: 2 }, user);
    await call('DELETE', `/terminals/${terminalId}`, undefined, user);
    expect(saved()).toBeNull();

    const id = await createUser('proprietaire@exemple.fr', 'user');
    await call('PATCH', `/admin/terminals/${terminalId}`, { ownerId: id });
    await call('PUT', url(), { lat: 1, lon: 2 });
    expect(saved()).toBe(1);
    await call('DELETE', `/admin/users/${id}`);
    expect(saved()).toBeNull();
    await call('PATCH', `/admin/terminals/${terminalId}`, { ownerId: userId });
  });
});

describe('journal', () => {
  it('changements d’état enregistrés, filtres par type, capteur et période, pages suivantes', async () => {
    await send(['0xporte', { contact: false }], ['0xair', { temperature: 20 }]);
    await send(['0xporte', { contact: true }]);
    await send(['0xporte', { contact: true }]); // sans changement : pas de ligne
    const get = async (query: string) => (await call('GET', `/admin/journal?${query}`)).json().entries as { id: number; message: string; type: string; deviceId: string }[];

    const states = await get(`type=device.state&deviceId=${door}`);
    expect(states.map((e) => e.message)).toEqual(['Portillon : contact = fermé', 'Portillon : contact = ouvert']);
    expect(await get(`type=device.state&deviceId=${air}`)).toEqual([]);
    expect(await get(`type=device.state&deviceId=${door}&limit=1&before=${states[0]!.id}`)).toEqual([states[1]]);
    expect(await get('to=2020-01-01T00:00:00Z')).toEqual([]);
    expect((await get('from=2020-01-01T00:00:00Z')).length).toBeGreaterThan(2);
    expect((await call('GET', '/admin/journal?from=hier')).statusCode).toBe(400);
    expect((await call('GET', '/admin/journal')).json().types).toContain('device.state');
  });

  it('courbe du capteur d’ouverture : 1 = ouvert (contact = false), 0 = fermé', async () => {
    const values = async (contact: boolean) => {
      db.prepare('DELETE FROM measurements WHERE device_id = ?').run(door);
      await send(['0xporte', { contact }]);
      const res = await call('GET', `/devices/${door}/history?capability=contact&period=24h`);
      return res.json().points.map((p: { value: number }) => p.value);
    };
    expect(await values(false)).toEqual([1]);
    expect(await values(true)).toEqual([0]);
  });

  it('RGPD : journal, alertes et arrosages terminés de plus de 90 jours supprimés, arrosage en cours gardé', () => {
    const old = new Date(Date.now() - 91 * 86_400_000).toISOString();
    journal('test.ancien', 'ancien');
    journal('test.recent', 'récent');
    db.prepare("UPDATE journal SET ts = ? WHERE type = 'test.ancien'").run(old);
    db.prepare("INSERT INTO alerts (id, terminal_id, kind, title, message, created_at) VALUES ('vieille', ?, 'info', 'x', 'x', ?)").run(terminalId, old);
    const watering = db.prepare("INSERT INTO waterings (id, terminal_id, device_id, mode, started_at, ended_at) VALUES (?, ?, 'x', 'manual', ?, ?)");
    watering.run('fini', terminalId, old, old);
    watering.run('en-cours', terminalId, old, null);

    automation.purge();
    const exists = (sql: string) => db.prepare(sql).get() !== undefined;
    expect(exists("SELECT 1 FROM journal WHERE type = 'test.ancien'")).toBe(false);
    expect(exists("SELECT 1 FROM journal WHERE type = 'test.recent'")).toBe(true);
    expect(exists("SELECT 1 FROM alerts WHERE id = 'vieille'")).toBe(false);
    expect(exists("SELECT 1 FROM waterings WHERE id = 'fini'")).toBe(false);
    expect(exists("SELECT 1 FROM waterings WHERE id = 'en-cours'")).toBe(true);
    db.prepare("DELETE FROM waterings WHERE id = 'en-cours'").run();
  });
});

describe('condition d’une règle', () => {
  const at = (time: string) => new Date(`2026-12-01T${time}:00+01:00`); // heure de Paris en hiver
  const when = (operator: CustomRule['when']['operator'], value: CustomRule['when']['value']) => ({
    when: { deviceId: 'd', capability: 'c', operator, value, forMinutes: 0 }, between: null,
  });

  it('compare, et ne conclut rien si la valeur est inconnue', () => {
    expect(matches(when('lt', 10), 9, at('12:00'))).toBe(true);
    expect(matches(when('lt', 10), 10, at('12:00'))).toBe(false);
    expect(matches(when('gt', 10), 11, at('12:00'))).toBe(true);
    expect(matches(when('eq', false), false, at('12:00'))).toBe(true);
    expect(matches(when('ne', 'ON'), 'OFF', at('12:00'))).toBe(true);
    expect(matches(when('ne', 'ON'), undefined, at('12:00'))).toBeNull();
    expect(matches(when('gt', 10), 'chaud', at('12:00'))).toBeNull();
  });

  it('plage horaire à l’heure de Paris, même après minuit et en été', () => {
    const night = { ...when('eq', 1), between: { from: '22:00', to: '06:00' } };
    expect([at('21:59'), at('22:00'), at('00:30'), at('05:59'), at('06:00')].map((d) => matches(night, 1, d))).toEqual([false, true, true, true, false]);
    expect(matches(night, 1, new Date('2026-07-01T20:30:00Z'))).toBe(true); // 22:30 à Paris en été
    expect(matches({ ...when('eq', 1), between: { from: '08:00', to: '12:00' } }, 1, at('12:00'))).toBe(false);
  });

  it('refuse une règle sans action, une plage vide et une pompe sans limite', () => {
    const valid = (over: object) => customRuleBody.safeParse({ ...rule(), when: { ...rule().when, deviceId: 'd' }, ...over }).success;
    expect(valid({})).toBe(true);
    expect(valid({ message: null })).toBe(false);
    expect(valid({ between: { from: '10:00', to: '10:00' } })).toBe(false);
    expect(valid({ between: { from: '25:00', to: '10:00' } })).toBe(false);
    expect(valid({ pump: { on: true }, cooldownMinutes: 60 })).toBe(false);
    expect(valid({ pump: { on: true, durationMin: 16 }, cooldownMinutes: 60 })).toBe(false);
    expect(valid({ pump: { on: true, durationMin: 5 }, cooldownMinutes: 59 })).toBe(false);
    expect(valid({ pump: { on: true, durationMin: 5 }, cooldownMinutes: 60 })).toBe(true);
    expect(valid({ message: null, pump: { on: false } })).toBe(true);
  });
});

describe('règles du back-office', () => {
  beforeEach(async () => {
    db.prepare('DELETE FROM custom_rules').run();
    db.prepare("DELETE FROM alert_states WHERE key LIKE 'custom:%'").run();
    db.prepare("DELETE FROM alerts WHERE rule_id LIKE 'custom:%'").run();
    await send(['0xporte', { contact: true }], ['0xprise', { state: 'OFF' }], ['0xair', { temperature: 20 }]);
  });
  const create = async (body: object) => {
    const res = await call('POST', '/admin/rules', body);
    expect(res.statusCode).toBe(201);
    return res.json() as CustomRule & { id: string };
  };
  async function connectGateway() {
    const gateway = await app.injectWS('/terminal/realtime');
    const received: { payload: object }[] = [];
    gateway.on('message', (raw: unknown) => received.push(JSON.parse(String(raw))));
    gateway.send(JSON.stringify({ type: 'auth', terminalId, key: KEY }));
    await new Promise((resolve) => setTimeout(resolve, 50));
    return { gateway, received };
  }

  it('refuse un capteur, une mesure ou une valeur qui n’existe pas', async () => {
    const status = async (when: object) => (await call('POST', '/admin/rules', rule({}, when))).statusCode;
    expect(await status({ deviceId: 'inconnu' })).toBe(400);
    expect(await status({ capability: 'inconnue' })).toBe(400);
    expect(await status({ value: 'ouvert' })).toBe(400);
    expect(await status({ operator: 'gt', value: 1 })).toBe(400);
    expect((await call('GET', '/admin/rules')).json()).toEqual([]);
  });

  it('créée sans redéployer : capteur → règle → alerte, une seule fois tant que la condition dure', async () => {
    const { id } = await create(rule({ cooldownMinutes: 10 }));
    await send(['0xporte', { contact: false }]);
    runCustomRules(terminalId);
    expect(alerts()).toEqual([{ title: 'Portillon ouvert', message: 'Le portillon est ouvert.', kind: 'info' }]);
    await send(['0xporte', { contact: true }], ['0xporte', { contact: false }]);
    expect(alerts()).toHaveLength(1); // délai de 10 min entre deux déclenchements

    // Modifiée : elle repart de zéro. Désactivée ou supprimée : plus rien.
    await call('PUT', `/admin/rules/${id}`, rule({ name: 'Nouveau nom' }));
    runCustomRules(terminalId);
    expect(alerts().map((a) => a.title)).toEqual(['Portillon ouvert', 'Nouveau nom']);
    await call('PUT', `/admin/rules/${id}`, rule({ enabled: false }));
    runCustomRules(terminalId);
    expect((await call('DELETE', `/admin/rules/${id}`)).statusCode).toBe(204);
    expect((await call('DELETE', `/admin/rules/${id}`)).statusCode).toBe(404);
    runCustomRules(terminalId);
    expect(alerts()).toHaveLength(2);
  });

  it('porte ouverte puis refermée dans le même envoi : détectée ; événement ancien rejoué : ignoré', async () => {
    await create(rule());
    await send(['0xporte', { contact: false }], ['0xporte', { contact: true }]);
    expect(alerts()).toHaveLength(1);

    db.prepare("DELETE FROM alert_states WHERE key LIKE 'custom:%'").run();
    db.prepare('UPDATE devices SET state_ts = NULL WHERE id = ?').run(door);
    await send(['0xporte', { contact: false }, 600_000], ['0xporte', { contact: true }, 300_000]);
    runCustomRules(terminalId);
    expect(alerts()).toHaveLength(1);
  });

  it('durée respectée ; capteur hors ligne ou mesure trop ancienne : rien', async () => {
    await create(rule({ name: 'Durée' }, { forMinutes: 5 }));
    await create(rule({ name: 'Chaud' }, { deviceId: air, capability: 'temperature', operator: 'gt', value: 30 }));
    await send(['0xporte', { contact: false }]);
    runCustomRules(terminalId);
    expect(alerts()).toEqual([]);
    db.prepare("UPDATE alert_states SET since = ? WHERE key LIKE 'custom:%' AND since IS NOT NULL").run(new Date(Date.now() - 301_000).toISOString());
    runCustomRules(terminalId);
    expect(alerts().map((a) => a.title)).toEqual(['Durée']);

    db.prepare('UPDATE devices SET state = ?, last_seen = ? WHERE id = ?').run('{"temperature":40}', new Date(Date.now() - 4 * 3_600_000).toISOString(), air);
    runCustomRules(terminalId);
    db.prepare('UPDATE devices SET last_seen = ?, available = 0 WHERE id = ?').run(now(), air);
    runCustomRules(terminalId);
    expect(alerts()).toHaveLength(1);
    db.prepare('UPDATE devices SET available = 1 WHERE id = ?').run(air);
    runCustomRules(terminalId);
    expect(alerts().map((a) => a.title)).toEqual(['Durée', 'Chaud']);
  });

  it('pompe : durée programmée, pas de deuxième allumage, arrêt toujours tenté, échec signalé', async () => {
    const on = { pump: { on: true, durationMin: 5 }, cooldownMinutes: 60 };
    // Passerelle absente : l'échec est signalé, même sans notification prévue.
    await create(rule({ ...on, name: 'Sans passerelle', message: null }));
    await send(['0xporte', { contact: false }]);
    expect(alerts()).toEqual([expect.objectContaining({ title: 'Sans passerelle', kind: 'warning', message: expect.stringContaining('non envoyée') })]);

    const { gateway, received } = await connectGateway();
    try {
      const restart = () => {
        db.prepare('DELETE FROM custom_rules').run();
        return send(['0xporte', { contact: true }]);
      };
      await restart();
      // L'essai précédent compte comme une commande en cours pendant 15 s : pas d'allumage immédiat.
      await create(rule({ ...on, name: 'Trop tôt' }));
      await send(['0xporte', { contact: false }]);
      expect(received).toEqual([]);
      expect(alerts().at(-1)!.message).toContain('une autre commande est en cours');

      // Pompe allumée : un nouvel allumage est refusé, mais l'arrêt part toujours.
      await restart();
      await send(['0xprise', { state: 'ON' }]);
      await create(rule({ ...on, name: 'Déjà allumée' }));
      await send(['0xporte', { contact: false }]);
      expect(alerts().at(-1)!.message).toContain('la pompe est déjà allumée');
      await restart();
      db.prepare('UPDATE devices SET available = 0 WHERE id = ?').run(plug);
      await create(rule({ name: 'Arrêt', pump: { on: false } }));
      await send(['0xporte', { contact: false }]);
      await new Promise((resolve) => setTimeout(resolve, 50));
      expect(received.map((m) => m.payload)).toEqual([{ state: 'OFF' }]);
      expect(alerts().at(-1)).toMatchObject({ title: 'Arrêt', kind: 'info' });
    } finally {
      db.prepare('UPDATE devices SET available = 1 WHERE id = ?').run(plug);
      gateway.terminate();
    }
  });

  it('pompe allumée par une règle : l’arrêt est programmé dès que la prise confirme', async () => {
    const other = randomUUID();
    const otherAuth = { authorization: `Terminal ${other}:${KEY}` };
    db.prepare('INSERT INTO terminals (id, name, key_hash, claim_code_hash, created_at) VALUES (?, ?, ?, ?, ?)').run(
      other, 'Autre', sha256(KEY).toString('hex'), sha256('GAG-CCCC-CCCC').toString('hex'), now(),
    );
    const post = (url: string, payload: object, method: Method = 'POST') => app.inject({ method, url, headers: otherAuth, payload });
    await post('/terminal/heartbeat', { pendingEvents: 0, z2mOnline: true });
    await post('/terminal/devices', { devices }, 'PUT');
    const id = (ieee: string) => (db.prepare('SELECT id FROM devices WHERE terminal_id = ? AND ieee = ?').get(other, ieee) as { id: string }).id;
    const event = (ieee: string, readings: object) => post('/terminal/events', { events: [{ ieee, readings, ts: new Date(Date.now() + clock++).toISOString() }] });
    await event('0xprise', { state: 'OFF' });

    const gateway = await app.injectWS('/terminal/realtime');
    const received: { payload: object }[] = [];
    gateway.on('message', (raw: unknown) => received.push(JSON.parse(String(raw))));
    gateway.send(JSON.stringify({ type: 'auth', terminalId: other, key: KEY }));
    await new Promise((resolve) => setTimeout(resolve, 50));
    try {
      await create(rule({ pump: { on: true, durationMin: 5 }, cooldownMinutes: 60 }, { deviceId: id('0xporte') }));
      await event('0xporte', { contact: false });
      await new Promise((resolve) => setTimeout(resolve, 50));
      expect(received.map((m) => m.payload)).toEqual([{ state: 'ON' }]);

      await event('0xprise', { state: 'ON' });
      const run = db.prepare('SELECT mode, started_at, planned_stop_at FROM waterings WHERE device_id = ? AND ended_at IS NULL').get(id('0xprise')) as {
        mode: string; started_at: string; planned_stop_at: string;
      };
      expect(run.mode).toBe('auto');
      expect(Date.parse(run.planned_stop_at) - Date.parse(run.started_at)).toBe(5 * 60_000);
    } finally {
      gateway.terminate();
    }
  });
});
