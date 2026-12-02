// Point d'entrée : relie Zigbee2MQTT (MQTT local) à l'API (HTTPS + WebSocket sortants).
import { existsSync } from 'node:fs';
import mqtt from 'mqtt';
import { createApi } from './api.js';
import { devicesFromBridge, type Device } from './capabilities.js';
import { connectRealtime, toMqttPublish } from './commands.js';
import { parseConfig } from './config.js';
import { createFailsafe } from './failsafe.js';
import { log, logError } from './log.js';
import { normalizeMessage, parseAvailability } from './normalize.js';
import { EventQueue, flushQueue } from './queue.js';

// En production, systemd fournit déjà les variables (EnvironmentFile) ; le .env sert surtout en développement.
if (existsSync('.env')) process.loadEnvFile('.env');

function loadConfig() {
  try {
    return parseConfig(process.env);
  } catch (err) {
    logError((err as Error).message);
    process.exit(1);
  }
}
const config = loadConfig();

const base = config.Z2M_BASE_TOPIC;
const api = createApi(config);
const queue = new EventQueue(config.QUEUE_PATH);

// Correspondances friendlyName ↔ ieee, mises à jour à chaque bridge/devices.
let ieeeByName = new Map<string, string>();
let nameByIeee = new Map<string, string>();
let devicesToSend: Device[] | null = null; // liste pas encore acceptée par l'API
let z2mOnline = false;
// Par nom : ces messages retenus peuvent arriver avant bridge/devices.
const offlineNames = new Set<string>();
// Actionneurs (capacité « state » modifiable) surveillés par l'arrêt de secours.
let switches = new Map<string, { on: unknown; off: unknown }>();

// --- Envoi de la file : toutes les 2 s, ou dès 50 événements, avec backoff si l'API ne répond pas ---
let flushing = false;
let failures = 0;
let nextTryAt = 0;

async function flush(): Promise<void> {
  if (flushing || queue.size === 0 || Date.now() < nextTryAt) return;
  flushing = true;
  try {
    const sent = await flushQueue(queue, api.postEvents, 50, (count, err) =>
      logError(`${count} événement(s) refusé(s) par l'API et écarté(s) pour ne pas bloquer la file`, err),
    );
    if (failures > 0) log(`API de nouveau joignable : ${sent} événement(s) envoyé(s)`);
    failures = 0;
  } catch (err) {
    failures++;
    const delay = Math.min(2000 * 2 ** (failures - 1), 5 * 60_000); // 2 s, 4 s, 8 s… jusqu'à 5 min
    nextTryAt = Date.now() + delay;
    logError(`Envoi des événements impossible (${queue.size} en attente), nouvel essai dans ${delay / 1000} s`, err);
  } finally {
    flushing = false;
  }
}
setInterval(flush, 2000);

async function sendDevices(): Promise<void> {
  if (!devicesToSend) return;
  const devices = devicesToSend;
  try {
    await api.putDevices(devices);
    if (devicesToSend === devices) devicesToSend = null;
    log(`Liste des appareils envoyée à l'API (${devices.length})`);
  } catch (err) {
    logError('Envoi de la liste des appareils impossible, nouvel essai au prochain battement de cœur', err);
  }
}

// --- Battement de cœur toutes les 30 s (l'API en déduit si le terminal est hors ligne) ---
async function beat(): Promise<void> {
  const offline = [...offlineNames].flatMap((name) => ieeeByName.get(name) ?? []);
  try {
    await api.heartbeat(queue.size, z2mOnline, offline);
  } catch (err) {
    logError('Battement de cœur non reçu par l\'API', err);
  }
  await sendDevices();
}
setInterval(beat, 30_000);

// Un changement de disponibilité est annoncé sans attendre 30 s (regroupé sur 1 s).
let beatSoon: NodeJS.Timeout | undefined;
function scheduleBeat(): void {
  beatSoon ??= setTimeout(() => {
    beatSoon = undefined;
    void beat();
  }, 1000);
}

// --- MQTT local (Mosquitto) ---
const client = mqtt.connect(config.MQTT_URL, { username: config.MQTT_USER, password: config.MQTT_PASSWORD });

