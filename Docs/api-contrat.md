# Contrat d'API : Goutte à Goutte

> Contrat entre l'API et ses clients (app mobile, back-office). L'app mobile l'implémente dans `apps/mobile/src/api/` et valide chaque réponse avec `zod` (`apps/mobile/src/api/schemas.ts`).
> Ce document précède l'API : toute évolution doit être répercutée ici **et** dans les schémas zod.

## Généralités

- Base URL : variable `EXPO_PUBLIC_API_URL` côté app (ex. `https://api.exemple.fr`). HTTPS obligatoire en production.
- Corps et réponses en JSON (`Content-Type: application/json`). Dates au format ISO 8601 (`2026-11-12T08:30:00.000Z`).
- Authentification : `Authorization: Bearer <token>` sur toutes les routes sauf `POST /auth/login`.
- `401` sur une route authentifiée : le client efface son jeton et revient à l'écran de connexion.
- Erreurs : code HTTP adapté (`400`, `401`, `403`, `404`, `409`, `5xx`). Le corps d'erreur est libre ; l'app n'affiche jamais son détail, seulement un message générique en français.

## Types partagés

```ts
type User = { id: string; email: string; name: string; role: 'admin' | 'user' };

type Capability = {
  name: string;                       // nom Zigbee2MQTT : soil_moisture, temperature, state…
  type: 'numeric' | 'binary' | 'enum' | 'text';
  unit?: string;                      // '%', '°C', 'W', 'kWh'… affichée telle quelle
  access: 'read' | 'write' | 'readwrite';
  min?: number; max?: number;         // numeric
  values?: string[];                  // enum
  valueOn?: string | boolean | number;  // binary (ex. 'ON')
  valueOff?: string | boolean | number; // binary (ex. 'OFF')
};

type Device = {
  id: string;
  name: string;                       // nom donné par l'utilisateur
  model: string;                      // informatif uniquement, jamais utilisé pour l'affichage
  terminalId: string;
  zone: string | null;
  online: boolean;
  lastSeen: string;                   // ISO
  battery: number | null;             // null = alimenté sur secteur
  capabilities: Capability[];         // déduites des « exposes » Zigbee2MQTT
  state: Record<string, number | boolean | string | null>; // dernière valeur par capacité
};
```

Les capacités sont **génériques** : un capteur inconnu appairé au terminal apparaît dans l'app sans modification de code, l'affichage dépend uniquement de `type` et `unit`.

## Authentification et compte

| Méthode | Route | Corps | Réponse |
|---|---|---|---|
| POST | `/auth/login` | `{ email, password }` | `200 { token, user: User }` · `401` identifiants invalides |
| POST | `/auth/logout` | – | `204` |
| GET | `/me` | – | `200 User` |
| POST | `/me/push-tokens` | `{ token, platform: 'android' \| 'ios' }` | `204` (idempotent) |
| DELETE | `/me/push-tokens/:token` | – | `204` |

Le jeton push est un `ExponentPushToken[...]` : l'API l'utilise pour envoyer les notifications des règles via Expo Push.

## Appareils

| Méthode | Route | Corps | Réponse |
|---|---|---|---|
| GET | `/devices` | – | `200 Device[]` |
| GET | `/devices/:id/history?capability=<name>&period=24h\|7d` | – | `200 { points: { ts: string; value: number }[] }` |
| POST | `/devices/:id/commands` | `{ capability, value, durationMin? }` | `202 { commandId }` |

- `history` : points triés par date croissante, valeurs numériques uniquement (un binaire est converti en 0/1 par l'API).
- `commands` : `202` signifie « reçu », **pas** « exécuté ». L'état réel arrive ensuite par le temps réel (`device.state`) et le résultat par `command.result`. L'app n'affiche « allumée » qu'à réception de l'état réel.
- `durationMin` (optionnel, hypothèse de l'app mobile) : pour un arrosage, l'API programme elle-même l'arrêt de la pompe après cette durée, pour que la pompe s'arrête même si le téléphone est éteint.

## Jardin

| Méthode | Route | Corps | Réponse |
|---|---|---|---|
| GET | `/garden/summary` | – | `200 GardenSummary` |
| GET | `/rules` | – | `200 { id, name, description, enabled }[]` |
| PATCH | `/rules/:id` | `{ enabled: boolean }` | `200` règle mise à jour |
| GET | `/watering-history?limit=20` | – | `200 { id, startedAt, durationMin, mode: 'auto' \| 'manual', waterLiters: number \| null }[]` |
| GET | `/alerts?limit=50` | – | `200 { id, kind: 'info' \| 'success' \| 'warning', title, message, createdAt }[]` |

```ts
type GardenSummary = {
  soilMoisture: number | null;       // %
  soilTemperature: number | null;    // °C
  airTemperature: number | null;     // °C
  ideal: { min: number; max: number }; // plage d'humidité idéale, en %
  nextWatering: { status: 'scheduled' | 'postponed' | 'none'; reason: string | null };
  month: { waterLiters: number | null; energyKwh: number | null };
};
```

## Terminaux

| Méthode | Route | Corps | Réponse |
|---|---|---|---|
| GET | `/terminals` | – | `200 { id, name, online, lastHeartbeat, pendingEvents, deviceCount }[]` |
| POST | `/terminals/claim` | `{ code, name }` | `201 Terminal` · `404`/`409` code inconnu ou déjà utilisé |
| DELETE | `/terminals/:id` | – | `204` |

- `code` : inscrit sous le boîtier, format `GAG-XXXX-XXXX` (majuscules et chiffres).
- `name` : 1 à 40 caractères.

## Temps réel : `GET /realtime` (WebSocket)

- URL : `EXPO_PUBLIC_WS_URL`, sinon dérivée de l'API (`http` → `ws`, `https` → `wss`) + `/realtime`. `wss` obligatoire en production.
- **Authentification par premier message** : `{ "type": "auth", "token": "<token>" }`. Le jeton n'apparaît jamais dans l'URL (il finirait dans les journaux des proxys). Jeton invalide : le serveur ferme la connexion (code `4401`).
- Messages serveur → client :

```ts
{ type: 'device.state',  deviceId: string, state: Record<string, number | boolean | string | null>, ts: string } // état partiel, fusionné
{ type: 'device.status', deviceId: string, online: boolean, battery: number | null, lastSeen: string }
{ type: 'device.added',  device: Device }   // capteur appairé : apparaît sans rafraîchir
{ type: 'alert',         alert: Alert }
{ type: 'command.result', commandId: string, ok: boolean, error?: string }
```

- Reconnexion côté client : backoff exponentiel (1 s, 2 s, 4 s… plafonné à 30 s) avec jitter, arrêtée à la déconnexion de l'utilisateur.
- Un message qui ne respecte pas ce format est ignoré par le client.
