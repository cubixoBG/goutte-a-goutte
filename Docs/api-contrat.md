# Contrat d'API : Goutte à Goutte

> Contrat entre l'API et ses clients (app mobile, back-office, site vitrine). L'app mobile l'implémente dans `apps/mobile/src/api/` et valide chaque réponse avec `zod` (`apps/mobile/src/api/schemas.ts`).
> Ce document précède l'API : toute évolution doit être répercutée ici **et** dans les schémas zod.

## Généralités

- Base URL : variable `EXPO_PUBLIC_API_URL` côté app (ex. `https://api.exemple.fr`). HTTPS obligatoire en production.
- Corps et réponses en JSON (`Content-Type: application/json`). Dates au format ISO 8601 (`2026-11-12T08:30:00.000Z`).
- Authentification : `Authorization: Bearer <token>` sur toutes les routes sauf `POST /auth/login`, `GET /health` et `GET /public/garden`.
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
- `durationMin` (optionnel, entier de 1 à 15) : pour un allumage, l'API programme elle-même l'arrêt de la pompe après cette durée (vérifié toutes les 5 s, conservé en base), pour que la pompe s'arrête même si le téléphone est éteint. Quelle que soit l'origine de l'arrosage, l'API coupe la pompe au bout de **15 min** maximum.
- `value` doit correspondre à la capacité (`valueOn`/`valueOff` pour un binaire, `min`/`max` pour un nombre, `values` pour une énumération), sinon `400`. Capacité en lecture seule : `400`. Terminal hors ligne ou passerelle non connectée : `409`.
- L'arrosage apparaît dans `/watering-history` quand la pompe **confirme** être allumée (pas à l'envoi de la commande).

## Jardin

| Méthode | Route | Corps | Réponse |
|---|---|---|---|
| GET | `/garden/summary` | – | `200 GardenSummary` |
| GET | `/garden/weather` | – | `200 { located: boolean, weather: { rainMm, temperature: number \| null, code: number \| null, updatedAt } \| null }` |
| GET | `/rules` | – | `200 { id, name, description, enabled, category: 'watering' \| 'alert', params }[]` |
| PATCH | `/rules/:id` | `{ enabled?: boolean, params?: Record<string, number> }` | `200` règle mise à jour · `403` `params` sans être admin · `400` seuil inconnu ou invalide |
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

## Données publiques (site vitrine)

| Méthode | Route | Réponse |
|---|---|---|
| GET | `/public/garden` | `200 { soilMoisture, soilTemperature, airTemperature, monthWaterLiters, measuredAt }` · `404` si désactivé |

- Sans connexion, 60 requêtes par minute et par IP. Désactivé tant que `PUBLIC_TERMINAL_ID` est vide ; l'adresse du site doit être dans `CORS_ORIGINS`.
- `null` = mesure indisponible. `measuredAt` est la date du plus ancien des derniers messages utilisés. `monthWaterLiters` est une estimation. Aucun identifiant, nom, position ni horaire d'arrosage.

## Back-office (`/admin`, rôle `admin` uniquement)

`401` sans jeton, `403` pour un simple utilisateur. Corps stricts : un champ inconnu est refusé (`400`).

| Méthode | Route | Corps | Réponse |
|---|---|---|---|
| GET | `/admin/devices` | – | `200 (Device & { ieee, disabled, originalName })[]`, appareils désactivés compris |
| PATCH | `/admin/devices/:id` | `{ name?: string \| null, zone?: string \| null, disabled?: boolean }` | `200` · `409` si on désactive la prise de la pompe |
| GET | `/admin/terminals` | – | `200 (Terminal & { ownerId: string \| null })[]` |
| PATCH | `/admin/terminals/:id` | `{ name?, ownerId?: string \| null }` | `200` ; `ownerId` donne l'accès au terminal |
| POST | `/terminals/:id/permit-join` | `{ seconds }` (1 à 254) | `202` · `409` si la passerelle n'est pas connectée |
| GET | `/admin/users` | – | `200 (User & { createdAt })[]` |
| POST | `/admin/users` | `{ email, name, role, password }` (10 caractères minimum) | `201` · `409` e-mail déjà utilisé |
| PATCH | `/admin/users/:id` | `{ name?, role?, password? }` | `200` · `409` pour son propre rôle |
| DELETE | `/admin/users/:id` | – | `204` · `409` pour son propre compte |
| GET | `/admin/rules` | – | `200 CustomRule[]` |
| POST / PUT | `/admin/rules` / `/admin/rules/:id` | `CustomRule` sans `id` | `201` / `200` · `400` si elle ne correspond pas aux vrais appareils |
| DELETE | `/admin/rules/:id` | – | `204` |
| GET | `/admin/journal?type=&deviceId=&from=&to=&before=&limit=50` | – | `200 { entries: { id, ts, type, deviceId, deviceName, message }[], types: string[] }` |

