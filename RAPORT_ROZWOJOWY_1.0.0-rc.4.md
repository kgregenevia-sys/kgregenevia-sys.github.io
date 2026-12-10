# ALTER AI — raport 1.0.0-rc.4 (etap D, część 1: prawdziwy model Gemini)

Data: 2026-12-10 · Wykonawca: Claude · Podstawa: klucz Gemini przekazany przez właściciela

## 1. Identyfikacja
| Pole | Wartość |
|---|---|
| Wersja | **1.0.0-rc.4** (versionCode 9), schemat danych 3 (bez migracji) |
| Commit kodu w APK | `4a3acb3ddce0e1e6b75752e9e6daaccadbb312f0` (po nim tylko testy i dokumentacja) |
| APK | `ALTER-AI-1.0.0-rc.4.apk`, podpis `ac0373f2…dddebc` (ten sam), SHA-256 `46efea3a19c2490f8f86887263e3c208d721ea87863ea15e3f6d19ab2fb45996` |
| Punkt przywracania | `v1.0.0-rc.3` + `ALTER-AI-1.0.0-rc.3.apk` + `alter-ai-v1.0.0-rc.3.bundle` |

## 2. Wynik
| Miara | rc.3 | rc.4 |
|---|---|---|
| Pierwotne kryteria (137) | 108 = 78,8% | **114 = 83,2%** |
| Rozszerzenia ORDER 002 (71) | 60 | **65** |
| Rejestr rozszerzony (208) | 168 = 80,8% | **179 = 86,1%** |
| Moduły PRZETESTOWANE / ODEBRANE | 4 / 0 | **7** / 0 |
| Jednostkowe / integracyjne (zasoby z APK) | 118 / 166 | **133 / 173** |
| Prawdziwy model AI | 0 | **R0–R9 ✓, negocjacje 6/6, języki 17/17** |

Nowe ✓ (wyłącznie z testów z prawdziwym modelem): zdjęcia i skany, nagrania (05 → 14/14), jakość języków (09), jakość negocjacji (10), tłumaczenie treści wideo (14 → 5/5), test z prawdziwym kluczem (16 → 6/6), E17, E18, E27, E43, E51.

## 3. Co wykazał prawdziwy model — 10 błędów, wszystkie naprawione w rc.4
| # | Problem | Skutek bez poprawki |
|---|---|---|
| D1 | `gemini-2.5-flash` i `-pro` wycofane dla nowych kont (404); aplikacja wybierała modele z samej listy nazw | na Twoim kluczu każde pytanie o strategię lub negocjacje kończyłoby się błędem |
| D2 | darmowa pula: **20 zapytań dziennie na model**, modele *pro* limit 0 | po ~20 wiadomościach błędy i zmarnowane ponowienia |
| D3 | klucze Google w nowym formacie `AQ.…` niewidoczne dla filtrów sekretów | klucz mógłby przejść przez wizytówkę, dziennik i kontrolę APK |
| D4 | próg ceny obchodzony jednostką i ceną łączną („80 € za karton 12 szt.” = 6,67 €/szt.) | cena poniżej minimum mogła wyjść do klienta |
| D5 | cena rozmówcy przytoczona przy odmowie uznawana za ofertę | fałszywe zatrzymanie dobrej odpowiedzi |
| D6 | ujawnienie własnego progu („nigdy poniżej 8,50 €”) niewykrywane | utrata pozycji negocjacyjnej |
| D7 | zdanie „jestem przedstawicielem AI” i jednostki z wiedzy („500 sztuk”) po polsku w rozmowach obcojęzycznych | polskie wtrącenia u klienta (it, pt, ko) |
| D8 | słabszy model tłumaczył nagranie zamiast je przepisać; marka zapisana fonetycznie („Eifel”) | błędna wiedza z nagrań |
| D9 | wyłączność nie trafiała do Twojej decyzji | brak eskalacji |
| D10 | „6,67 Euro pro Flasche” czytane jako „Eur” + „o pro…” | błędna cena za sztukę |

