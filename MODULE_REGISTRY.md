# ALTER AI — centralny rejestr 20 modułów (MASTER DEVELOPMENT ORDER 1.0)

Wersja: **1.0.0-rc.2** · data: 2026-12-10 · schemat danych 2

## Zasady statusów
Statusy: **NIE ROZPOCZĘTO** · **W REALIZACJI** · **CZĘŚCIOWO DZIAŁA** · **GOTOWE DO TESTÓW** · **PRZETESTOWANE** · **ZABLOKOWANE** · **ODEBRANE**.

- **Postęp % = kryteria zweryfikowane testem ÷ wszystkie kryteria modułu.** Nie ma procentów szacowanych.
- ✓ = działa i jest potwierdzone testem automatycznym na prawdziwym kodzie (Node + IndexedDB albo Chrome/Playwright).
- ◐ = zaimplementowane, ale bez testu, który by to potwierdził (nie liczy się do %).
- ✗ = nie ma. ⛔ = zablokowane (powód obok).
- Testy z podstawionym modelem AI potwierdzają **logikę** (co trafia do modelu, co zostaje zatrzymane), a nie jakość
  odpowiedzi prawdziwego modelu. Jakość z prawdziwym modelem jest osobnym kryterium tam, gdzie ma znaczenie.
- **ODEBRANE** nadaje wyłącznie właściciel po teście na telefonie. Obecnie: żaden moduł.

## Podsumowanie

| # | Moduł | Sekcja | Status | Postęp |
|---|---|---|---|---|
| 01 | HOME (Start) | Start | CZĘŚCIOWO DZIAŁA | 5/7 = 71% |
| 02 | BRAIN (mapa mózgu) | Mój mózg | PRZETESTOWANE | 8/8 = 100% |
| 03 | IDENTITY | Mój mózg | PRZETESTOWANE | 4/4 = 100% |
| 04 | MIRROR (lustro osobowości) | Mój mózg | CZĘŚCIOWO DZIAŁA | 2/4 = 50% |
| 05 | LEARNING | Mój mózg | CZĘŚCIOWO DZIAŁA | 10/14 = 71% |
| 06 | MEMORY | Mój mózg | PRZETESTOWANE | 7/7 = 100% |
| 07 | AVATAR STUDIO | Reprezentacje | CZĘŚCIOWO DZIAŁA | 3/6 = 50% |
| 08 | VOICE | Reprezentacje | CZĘŚCIOWO DZIAŁA | 2/5 = 40% |
| 09 | MULTILINGUAL | Reprezentacje | CZĘŚCIOWO DZIAŁA | 3/5 = 60% |
| 10 | NEGOTIATOR | Reprezentacje | GOTOWE DO TESTÓW | 8/10 = 80% |
| 11 | MULTI-AGENT | Reprezentacje | CZĘŚCIOWO DZIAŁA | 5/8 = 62% |
| 12 | BUSINESS | Praca | CZĘŚCIOWO DZIAŁA | 5/8 = 62% |
| 13 | CONNECT | Praca | CZĘŚCIOWO DZIAŁA | 2/6 = 33% |
| 14 | VIDEO | Reprezentacje | NIE ROZPOCZĘTO | 0/5 = 0% |
| 15 | DIGITAL IDENTITY CARD | Reprezentacje | CZĘŚCIOWO DZIAŁA | 5/7 = 71% |
| 16 | INTELLIGENCE ENGINE | Mój mózg | GOTOWE DO TESTÓW | 5/6 = 83% |
| 17 | PERSONAL MANAGER | Praca | CZĘŚCIOWO DZIAŁA | 2/5 = 40% |
| 18 | HEALTH | Praca | CZĘŚCIOWO DZIAŁA | 7/8 = 87% |
| 19 | ACADEMY | Mój mózg | CZĘŚCIOWO DZIAŁA | 3/5 = 60% |
| 20 | CREATOR CONTROL CENTER | Centrum Stwórcy | CZĘŚCIOWO DZIAŁA | 8/9 = 89% |

Łącznie: **94/137 kryteriów zweryfikowanych (69%)**. Moduły PRZETESTOWANE: 3. ODEBRANE: 0.

## Szczegóły — kryteria i dowody

