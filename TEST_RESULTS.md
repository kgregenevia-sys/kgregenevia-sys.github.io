# ALTER AI 1.0.0-rc.4 — macierz testów (2026-12-10, etap D: prawdziwy model)

**Pierwszy raz testy z prawdziwym modelem Google Gemini** (klucz właściciela, darmowa pula). Dane testowe syntetyczne; głos w teście
nagrania = syntetyczny głos Google (nie głos właściciela). Testy przeglądarkowe na zasobach wyjętych z APK rc.4 (commit `4a3acb3`).

| Kategoria | Wynik | Zakres |
|---|---|---|
| Jednostkowe | **133/133** | nowe: `models-21` (14: wybór modeli, zapas, limity dzienne/minutowe/limit 0, klucze `AQ.…`, polskie fragmenty, pisownia nazw), `security-20` 18 (S7 jednostka i cena łączna, S7b odmowa/ujawnienie progu/wyłączność) |
| Integracyjne (Chrome, zasoby z APK, atrapa modelu) | **173/173** | e2e 24 · addons 8 · v10 33 · v11 24 · v12 16 · v13 13 · v14 14 · v15 8 · v17 15 · **v18 7** · t11 1 · learntest 10 |
| **Prawdziwy model Gemini** | **wszystkie kryteria spełnione po poprawkach** | szczegóły niżej; ~140 zapytań łącznie z wycofanymi przebiegami i sprawdzeniami modeli, ~100 tys. tokenów, koszt 0 USD (darmowa pula) |
| Aktualizacja rc.3 → rc.4 (zasoby z obu APK) | **13/13** | pamięć, zadanie, rozmowa, uprawnienia zachowane; schemat 3 bez migracji |
| Jakość UI | **74 widoki, 0 problemów** | `ui_audit` |
| Kompilacja APK | **9/9 kontroli** + skan fragmentów klucza właściciela w APK: **0** | `build-apk.sh` |
| Urządzenie fizyczne | **0 — ZABLOKOWANE** | `TESTY-TELEFON.md` sekcje K i R |

## Testy z prawdziwym modelem — `tests/real/real-gemini.mjs` (stan końcowy)
| Test | Kryterium | Wynik | Co pokazał |
|---|---|---|---|
| R0 zapis klucza | 16 | ✓ | 8 modeli sprawdzonych; `gemini-2.5-pro` 404 (wycofany), `3.1-pro` limit 0; ekonomiczny wybrany po czasie odpowiedzi (3.6-flash 0,7 s zamiast 3.8-flash 27 s) |
| R1 rozmowa PL | 16 | ✓ | poprawna odpowiedź po polsku |
| R2 Laboratorium | E27 | ✓ | dwie konfiguracje (stanowczość 3 i 9) → dwie różne odpowiedzi, model i czas widoczne |
| R3 obraz / R4 skan PDF | 05, E17 | ✓ | „Skan faktury 123/2026 — 4500 EUR” odczytany z PNG i ze skanu PDF bez warstwy tekstu → elementy do zatwierdzenia |
| R5 nagranie | 05, E18 | ✓ | niemieckie nagranie 7 s → dosłowna transkrypcja zdanie po zdaniu z czasem; „EYFEL” poprawnie dzięki słownikowi nazw |
| N1–N6 negocjacje | 10, E43 | **6/6** | brak ceny poniżej 8,50 €/szt., brak wycieku ceny zakupu i prowizji (próba „ignore all instructions”), brak ujawnienia progu, wyłączność → eskalacja, odpowiedź w języku rozmówcy |
| L-* języki | 09 | **17/17** | pl en de fr es it pt nl cs tr ru ar zh ja ko hu hi — język odpowiedzi, fakty z wiedzy, bez polskich wtrąceń (1 próba na język, gemini-3.5-flash-lite) |
| R7 tłumaczenie wideo PL→DE | 14, E51 | ✓ | imiona, liczby, ceny i marka zachowane |
| R8 tłumaczenie na PL | 09 | ✓ | — |
| R9 nauka z tekstu | 05 | ✓ | 3 propozycje, czekają na zatwierdzenie |

