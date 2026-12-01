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
        battery,
        signal,
      ],
      state: { soil_moisture: 28, battery: 87, linkquality: 120 },
    },
    {
      id: 'capteur-air',
      name: 'Capteur d’air',
      model: 'WSDCGQ11LM',
      terminalId: 'pi-jardin-01',
      zone: 'Potager',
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
      category: 'watering',
    },
    { id: 'r2', name: 'Sécurité de la pompe', description: 'Coupe la pompe et prévient si elle tourne à sec.', enabled: true, category: 'watering' },
    { id: 'frost_alert', name: 'Risque de gel', description: 'Température du sol (ou de l’air sans sonde de température) sous 2 °C.', enabled: true, category: 'alert' },
    { id: 'heat_alert', name: 'Forte chaleur', description: 'Air à plus de 35 °C pendant 10 min.', enabled: true, category: 'alert' },
    { id: 'humid_alert', name: 'Air trop humide', description: 'Humidité de l’air au-dessus de 85 % pendant 6 h : risque de maladies.', enabled: true, category: 'alert' },
    { id: 'dry_air_alert', name: 'Air très sec', description: 'Humidité de l’air sous 30 % pendant 2 h.', enabled: true, category: 'alert' },
    { id: 'soil_dry_alert', name: 'Sol trop sec', description: 'Humidité du sol sous 30 % pendant 30 min. Ne démarre jamais la pompe.', enabled: true, category: 'alert' },
    { id: 'watering_done_alert', name: 'Arrosage terminé', description: 'Durée et eau estimée, après chaque arrosage.', enabled: true, category: 'alert' },
    { id: 'rain_postponed_alert', name: 'Arrosage reporté', description: 'Quand la pluie prévue fait attendre l’arrosage automatique.', enabled: true, category: 'alert' },
    { id: 'battery_alert', name: 'Pile faible', description: 'Batterie d’un capteur sous 20 %, ou pile faible signalée.', enabled: true, category: 'alert' },
    { id: 'device_offline_alert', name: 'Capteur déconnecté', description: 'Un capteur ne répond plus pendant 1 min.', enabled: true, category: 'alert' },
    { id: 'terminal_offline_alert', name: 'Raspberry hors ligne', description: 'Le Raspberry ou Zigbee2MQTT ne répond plus pendant 5 min.', enabled: true, category: 'alert' },
    { id: 'recovery_alert', name: 'Retour à la normale', description: 'Prévient quand un problème déjà signalé est résolu.', enabled: true, category: 'alert' },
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
    { id: 'pi-jardin-01', name: 'Terminal du jardin', online: true, lastHeartbeat: ago(0.5), pendingEvents: 0, deviceCount: 3, hasLocation: false },
  ];
}
