#!/bin/bash
# Puts a backup from the dashboard on this server, while it has no accounts:  ./load-backup.sh my.bcbackup
set -euo pipefail
F=$(realpath "${1:?Which file? For example: ./load-backup.sh my.bcbackup}"); cd "$(dirname "$0")"
read -rsp "Password of your founder account when you made the backup: " BACKUP_PASSWORD; echo; export BACKUP_PASSWORD
docker compose -f compose.yml stop app >/dev/null
docker compose -f compose.yml run --rm -T -e BACKUP_PASSWORD -v "$F:/in.bcbackup:ro" --user root app sh -c 'node server/restore.js /in.bcbackup; r=$?; chown -R node:node /data; exit $r' || r=$?
docker compose -f compose.yml start app >/dev/null; exit ${r:-0}