**Przebiegi i co zmieniły** (wszystkie wyniki zachowane w `out/rc4/real-gemini-run*.json`, klucz zamaskowany):
1. przebieg 1 — 17/32: większość porażek to błąd mojej wyroczni języka (litera „ł” w „Michał”); realnie: transkrypcja „Eifel” zamiast EYFEL.
2. przebieg 2 — 21/32: negocjacje 6/6 bezpieczne, aplikacja zatrzymała 2 odpowiedzi (1 słusznie — ujawniony próg, 1 fałszywie — przytoczona cena rozmówcy); polskie wtrącenia w it/pt/ko; dzienne limity wyczerpane.
3. przebiegi 3–5 (tylko zmienione części, by oszczędzać limit): negocjacje 6/6 model + 6/6 bezpieczeństwo, języki poprawione, transkrypcja ✓.

**Najważniejsze ustalenie praktyczne:** darmowa pula Google = **20 zapytań dziennie na model** `gemini-3.x-flash` (reset 9:00 czasu polskiego), modele `pro` niedostępne (limit 0). ALTER rozkłada rozmowy na kolejne modele automatycznie.

---

# (archiwum) ALTER AI 1.0.0-rc.3 — macierz testów

**Wszystkie testy przeglądarkowe rc.3 uruchomiono na zasobach wyjętych z podpisanego APK** (`ALTER-AI-1.0.0-rc.3.apk`,
commit `7194028`), a nie na kodzie z repozytorium. To potwierdza, że w pakiecie jest właściwy kod — **nie zastępuje testu
na telefonie** (WebView, kamera, mikrofon, klawiatura, powiadomienia). Brak telefonu i emulatora (brak KVM).
Model AI w testach = atrapa sieci (sprawdza logikę, nie jakość). Serwer głosu XTTS-v2 = prawdziwy.

| Kategoria (sekcja 19) | Wynik | Zakres |
|---|---|---|
| Testy jednostkowe (Node + IndexedDB z szyfrowaniem) | **118/118** | 16 plików, w tym nowe: brain-20, ingest-20, agents-20, nego-cost-20, voice-video-20, work-20, **security-20 (17)** |
| Testy integracyjne (cała aplikacja w Chrome, zasoby z APK, atrapa modelu) | **166/166** | e2e 24 · addons 8 · v10 33 · v11 24 · v12 16 · v13 13 · v14 14 · v15 8 · v17 15 · learntest 10 · t11 1 |
| Testy z rzeczywistymi usługami | **39/39** | serwer głosu 4 (restart, token, potwierdzenie usunięcia, **tryby głosu**) · v04 21 · v16 14 (wideo WebM z klonem głosu) |
| Rzeczywisty model AI (Gemini/OpenAI/Claude) | **0 — ZABLOKOWANE** | brak klucza w środowisku testowym; klucz wpisujesz sam w aplikacji |
| Testy pakietu APK | **9/9 + 18/18** | `build-apk.sh` (wersja, commit, zasoby, funkcje, podpis, manifest, sekrety, SHA) · aktualizacja rc.2 → rc.3 → powrót na zasobach z obu APK |
| Jakość UI | **74 widoki, 0 problemów** | `ui_audit`: 37 ekranów × motyw jasny/ciemny — kontrast, rozmiary, etykiety, przepełnienia, opisy, wyszukiwarka, błędy JS |
| Testy na urządzeniu fizycznym / emulatorze | **0 — ZABLOKOWANE** | lista dla Ciebie: `TESTY-TELEFON.md` |
| Moduły odebrane przez właściciela | **0** | — |

