// Pont TEMPORAIRE : tant que la passerelle n'est pas installée sur le Pi, il permet de la lancer sur le PC
// avec les vrais capteurs, via la connexion WebSocket de l'interface web de Zigbee2MQTT (port 8080).
// La passerelle, l'API et l'app ne changent pas. À lancer avec : npm run pont
import { existsSync } from 'node:fs';
import { createServer } from 'node:net';
import { Aedes } from 'aedes';
import mqtt from 'mqtt';
import WebSocket from 'ws';

if (existsSync('.env')) process.loadEnvFile('.env');

const BASE = process.env.Z2M_BASE_TOPIC || 'zigbee2mqtt';
const PORT = 1883;
// À chaque connexion (et à son démarrage), Z2M renvoie ses anciennes valeurs en mémoire :
// on les ignore pour ne jamais présenter une vieille mesure comme actuelle.
const IGNORE_STATES_MS = 5_000;
const PING_MS = 10_000;
const RETRY_MS = 3_000;

const url = new URL('/api', process.env.Z2M_URL || 'http://raspberrypi.local:8080');
url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
const address = url.host; // affichée sans le jeton
if (process.env.Z2M_TOKEN) url.searchParams.set('token', process.env.Z2M_TOKEN);

const broker = await Aedes.createBroker();
const server = createServer(broker.handle);
server.on('error', (err) => {
  console.error(`Broker impossible à lancer sur le port ${PORT} : ${err.message}`);
  process.exit(1);
});
// 127.0.0.1 uniquement : ce broker n'a pas de mot de passe, il ne doit pas être visible sur le réseau.
await new Promise<void>((resolve) => server.listen(PORT, '127.0.0.1', resolve));

const client = await mqtt.connectAsync(`mqtt://127.0.0.1:${PORT}`);
const publish = (topic: string, payload: unknown, retain = false) =>
  client.publish(`${BASE}/${topic}`, typeof payload === 'string' ? payload : JSON.stringify(payload), { retain });

let socket: WebSocket | null = null;
let ignoreStatesUntil = 0;
let switches: string[] = []; // appareils dont l'état peut être relu

type Expose = { property?: string; access?: number; features?: Expose[] };
type BridgeDevice = { friendly_name: string; type?: string; definition?: { model?: string; exposes?: Expose[] } | null };
const readable = (exposes: Expose[] = []): boolean =>
  exposes.some((e) => (e.property === 'state' && ((e.access ?? 0) & 4) !== 0) || readable(e.features));

function onMessage(raw: string): void {
  let message: { topic?: unknown; payload?: unknown };
  try {
    message = JSON.parse(raw) as typeof message;
  } catch {
    return;
  }
  const { topic, payload } = message;
  if (typeof topic !== 'string' || payload === undefined) return;

  if (topic === 'bridge/devices' && Array.isArray(payload)) {
    const devices = (payload as BridgeDevice[]).filter((d) => d.type !== 'Coordinator');
    switches = devices.filter((d) => readable(d.definition?.exposes)).map((d) => d.friendly_name);
    console.log(`Appareils : ${devices.map((d) => `${d.friendly_name} (${d.definition?.model ?? 'appairage en cours'})`).join(', ') || 'aucun'}`);
    publish(topic, payload, true);
  } else if (topic === 'bridge/state') {
    ignoreStatesUntil = Date.now() + IGNORE_STATES_MS;
    publish(topic, payload, true);
  } else if (topic.endsWith('/availability')) {
    publish(topic, payload, true);
  } else if (!topic.startsWith('bridge/') && !/\/(set|get)(\/|$)/.test(topic) && Date.now() >= ignoreStatesUntil) {
    publish(topic, payload);
  }
}

function connect(): void {
  const ws = new WebSocket(url, { handshakeTimeout: 8_000 });
  let alive = true;
  let ping: NodeJS.Timeout | undefined;
  let readStates: NodeJS.Timeout | undefined;

  ws.on('open', () => {
    socket = ws;
    ignoreStatesUntil = Date.now() + IGNORE_STATES_MS;
    console.log(`Connecté à Zigbee2MQTT (${address}). Attente de nouvelles mesures…`);
    // Les capteurs à pile parlent quand ils veulent ; une prise, elle, peut être interrogée tout de suite.
    readStates = setTimeout(() => {
      for (const name of switches) ws.send(JSON.stringify({ topic: `${name}/get`, payload: { state: '' } }));
    }, IGNORE_STATES_MS + 500);
    // Sans réponse au ping (Pi débranché, Wi-Fi coupé), on ferme : la coupure serait sinon invisible.
    ping = setInterval(() => {
      if (!alive) return ws.terminate();
      alive = false;
      ws.ping();
    }, PING_MS);
  });
  ws.on('pong', () => (alive = true));
  ws.on('message', (data) => onMessage(data.toString()));
  ws.on('error', (err) => console.error(`Zigbee2MQTT injoignable (${address}) : ${err.message || 'pas de réponse'}`));
  ws.on('close', (code) => {
    clearInterval(ping);
    clearTimeout(readStates);
    if (socket === ws) {
      socket = null;
      console.log('Connexion à Zigbee2MQTT perdue : les valeurs passent en N/A');
    }
    publish('bridge/state', { state: 'offline' }, true);
    if (code === 4401) console.error('Jeton refusé : renseignez Z2M_TOKEN dans apps/gateway/.env');
    setTimeout(connect, code === 4401 ? 30_000 : RETRY_MS);
  });
}

// Commandes de la passerelle → Zigbee2MQTT. Sans connexion, elles sont abandonnées, jamais mises en attente.
client.on('message', (fullTopic, buffer) => {
  const topic = fullTopic.slice(BASE.length + 1);
  if (!topic.endsWith('/set') && topic !== 'bridge/request/permit_join') return;
  if (socket?.readyState !== WebSocket.OPEN) return console.error(`Commande abandonnée (Pi non connecté) : ${topic}`);
  console.log(`Commande : ${topic} ${buffer.toString()}`);
  socket.send(JSON.stringify({ topic, payload: JSON.parse(buffer.toString()) }));
});
await client.subscribeAsync(`${BASE}/#`);

publish('bridge/state', { state: 'offline' }, true);
console.log(`Connexion à Zigbee2MQTT (${address})…`);
connect();
