# 0006. Authentification des terminaux par clé, association par code

- **Date** : 2026-11-12
- **Statut** : Acceptée
- **Source** : exigence « terminal authentifié auprès de l'API (clé par terminal) » du sujet + écran « Associer un terminal » de l'app (ADR 0004)

## Contexte
La passerelle du Raspberry Pi envoie des mesures et reçoit des commandes de pompe : une API qui accepterait n'importe quel émetteur permettrait de fausser les mesures ou de piloter la pompe. Le Pi n'a ni écran ni utilisateur : il ne peut pas se connecter avec un mot de passe. L'utilisateur doit pouvoir rattacher « son » terminal à son compte depuis l'app.

## Décision
- Chaque terminal reçoit à sa création (`npm run terminal:create`) un **identifiant** et une **clé aléatoire de 256 bits**, affichés une seule fois. La base ne garde que le **sha256** de la clé (une clé aléatoire aussi longue n'a pas besoin d'un hachage lent comme scrypt).
- Requêtes HTTP : `Authorization: Terminal <TERMINAL_ID>:<TERMINAL_KEY>`, comparaison en temps constant. WebSocket `/terminal/realtime` : la clé part dans le premier message, jamais dans l'URL.
- Schéma d'authentification **séparé des JWT** : un jeton utilisateur ne donne pas accès à l'API terminal, une clé de terminal ne donne accès à aucune route utilisateur.
- **Code d'association** `GAG-XXXX-XXXX` (alphabet sans I, L, O, 0, 1), haché en base, à inscrire sous le boîtier. Valable tant que le terminal n'a pas de propriétaire ; après dissociation, le même code permet de le rattacher de nouveau (la possession physique du boîtier fait foi).
- Limites de requêtes par IP sur l'API terminal et sur l'association.

## Conséquences
- **Positives** : simple à configurer sur le Pi (deux variables d'env), aucune donnée exploitable en cas de vol de la base, révocation possible en supprimant le terminal.
- **Négatives / risques** : la clé est en clair dans le `.env` du Pi (à protéger : droits du fichier, pas de partage) ; clé perdue = recréer le terminal ; pas de rotation automatique de clé.

## Alternatives écartées
- JWT pour le terminal : expiration à renouveler sur un appareil sans utilisateur.
- Certificats clients (mTLS) : robuste mais lourd à mettre en place chez un hébergeur générique.
- Code d'association à usage strictement unique : la dissociation (bouton de l'app) rendrait le terminal inutilisable sans intervention de l'admin.
