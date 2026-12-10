# ALTER AI — stan produkcyjny (trwały punkt wznowienia)

**Wersja:** 1.0.0-rc.4 (Release Candidate) · **schemat danych:** 3 · **rdzeń API:** 1.0 · **tag:** `v1.0.0-rc.4`
**Etap:** D (część 1) — walidacja z prawdziwym modelem Gemini — ZAKOŃCZONA, czeka na testy na telefonie
**APK:** `ALTER-AI-1.0.0-rc.4.apk` · versionCode 9 · commit kodu `4a3acb3` · SHA-256 `46efea3a19c2490f8f86887263e3c208d721ea87863ea15e3f6d19ab2fb45996`
**Punkt przywracania:** `v1.0.0-rc.3` + APK 1.0.0-rc.3 + `backup/alter-ai-v1.0.0-rc.3.bundle` (wcześniej: `rp-rc2-przed-order-002`).
Punkty pośrednie rc.3: `rp-rc3-p1`, `rp-rc3-p2`, `rp-rc3-p34`, `rp-rc3-p56`, `rp-rc3-p78`, `rp-rc3-p911`, `rp-rc3-p12`.

## Rejestr modułów
`MODULE_REGISTRY.md`: pierwotne kryteria **114/137 (83,2%)** (rc.3: 108); rozszerzenia ORDER 002 **65/71**; razem **179/208 (86,1%)**.
PRZETESTOWANE: 02 Mapa mózgu, 03 Tożsamość, 05 Nauka, 06 Pamięć, 12 Biznes, 14 Wideo, 16 Silnik AI. ODEBRANE: 0.

## Ostatnie bramki (2026-12-10, zasoby z APK rc.4)
npm test 133/133 · integracyjne 173/173 · prawdziwy Gemini: R0–R9 ✓, negocjacje 6/6, języki 17/17 ·
aktualizacja rc.3 → rc.4 13/13 · ui_audit 74 widoki / 0 problemów · build-apk 9/9 · fragmenty klucza właściciela w repo/APK/wynikach: 0.

## Następny etap (D) — propozycja
1. ✓ Walidacja z prawdziwym modelem — wykonana w rc.4.
2. Android Keystore + odblokowanie biometrią (moduł natywny) — zamyka E68 i kryterium 20.
3. Komunikacja agent–agent przez kartę sterowania (11), podsumowanie tygodnia (17), wiele wizytówek (15).
4. Integracje — tylko po Twojej decyzji i z Twoimi dostępami (Gmail/Kalendarz, AUREU, WhatsApp Business).

## Otwarte (wymagają właściciela lub sprzętu)
1. Testy na telefonie: `TESTY-TELEFON.md`, sekcja R (rc.3) + T01, T08.
2. Klucz Gemini wpisany w aplikacji na telefonie (ten sam, który dałeś do testów).
3. Stały serwer głosu na Twoim komputerze (`server/voice/start-voice-windows.ps1` lub `docker-compose.yml`).
4. iOS: kompilacja wymaga macOS. Wizytówka publiczna — decyzja o wdrożeniu.

## Wznowienie pracy
`git checkout v1.0.0-rc.3` → `npm ci` → `npm test` →
`ALTER_KEYSTORE_PROPS=… scripts/build-apk.sh` (kompilacja kontrolowana, patrz `BUILD_CONTROL.md`) →
serwer na zasobach z APK: `npx vite preview --port 4173 --outDir <apk>/assets/public` → `python3 tests/e2e-browser/v1{0..7}.py` →
`tests/e2e-browser/run_upgrade4.sh` → prawdziwy model: `ALTER_GEMINI_KEY_FILE=… NODE_USE_ENV_PROXY=1 node tests/real/real-gemini.mjs` (zużywa dzienny limit) → serwer głosu: `VENV=… XTTS_DIR=… SAMPLE=<prywatny .wav> tests/voice_server_test.sh`.
Testy kamery: `ALTER_FAKECAM=<prywatny .y4m>`. Prywatne nagrania, zdjęcia i próbki głosu — wyłącznie poza repozytorium.
