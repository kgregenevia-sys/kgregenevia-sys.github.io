#!/usr/bin/env bash
# Test serwera głosu (prawdziwy XTTS-v2): restart z brakującą próbką z manifestu, autoryzacja, potwierdzenie usunięcia,
# następnie pełny test aplikacji v16 (panel, test języka, wideo z klonem głosu, usuwanie próbek).
# Wymaga: VENV (python z TTS), XTTS_DIR (model), SAMPLE (prywatny plik .wav — poza repozytorium).
set -euo pipefail
: "${VENV:?}" "${XTTS_DIR:?}" "${SAMPLE:?}"
ROOT=$(cd "$(dirname "$0")/.." && pwd); D=$(mktemp -d); TOKEN=testtoken123; cd "$ROOT/server/voice"
start() { (ALTER_TOKEN=$TOKEN VOICE_DIR=$D XTTS_DIR=$XTTS_DIR nohup "$VENV/bin/python" -m uvicorn app:app --host 127.0.0.1 --port 7860 > /tmp/voice.log 2>&1 &); for i in $(seq 1 150); do sleep 2; curl -s -H "X-Alter-Token: $TOKEN" http://127.0.0.1:7860/health | grep -q '"version"' && return; done; echo "serwer nie wstał"; exit 1; }
stop() { pkill -f "uvicorn app:app --host 127.0.0.1 --port 7860" || true; sleep 2; }
cp "$SAMPLE" "$D/clean_0000.wav"; cp "$SAMPLE" "$D/clean_0001.wav"
python3 -c "import json,hashlib,sys; d=sys.argv[1]; json.dump({'samples':[{'file':f,'seconds':0,'added_at':'x','sha256':hashlib.sha256(open(d+'/'+f,'rb').read()).hexdigest()} for f in ['clean_0000.wav','clean_0001.wav']]},open(d+'/manifest.json','w'))" "$D"
rm "$D/clean_0001.wav"; start
H=$(curl -s -H "X-Alter-Token: $TOKEN" http://127.0.0.1:7860/health)
echo "$H" | python3 -c "import json,sys; d=json.load(sys.stdin); ok=d['missing_samples']==['clean_0001.wav'] and any('brakuje 1' in w for w in d['warnings']); print(('PASS' if ok else 'FAIL'),'restart: brakująca próbka zgłoszona')"
[ "$(curl -s -o /dev/null -w '%{http_code}' -X POST http://127.0.0.1:7860/tts -H 'content-type: application/json' -d '{"text":"x"}')" = 401 ] && echo "PASS bez tokenu: 401" || echo "FAIL bez tokenu"
[ "$(curl -s -o /dev/null -w '%{http_code}' -X DELETE -H "X-Alter-Token: $TOKEN" http://127.0.0.1:7860/voice)" = 400 ] && echo "PASS usunięcie wymaga potwierdzenia" || echo "FAIL potwierdzenie"
# tryby głosu: ten sam tekst, różne style → różne tempo (rzeczywista synteza)
SENT="Dzień dobry Lothar, przesyłam ofertę na dostawę perfum w przyszłym tygodniu i proszę o potwierdzenie terminu."
for s in spokojny dynamiczny stanowczy; do
  curl -s -D "$D/h_$s" -o "$D/o_$s.wav" -X POST http://127.0.0.1:7860/tts -H "X-Alter-Token: $TOKEN" -H 'content-type: application/json' \
    -d "{\"text\":\"$SENT\",\"language\":\"pl\",\"style\":\"$s\"}"
  echo "styl $s: $(grep -i '^x-audio-seconds' "$D/h_$s" | tr -d '\r' | cut -d' ' -f2) s, synteza $(grep -i '^x-synth-ms' "$D/h_$s" | tr -d '\r' | cut -d' ' -f2) ms, nagłówek $(grep -i '^x-voice-style' "$D/h_$s" | tr -d '\r' | cut -d' ' -f2)"
done
python3 - "$D" <<'PY'
import sys,re
d=sys.argv[1]; sec=lambda s: float(re.search(r"x-audio-seconds: ([\d.]+)", open(f"{d}/h_{s}").read(), re.I).group(1))
a,b=sec("spokojny"),sec("dynamiczny"); hdr=all(re.search(rf"x-voice-style: {s}", open(f"{d}/h_{s}").read(), re.I) for s in ["spokojny","dynamiczny","stanowczy"])
print(("PASS" if a>b and hdr else "FAIL"), f"tryby głosu: spokojny {a:.2f} s > dynamiczny {b:.2f} s ({(a/b-1)*100:.0f}% dłużej), styl potwierdzony w nagłówku")
PY
python3 "$ROOT/tests/e2e-browser/v04.py" || true
python3 "$ROOT/tests/e2e-browser/v16.py" || true
stop; rm -rf "$D"
