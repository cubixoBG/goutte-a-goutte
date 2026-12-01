# L'API et le back-office sur le VPS

> En ligne depuis le 1er décembre 2026. Choix expliqués dans l'[ADR 0012](ADR/0012-hebergement-vps.md).

| Service | Adresse |
|---|---|
| API | https://api-jardin.morgan-bonne.fr (`/health`, documentation sur `/docs`) |
| Back-office | https://admin-jardin.morgan-bonne.fr |
| Site vitrine (Hostinger, séparé) | https://jardin.morgan-bonne.fr |

## ⚠️ Ce serveur héberge d'autres projets

- Travailler **uniquement** dans `~/jardin-connecte`, avec les conteneurs `jardin-api` et `jardin-front`.
- Ne pas modifier ni redémarrer Docker, Coolify, Traefik, le pare-feu, SSH ou les autres conteneurs.
- **Ne jamais lancer** `docker system prune`, `docker volume prune` ou `docker compose down -v` : des données pourraient être supprimées définitivement.

## Organisation

```
Internet ─ HTTPS ─ Traefik (déjà présent) ─ jardin-front ─ réseau privé ─ jardin-api ─ volume « jardin-connecte_data »
```

- **`jardin-front`** (Caddy) affiche le back-office et transmet les demandes à l'API. Il n'a ni base, ni secret. C'est le seul relié au réseau `coolify`.
- **`jardin-api`** est seulement sur le réseau privé. Aucun port n'est ouvert directement sur le serveur.
- Le secret des sessions est dans `~/jardin-connecte/api.env` (accessible uniquement à son propriétaire). Il a été créé sur le serveur et n'est pas dans Git.

Fichiers du projet : [`deploy/vps`](../deploy/vps).

## Mettre à jour

Depuis la racine du projet, sous Windows :

```powershell
powershell -ExecutionPolicy Bypass -File scripts/deployer-vps.ps1
```

Le script lance les tests de l'API, compile le back-office, envoie les fichiers par SSH (serveur `vps`), puis met à jour les deux conteneurs. La base et un `api.env` existant sont gardés. Il peut y avoir quelques secondes de coupure : **arrêter d'abord la pompe**. Faire aussi une sauvegarde avant une mise à jour qui modifie la base. Avec `-Construire`, il prépare les images sans rien démarrer.

## Choisir entre l'API en ligne et l'API du PC

C'est `API_URL` dans `apps/gateway/.env` qui décide :

| Mode | `API_URL` | `ALLOW_INSECURE_API` |
|---|---|---|
| **En ligne** (actuel) | `https://api-jardin.morgan-bonne.fr` | `false` |
| **Sur le PC** (secours) | `http://127.0.0.1:3000` | `true` |

Fermer les fenêtres « Goutte » (sauf « Vitrine »), puis lancer `scripts/demarrer-reel.ps1` : il règle aussi l'adresse de l'API dans l'application. **Les deux bases sont séparées** : ce qui est enregistré dans l'une n'apparaît pas dans l'autre. Après un changement de mode, il faut se reconnecter.

**Même avec l'API en ligne, le Pont et la Passerelle tournent sur le PC.** Il doit rester allumé, avec un accès à Internet et au Raspberry. Sinon, les mesures n'arrivent plus et **la pompe ne reçoit plus les ordres d'arrêt** : ne jamais la laisser sans surveillance.

## Vérifier ou dépanner

```bash
ssh vps
cd ~/jardin-connecte
docker compose ps                            # les 2 services doivent être « Up »
docker compose logs --tail 50 jardin-api     # peut contenir des adresses IP : ne pas les partager
docker compose restart jardin-api            # redémarre seulement cette API (pompe arrêtée)
```

Arrêter le projet sans supprimer ses données : `docker compose stop`. Le relancer : `docker compose up -d`.

## Sauvegarder la base

Il n'y a **pas encore de sauvegarde automatique**. Sur le VPS :

```bash
cd ~/jardin-connecte
mkdir -p -m 700 sauvegardes
docker compose exec -T jardin-api node -e "const D=require('better-sqlite3');const db=new D('/data/goutte.db',{readonly:true});db.backup('/tmp/copie.db').then(()=>{const fs=require('fs');const b=fs.readFileSync('/tmp/copie.db');fs.rmSync('/tmp/copie.db');process.stdout.write(b,()=>process.exit())})" > sauvegardes/goutte-$(date +%F).db
chmod 600 sauvegardes/*.db && ls -lh sauvegardes
```

Elle contient les comptes : **ne pas la partager ni la mettre dans Git**. Supprimer les sauvegardes devenues inutiles, au plus tard après 90 jours.

## À faire

- [ ] Changer le mot de passe admin s'il a déjà servi ailleurs : la page de connexion est maintenant accessible depuis Internet. Utiliser un mot de passe long et unique.
- [ ] Au jardin, enregistrer sa position depuis l'application : **Réglages › Utiliser ma position**. `GARDEN_LAT` et `GARDEN_LON` peuvent rester vides.
- [ ] Configurer Firebase, puis créer l'APK avec `EXPO_PUBLIC_API_URL=https://api-jardin.morgan-bonne.fr` (voir [`apps/mobile/README.md`](../apps/mobile/README.md)).
- [ ] Vérifier le pays du VPS et le nom de l'hébergeur, puis les ajouter à la partie vie privée du site.
- [ ] Le jour de la soutenance, tester depuis le réseau de la salle : Raspberry → PC → API en ligne → téléphone.
- [ ] Plus tard, installer la passerelle sur le Raspberry (voir [`apps/gateway/README.md`](../apps/gateway/README.md)), avec la même adresse et les mêmes identifiants de terminal. **Arrêter d'abord celle du PC.**
