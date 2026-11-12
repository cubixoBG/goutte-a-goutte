// Dates lisibles en français : « il y a 2 min », « Hier, 7 h 02 ».
const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const hour = (d: Date) => `${d.getHours()} h ${String(d.getMinutes()).padStart(2, '0')}`;
const sameDay = (a: Date, b: Date) => a.toDateString() === b.toDateString();

export function today(now = new Date()): string {
  return capitalize(now.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' }));
}

export function relativeTime(iso: string, now = new Date()): string {
  const date = new Date(iso);
  const minutes = Math.round((now.getTime() - date.getTime()) / 60_000);
  if (minutes < 1) return 'à l’instant';
  if (minutes < 60) return `il y a ${minutes} min`;
  if (minutes < 24 * 60 && sameDay(date, now)) return `il y a ${Math.round(minutes / 60)} h`;
  return dayAndTime(iso, now).toLowerCase();
}

export function dayAndTime(iso: string, now = new Date()): string {
  const date = new Date(iso);
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  let day: string;
  if (sameDay(date, now)) day = 'Aujourd’hui';
  else if (sameDay(date, yesterday)) day = 'Hier';
  else if (now.getTime() - date.getTime() < 6 * 86_400_000) day = capitalize(date.toLocaleDateString('fr-FR', { weekday: 'long' }));
  else day = date.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
  return `${day}, ${hour(date)}`;
}

/** Libellés d'axe du graphique : heures sur 24 h, jours sur 7 jours. */
export function axisLabels(period: '24h' | '7d', now = new Date()): string[] {
  if (period === '24h') {
    return [24, 18, 12, 6].map((h) => `${new Date(now.getTime() - h * 3_600_000).getHours()} h`).concat('Maint.');
  }
  return Array.from({ length: 7 }, (_, i) => {
    const d = new Date(now.getTime() - (6 - i) * 86_400_000);
    return capitalize(d.toLocaleDateString('fr-FR', { weekday: 'short' }).replace('.', ''));
  });
}
