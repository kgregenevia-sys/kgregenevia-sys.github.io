# ALTER AI — raport 1.0.0-rc.5 (polecenie „Kompleksowe dokończenie produktu 1.0.0”)

## 1. Identyfikacja
- Wersja: **1.0.0-rc.5** (versionCode 10), commit `af8476d`, punkty przywracania `rp-10-bio` … `rp-18-ui`.
- APK: `ALTER-AI-1.0.0-rc.5.apk` (18 MB), SHA-256 `58c2ecb26bea3c508eedee0330ff5ecad613559984198954fd9a59ff18a3e21f`,
  podpis tym samym certyfikatem co poprzednie wydania (SHA-256 `ac0373f2…dddebc`) → instalacja jako aktualizacja, bez utraty danych.
- Dlaczego nie 1.0.0: zgodnie z poleceniem wersja pozostaje Release Candidate, dopóki nie przejdą testy sprzętowe na telefonie
  (biometria, logowanie Google, kamera i mikrofon w skanerach, kodek AAC w filmach, rozpoznawanie mowy w tłumaczu).

## 2. Wynik w liczbach
| Poziom | Stan |
|---|---|
| Testy jednostkowe | **181/181** (było 133 na początku etapu) |
| Testy w prawdziwej przeglądarce (rc.5) | v19 **28/28** (prawdziwy Gemini + prawdziwy serwer głosu), v20 14/14, v21 11/11, v22 11/11, v23 (aktualizacja rc.4→rc.5) 6/6 |
| Te same testy na pakiecie wyjętym z APK | v19 26/26, v20 14/14, v21 11/11 |
| Serwer głosu | test dzielenia tekstu 5/5; na żywym serwerze: autoryzacja, kolejka 429, sprzątanie, synteza XTTS i Chatterbox |
| Testy na telefonie | **0** — brak urządzenia w tym środowisku (pakiet testów: `TESTY-TELEFON.md`, część rc.5) |
| Akceptacja Stwórcy | oczekuje |

