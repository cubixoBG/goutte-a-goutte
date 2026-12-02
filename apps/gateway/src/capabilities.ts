// Déduit les capacités de chaque appareil à partir des « exposes » de Zigbee2MQTT.
// Aucun modèle n'est codé en dur : un nouveau capteur est décrit par Z2M lui-même.

export type Capability = {
  name: string;
  type: 'numeric' | 'binary' | 'enum' | 'text';
  unit?: string;
  access: 'read' | 'write' | 'readwrite';
  min?: number;
  max?: number;
  values?: string[];
  valueOn?: unknown;
  valueOff?: unknown;
};

export type Device = {
  ieee: string;
  friendlyName: string;
  model: string;
  vendor?: string;
  description?: string;
  capabilities: Capability[];
};

// Forme (partielle) d'un expose Z2M : seuls les champs utilisés sont typés.
type Expose = {
  type?: string;
  name?: string;
  property?: string;
  access?: number;
  unit?: string;
  value_min?: number;
  value_max?: number;
  value_on?: unknown;
  value_off?: unknown;
  values?: string[];
  features?: Expose[];
};

type Z2mDevice = {
  ieee_address?: string;
  friendly_name?: string;
  type?: string;
  definition?: {
    model?: string;
    vendor?: string;
    description?: string;
    exposes?: Expose[];
  } | null;
};

const SIMPLE_TYPES = ['numeric', 'binary', 'enum', 'text'] as const;

/** access Z2M = masque de bits : 1 publié (lecture), 2 modifiable via /set, 4 interrogeable via /get. */
export function toAccess(mask = 1): Capability['access'] {
  const read = (mask & 1) !== 0;
  const write = (mask & 2) !== 0;
  if (read && write) return 'readwrite';
  return write ? 'write' : 'read';
}

/** Transforme une liste d'exposes en capacités, en aplatissant les composites (switch, light…). */
export function exposesToCapabilities(exposes: Expose[]): Capability[] {
  const result: Capability[] = [];
  for (const e of exposes) {
    if (e.features) {
      result.push(...exposesToCapabilities(e.features));
      continue;
    }
    const type = SIMPLE_TYPES.find((t) => t === e.type);
    const name = e.property ?? e.name;
    if (!type || !name) continue; // type inconnu (ex. « list ») : ignoré plutôt que mal décrit

    const cap: Capability = { name, type, access: toAccess(e.access) };
    if (e.unit !== undefined) cap.unit = e.unit;
    if (type === 'numeric') {
      if (e.value_min !== undefined) cap.min = e.value_min;
      if (e.value_max !== undefined) cap.max = e.value_max;
    }
    if (type === 'binary') {
      cap.valueOn = e.value_on;
      cap.valueOff = e.value_off;
    }
    if (type === 'enum' && e.values) cap.values = e.values;
    result.push(cap);
  }
  return result;
}

/** Contenu du message retenu `<base>/bridge/devices` → appareils au format de l'API. */
export function devicesFromBridge(payload: unknown): Device[] {
  if (!Array.isArray(payload)) return [];
  const devices: Device[] = [];
  for (const d of payload as Z2mDevice[]) {
    // Le coordinateur n'est pas un capteur ; sans définition, l'appairage n'est pas terminé
    // (Z2M republiera bridge/devices une fois l'interview finie).
    if (d.type === 'Coordinator' || !d.definition || !d.ieee_address || !d.friendly_name) continue;
    const def = d.definition;
    const device: Device = {
      ieee: d.ieee_address,
      friendlyName: d.friendly_name,
      model: def.model ?? 'inconnu',
      capabilities: exposesToCapabilities(def.exposes ?? []),
    };
    if (def.vendor) device.vendor = def.vendor;
    if (def.description) device.description = def.description;
    devices.push(device);
  }
  return devices;
}
