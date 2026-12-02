import type { IconKey } from '@/components/Icon';

// Codes météo WMO renvoyés par Open-Meteo : dernier code de chaque groupe, libellé, icône.
const CODES: [last: number, label: string, icon: IconKey][] = [
  [0, 'Ciel dégagé', 'sun'],
  [2, 'Quelques nuages', 'cloud'],
  [3, 'Ciel couvert', 'cloud'],
  [48, 'Brouillard', 'cloud'],
  [57, 'Bruine', 'rain'],
  [67, 'Pluie', 'rain'],
  [77, 'Neige', 'snow'],
  [82, 'Averses', 'rain'],
  [86, 'Averses de neige', 'snow'],
  [99, 'Orage', 'rain'],
];

export function describeWeather(code: number | null): { label: string; icon: IconKey } {
  const found = code === null || code < 0 ? undefined : CODES.find(([last]) => code <= last);
  return found ? { label: found[1], icon: found[2] } : { label: 'Temps inconnu', icon: 'cloud' };
}

export function describeRain(mm: number): string {
  if (mm < 0.1) return 'Pas de pluie prévue dans les 12 h';
  return `${mm.toLocaleString('fr-FR', { maximumFractionDigits: 1 })} mm de pluie prévus dans les 12 h`;
}