## 4. Wdrożone mechanizmy
- **Zapis klucza = rzeczywiste sprawdzenie 8 modeli**; przy kluczu widać: ✓ działa (czas), ✗ wycofany, ✗ limit 0, ⚠ dzienny limit, ⚠ limit minutowy.
- **Zapasowy model tego samego dostawcy**: 404 → model oznaczany jako niedostępny; dzienny limit → pomijany do 9:00 czasu polskiego; minutowy → od razu następny; 503 → jedno ponowienie, potem następny. Blokada dostawcy i limit kosztów sprawdzane przed każdą próbą; model wymuszony w Laboratorium nie jest podmieniany.
- Odczyt zdjęć i transkrypcja na najlepszym działającym modelu, dosłownie w języku oryginału; słownik nazw własnych z zatwierdzonej wiedzy (pokazany w zgodzie) i jawna poprawka pisowni.
- Negocjator: cena za sztukę, odmowa ≠ oferta, blokada ujawnienia progu, eskalacja wyłączności, zasady z mózgu jako wewnętrzne, zdanie o AI w 17 językach, zatrzymanie odpowiedzi z polskim fragmentem.
- Przycisk tłumaczenia treści wiadomości wideo.

## 5. Bezpieczeństwo klucza — incydent i działania
Podczas pracy fragmenty Twojego klucza trafiły do pliku testu jako „przykładowy klucz” i do dwóch **lokalnych** commitów. Wykryła to blokada środowiska przed kolejnym zapisem. Nic nie zostało wypchnięte ani spakowane do kopii.
Działania: fragmenty zastąpione syntetycznym kluczem, commity usunięte z lokalnej historii, skan każdego 6–8-znakowego fragmentu klucza w repozytorium, historii, wynikach, logach i APK: **0 trafień**.
Klucz leży wyłącznie w pliku poza repozytorium (uprawnienia 600), testy maskują go w wynikach. Klucz pojawił się też w tej rozmowie — jeśli chcesz pełnej higieny, możesz go wymienić w Google AI Studio i wpisać nowy w aplikacji.

## 6. Testy (szczegóły: `TEST_RESULTS.md`)
Jednostkowe 133/133 · integracyjne na zasobach z APK 173/173 · prawdziwy Gemini (stan końcowy) R0–R9 ✓, N1–N6 6/6, języki 17/17 · aktualizacja rc.3 → rc.4 13/13 · UI 74 widoki / 0 problemów · build-apk 9/9.
Ograniczenia pomiaru: 1 próba na język; od przebiegu 3 testy szły na `gemini-3.5-flash-lite`, bo moje testy wyczerpały dzienny limit modeli flash (to też potwierdziło, że zapas modeli działa); głos w teście nagrania był syntetyczny.

## 7. Co zostało (pierwotne 23)
⛔ 13: dane z kalendarza i poczty, Gmail, Kalendarz, AUREU, WhatsApp, lustro mimiki, skan twarzy, stały serwer głosu, kalendarz i powiadomienia w menedżerze, Health Connect, biometria.
✗ 8: ocena wierności klona, tłumaczenie głosowe na żywo, komunikacja agent–agent, wdrożona wizytówka, wiele wizytówek, podsumowanie tygodnia, kursy, quizy. ◐ 2: warianty wyglądu, ograniczona autonomia.

## 8. Decyzje Stwórcy
1. Zainstaluj rc.4 na telefonie i wpisz ten sam klucz w ☰ → Silnik AI (sekcje K i R w `TESTY-TELEFON.md`).
2. Wymiana klucza (opcjonalnie) — patrz punkt 5.
3. Następny krok etapu D: **Android Keystore + odblokowanie biometrią** albo **komunikacja agent–agent / podsumowanie tygodnia**.
4. Pozostałe bez zmian: serwer głosu na Twoim komputerze, integracje tylko po Twojej decyzji.
