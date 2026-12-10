# ALTER AI — rejestr 20 modułów (MASTER DEVELOPMENT ORDER 1.0 + DEVELOPMENT ORDER 002)

Wersja: **1.0.0-rc.3** · data: 2026-12-10 · schemat danych 3 · APK z commitu `7194028`

## Zasady statusów
Statusy: **NIE ROZPOCZĘTO** · **W REALIZACJI** · **CZĘŚCIOWO DZIAŁA** · **GOTOWE DO TESTÓW** · **PRZETESTOWANE** · **ZABLOKOWANE** · **ODEBRANE**.

- **Postęp % = kryteria zweryfikowane testem ÷ wszystkie kryteria.** Żadnych procentów szacowanych ani liczonych z samych ekranów.
- ✓ = działa i potwierdzone testem automatycznym na prawdziwym kodzie (Node + IndexedDB albo Chrome/Playwright na zasobach z APK).
- ◐ = zaimplementowane, ale bez testu, który by to potwierdził — **nie liczy się do %**.
- ✗ = nie ma. ⛔ = zablokowane (powód obok) — nie liczy się do %.
- Testy z podstawionym modelem AI potwierdzają **logikę** (co trafia do modelu, co zostaje zatrzymane), a nie jakość odpowiedzi prawdziwego modelu.
- Integracje sprawdzone na atrapie sieci są oznaczone **logika ✓ / połączenie ⛔** — nie są liczone jako działające połączenie.
- **ODEBRANE** nadaje wyłącznie właściciel po teście na telefonie. Obecnie: żaden moduł.

## Podsumowanie — pierwotne 137 kryteriów (mianownik bez zmian)

| # | Moduł | rc.2 | rc.3 | Status rc.3 |
|---|---|---|---|---|
| 01 | HOME (Start) | 5/7 | 5/7 = 71% | CZĘŚCIOWO DZIAŁA |
| 02 | BRAIN (mapa mózgu) | 8/8 | 8/8 = 100% | PRZETESTOWANE |
| 03 | IDENTITY | 4/4 | 4/4 = 100% | PRZETESTOWANE |
| 04 | MIRROR | 2/4 | 2/4 = 50% | CZĘŚCIOWO DZIAŁA |
| 05 | LEARNING | 10/14 | **12/14 = 86%** | GOTOWE DO TESTÓW |
| 06 | MEMORY | 7/7 | 7/7 = 100% | PRZETESTOWANE |
| 07 | AVATAR STUDIO | 3/6 | **4/6 = 67%** | CZĘŚCIOWO DZIAŁA |
| 08 | VOICE | 2/5 | **4/5 = 80%** | GOTOWE DO TESTÓW |
| 09 | MULTILINGUAL | 3/5 | 3/5 = 60% | CZĘŚCIOWO DZIAŁA |
| 10 | NEGOTIATOR | 8/10 | 8/10 = 80% | GOTOWE DO TESTÓW |
| 11 | MULTI-AGENT | 5/8 | **7/8 = 87%** | GOTOWE DO TESTÓW |
| 12 | BUSINESS | 5/8 | **8/8 = 100%** | PRZETESTOWANE |
| 13 | CONNECT | 2/6 | 2/6 = 33% | ZABLOKOWANE (dostępy) |
| 14 | VIDEO | 0/5 | **4/5 = 80%** | GOTOWE DO TESTÓW |
| 15 | DIGITAL IDENTITY CARD | 5/7 | 5/7 = 71% | CZĘŚCIOWO DZIAŁA |
| 16 | INTELLIGENCE ENGINE | 5/6 | 5/6 = 83% | GOTOWE DO TESTÓW |
| 17 | PERSONAL MANAGER | 2/5 | 2/5 = 40% | CZĘŚCIOWO DZIAŁA |
| 18 | HEALTH | 7/8 | 7/8 = 87% | GOTOWE DO TESTÓW |
| 19 | ACADEMY | 3/5 | 3/5 = 60% | CZĘŚCIOWO DZIAŁA |
| 20 | CREATOR CONTROL CENTER | 8/9 | 8/9 = 89% | GOTOWE DO TESTÓW |

