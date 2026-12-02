// Affichage générique des capacités : choisi selon le nom, le type et l'unité,
// jamais selon le modèle. Un capteur inconnu s'affiche donc sans changer le code.
import type { Capability, Device, StateValue } from '../api/schemas';

const LABELS: Record<string, string> = {
  soil_moisture: 'Humidité du sol',
  temperature: 'Température',
  soil_temperature: 'Température du sol',
  humidity: 'Humidité de l’air',
  battery: 'Batterie',
  power: 'Puissance',
  energy: 'Consommation',
  current: 'Intensité',
  voltage: 'Tension',
  state: 'Alimentation',
  linkquality: 'Qualité du signal',
  illuminance: 'Luminosité',
  illuminance_lux: 'Luminosité',
  pressure: 'Pression',
  contact: 'Ouverture',
  occupancy: 'Présence',
  water_leak: 'Fuite d’eau',
  action: 'Dernière action',
};

// Libellés des états binaires connus : [allumé, éteint].
const BINARY_LABELS: Record<string, [string, string]> = {
  state: ['Allumée', 'Éteinte'],
  contact: ['Fermé', 'Ouvert'],
  occupancy: ['Présence détectée', 'Personne'],
  water_leak: ['Fuite détectée', 'Pas de fuite'],
};

// Capacités techniques jamais mises en vedette.
const HIDDEN = ['linkquality'];
// Ordre de préférence pour la valeur principale d'un appareil.
const PRIORITY = ['soil_moisture', 'temperature', 'humidity', 'power', 'state', 'illuminance'];

/** « leaf_wetness » → « Leaf wetness » : repli lisible pour une capacité inconnue. */
export function humanize(name: string): string {
  const text = name.replace(/[_-]+/g, ' ').trim();
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export function capabilityLabel(name: string): string {
  return LABELS[name] ?? humanize(name);
}

const numberFormat = (decimals: number) =>
  new Intl.NumberFormat('fr-FR', { maximumFractionDigits: decimals, minimumFractionDigits: 0 });

export function formatNumber(value: number, unit?: string): string {
  // Pourcentages et unités de puissance entières, le reste au dixième.
  const decimals = unit === '%' || unit === 'W' || unit === 'lqi' ? 0 : unit === 'kWh' ? 2 : 1;
  const text = numberFormat(decimals).format(value);
  return unit ? `${text} ${unit}` : text;
}

export function isOn(cap: Capability, value: StateValue | undefined): boolean {
  return value === (cap.valueOn ?? true);
}

export const UNAVAILABLE = 'N/A';

export function formatValue(cap: Capability, value: StateValue | undefined): string {
  if (value === null || value === undefined) return UNAVAILABLE;
  switch (cap.type) {
    case 'numeric':
      return typeof value === 'number' ? formatNumber(value, cap.unit) : String(value);
    case 'binary': {
      const [on, off] = BINARY_LABELS[cap.name] ?? ['Oui', 'Non'];
      // Zigbee2MQTT : contact = true veut dire « fermé », alors que son value_on vaut false.
      return (cap.name === 'contact' ? value === true : isOn(cap, value)) ? on : off;
    }
    case 'enum':
      return humanize(String(value));
    default:
      return String(value);
  }
}

/** Valeur affichée d'un appareil : jamais une ancienne mesure présentée comme actuelle s'il est hors ligne. */
export function deviceValue(device: Device, cap: Capability | undefined): string {
  if (!cap || !device.online) return UNAVAILABLE;
  return formatValue(cap, device.state[cap.name]);
}

export function isFeatured(cap: Capability): boolean {
  return cap.access !== 'write' && !HIDDEN.includes(cap.name);
}

/** Valeur principale d'un appareil (celle mise en avant dans la liste). */
export function primaryCapability(device: Device): Capability | undefined {
  const featured = device.capabilities.filter((c) => isFeatured(c) && c.name !== 'battery');
  for (const name of PRIORITY) {
    const cap = featured.find((c) => c.name === name);
    if (cap) return cap;
  }
  return featured[0];
}

/** « Humidité du sol et température » : description d'un appareil d'après ses capacités. */
export function describeDevice(device: Device): string {
  const labels = device.capabilities
    .filter((c) => isFeatured(c) && c.name !== 'battery')
    .map((c, i) => (i === 0 ? capabilityLabel(c.name) : capabilityLabel(c.name).toLowerCase()));
  if (labels.length <= 1) return labels[0] ?? 'Appareil';
  return `${labels.slice(0, -1).join(', ')} et ${labels[labels.length - 1]}`;
}

export type IconName = 'drop' | 'thermo' | 'plug' | 'power' | 'activity';

export function capabilityIcon(cap: Capability | undefined): IconName {
  if (!cap) return 'activity';
  if (cap.name === 'soil_moisture' || cap.name === 'humidity' || cap.name === 'water_leak') return 'drop';
  if (cap.unit === '°C' || cap.unit === '°F') return 'thermo';
  if (cap.unit === 'W' || cap.unit === 'kWh' || cap.unit === 'V' || cap.unit === 'A') return 'plug';
  if (cap.type === 'binary' && cap.access !== 'read') return 'power';
  return 'activity';
}

export const findCapability = (device: Device, name: string) => device.capabilities.find((c) => c.name === name);
