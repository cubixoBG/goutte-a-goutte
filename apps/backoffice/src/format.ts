// Affichage choisi selon le nom, le type et l'unité de chaque mesure, jamais selon le modèle (comme dans l'app).
import type { Capability, Device, Rule, StateValue } from './schemas';

const LABELS: Record<string, string> = {
  soil_moisture: 'Humidité du sol',
  temperature: 'Température',
  humidity: 'Humidité de l’air',
  battery: 'Batterie',
  battery_low: 'Pile faible',
  power: 'Puissance',
  energy: 'Consommation',
  current: 'Intensité',
  voltage: 'Tension',
  state: 'Alimentation',
  linkquality: 'Qualité du signal',
  illuminance: 'Luminosité',
  pressure: 'Pression',
  contact: 'Ouverture',
  tamper: 'Boîtier ouvert',
  occupancy: 'Présence',
  water_leak: 'Fuite d’eau',
  action: 'Dernière action',
};
// Pour chaque état binaire connu : [valeur « active », valeur « inactive »].
const BINARY: Record<string, [string, string]> = {
  state: ['Allumée', 'Éteinte'],
  contact: ['Ouvert', 'Fermé'], // Zigbee2MQTT annonce value_on = false, car contact = false veut dire « ouvert »
  occupancy: ['Présence détectée', 'Personne'],
  water_leak: ['Fuite détectée', 'Pas de fuite'],
};
const PRIORITY = ['soil_moisture', 'contact', 'state', 'temperature', 'humidity', 'occupancy', 'illuminance'];

export const UNAVAILABLE = 'N/A';

const humanize = (name: string) => {
  const text = name.replace(/[_-]+/g, ' ').trim();
  return text.charAt(0).toUpperCase() + text.slice(1);
};
export const capabilityLabel = (name: string) => LABELS[name] ?? humanize(name);

/** Valeur « active » et « inactive » d'une mesure binaire. Le capteur d'ouverture utilise toujours false = ouvert. */
export const binaryValues = (cap: Capability) =>
  cap.name === 'contact' ? ([false, true] as const) : ([cap.valueOn ?? true, cap.valueOff ?? false] as const);

export function formatValue(cap: Capability, value: StateValue | undefined): string {
  if (value === null || value === undefined) return UNAVAILABLE;
  if (cap.type === 'numeric' && typeof value === 'number') {
    return `${value.toLocaleString('fr-FR', { maximumFractionDigits: cap.unit === 'kWh' ? 2 : 1 })}${cap.unit ? ` ${cap.unit}` : ''}`;
  }
  if (cap.type === 'binary') return (BINARY[cap.name] ?? ['Oui', 'Non'])[value === binaryValues(cap)[0] ? 0 : 1]!;
  return cap.type === 'enum' ? humanize(String(value)) : String(value);
}

/** Un appareil hors ligne affiche N/A : une ancienne mesure ne doit pas passer pour l'état actuel. */
export const deviceValue = (device: Device, cap: Capability) => formatValue(cap, device.online ? device.state[cap.name] : null);

/** Mesures affichées : tout ce qui peut être lu, sauf les réglages (lecture et écriture) autres que l'alimentation. */
export const readings = (device: Device) => device.capabilities.filter((c) => c.access === 'read' || c.name === 'state');

export function mainReading(device: Device): Capability | undefined {
  const list = readings(device);
  return PRIORITY.map((name) => list.find((c) => c.name === name)).find(Boolean) ?? list.find((c) => !['battery', 'linkquality'].includes(c.name));
}

export const isPump = (device: Device) => device.capabilities.some((c) => c.name === 'state' && c.type === 'binary' && c.access !== 'read');

export function relativeTime(iso: string, now = Date.now()): string {
  const minutes = Math.max(0, Math.round((now - Date.parse(iso)) / 60_000));
  if (minutes < 1) return 'à l’instant';
  if (minutes < 60) return `il y a ${minutes} min`;
  if (minutes < 48 * 60) return `il y a ${Math.round(minutes / 60)} h`;
  return `il y a ${Math.round(minutes / 1440)} j`;
}
export const dateTime = (iso: string) => new Date(iso).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'medium' });

