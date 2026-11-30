// Faux Raspberry pour développer sans matériel : un broker MQTT local et un Zigbee2MQTT simulé.
// La vraie passerelle s'y connecte comme sur le Pi. À lancer sur le PC : npm run simulate
import { createServer } from 'node:net';
import { Aedes } from 'aedes';
import mqtt from 'mqtt';

const BASE = 'zigbee2mqtt';
const PORT = 1883;

const numeric = (name: string, unit: string, extra = {}) => ({ type: 'numeric', name, property: name, unit, access: 1, ...extra });
const percent = { value_min: 0, value_max: 100 };
const battery = numeric('battery', '%', percent);
const device = (id: string, name: string, model: string, exposes: object[]) => ({
  ieee_address: `0xa4c13800000000${id}`,
  friendly_name: name,
  type: 'EndDevice',
  definition: { model, vendor: 'Simulateur', description: name, exposes },
});

const devices: object[] = [
  { ieee_address: '0x00124b0000000000', friendly_name: 'Coordinator', type: 'Coordinator', definition: null },
  // Réglage modifiable placé avant « state » : il ne doit jamais être pris pour la pompe.
  device('01', 'Prise de la pompe', 'SIM-PRISE', [
    { type: 'binary', name: 'child_lock', property: 'child_lock', access: 3, value_on: 'LOCK', value_off: 'UNLOCK' },
    { type: 'switch', features: [{ type: 'binary', name: 'state', property: 'state', access: 7, value_on: 'ON', value_off: 'OFF' }] },
    numeric('power', 'W'),
    numeric('energy', 'kWh'),
  ]),
  device('02', 'Sonde du potager', 'SIM-SOL', [numeric('soil_moisture', '%', percent), battery]),
  device('03', 'Capteur d’air', 'SIM-AIR', [numeric('temperature', '°C'), numeric('humidity', '%', percent), battery]),
];
// Appareil inconnu, ajouté par l'appairage (test de généricité du jury).
// Comme dans Zigbee2MQTT, contact = true veut dire « fermé » alors que value_on vaut false.
const newDevice = device('04', 'Porte de l’abri', 'SIM-PORTE', [
  { type: 'binary', name: 'contact', property: 'contact', access: 1, value_on: false, value_off: true },
  battery,
]);

const state = { on: false, dry: false, soil: 38, air: 19, humidity: 62, energy: 0.02, soilOnline: true, paired: false };
const round = (v: number) => Math.round(v * 10) / 10;

const broker = await Aedes.createBroker();
const server = createServer(broker.handle);
server.on('error', (err) => {
  console.error(`Broker impossible à lancer sur le port ${PORT} : ${err.message}`);
  process.exit(1);
});
// 127.0.0.1 uniquement : ce broker n'a pas de mot de passe, il ne doit pas être visible sur le réseau.
await new Promise<void>((resolve) => server.listen(PORT, '127.0.0.1', resolve));

const client = await mqtt.connectAsync(`mqtt://127.0.0.1:${PORT}`);
const publish = (topic: string, payload: object, retain = false) => client.publish(`${BASE}/${topic}`, JSON.stringify(payload), { retain });

const publishPlug = () =>
  publish('Prise de la pompe', {
    state: state.on ? 'ON' : 'OFF',
    child_lock: 'UNLOCK',
    power: state.on ? (state.dry ? 0.8 : 6) : 0,
    energy: Math.round(state.energy * 1000) / 1000,
    linkquality: 140,
  });
const publishSensors = () => {
  if (state.soilOnline) publish('Sonde du potager', { soil_moisture: Math.round(state.soil), battery: 87, linkquality: 120 });
  publish('Capteur d’air', { temperature: round(state.air), humidity: round(state.humidity), battery: 64, linkquality: 96 });
  if (state.paired) publish('Porte de l’abri', { contact: true, battery: 100, linkquality: 90 });
};
const publishAvailability = () => publish('Sonde du potager/availability', { state: state.soilOnline ? 'online' : 'offline' }, true);

client.on('message', (topic, payload) => {
  if (topic === `${BASE}/bridge/request/permit_join`) {
    if (state.paired) return;
    state.paired = true;
    devices.push(newDevice);
    publish('bridge/devices', devices, true);
    setTimeout(publishSensors, 2000);
    console.log('Appairage : nouvel appareil « Porte de l’abri »');
    return;
  }
  const command = JSON.parse(payload.toString()) as { state?: unknown };
  if (command.state !== 'ON' && command.state !== 'OFF') return;
  state.on = command.state === 'ON';
  console.log(`Pompe : ${state.on ? 'allumée' : 'éteinte'}`);
  setTimeout(publishPlug, 500); // une vraie prise confirme avec un léger délai
});
await client.subscribeAsync([`${BASE}/Prise de la pompe/set`, `${BASE}/bridge/request/permit_join`]);

publish('bridge/state', { state: 'online' }, true);
publish('bridge/devices', devices, true);
publishAvailability();

setInterval(() => {
  if (state.on && !state.dry) {
    state.soil = Math.min(60, state.soil + 0.8);
    state.energy += 0.001;
  } else state.soil = Math.max(5, state.soil - 0.05);
  state.air += (Math.random() - 0.5) * 0.3;
  state.humidity = Math.min(95, Math.max(30, state.humidity + (Math.random() - 0.5)));
  publishSensors();
  publishPlug();
}, 5000);

const actions: Record<string, () => void> = {
  s: () => {
    state.soilOnline = !state.soilOnline;
    publishAvailability();
    console.log(`Sonde du potager : ${state.soilOnline ? 'en ligne' : 'déconnectée'}`);
  },
  d: () => {
    state.soil = 25;
    publishSensors();
    console.log('Sol sec (25 %) : arrosage automatique possible');
  },
  v: () => {
    state.dry = !state.dry;
    publishPlug();
    console.log(`Réserve d’eau : ${state.dry ? 'vide' : 'pleine'}`);
  },
  q: () => process.exit(0),
};
console.log('Faux Raspberry prêt. Touche puis Entrée : s = sonde déconnectée/reconnectée, d = sol sec, v = réserve vide/pleine, q = quitter');
process.stdin.on('data', (input) => actions[input.toString().trim()]?.());
