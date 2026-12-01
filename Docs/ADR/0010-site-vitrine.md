# 0010. Site vitrine en HTML/CSS avec Vite

- **Date** : 2026-12-01
- **Statut** : Acceptée
- **Source** : sujet de la SAÉ (partie « Front de présentation ») et maquette du projet

## Contexte
Le sujet demande un site public responsive, avec au moins 90 sur Lighthouse en performance, accessibilité et SEO. Le site contient surtout du texte et n'a que deux pages. La maquette affichait de fausses mesures « en direct », alors que le projet ne doit montrer que de vraies données. L'auteur doit aussi pouvoir expliquer le code à l'oral.

## Décision
- **HTML, CSS et Vite**, une option citée dans le sujet, sans framework. Les pages sont lisibles sans JavaScript, et les parties dépliables utilisent `<details>`.
- **Polices hébergées avec le site** : pas de requête vers Google Fonts.
- **Bloc « En direct » alimenté par l'API** (`GET /public/garden`, sans connexion). Il est masqué si l'API n'est pas configurée ou ne répond pas.
- **Publication désactivée par défaut** : sans `PUBLIC_TERMINAL_ID`, la route répond 404. Elle ne renvoie que trois mesures, l'eau estimée du mois et une date de mesure, sans identifiant, position ni horaire d'arrosage.
- **Rien d'inventé** : la vidéo et l'APK sont annoncés comme à venir. La page Versions suit les dates de l'historique Git et des essais enregistrés par l'API, et non le planning prévu dans la maquette.

## Conséquences
- **Positives** : site léger, simple à expliquer et à héberger ; aucune donnée du jardin n'est publique sans activation volontaire.
- **Négatives / risques** :
  - l'en-tête et le pied de page sont répétés dans les deux pages ;
  - les textes doivent être mis à jour à la main quand le projet avance ;
  - une fois la route activée, toute personne peut lire ces mesures. `CORS_ORIGINS` limite seulement leur lecture par d'autres sites dans un navigateur : ce n'est pas un contrôle d'accès ;
  - l'eau du mois peut donner une idée de l'activité du jardin : l'accord du propriétaire est nécessaire.

## Alternatives écartées
- **Astro, Next.js ou Nuxt** : plus de notions à expliquer, sans réel besoin pour deux pages.
- **Compte technique pour lire l'API** : ses identifiants seraient visibles dans le code du site.
- **Valeurs de démonstration** : elles pourraient passer pour de vraies mesures.
