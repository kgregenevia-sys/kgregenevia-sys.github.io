# ALTER AI — RAPORT ROZWOJOWY

| | |
|---|---|
| Wersja | **1.0.0-rc.2** (Release Candidate), Android versionCode 7 |
| Data | 2026-12-10 |
| Commit | `6d98f1e` (etap B) + poprawki interfejsu po przeglądzie zrzutów — całość pod tagiem `v1.0.0-rc.2` |
| Punkt przywracania | tag `rp-2026-12-10-przed-master-1.0` = 1.0.0-rc.1 (`63db1c5`), bundle `backup/alter-ai-rp-2026-12-10.bundle`, APK 1.0.0-rc.1 |
| Etap | MASTER DEVELOPMENT ORDER 1.0 — audyt, rejestr 20 modułów, fundament cyfrowego mózgu, wytyczne prowadzenia rozmów |
| APK | `ALTER-AI-1.0.0-rc.2.apk`, SHA-256 `422f9672c50511385bf7662d88d61a282cc27b2aeeecbe6e66b405953ae85611`, certyfikat ten sam co 0.4.0 i rc.1 (`ac0373f2…debc`) |

## 1. Stan 20 modułów
Pełny rejestr z kryteriami i dowodami: `MODULE_REGISTRY.md`. Postęp = kryteria potwierdzone testem ÷ wszystkie kryteria.

| # | Moduł | Status | Postęp |
|---|---|---|---|
| 01 | HOME | CZĘŚCIOWO DZIAŁA | 5/7 = 71% |
| 02 | BRAIN | PRZETESTOWANE | 8/8 = 100% |
| 03 | IDENTITY | PRZETESTOWANE | 4/4 = 100% |
| 04 | MIRROR | CZĘŚCIOWO DZIAŁA | 2/4 = 50% |
| 05 | LEARNING | CZĘŚCIOWO DZIAŁA | 10/14 = 71% |
| 06 | MEMORY | PRZETESTOWANE | 7/7 = 100% |
| 07 | AVATAR STUDIO | CZĘŚCIOWO DZIAŁA | 3/6 = 50% |
| 08 | VOICE | CZĘŚCIOWO DZIAŁA | 2/5 = 40% |
| 09 | MULTILINGUAL | CZĘŚCIOWO DZIAŁA | 3/5 = 60% |
| 10 | NEGOTIATOR | GOTOWE DO TESTÓW | 8/10 = 80% |
| 11 | MULTI-AGENT | CZĘŚCIOWO DZIAŁA | 5/8 = 62% |
| 12 | BUSINESS | CZĘŚCIOWO DZIAŁA | 5/8 = 62% |
| 13 | CONNECT | CZĘŚCIOWO DZIAŁA | 2/6 = 33% |
| 14 | VIDEO | NIE ROZPOCZĘTO | 0/5 = 0% |
| 15 | DIGITAL IDENTITY CARD | CZĘŚCIOWO DZIAŁA | 5/7 = 71% |
| 16 | INTELLIGENCE ENGINE | GOTOWE DO TESTÓW | 5/6 = 83% |
| 17 | PERSONAL MANAGER | CZĘŚCIOWO DZIAŁA | 2/5 = 40% |
| 18 | HEALTH | CZĘŚCIOWO DZIAŁA | 7/8 = 87% |
| 19 | ACADEMY | CZĘŚCIOWO DZIAŁA | 3/5 = 60% |
| 20 | CREATOR CONTROL CENTER | CZĘŚCIOWO DZIAŁA | 8/9 = 89% |

**Razem 94/137 kryteriów (69%). ODEBRANE: 0** — odbiór nadajesz Ty po teście na telefonie.

## 2. Nowa struktura nawigacji
Dolny pasek: **Start · Mój mózg · Reprezentacje · Praca · Stwórca**. Menu ☰ ma te same 5 sekcji (27 pozycji) i wyszukiwarkę.
Każdy ekran ma własny adres (`#brainmap`, `#creator`…). Szczegóły: `MODULE_REGISTRY.md` → Nawigacja.

## 3. Projekt interaktywnego cyfrowego mózgu (wdrożony)
- **Mapa:** 15 obszarów w dwóch półkulach. Prawa (kim jesteś): Tożsamość, Osobowość, Wartości, Komunikacja, Negocjacje,
  Kreatywność, Samodoskonalenie. Lewa (co wiesz i jak działasz): Wiedza, Doświadczenie, Pamięć, Rozumowanie, Decyzje,
  Planowanie, Bezpieczeństwo 🔒, Uprawnienia 🔒. Kolor obszaru = ma wiedzę / pusty / zablokowany.
- **Obszar po kliknięciu — 10 części:** rola, zawartość, typy wiedzy, źródła, historia zmian, oczekujące, wpływ na zachowanie,
  sprzeczności, wersje, kto ma dostęp (prywatny / biznesowy / publiczny).
- **Element mózgu:** typ (fakt, preferencja, zasada, wspomnienie, umiejętność, instrukcja, dokument źródłowy), pochodzenie
  (Ty / AI / import), zakres pamięci (8), dostęp, status, źródło, data.
