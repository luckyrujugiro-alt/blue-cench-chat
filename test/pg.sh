#!/bin/bash
# A throw-away PostgreSQL server on port 5544 for the tests. Prints its address.
B=/usr/lib/postgresql/$(ls /usr/lib/postgresql | sort -n | tail -1)/bin; D=$(mktemp -d /tmp/pg-XXXXXX); chown postgres "$D"; run() { runuser -u postgres -- "$@"; }
run "$B/initdb" -D "$D/d" -A trust -U bc >/dev/null; run "$B/pg_ctl" -D "$D/d" -o "-p 5544 -k $D -c listen_addresses=127.0.0.1" -l "$D/log" -w start >/dev/null; run "$B/createdb" -h 127.0.0.1 -p 5544 -U bc bluecench
echo "$D" > /tmp/pg-test.dir; echo postgres://bc@127.0.0.1:5544/bluecench