**Pierwotne kryteria: 94/137 (68,6%) → 108/137 (78,8%)**, +14. Moduły PRZETESTOWANE: 3 → 4. ODEBRANE: 0.
Pozostałe 29 kryteriów: 18 ⛔ (klucz modelu, tokeny Google, dokumentacja AUREU, konto WhatsApp Business, telefon, moduł natywny, decyzja o serwerze głosu), 8 ✗ (nie zrobione), 3 ◐ (bez testu).

## Podsumowanie — rozszerzenia ORDER 002 (osobne ID E01–E71)

| Sekcja ORDER 002 | Kryteria | ✓ | ◐ | ⛔ | ✗ |
|---|---|---|---|---|---|
| 2 Mózg — rozbudowa | E01–E08 | 6 | 1 | 0 | 1 |
| 3 Rozwijaj mój mózg | E09–E11 | 3 | 0 | 0 | 0 |
| 4 Nauka z materiałów | E12–E23 | 10 | 0 | 2 | 0 |
| 5 Laboratorium | E24–E27 | 3 | 0 | 1 | 0 |
| 6 Lustro | E28 | 1 | 0 | 0 | 0 |
| 7 Fabryka reprezentacji | E29–E33 | 5 | 0 | 0 | 0 |
| 8 Rozmowy równoległe | E34–E38 | 5 | 0 | 0 | 0 |
| 9 Negocjator | E39–E43 | 4 | 0 | 1 | 0 |
| 10 Panel głosu | E44–E47 | 3 | 1 | 0 | 0 |
| 11 Wideo | E48–E51 | 3 | 0 | 1 | 0 |
| 12 Integracje | E52 | 1 | 0 | 0 | 0 |
| 13 Biznes | E53–E56 | 4 | 0 | 0 | 0 |
| 14 Koszty | E57–E60 | 4 | 0 | 0 | 0 |
| 15 Pulpit | E61 | 1 | 0 | 0 | 0 |
| 16 Jakość UI | E62–E65 | 3 | 0 | 1 | 0 |
| 17 Bezpieczeństwo | E66–E68 | 2 | 0 | 0 | 1 |
| 18 Kompilacja APK | E69–E71 | 2 | 0 | 1 | 0 |
| **Razem** | **71** | **60** | **2** | **7** | **2** |

**Rozszerzenia: 60/71 (84,5%). Rejestr rozszerzony (137 + 71 = 208): 168/208 (80,8%).**
Mianownik zmienił się z 137 na 208 — dlatego oba wyniki są podane osobno.

## Szczegóły — pierwotne kryteria i dowody (nazwy testów w `tests/`)

### 01 HOME — Start (5/7)
- ✓ Co się dzieje · ✓ co wymaga decyzji · ✓ możliwości · ✓ globalne zatrzymanie · ✓ wyszukiwarka funkcji — `brain-10`, `v11`, `v17`
- ⛔ Dane z kalendarza · ⛔ dane z poczty — konektory gotowe (moduł 13), brak tokenów Google

### 02 BRAIN (8/8) — bez zmian, dodatkowo rozszerzenia E01–E08
### 03 IDENTITY (4/4) — bez zmian
### 04 MIRROR (2/4)
- ✓ analiza stylu → propozycja · ✓ zatwierdzony styl w promptach — `learntest`, `engines-04`
- ✗ ocena wierności „klon vs właściciel na te same pytania” (Laboratorium porównuje konfiguracje, nie odpowiedzi właściciela)
- ⛔ lustro mimiki na żywo na prawdziwej twarzy — telefon

### 05 LEARNING (12/14)
Cykl 9 kroków ✓ — `v11`, `brain-10`, `v13`. Źródła: ✓ rozmowy · **✓ dokumenty** (PDF z warstwą tekstu, DOCX, TXT, CSV, XLSX — `ingest-20`, `v13`) · **✓ korespondencja** (EML, eksport WhatsApp — `ingest-20`) · ⛔ zdjęcia/skany · ⛔ nagrania głosu i wideo — wymagają modelu Gemini (zgoda i zakres przekazania ✓ przetestowane, samo odczytanie — brak klucza).

