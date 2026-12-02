// Bloc « En direct du jardin » : vraies mesures de l'API, ou bloc masqué. Jamais de valeur fictive.
const api = import.meta.env.VITE_API_URL?.replace(/\/$/, '');
const block = document.querySelector('#direct');

const number = (value, unit) =>
  typeof value === 'number' ? `${value.toLocaleString('fr-FR', { maximumFractionDigits: 1 })} ${unit}` : 'N/A';

function age(iso) {
  const minutes = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60_000));
  if (minutes < 1) return 'à l’instant';
  if (minutes < 60) return `il y a ${minutes} min au plus`;
  return `il y a ${Math.round(minutes / 60)} h au plus`;
}

async function refresh() {
  try {
    const response = await fetch(`${api}/public/garden`, { signal: AbortSignal.timeout(8000) });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const garden = await response.json();
    const show = (name, text) => (block.querySelector(`[data-value="${name}"]`).textContent = text);
    show('soilMoisture', number(garden.soilMoisture, '%'));
    show('soilTemperature', number(garden.soilTemperature, '°C'));
    show('airTemperature', number(garden.airTemperature, '°C'));
    show('water', `≈ ${number(garden.monthWaterLiters, 'L')}`);
    show('age', garden.measuredAt ? `Mesuré ${age(garden.measuredAt)}` : 'Mesures indisponibles');
    block.hidden = false;
  } catch {
    block.hidden = true; // une ancienne mesure ne doit pas passer pour du direct
  }
}

if (api) {
  refresh();
  setInterval(() => document.hidden || refresh(), 60_000);
}