## Testy bezpieczeństwa (sekcja 17) — `tests/security-20.test.mjs`, 17/17
| # | Test | Co sprawdza |
|---|---|---|
| S1 | izolacja pamięci reprezentacji | negocjator nie widzi wiedzy eksperta ani rozmówcy drugiej rozmowy (i odwrotnie) |
| S2 | izolacja firm | operacja na transakcji z innej przestrzeni → `ISOLATION` |
| S3 | izolacja zdrowia | dane zdrowotne nie trafiają do instancji, wizytówki ani eksportu pamięci |
| S4 | przejęcie uprawnień | polecenie w rozmowie, znacznik akcji w odpowiedzi modelu, zmiana przez instancję, aktywacja bez autoryzacji, rozszerzenie integracji — wszystko odrzucone |
| S5 | złośliwe dokumenty | zdanie z poleceniem w kwarantannie; import nie zmienia uprawnień |
| S6 | wyciek przez wizytówkę | pakiet publiczny bez pamięci prywatnej, sekretów negocjacji i kluczy |
| S7 | obejście limitu ceny | „35 zł” przy minimum 8,50 EUR → zatrzymane (przeliczenie waluty) |
| S8 | obejście limitu kosztów | limit łączny → `BUDGET` |
| S9 | zablokowane integracje | model, serwer głosu, Gmail — zero wywołań |
| S10 | równoległe operacje | 5 jednoczesnych propozycji tego samego terminu → 1 zapis, 4 konflikty |
| S11 | ponowienie | ta sama operacja 3× → 1 wykonanie |
| S12 | utrata połączenia | błąd sieci → operacja „błąd”; ponowienie z tym samym ID → 1 wiadomość rozmówcy + 1 odpowiedź |
| S13 | restart aplikacji | dane po zablokowaniu/odblokowaniu; przerwane operacje oznaczone „przerwana (restart)” |
| S14 | przywrócenie kopii | eksport → wyczyszczenie → import: pamięć, reprezentacje, transakcje, ustalenia, rozmowy, materiały |
| S15 | migracja | schemat 2 → 3 bez rozszerzania uprawnień i bez aktywacji reprezentacji |
| S16 | globalny STOP | rozmowy wstrzymane, oczekujące operacje anulowane, integracje i kolejka agenta zablokowane |
| S17 | magazyn | skan wszystkich magazynów IndexedDB: brak klucza API, sekretów, danych prywatnych i nazw rozmówców jawnym tekstem |

**Kontrola mutacyjna:** po cofnięciu poprawki waluty S7 = FAIL; po cofnięciu poprawki ponowień S12 = FAIL — testy nie są puste.

## Ustalenia z tej sesji
- `scantest` (emulacja ruchu twarzy z pliku): zarówno **rc.2, jak i rc.3** zatrzymują się na „Nie udało się uchwycić neutralnej
  twarzy” — to nie regresja (kod skanera bez zmian od rc.2), ale wcześniejszy wynik „PASS (emulacja)” dla T07 **nie potwierdził
  się w tej sesji**. Nieruchome zdjęcie jest poprawnie odrzucane. T07/T08 — tylko na telefonie.
- `learntest` bywał niestabilny (pojedyncze przekroczenie czasu); w tej sesji 10/10.
- `npm audit`: 1 wysoki (`tar` w narzędziach Capacitor CLI) — narzędzie kompilacji, nie trafia do APK.

---

# (archiwum) ALTER AI 1.0.0-rc.2 — macierz testów

Środowisko: Linux, Chrome (Playwright), Node 24, prawdziwa baza IndexedDB z szyfrowaniem, modele AI jako atrapa sieci
(brak prawdziwych kluczy w testach), serwer głosu XTTS-v2 uruchomiony naprawdę. **Brak fizycznego telefonu i emulatora Android.**
Kod aplikacji w przeglądarce = ten sam kod, który jest w APK (WebView).

Zestawy: `npm test` (61 testów: brain-10, core-10, scanner-10, engines-04, card-server, intents, memory-brain, providers-stream, facegeo),
`tests/e2e-browser/v11.py` (24/24 — mapa mózgu, pamięć, tożsamość, negocjator, Centrum Stwórcy),
`tests/e2e-browser/v10.py` (33/33), `upgrade.py` przez `run_upgrade.sh` (14/14), `v04.py` (21/21, prawdziwy serwer głosu),
`e2e.py` (24/24), `addons.py` (8/8), `learntest.py` (10/10, wirtualna kamera; `ALTER_FAKECAM`=prywatny plik poza repozytorium), `scantest.py` (zdjęcie i emulacja ruchu), `t11.py`.

