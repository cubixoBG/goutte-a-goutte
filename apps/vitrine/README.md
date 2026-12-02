# Site vitrine Goutte à Goutte

Site public qui présente le projet : **https://jardin.morgan-bonne.fr**. Deux pages : `index.html` (accueil) et `versions.html` (avancement de l'application).

**Stack** : HTML, CSS et un petit script, assemblés avec Vite ([ADR 0010](../../Docs/ADR/0010-site-vitrine.md)). Node.js ≥ 24.

## Installation (moins de 5 min)

```bash
cd apps/vitrine
npm install
npm run dev        # http://localhost:5173
```

| Commande | Rôle |
|---|---|
| `npm run dev` | Site en développement, rechargé à chaque modification |
| `npm run build` | Crée le site final dans `dist/` |
| `npm run preview` | Affiche le site final en local (http://localhost:4173) |

## Organisation

```
index.html, versions.html   contenu des pages
src/style.css               styles (mêmes couleurs et polices que l'application)
src/main.js                 bloc « En direct du jardin »
public/                     logo, image de partage (og.png), robots.txt
vite.config.js              les deux pages et les balises qui dépendent de l'adresse du site
```

## À compléter

- [ ] **Vidéo (2 à 3 min)** : suivre le commentaire `VIDÉO` dans `index.html`. Prévoir des sous-titres. Compresser la vidéo avant de l'ajouter : GitHub refuse les fichiers de plus de 100 Mo.
- [x] **APK** : version 1.0.0 publiée le 2 décembre 2026. Pour une nouvelle version, mettre le fichier dans `public/` (ignoré par Git, car il dépasse 100 Mo), suivre le commentaire `APK` dans les **deux** pages et mettre à jour la page Versions.
- [ ] **Dépôt GitHub** : il est privé, les liens ne s'ouvrent donc que pour les comptes autorisés. Donner accès à l'enseignant. Le lien vers la documentation utilise la branche `dev` : le remplacer par `main` pour le rendu.
- [ ] **Vie privée** : ajouter un moyen de contact. Ajouter le pays d'hébergement du site (à vérifier dans hPanel). Mettre à jour les informations sur l'API quand elle sera en ligne, ainsi que la durée si `RETENTION_DAYS` change. Définir aussi une durée pour les données qui n'en ont pas encore.
- [ ] Mettre à jour les mentions « en cours » et « à venir » (essais longs de la pompe, passerelle, back-office) au fil du projet.

## Configuration

Copier `.env.example` en `.env`, puis relancer `npm run build`. Ces valeurs sont **publiques** : ne jamais y mettre de secret.

- `VITE_SITE_URL` : adresse du site. Ajoute l'adresse canonique et l'image de partage.
- `VITE_API_URL` : adresse de l'API. Active le bloc « En direct ».

### Activer « En direct du jardin » (facultatif)

Les mesures deviennent **publiques** : demander d'abord l'accord du propriétaire du jardin.

1. Dans `apps/api/.env`, mettre l'identifiant du terminal dans `PUBLIC_TERMINAL_ID` et l'adresse du site dans `CORS_ORIGINS` (en local : `http://localhost:5173` pour `dev`, `http://localhost:4173` pour `preview`). S'il y en a plusieurs, les séparer par des virgules, sans `/` à la fin. Redémarrer l'API.
2. Dans `apps/vitrine/.env`, remplir `VITE_API_URL`, puis relancer `npm run dev` ou refaire le build. Un site en HTTPS a besoin d'une API en HTTPS.

Le bloc se met à jour toutes les minutes tant que l'onglet est visible. Il affiche « N/A » pour une mesure indisponible et disparaît si l'API ne répond pas. Il n'utilise jamais de valeurs fictives.

## Mise en ligne

Le site est hébergé par Hostinger, sur `jardin.morgan-bonne.fr`. Pour le mettre à jour : vérifier que `.env` contient `VITE_SITE_URL=https://jardin.morgan-bonne.fr`, supprimer `dist/`, lancer `npm run build`, puis remplacer le contenu de `public_html` **de ce sous-domaine uniquement** par celui de `dist/`. Un serveur Node.js n'est pas nécessaire. Le site doit passer par un serveur web : ouvrir `index.html` par un double-clic ne suffit pas.

## Vérifications du 1er décembre 2026

Faites en local, sur le site final, avec le bloc « En direct » masqué :

- **Lighthouse** : 100 en performance, accessibilité, bonnes pratiques et SEO, pour les deux pages, en mobile et en ordinateur. **À refaire une fois le site en ligne et la vidéo ajoutée**, puis garder le rapport pour le rendu.
- **Largeurs de 390, 860, 1100 et 1440 px** : pas de défilement horizontal, d'erreur dans la console, de lien interne cassé, ni de ressource chargée depuis un autre site.
- **Bloc « En direct »**, testé avec une fausse API : mesures affichées, « N/A » si une valeur manque et bloc masqué en cas d'erreur.

Pour refaire Lighthouse : `npm run build`, `npm run preview`, puis Chrome › Outils de développement › Lighthouse.

## Vie privée

Le site n'utilise ni cookie ni outil de suivi. Les polices sont hébergées avec lui : rien n'est demandé à Google Fonts.

## Usage de l'IA

Code et textes générés avec l'assistance de Claude (Claude Code, Anthropic), à partir de la maquette du projet, du sujet et du code existant. Les vérifications ci-dessus ont aussi été faites avec Claude. L'auteur doit relire le contenu et pouvoir expliquer le code.
