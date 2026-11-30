# 0005. API en Fastify + SQLite, moteur de règles pur

- **Date** : 2026-11-12
- **Statut** : Acceptée
- **Source** : exigences de la brique « API + back-office » du sujet + contrat `Docs/api-contrat.md` (déjà implémenté par l'app, ADR 0004)

## Contexte
L'app mobile attend une API REST documentée (OpenAPI), un temps réel WebSocket, des JWT avec rôles, un moteur de règles configurable sans redéployer et des push Expo. Projet individuel de 10 jours : le code doit rester court, lisible et explicable à l'oral. L'API sera hébergée en HTTPS chez un hébergeur pas encore choisi.

## Décision
- **Fastify** (TypeScript strict) avec ses plugins officiels : `@fastify/websocket`, `@fastify/jwt`, `@fastify/swagger` + `swagger-ui` (doc sur `/docs`), `@fastify/cors`, `@fastify/rate-limit`.
- **zod** pour toutes les entrées : les schémas des routes sont des schémas zod (validation + typage + documentation OpenAPI via `z.toJSONSchema`). Mêmes formats que `apps/mobile/src/api/schemas.ts`.
- **SQLite** via `better-sqlite3` : un fichier (`DATABASE_PATH`), requêtes SQL écrites à la main et paramétrées, migrations numérotées dans `src/db.ts` (`PRAGMA user_version`). Pas d'ORM.
- **Moteur de règles pur** (`src/rules/engine.ts`) : `evaluate(état, historique, météo, heure) → actions`. Les effets (commande, alerte, push, historique) sont dans `src/services/automation.ts`. Règles en base (`rules` : activée + paramètres JSON).
- Évaluation à chaque lot de mesures et toutes les 5 s (arrêt programmé, sécurité pompe, terminal hors ligne) : l'état utile est en base, il survit à un redémarrage.
- Node ≥ 22.18 exécute le TypeScript directement (`npm run dev`, scripts CLI) ; `npm run build` produit du JavaScript pour la production. Aucun outil de plus (tsx, dotenv) : `--env-file-if-exists=.env`.

## Conséquences
- **Positives** : peu de dépendances, démarrage instantané, base copiable (un fichier), moteur testable sans base ni réseau, doc OpenAPI toujours à jour avec la validation.
- **Négatives / risques** : une seule instance (connexions temps réel et commandes en attente en mémoire) ; l'hébergeur doit fournir un disque persistant pour le fichier SQLite ; module natif `better-sqlite3` à compiler si aucun binaire précompilé n'existe pour la plateforme.

## Alternatives écartées
- Express : plus répandu mais sans validation ni doc OpenAPI intégrées.
- PostgreSQL : un service de plus à héberger, inutile pour un jardin.
- ORM (Prisma, TypeORM) : génération de code et abstraction à expliquer, pour une dizaine de tables.
- Moteur de règles générique (JSON Logic, conditions saisies par l'utilisateur) : plus flexible, mais beaucoup plus long à écrire et à tester ; les 3 règles du produit, paramétrables, suffisent.
- Server-Sent Events : l'app utilise déjà un WebSocket, et la passerelle a besoin d'un canal bidirectionnel pour les commandes.
