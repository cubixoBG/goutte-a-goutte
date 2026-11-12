// Repère les appareils utiles à l'accueil par leurs capacités, jamais par leur modèle.
import type { Capability, Device } from '../api';

const has = (device: Device, name: string) => device.capabilities.some((c) => c.name === name);

export const findSoilProbe = (devices: Device[]) => devices.find((d) => has(d, 'soil_moisture'));
export const findAirSensor = (devices: Device[]) => devices.find((d) => has(d, 'temperature') && !has(d, 'soil_moisture'));

/** Actionneur = première capacité binaire pilotable (la prise de la pompe). */
export function findPump(devices: Device[]): { device: Device; capability: Capability } | undefined {
  for (const device of devices) {
    const capability = device.capabilities.find((c) => c.type === 'binary' && c.access !== 'read');
    if (capability) return { device, capability };
  }
}

export function numeric(device: Device | undefined, name: string): number | null {
  const value = device?.state[name];
  return typeof value === 'number' ? value : null;
}
