#!/bin/bash
# Gets the newest Blue Cench from GitHub. Makes a backup first, and goes back if the new one does not start.
set -euo pipefail
cd "$(dirname "$0")"; ./backup.sh; OLD=$(git rev-parse HEAD); docker tag bluecench-app bluecench-app:before
git pull --ff-only; docker compose -f compose.yml up -d --build --remove-orphans
for i in $(seq 60); do docker compose -f compose.yml exec -T app node -e "fetch('http://127.0.0.1:3000/health').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))" 2>/dev/null && { docker image prune -f >/dev/null; echo "Updated to $(git log -1 --format=%s)"; exit 0; }; sleep 2; done
echo "The new version did not start. Going back." >&2; docker compose -f compose.yml logs --tail 30 app >&2; docker tag bluecench-app:before bluecench-app; docker compose -f compose.yml up -d --no-build app; git reset -q --keep "$OLD"; exit 1
