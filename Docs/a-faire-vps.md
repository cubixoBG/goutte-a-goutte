# À faire plus tard : mettre l'API en ligne sur un VPS

> Décidé le 2026-11-12. L'hébergement Hostinger **Business** ne convient pas à l'API : il refuse les WebSockets entrants, coupe les requêtes au bout de 120 s et n'accepte pas les processus permanents ([source](https://www.hostinger.com/support/?p=1364)). Il reste parfait pour le **site vitrine**.
> En attendant le VPS, l'API tourne sur le PC, en réseau local.

## Pourquoi ça compte

- Bonus « **Déploiement réel** » : API et vitrine en ligne en HTTPS, terminal qui s'y connecte depuis le réseau de l'IUT.
- Le Wi-Fi de l'IUT bloque souvent les connexions entre appareils : une API en ligne évite le problème le jour de la démo.

## 1. Commander et préparer le VPS

- [ ] Commander un VPS (ex. Hostinger KVM 1 suffit : 1 vCPU, 4 Go de RAM). Système : **Ubuntu 24.04 LTS**.
- [ ] Se connecter en SSH avec une **clé SSH** (pas de mot de passe) et créer un utilisateur non root :
  ```bash
  adduser goutte && usermod -aG sudo goutte
  ```
- [ ] Désactiver la connexion root et l'authentification par mot de passe (`/etc/ssh/sshd_config` : `PermitRootLogin no`, `PasswordAuthentication no`), puis `sudo systemctl restart ssh`.
- [ ] Pare-feu : n'ouvrir que SSH, HTTP et HTTPS.
  ```bash
  sudo ufw allow OpenSSH && sudo ufw allow 80 && sudo ufw allow 443 && sudo ufw enable
  ```
- [ ] Mises à jour de sécurité automatiques : `sudo apt install unattended-upgrades fail2ban`.

## 2. Nom de domaine

- [ ] Dans le DNS de `morgan-bonne.fr` (hPanel Hostinger), ajouter deux enregistrements **A**, `api-goutte` et `admin-goutte` → adresse IP du VPS. **Ne modifier aucun enregistrement existant** (`*`, `jardin`…).
- [ ] Vérifier : `ping api-goutte.morgan-bonne.fr` répond avec l'IP du VPS.

## 3. Installer l'API

- [ ] Installer Node (même version que le projet) via nvm, et `git`.
- [ ] Récupérer le code (dépôt privé : ajouter une clé de déploiement GitHub en lecture seule) :
  ```bash
  git clone git@github.com:cubixoBG/goutte-a-goutte.git ~/goutte-a-goutte
  cd ~/goutte-a-goutte/apps/api && npm ci && npm run build
  ```
- [ ] Créer le `.env` à partir de `apps/api/.env.example` et le protéger (`chmod 600 .env`). Points importants :
  - `JWT_SECRET` : nouveau secret long et aléatoire (`openssl rand -base64 48`), **différent** de celui du PC ;
  - `DATABASE_PATH` : **en dehors du dossier du dépôt** (ex. `/home/goutte/data/goutte.db`), pour qu'un `git pull` ne l'écrase jamais ;
  - `HOST=127.0.0.1` : seule l'adresse HTTPS de Caddy est accessible depuis Internet ;
  - `CORS_ORIGINS=https://jardin.morgan-bonne.fr`, seulement si « En direct » est activé. Le back-office n'en a pas besoin avec ce Caddyfile ;
  - `TRUST_PROXY=true` (l'API est derrière Caddy) ;
  - `GARDEN_LAT` / `GARDEN_LON` : position du jardin pour la météo.
- [ ] Service systemd pour que l'API redémarre toute seule : adapter [`apps/api/deploy/goutte-api.service`](../apps/api/deploy/goutte-api.service) (chemin de Node : `which node`), puis :
  ```bash
  sudo cp deploy/goutte-api.service /etc/systemd/system/
  sudo systemctl daemon-reload && sudo systemctl enable --now goutte-api
  curl http://127.0.0.1:3000/health
  ```
- [ ] Back-office :
  ```bash
  cd ~/goutte-a-goutte/apps/backoffice && npm ci && npm run build   # sans VITE_API_URL
  sudo mkdir -p /var/www/goutte-admin && sudo cp -r dist/. /var/www/goutte-admin/
  ```

## 4. HTTPS avec Caddy

Caddy obtient et renouvelle le certificat HTTPS tout seul, et laisse passer les WebSockets sans réglage supplémentaire.

- [ ] `sudo apt install caddy`
- [ ] Si Caddy sert déjà d'autres sites, **ne pas remplacer leur configuration** : ajouter seulement les deux blocs de [`apps/api/deploy/Caddyfile`](../apps/api/deploy/Caddyfile). Sinon, copier ce fichier dans `/etc/caddy/Caddyfile`.
- [ ] Vérifier puis appliquer : `sudo caddy validate --config /etc/caddy/Caddyfile && sudo systemctl reload caddy`

## 5. Vérifier

- [ ] `https://api-goutte.morgan-bonne.fr/health` répond.
- [ ] La documentation Swagger s'ouvre sur `/docs`.
- [ ] `https://admin-goutte.morgan-bonne.fr` s'ouvre, et la connexion admin fonctionne.
- [ ] Le temps réel fonctionne en `wss://` (l'appli se met à jour sans rafraîchir).

## 6. Comptes et terminal sur le VPS

La base du VPS est neuve : il faut recréer le compte et le terminal.

- [ ] `npm run user:create` : ton compte (et celui de ton père).
- [ ] `npm run terminal:create` : note la **clé** (affichée une seule fois) et le **code d'association** `GAG-XXXX-XXXX`.

## 7. Rebrancher le Raspberry

- [ ] Dans le `.env` de la passerelle sur le Pi :
  - `API_URL=https://api-goutte.morgan-bonne.fr` ;
  - `TERMINAL_ID` et `TERMINAL_KEY` : les nouveaux, créés sur le VPS ;
  - supprimer `ALLOW_INSECURE_API` (inutile en HTTPS).
- [ ] `sudo systemctl restart goutte-gateway` puis `journalctl -u goutte-gateway -f` : la passerelle doit se connecter et envoyer ses mesures.
- [ ] Test du sujet : couper le Wi-Fi du Pi, attendre, le rétablir → les mesures en file arrivent quand même.

## 8. Rebrancher l'application

- [ ] Dans `apps/mobile/.env.local` : `EXPO_PUBLIC_API_MODE=live` et `EXPO_PUBLIC_API_URL=https://api-goutte.morgan-bonne.fr`.
- [ ] Refaire le build APK (les variables `EXPO_PUBLIC_*` sont intégrées au moment du build).
- [ ] Dans l'appli : se connecter, puis Réglages › Connecter un terminal avec le code `GAG-XXXX-XXXX`.

## 9. Sauvegarde et RGPD

- [ ] Sauvegarde quotidienne de la base (cron) :
  ```bash
  sqlite3 /home/goutte/data/goutte.db ".backup '/home/goutte/backups/goutte-$(date +%F).db'"
  ```
  et suppression des sauvegardes de plus de 7 jours.
- [ ] Indiquer sur le site vitrine où sont hébergées les données (VPS Hostinger, pays du datacenter) et la durée de conservation (`RETENTION_DAYS`).

## 10. Pour la soutenance

- [ ] Ajouter l'URL publique de l'API dans le README et la documentation technique.
- [ ] Vérifier la démo depuis le réseau de l'IUT, avec le Pi branché en salle.
