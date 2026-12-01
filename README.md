# Goutte à Goutte · Jardin connecté

Le potager qui sait quand il a soif : une sonde mesure l'humidité et la température du sol, un Raspberry Pi relaie les mesures, et la pompe arrose au bon moment. Tout se suit et se pilote depuis une application mobile.

Projet de la SAÉ IoT, BUT MMI 3 (parcours Développement web et dispositifs interactifs), IUT Clermont Auvergne, Le Puy-en-Velay, 2026–2027.

## Les briques

| Brique | Rôle |
|---|---|
| Terminal IoT | Raspberry Pi 4, Zigbee2MQTT, Mosquitto et une passerelle qui transmet les mesures à l'API |
| API et back-office | Comptes, moteur de règles, notifications, gestion des capteurs |
| Application mobile | Expo / React Native, pour suivre le jardin et piloter la pompe |
| Site vitrine | Présentation du projet ([en ligne](https://jardin.morgan-bonne.fr), code dans [`apps/vitrine`](apps/vitrine/README.md)) |

## Branches

- `main` : versions stables (démonstrations, rendu final).
- `dev` : développement en cours. Le code se trouve sur cette branche.

## Auteur

BONNE Morgan. Usage de l'IA déclaré dans la documentation de chaque brique.