- **Cykl nauki:** pozyskanie → analiza → przypisanie do obszaru → wykrycie sprzeczności → propozycja → **Twoje zatwierdzenie**
  → aktualizacja → test → nowa wersja obszaru. Twój wpis jest aktywny od razu; wniosek AI i import zawsze czekają.
- **Decyzje na elemencie:** Zatwierdź · Edytuj · Odrzuć · **Przetestuj** (ta sama wiadomość klienta bez elementu i z elementem,
  obok siebie) · Przenieś. Każdą zmianę w obszarze da się cofnąć.
- **Granice:** AI i import nie mogą zmieniać Bezpieczeństwa ani Uprawnień. Mózg biznesowy instancji widzi tylko zatwierdzoną
  wiedzę biznesową/publiczną — nie widzi tożsamości, zdrowia, wpisów osobistych ani poufnych.
- **Uczciwość:** aplikacja pokazuje wprost, że to wiedza i instrukcje ALTER, a nie trening modelu AI. Liczby na mapie to liczby
  wpisów z bazy, bez procentów „inteligencji”.

## 4. Indywidualne wytyczne prowadzenia rozmów (wdrożone)
Karta sterowania na każdej rozmowie: rozmówca, cel, oczekiwany wynik, priorytet, styl, stanowczość 0–10, inicjatywa 0–10,
dopuszczalne ustępstwa, tematy zakazane, cena min./maks., co jest poufne, co można ujawnić, kiedy eskalować, jak przekazać rozmowę.
Inicjatywa ≥7 → ALTER ustala cel na początku, zadaje pytania i przejmuje prowadzenie. Stanowczość ≥7 → trzyma warunki.
Tryby: **Obserwator** (analiza tylko dla Ciebie) · **Doradca** (podpowiedź po polsku, odpowiadasz sam) · **Przygotowanie**
(szkic w języku rozmówcy do edycji) · **Zatwierdzenie** (domyślny: odpowiedź czeka na Twoje kliknięcie) · **Ograniczona
autonomia** (tylko w kanale linku wizytówki). Każda odpowiedź jest sprawdzana przed pokazaniem: cena poza widełkami, temat
zakazany, dane poufne, zobowiązanie/gwarancja → zatrzymanie. Umowa, podpis, gwarancja, reklamacja, prawnik → „Rozmowy do
przejęcia” na pulpicie.

## 5. Funkcje dodane
`src/brainmap.js` (mapa, typy, zakresy, cykl, wersje, cofanie, eksport, wyszukiwanie) · `src/negotiator.js` (karta, tryby,
kontrola, eskalacja) · `src/home.js` (pulpit: co się dzieje / co wymaga decyzji / możliwości) · w `src/main.js`: 5 sekcji,
wyszukiwarka, adresy ekranów, ekrany Mapa mózgu, Obszar, Tożsamość, Reprezentacje, Praca, Centrum Stwórcy, Wiadomości wideo
(uczciwy stan), edytor karty sterowania, baner eskalacji · w `src/engine.js`: nauka z rozmów, symulacja elementu, rozmowa
instancji z kartą i kontrolą, filtry pamięci prywatnej i biznesowej, blokada integracji.

## 6. Błędy wykryte i naprawione
| Błąd | Jak wykryty | Naprawa |
|---|---|---|
| Zablokowany w Centrum Stwórcy dostawca AI był używany, jeśli był ustawiony jako preferowany | test v11 („zablokowany Gemini nie jest używany”) | filtr blokady w `providerChain`; test przechodzi |
| Automatyczne przypisanie obszaru dawało zły domyślny zakres pamięci | test brain-10 | zakres liczony z obszaru wyliczonego, nie z parametru |
| Zasady rdzenia w obszarze Bezpieczeństwo nie wyświetlały się (zły typ danych) | test v11 | rozbicie tekstu zasad na linie |
| Pola wyboru (blokada integracji, terminy spotkań) z tekstem rozjechanym w prawo | przegląd zrzutów ekranu | poprawka układu; zrzut po poprawce w dowodach |
| Komunikaty (toasty) w jasnym motywie: ciemny tekst na ciemnym tle | przegląd zrzutów ekranu | jasny tekst; zrzut po poprawce |
| Podpowiedzi wskazywały nieistniejące już zakładki („Ja”, „Mózg → Modele”) | przegląd zrzutów i tekstów | wskazują nowe miejsca (☰ → Zdjęcia i nagrania, ☰ → Silnik AI i modele) |
| Testy kamery nie działały po uruchomieniu wprost (ścieżka do prywatnego nagrania twarzy jest celowo poza repozytorium) | learntest — 2 razy przekroczenie czasu | testy czytają `ALTER_FAKECAM` i jasno zgłaszają brak pliku; 10/10 |

