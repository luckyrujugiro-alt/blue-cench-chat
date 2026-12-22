#!/bin/bash
# Fresh test server on 3111. Extra settings can be given as VAR=value arguments.
cd "$(dirname "$0")/.."
P=${TPORT:-3111}; D=/tmp/bc-data-$P
[ -f /tmp/bc-$P.pid ] && kill "$(cat /tmp/bc-$P.pid)" 2>/dev/null && sleep 0.7
[ -z "$KEEP" ] && rm -rf "$D"
env SCRYPT_N=1024 NO_LIMITS=1 HTTPS=0 HOST=127.0.0.1 PORT=$P DATA_DIR=$D STUN_URLS= "$@" nohup node server/index.js > /tmp/bc-$P.log 2>&1 &
echo $! > /tmp/bc-$P.pid
for i in $(seq 60); do curl -sf http://127.0.0.1:$P/health >/dev/null && exit 0; sleep 0.2; done
echo "server did not start"; tail -20 /tmp/bc-$P.log; exit 1
