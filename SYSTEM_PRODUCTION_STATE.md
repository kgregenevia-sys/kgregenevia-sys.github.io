# ALTER AI — stan produkcyjny (trwały punkt wznowienia)

**Wersja:** 1.0.0-rc.1 (Release Candidate) · **schemat danych:** 2 · **rdzeń API:** 1.0 · **tag:** `v1.0.0-rc.1`
**Punkt rollback:** tag `v0.4.0` + `backup/alter-ai-v0.4.0.bundle` + `backup/ALTER-AI-0.4.0.apk`

## Ostatnie zaliczone bramki
| Etap | Wynik | Dowód |
|---|---|---|
| AUDIT + BACKUP | PASS | bundle git, archiwum źródeł, APK 0.4.0 (sumy w RELEASE_MANIFEST) |
| CORE (rejestr, zdarzenia, flagi, migracje, rollback) | PASS | core-10, upgrade.py |
| BRAIN (lokalne modele, limity, fallback) | PASS | core-10 T35, v10 T15–T17/T34/T35 |
| MEMORY (polecenia, sprzeczności) | PASS | core-10, v10 T18/T19/T33 |
| AGENT (autonomia, kolejka, plany) | PASS | core-10, v10 T20–T22 |
| GLOBAL (instancje) | PASS | core-10, v10 T23/T24 |
| SMART CARD (linki z terminem) | PASS | card-server 16/16 |
| LONGEVITY 200 | PASS | core-10, v10 T27/T28 |
| GROWTH | PASS | learntest, hub |
| BUSINESS & FINANCE | PASS | core-10, v10 T30 |
| GUARDIAN | PASS | core-10 T41/T42, samokontrola, skan APK |
| UI PREMIUM | PASS | v10 T36–T38 |
| IDENTITY (skaner: ruch, kadr, kompletność, ponowny skan) | PASS (emulacja) / BLOCKED (człowiek) | scantest zdjęcie + emulacja |
| UPDATES | PASS | upgrade.py 14/14 |
| REGRESJA | PASS | e2e 24, addons 8, v04 21, learntest 10, t11 |
| BUILD | PASS | APK 1.0.0-rc.1 podpisany (ten sam certyfikat) |

## Otwarte (wymagają właściciela lub sprzętu)
1. Testy na telefonie: `TESTY-TELEFON.md` (instalacja T01, skan prawdziwej mimiki T08, ocena ust T13, powiadomienia, bateria).
2. iOS: prywatne repozytorium GitHub → kompilacja na macOS.
3. Wizytówka publiczna: wdrożenie Apps Script + decyzja o dostępie „Każdy”.
4. Serwer głosu: miejsce uruchomienia (komputer z GPU lub prywatny Hugging Face Space).
5. Moduły natywne: biometria urządzenia, Health Connect.

## Wznowienie pracy
`git checkout v1.0.0-rc.1` → `npm ci` → `npm test` → `npx vite build && npx vite preview --port 4173` →
`python3 tests/e2e-browser/v10.py` → `tests/e2e-browser/run_upgrade.sh`. Podpisywanie: `ALTER_KEYSTORE_PROPS` + `./gradlew assembleRelease`.
