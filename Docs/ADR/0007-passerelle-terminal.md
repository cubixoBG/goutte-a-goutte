# 0007. Passerelle du terminal Raspberry Pi

- **Date** : 2026-11-12
- **Statut** : Acceptée
- **Source** : exigences « Terminal IoT » du sujet (généricité, robustesse, authentification) + ADR 0001

## Contexte
La passerelle relie Zigbee2MQTT (MQTT local sur le Pi) à l'API hébergée en ligne en HTTPS. Elle doit : rendre visible un capteur inconnu sans changer le code, ne perdre aucune mesure pendant une coupure réseau (y compris si le Pi redémarre), signaler qu'elle est vivante, exécuter les commandes de l'app (pompe, appairage) et rester sûre alors que le Pi est sur un réseau domestique ou celui de l'IUT.

## Décision
- **Connexions sortantes uniquement** : HTTPS pour l'envoi (`PUT /terminal/devices`, `POST /terminal/events`, `POST /terminal/heartbeat`) et WebSocket sortant (`/terminal/realtime`) pour recevoir les commandes. Aucun port ouvert sur le Pi ; Mosquitto n'écoute qu'en local.
- **Authentification par clé de terminal** : en-tête `Authorization: Terminal <id>:<clé>` en HTTP, premier message `{type:'auth'}` sur le WebSocket (jamais dans l'URL). `API_URL` en `https://` obligatoire, sauf `ALLOW_INSECURE_API=true` pour le développement.
- **Capacités déduites des `exposes`** de `bridge/devices` (type, unité, bornes, accès lecture/écriture d'après le masque de bits Z2M, composites aplatis). Aucun modèle de capteur dans le code.
- **File locale JSONL** (`data/queue.jsonl`) : chaque événement est ajouté au fichier à sa réception ; envoi par lots de 50 toutes les 2 s ; retrait seulement après une réponse 2xx ; backoff exponentiel plafonné à 5 min ; plafond de 50 000 événements (les plus anciens sont jetés et journalisés). Relue au démarrage.
- **Commandes validées par zod** : seuls `command` (publié sur `<friendlyName>/set`) et `permit_join` sont acceptés ; tout autre message est ignoré. Une commande pour un appareil inconnu est acquittée `ok:false`.
- **systemd** (`goutte-gateway.service`, `Restart=always`) pour relancer la passerelle au démarrage et après un crash.

## Conséquences
- **Positives** : fonctionne derrière n'importe quelle box ou réseau d'école ; un nouveau capteur apparaît dans l'API dès la fin de son appairage ; une coupure réseau ou un redémarrage ne perd pas de mesures ; fonctions pures (capacités, normalisation, validation) faciles à tester.
- **Négatives / risques** : livraison « au moins une fois » : si le Pi s'arrête entre la réponse de l'API et l'écriture du fichier, un lot peut être renvoyé (l'API doit le tolérer) ; la file est réécrite à chaque lot envoyé, ce qui convient à quelques milliers d'événements mais userait la carte SD avec des dizaines de milliers (passer alors à SQLite) ; un lot refusé définitivement par l'API (400, 413, 422) est écarté et journalisé pour ne pas bloquer la file.
- **Arrêt de secours** : l'API arrête la pompe (15 min maximum) ; si la connexion est coupée, la passerelle coupe elle-même la prise après 16 min et insiste jusqu'à confirmation. Ce délai repart de zéro si la passerelle redémarre, et rien ne peut couper la prise si le Pi, Zigbee2MQTT ou la liaison Zigbee est en panne. Il s'applique à tout actionneur `state`, pas seulement à la pompe.

## Alternatives écartées
- **Pont MQTT vers un broker en ligne** : exposerait MQTT hors du Pi, contraire au sujet.
- **API qui appelle le Pi** : nécessite d'ouvrir un port ou un tunnel sur le réseau du Pi.
- **SQLite pour la file** : plus robuste pour de gros volumes, mais module natif à compiler sur le Pi ; JSONL suffit pour le volume du projet et se lit avec `cat`.
- **Liste de modèles connus dans le code** : contraire à l'exigence de généricité.
- **Docker** pour la passerelle : un service systemd est plus simple à expliquer et à déboguer pour un seul programme Node.