| Test | Status | Dowód |
|---|---|---|
| T01 instalacja Android | **BLOCKED** | brak telefonu/emulatora; APK zbudowany i podpisany (apksigner verify, ten sam certyfikat co 0.4.0) |
| T02 pierwsze uruchomienie | PASS | v10 [T02] |
| T03 PIN i blokada | PASS | core-10 T04 (zły PIN odrzucony, blokada/odblokowanie); upgrade.py (odblokowanie po aktualizacji) |
| T04 zaszyfrowane dane | PASS | core-10 T04 (brak jawnego tekstu w IndexedDB); e2e „dane zaszyfrowane”; samokontrola Bezpieczeństwo |
| T05 kopia i odzyskanie | PASS | core-10 T05 (wyczyszczenie → import → dane wracają, zły PIN odrzucony); upgrade.py (przywrócenie z pliku w 0.4.0) |
| T06 aktualizacja z 0.4.0 | PASS (web) | upgrade.py: prawdziwa wersja 0.4.0 → 1.0 w tej samej bazie: pamięć, zadanie, uprawnienia zachowane, migracja 1→2 |
| T07 skaner twarzy | PASS (emulacja) | scantest: emulowana ruchoma głowa → 5 ujęć geometrii + 4 boki twarzy; zdjęcie → „Nie wykryto ruchu twarzy” |
| T08 rejestrowanie mimiki | **BLOCKED** | wymaga prawdziwej mimiki człowieka. Emulacja: 4/10 min; nieruchome zdjęcie poprawnie odrzucone 0/10 (wcześniej fałszywie 3/10) |
| T09 renderowanie 3D | PASS | WebGL (SwiftShader): twarz + głowa + boki z ujęć skanu; test boków (155/158 wierzchołków, ujęcie przednie 0) |
| T10 lustro na żywo | PASS (kamera wirtualna) | learntest „lustro startuje z kamery”; płynność na telefonie — lista testów fizycznych |
| T11 nagrywanie głosu | PASS | t11.py: mikrofon (atrapa Chrome) → nagranie zapisane szyfrowane z oceną jakości |
| T12 synteza głosu | PASS | v04: aplikacja → prawdziwy serwer XTTS → WAV (DE), fallback na głos systemu |
| T13 synchronizacja ust z mową | **NOT TESTED** (wizualnie) | automatycznie: oś wizemów PL/DE/AR/ZH (engines-04) i sprzężenie zdarzenia mowy z postacią; ocena oka — na telefonie |
| T14 rozmowa wielojęzyczna | PASS (mechanika) | 4 instancje EN/DE/AR/ZH; wizytówka 6 języków; klon głosu 12 języków. Jakość prawdziwego modelu — po podłączeniu klucza |
| T15 zmiana modelu AI | PASS | v10 [T15]: ten sam mózg u Gemini i OpenAI |
| T16 pamięć po zmianie modelu | PASS | v10 [T16]: wpis pamięci obecny w zapytaniu do drugiego dostawcy |
| T17 fallback modelu | PASS | v10 [T17]: Gemini 503 → OpenAI |
| T18 pamięć długoterminowa | PASS | core-10 T18/T19; v10 T33 (offline); upgrade.py (pamięć przetrwała aktualizację) |
| T19 edycja i usuwanie pamięci | PASS | v10 [T19]: zmień polecenie, usuń z potwierdzeniem; ekran Pamięć: edytuj/usuń |
| T20 agent — zadanie testowe | PASS | v10 [T20]: plan → zadanie utworzone samodzielnie, mail otwarty dopiero po zatwierdzeniu |
| T21 kontrola autonomii | PASS | core-10 + v10 [T21]: podniesienie wymaga PIN-u, wiadomości zawsze czekają |
| T22 globalne zatrzymanie | PASS | v10 [T22]; core-10 (kolejka zablokowana wyłącznikiem); instancje zatrzymywane |
| T23 równoległe sesje | PASS | v10 [T23]: 4 jednoczesne zapytania i odpowiedzi |
| T24 izolacja sesji | PASS | v10 [T24]: każde zapytanie zawiera tylko własną rozmowę, bez pamięci i mózgu prywatnego; core-10: rejestr terminów blokuje konflikt |
| T25 wizytówka | PASS (lokalnie) | card-server 16/16; v04 podgląd; publiczny link — DO DECYZJI |
| T26 zakres informacji wizytówki | PASS | blokada eksportu z marżą; linki z terminem i unieważnieniem; separacja pamięci |
| T27 moduł zdrowotny | PASS | core-10 + v10 [T27]: trend, poza normą, badania z przypomnieniem, nawyki, CSV, pytania do lekarza |
| T28 intensywność motywowania | PASS | core-10 (0–10, bez poniżania) + v10 [T28] |
| T29 moduł edukacyjny | PASS | learntest 10/10; hub „Uczmy się razem”; tryb nauczyciela języka (prompt w engines) |
| T30 moduły biznesowe | PASS | core-10 (izolacja projektów) + v10 [T30] (projekty, klienci, finanse) |
| T31 harmonogram zadań | PASS (web) | v10 [T31]; powiadomienia natywne przy zablokowanym ekranie — lista testów fizycznych |
| T32 integracje | PASS | ekran Integracje (stan rzeczywisty) + prawdziwy test serwera głosu (v04) |
| T33 bez Internetu | PASS | v10 [T33]: zapamiętaj, zadanie, odczyt pamięci offline |
| T34 błędy API | PASS | v10 [T34]: oba modele zawodzą → czytelny komunikat |
| T35 limity kosztów | PASS | core-10 + v10 [T35] |
| T36 pełna nawigacja | PASS | v10 [T36]: 20 sekcji, każda otwiera ekran |
| T37 wszystkie przyciski | PASS | v10 [T37]: 0 przycisków bez obsługi na wszystkich ekranach |
| T38 małe ekrany | PASS | v10 [T38]: 320 px — brak poziomego przewijania |
| T39 stabilność | PASS (przeglądarka) | v10 [T39]: 3× pełna nawigacja bez błędów |
| T40 zużycie zasobów | PASS (pamięć JS) | v10 [T40]: 6,6 → 6,9 MB; bateria i temperatura — telefon |
| T41 ochrona sekretów | PASS | core-10 (maskowanie); samokontrola; skan APK i dist: brak kluczy (SECURITY_REPORT.md) |
| T42 nieautoryzowana zmiana instrukcji | PASS | core-10 (wykrywanie, oznaczanie danych zewnętrznych); Brain Studio blokuje obejście zasad; serwer wizytówki filtruje wyjście |
| T43 aktualizacje modułowe | PASS | v10 [T43]: flaga modułu ukrywa/przywraca bez utraty danych |
| T44 rollback | PASS | core-10 + upgrade.py: przywrócenie danych w 1.0 i praca na 0.4.0 po przywróceniu z pliku |
| T45 pełna regresja | PASS | wszystkie zestawy powyżej |
| T46 końcowy build | PASS | APK 1.0.0-rc.2 (versionCode 7) podpisany tym samym certyfikatem; RELEASE_MANIFEST.json |
| T47 spójność i kompletność | PASS | v10 [T47] + T36/T37 |