export const OPERATORS: Record<Rule['when']['operator'], string> = {
  lt: 'est inférieur à',
  gt: 'est supérieur à',
  eq: 'est égal à',
  ne: 'est différent de',
};

/** « Si Portillon · Ouverture est « Ouvert », entre 22:00 et 06:00, alors notifier » */
export function describeRule(rule: Omit<Rule, 'id' | 'name' | 'enabled'>, devices: Device[]): string {
  const device = devices.find((d) => d.id === rule.when.deviceId);
  const cap = device?.capabilities.find((c) => c.name === rule.when.capability);
  if (!device || !cap) return 'Le capteur de cette règle n’est plus disponible.';
  const { operator, value, forMinutes } = rule.when;
  const verb = cap.type === 'numeric' ? OPERATORS[operator] : operator === 'ne' ? 'n’est pas' : 'est';
  const shown = formatValue(cap, value);
  const parts = [`Si ${device.name} · ${capabilityLabel(cap.name)} ${verb} ${cap.type === 'numeric' ? shown : `« ${shown} »`}`];
  if (forMinutes) parts.push(`pendant ${forMinutes} min`);
  if (rule.between) parts.push(`entre ${rule.between.from} et ${rule.between.to}`);
  const actions = [
    rule.message && 'envoyer une notification',
    rule.pump && (rule.pump.on ? `allumer la pompe ${rule.pump.durationMin} min` : 'arrêter la pompe'),
  ].filter(Boolean);
  return `${parts.join(', ')}, alors ${actions.join(' et ')}${device.disabled ? ' (capteur désactivé : la règle ne fait rien)' : ''}.`;
}

const PARAMS: Record<string, string> = {
  moistureBelow: 'Arroser si le sol passe sous (%)',
  stopAbove: 'Arrêter l’arrosage automatique à partir de (%)',
  durationMin: 'Durée d’arrosage (min)',
  minHoursBetween: 'Délai entre deux arrosages (h)',
  rainMm: 'Reporter à partir de cette quantité de pluie (mm)',
  minPowerW: 'Puissance minimale de la pompe (W)',
  seconds: 'Délai avant coupure (s)',
  temperatureBelow: 'Température inférieure à (°C)',
  above: 'Seuil : au-dessus de',
  below: 'Seuil : en dessous de',
  minutes: 'Pendant (min)',
};
export const paramLabel = (name: string) => PARAMS[name] ?? humanize(name);

const JOURNAL: Record<string, string> = {
  alert: 'Alerte',
  'auth.login': 'Connexion',
  command: 'Commande envoyée',
  'command.error': 'Commande refusée',
  'device.added': 'Nouvel appareil',
  'device.disabled': 'Appareil désactivé',
  'device.enabled': 'Appareil réactivé',
  'device.offline': 'Appareil hors ligne',
  'device.online': 'Appareil en ligne',
  'device.state': 'Changement d’état',
  'device.updated': 'Appareil modifié',
  'push.error': 'Erreur de notification',
  'rule.created': 'Règle créée',
  'rule.deleted': 'Règle supprimée',
  'rule.error': 'Erreur de règle',
  'rule.triggered': 'Règle déclenchée',
  'rule.updated': 'Règle modifiée',
  'terminal.connected': 'Passerelle connectée',
  'terminal.location': 'Position du jardin',
  'terminal.offline': 'Raspberry hors ligne',
  'terminal.online': 'Raspberry en ligne',
  'terminal.permit_join': 'Appairage ouvert',
  'terminal.updated': 'Raspberry modifié',
  'user.created': 'Compte créé',
  'user.deleted': 'Compte supprimé',
  'user.updated': 'Compte modifié',
  'watering.end': 'Arrosage terminé',
  'watering.start': 'Arrosage démarré',
  'weather.error': 'Météo indisponible',
};
export const journalLabel = (type: string) => JOURNAL[type] ?? type;
