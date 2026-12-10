#!/bin/bash
# rc.3 → rc.4 na zasobach z obu podpisanych APK (ten sam adres i profil przeglądarki). Schemat danych bez zmian (3).
export PATH=/usr/local/bin:$PATH
OUT=${OUT:-/home/claude/out}; T=$(cd "$(dirname "$0")" && pwd); ROOT=$(cd "$T/../.." && pwd)
NEW_COMMIT=$(unzip -p "$OUT/ALTER-AI-1.0.0-rc.4.apk" assets/public/build-info.json | python3 -c "import json,sys; print(json.load(sys.stdin)['commit'][:7])")
for v in 1.0.0-rc.3 1.0.0-rc.4; do rm -rf "/tmp/apk-$v"; mkdir -p "/tmp/apk-$v"; (cd "/tmp/apk-$v" && unzip -q "$OUT/ALTER-AI-$v.apk" 'assets/public/*'); done
serve() { pkill -f "vite preview --port 4180"; sleep 1; (cd "$ROOT" && nohup npx vite preview --port 4180 --strictPort --bypass-lock --outDir "$1" > /tmp/upg4.log 2>&1 &); for i in $(seq 1 30); do sleep 1; curl -s -o /dev/null http://localhost:4180/ && break; done; sleep 1; }
export PROFILE=/tmp/alter-upgrade4-profile; rm -rf $PROFILE
serve /tmp/apk-1.0.0-rc.3/assets/public; OLD_VER=rc.3 python3 "$T/upgrade3.py" rc2-create
serve /tmp/apk-1.0.0-rc.4/assets/public; OLD_VER=rc.3 NEW_VER=1.0.0-rc.4 NEW_COMMIT=$NEW_COMMIT MIGRATION=0 python3 "$T/upgrade3.py" rc3-check
pkill -f "vite preview --port 4180"; rm -rf $PROFILE /tmp/apk-1.0.0-rc.3 /tmp/apk-1.0.0-rc.4
