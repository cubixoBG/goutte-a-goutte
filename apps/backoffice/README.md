# Back-office Goutte à Goutte

Interface d'administration, réservée aux comptes `admin`. Elle ne parle qu'à l'API, jamais au Raspberry.

**Stack** : React, TypeScript strict, Vite, zod ([ADR 0011](../../Docs/ADR/0011-back-office.md)). Node.js ≥ 24.

| Page | Ce qu'on peut y faire |
|---|---|
| **Tableau de bord** | Voir l'état général, les mesures en direct, la courbe de chaque capteur (24 h ou 7 jours) et les dernières alertes |
| **Parc** | Appairer un capteur, le renommer, indiquer son lieu, le désactiver ; choisir qui a accès à un Raspberry |
| **Règles** | Créer des règles « si… alors… » et régler les règles fournies, sans redémarrer l'API |
| **Utilisateurs** | Créer, modifier et supprimer des comptes ; choisir leur rôle |
| **Journal** | Filtrer les événements par type, capteur et période |

## Installation (moins de 5 min)

L'API doit tourner sur le même ordinateur (voir [`apps/api`](../api/README.md)), avec un compte `admin`.

```bash
cd apps/backoffice
npm install
npm run dev        # http://localhost:5174
```

Sous Windows, une fois toutes les briques installées, `scripts/demarrer-reel.ps1` lance aussi le back-office si l'API tourne sur le PC. Avec l'API en ligne, utiliser https://admin-jardin.morgan-bonne.fr. Vite transmet les appels `/api` à `http://localhost:3000` : il n'y a pas d'adresse IP à changer avec le Wi-Fi. Le serveur de développement n'est accessible que depuis cet ordinateur : pour tester sur une vraie tablette, il faut la version en ligne.

| Commande | Rôle |
|---|---|
| `npm run dev` | Développement |
| `npm run build` | Vérifie les types et crée le site final dans `dist/` |
| `npm run preview` | Affiche le site final (http://localhost:4174) |
| `npm test` | Tests de l'affichage des mesures et des règles |

## Essayer la chaîne complète

1. **Parc** : cliquer sur « Appairer un capteur », puis mettre le capteur en mode appairage. Il apparaît tout seul, même si son modèle est inconnu. L'appairage peut prendre jusqu'à quelques minutes.
2. **Règles › Nouvelle règle** : choisir le capteur, sa mesure et la condition, puis écrire le texte de la notification.
3. Déclencher le capteur : l'alerte apparaît dans l'application, et le déclenchement dans le **Journal** (cliquer sur « Actualiser »). Pour recevoir une notification envoyée par l'API, il faut l'application installée (APK) et Firebase.

## Règles et sécurité de la pompe

- Les choix proposés viennent de la description du capteur, jamais de son modèle.
- Une valeur inconnue, un capteur hors ligne ou une mesure numérique de plus de 3 h ne déclenchent rien.
- Une règle se déclenche une fois quand sa condition devient vraie. Elle pourra recommencer quand la condition aura cessé, puis sera redevenue vraie, et que le délai sera écoulé.
- Les événements datant de plus d'une minute ne déclenchent pas les états intermédiaires reçus en retard. Le dernier état connu, lui, est toujours pris en compte.
- Seule la prise suivie par les sécurités existantes peut être pilotée. Pour l'allumer : **15 min maximum** et **au moins 1 h entre deux allumages par une même règle**. Deux règles différentes restent indépendantes.
- L'allumage est refusé si la prise est hors ligne, déjà allumée ou si une commande est en cours. Un arrêt est toujours tenté.
- La prise de la pompe ne peut pas être désactivée. **Pour un premier essai, rester à côté de la pompe et pouvoir la débrancher.**

## Sécurité

- L'API vérifie le rôle à chaque appel : masquer une page ne suffirait pas.
- Le jeton reste dans `sessionStorage` (effacé à la fermeture de l'onglet et à la déconnexion). Il n'est jamais mis dans une adresse.
- Un nouveau mot de passe ferme toutes les sessions du compte. On ne peut ni supprimer son propre compte ni changer son propre rôle.
- La version finale refuse une adresse d'API en HTTP. La configuration Caddy fournie ajoute une politique de sécurité (CSP).

## Mise en ligne

Il est en ligne sur https://admin-jardin.morgan-bonne.fr et se met à jour avec `scripts/deployer-vps.ps1`. Caddy sert le back-office et transmet `/api` à l'API (voir [`Docs/a-faire-vps.md`](../../Docs/a-faire-vps.md)). Laisser alors `VITE_API_URL` vide. Sur un autre hébergement, la remplir avec l'adresse HTTPS de l'API, ajouter l'adresse du back-office à `CORS_ORIGINS` et reprendre les en-têtes de sécurité, en autorisant dans la CSP les adresses `https://` et `wss://` de l'API (`connect-src`).

## Vérifications du 1er décembre 2026

Parcours complet dans Chrome, avec une API et une base temporaires et un Raspberry simulé (39 vérifications) : connexion et droits, temps réel, courbe, appairage d'un capteur inconnu, renommage, désactivation, règle → alerte et commande de la pompe, seuils, comptes, accès à un Raspberry, journal filtré et déconnexion. Pas de défilement horizontal à 1024, 768 et 390 px. **À refaire avec les vrais capteurs.**

## Usage de l'IA

Code, tests et documentation générés avec l'assistance de Claude (Claude Code, Anthropic), à partir du sujet, du contrat d'API et de l'application existante. Les vérifications ci-dessus ont aussi été faites avec Claude. L'auteur doit relire le code et pouvoir l'expliquer et le modifier.