### 01 HOME — Start
- ✓ Co się dzieje: aktywne instancje, projekty, zadania dziś i na 7 dni, badania — `brain-10` (pulpit), `v11`
- ✓ Co wymaga decyzji: rozmowy do przejęcia, kolejka agenta, wiedza do zatwierdzenia — `v11` (eskalacja na pulpicie), `brain-10`
- ✓ Możliwości: klienci bez kontaktu 7 dni, cele rozwoju, puste obszary mózgu — `brain-10`
- ✓ Globalne zatrzymanie z pulpitu — `v11`
- ✓ Wyszukiwarka funkcji w menu — `v11`
- ✗ Dane z kalendarza  ✗ Dane z poczty (zależne od modułu 13)

### 02 BRAIN — interaktywna mapa mózgu
- ✓ 15 obszarów w dwóch półkulach (prawa: tożsamość…samodoskonalenie; lewa: wiedza…uprawnienia) — `brain-10`, `v11`
- ✓ Kliknięcie obszaru → 10 części: rola, zawartość, typy wiedzy, źródła, historia, oczekujące, wpływ, sprzeczności, wersje, dostęp — `v11`
- ✓ Zatwierdź / edytuj / odrzuć element — `v11`, `brain-10`
- ✓ Przetestuj: ta sama wiadomość bez elementu i z elementem, element dalej czeka — `v11` (2 zapytania, 1 z elementem)
- ✓ Przenieś do innego obszaru — `brain-10`
- ✓ Cofnij ostatnią zmianę w obszarze + historia wersji obszaru — `v11`, `brain-10`
- ✓ Bezpieczeństwo i Uprawnienia zablokowane dla AI i importu — `brain-10`, `v11`
- ✓ Sprzeczność: nowa wiedza oznacza konflikt, zatwierdzenie zastępuje stary wpis — `brain-10`

### 03 IDENTITY
- ✓ 13 cech tożsamości (religia opcjonalna), deklaracja właściciela oznaczona „Twoja deklaracja” — `v11`
- ✓ Pochodzenie: deklaracja właściciela ≠ wniosek AI — `brain-10`
- ✓ Każda zmiana odwracalna (cofnięcie w obszarze) — `brain-10`
- ✓ Tożsamość prywatna nie trafia do mózgu biznesowego instancji — `v11`

### 04 MIRROR — lustro osobowości
- ✓ Analiza stylu z rozmów → propozycja do zatwierdzenia — `learntest`, `engines-04`
- ✓ Zatwierdzony styl w promptach i w obszarze Komunikacja — `engines-04`
- ✗ Ocena wierności: odpowiedź klona vs odpowiedź właściciela na te same pytania
- ⛔ Lustro mimiki na żywo na prawdziwej twarzy — wymaga testu na telefonie (T08)

### 05 LEARNING — cykl nauki
Cykl z rozmów (9 kroków): ✓ pozyskanie ✓ analiza ✓ przypisanie do obszaru ✓ sprzeczności ✓ propozycja
✓ zatwierdzenie Stwórcy ✓ aktualizacja ✓ test (symulacja) ✓ wersja — `v11`, `brain-10`.
Źródła: ✓ rozmowy · ✗ dokumenty · ✗ zdjęcia · ✗ nagrania · ✗ korespondencja (mail/WhatsApp).
Wnioski AI nigdy nie wchodzą same; aplikacja pokazuje, że to wiedza i instrukcje, a nie trening modelu.

### 06 MEMORY
- ✓ 8 zakresów: osobista, biznesowa, projektowa, kontaktowa, zdrowotna, edukacyjna, tymczasowa (30 dni), poufna — `brain-10`
- ✓ Izolacja: do mózgu biznesowego tylko zatwierdzone, biznesowe/publiczne, bez poufnych/zdrowotnych/osobistych — `brain-10`, `v11`
- ✓ Pamięć tymczasowa wygasa — `brain-10`
- ✓ Eksport pamięci (zdrowie tylko na życzenie) — `brain-10`, `v11` (pobrany plik)
- ✓ Filtry zakresu i statusu — `v11`
- ✓ Polecenia: zapamiętaj, dlaczego, zmień polecenie, usuń z potwierdzeniem — `v10`
- ✓ Metadane: zakres, status, pewność, pochodzenie, źródło — `v11`

