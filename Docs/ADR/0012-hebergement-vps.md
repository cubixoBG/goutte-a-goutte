# 0012. API et back-office isolés sur un VPS partagé

- **Date** : 2026-12-01
- **Statut** : Acceptée
- **Source** : choix de l'utilisateur, qui a demandé de les installer « dans un petit coin » de son VPS

## Contexte
L'APK a besoin d'une API en HTTPS. L'hébergement Hostinger Business convient au site, mais pas à l'API (connexions WebSocket entrantes refusées). L'utilisateur a déjà un VPS avec Docker, Coolify et Traefik. Il héberge aussi d'autres services, dont un gestionnaire de mots de passe : ils ne doivent être ni modifiés, ni coupés, ni exposés.

## Décision
- **Deux conteneurs Docker Compose**, séparés des autres projets. Traefik les détecte grâce à leurs étiquettes : sa configuration n'est pas modifiée, et il n'est pas redémarré.
- **L'API n'est pas reliée au réseau partagé `coolify`**, qui contient les autres services. Seul `jardin-front`, sans donnée ni secret, est relié à ce réseau et au réseau privé de l'API.
- **Droits limités** : utilisateur non administrateur, système de fichiers en lecture seule (sauf les données de l'API et un dossier temporaire en mémoire), limites de mémoire, de processeur et de processus. Les droits Linux sont retirés, sauf `NET_BIND_SERVICE`, nécessaire pour lancer Caddy dans `jardin-front`.
- **Aucun port ouvert directement sur le serveur.** Traefik gère le HTTPS. `jardin-front` garde l'adresse IP du visiteur transmise par Traefik, pour limiter les essais de connexion.
- **Back-office et `/api` à la même adresse** : pas de réglage CORS, et des en-têtes de sécurité dont une CSP.
- **Base dans un volume Docker dédié.** La base du PC a été copiée par SSH pour garder le compte, le terminal et les mesures. Le secret des sessions est nouveau et créé sur le serveur.
- **Script de mise à jour** qui lance les tests avant d'envoyer les fichiers.

## Conséquences
- **Positives** : API en HTTPS, même si le PC est éteint ; pas de serveur supplémentaire ; risques limités pour les autres services ; installation facile à refaire.
- **Négatives / risques** :
  - les conteneurs partagent le système du serveur : l'isolation limite les risques sans les supprimer ;
  - l'utilisateur SSH fait partie du groupe `docker`, ce qui équivaut presque à des droits administrateur : sa clé SSH doit être protégée ;
  - une panne du VPS ou de Traefik coupe aussi l'API ;
  - les images de base suivent une version majeure et ne se mettent pas à jour toutes seules. `docker compose build --pull` permet de récupérer leurs mises à jour ;
  - il n'y a pas encore de sauvegarde automatique ;
  - la passerelle est toujours sur le PC : il doit rester allumé et connecté au Raspberry et à Internet ;
  - les bases du VPS et du PC sont séparées après la copie.

## Alternatives écartées
- **Un autre VPS** : isolation plus forte, mais payant. L'utilisateur a choisi d'utiliser le sien.
- **API reliée directement au réseau `coolify`** : plus simple, mais elle pourrait communiquer avec les autres services.
- **Installation directe sur le système** (Node.js, Caddy, systemd) : modifierait le serveur et entrerait en conflit avec Traefik.
- **Tunnel vers le PC** : le PC serait accessible depuis Internet et devrait rester allumé pour faire fonctionner l'API.
