# Goutte à Goutte · application mobile

Application Expo (TypeScript, expo-router) de l'utilisateur final : état du sol en temps réel, historique 24 h / 7 j, pilotage de la pompe avec retour d'état réel, règles d'arrosage, alertes et association du terminal.

## Installation (< 15 min)

Prérequis : Node 20+ et l'application **Expo Go** à jour sur un téléphone Android.

```bash
cd apps/mobile
npm install
cp .env.example .env.local   # puis renseigner EXPO_PUBLIC_API_URL (obligatoire)
npx expo start
```

Scannez le QR code affiché avec Expo Go. Le téléphone et le PC doivent être sur le même Wi-Fi ; sinon (réseau de l'IUT) : `npx expo start --tunnel`.

## Mode démo et mode live

| `EXPO_PUBLIC_API_MODE` | Comportement |
|---|---|
| `mock` (à demander explicitement) | Données fictives en mémoire, mesures qui varient, pompe confirmée après 1 s. Connexion : n'importe quel email valide + un mot de passe. Code terminal : format `GAG-XXXX-XXXX`. |
| `live` (défaut) | Uniquement de vraies données ; une valeur indisponible s'affiche « N/A ». Appelle l'API définie dans `EXPO_PUBLIC_API_URL` selon le [contrat d'API](../../Docs/api-contrat.md). |

Les deux modes partagent la même interface (`src/api/client.ts`) : passer en live ne demande aucune modification du code.

## Notifications push

Expo Go ne gère plus les push sur Android : l'app le signale dans Réglages, sans erreur. Pour les tester, il faut un **development build** :

```bash
npx eas build --profile development --platform android   # ou : npx expo run:android (SDK Android requis)
```

`eas init` ajoute le `projectId` nécessaire au jeton push dans `app.json`.

## Scripts

| Commande | Rôle |
|---|---|
| `npm start` | Serveur de développement |
| `npm test` | Tests (affichage générique des capacités, validation des données, configuration) |
| `npm run typecheck` | Vérification TypeScript |
| `npm run lint` | ESLint |

## Organisation

```
src/app/            écrans (expo-router) : login, (tabs)/ jardin, capteurs, arrosage, alertes, réglages
src/api/            client typé, schémas zod, temps réel WebSocket, mock/ (mode démo)
src/auth/           session et jeton (expo-secure-store)
src/live/           état des appareils en direct, commandes avec confirmation
src/capabilities/   libellés et formatage génériques (un capteur inconnu s'affiche sans code)
src/components/     composants d'interface
```

Sécurité : voir [SECURITY.md](SECURITY.md). Architecture : [ADR 0004](../../Docs/ADR/0004-app-mobile-architecture.md).

## Usage de l'IA

Code généré avec l'assistance de Claude (Claude Code, Anthropic), à partir de la maquette et du contrat d'API définis pour le projet, puis relu et testé. L'auteur reste responsable du code et doit pouvoir l'expliquer.
