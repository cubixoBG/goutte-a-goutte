# 0004. Architecture de l'app mobile

- **Date** : 2026-11-12
- **Statut** : Acceptée
- **Source** : exigences de la brique « App mobile » du sujet + maquette `Main.dc.html` + ADR 0001 et 0003

## Contexte
L'app doit être prête pour la démo alors que l'API n'existe pas encore. Elle doit afficher en temps réel des capteurs dont on ne connaît pas le modèle à l'avance (généricité), commander la pompe avec un retour d'état réel, et rester sûre (jeton, données reçues, URL de l'API).

## Décision
- **expo-router** (navigation par fichiers) : `app/login.tsx`, groupe `app/(tabs)/` (Jardin, Capteurs, Arrosage, Alertes, Réglages). La garde d'authentification est un `Stack.Protected` dans `app/_layout.tsx` : sans jeton, les onglets n'existent pas.
- **Client API typé** (`src/api/`) : une seule interface `ApiClient`. Chaque réponse HTTP et chaque message temps réel passe par un schéma **zod** ; une donnée invalide donne un état d'erreur, jamais un crash. `fetch` avec timeout de 10 s.
- **Mode démo** : `EXPO_PUBLIC_API_MODE=mock` (à demander explicitement depuis le 2026-11-30 : par défaut, uniquement de vraies données, et « N/A » sinon) branche une implémentation en mémoire de la même interface (`src/api/mock/`), avec mesures qui varient et pompe confirmée après ~1 s. Les écrans ne savent pas quel mode est actif.
- **Temps réel par WebSocket** (`/realtime`) authentifié par un **premier message** `{type:'auth', token}`, reconnexion avec backoff exponentiel plafonné + jitter.
- **Commande de la pompe sans optimisme** : l'interface attend `device.state` (ou `command.result` en échec) avant d'afficher « allumée » ; message au bout de 10 s sans confirmation.
- **Affichage générique** : `src/capabilities/` choisit libellé, format et icône selon `type`, `unit` et le nom de capacité (dictionnaire FR + repli lisible), jamais selon le modèle.
- Jeton dans **expo-secure-store** uniquement.

## Conséquences
- **Positives** : démo possible dès maintenant ; passage au vrai serveur par une variable d'env ; un capteur inconnu s'affiche sans code ; les erreurs de l'API ne font pas planter l'app.
- **Négatives / risques** : le contrat (`Docs/api-contrat.md`) doit rester synchronisé avec l'API et les schémas zod ; le mock peut masquer des problèmes réseau réels (à tester tôt en mode `live`).

## Alternatives écartées
- Faux serveur HTTP local (json-server, MSW) : une dépendance et un processus de plus, sans gain pour la démo.
- Jeton dans l'URL du WebSocket : il finirait dans les journaux des proxys.
- Bibliothèque de graphiques (Victory, Skia) : lourde pour une courbe ; `react-native-svg` suffit.
- Mise à jour optimiste de la pompe : contraire à l'exigence de retour d'état réel.
- React Query / Redux : inutile pour cette taille d'app ; un petit hook de chargement et un contexte suffisent.