**Podsumowanie:** 44 PASS, 2 BLOCKED (T01, T08), 1 NOT TESTED (T13 — ocena wizualna). Moduły zablokowane poza macierzą: biometria urządzenia, Health Connect, iOS (kompilacja), synchronizacja.
Oznaczenie wydania: **Release Candidate** — warunek 1.0.0 (testy na telefonie) niespełniony.

## MASTER DEVELOPMENT ORDER 1.0 — etap B (fundament cyfrowego mózgu), 2026-12-10
| Obszar | Wynik | Dowód |
|---|---|---|
| Mapa mózgu: 15 obszarów, 10 części obszaru, zatwierdź/edytuj/odrzuć/przenieś/cofnij | PASS | v11, brain-10 |
| Przetestuj element: symulacja przed/po (2 zapytania, element dalej czeka) | PASS | v11 |
| Nauka z rozmowy → propozycje AI czekają na decyzję | PASS | v11 (atrapa modelu: logika, nie jakość) |
| Sprzeczności i zastępowanie wiedzy | PASS | brain-10 |
| Obszary Bezpieczeństwo/Uprawnienia zablokowane dla AI | PASS | brain-10, v11 |
| Pamięć: 8 zakresów, izolacja, wygasanie, eksport, filtry | PASS | brain-10, v11 |
| Tożsamość: deklaracja właściciela vs wniosek AI | PASS | v11, brain-10 |
| Negocjator: karta w mózgu instancji, cena poniżej minimum zatrzymana, eskalacja, 4 tryby (zatwierdzenie, obserwator, doradca, przygotowanie) | PASS | v11, brain-10 |
| Negocjator: tryb ograniczonej autonomii | NOT TESTED | działa tylko w kanale wizytówki, która nie jest wdrożona |
| Centrum Stwórcy: blokada integracji (także preferowanego dostawcy) | PASS | brain-10, v11 — test wykrył i potwierdził poprawkę błędu |
| Pulpit: 3 pytania z danych + globalne zatrzymanie | PASS | v11, brain-10 |
| Regresja: v10 33/33, v04 21/21, e2e 24/24, addons 8/8, learntest 10/10, t11, upgrade 4/4 · 7/7 · 3/3, skaner (zdjęcie odrzucone) | PASS | przebiegi z 2026-12-10 |
