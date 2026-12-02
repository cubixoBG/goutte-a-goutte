# Contexte du projet : Jardin connecté

> Source : `Docs/SAE-fil-rouge-IoT-BUT-MMI3-DW.pdf` et `Docs/SAE-IoT-lancement-slides.pdf`.
> Les points marqués **[À DÉCIDER]** attendent une réponse de l'utilisateur.

## Le cadre

- SAÉ fil rouge IoT, BUT MMI 3, parcours DW, IUT Clermont Auvergne (Le Puy-en-Velay), 2026–2027.
- **Projet individuel**, 10 jours (2 semaines de 5 jours). Soutenance J10 : 20 min (10 présentation, 5 démo en direct, 5 questions).
- Thème choisi : **jardin connecté**. Exemple proche dans le sujet : « Racines, le jardin partagé qui s'arrose seul ».
- Règle d'or : une chaîne complète simple qui marche **dès J4** vaut mieux qu'une brique parfaite isolée. Avancer par tranches verticales (capteur → API → app).
- Montré = noté : une fonctionnalité non démontrée en direct vaut 0.

## Les 4 briques imposées

1. **Terminal IoT** : Raspberry Pi 4/5 + clé coordinateur Zigbee, Zigbee2MQTT, Mosquitto protégé par identifiant, **passerelle écrite par nous** (Node.js/TS conseillé). Services relancés au démarrage (Docker Compose ou systemd), accès SSH sans écran.
   - ≥ 3 types de capteurs + 1 actionneur pilotable depuis l'app.
   - Généricité : un capteur inconnu appairé apparaît (back-office + app) **sans modifier le code** (via les `exposes` Zigbee2MQTT).
   - `permit_join` déclenchable depuis le back-office.
   - Robustesse : file locale si coupure réseau, heartbeat (hors ligne détecté), terminal authentifié auprès de l'API (clé par terminal).
2. **API + back-office** : REST documentée (OpenAPI) + temps réel (WebSocket ou SSE), JWT ou session, rôles admin / utilisateur, BDD (terminaux, appareils, capacités, mesures, règles, utilisateurs, journal), moteur de règles « si… alors… » configurable sans redéployer, push via Expo Push. Admin : parc, utilisateurs, règles, dashboard temps réel, historique graphique, journal filtrable, responsive tablette.
3. **App mobile** : Expo + TypeScript + expo-router, expo-secure-store, liste des capteurs en temps réel, fiche capteur avec historique 24 h / 7 j, commande de l'actionneur avec retour d'état réel, push déclenchées par les règles, états chargement / vide / erreur / hors ligne, vocabulaire métier, accessibilité. **Development build obligatoire** (Expo Go ne gère plus les push Android).
4. **Site vitrine** : problème, solution, fonctionnement, cible, auteur, vidéo 2–3 min, section technique. Responsive 390 / 1440 px, Lighthouse ≥ 90 (perf, a11y, SEO).

Les 3 interfaces ne parlent **qu'à l'API**, jamais directement au terminal.

## Exigences transverses

- Monorepo conseillé, une branche par fonctionnalité (voir skill `workflow-git`), commits réguliers.
- Aucun secret versionné (−1 point), `.env.example` fourni.
- README : installation de chaque brique en < 15 min.
- Tests : au minimum moteur de règles + normalisation des messages.
- RGPD : minimisation, durée de conservation expliquée sur la vitrine.
- Sécurité : mots de passe hachés, routes protégées par rôle, MQTT non exposé sur Internet.
- IA : autorisée comme outil **si déclarée dans le README** ; l'auteur doit pouvoir expliquer et modifier n'importe quel code à l'oral.
- Journal de bord quotidien (fait / bloqué / demain) dans le dépôt.

## Matériel

