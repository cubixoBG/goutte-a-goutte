# Sécurité de l'API

| Risque | Mesure | Où |
|---|---|---|
| Vol de la base | Mots de passe hachés `scrypt` + sel aléatoire ; clés de terminal et codes d'association stockés en sha256 | `src/auth.ts`, `src/cli/` |
| Comparaison exploitable par le temps de réponse | `timingSafeEqual` ; hash factice si l'email ou le terminal est inconnu | `src/auth.ts`, `src/routes/account.ts` |
| Essais de mots de passe en série | 5 connexions/min par IP ; 10 associations/min ; 120 requêtes/min sur l'API terminal | routes (`config.rateLimit`) |
| Jeton volé ou session à fermer | JWT signé (`JWT_SECRET` ≥ 32 caractères obligatoire), expiration 7 j, révocation à la déconnexion, compte relu en base à chaque requête | `src/auth.ts`, `src/config.ts` |
| Accès aux données d'un autre jardin | Chaque route filtre par propriétaire du terminal (admin : tout) ; un appareil d'un autre compte répond 404 | `src/services/devices.ts`, `src/routes/` |
| Usurpation d'un terminal | Clé aléatoire de 256 bits par terminal, séparée des JWT (`Authorization: Terminal id:clé`) | `src/auth.ts`, ADR 0006 |
| Données invalides ou malveillantes | Validation zod de chaque corps, paramètre et message WebSocket ; corps limité à 512 Ko, messages WebSocket à 64 Ko | `src/schemas.ts`, `src/app.ts` |
| Injection SQL | Requêtes paramétrées uniquement | `src/**` |
| Fuite d'informations | Erreurs génériques sans détail interne ; en-tête `Authorization` masqué dans les logs ; aucun mot de passe, jeton ou clé journalisé | `src/app.ts` |
| Jeton dans une URL | WebSocket authentifiés par le premier message ; fermeture `4401` si invalide | `src/routes/realtime.ts`, `src/routes/terminal-api.ts` |
| Appels depuis un site tiers | CORS fermé par défaut, ouvert seulement aux origines de `CORS_ORIGINS` | `src/app.ts` |
| Écoute réseau | HTTPS fourni par l'hébergeur (`TRUST_PROXY=true`), en-têtes `nosniff`, `X-Frame-Options`, `Referrer-Policy`, HSTS | `src/app.ts` |
| Inondation si un message se perd | Arrêt programmé côté API et durée maximale absolue de 15 min | `src/rules/engine.ts` |
| Conservation excessive (RGPD) | Mesures purgées après `RETENTION_DAYS` jours (90 par défaut) | `src/services/automation.ts` |
| Secrets dans le dépôt | `.env*` et la base ignorés par git, `.env.example` sans valeur secrète | `.gitignore` |

Limites connues : pas de politique CSP (l'API ne sert que du JSON et la page `/docs`) ; une seule instance (limites et temps réel en mémoire).
