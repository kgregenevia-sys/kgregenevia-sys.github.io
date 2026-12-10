# ALTER AI 1.0 — architektura

## Warstwy
```
UI (src/main.js, styles.css)  — 5 sekcji (Start, Mój mózg, Moje reprezentacje, Moja praca, Centrum Stwórcy) + wyszukiwarka,
                                adresy ekranów (#brainmap…), motyw jasny/ciemny
   │ korzysta wyłącznie z usług rdzenia i modułów
ALTER CORE (src/core.js)      — rejestr modułów (wersja, interfejs API 1.0, kolekcje, uprawnienia, flaga),
                                szyna zdarzeń, flagi funkcji, migracje danych z migawką i rollbackiem
Usługi wspólne                — store.js (IndexedDB + AES-GCM, klucz z PIN-u PBKDF2 310k), guard.js (prompt injection,
                                maskowanie sekretów), apihub.js (rejestr silników), lang.js, visemes.js, emotion.js
Moduły                        — engine.js (mózg: routing, fallback, limity kosztów, polecenia pamięci, plany, instancje),
                                providers.js (adaptery: Gemini, OpenAI, Anthropic, lokalny OpenAI-compatible),
                                brainmap.js (mapa mózgu: 15 obszarów, typy wiedzy, zakresy pamięci, cykl zatwierdzania z wersjami i cofaniem),
                                negotiator.js (karta sterowania rozmową, 5 trybów, kontrola odpowiedzi, eskalacja), home.js (pulpit),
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

## Mapa mózgu (brainmap.js)
Element mózgu = wpis w `memories` z polami: `area` (jeden z 15 obszarów), `ktype` (fakt, preferencja, zasada, wspomnienie,
umiejętność, instrukcja, dokument źródłowy), `origin` (właściciel / AI / import), `scope` (8 zakresów), `access` (prywatny,
biznesowe, publiczny), `status` (oczekuje, aktywny, odrzucony, zastąpiony, do weryfikacji), `conflict_with`, `impact`.
Wpis właściciela jest aktywny od razu; wniosek AI i import zawsze `oczekuje`. Obszary Bezpieczeństwo i Uprawnienia są
zablokowane dla AI i importu. Każda zmiana (dodanie, zatwierdzenie, odrzucenie, edycja, przeniesienie) trafia do historii
obszaru (`settings.areaVersions`) i da się ją cofnąć. Mózg prywatny czyta `usableForPrivate`, mózg biznesowy instancji —
wyłącznie `usableForBusiness` (aktywne, biznesowe/publiczne, bez zakresów poufna/zdrowotna/osobista).
Zmiana wiedzy i instrukcji nie jest treningiem modelu AI — model pozostaje ten sam, zmienia się to, co dostaje w kontekście.

## Negocjator (negotiator.js)
Karta sterowania na instancji (`instances.control`): cel, oczekiwany wynik, priorytet, styl, stanowczość, inicjatywa, ustępstwa,
zakazane tematy, widełki cen, informacje poufne i jawne, warunki eskalacji, tryb. Karta jest dołączana do mózgu instancji, a każda
odpowiedź przechodzi `checkReply` (cena poza widełkami, temat zakazany, dane poufne, zobowiązania) przed pokazaniem. Wykrycie
warunku eskalacji ustawia flagę na instancji i wpis „Rozmowy do przejęcia” na pulpicie. Tryby obserwator i doradca nie tworzą
żadnej treści dla rozmówcy; przygotowanie tworzy szkic do edycji; autonomia działa tylko w kanale linku wizytówki.

## Moduły dodane w 1.0.0-rc.3 (schemat danych 3)
| Plik | Odpowiedzialność | Kolekcje |
|---|---|---|
| `src/ui/kit.js` | wspólne elementy UI (h, toast, sekcje) | — |
| `src/ui/brain2.js` | mapa SVG (zoom, przesuwanie, układ pionowy), lista, Rozwijaj, Laboratorium, „Co ALTER o mnie rozumie” | memories |
| `src/lab.js`, `src/mirror.js` | scenariusze i symulacja regułowa; zestawienie zatwierdzone vs hipotezy | — |
| `src/ingest.js`, `src/pdfloader.js`, `src/ui/learn2.js` | odczyt PDF/DOCX/TXT/CSV/XLSX/EML/WhatsApp, kwarantanna poleceń, duplikaty, przestarzałe dane, zgoda | materials |
| `src/factory.js`, `src/ui/agents2.js` | szablony, kreator 12 kroków, wersje konfiguracji, aktywacja, harmonogram | reps, repversions |
| `src/convcenter.js`, `src/agreements.js`, `src/ops.js` | Centrum rozmów; rejestr ustaleń z wykrywaniem kolizji; ID operacji, blokady, anulowanie, odzyskanie po restarcie | agreements, ops |
| `src/leak.js`, `src/prep.js` | wykrywanie wycieku (liczby słownie, waluty, jednostki, marże), „Przygotuj mnie do rozmowy” | — |
| `src/video.js`, `src/ui/video2.js` | wideo: canvas + klon głosu + napisy + znak AI → WebM | videos |
| `src/ui/voice2.js`, `server/voice/app.py` | panel głosu; serwer XTTS z manifestem próbek, trybami głosu, diagnostyką | — |
| `src/connect.js`, `src/sales.js`, `src/ui/work2.js` | konektory (szkic → zatwierdzenie, dziennik); cykl sprzedaży z rejestrami per przestrzeń firmy | connectors, deals, partners, assets, demands |
| `src/ui/costs.js` | Centrum kosztów (limity, rezerwacje, faktury, blokada dostawcy) | costs |

Jedna ścieżka wywołań modelu tekstowego (`engine.callWithFallback`) i jedna multimodalna (`engine.mediaCall`) — obie sprawdzają
blokadę dostawcy i budżet przy **każdej** próbie (także przy ponowieniu i zapasie).
