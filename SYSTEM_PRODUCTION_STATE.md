# ALTER AI — stan produkcyjny (trwały punkt wznowienia)

**Wersja:** 1.0.0-rc.2 (Release Candidate) · **schemat danych:** 2 · **rdzeń API:** 1.0 · **tag:** `v1.0.0-rc.2`
**Etap:** MASTER DEVELOPMENT ORDER 1.0 — etap B (fundament cyfrowego mózgu i wytyczne prowadzenia rozmów) — ZAKOŃCZONY
**Punkt przywracania:** tag `rp-2026-12-10-przed-master-1.0` (= 1.0.0-rc.1, commit 63db1c5) + `backup/alter-ai-rp-2026-12-10.bundle`
+ APK 1.0.0-rc.1. Starszy: `v0.4.0`.

## Rejestr modułów
`MODULE_REGISTRY.md` — 20 modułów, postęp tylko z kryteriów potwierdzonych testem: **94/137 (69%)**.
PRZETESTOWANE: 02 Mapa mózgu, 03 Tożsamość, 06 Pamięć. GOTOWE DO TESTÓW: 10 Negocjator, 16 Silnik AI. NIE ROZPOCZĘTO: 14 Wideo. ODEBRANE: 0.

## Ostatnie bramki (2026-12-10)
npm test 61/61 · v11 24/24 · v10 33/33 · v04 21/21 (prawdziwy serwer głosu) · e2e 24/24 · addons 8/8 · learntest 10/10 · t11 ·
upgrade 0.4.0→rc.2→powrót 4/4 · 7/7 · 3/3 · skaner: zdjęcie odrzucone · APK podpisany tym samym certyfikatem · skan sekretów 0.

## Następny etap (C)
1. Nauka z dokumentów, zdjęć, nagrań i korespondencji (moduł 05) — ten sam cykl zatwierdzania.
2. Głos: lista języków przetestowanych w aplikacji, tryby tempa/intonacji/stanowczości (08); język deklarowany dopiero po teście.
3. Multi-agent: limit kosztu i harmonogram na instancję, komunikacja agent–agent z kartą sterowania (11).
4. Biznes: etapy lejka i prowizje (12). Personal Manager: podsumowanie tygodnia (17).
Etap D: wiadomości wideo (14). Integracje poczty/WhatsApp/AUREU/Kalendarza (13) — po decyzji o dostępach.

## Otwarte (wymagają właściciela lub sprzętu)
1. Testy na telefonie: `TESTY-TELEFON.md` (T01 instalacja, T08 prawdziwa mimika, T13 ocena ust, nowe ekrany rc.2).
2. Klucz modelu (Gemini) wpisany przez Ciebie w aplikacji — bez niego nie ma testu jakości rozmów z prawdziwym modelem.
3. iOS: prywatne repozytorium GitHub → kompilacja na macOS.
4. Wizytówka publiczna (Apps Script) i serwer głosu — decyzje o wdrożeniu.
5. Moduły natywne: biometria urządzenia, Health Connect.

## Wznowienie pracy
`git checkout v1.0.0-rc.2` → `npm ci` → `npm test` → `npx vite build && npx vite preview --port 4173` →
`python3 tests/e2e-browser/v11.py` → `python3 tests/e2e-browser/v10.py` → `tests/e2e-browser/run_upgrade.sh`.
Testy kamery: `ALTER_FAKECAM=<prywatny .y4m> python3 tests/e2e-browser/learntest.py`.
Podpisywanie: `ALTER_KEYSTORE_PROPS` + `./gradlew assembleRelease`.
