#!/bin/bash
# A copy of the database and the media, kept for 14 days. Also download a backup to your own computer now and then: Dashboard, Server.
set -euo pipefail
cd "$(dirname "$0")"; D=/var/backups/bluecench; T=$(date +%F); mkdir -p "$D/media"; chmod 700 "$D"
docker compose -f compose.yml exec -T db pg_dump -U bluecench -Fc bluecench > "$D/db-$T.part" && mv "$D/db-$T.part" "$D/db-$T.dump"
docker compose -f compose.yml exec -T app tar -C /data -cf - media | tar -C "$D" -xf - --skip-old-files
find "$D" -maxdepth 1 -name 'db-*.dump' -mtime +14 -delete
# media that was deleted in the app leaves the copy after 14 days
docker compose -f compose.yml exec -T app sh -c 'cd /data/media && find . -type f' | sort > "$D/now.txt"; (cd "$D/media" && find . -type f -mtime +14 | sort | comm -23 - "$D/now.txt" | xargs -r -d '\n' rm -f --)
echo "$(date -Is) backup ready: $(du -sh "$D" | cut -f1)"
