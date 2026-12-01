# Goutte à Goutte · Jardin connecté

Le potager qui sait quand il a soif : une sonde mesure l'humidité et la température du sol, un Raspberry Pi relaie les mesures, et la pompe arrose au bon moment. Tout se suit et se pilote depuis une application mobile.

Projet de la SAÉ IoT, BUT MMI 3 (parcours Développement web et dispositifs interactifs), IUT Clermont Auvergne, Le Puy-en-Velay, 2026–2027.

## Les briques

| Brique | Rôle |
|---|---|
| Terminal IoT | Raspberry Pi 4, Zigbee2MQTT, Mosquitto et une passerelle qui transmet les mesures à l'API |
| API | Comptes, données, temps réel, moteur de règles et notifications ([`apps/api`](apps/api/README.md)) |
| Back-office | Gestion des capteurs, des utilisateurs, des règles et du journal ([`apps/backoffice`](apps/backoffice/README.md)) |
| Hébergement | API et back-office isolés sur un VPS, en HTTPS ([guide](Docs/a-faire-vps.md), [ADR 0012](Docs/ADR/0012-hebergement-vps.md)) |
| Application mobile | Expo / React Native, pour suivre le jardin et piloter la pompe |
| Site vitrine | Présentation du projet ([en ligne](https://jardin.morgan-bonne.fr), code dans [`apps/vitrine`](apps/vitrine/README.md)) |

## Branches

- `main` : versions stables (démonstrations, rendu final).
- `dev` : développement en cours. Le code se trouve sur cette branche.

## Auteur

BONNE Morgan.

## Usage de l'IA

Outil utilisé : **Claude (Claude Code, Anthropic)**.

| Partie | Utilisation |
|---|---|
| API, back-office, application, passerelle et site vitrine | Aide à la conception, génération et correction du code, des tests et de la documentation |
| Maquettes, logo et textes | Aide à la création et à la rédaction |
| Vérifications | Tests automatiques et contrôles sur simulateur, dans Chrome et avec Lighthouse. Les essais sur le matériel sont faits avec l'auteur |

Le produit lui-même n'utilise pas d'IA. Plus de détails dans le README de chaque brique. L'auteur doit pouvoir expliquer et modifier le code.