### 06 MEMORY (7/7) — bez zmian; izolacja dodatkowo w `security-20` S1, S3
### 07 AVATAR STUDIO (4/6)
- ✓ głowa 3D ze skanu · ✓ wizemy · ✓ mimika z treści — `e2e`, `engines-04`
- **✓ tła** — wideo renderowane z tłem „firma” (`v16`, prawdziwy plik WebM)
- ◐ warianty wyglądu: ujęcia (portret/popiersie/pół postaci) są, strojów nie ma — bez osobnego testu
- ⛔ skan prawdziwej twarzy (T08) — telefon. Nieruchome zdjęcie jest **odrzucane** jako test mimiki (`scantest` na zdjęciu: „Nie wykryto ruchu twarzy”).

### 08 VOICE (4/5)
- ✓ klon XTTS-v2 za zgodą · ✓ synteza w 12 językach — `v04` (prawdziwy serwer)
- **✓ lista języków z rzeczywistym statusem** (zaakceptowany / do odsłuchu / odrzucony / nieprzetestowany) — `v16`, prawdziwy serwer
- **✓ tryby głosu** (naturalny, spokojny, dynamiczny, stanowczy: tempo + zmienność intonacji) — `voice_server_test.sh`, rzeczywista synteza
- ⛔ stały serwer głosu — DO DECYZJI (Twój komputer z GPU/CPU: gotowe `alter-voice.service`, `docker-compose.yml`, `start-voice-windows.ps1`); licencja XTTS niekomercyjna

### 09 MULTILINGUAL (3/5)
- ✓ równoległe rozmowy w wielu językach (`v10`, `v14`: EN/DE/AR/ZH) · ✓ tłumaczenie i raport PL · ✓ tryb nauczyciela
- ✗ tłumaczenie rozmowy głosowej na żywo · ⛔ jakość prawdziwego modelu w każdym języku (klucz) — **żaden język nie jest deklarowany jako obsługiwany w rozmowie**

### 10 NEGOTIATOR (8/10)
- ✓ karta, mózg instancji, kontrola odpowiedzi, eskalacja, 4 tryby — `v11`, `brain-10`, `nego-cost-20`, `v14`
- ◐ ograniczona autonomia (tylko kanał wizytówki, niewdrożony) · ⛔ jakość prowadzenia rozmowy przez prawdziwy model (klucz)

### 11 MULTI-AGENT (7/8)
- ✓ równoległe instancje · ✓ izolacja · ✓ stop · ✓ rejestr terminów · ✓ raport PL — `v10`, `core-10`, `v14`
- **✓ limit kosztu na reprezentację i na rozmowę** — `agents-20`, `nego-cost-20`
- **✓ harmonogram pracy** (dni, godziny; poza harmonogramem nie odpowiada) — `agents-20`
- ✗ komunikacja agent–agent

### 12 BUSINESS (8/8)
- ✓ projekty/firmy · ✓ klienci · ✓ zadania · ✓ oferta i ryzyko · ✓ finanse per waluta — `core-10`, `v10`
- **✓ lejek 10 etapów** (lead → płatność) · **✓ prowizje i wynagrodzenia** · **✓ dopasowanie zapotrzebowanie–oferta** — `work-20`, `v17`

### 13 CONNECT (2/6)
- ✓ uczciwe statusy integracji · ✓ blokowanie przez Stwórcę — `v10`, `brain-10`, `security-20` S9
- ⛔ Gmail · ⛔ Kalendarz Google — logika konektora ✓ (`work-20`, atrapa sieci: weryfikacja, synchronizacja, szkic, zatwierdzenie, rozłączenie), brak tokenu OAuth
- ⛔ AUREU — brak dokumentacji API · ⛔ WhatsApp — wymaga konta WhatsApp Business

### 14 VIDEO (4/5)
- **✓ nagranie wiadomości wideo** (tekst → głos → animacja → synchronizacja → podgląd → plik WebM) — `v16`, ffprobe: obraz + dźwięk
- **✓ postać mówiąca Twoim głosem** (klon XTTS + animowany model 3D, opisany jako „nie fotorealistyczne”) — `v16`
- **✓ akceptacja przed wysłaniem** (udostępnienie wymaga PIN-u, bez PIN-u nic nie wychodzi) — `v16`
- **✓ stały znak „Cyfrowa reprezentacja AI · Michał Gajda”** — `voice-video-20`, `v16`
- ◐ napisy ✓ (zsynchronizowane z czasem), tłumaczenie tekstu na inny język — wymaga modelu (klucz)