### 07 AVATAR STUDIO
- ✓ Głowa 3D z twarzy ze skanu (kamera emulowana) — `e2e`, `v04`
- ✓ Wizemy: usta zsynchronizowane z mową — `engines-04`
- ✓ Mimika z treści wypowiedzi — `engines-04`
- ⛔ Skan prawdziwej twarzy i mimiki (T08) — test na telefonie
- ✗ Tła  ✗ Warianty wyglądu (stroje, ujęcia)

### 08 VOICE
- ✓ Klon głosu XTTS-v2 z próbki, tylko za zgodą — `v04` z prawdziwym serwerem głosu
- ✓ Synteza w 12 językach (próbki wygenerowane w 0.4.0; podobieństwo 0,70–0,85)
- ✗ Lista języków przetestowanych widoczna w aplikacji
- ✗ Tryby głosu: tempo, intonacja, stanowczość
- ⛔ Stały serwer głosu — DO DECYZJI (komputer z GPU lub prywatny Space); licencja XTTS: niekomercyjna

### 09 MULTILINGUAL
- ✓ Równoległe rozmowy tekstowe EN/DE/AR/ZH — `v10` T23/T24
- ✓ Tłumaczenie i raport po polsku — `v10`
- ✓ Tryb nauczyciela języka — `learntest`
- ✗ Tłumaczenie rozmowy głosowej na żywo
- ✗ Test jakości z prawdziwym modelem w każdym języku (wymaga klucza) — **żaden język nie jest jeszcze deklarowany jako obsługiwany**

### 10 NEGOTIATOR — karta sterowania rozmową
- ✓ Karta per rozmowa: rozmówca, cel, oczekiwany wynik, priorytet, styl, stanowczość, inicjatywa, ustępstwa, zakazy, widełki cen, poufne, eskalacja — `v11`
- ✓ Karta i zatwierdzona wiedza biznesowa trafiają do mózgu instancji; inicjatywa ≥7 → „ustal cel na początku, przejmuj kontrolę” — `v11`
- ✓ Kontrola odpowiedzi: cena poza widełkami, temat zakazany, dane poufne, zobowiązania/gwarancje → zatrzymanie — `brain-10`, `v11`
- ✓ Eskalacja (umowa, podpis, gwarancja, reklamacja…) → „Rozmowy do przejęcia” na pulpicie — `v11`
- ✓ Tryb Obserwator — `v11`  ✓ Tryb Doradca — `v11`  ✓ Tryb Przygotowanie odpowiedzi — `v11`  ✓ Tryb Zatwierdzenie (domyślny) — `v11`
- ◐ Tryb Ograniczona autonomia — tylko w kanale linku wizytówki; bez testu end-to-end (wizytówka niewdrożona)
- ✗ Jakość prowadzenia rozmowy przez prawdziwy model — wymaga klucza (wpisujesz w aplikacji)

### 11 MULTI-AGENT
- ✓ Równoległe instancje ✓ izolacja ✓ stop ✓ rejestr terminów bez konfliktów ✓ raport PL — `v10` T23/T24, `core-10`
- ✗ Limit kosztu na instancję  ✗ Harmonogram pracy instancji  ✗ Komunikacja agent–agent

### 12 BUSINESS
- ✓ Projekty/firmy jako oddzielne profile ✓ klienci ✓ zadania z przypomnieniami ✓ oferta i analiza ryzyka ✓ finanse per projekt i waluta — `core-10`, `v10` T30
- ✗ Etapy lejka: zapytanie → oferta → negocjacja → umowa → płatność  ✗ Prowizje  ✗ Dopasowanie kupujący–sprzedający

### 13 CONNECT
- ✓ Ekran statusu integracji z uczciwymi statusami — `v10`
- ✓ Blokowanie integracji przez Stwórcę (również preferowanego dostawcy) — `brain-10`, `v11`
- ✗ Gmail  ✗ WhatsApp (dziś tylko przycisk „Wyślij przez WhatsApp” klikany przez Ciebie)  ✗ AUREU  ✗ Kalendarz Google (poza wizytówką)

### 14 VIDEO
- ✗ Nagrywanie wiadomości wideo ✗ postać mówiąca Twoim głosem ✗ napisy/tłumaczenie ✗ akceptacja przed wysłaniem ✗ znak „AI”
- W aplikacji jest ekran z uczciwym stanem NIE ROZPOCZĘTO — `v11`

