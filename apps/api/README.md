# API Goutte à Goutte

API REST + temps réel (WebSocket) du jardin connecté : comptes, terminaux, appareils, mesures, moteur de règles, notifications push.
Contrat complet : [`Docs/api-contrat.md`](../../Docs/api-contrat.md). Choix techniques : ADR [0005](../../Docs/ADR/0005-api-fastify-sqlite.md) et [0006](../../Docs/ADR/0006-authentification-terminal.md).

**Stack** : Node.js ≥ 22.18 (testé avec Node 24), TypeScript strict, Fastify, SQLite (`better-sqlite3`), zod, vitest.

## Installation (≈ 10 min)

```bash
cd apps/api
npm install
cp .env.example .env          # puis remplir JWT_SECRET (commande de génération dans le fichier)
npm run user:create -- --email vous@exemple.fr --name "Jardinier" --role admin
npm run terminal:create -- --name "Terminal du jardin"
npm run dev                   # http://localhost:3000, documentation sur http://localhost:3000/docs
```

- `user:create` demande le mot de passe en saisie masquée (10 caractères minimum). Pour un script : variable `USER_PASSWORD`, jamais en argument (il resterait dans l'historique du terminal).
- `terminal:create` affiche **une seule fois** `TERMINAL_ID`, `TERMINAL_KEY` (à copier dans le `.env` de la passerelle du Pi) et le code d'association `GAG-XXXX-XXXX` (à saisir dans l'app, écran Réglages → Associer). Seuls leurs hash sont stockés : une valeur perdue = recréer le terminal.
- La base SQLite et ses tables sont créées au premier démarrage (migrations dans `src/db.ts`).

## Scripts

| Script | Rôle |
|---|---|
| `npm run dev` | Serveur avec rechargement automatique (Node exécute le TypeScript directement) |
| `npm run build` puis `npm start` | Compilation dans `dist/` puis lancement en production |
| `npm test` | Tests vitest (moteur de règles, entrées du terminal, auth, droits, temps réel) |
| `npm run typecheck` | Vérification TypeScript |
| `npm run user:create` / `npm run terminal:create` | Création d'un compte / d'un terminal |

## Variables d'environnement

Toutes sont décrites dans [`.env.example`](.env.example). Seule `JWT_SECRET` est obligatoire (≥ 32 caractères, sinon l'API refuse de démarrer).

## Organisation du code

```
src/
  server.ts            démarrage, arrêt propre
  app.ts               Fastify : plugins, sécurité, validation zod, Swagger
  config.ts            variables d'environnement validées
  db.ts                schéma SQL, migrations, journal
  auth.ts              mots de passe (scrypt), JWT, clé des terminaux
  schemas.ts           schémas zod du contrat
  rules/engine.ts      moteur de règles PUR (testé sans base ni réseau)
  services/            effets : automation (applique les règles, suit les arrosages, tâches périodiques),
                       devices, commands, alerts, push (Expo), weather (Open-Meteo), realtime (WebSocket)
  routes/              une route par domaine : account, devices, garden, terminals, terminal-api, realtime
  cli/                 terminal:create, user:create
test/                  engine.test.ts, api.test.ts
```

## Règles automatiques

Stockées dans la table `rules` (activables depuis l'app, seuils modifiables en JSON dans la colonne `params` sans redéployer) :

1. **Arrosage intelligent** : humidité du sol < 30 %, pas de pluie prévue sous 12 h (≥ 1 mm, Open-Meteo, cache 30 min), pas d'arrosage depuis 24 h → pompe 10 min ; arrêt anticipé à 45 %. Météo injoignable → « pas de pluie connue » (journalisé).
2. **Sécurité de la pompe** : pompe allumée mais puissance < 2 W pendant 30 s → coupure + alerte.
3. **Alerte gel** : sol < 2 °C → alerte, une fois par nuit (12 h).

Toujours actif : un arrosage ne dépasse jamais **15 min** (ADR 0002). L'arrêt d'un arrosage programmé (`durationMin`) est fait par l'API, vérifié toutes les 5 s. Chaque déclenchement crée une alerte, envoie une notification Expo Push et alimente l'historique d'arrosage (eau = durée × `PUMP_FLOW_L_PER_MIN`).

## Déploiement (tout hébergeur Node.js)

1. Build : `npm ci && npm run build`. Démarrage : `npm start` (écoute sur `PORT`).
2. Variables : au minimum `JWT_SECRET`, `TRUST_PROXY=true` (l'hébergeur termine le HTTPS devant l'API), `DATABASE_PATH` sur un **disque persistant** (sinon la base est perdue à chaque redéploiement).
3. HTTPS : fourni par l'hébergeur ou un reverse proxy (Caddy, nginx). Le proxy doit laisser passer les WebSocket (`/realtime`, `/terminal/realtime`) ; l'API envoie un ping toutes les 30 s pour garder la connexion ouverte.
4. Surveillance : `GET /health` (sans authentification) répond `{"status":"ok"}`.
5. Créer le premier compte et le terminal avec les scripts ci-dessus, dans la console de l'hébergeur.
6. Côté app : `EXPO_PUBLIC_API_MODE=live`, `EXPO_PUBLIC_API_URL=https://votre-api`.

Une seule instance : les connexions temps réel et quelques états courts (commandes en attente) sont en mémoire.

## Documentation OpenAPI

Swagger UI sur **`/docs`** (JSON : `/docs/json`), générée depuis les schémas zod des routes.

## Usage de l'IA

Ce code a été généré avec l'assistance de **Claude (Claude Code, Anthropic)**, à partir du contrat d'API, des ADR et du client mobile existants, puis relu. L'auteur reste responsable du code et doit pouvoir l'expliquer et le modifier.
