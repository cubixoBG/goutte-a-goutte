// Données de la maquette, utilisées en mode démo.
import type { Alert, Device, Rule, Terminal, Watering } from '../schemas';

const ago = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();
const signal = { name: 'linkquality', type: 'numeric', unit: 'lqi', access: 'read' } as const;
const battery = { name: 'battery', type: 'numeric', unit: '%', access: 'read', min: 0, max: 100 } as const;

export function initialDevices(): Device[] {
  return [
    {
      id: 'sonde-potager',
      name: 'Sonde du potager',
      model: 'TS0601_soil',
      terminalId: 'pi-jardin-01',
      zone: 'Potager',
      online: true,
      lastSeen: ago(2),
      battery: 87,
      capabilities: [
        { name: 'soil_moisture', type: 'numeric', unit: '%', access: 'read', min: 0, max: 100 },
        { name: 'temperature', type: 'numeric', unit: '°C', access: 'read' },
        battery,
        signal,
      ],
      state: { soil_moisture: 28, temperature: 14, battery: 87, linkquality: 120 },
    },
    {
      id: 'capteur-air',
      name: 'Capteur d’air',
      model: 'WSDCGQ11LM',
      terminalId: 'pi-jardin-01',
      zone: 'Abri de jardin',
      online: true,
      lastSeen: ago(5),
      battery: 64,
      capabilities: [
        { name: 'temperature', type: 'numeric', unit: '°C', access: 'read' },
        { name: 'humidity', type: 'numeric', unit: '%', access: 'read' },
        battery,
        signal,
      ],
      state: { temperature: 19, humidity: 71, battery: 64, linkquality: 96 },
    },
    {
      id: 'prise-pompe',
      name: 'Prise de la pompe',
      model: 'TS011F_plug',
      terminalId: 'pi-jardin-01',
      zone: 'Potager',
      online: true,
      lastSeen: ago(1),
      battery: null,
      capabilities: [
        { name: 'state', type: 'binary', access: 'readwrite', valueOn: 'ON', valueOff: 'OFF' },
        { name: 'power', type: 'numeric', unit: 'W', access: 'read' },
        { name: 'energy', type: 'numeric', unit: 'kWh', access: 'read' },
        signal,
      ],
      state: { state: 'OFF', power: 0, energy: 0.02, linkquality: 140 },
    },
  ];
}

export function initialRules(): Rule[] {
  return [
    {
      id: 'r1',
      name: 'Arrosage intelligent',
      description: 'Sol sous 30 % et pas de pluie prévue sous 12 h : arrosage de 10 min.',
      enabled: true,
    },
    { id: 'r2', name: 'Sécurité de la pompe', description: 'Coupe la pompe et prévient si elle tourne à sec.', enabled: true },
    { id: 'r3', name: 'Alerte gel', description: 'Prévient si le sol descend sous 2 °C.', enabled: false },
  ];
}

export function initialWaterings(): Watering[] {
  return [
    { id: 'w3', startedAt: ago(60 * 26), durationMin: 10, mode: 'auto', waterLiters: 12 },
    { id: 'w2', startedAt: ago(60 * 62), durationMin: 5, mode: 'manual', waterLiters: 6 },
    { id: 'w1', startedAt: ago(60 * 98), durationMin: 10, mode: 'auto', waterLiters: 12 },
  ];
}

export function initialAlerts(): Alert[] {
  return [
    { id: 'a3', kind: 'info', title: 'Arrosage reporté', message: 'Pluie prévue cette nuit (70 %). Le sol est à 28 %.', createdAt: ago(20) },
    { id: 'a2', kind: 'success', title: 'Potager arrosé', message: '10 min, le sol est remonté à 45 %.', createdAt: ago(60 * 26) },
    { id: 'a1', kind: 'warning', title: 'Risque de gel', message: '1 °C prévu cette nuit : protégez les semis.', createdAt: ago(60 * 50) },
  ];
}

export function initialTerminals(): Terminal[] {
  return [
    { id: 'pi-jardin-01', name: 'Terminal du jardin', online: true, lastHeartbeat: ago(0.5), pendingEvents: 0, deviceCount: 3 },
  ];
}