- Kit standard : Pi 4 ou 5 (4 Go), clé Zigbee 3.0 + rallonge, détecteur de présence, capteur d'ouverture, capteur température/humidité, prise connectée, bouton sans fil.
- **Matériel retenu (2026-11-30)** : pompe à eau pilotée par une prise connectée, capteur d'air (température + humidité), capteur d'humidité du sol. Modèles : prise SONOFF S60ZBTPF, capteur d'air SONOFF SNZB-02D, sonde de sol Tuya TS0601_soil_3.
- **Pompe testée (2026-12-01)** : 6 démarrages et 6 arrêts manuels confirmés par la prise (essais de 1,5 à 5 s). Elle a mesuré jusqu'à 0,06 A, mais toujours 0 W : **faire un essai surveillé de plus de 30 s**, car sous 2 W pendant 30 s, `pump_safety` coupe la pompe. L'arrêt programmé et les sécurités restent à tester avec le vrai matériel.
- **Troisième type de capteur (2026-12-01)** : capteur d'ouverture SNZB-04P, réactivé pour atteindre les 3 types demandés (par exemple sur un portillon ou le couvercle de la réserve d'eau). Ses vraies mesures restent à vérifier. Le capteur de mouvement SNZB-03P reste désactivé.
- **Terminal confirmé (2026-11-12) : Raspberry Pi 4 Model B.** Raspberry Pi OS Lite 64 bits + Docker. Clé Zigbee sur la rallonge USB, loin des ports USB 3 bleus (interférences 2,4 GHz). Quantité de RAM à confirmer.
- Capteurs en plus (humidité du sol, luminosité, fuite d'eau…) : **à demander avant la fin de J2**, modèle à vérifier dans la liste de compatibilité Zigbee2MQTT.

## Calendrier

| Jour | Objectif | À montrer |
|---|---|---|
| J1 | Sujet, Pi flashé, 1er capteur appairé | Note de cadrage (1 page) + liste des capteurs |
| J2 | Personas, maquettes, modèle de données, contrat d'API | Revue de cadrage 15 min |
| J3 | Docker sur le Pi, squelette API + auth, app Expo + dev build | Chaque brique démarre seule |
| J4 | Passerelle → API → temps réel → app | Walking skeleton |
| J5 | Actionneur depuis l'app, back-office parc + users | Démo intermédiaire |
| J6 | Moteur de règles, push, capteur inconnu | Règle admin → notif |
| J7 | Historiques, graphiques, journal, vitrine V1 | |
| J8 | Tests, sécurité, RGPD, scénarios de panne | |
| J9 | Gel à 12 h, doc, vidéo, répétition | |
| J10 | Rendu + soutenance | |

J1 = lundi 9 novembre 2026 → J4 = jeu. 12/11, J5 = ven. 13/11, J10 = ven. 20/11 (si 5 jours consécutifs ouvrés).

## Notation (sur 100)

A Terminal 20 · B API/back-office 20 · C App mobile 20 · D Vitrine 10 · E Qualité 15 · F Gestion de projet 5 · G Soutenance 10. Bonus ≤ +2 : déploiement HTTPS, règles locales sur le Pi hors ligne, widget/actions depuis notif, multi-terminaux, IA dans le produit, boîtier imprimé.

## Le produit : **Goutte à Goutte - Jardin connecté**

- **Utilisateur** : un particulier dans son propre jardin. Utilisateur réel interrogeable : le père de l'auteur.
- **Problème** : arroser à distance, suivre l'état du sol (humidité, température), réduire les dépenses d'eau et d'électricité.
- **Actionneur** : pompe d'arrosage sur une prise connectée **avec mesure de consommation** (voir ADR 0002).
- **Téléphone de démo** : Android.
- **Bonus visés** : tous si possible (IA, règles locales hors ligne, HTTPS, multi-terminaux, mobile avancé, boîtier).
- **Dépôt** : GitHub (monorepo).
- **Démo** : en salle à l'IUT.
- **J1 = 2026-11-09**. Note de cadrage due ce soir.
- **App** : Expo en APK, development build (ADR 0003).
- **Site vitrine** : HTML/CSS + Vite (ADR 0010).
- **Back-office** : React + TypeScript + Vite (ADR 0011), avec des règles « si… alors… » créées dans l'interface.
- **Hébergement (2026-12-01)** : API `api-jardin.morgan-bonne.fr` et back-office `admin-jardin.morgan-bonne.fr`, isolés sur un VPS partagé (ADR 0012). La passerelle tourne encore sur le PC. Pas d'accès au Raspberry avant la présentation.
- **[À DÉCIDER]** règle phare. Suivi des questions ouvertes : `A-DEMANDER-DEMAIN.md`.
