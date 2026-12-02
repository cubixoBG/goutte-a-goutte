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

## Météo

Au jardin, aller dans **Réglages › Utiliser ma position**. La position est lue une seule fois, arrondie à environ 1 km, puis enregistrée pour ce terminal. L'accueil affiche ensuite la météo **du jardin**, même quand le téléphone est ailleurs. La règle d'arrosage automatique tient compte de la pluie prévue. La position peut être modifiée ou supprimée au même endroit ([ADR 0013](../../Docs/ADR/0013-meteo-et-position.md)).

## Notifications push

**Réglages › Démonstration › Tester les alertes** (admin) : des valeurs fictives passent dans les vraies règles d'alerte de l'API. Après environ 5 s, l'alerte arrive dans l'app et le téléphone affiche une notification, **même dans Expo Go**, car il la programme lui-même (Android peut la retarder un peu). Ces valeurs ne sont pas enregistrées comme mesures et ne peuvent pas démarrer la pompe.

Expo Go ne reçoit plus les push envoyées par un serveur sur Android : l'app le signale dans Réglages, sans erreur. Pour les tester, il faut l'**APK** (section suivante) ou un build local (`npx expo run:android`, SDK Android requis).

`eas init` ajoute le `projectId` nécessaire au jeton push dans `app.json`.

## APK et mises à jour à distance

L'app installée (APK) reçoit les mises à jour publiées avec EAS Update : elle les télécharge à l'ouverture et les applique au démarrage suivant, ou tout de suite depuis **Réglages › Mises à jour**. Sans effet dans Expo Go. Choix expliqués dans l'[ADR 0008](../../Docs/ADR/0008-mises-a-jour-a-distance.md).

**L'API doit être en ligne en HTTPS** : en production, l'app refuse une adresse HTTP.

Mise en place, une seule fois :

```bash
npx eas-cli@latest whoami             # vérifier le compte Expo
npx eas-cli@latest init               # crée ou relie le projet sur ce compte
npx eas-cli@latest update:configure   # ajoute l'adresse des mises à jour dans app.json
npx eas-cli@latest env:set --environment preview --visibility plaintext --name EXPO_PUBLIC_API_MODE --value live
npx eas-cli@latest env:set --environment preview --visibility plaintext --name EXPO_PUBLIC_API_URL --value https://ADRESSE-DE-L-API
npx eas-cli@latest env:list preview   # vérifier l'adresse HTTPS
```

Après `update:configure`, vérifier que `runtimeVersion` vaut toujours `{ "policy": "appVersion" }` et que le canal `preview` est toujours dans `eas.json`.

Créer un APK (PowerShell, depuis `apps/mobile`) :

```powershell
$env:EAS_NO_VCS = '1'
npx eas-cli@latest build:inspect --platform android --profile preview --stage archive --output "$env:TEMP\archive-eas"
# Regarder le contenu du dossier avant de continuer
npx eas-cli@latest build --platform android --profile preview
Remove-Item Env:EAS_NO_VCS
```

**Vérifier l'archive avant chaque envoi** : elle doit contenir seulement `apps/mobile`, sans base de données, `.env`, historique Git ni clé. Sans le `.easignore` à la racine, les bases de données locales et l'historique Git (avec l'e-mail de l'auteur) seraient envoyés à Expo. Dans ce fichier, ne pas mettre de `/` à la fin des lignes `!/apps` et `!/apps/mobile` : l'archive serait vide. Supprimer ensuite le dossier `archive-eas`. Installer l'APK avec le lien affiché à la fin du build.

Publier une mise à jour (après `npm run typecheck`, `npm run lint` et `npm test`) :

```bash
npm run ota -- --message "Ce qui change"
```

| Changement | À faire |
|---|---|
| Écran, texte, couleur, image affichée dans l'app, logique JavaScript | `npm run ota` |
| Module natif, version d'Expo, permission, icône ou nom de l'app | Augmenter `version` dans `app.json`, **puis** faire un nouvel APK |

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
