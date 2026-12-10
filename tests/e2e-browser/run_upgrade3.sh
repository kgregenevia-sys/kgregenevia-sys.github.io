#!/bin/bash
# rc.2 → rc.3 → powrót do rc.2, na zasobach wyjętych z podpisanych APK (ten sam adres i profil przeglądarki).
export PATH=/usr/local/bin:$PATH
OUT=${OUT:-/home/claude/out}; T=$(cd "$(dirname "$0")" && pwd); ROOT=$(cd "$T/../.." && pwd)
for v in 1.0.0-rc.2 1.0.0-rc.3; do rm -rf "/tmp/apk-$v"; mkdir -p "/tmp/apk-$v"; (cd "/tmp/apk-$v" && unzip -q "$OUT/ALTER-AI-$v.apk" 'assets/public/*'); done
serve() { pkill -f "vite preview --port 4180"; sleep 1; (cd "$ROOT" && nohup npx vite preview --port 4180 --strictPort --bypass-lock --outDir "$1" > /tmp/upg3.log 2>&1 &); for i in $(seq 1 30); do sleep 1; curl -s -o /dev/null http://localhost:4180/ && break; done; sleep 1; }
rm -rf /tmp/alter-upgrade3-profile
serve /tmp/apk-1.0.0-rc.2/assets/public; python3 "$T/upgrade3.py" rc2-create
serve /tmp/apk-1.0.0-rc.3/assets/public; python3 "$T/upgrade3.py" rc3-check
rm -rf /tmp/alter-upgrade3-profile  # Android: starszej wersji nie zainstalujesz na nowszą → odinstalowanie
serve /tmp/apk-1.0.0-rc.2/assets/public; python3 "$T/upgrade3.py" rc2-after-rollback
pkill -f "vite preview --port 4180"
