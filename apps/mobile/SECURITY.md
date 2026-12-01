# Sécurité de l'application mobile

| Risque | Mesure | Où |
|---|---|---|
| Vol du jeton de connexion | Stocké uniquement dans `expo-secure-store` (Keystore Android) ; jamais dans AsyncStorage, une URL ou les logs | `src/auth/AuthProvider.tsx` |
| Session expirée ou révoquée | Toute réponse 401 efface le jeton et renvoie à la connexion | `src/api/http.ts` |
| Accès aux écrans sans être connecté | Garde d'authentification dans le layout racine expo-router | `src/app/_layout.tsx` |
| Données serveur inattendues ou malveillantes | Chaque réponse HTTP et chaque message temps réel est validé par un schéma `zod` ; invalide = erreur affichée, pas de crash | `src/api/schemas.ts`, `src/api/realtime.ts` |
| Jeton exposé dans une URL de WebSocket | Authentification par le premier message `{type:'auth'}` après connexion | `src/api/realtime.ts` |
| Écoute du réseau | HTTPS / WSS obligatoires en build de production (refus au démarrage sinon) ; HTTP toléré en développement seulement | `src/config.ts` |
| Secrets dans le dépôt | Aucun secret côté app : seules des variables `EXPO_PUBLIC_*` non sensibles ; `.env*` ignoré par git, `.env.example` fourni | `.gitignore`, `.env.example` |
| Requêtes bloquées | Délai maximal de 10 s sur chaque requête | `src/api/http.ts` |
| Fuite d'informations techniques | Messages d'erreur génériques en français, jamais le détail serveur | `src/api/http.ts` (`userMessage`) |
| Saisies invalides | Email validé, code terminal `GAG-XXXX-XXXX` (regex + longueur max), nom de terminal limité | `src/api/schemas.ts`, écrans |
| Commande de pompe en double | Bouton désactivé pendant l'envoi ; l'état « allumée » n'est affiché qu'après confirmation du serveur | `src/live/useCommand.ts` |
| Action irréversible par erreur | Confirmation avant « Dissocier ce terminal » et « Se déconnecter » | `src/auth/confirm.ts`, Réglages |
| Mise à jour à distance malveillante | Seul le compte Expo du projet peut en publier : double authentification à activer, jeton EAS jamais versionné. L'adresse du serveur de mises à jour et le canal sont fixés dans l'APK | Compte Expo, `eas.json`, ADR 0008 |
| Position du téléphone | Lue une seule fois, après accord de l'utilisateur, et arrondie à environ 1 km avant l'envoi. Pas de suivi ni d'accès en arrière-plan ; localisation précise bloquée dans l'APK | `src/utils/position.ts`, `app.json`, ADR 0013 |
| Jeton push orphelin | Supprimé côté API à la déconnexion | `src/notifications/push.ts` |

Reste à la charge de l'API (hors app) : mots de passe hachés, contrôle des rôles sur chaque route, limitation des tentatives de connexion, durée de vie des jetons, MQTT non exposé sur Internet.
