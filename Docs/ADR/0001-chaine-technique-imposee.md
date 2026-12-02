# 0001. Chaîne technique imposée par la SAÉ

- **Date** : 2026-11-09
- **Statut** : Acceptée
- **Source** : sujet de la SAÉ (`Docs/SAE-fil-rouge-IoT-BUT-MMI3-DW.pdf`, parties 02 et 03)

## Contexte
Le sujet est libre mais la chaîne technique est imposée et notée. Cet ADR la fixe pour que les choix suivants ne la contredisent pas.

## Décision
- Capteurs **Zigbee** → Raspberry Pi avec clé coordinateur, **Zigbee2MQTT** et **Mosquitto** (protégé par identifiant).
- Une **passerelle** écrite par nous normalise les messages au format commun (`terminal`, `device`, `model`, `readings`, `ts`), les met en file en cas de coupure et les envoie à l'API.
- Une **API** (REST + temps réel) centralise auth, rôles, règles, push et BDD.
- Trois clients qui ne parlent **qu'à l'API** : app mobile **Expo / TypeScript / expo-router**, back-office web, site vitrine.
- Généricité : l'interface s'adapte aux `exposes` Zigbee2MQTT (type, unité), jamais au modèle du capteur.

## Conséquences
- **Positives** : architecture claire, ajout d'un capteur sans code.
- **Négatives / risques** : un capteur non Zigbee (ex. sonde d'humidité du sol analogique branchée en GPIO) sort de la chaîne ; il faudrait le faire passer par MQTT avec un format compatible, ou l'éviter.

## Alternatives écartées
- Capteurs branchés directement sur les GPIO du Pi, app qui parle au Pi : non conformes au sujet.