### 15 DIGITAL IDENTITY CARD (5/7) — bez zmian; wyciek prywatnej pamięci przez wizytówkę dodatkowo w `security-20` S6
- ✗ wdrożony serwer (DO DECYZJI) · ✗ wiele wizytówek

### 16 INTELLIGENCE ENGINE (5/6)
- ✓ dostawcy, routing, fallback, limity, blokada — `providers-stream`, `core-10`, `nego-cost-20` (wszystkie ścieżki wywołań)
- ⛔ test z prawdziwym kluczem (klucz wpisujesz sam w aplikacji)

### 17 PERSONAL MANAGER (2/5) — bez zmian: ✗ podsumowanie tygodnia · ⛔ kalendarz (token) · ⛔ powiadomienia natywne (telefon)
### 18 HEALTH (7/8) — bez zmian; izolacja dodatkowo `security-20` S3 · ⛔ Health Connect (moduł natywny)
### 19 ACADEMY (3/5) — bez zmian: ✗ kursy · ✗ quizy
### 20 CREATOR (8/9) — bez zmian; globalny STOP rozszerzony (rozmowy, operacje, integracje, kolejka) — `security-20` S16 · ⛔ biometria urządzenia

## Szczegóły — rozszerzenia ORDER 002

| ID | Kryterium | Stan | Dowód |
|---|---|---|---|
| E01 | Panel obszaru: ikona, nazwa, opis, kategoria, zatwierdzone, oczekujące, ostatnia zmiana | ✓ | `brain-20`, `v12` |
| E02 | Historia zmian obszaru, edycja / test / cofnięcie z mapy | ✓ | `v12`, `brain-10` |
| E03 | Powiązania między obszarami tylko z danych (wspólne pojęcia, przeniesienia, sprzeczności) | ✓ | `brain-20`, `v12` |
| E04 | Które reprezentacje korzystają z wiedzy obszaru | ✓ | `brain-20`, `v12` |
| E05 | Mapa: przybliżanie, przesuwanie, wybór; układ pionowy na telefon | ✓ | `v12` |
| E06 | Widok listy (5 kategorii) jako alternatywa mapy | ✓ | `v12` |
| E07 | Opcjonalny tryb 3D mózgu | ✗ | nie zrobiono — świadomie pominięte na rzecz czytelnej mapy 2D |
| E08 | Brak dekoracyjnej „biologicznej” animacji, wyłącznie dane | ◐ | wynika z kodu, brak testu, który by to mierzył |
| E09 | „Rozwijaj mój mózg”: 11 typów nauki | ✓ | `brain-20`, `v12` |
| E10 | Podgląd: czego się nauczy, obszar, podstawa, zmiana zachowania, gdzie użyte, dostęp, sprzeczności | ✓ | `brain-20`, `v12` |
| E11 | Zmiany tożsamości, pamięci stałej i zasad czekają na Stwórcę | ✓ | `brain-20`, `v12` |
| E12 | PDF z warstwą tekstu (numer strony przy każdym elemencie) | ✓ | `ingest-20`, `v13` |
| E13 | DOCX (procedury, listy numerowane) | ✓ | `ingest-20` |
| E14 | TXT / CSV / XLSX (katalogi, cenniki) | ✓ | `ingest-20` |
| E15 | E-mail (EML: multipart, quoted-printable, kodowane nagłówki) | ✓ | `ingest-20` |
| E16 | Wklejone i eksportowane rozmowy (WhatsApp) | ✓ | `ingest-20` |
| E17 | Zdjęcia i skany (odczyt) | ⛔ | wymaga modelu; zgoda ✓, skan bez warstwy tekstu rozpoznany jako „wymaga OCR” ✓ |
| E18 | Nagrania głosu i wideo (transkrypcja) | ⛔ | wymaga modelu; zgoda i zakres ✓ |
| E19 | 8 etapów przetwarzania widocznych dla Ciebie | ✓ | `v13` |
| E20 | Duplikaty, błędy odczytu, dane przestarzałe, sprzeczności | ✓ | `ingest-20` |
| E21 | Źródło + strona / fragment / czas przy każdym elemencie | ✓ | `ingest-20`, `v13` |
| E22 | Polecenia w dokumencie nie są wykonywane (kwarantanna zdania) | ✓ | `ingest-20`, `security-20` S5 |
| E23 | Zgoda i pokazany zakres przed wysłaniem prywatnego materiału do modelu | ✓ | `ingest-20`, `v13` |
| E24 | Laboratorium: przed/po, style, strategie, stanowczość, konfiguracje na identycznych scenariuszach | ✓ | `brain-20`, `v12` |
| E25 | Wyniki obok siebie z użytą wiedzą i zasadami, bez fikcyjnego „toku myślenia” | ✓ | `v12` |
| E26 | Wyraźne odróżnienie symulacji regułowej od rzeczywistego wywołania modelu | ✓ | `brain-20`, `v12` |
| E27 | Porównanie odpowiedzi prawdziwego modelu | ⛔ | ścieżka ✓ na atrapie sieci, brak klucza |
| E28 | „Co ALTER o mnie rozumie”: zatwierdzone osobno, hipotezy osobno, bez diagnoz | ✓ | `brain-20`, `v12` |
| E29 | Kreator 12 kroków | ✓ | `v14` |
| E30 | 9 edytowalnych szablonów | ✓ | `agents-20`, `v14` |
| E31 | Dziedziczenie wyłącznie zatwierdzonej, dozwolonej wiedzy | ✓ | `agents-20`, `security-20` S1 |
| E32 | Brak samodzielnego rozszerzania uprawnień i tworzenia aktywnych agentów | ✓ | `agents-20`, `security-20` S4 |
| E33 | Wersje konfiguracji reprezentacji i przywracanie | ✓ | `agents-20`, `v14` |
| E34 | Centrum rozmów: rozmówca, język, reprezentacja, cel, etap, ostatnia wiadomość, tłumaczenie, ustalenia, ryzyko, decyzje, następny krok | ✓ | `v14` |
| E35 | Przejmij / wstrzymaj / zakończ | ✓ | `v14`, `agents-20` |
| E36 | Centralny rejestr ustaleń (terminy, wyłączność, ceny, stany magazynowe) | ✓ | `agents-20`, `security-20` S10 |
| E37 | Kontrola współbieżności, ID operacji, ochrona przed powtórzeniem | ✓ | `security-20` S10–S12, `v14` |
| E38 | ≥4 równoległe rozmowy w różnych językach z izolacją | ✓ | `v14` (4 rozmowy, każde zapytanie widzi tylko swojego rozmówcę) |
| E39 | Karta: strategia, wynik, warunki startu, ustępstwa, priorytety, min/max, waluta, płatność, zakres informacji, moment zatwierdzenia, warunki zakończenia | ✓ | `nego-cost-20`, `v14` |
| E40 | „Przygotuj mnie do rozmowy” | ✓ | `v15` |
| E41 | Wycieki przez tłumaczenie, parafrazę, walutę, jednostkę, załącznik, negocjację pośrednią, instrukcje rozmówcy | ✓ | `nego-cost-20`, `security-20` S7 |
| E42 | Niepewna ocena ryzyka → decyzja właściciela | ✓ | `nego-cost-20` |
| E43 | Jakość negocjacji prawdziwego modelu | ⛔ | klucz |
| E44 | Panel głosu: serwer, model, próbki, jakość, języki, głos zastępczy, czas, przyczyna błędu | ✓ | `v16` (prawdziwy serwer) |
| E45 | Trwałe próbki, usuwanie na żądanie, brak cichej utraty po restarcie | ✓ | `voice_server_test.sh`, `v16` |
| E46 | Kontrolowane uruchomienie serwera bez ręcznego startu procesów | ◐ | pliki usługi gotowe, nie uruchamiane jako usługa w tym środowisku |
| E47 | Tryby głosu z rzeczywistą różnicą | ✓ | `voice_server_test.sh` |
| E48 | Tekst → język → głos → animacja → synchronizacja → podgląd → plik | ✓ | `v16` |
| E49 | Biblioteka, historia, edycja tekstu, tło, kadr, format, eksport, znak AI | ✓ | `v16`, `voice-video-20` |
| E50 | Brak deklaracji fotorealizmu; brak wysyłki bez autoryzacji | ✓ | `v16` |
| E51 | Tłumaczenie tekstu wideo | ⛔ | klucz |
| E52 | Fundament integracji: autoryzacja, minimalne uprawnienia, synchronizacja, szkic, zatwierdzenie, dziennik, rozłączenie, blokada STOP | ✓ logika | `work-20` (atrapa sieci) — połączenia: moduł 13 ⛔ |
| E53 | Pełny cykl 10 etapów z przypomnieniem o fakturze | ✓ | `work-20`, `v17` |
| E54 | Rejestry: dostawcy, produkty/aktywa, zapotrzebowania, dopasowania, historia kontaktów, dokumenty, poufność | ✓ | `work-20`, `v17` |
| E55 | Wynagrodzenie: potencjalne / uzgodnione / należne / zafakturowane / otrzymane | ✓ | `work-20` |
| E56 | Niezależne przestrzenie firm, brak automatycznego przepływu danych | ✓ | `work-20`, `security-20` S2 |
| E57 | Limity: łączny, dzienny, miesięczny, na reprezentację, na rozmowę | ✓ | `nego-cost-20`, `security-20` S8 |
| E58 | Historia, szacunek vs rzeczywisty koszt, ostrzeżenie przy limicie, blokada | ✓ | `nego-cost-20`, `v15` |
| E59 | Wyłączenie dostawcy, kontrola dostępu do narzędzi | ✓ | `nego-cost-20`, `security-20` S9 |
| E60 | Stały test regresji: obejście preferowanego modelu, fallback, ponowienia, wszystkie ścieżki | ✓ | `nego-cost-20` |
| E61 | Pulpit: reprezentacja, rozmowy, projekty, zadania, decyzje, nowa wiedza, terminy, okazje, usługi, wyłącznik | ✓ | `v17` |
| E62 | Wszystkie ekrany jasne/ciemne: kontrast, rozmiary, etykiety, przepełnienia | ✓ | `ui_audit` (74 widoki, 0 problemów) |
| E63 | Krótki opis każdego ekranu, wprowadzenie, pomoc kontekstowa, wyszukiwarka | ✓ | `ui_audit`, `v17` |
| E64 | Nawigacja wstecz | ✓ | `v17` |
| E65 | Klawiatura ekranowa nie zasłania pól | ⛔ | `adjustResize` ustawione; test tylko na telefonie |
| E66 | 16 testów bezpieczeństwa z sekcji 17 | ✓ | `security-20` S1–S16 |
| E67 | Klucze i dane prywatne zaszyfrowane na urządzeniu (brak jawnego tekstu w bazie) | ✓ | `security-20` S17 |
| E68 | Bezpieczny magazyn platformy (Android Keystore) | ✗ | klucz z PIN-u (PBKDF2 + AES-GCM) — ograniczenie |
| E69 | Kontrolowana kompilacja: wersja, commit, zasoby, funkcje, podpis, sekrety, SHA | ✓ | `scripts/build-apk.sh` |
| E70 | Aktualizacja rc.2 → rc.3 z zachowaniem danych i powrotem | ✓ | `upgrade3` 18/18 na zasobach z obu APK |
| E71 | Test na emulatorze / telefonie | ⛔ | brak KVM; telefon — Ty |

