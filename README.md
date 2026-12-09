# ALTER AI — prywatny cyfrowy odpowiednik

Jeden kod klienta (Capacitor) dla **Android**, **iOS** i przeglądarki. Local-first: pamięć, rozmowy,
zadania, mózgi, zdjęcia i głos są zaszyfrowane na urządzeniu (AES-GCM, klucz z PIN-u, PBKDF2 310k).
Repozytorium nie zawiera danych właściciela ani kluczy.

## Stan v0.3.0 (2026-12-09) — pełny rejestr modułów: MODULES.md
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
