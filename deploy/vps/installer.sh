#!/usr/bin/env bash
# Lancé SUR LE VPS par scripts/deployer-vps.ps1. N'agit que sur ce projet.
# « --construire » : prépare les images sans rien démarrer.
set -euo pipefail
cd "$(dirname "$(readlink -f "$0")")"

if [ ! -f api.env ]; then
  (umask 077 && printf 'JWT_SECRET=%s\nGARDEN_LAT=\nGARDEN_LON=\n' "$(head -c 48 /dev/urandom | base64 -w0)" > api.env)
  echo "Fichier api.env créé avec un nouveau secret (non affiché)."
fi
chmod 600 api.env
chmod 700 . # l'extraction de l'archive change les droits du dossier

docker network inspect coolify > /dev/null # doit déjà exister : on ne le crée jamais
docker compose build --quiet
if [ "${1:-}" = "--construire" ]; then
  echo "Images prêtes, rien n'a été démarré."
  exit 0
fi
docker compose up -d --wait --wait-timeout 120
docker compose ps --format '{{.Service}} : {{.Status}}'
