#!/usr/bin/env bash
# Installe (ou met à jour) la passerelle sur le Raspberry et la lance à chaque démarrage.
# À lancer SUR LE PI, en tant qu'utilisateur iot (sans sudo) :  bash deploy/installer.sh
# Ne modifie jamais un .env existant et n'affiche aucun secret.
set -euo pipefail

cd "$(dirname "$(readlink -f "$0")")/.."
FOLDER=$(pwd)

if [ "$(id -u)" -eq 0 ]; then
  echo "Lancez ce script sans sudo : il demandera le mot de passe quand il en aura besoin."
  exit 1
fi

# Node installé avec nvm : il n'est pas toujours disponible dans un script.
export NVM_DIR="${NVM_DIR:-$HOME/.nvm}"
if ! command -v node >/dev/null && [ -s "$NVM_DIR/nvm.sh" ]; then
  # shellcheck disable=SC1091
  . "$NVM_DIR/nvm.sh"
fi
if ! command -v node >/dev/null || [ "$(node -p 'process.versions.node.split(".")[0]')" -lt 24 ]; then
  echo "Node.js 24 ou plus est nécessaire : nvm install 24"
  exit 1
fi
NODE=$(readlink -f "$(command -v node)")
echo "Node : $NODE ($(node -v))"

if [ ! -f .env ]; then
  (umask 077 && cp .env.example .env)
  echo "Fichier créé : $FOLDER/.env"
  echo "Remplissez-le (nano .env), puis relancez ce script."
  exit 1
fi
chmod 600 .env
for name in API_URL TERMINAL_ID TERMINAL_KEY MQTT_USER MQTT_PASSWORD; do
  if ! grep -qE "^$name=.+" .env; then
    echo "Valeur manquante dans .env : $name"
    exit 1
  fi
done
if grep -q "^API_URL=.*exemple" .env; then
  echo "Remplacez l'adresse d'exemple de API_URL dans .env."
  exit 1
fi

npm ci --no-audit --no-fund
npm run build

# Le service reprend le bon utilisateur, le bon dossier et le bon chemin de Node.
SERVICE=$(mktemp)
trap 'rm -f "$SERVICE"' EXIT
sed -e "s|^User=.*|User=$(id -un)|" \
  -e "s|^WorkingDirectory=.*|WorkingDirectory=$FOLDER|" \
  -e "s|^EnvironmentFile=.*|EnvironmentFile=$FOLDER/.env|" \
  -e "s|^ExecStart=.*|ExecStart=$NODE dist/index.js|" \
  deploy/goutte-gateway.service > "$SERVICE"
sudo install -m 644 "$SERVICE" /etc/systemd/system/goutte-gateway.service
sudo systemctl daemon-reload
sudo systemctl enable goutte-gateway
sudo systemctl restart goutte-gateway

sleep 5
echo
for service in mosquitto zigbee2mqtt goutte-gateway; do
  printf '%-16s %-10s au démarrage : %s\n' "$service" \
    "$(systemctl is-active "$service" || true)" "$(systemctl is-enabled "$service" 2>/dev/null || true)"
done
echo
sudo journalctl -u goutte-gateway -n 15 --no-pager
echo
if systemctl is-active --quiet goutte-gateway; then
  echo "Passerelle lancée. Vérifiez ci-dessus : MQTT connecté et liste des appareils envoyée à l'API."
else
  echo "La passerelle n'a pas démarré : lisez les messages ci-dessus."
  exit 1
fi