client.on('connect', () => {
  log(`MQTT : connecté à ${config.MQTT_URL}, abonnement à ${base}/#`);
  client.subscribe(`${base}/#`);
});
client.on('error', (err) => logError('MQTT : erreur', err));
client.on('offline', () => {
  log('MQTT : déconnecté, reconnexion automatique…');
  z2mOnline = false; // remis à jour par bridge/state (retenu) à la reconnexion
  scheduleBeat();
});

const observeSwitch = createFailsafe((ieee) => {
  const name = nameByIeee.get(ieee);
  const actuator = switches.get(ieee);
  if (!name || !actuator) return;
  logError(`Arrêt de secours : ${name} allumé depuis trop longtemps, coupure`);
  client.publish(`${base}/${name}/set`, JSON.stringify({ state: actuator.off }));
});

client.on('message', (topic, buffer) => {
  const payload = buffer.toString();

  if (topic === `${base}/bridge/devices`) {
    let devices: Device[];
    try {
      devices = devicesFromBridge(JSON.parse(payload));
    } catch {
      logError('bridge/devices illisible');
      return;
    }
    ieeeByName = new Map(devices.map((d) => [d.friendlyName, d.ieee]));
    nameByIeee = new Map(devices.map((d) => [d.ieee, d.friendlyName]));
    switches = new Map(
      devices.flatMap((d) => {
        const cap = d.capabilities.find((c) => c.name === 'state' && c.type === 'binary' && c.access !== 'read');
        return cap ? [[d.ieee, { on: cap.valueOn ?? true, off: cap.valueOff ?? false }] as const] : [];
      }),
    );
    devicesToSend = devices;
    scheduleBeat();
    log(`Zigbee2MQTT : ${devices.length} appareil(s) détecté(s)`);
    void sendDevices();
    return;
  }

  if (topic === `${base}/bridge/state`) {
    // Z2M 2.x publie {"state":"online"} ; les anciennes versions publiaient le texte brut.
    let state: unknown = payload;
    try {
      state = (JSON.parse(payload) as { state?: unknown }).state;
    } catch {}
    z2mOnline = state === 'online';
    log(`Zigbee2MQTT : ${z2mOnline ? 'en ligne' : 'hors ligne'}`);
    scheduleBeat();
    return;
  }

  const availability = parseAvailability(topic, payload, base);
  if (availability) {
    if (availability.online) offlineNames.delete(availability.name);
    else offlineNames.add(availability.name);
    log(`${availability.name} : ${availability.online ? 'joignable' : 'injoignable'}`);
    scheduleBeat();
    return;
  }

  const event = normalizeMessage(topic, payload, base, ieeeByName);
  if (!event) return;
  const actuator = switches.get(event.ieee);
  if (actuator && event.readings.state === actuator.on) observeSwitch(event.ieee, true);
  if (actuator && event.readings.state === actuator.off) observeSwitch(event.ieee, false);
  queue.push(event);
  if (queue.size >= 50) void flush();
});

// --- Commandes venant de l'API ---
connectRealtime(config, (msg, reply) => {
  // Sans MQTT, la commande serait gardée en attente et pourrait allumer la pompe bien plus tard.
  const action = client.connected ? toMqttPublish(msg, base, nameByIeee) : { error: 'MQTT local déconnecté' };
  if ('error' in action) {
    logError(`Commande refusée : ${action.error}`);
    if (msg.type === 'command') reply({ type: 'command.ack', commandId: msg.commandId, ok: false, error: action.error });
    return;
  }
  // Armé dès l'envoi : la confirmation de la prise peut se perdre.
  const actuator = msg.type === 'command' ? switches.get(msg.ieee) : undefined;
  if (msg.type === 'command' && actuator && msg.payload.state === actuator.on) observeSwitch(msg.ieee, true);
  client.publish(action.topic, action.payload, (err) => {
    if (msg.type === 'permit_join') {
      if (err) logError('permit_join non publié', err);
      else log(`Appairage ouvert pendant ${msg.seconds} s`);
      return;
    }
    log(`Commande ${msg.commandId} → ${action.topic} ${action.payload}`);
    reply({ type: 'command.ack', commandId: msg.commandId, ok: !err, ...(err && { error: err.message }) });
  });
});

log('Passerelle Goutte à Goutte démarrée');