```ts
type CustomRule = {
  id: string; name: string; enabled: boolean;
  when: { deviceId: string; capability: string; operator: 'lt' | 'gt' | 'eq' | 'ne'; value: number | boolean | string; forMinutes: number };
  between: { from: string; to: string } | null;   // « HH:MM », heure de Paris, peut passer minuit
  cooldownMinutes: number;                        // 1 à 1440 ; 60 minimum pour allumer la pompe
  message: string | null;                         // au moins un message ou une action sur la pompe
  pump: { on: true; durationMin: number } | { on: false } | null; // 15 min maximum
};
```

- Les règles s'appliquent dès leur enregistrement ; les modifier les remet à zéro. Une règle dont le capteur n'est plus disponible peut être désactivée (`enabled: false`).
- `name: null` reprend le nom de Zigbee2MQTT. Le nom et le lieu choisis sont gardés après une synchronisation.
- Un nouveau mot de passe refuse les anciens jetons, ferme les connexions en temps réel (`4401`) et supprime les jetons push du compte. Un changement de rôle s'applique tout de suite.
- Journal : `from` et `to` sont des dates ISO 8601. Pour la page suivante, `before` = `id` de la dernière ligne reçue. Les mesures numériques sont dans l'historique des appareils, pas dans le journal.

## Terminaux

| Méthode | Route | Corps | Réponse |
|---|---|---|---|
| GET | `/terminals` | – | `200 { id, name, online, lastHeartbeat, pendingEvents, deviceCount, hasLocation }[]` |
| POST | `/terminals/claim` | `{ code, name }` | `201 Terminal` · `404`/`409` code inconnu ou déjà utilisé |
| DELETE | `/terminals/:id` | – | `204` (supprime aussi sa position) |
| PUT | `/terminals/:id/location` | `{ lat, lon }` | `204` ; arrondie à deux décimales (environ 1 km) |
| DELETE | `/terminals/:id/location` | – | `204` |
| POST | `/terminals/:id/demo-alerts` | `DemoValues` (admin) | `202 { delaySeconds: 5, alerts: { kind, title, message }[] }` |
| DELETE | `/terminals/:id/demo-alerts` | – (admin) | `204` |

- `demo-alerts` (démonstration) : les valeurs passent dans les vraies règles d'alerte, sans attendre leurs durées. 5 s plus tard, les alertes (« Démo : … ») sont enregistrées, envoyées en temps réel et en push aux comptes qui voient le terminal. Les valeurs ne sont pas enregistrées comme mesures et n'atteignent ni le moteur d'arrosage ni la pompe. Une alerte désactivée ne se déclenche pas. `DELETE` n'efface que les alertes de démonstration. `DemoValues` : `airTemperature` (−30 à 60), `airHumidity`, `soilMoisture`, `battery` (0 à 100), et les booléens `sensorOffline`, `terminalOffline`, `pumpStuck`, `rainPostponed`, `wateringDone` ; tous sont obligatoires.
- Position : utilisée seulement pour la météo, jamais renvoyée ni écrite dans le journal. `hasLocation` indique si elle est enregistrée. `/garden/weather` renvoie `weather: null` si la météo est indisponible ; `rainMm` = pluie prévue sur 12 h, `code` = code météo WMO. Afficher un lien vers Open-Meteo avec ces données.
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

## Précisions de l'implémentation (`apps/api`)

- Visibilité : un utilisateur `user` ne voit que les terminaux associés à son compte (et leurs appareils, alertes, arrosages) ; un `admin` voit tout. Un appareil d'un autre compte répond `404`.
- `/rules` : les règles sont communes à l'installation ; tout utilisateur connecté peut les activer ou les désactiver. Seul un `admin` peut changer les seuils (`params`) ; la `description` est calculée à partir d'eux, sauf pour les règles sans seuil et `pump_safety`. Arrosage : `smart_watering`, `pump_safety`. Alertes : `frost_alert`, `heat_alert`, `humid_alert`, `dry_air_alert`, `soil_dry_alert`, `watering_done_alert`, `rain_postponed_alert`, `battery_alert`, `device_offline_alert`, `terminal_offline_alert`, `recovery_alert`. L'alerte « La pompe ne s'arrête pas » n'est pas réglable.
- Un appareil désactivé (`npm run device:disable`) n'apparaît dans aucune route et ses mesures sont ignorées (comptées dans `unknown`).
- `/terminals/claim` : le code n'est utilisable que tant que le terminal n'a pas de propriétaire (`409` ensuite). `DELETE /terminals/:id` dissocie le terminal (ses données restent) ; le même code permet de l'associer de nouveau.
- `lastHeartbeat` vaut la date de création tant que le terminal n'a jamais envoyé de battement.
- `/garden/summary` : `month.energyKwh` = différence du compteur `energy` de la pompe depuis le 1er du mois (`null` sans mesure) ; `month.waterLiters` = somme estimée (durée × débit).
- Corps d'erreur : `{ "error": "<message générique en français>" }`. `429` : trop de tentatives.

