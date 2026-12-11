#!/usr/bin/env bash
# ALTER AI — kontrolowana kompilacja podpisanego APK (ORDER 002, sekcja 18).
# Każdy krok przerywa skrypt przy błędzie; na końcu APK jest rozpakowywany i sprawdzany,
# zamiast zakładać, że Gradle zbudował to, co powinien.
# Użycie: ALTER_KEYSTORE_PROPS=/ścieżka/keystore.properties scripts/build-apk.sh [katalog_wyjściowy]
set -euo pipefail
export PATH=/usr/local/bin:$PATH
ROOT=$(cd "$(dirname "$0")/.." && pwd); cd "$ROOT"
OUT=${1:-/home/claude/out}; mkdir -p "$OUT"
LOG=$(mktemp -d)/build; mkdir -p "$LOG"
SDK=${ANDROID_HOME:-/opt/android-sdk}; BT=$(ls -d "$SDK"/build-tools/* | sort -V | tail -1)
export ANDROID_HOME="$SDK" # czysta kopia (np. odtworzona z archiwum) nie ma android/local.properties
EXPECTED_CERT=${ALTER_CERT_SHA256:-ac0373f2908611df52314983266e662ea08df5db366758d74272fedff0dddebc}
fail() { echo "BŁĄD KOMPILACJI: $*" >&2; exit 1; }
ok() { echo "OK  $*"; }
trap 'echo "BŁĄD KOMPILACJI: polecenie w linii $LINENO zakończone kodem $?" >&2' ERR

# 1. Środowisko — przyczyna identycznego SHA w rc.2: cap sync uruchomiony starszym Node bez sprawdzenia kodu wyjścia.
NODE_MAJOR=$(node -p 'process.versions.node.split(".")[0]')
[ "$NODE_MAJOR" -ge 24 ] || fail "Node $(node -v) — Capacitor CLI wymaga Node ≥ 24 (ustaw PATH)."
ok "Node $(node -v)"
[ -n "${ALTER_KEYSTORE_PROPS:-}" ] && [ -f "$ALTER_KEYSTORE_PROPS" ] || fail "brak ALTER_KEYSTORE_PROPS (plik podpisu poza repozytorium)."

# 2. Spójność wersji w czterech miejscach
VERSION=$(node -p 'require("./package.json").version')
grep -q "APP_VERSION = '$VERSION'" src/core.js || fail "src/core.js APP_VERSION ≠ $VERSION"
grep -q "versionName \"$VERSION\"" android/app/build.gradle || fail "build.gradle versionName ≠ $VERSION"
VCODE=$(sed -n 's/.*versionCode \([0-9]*\).*/\1/p' android/app/build.gradle)
ok "wersja $VERSION (versionCode $VCODE)"

# 3. Czyste drzewo — commit w APK musi odpowiadać kodowi
if [ -n "$(git status --porcelain)" ] && [ "${ALLOW_DIRTY:-0}" != 1 ]; then fail "niezatwierdzone zmiany w repozytorium (commit przed kompilacją)."; fi
COMMIT=$(git rev-parse HEAD); ok "commit $COMMIT"

# 4. Czysta kompilacja web
rm -rf dist
npm run build > "$LOG/vite.log" 2>&1 || { tail -30 "$LOG/vite.log"; fail "vite build"; }
node -e '
const fs=require("fs"),c=require("crypto");
const files=fs.readdirSync("dist/assets").filter(f=>f.endsWith(".js")).sort();
const h=c.createHash("sha256"); for(const f of files) h.update(fs.readFileSync("dist/assets/"+f));
fs.writeFileSync("dist/build-info.json", JSON.stringify({app:"ALTER AI",version:process.argv[1],versionCode:+process.argv[2],commit:process.argv[3],built_at:new Date().toISOString(),bundle_sha256:h.digest("hex")},null,1));
' "$VERSION" "$VCODE" "$COMMIT"
grep -q "$VERSION" dist/assets/*.js || fail "zbudowany pakiet nie zawiera wersji $VERSION"
[ -f dist/pdfjs/pdf.worker.min.js ] || fail "brak workera pdf.js w dist"
ok "dist zbudowany ($(du -sh dist | cut -f1))"

# 5. Synchronizacja zasobów do projektu Android (stare zasoby usuwane, kod wyjścia sprawdzany)
rm -rf android/app/src/main/assets/public
npx cap sync android > "$LOG/cap.log" 2>&1 || { tail -30 "$LOG/cap.log"; fail "npx cap sync"; }
A=android/app/src/main/assets/public
( cd dist && find . -type f ) | while read -r f; do cmp -s "dist/$f" "$A/$f" || fail "zasób $f nie zgadza się po synchronizacji"; done
ok "zasoby Android = dist ($(cd dist && find . -type f | wc -l) plików)"

# 6. Czysta kompilacja Gradle
( cd android && ./gradlew clean assembleRelease --console=plain > "$LOG/gradle.log" 2>&1 ) || { tail -40 "$LOG/gradle.log"; fail "gradle assembleRelease"; }
( cd android && ./gradlew --stop > /dev/null 2>&1 ) || true
APK=android/app/build/outputs/apk/release/app-release.apk; [ -f "$APK" ] || fail "brak APK"
ok "gradle assembleRelease"

# 7. Weryfikacja APK
X=$(mktemp -d); unzip -q "$APK" -d "$X"
CERT=$("$BT/apksigner" verify --print-certs "$APK" | sed -n 's/.*certificate SHA-256 digest: //p' | head -1)
[ "$CERT" = "$EXPECTED_CERT" ] || fail "certyfikat podpisu $CERT ≠ oczekiwany"
ok "podpis: certyfikat SHA-256 $CERT (ten sam co poprzednie wydania → aktualizacja bez odinstalowania)"
BADGE_ALL=$("$BT/aapt2" dump badging "$APK"); BADGE=${BADGE_ALL%%$'\n'*}
echo "$BADGE" | grep -q "versionCode='$VCODE'" && echo "$BADGE" | grep -q "versionName='$VERSION'" || fail "manifest APK: $BADGE"
ok "manifest APK: versionCode $VCODE, versionName $VERSION"
node -e 'const b=require(process.argv[1]); if(b.version!==process.argv[2]||b.commit!==process.argv[3]) process.exit(1)' "$X/assets/public/build-info.json" "$VERSION" "$COMMIT" || fail "build-info w APK nie odpowiada kompilacji"
cmp -s "$X/assets/public/build-info.json" dist/build-info.json || fail "build-info w APK ≠ dist (stare zasoby)"
ok "build-info w APK: $VERSION @ ${COMMIT:0:7}"
for m in "Infrastruktura (chmura)" "Kreator chmury" "Skaner na żywo" "Fragmenty wypowiedzi" "encode/aac" "generateIdToken" "Laboratorium mózgu" "Fabryka reprezentacji" "Centrum kosztów" "Naucz się z materiałów" "Centrum rozmów" "Mój głos" "Cykl sprzedaży" "Przetłumacz treść na wybrany język" "dzienny limit darmowej puli" "Centrum korespondencji" "Współpraca agentów" "Skanery i profil" "Tłumacz rozmowy na żywo" "Kursy i quizy" "Czeka na Ciebie" "$VERSION"; do
  grep -rqF "$m" "$X/assets/public/assets/" || fail "brak w APK: $m"
done
[ -f "$X/assets/public/pdfjs/pdf.worker.min.js" ] || fail "brak workera pdf.js w APK"
cmp -s "$X/assets/public/skaner/index.html" tools/skaner/index.html || fail "Skaner Stwórcy w APK ≠ tools/skaner"
ok "funkcje rc.3 obecne w APK (laboratorium, fabryka, koszty, nauka, centrum rozmów, głos, sprzedaż, pdf.js)"

# 8. Brak sekretów i prywatnych materiałów
PW=$(sed -n 's/^storePassword=//p' "$ALTER_KEYSTORE_PROPS")
if grep -rIaE 'AIza[0-9A-Za-z_-]{35}|AQ\.[A-Za-z0-9_-]{30,}|sk-[A-Za-z0-9]{32,}|ghp_[A-Za-z0-9]{30,}|BEGIN (RSA |EC )?PRIVATE KEY|testtoken123' "$X" > "$LOG/secrets.txt"; then head "$LOG/secrets.txt"; fail "w APK znaleziono wzorzec sekretu"; fi
[ -n "$PW" ] && grep -rqaF "$PW" "$X" && fail "hasło keystore w APK"
PRIV=$(find "$X" -type f \( -iname '*.wav' -o -iname '*.webm' -o -iname '*.mp4' -o -iname '*.y4m' -o -iname '*michal*' -o -iname '*portret*' -o -iname '*.keystore' -o -iname '*.jks' -o -iname 'keystore.properties' \) | sed "s|$X/||")
[ -z "$PRIV" ] || fail "prywatne pliki w APK: $PRIV"
ok "brak kluczy API, tokenów, hasła podpisu, nagrań głosu/wideo i zdjęć właściciela"

# 9. Wynik
SHA=$(sha256sum "$APK" | cut -d' ' -f1)
for prev in "$OUT"/ALTER-AI-*.apk; do [ -f "$prev" ] || continue; [ "$(basename "$prev")" = "ALTER-AI-$VERSION.apk" ] && continue
  [ "$(sha256sum "$prev" | cut -d' ' -f1)" != "$SHA" ] || fail "SHA-256 identyczne z $(basename "$prev") — kompilacja nie zawiera zmian"; done
cp "$APK" "$OUT/ALTER-AI-$VERSION.apk"; echo "$SHA  ALTER-AI-$VERSION.apk" > "$OUT/ALTER-AI-$VERSION.apk.sha256"
cp "$X/assets/public/build-info.json" "$OUT/ALTER-AI-$VERSION.build-info.json"
rm -rf "$X"
ok "SHA-256 $SHA (różne od wszystkich poprzednich APK)"
echo "APK: $OUT/ALTER-AI-$VERSION.apk ($(du -h "$OUT/ALTER-AI-$VERSION.apk" | cut -f1))"