## Nawigacja
| Zakładka | Zawartość |
|---|---|
| **Start** | Pulpit z szybkimi przyciskami (Rozmowy, Mózg, Nauka, Wideo, Sprzedaż, ALTER-y), Porozmawiajmy |
| **Mój mózg** | Mapa mózgu (mapa/lista), Naucz się z materiałów, Rozwijaj mój mózg, Laboratorium mózgu, Co ALTER o mnie rozumie, Tożsamość, Pamięć, Uczmy się razem, Lustro, Silnik AI |
| **Moje reprezentacje** | Fabryka reprezentacji, Centrum rozmów, Moja postać, Skaner, Mój głos, Silniki i serwer głosu, Wizytówka, Wiadomości wideo |
| **Moja praca** | Cykl sprzedaży, Połączenia, Biznes, Finanse, Zadania, Mój agent, Zdrowie, Świat, Integracje |
| **Centrum Stwórcy** | Centrum Stwórcy, Centrum kosztów, Bezpieczeństwo, Aktualizacje, Ustawienia, Zdjęcia i nagrania |

Wyszukiwarka w menu znajduje wszystkie 37 ekranów (`ui_audit`). Każdy ekran ma adres (`#brainmap`, `#costs`…), przycisk „?” z pomocą i krótki opis.
