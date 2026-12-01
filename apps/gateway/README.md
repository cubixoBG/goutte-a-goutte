# Passerelle du terminal (Raspberry Pi)

Petit programme Node.js/TypeScript qui tourne sur le Raspberry Pi, à côté de Mosquitto et Zigbee2MQTT :

- il écoute `zigbee2mqtt/#` sur le Mosquitto **local** ;
- il déduit les capacités de chaque appareil à partir de ses `exposes` (aucun modèle codé en dur : un nouveau capteur appairé apparaît tout seul dans l'API) ;
- il transforme chaque message de capteur en événement `{ieee, readings, ts}`, le range dans une **file locale** (`data/queue.jsonl`) et l'envoie à l'API par lots ; en cas de coupure réseau, la file grossit puis se vide au retour ;
- il envoie un **battement de cœur** toutes les 30 s ;
- il reçoit les **commandes** (pompe, ouverture de l'appairage) par un WebSocket et les publie sur MQTT.

Le Pi ne fait que des connexions **sortantes** (HTTPS + WSS) : aucun port à ouvrir, MQTT ne quitte jamais le Pi. Choix détaillés : [`Docs/ADR/0007-passerelle-terminal.md`](../../Docs/ADR/0007-passerelle-terminal.md).

| Fichier | Rôle |
|---|---|
| `src/config.ts` | Lecture et validation du `.env` |
| `src/capabilities.ts` | `exposes` Z2M → capacités (fonction pure, testée) |
| `src/normalize.ts` | Message MQTT → événement (fonction pure, testée) |
| `src/queue.ts` | File locale persistante + envoi par lots |
| `src/api.ts` | Appels HTTPS vers l'API (clé du terminal, timeout 10 s) |
| `src/commands.ts` | WebSocket des commandes, validation zod |
| `src/index.ts` | Branche le tout |

## Prérequis (déjà en place sur le Pi)

- Raspberry Pi OS 64 bits, utilisateur `iot`, accès SSH.
- Node.js 24 installé avec nvm (`node -v` doit afficher `v24.x`).
- Mosquitto avec mot de passe, Zigbee2MQTT (`base_topic: zigbee2mqtt`) en service systemd.
- L'API en ligne, et un terminal créé côté API.

## Installation pas à pas

Toutes les commandes se tapent **sur le Pi** (`ssh iot@<adresse-du-pi>`), sauf mention contraire.

### 1. Copier le code sur le Pi

**Option A (recommandée) : git clone**, pour pouvoir mettre à jour avec `git pull` :

```bash
cd ~
git clone <url-du-depot-github> JardinConnecte
ln -s ~/JardinConnecte/apps/gateway ~/goutte-gateway   # raccourci utilisé par le service
```

**Option B : scp depuis le PC Windows** (dans PowerShell, à la racine du dépôt) :

```powershell
ssh iot@<adresse-du-pi> "mkdir -p ~/goutte-gateway"
scp -r apps/gateway/src apps/gateway/deploy apps/gateway/package.json apps/gateway/package-lock.json apps/gateway/tsconfig.json apps/gateway/tsconfig.build.json apps/gateway/.env.example iot@<adresse-du-pi>:~/goutte-gateway/
```

Ne pas copier `node_modules` : il est réinstallé sur le Pi à l'étape suivante.

### Installation rapide

Faire d'abord les étapes 1, 3 et 5, puis arrêter **le Pont et la Passerelle du PC** : deux passerelles ne doivent pas utiliser le même terminal en même temps. Sur le Pi :

```bash
cd ~/goutte-gateway
bash deploy/installer.sh   # la première fois : crée le .env à remplir (étape 4)
bash deploy/installer.sh   # ensuite : installe, compile et lance au démarrage
```

Le script trouve tout seul le chemin de Node, ne remplace jamais un `.env` existant et peut être relancé après une mise à jour. Il vérifie aussi que Mosquitto et Zigbee2MQTT tournent et se lancent au démarrage. Redémarrer ensuite le Pi (`sudo reboot`) et vérifier que tout repart seul. Les étapes 2 et 6 expliquent comment faire la même chose à la main.

### 2. Installer et compiler

```bash
cd ~/goutte-gateway
npm ci
npm run build      # produit dist/
```

### 3. Créer un utilisateur MQTT pour la passerelle (si ce n'est pas déjà fait)

```bash
sudo mosquitto_passwd /etc/mosquitto/passwd gateway   # SANS -c : -c effacerait les autres comptes
sudo systemctl restart mosquitto
```

### 4. Remplir le `.env`

```bash
cp .env.example .env
nano .env
chmod 600 .env     # lisible uniquement par l'utilisateur iot
```

- `API_URL` : adresse HTTPS de l'API en ligne.
- `TERMINAL_ID` / `TERMINAL_KEY` : affichés **une seule fois** par `npm run terminal:create` lancé côté API. Si la clé est perdue, recréer un terminal.
- `MQTT_USER` / `MQTT_PASSWORD` : le compte Mosquitto de l'étape 3.
- Le reste peut garder les valeurs par défaut.

Test manuel (Ctrl+C pour arrêter) :

```bash
npm start
```

On doit voir `MQTT : connecté…`, `Zigbee2MQTT : N appareil(s) détecté(s)`, `Liste des appareils envoyée à l'API`. Une configuration incomplète est signalée au démarrage avec le nom de la variable fautive.

### 5. Activer la détection des capteurs déconnectés

Sans ce réglage, un capteur dont la pile est vide reste affiché « en ligne » avec sa dernière mesure. Dans `/opt/zigbee2mqtt/data/configuration.yaml`, ajouter ce bloc (ou compléter `availability` s'il existe déjà) :

```yaml
availability:
  enabled: true
  active:
    timeout: 10      # minutes : appareils sur secteur (prise de la pompe)
  passive:
    timeout: 1500    # minutes : capteurs à pile (25 h, valeur par défaut)
advanced:
  cache_state_send_on_startup: false   # ne pas renvoyer d'anciennes mesures au démarrage
```

Si `advanced:` existe déjà, y ajouter seulement la ligne `cache_state_send_on_startup` : ne pas créer un second bloc, ni toucher à `network_key`, `pan_id` et `ext_pan_id`.

Puis `sudo systemctl restart zigbee2mqtt`. Un capteur à pile n'est déclaré déconnecté qu'après 25 h sans message. Pour réduire ce délai, observer d'abord à quelle fréquence chaque capteur envoie ses mesures : un délai trop court l'afficherait hors ligne à tort.

### 6. Lancer au démarrage (systemd)

1. Trouver le chemin de Node (nvm l'installe dans le dossier personnel, systemd ne le trouve pas seul) :
   ```bash
   which node
   # ex. /home/iot/.nvm/versions/node/v24.13.0/bin/node
   ```
2. Si besoin, corriger la ligne `ExecStart=` de `deploy/goutte-gateway.service` avec ce chemin (et `WorkingDirectory` / `EnvironmentFile` si le dossier n'est pas `/home/iot/goutte-gateway`).
3. Installer et activer le service :
   ```bash
   sudo cp deploy/goutte-gateway.service /etc/systemd/system/
   sudo systemctl daemon-reload
   sudo systemctl enable --now goutte-gateway
   ```
4. Vérifier :
   ```bash
   systemctl status goutte-gateway
   journalctl -u goutte-gateway -f      # journal en direct, Ctrl+C pour quitter
   ```
5. Redémarrer le Pi (`sudo reboot`) et vérifier que le service repart seul.

Après une mise à jour du code : `git pull && npm ci && npm run build && sudo systemctl restart goutte-gateway`.

## Tester la coupure réseau

But : montrer que les mesures prises pendant la coupure arrivent quand même à l'API.

1. Ouvrir le journal : `journalctl -u goutte-gateway -f`.
2. Couper le réseau. Si on est connecté en SSH **par le Wi-Fi**, couper le Wi-Fi coupe aussi le SSH : utiliser cette commande qui le rallume seule après 2 min :
   ```bash
   sudo nohup sh -c 'ip link set wlan0 down; sleep 120; ip link set wlan0 up' >/dev/null 2>&1 &
   ```
   (Autre option : éteindre le point d'accès / la box, ou débrancher le câble Ethernet.)
3. Pendant la coupure, souffler sur le capteur de température ou arroser la sonde : les événements s'accumulent dans `data/queue.jsonl` (`wc -l ~/goutte-gateway/data/queue.jsonl`).
4. Au retour du réseau, se reconnecter et lire :
   ```bash
   journalctl -u goutte-gateway --since "10 min ago"
   ```
   On voit `Envoi des événements impossible (N en attente)…` puis `API de nouveau joignable : N événement(s) envoyé(s)`, et le fichier de file est vide.

La file survit aussi à un redémarrage : au lancement, le journal affiche `File : N événement(s) en attente relus`.

## Dépannage

| Symptôme dans le journal | Cause probable / solution |
|---|---|
| `Configuration invalide (fichier .env)` | Variable manquante ou vide : compléter le `.env`. |
| `API_URL doit commencer par https://` | Corriger l'URL. Pour un test avec une API locale en http, `ALLOW_INSECURE_API=true` (jamais en production). |
| `MQTT : erreur : Connection refused: Not authorized` | Mauvais `MQTT_USER` / `MQTT_PASSWORD`, ou Mosquitto pas redémarré après `mosquitto_passwd`. |
| `MQTT : erreur : ECONNREFUSED` | Mosquitto arrêté : `sudo systemctl status mosquitto`. |
| `Zigbee2MQTT : hors ligne` / aucun appareil détecté | `sudo systemctl status zigbee2mqtt`, vérifier `Z2M_BASE_TOPIC`. |
| `clé du terminal refusée (4401)` | `TERMINAL_ID` / `TERMINAL_KEY` faux ou terminal supprimé côté API. La passerelle ne réessaie que toutes les 5 min. |
| `Envoi des événements impossible… fetch failed ENOTFOUND` | Pas d'accès Internet ou `API_URL` mal orthographiée. |
| `… HTTP 401` | Clé refusée par l'API (voir ligne 4401). |
| `status=203/EXEC` dans `systemctl status` | Chemin de Node faux dans `ExecStart` : refaire `which node`. |
| Un capteur appairé n'envoie rien | Attendre la fin de l'appairage (interview) dans l'interface Z2M (port 8080) ; la passerelle le prend en compte au `bridge/devices` suivant. |

## Développement (PC)

```bash
npm install
npm test           # tests vitest : capacités, normalisation, file, commandes, config
npm run typecheck
npm run build
```

### Vraies données sans rien installer sur le Pi (temporaire)

`npm run pont` relie la passerelle, lancée sur le PC, au vrai Zigbee2MQTT par la connexion de son interface web (port 8080). `scripts/demarrer-reel.ps1`, à la racine du projet, lance l'API, le pont, la passerelle et Expo. Le PC, le téléphone et le Pi doivent être sur le même Wi-Fi.

Les anciennes valeurs en mémoire dans Zigbee2MQTT sont ignorées : un capteur affiche « N/A » jusqu'à sa prochaine vraie mesure. L'adresse du Pi se change avec `Z2M_URL` et le jeton de l'interface avec `Z2M_TOKEN`.

**Attention** : l'arrêt de secours tourne alors sur le PC. Si le PC s'éteint, se met en veille ou perd le Wi-Fi, la pompe ne sera pas coupée. Ce mode est réservé aux tests sous surveillance : la version finale tourne sur le Pi.

### Sans Raspberry : le faux Raspberry

`npm run simulate` lance un broker MQTT local (127.0.0.1:1883) et un Zigbee2MQTT simulé : prise de la pompe, sonde d'humidité du sol et capteur d'air. La vraie passerelle s'y connecte comme sur le Pi.

1. Lancer l'API en local et créer un compte et un terminal (voir `apps/api/README.md`).
2. Créer `.env` avec `API_URL=http://localhost:3000`, `ALLOW_INSECURE_API=true`, le `TERMINAL_ID` et la `TERMINAL_KEY` obtenus, et n'importe quelle valeur pour `MQTT_USER` et `MQTT_PASSWORD` (le broker simulé ne les vérifie pas).
3. Dans deux terminaux : `npm run simulate`, puis `npm run build && npm start`.

Dans le simulateur, taper une lettre puis Entrée : `s` déconnecte ou reconnecte la sonde de sol, `d` assèche le sol, `v` vide ou remplit la réserve d'eau, `q` quitte. L'appairage (`permit_join`) ajoute un capteur inconnu.

## Usage de l'IA

Code, tests et documentation générés avec l'assistance de Claude (Claude Code, Anthropic), à partir des exigences du sujet et des choix du projet, puis relus et testés. L'auteur reste responsable du code et doit pouvoir l'expliquer et le modifier.