## 7. Testy i wyniki (2026-12-10, wszystkie uruchomione naprawdę)
| Zestaw | Wynik | Co sprawdza |
|---|---|---|
| `npm test` | **61/61** | w tym nowy brain-10 (7): obszary i blokady, cykl z cofaniem, sprzeczności, pamięć, negocjator, blokada integracji, pulpit |
| `v11.py` (Chrome) | **24/24** | nawigacja, wyszukiwarka, pulpit, nauka z rozmowy, zatwierdź/odrzuć, 10 części obszaru, cofanie, Przetestuj, Bezpieczeństwo, tożsamość, pamięć (filtry, eksport pliku), blokada integracji, karta negocjatora w mózgu instancji, zatrzymanie ceny, brak prywatnej tożsamości, eskalacja, 4 tryby, wideo, brak błędów JS |
| `v10.py` | 33/33 | pełna macierz 1.0 po zmianie nawigacji |
| `v04.py` | 21/21 | z **prawdziwym** serwerem głosu XTTS-v2 |
| `e2e.py` / `addons.py` / `learntest.py` / `t11.py` | 24/24 · 8/8 · 10/10 · PASS | regresja |
| `run_upgrade.sh` | 4/4 · 7/7 · 3/3 | prawdziwa 0.4.0 → rc.2 w tej samej bazie → powrót do 0.4.0 z kopii (przebieg na `6d98f1e`; późniejsze zmiany to wyłącznie CSS i teksty) |
| `scantest.py` | poprawnie | nieruchome zdjęcie odrzucone: „Nie wykryto ruchu twarzy”, 0/10 min |
| APK | PASS | podpis ten sam, versionCode 7, 0 kluczy w APK i w `dist`, 0 prywatnych mediów |

Po poprawkach interfejsu ponownie: npm test 61/61, v11 24/24, v10 33/33, e2e 24/24, addons 8/8, learntest 10/10, t11, v04 21/21.

Testy z atrapą modelu AI potwierdzają logikę (co trafia do modelu, co jest zatrzymane). **Nie potwierdzają jakości odpowiedzi
prawdziwego modelu** — dlatego Negocjator i Silnik AI mają status GOTOWE DO TESTÓW, a żaden język nie jest jeszcze deklarowany.

## 8. Dowody
- `ALTER-master-1.0-etap-B-ekrany.png` — Start, Mapa mózgu, Obszar Negocjacje, Karta sterowania, Centrum Stwórcy (zrzuty z przebiegu v11).
- Wyniki przebiegów w tym raporcie i w `TEST_RESULTS.md`; `RELEASE_MANIFEST.json` (sumy, podpis, testy).

## 9. Ograniczenia
- Brak telefonu i emulatora w środowisku — wszystko sprawdzone w Chrome na tym samym kodzie, który jest w APK.
- Brak prawdziwego klucza modelu w testach — jakość rozmów (inicjatywa, ton, języki) niepotwierdzona.
- Nauka działa tylko z rozmów; dokumenty, zdjęcia, nagrania, korespondencja — jeszcze nie.
- Serwer głosu działa tylko tutaj, w czasie testów; po zakończeniu pracy jest wyłączony.
- Wizytówka: logika sprawdzona w symulacji środowiska Apps Script, serwer niewdrożony.

## 10. Niedokończone (wg rejestru)
01 kalendarz i poczta na pulpicie · 04 ocena wierności klona · 05 nauka z dokumentów/zdjęć/nagrań/korespondencji ·
07 tła i warianty wyglądu · 08 lista przetestowanych języków, tryby głosu · 09 tłumaczenie głosowe na żywo ·
10 test trybu autonomii · 11 limit kosztu i harmonogram instancji, komunikacja agent–agent · 12 etapy lejka, prowizje,
dopasowanie · 13 Gmail, WhatsApp, AUREU, Kalendarz · 14 wideo · 15 wiele wizytówek · 17 podsumowanie tygodnia, kalendarz ·
19 kursy i quizy.

## 11. Zależności zewnętrzne
Klucz Gemini (darmowa pula, wpisujesz w aplikacji) · telefon z Androidem do testów fizycznych · macOS + prywatne repozytorium
GitHub dla iOS · miejsce dla serwera głosu (komputer z GPU lub prywatny Space) · Apps Script dla wizytówki · moduły natywne
(biometria, Health Connect).

## 12. Decyzje właściciela
1. Test na telefonie według `TESTY-TELEFON.md` (sekcja „Nowe w 1.0.0-rc.2”) → odbiór modułów 02, 03, 06.
2. Wpisanie klucza Gemini w aplikacji → test jakości negocjatora i języków z prawdziwym modelem.
3. Kolejność etapu C (propozycja w pkt 13).

## 13. Następny etap (C)
1. **Nauka z dokumentów, zdjęć, nagrań i korespondencji** (05) — ten sam cykl: propozycja → Twoja decyzja → wersja.
2. **Multi-agent** (11): limit kosztu i harmonogram na instancję; rozmowa agent–agent z kartą sterowania po obu stronach.
3. **Głos** (08/09): lista języków przetestowanych w aplikacji, tryby tempa/intonacji/stanowczości.
4. **Biznes** (12): etapy lejka zapytanie → oferta → negocjacja → umowa → płatność, prowizje.
Etap D: wiadomości wideo (14).