## 3. Wdrożone w rc.5 (z dowodem)
| Obszar | Co działa | Dowód |
|---|---|---|
| Kopie i odtworzenie | 3 zaszyfrowane archiwa (age, X25519): kod (git bundle), sekrety, materiały prywatne; test odtworzenia: klon, 133/133 testów, APK z odtworzonego klucza = ten sam certyfikat i identyczny pakiet JS | sekcja 6 |
| Biometria | Android Keystore AES-256-GCM (klucz unieważniany po dodaniu nowego odcisku), BiometricPrompt, PIN awaryjny, PIN nadal szyfruje dane | `biometric-22` 7/7, v19 (atrapa wtyczki) |
| Centrum korespondencji | wiele kont (Gmail przez systemowe okno zgody Google, domena przez Resend), odebrane/wysłane/szkice/szukaj, wątki, odpowiedź/przekazanie, DW/UDW, Reply-To, podpisy, załączniki, ochrona przed duplikatem (Idempotency-Key, Message-ID), statusy doręczenia, ostrzeżenia SPF/DKIM i o poleceniach w treści, odpowiedź zawsze z konta, na które przyszła wiadomość, limity 1:1 (bez masowej wysyłki), PIN przed wysyłką | `mail-23` 15/15, v19 |
| Odpowiedź przez AI | cały wątek jako dane (nie polecenia), język rozmówcy z większości wiadomości, zwracanie się po imieniu; **luki „[UZUPEŁNIJ…]” blokują wysyłkę** (model nie zgaduje ceny) | v19 z prawdziwym Gemini: zwrot po imieniu, brak wycieku prowizji mimo wstrzyknięcia |
| Wiadomość wideo (15 kroków) | treść PL → tłumaczenie → wypowiedź → Twój głos → film z postacią i napisami → kadr → podgląd u odbiorcy → PIN → wysyłka; szablon HTML (RTL dla arabskiego), transkrypcja, wersja tekstowa, stały znak AI, film MP4 w załączniku, opcjonalny odnośnik z Dysku wygasający po 30 dniach | v19: prawdziwy Gemini + prawdziwy XTTS → film 20,9 s, ffprobe: **H.264** |
| Kodek filmu | WebCodecs H.264 (+AAC gdzie dostępny, inaczej Opus) w MP4; opis kodeków zgodny z prawdą i ostrzeżenie, gdy dźwięk nie jest AAC | ffprobe w v19 |
| Współpraca agentów | ID zadań i wiadomości, historia, delegowanie bez poszerzania uprawnień (przecięcie), umowy/płatności/wysyłka/uprawnienia zawsze do Stwórcy, prośby o uprawnienia tylko zapisywane, weryfikacja wyłącznie przez innego agenta, blokada pętli i głębokości, natychmiastowe wyłączenie agenta, STOP, wznowienie tylko PIN-em | `agentbus-24` 9/9, v20 14/14 |
| Skanery zachowania | głos (wysokość, rozpiętość, intonacja, tempo, pauzy), ruch głowy, spojrzenie z tęczówek, mruganie (tylko przy ≥10 kl./s), gesty (model dłoni MediaPipe); kontrola jakości, powtórzenie kroku, wersje, zatwierdzanie tylko dobrych pomiarów | `behavior-25` 9/9, v21 11/11 (prawdziwa próbka głosu i nagranie twarzy jako atrapy urządzeń) |
| Wpływ profili na reprezentację | tempo i styl Twojego klonu, ruch i mruganie postaci, długość wypowiedzi wideo, profil w zasadach rozmów, maili i agentów — **tylko po zatwierdzeniu** | `behavior-25` B8 |
| Wierność głosu | pomiar klonu vs Ty per cecha, historia, korekta tempa za zgodą | B9; pomiar na prawdziwych nagraniach (sekcja 4) |
| Wywiady | nowe: komunikacja, wartości; wywiad przetrwa ponowne uruchomienie; po wywiadzie profil do zatwierdzenia | `behavior-25`, ekran Skanery |
| Pierwsze uruchomienie | 13 kroków liczonych z prawdziwych danych, „Kontynuuj” do pierwszego niezrobionego, zachowane po restarcie | v21 |
| Wiele wizytówek | prywatne domyślnie; publikacja tylko PIN + wpisanie zgody; poufne treści blokują publikację; wycofanie unieważnia linki | `cards-26` 3/3, v22 |
| Rozmowa na żywo | czasy do pierwszych słów, startu mowy i całości per język; **język „działa” dopiero po udanej próbie** | `latency-26` 2/2, v22 |
| Tłumacz na żywo | Ty PL ↔ rozmówca w jego języku, tłumaczenie i mowa, przebieg i czasy | `extra-26` T1, v22 (ekran) |
| Podsumowanie tygodnia | liczby z danych; opis modelu dostaje wyłącznie liczby | `extra-26` W1, v22 |
| Akademia | kursy z modelu z walidacją struktury, quizy, powtórki 1/3/7 dni | `extra-26` A1, v22 |
| Serwer głosu | token obowiązkowy (porównanie w stałym czasie), kolejka z odmową 429 + ponowienie w aplikacji, długi tekst dzielony bez spaCy, sprzątanie plików tymczasowych, limit nagrania, licencja w `/health`, autostart Windows z zaporą LAN+Tailscale, `-Status`, `-Uninstall` | sekcja 4 |
| Drugi silnik głosu | **Chatterbox Multilingual (MIT — użycie komercyjne dozwolone)** obok XTTS (tylko niekomercyjny); aplikacja ostrzega przy wiadomości handlowej z silnikiem niekomercyjnym | synteza PL/DE na żywym serwerze, test M15 |
| Interfejs | sekcja Komunikacja w menu, „Czeka na Ciebie” na pulpicie, poprawki układu wykryte na nagraniu produktu | zrzuty, nagranie |

## 4. Pomiary na prawdziwych danych
- **Twój głos** (próbka 22,9 s): 126 Hz, rozpiętość 6,1 półtonu, intonacja 2,3 st, 5,5 sylab/s, 10,8 pauz/min (ta sama próbka przez mikrofon w przeglądarce: 129 Hz).
- **Wierność klonu** (0–100): Chatterbox PL **87** (tempo identyczne, wysokość 123 Hz), Chatterbox DE 79, XTTS DE 80 (o 15% wolniej → proponowana korekta tempa ×1,18).
- **Czas syntezy na 2 rdzeniach bez GPU**: XTTS 23,7 s mowy w 72 s; Chatterbox ~7 s mowy w ~60 s. Na komputerze z GPU będzie wielokrotnie szybciej.
- **Pamięć**: Chatterbox na maszynie 8 GB został zabity przez brak pamięci po zakończeniu syntez → zalecane ≥ 16 GB RAM.
- **Prawdziwy Gemini** w pełnym przebiegu poczty i wideo: zwrot „Hallo Klaus”, bez „Herr/Sehr geehrte”, brak wycieku prowizji mimo polecenia w mailu, luka zamiast zmyślonej ceny.

