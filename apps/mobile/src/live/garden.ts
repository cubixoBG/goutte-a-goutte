// Repère les appareils utiles à l'accueil par leurs capacités, jamais par leur modèle (même logique que l'API).
import type { Capability, Device } from '../api';
import { isOn } from '../capabilities';

export const has = (device: Device, name: string) => device.capabilities.some((c) => c.name === name);

export const findSoilProbe = (devices: Device[]) => devices.find((d) => has(d, 'soil_moisture'));
export const findAirSensor = (devices: Device[]) => devices.find((d) => has(d, 'temperature') && !has(d, 'soil_moisture'));

type Pump = { device: Device; capability: Capability };

/** Prise de la pompe = capacité « state » pilotable ; les autres binaires sont des réglages (verrouillage enfant, LED…). */
export function findPump(devices: Device[]): Pump | undefined {
  for (const device of devices) {
    const capability = device.capabilities.find((c) => c.name === 'state' && c.type === 'binary' && c.access !== 'read');
    if (capability) return { device, capability };
  }
}

/** Faux si la prise est hors ligne : son dernier état connu n'est plus fiable. */
export function isPumpOn(pump: Pump | undefined): boolean {
  return pump !== undefined && pump.device.online && isOn(pump.capability, pump.device.state[pump.capability.name]);
}

/** Sans connexion à l'API, aucun appareil n'est considéré en ligne : ses valeurs s'affichent en N/A. */
export function hideStale(devices: Device[] | undefined, reachable: boolean): Device[] | undefined {
  return reachable ? devices : devices?.map((d) => ({ ...d, online: false }));
}

/** Mesure actuelle, ou null si l'appareil est absent, hors ligne ou n'a rien mesuré. */
export function numeric(device: Device | undefined, name: string): number | null {
  if (!device?.online) return null;
  const value = device.state[name];
  return typeof value === 'number' ? value : null;
}
