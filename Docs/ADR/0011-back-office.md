# 0011. Back-office en React et règles « si… alors… »

- **Date** : 2026-12-01
- **Statut** : Acceptée
- **Source** : sujet de la SAÉ (« Back d'administration ») et accord de l'utilisateur pour développer le back-office

## Contexte
Le sujet demande une interface pour gérer le parc, les utilisateurs et les droits, créer des règles, lancer l'appairage et consulter les mesures et le journal. Les règles doivent s'appliquer sans redéployer et fonctionner avec un capteur inconnu. L'une de leurs actions possibles est d'allumer une vraie pompe. Un capteur d'ouverture peut aussi révéler les habitudes d'une personne.

## Décision
- **React, TypeScript et Vite**, sans bibliothèque de composants, de graphiques ou de navigation. React est déjà utilisé dans l'application mobile. zod vérifie les réponses de l'API.
- **Routes `/admin/*`** réservées aux administrateurs. Le rôle est relu en base à chaque requête.
- **Règles en JSON, validées par zod à l'écriture et à la lecture** : une condition sur un capteur, une durée, une plage horaire facultative, puis une notification et/ou une action sur la pompe. Elles réutilisent la logique des alertes (ADR 0009) : « inconnu » ne déclenche rien, et leur état est gardé en base.
- **Déclenchement dès la réception d'un événement**, puis vérification toutes les 5 s pour les durées et les heures. Chaque état reçu est étudié : une porte ouverte puis refermée dans le même envoi est détectée. Les états intermédiaires de plus d'une minute, reçus après une coupure, sont ignorés.
- **Sécurité de la pompe dans l'API, pas seulement dans l'interface** : seule la prise déjà suivie peut être pilotée, 15 min maximum, au moins 1 h entre deux allumages par une même règle. Un arrêt est toujours tenté, et un échec est signalé. La prise de la pompe ne peut pas être désactivée.
- **Nom et lieu enregistrés à part** du nom venant de Zigbee2MQTT : une synchronisation ne les efface pas.
- **Version de session par compte** : changer un mot de passe refuse les anciens jetons et ferme les connexions ouvertes.
- **Conservation de 90 jours par défaut** (`RETENTION_DAYS`) pour les mesures, le journal, les alertes et les arrosages terminés.

## Conséquences
- **Positives** : une règle fonctionne avec un nouveau capteur sans modifier le code ; l'interface reste simple à expliquer ; les sécurités s'appliquent même si quelqu'un appelle l'API directement.
- **Négatives / risques** :
  - une règle n'a qu'une condition et agit seulement sur la pompe ou les notifications ;
  - deux règles différentes peuvent allumer la pompe à moins d'une heure d'intervalle ;
  - une règle active dont la condition est déjà vraie peut agir dès son enregistrement : l'interface prévient l'administrateur ;
  - en cas de coupure entre l'enregistrement de son état et son action, une règle peut manquer un déclenchement, mais elle ne le répète pas ;
  - le jeton dans `sessionStorage` serait lisible par un script injecté. Aucun script externe n'est chargé, et la configuration Caddy fournie ajoute une CSP.

## Alternatives écartées
- **Next.js** : pas besoin de rendu côté serveur, puisque l'API existe déjà.
- **Conditions écrites en code ou en texte libre** : risque d'exécuter du code non prévu et erreurs difficiles à expliquer.
- **Commande de n'importe quel appareil par une règle** : les arrêts automatiques de l'API ne suivent qu'une seule prise par Raspberry.
- **Cookie de session** : il aurait fallu un second mode d'authentification, car l'application utilise un jeton, ainsi qu'une protection CSRF.
