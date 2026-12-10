#!/usr/bin/env bash
# Test serwera głosu (prawdziwy XTTS-v2): restart z brakującą próbką z manifestu, autoryzacja, potwierdzenie usunięcia,
# następnie pełny test aplikacji v16 (panel, test języka, wideo z klonem głosu, usuwanie próbek).
# Wymaga: VENV (python z TTS), XTTS_DIR (model), SAMPLE (prywatny plik .wav — poza repozytorium).
set -euo pipefail
: "${VENV:?}" "${XTTS_DIR:?}" "${SAMPLE:?}"
D=$(mktemp -d); TOKEN=testtoken123; cd "$(dirname "$0")/../server/voice"
start() { (ALTER_TOKEN=$TOKEN VOICE_DIR=$D XTTS_DIR=$XTTS_DIR nohup "$VENV/bin/python" -m uvicorn app:app --host 127.0.0.1 --port 7860 > /tmp/voice.log 2>&1 &); for i in $(seq 1 150); do sleep 2; curl -s -H "X-Alter-Token: $TOKEN" http://127.0.0.1:7860/health | grep -q '"version"' && return; done; echo "serwer nie wstał"; exit 1; }
stop() { pkill -f "uvicorn app:app --host 127.0.0.1 --port 7860" || true; sleep 2; }
cp "$SAMPLE" "$D/clean_0000.wav"; cp "$SAMPLE" "$D/clean_0001.wav"
python3 -c "import json,hashlib,sys; d=sys.argv[1]; json.dump({'samples':[{'file':f,'seconds':0,'added_at':'x','sha256':hashlib.sha256(open(d+'/'+f,'rb').read()).hexdigest()} for f in ['clean_0000.wav','clean_0001.wav']]},open(d+'/manifest.json','w'))" "$D"
rm "$D/clean_0001.wav"; start
H=$(curl -s -H "X-Alter-Token: $TOKEN" http://127.0.0.1:7860/health)
echo "$H" | python3 -c "import json,sys; d=json.load(sys.stdin); ok=d['missing_samples']==['clean_0001.wav'] and any('brakuje 1' in w for w in d['warnings']); print(('PASS' if ok else 'FAIL'),'restart: brakująca próbka zgłoszona')"
[ "$(curl -s -o /dev/null -w '%{http_code}' -X POST http://127.0.0.1:7860/tts -H 'content-type: application/json' -d '{"text":"x"}')" = 401 ] && echo "PASS bez tokenu: 401" || echo "FAIL bez tokenu"
[ "$(curl -s -o /dev/null -w '%{http_code}' -X DELETE -H "X-Alter-Token: $TOKEN" http://127.0.0.1:7860/voice)" = 400 ] && echo "PASS usunięcie wymaga potwierdzenia" || echo "FAIL potwierdzenie"
python3 "$(dirname "$0")/../../tests/e2e-browser/v16.py" || true
stop; rm -rf "$D"