## API terminal (passerelle du Raspberry Pi)

Utilisée uniquement par la passerelle. Authentification **par terminal**, séparée des JWT utilisateurs (ADR 0006) :

```
Authorization: Terminal <TERMINAL_ID>:<TERMINAL_KEY>
```

`TERMINAL_ID`, `TERMINAL_KEY` et le code d'association sont créés par `npm run terminal:create -- --name "..."` dans `apps/api` et affichés une seule fois. Mauvaise clé : `401`. Limite : 120 requêtes/min par IP.

| Méthode | Route | Corps | Réponse |
|---|---|---|---|
| POST | `/terminal/heartbeat` | `{ pendingEvents: number, z2mOnline: boolean, offlineDevices?: string[] }` | `204` |
| PUT | `/terminal/devices` | `{ devices: SyncedDevice[] }` (200 max) | `200 { created, updated }` |
| POST | `/terminal/events` | `{ events: TerminalEvent[] }` (1 à 500) | `200 { accepted, duplicates, unknown }` |

```ts
type SyncedDevice = {
  ieee: string;               // adresse Zigbee, identifiant stable
  friendlyName: string;       // nom Zigbee2MQTT, devient le nom affiché
  model: string;
  vendor?: string;
  description?: string;
  capabilities: Capability[]; // déduites des exposes, même format que pour l'app
};

type TerminalEvent = {
  ieee: string;
  readings: Record<string, number | boolean | string | null>; // clé = nom de capacité
  ts: string;                 // ISO 8601, date de la mesure sur le Pi
};
```

- **Battement de cœur** : toutes les 30 s conseillé. Sans battement depuis **90 s**, le terminal et ses appareils passent hors ligne (`device.status` envoyé aux apps) ; au battement suivant, ils repassent en ligne.
- **Capteur déconnecté** : `offlineDevices` contient la liste complète des `ieee` que Zigbee2MQTT n'arrive plus à joindre (absent = tous joignables). Un appareil est `online` seulement si son terminal, Zigbee2MQTT et lui-même répondent ; chaque changement est diffusé en `device.status`. Les mesures d'un appareil hors ligne ne servent plus au résumé ni aux règles. Démarrer un appareil hors ligne : `409` ; l'arrêter est toujours tenté.
- **Synchronisation** : à envoyer au démarrage et à chaque changement de la liste Zigbee2MQTT (`bridge/devices`). Un appareil inconnu est créé et annoncé aux apps (`device.added`) sans modification de code. Les appareils absents de la liste ne sont pas supprimés. Le coordinateur ne doit pas être envoyé.
- **Événements** : la passerelle peut rejouer sa file locale après une coupure. Un événement déjà reçu (même `ieee` + même `ts`) est ignoré (`duplicates`), un appareil non synchronisé est ignoré (`unknown`). Les valeurs vont dans l'historique ; l'état n'est mis à jour (et `device.state` diffusé) que si l'événement est plus récent que le dernier reçu. Les booléens sont stockés en 0/1.

### Temps réel terminal : `GET /terminal/realtime` (WebSocket)

- Premier message de la passerelle : `{ "type": "auth", "terminalId": "...", "key": "..." }`. Invalide ou absent sous 10 s : fermeture `4401`. Une nouvelle connexion du même terminal remplace l'ancienne (fermée en `4000`).
- API → passerelle :

```ts
{ type: 'command', commandId: string, ieee: string, payload: Record<string, number | boolean | string> }
// payload à publier tel quel sur zigbee2mqtt/<friendlyName>/set, ex. { "state": "ON" }
{ type: 'permit_join', seconds: number }   // ouvrir l'appairage Zigbee
```

- Passerelle → API : `{ type: 'command.ack', commandId: string, ok: boolean, error?: string }` dès que la commande est publiée (ou a échoué). L'API transmet `command.result` à l'app.
- Le **retour d'état réel** n'est pas l'ack : c'est l'événement suivant de l'appareil (`/terminal/events`, ex. `{ state: 'ON', power: 6.2 }`) qui déclenche `device.state` vers l'app.

### Appairage (admin)

| Méthode | Route | Corps | Réponse |
|---|---|---|---|
| POST | `/terminals/:id/permit-join` | `{ seconds: 1..254 }` | `202` relayé à la passerelle · `403` non admin · `409` passerelle non connectée |