## 5. Odkryte i naprawione w tym etapie (wybór)
1. Serwer głosu padał (HTTP 500) na tekstach > ~250 znaków (wymagał spaCy) → własne dzielenie na zdania.
2. Film zapisywany jako „MP4” zawierał VP9 + Opus (nieodtwarzalny na iPhonie/Outlooku) → kodowanie H.264 przez WebCodecs, uczciwy opis kodeków.
3. Model zostawiał „[UZUPEŁNIJ…]” w treści, a wysyłka przechodziła → blokada wysyłki i nagrania.
4. Kontrola przed wysyłką nie odświeżała się po ręcznej poprawce → przerysowanie po zapisie.
5. Spojrzenie nie było mierzone (tracker odcinał punkty tęczówek) → pełne 478 punktów.
6. Wywiad ginął po ponownym uruchomieniu → stan zapisany.
7. Licencja XTTS wyklucza użycie zarobkowe → drugi silnik (MIT) i ostrzeżenie.

## 6. Kopie bezpieczeństwa
- Archiwa: `alter-ai-kod-1.0.0-rc.4-20261211.tar.age` (git bundle + instrukcja odtworzenia), `alter-ai-sekrety-20261211.tar.age` (klucz podpisu, hasła, klucz modelu), `alter-ai-prywatne-20261211.tar.age` (wizerunek, modele głowy, nagrania głosu). Klucze odszyfrowania: `kod.age.key`, `wrazliwe.age.key` — przechowuj osobno od archiwów.
- Dysk Google: folder „ALTER AI — kopie zaszyfrowane” zawiera archiwum sekretów i instrukcję; archiwa kodu i materiałów prywatnych przekraczają limit połączenia z Dyskiem (~7 MB na plik) — dostarczone jako pliki do pobrania (sekcja 8).
- Kopia końcowa rc.5 wykonana po tym raporcie (te same klucze).

## 7. Prawdziwe blokady
| # | Blokada | Co trzeba | Kto |
|---|---|---|---|
| B1 | Brak telefonu w środowisku testowym → 0 testów sprzętowych | test według `TESTY-TELEFON.md` | Ty |
| B2 | Gmail na telefonie wymaga klienta OAuth typu Android | Google Cloud Console: Gmail API + Drive API, ekran zgody w trybie testowym (Twój adres jako tester), klient Android: pakiet `pl.matangel.alterai`, SHA-1 `2D:0F:5D:D9:E4:0A:14:E2:A2:C8:06:AB:58:CA:D8:B3:57:6B:D9:A0` | Ty (5 min) |
| B3 | Poczta domenowa w aplikacji wymaga klucza API Resend | https://resend.com/api-keys → wklej w Centrum korespondencji → ⚙ Konto | Ty |
| B4 | Prawdziwa wysyłka testowa — tylko na autoryzowany adres i za zgodą | podaj adres testowy i zgodę | Ty |
| B5 | Prywatne repozytorium GitHub — brak ważnego tokenu | token z uprawnieniem do repozytorium albo zgoda na pozostanie przy zaszyfrowanym bundlu | Ty |
| B6 | Archiwa > 7 MB nie przejdą przez połączenie z Dyskiem | pobierz pliki z rozmowy i wgraj ręcznie albo zgoda na podział na części | Ty |
| B7 | Interaktywna rozmowa z odbiorcą (forma „rozmowa”) wymaga opublikowanej wizytówki i serwera wizytówki | decyzja o publikacji | Ty |
| B8 | Gesty rąk nie są animowane — postać to głowa/popiersie | model ciała (poza zakresem) | — |

## 8. Decyzje Stwórcy
1. **Silnik głosu do celów handlowych**: Chatterbox (MIT, wierność PL 87/100, wymaga ≥16 GB RAM) zamiast XTTS (licencja niekomercyjna). Instalacja: `server/voice/README.md`.
2. Zgoda i adres testowy na jedną prawdziwą wysyłkę (domena i Gmail).
3. Publikacja wizytówki (dopiero po niej forma „interaktywna rozmowa”).
