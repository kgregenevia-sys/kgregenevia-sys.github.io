# ALTER AI — stan produkcyjny (trwały punkt wznowienia)

**Wersja:** 1.0.0-rc.3 (Release Candidate) · **schemat danych:** 3 · **rdzeń API:** 1.0 · **tag:** `v1.0.0-rc.3`
**Etap:** DEVELOPMENT ORDER 002 — etap C+ (rozwój mózgu, autonomii i komunikacji) — ZAKOŃCZONY, czeka na testy na telefonie
**APK:** `ALTER-AI-1.0.0-rc.3.apk` · versionCode 8 · commit kodu `7194028` · SHA-256 `b181182f9c731ff77149789c0be354d113543d96fa2128a2ec4ed9d0969123c2`
**Punkt przywracania:** tag `rp-rc2-przed-order-002` (= `v1.0.0-rc.2`) + APK 1.0.0-rc.2 + `backup/alter-ai-v1.0.0-rc.2.bundle`.
Punkty pośrednie rc.3: `rp-rc3-p1`, `rp-rc3-p2`, `rp-rc3-p34`, `rp-rc3-p56`, `rp-rc3-p78`, `rp-rc3-p911`, `rp-rc3-p12`.

## Rejestr modułów
`MODULE_REGISTRY.md`: pierwotne kryteria **108/137 (78,8%)** (rc.2: 94/137); rozszerzenia ORDER 002 **60/71**; razem **168/208 (80,8%)**.
PRZETESTOWANE: 02 Mapa mózgu, 03 Tożsamość, 06 Pamięć, 12 Biznes. ODEBRANE: 0.

## Ostatnie bramki (2026-12-10, zasoby z APK rc.3)
npm test 118/118 (w tym bezpieczeństwo 17/17) · integracyjne 166/166 · serwer głosu XTTS 4/4 + v04 21/21 + v16 14/14 ·
aktualizacja rc.2 → rc.3 → powrót 18/18 · ui_audit 74 widoki / 0 problemów · build-apk 9/9 kontroli · skan sekretów APK: 0.

## Następny etap (D) — propozycja
1. Walidacja z prawdziwym modelem (po wpisaniu klucza Gemini): laboratorium, odczyt zdjęć i skanów, transkrypcja nagrań,
   jakość negocjacji, deklaracja języków dopiero po teście.
2. Android Keystore + odblokowanie biometrią (moduł natywny) — zamyka E68 i kryterium 20.
3. Komunikacja agent–agent przez kartę sterowania (11), podsumowanie tygodnia (17), wiele wizytówek (15).
4. Integracje — tylko po Twojej decyzji i z Twoimi dostępami (Gmail/Kalendarz, AUREU, WhatsApp Business).

## Otwarte (wymagają właściciela lub sprzętu)
1. Testy na telefonie: `TESTY-TELEFON.md`, sekcja R (rc.3) + T01, T08.
2. Klucz Gemini wpisany w aplikacji (https://aistudio.google.com/apikey).
3. Stały serwer głosu na Twoim komputerze (`server/voice/start-voice-windows.ps1` lub `docker-compose.yml`).
4. iOS: kompilacja wymaga macOS. Wizytówka publiczna — decyzja o wdrożeniu.

## Wznowienie pracy
`git checkout v1.0.0-rc.3` → `npm ci` → `npm test` →
`ALTER_KEYSTORE_PROPS=… scripts/build-apk.sh` (kompilacja kontrolowana, patrz `BUILD_CONTROL.md`) →
serwer na zasobach z APK: `npx vite preview --port 4173 --outDir <apk>/assets/public` → `python3 tests/e2e-browser/v1{0..7}.py` →
`tests/e2e-browser/run_upgrade3.sh` → serwer głosu: `VENV=… XTTS_DIR=… SAMPLE=<prywatny .wav> tests/voice_server_test.sh`.
Testy kamery: `ALTER_FAKECAM=<prywatny .y4m>`. Prywatne nagrania, zdjęcia i próbki głosu — wyłącznie poza repozytorium.
