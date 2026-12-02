// Configuration lue au démarrage. Seules des variables EXPO_PUBLIC_* non sensibles :
// elles sont incluses en clair dans l'application.
export type AppConfig =
  | { ok: true; mode: 'mock' | 'live'; apiUrl: string; wsUrl: string }
  | { ok: false; error: string };

type Env = { apiUrl?: string; wsUrl?: string; mode?: string; dev: boolean };

export function readConfig({ apiUrl, wsUrl, mode, dev }: Env): AppConfig {
  // Vraies données par défaut : la démo doit être demandée explicitement.
  const resolvedMode = mode ?? 'live';
  if (resolvedMode !== 'mock' && resolvedMode !== 'live') {
    return { ok: false, error: 'EXPO_PUBLIC_API_MODE doit valoir « mock » ou « live ».' };
  }
  if (resolvedMode === 'mock') return { ok: true, mode: 'mock', apiUrl: '', wsUrl: '' };

  if (!apiUrl) return { ok: false, error: 'EXPO_PUBLIC_API_URL est obligatoire en mode live.' };
  const base = apiUrl.replace(/\/+$/, '');
  const ws = wsUrl ?? `${base.replace(/^http/, 'ws')}/realtime`;
  // HTTP n'est toléré qu'en développement (API sur le réseau local).
  if (!dev && (!base.startsWith('https://') || !ws.startsWith('wss://'))) {
    return { ok: false, error: "En production, l'API doit être en HTTPS (et le temps réel en WSS)." };
  }
  return { ok: true, mode: 'live', apiUrl: base, wsUrl: ws };
}

// Accès statiques obligatoires : Expo remplace process.env.EXPO_PUBLIC_X à la compilation.
export const config = readConfig({
  apiUrl: process.env.EXPO_PUBLIC_API_URL || undefined,
  wsUrl: process.env.EXPO_PUBLIC_WS_URL || undefined,
  mode: process.env.EXPO_PUBLIC_API_MODE || undefined,
  dev: __DEV__,
});