### 15 DIGITAL IDENTITY CARD — wizytówka AI
- ✓ Pakiet publiczny z białej listy, blokada marż/prowizji/cen zakupu/dostawców/kluczy — `card-server` 16/16
- ✓ Ujawnienie „autoryzowany cyfrowy przedstawiciel AI Michała Gajdy” — `card-server`
- ✓ Filtr wyjścia: marże, gwarancje, umowy → odmowa — `card-server`
- ✓ Linki z terminem ważności i unieważnieniem — `card-server`, Centrum Stwórcy
- ✓ Raport PL, rezerwacja „DO POTWIERDZENIA”, przejęcie rozmowy — `card-server`
- ✗ Wdrożony serwer i test na żywo — logika sprawdzona w symulacji środowiska Apps Script; wdrożenie: DO DECYZJI
- ✗ Wiele wizytówek (per projekt)

### 16 INTELLIGENCE ENGINE
- ✓ Gemini / OpenAI / Claude / model lokalny ✓ routing per zadanie ✓ fallback ✓ limity kosztów ✓ blokada dostawcy — `providers-stream`, `core-10`, `v10` T15–T17/T34/T35, `brain-10`
- ✗ Test z prawdziwym kluczem w tej wersji (klucz wpisujesz sam w aplikacji)

### 17 PERSONAL MANAGER
- ✓ Zadania i przypomnienia — `e2e`  ✓ Plany wieloetapowe agenta — `core-10`
- ✗ Podsumowanie tygodnia  ✗ Kalendarz  ⛔ Powiadomienia natywne — test na telefonie

### 18 HEALTH — Longevity 200
- ✓ Profil i cele ✓ badania z przypomnieniami ✓ wyniki i trendy ✓ nawyki ✓ import CSV ✓ posiłki ze zdjęć tylko za zgodą
  ✓ izolacja danych (nie trafiają do biznesu ani do eksportu bez zaznaczenia) — `core-10`, `v10` T27/T28, `brain-10`
- ⛔ Health Connect — wymaga modułu natywnego

### 19 ACADEMY
- ✓ Hub „Uczmy się razem” ✓ tryb nauczyciela języka ✓ cele rozwoju z postępem — `learntest`
- ✗ Kursy/lekcje z programem  ✗ Sprawdzanie postępów (quizy)

### 20 CREATOR CONTROL CENTER — Centrum Stwórcy
- ✓ Globalny wyłącznik — `v10`, `v11` ✓ uprawnienia agenta z PIN-em — `v10` T20–T22 ✓ blokada integracji z PIN-em — `v11`
- ✓ Unieważnianie linków wizytówki — `card-server` ✓ wersje mózgu i cofanie obszarów — `v11`
- ✓ Kopia zapasowa i eksport pamięci — `v11`, `upgrade` ✓ limity kosztów — `v10` T35
- ✓ Usuwanie biometrii/głosu/pamięci/zdrowia z PIN-em — `core-10` T41/T42
- ⛔ Odblokowanie biometrią urządzenia — wymaga modułu natywnego

## Nawigacja (5 sekcji + wyszukiwarka)
| Zakładka | Zawartość |
|---|---|
| **Start** | Porozmawiajmy, Pulpit (co się dzieje / co wymaga decyzji / możliwości, globalne zatrzymanie) |
| **Mój mózg** | Mapa mózgu, Moja tożsamość, Moja pamięć, Uczmy się razem, Lustro osobowości, Silnik AI i modele |
| **Moje reprezentacje** | Moja postać, Skaner twarzy, Lustro na żywo, Mój głos, Moje instancje, Moja wizytówka, Wiadomości wideo |
| **Moja praca** | Mój biznes, Moje finanse, Zadania, Mój agent, Dbamy o zdrowie, Mój świat, Integracje |
| **Centrum Stwórcy** | Centrum Stwórcy, Bezpieczeństwo, Aktualizacje, Ustawienia, Zdjęcia i nagrania |

Wyszukiwarka w menu filtruje wszystkie 27 pozycji. Każdy ekran ma adres (`#brainmap`, `#creator`…), więc da się do niego wrócić bezpośrednio.
