# ALTER AI — prywatny cyfrowy odpowiednik

Jeden kod klienta (Capacitor) dla **Android**, **iOS** i przeglądarki. Local-first: pamięć, rozmowy,
zadania, mózgi, zdjęcia i głos są zaszyfrowane na urządzeniu (AES-GCM, klucz z PIN-u, PBKDF2 310k).
Repozytorium nie zawiera danych właściciela ani kluczy.



## 1.0.0-rc.4 (Release Candidate)
Pierwsze testy z prawdziwym modelem Gemini: wybór modeli po rzeczywistym sprawdzeniu, zapas modelu przy limitach darmowej puli
(20 zapytań dziennie na model), klucze Google `AQ.…`, poprawki negocjatora, rozmowy w 17 językach bez polskich wtrąceń, transkrypcja dosłowna.
Raport: `RAPORT_ROZWOJOWY_1.0.0-rc.4.md`.

## 1.0.0-rc.3 (Release Candidate)
Rozbudowany mózg (mapa z zoomem i listą, powiązania z danych, „Rozwijaj mój mózg”, Laboratorium, „Co ALTER o mnie rozumie”),
nauka z dokumentów i korespondencji, Fabryka reprezentacji, Centrum rozmów z rejestrem ustaleń, pełna karta negocjatora,
panel „Mój głos”, wiadomości wideo, Połączenia, Cykl sprzedaży, Centrum kosztów, testy bezpieczeństwa i kontrolowana kompilacja APK.
Raport etapu: `RAPORT_ROZWOJOWY_1.0.0-rc.3.md` · rejestr: `MODULE_REGISTRY.md` · kompilacja: `BUILD_CONTROL.md`.

## 1.0.0-rc.2 (Release Candidate)
Nowe: mapa mózgu (15 obszarów, zatwierdzanie i cofanie zmian), zakresy pamięci, karta sterowania rozmową (negocjator),
pulpit Start, Centrum Stwórcy, 5 sekcji nawigacji. Raport etapu: `RAPORT_ROZWOJOWY_1.0.0-rc.2.md`.
Pełny opis: `CHANGELOG.md`. Stan i wznowienie: `SYSTEM_PRODUCTION_STATE.md`. Testy: `TEST_RESULTS.md` (T01–T47).
Architektura: `ARCHITECTURE.md`. Bezpieczeństwo: `SECURITY_REPORT.md`. Instalacja: `INSTALL.md`. Aktualizacja i powrót: `UPGRADE_GUIDE.md`.
Modele AI: `AI_MODELS.md`. Rozbudowa: `EXTENDING.md`. Rejestr modułów: `MODULE_REGISTRY.md`. Testy na telefonie: `TESTY-TELEFON.md`.

## Nowości 0.4.0
- **Mój głos (klon)** — ALTER Voice Server (XTTS-v2, open source, 0 zł): Twój głos w 17 językach, automatyczne przejście na głos systemu, rozwój profilu za zgodą (`server/voice`).
- **Multilingual** — język każdego zdania wykrywany automatycznie; słuch w wybranym języku.
- **Postać** — boki twarzy z ujęć skanu, wizemy (kształty ust) w 17 językach z Twojego skanu, miny sterowane treścią, skóra i oczy.
- **Wizytówka AI (moduł 15)** — dwa odseparowane mózgi, eksport pakietu z blokadą danych poufnych, serwer Apps Script (`server/card`), QR.
- **API Hub** — wymiana modeli, głosu, słuchu i postaci bez przebudowy.
- **Learning Engine** — Twój styl myślenia, komunikacji, negocjacji i decyzji; do mózgu tylko po akceptacji.
- **Agent Engine** — e-mail, WhatsApp, SMS, telefon, kalendarz, mapy, zadania: przygotowanie przez ALTER, wykonanie po Twoim kliknięciu; uprawnienia z PIN-em.
- Testy: `npm test` (37), przeglądarka `tests/e2e-browser` (v04 21, e2e 24, addons 8, learntest 10, scantest). Lista testów na telefonie: `TESTY-TELEFON.md`.

## Stan v0.3.0 (2026-12-09) — pełny rejestr modułów: MODULE_REGISTRY.md
| Warstwa | Stan |
|---|---|
| Security Layer | PIN + szyfrowanie, wyłącznik, stop nasłuchu, odłączanie integracji, kopia szyfrowana, usuwanie danych, log zdarzeń |
| Brain Engine | Gemini / OpenAI / Claude, streaming, routing ekonomiczny/zaawansowany, Deep Analysis (2 modele + porównanie), przełączanie przy błędzie, koszty |
| Brain Studio | edytor, wklejanie całego mózgu, blokada przejęcia uprawnień, wersje, diff, rollback, eksport |
| Personal Memory | typy pewności (fakt/deklaracja/plan/przypuszczenie/wniosek/niezweryfikowane/korekta), „zapamiętaj”, „co ustaliliśmy” ze źródłem i datą |
| Life Management | zadania ze statusami, przypomnienia (powiadomienia systemowe), briefing poranny/wieczorny |
| Live Conversation | natywne STT/TTS, rozmowa bez rąk, przerwanie dotknięciem, anulowanie odpowiedzi |
| Digital Human | portret 2.5D lub **3D wstępne** (siatka 468 pkt z teksturą ze zdjęcia; bez tyłu głowy) |
| Voice Identity | nagrywanie/import próbek z raportem braków; **klon głosu — jeszcze nie** (głos systemowy) |
| Floating Human | Android: okno nad aplikacjami + „ALTER widzi ekran” (usługa dostępności, bez haseł i aplikacji bankowych); iOS: PiP/Live Activity — kolejny etap |
| Dodatki (panel ☰) | Rozwój mózgu (co wkleić), Mój duch i styl + sukcesy, propozycje nowej wersji mózgu do zatwierdzenia |
| Sync między urządzeniami | szyfrowana kopia plik→plik; serwer synchronizacji — zablokowany (brak backendu) |

## Budowanie
```
npm ci && npm test && npm run build && npx cap sync
cd android && ALTER_KEYSTORE_PROPS=/ścieżka/keystore.properties ./gradlew assembleRelease
```
