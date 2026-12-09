# ALTER AI 1.0 — architektura

## Warstwy
```
UI (src/main.js, styles.css)  — 20 sekcji panelu, ekrany modułów, motyw jasny/ciemny
   │ korzysta wyłącznie z usług rdzenia i modułów
ALTER CORE (src/core.js)      — rejestr modułów (wersja, interfejs API 1.0, kolekcje, uprawnienia, flaga),
                                szyna zdarzeń, flagi funkcji, migracje danych z migawką i rollbackiem
Usługi wspólne                — store.js (IndexedDB + AES-GCM, klucz z PIN-u PBKDF2 310k), guard.js (prompt injection,
                                maskowanie sekretów), apihub.js (rejestr silników), lang.js, visemes.js, emotion.js
Moduły                        — engine.js (mózg: routing, fallback, limity kosztów, polecenia pamięci, plany, instancje),
                                providers.js (adaptery: Gemini, OpenAI, Anthropic, lokalny OpenAI-compatible),
                                memory.js, learning.js, agent.js (autonomia, kolejka, plany), card.js, instances.js,
                                business.js, health.js, scanner.js, face3d.js, avatar.js, voice.js, identity.js, notify.js
Natywne (Android)             — FloatingHumanPlugin/Service, ScreenAwarenessService
Serwery (opcjonalne, własne)  — server/voice (FastAPI + XTTS-v2), server/card (Google Apps Script)
```

## Dane i izolacja
| Kolekcja | Moduł | Kto czyta |
|---|---|---|
| memories, messages, brains, settings, costs, events | rdzeń / mózg | mózg prywatny |
| media | tożsamość, głos | tylko telefon (szyfrowane), nigdy wizytówka bez zgody |
| health | zdrowie | **tylko** ekran zdrowia; nie trafia do mózgu prywatnego, wizytówki, instancji ani projektów |
| projects, clients, finance | biznes, finanse | kontekst modelu = dane **jednego** projektu (`projectContext`) |
| instances, sessions | instancje | każda instancja widzi tylko własną sesję + pakiet wizytówki |
| queue | agent | kolejka działań (deduplikacja, ponowienia, statusy) |

Pakiet wizytówki (`alter-card/1`) powstaje z białej listy pól i jest blokowany przy wykryciu danych poufnych.

## Punkty rozszerzeń (kontrakty)
- **Moduł**: `registerModule({ id, name, version, api: '1.0', collections, permissions, flag, section })` w `src/modules.js`;
  nowa kolekcja = podniesienie `DB_VER` w store.js + migracja w `core.js` (`MIGRATIONS`).
- **Dostawca AI**: wpis w `PROVIDERS` + gałąź w `streamChat`/`listModels`; modele zgodne z OpenAI — tylko adres (`local`).
- **Silnik głosu**: dowolny serwer z `GET /health`, `POST /tts {text, language}` → `audio/wav`, `POST /enroll?consent=tak`.
- **Postać**: klasa z `setFaceFromPixels`, `setState`, `setAudioLevel`, `speakVisemes`, `playExpression` (jak `Face3DAvatar`).
- **Działanie agenta**: typ w `ACTION_TYPES`, poziom ryzyka w `RISK`, link w `linkFor`, wymagane pola w `normalize`.
- **Zdarzenia**: `core.on(type, fn)` / `core.emit(type, payload, { persist })`.

## Przyszłe rozszerzenia (przygotowane kontrakty, bez fikcyjnych integracji)
AR/VR i wideo — postać jest niezależna od ekranu (klasa awatara + wizemy + emocje); inteligentny dom i urządzenia ubieralne —
nowy typ działania agenta lub moduł z własną kolekcją; agenci specjalistyczni — nowy moduł korzystający z `callWithFallback`;
prywatna synchronizacja — format kopii `ALTER AI / format 1` (zaszyfrowany) jest kontraktem wymiany danych.
