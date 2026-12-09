#!/bin/bash
# T06/T44: 0.4.0 → 1.0 → rollback → 0.4.0 pod tym samym adresem (ta sama baza w przeglądarce).
export PATH=/usr/local/bin:$PATH
OLD=${OLD:-/tmp/alter040}; NEW=${NEW:-/home/claude/alter-ai}; T=$(dirname "$0")
serve() { pkill -f "vite preview --port 4180" ; sleep 1; (cd "$1" && nohup npx vite preview --port 4180 --strictPort --bypass-lock > /tmp/upg.log 2>&1 &); for i in $(seq 1 30); do sleep 1; curl -s -o /dev/null http://localhost:4180/ && break; done; sleep 1; }
rm -rf /tmp/alter-upgrade-profile
serve "$OLD"; python3 "$T/upgrade.py" old-create
serve "$NEW"; python3 "$T/upgrade.py" new-check
rm -rf /tmp/alter-upgrade-profile  # odinstalowanie nowej wersji
serve "$OLD"; python3 "$T/upgrade.py" old-after-rollback
pkill -f "vite preview --port 4180"
