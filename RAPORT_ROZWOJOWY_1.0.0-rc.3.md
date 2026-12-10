# ALTER AI — raport rozwojowy 1.0.0-rc.3 (DEVELOPMENT ORDER 002, etap C+)

Data: 2026-12-10 · Wykonawca: Claude · Odbiorca: właściciel (Michał Gajda) i recenzent GPT

## 1. Wersja i identyfikacja
| Pole | Wartość |
|---|---|
| Wersja | **1.0.0-rc.3** (versionCode 8), schemat danych 3, rdzeń API 1.0 |
| Commit kodu w APK | `7194028c4edf2e7a08f92122bdc39da96911b6a7` (kod `src/`, `android/`, `public/` identyczny z tagiem `v1.0.0-rc.3`; po nim tylko testy i dokumentacja) |
| Tag | `v1.0.0-rc.3` |
| APK | `ALTER-AI-1.0.0-rc.3.apk` (12 MB), podpisany certyfikatem `ac0373f2…dddebc` (ten sam co rc.2 → aktualizacja bez odinstalowania) |
| SHA-256 APK | `b181182f9c731ff77149789c0be354d113543d96fa2128a2ec4ed9d0969123c2` |
| Punkt przywracania | `rp-rc2-przed-order-002` = `v1.0.0-rc.2` + `ALTER-AI-1.0.0-rc.2.apk` + `alter-ai-v1.0.0-rc.2.bundle` |

## 2. Stan 20 modułów (szczegóły: `MODULE_REGISTRY.md`)
| # | Moduł | rc.2 | rc.3 | Status |
|---|---|---|---|---|
| 01 | Start | 5/7 | 5/7 | CZĘŚCIOWO DZIAŁA |
| 02 | Mapa mózgu | 8/8 | 8/8 | PRZETESTOWANE |
| 03 | Tożsamość | 4/4 | 4/4 | PRZETESTOWANE |
| 04 | Lustro | 2/4 | 2/4 | CZĘŚCIOWO DZIAŁA |
| 05 | Nauka | 10/14 | **12/14** | GOTOWE DO TESTÓW |
| 06 | Pamięć | 7/7 | 7/7 | PRZETESTOWANE |
| 07 | Avatar | 3/6 | **4/6** | CZĘŚCIOWO DZIAŁA |
| 08 | Głos | 2/5 | **4/5** | GOTOWE DO TESTÓW |
| 09 | Wielojęzyczność | 3/5 | 3/5 | CZĘŚCIOWO DZIAŁA |
| 10 | Negocjator | 8/10 | 8/10 | GOTOWE DO TESTÓW |
| 11 | Multi-agent | 5/8 | **7/8** | GOTOWE DO TESTÓW |
| 12 | Biznes | 5/8 | **8/8** | PRZETESTOWANE |
| 13 | Połączenia | 2/6 | 2/6 | ZABLOKOWANE (dostępy) |
| 14 | Wideo | 0/5 | **4/5** | GOTOWE DO TESTÓW |
| 15 | Wizytówka | 5/7 | 5/7 | CZĘŚCIOWO DZIAŁA |
| 16 | Silnik AI | 5/6 | 5/6 | GOTOWE DO TESTÓW |
| 17 | Menedżer osobisty | 2/5 | 2/5 | CZĘŚCIOWO DZIAŁA |
| 18 | Zdrowie | 7/8 | 7/8 | GOTOWE DO TESTÓW |
| 19 | Akademia | 3/5 | 3/5 | CZĘŚCIOWO DZIAŁA |
| 20 | Centrum Stwórcy | 8/9 | 8/9 | GOTOWE DO TESTÓW |

## 3. Porównanie z rc.2 (osobno, bez ukrywania zmiany mianownika)
| Miara | rc.2 | rc.3 |
|---|---|---|
| Pierwotne kryteria (mianownik 137, bez zmian) | 94/137 = 68,6% | **108/137 = 78,8%** |
| Rozszerzenia ORDER 002 (E01–E71, nowe ID) | — | **60/71 = 84,5%** |
| Rejestr rozszerzony (137 + 71 = 208) | — | **168/208 = 80,8%** |
| Testy jednostkowe | 61/61 | **118/118** |
| Testy integracyjne (Chrome) | 24 + 33 + 24 + 8 + 10 + 1 | **166/166 na zasobach z APK** |
| Rzeczywiste usługi | v04 21/21 | **39/39** (XTTS) |
| Rzeczywisty model AI | 0 | 0 (brak klucza) |
| Urządzenie fizyczne | 0 | 0 |
| Moduły PRZETESTOWANE / ODEBRANE | 3 / 0 | **4** / 0 |

Procent nie był podnoszony za ekrany: każde ✓ ma nazwany test. Kryteria z samą implementacją są ◐ i nie liczą się.

## 4. Nowe funkcje (priorytety 1–10 z polecenia)
1. **Mózg**: mapa SVG (przybliżanie, przesuwanie, układ pionowy), widok listy w 5 kategoriach, panel obszaru (ikona, kategoria, liczniki, ostatnia zmiana, historia), powiązania wyłącznie z danych, „kto korzysta”; **Rozwijaj mój mózg** (11 typów, podgląd 7 informacji przed zapisem, zatwierdzenie Stwórcy).
2. **Nauka z materiałów**: PDF, DOCX, TXT, CSV, XLSX, EML, eksport WhatsApp; 8 etapów; źródło + strona/wiersz/fragment; duplikaty, błędy odczytu, dane przestarzałe, sprzeczności; kwarantanna poleceń; zgoda z zakresem przed wysłaniem do modelu (zdjęcia, skany, nagrania).
3. **Laboratorium mózgu**: identyczne scenariusze, konfiguracje obok siebie, użyta wiedza i zasady; symulacja regułowa wyraźnie oddzielona od wywołania modelu; bez fikcyjnego „toku myślenia”. **Co ALTER o mnie rozumie**: zatwierdzone osobno, hipotezy osobno, bez diagnoz.
4. **Fabryka reprezentacji**: kreator 12 kroków, 9 szablonów, dziedziczenie tylko zatwierdzonej wiedzy, wersje konfiguracji z przywracaniem, aktywacja tylko PIN-em, harmonogram, limity kosztów.
5. **Centrum rozmów**: wszystkie rozmowy naraz (etap, ryzyko, decyzje, następny krok, tłumaczenie), przejmij/wstrzymaj/zakończ, wspólny rejestr ustaleń (terminy, wyłączność, ceny, stany), ID operacji i ochrona przed powtórzeniem.
6. **Negocjator**: pełna karta (strategia, warunki startu i zakończenia, płatność, moment zatwierdzenia, sekrety), „Przygotuj mnie do rozmowy”, wykrywanie wycieku przez tłumaczenie, parafrazę, walutę, jednostkę, załącznik, negocjację pośrednią; niepewna ocena → decyzja właściciela.
7. **Koszty i bezpieczeństwo**: Centrum kosztów (5 rodzajów limitów, rezerwacja kosztu, faktury vs szacunek, blokada dostawcy, dostęp do narzędzi); 17 testów bezpieczeństwa; globalny STOP anuluje oczekujące operacje.
8. **Wideo i głos**: tekst → klon głosu → animowana postać 3D → napisy → WebM; tła, kadry, formaty, biblioteka, znak AI, udostępnienie z PIN-em. Panel „Mój głos”: serwer, model, próbki, języki z rzeczywistym statusem, czasy, tryby głosu, manifest próbek, usuwanie, pliki uruchomienia (Windows, Docker, systemd).
9. **Połączenia** (Gmail, Kalendarz, AUREU, WhatsApp): minimalne uprawnienia, szkic → zatwierdzenie, dziennik, rozłączenie. **Cykl sprzedaży**: 10 etapów, dostawcy, produkty/aktywa, zapotrzebowania, dopasowania, wynagrodzenia w 5 stanach, osobne przestrzenie firm.
10. **UI**: pulpit z szybkimi przyciskami i stanem usług, opis i „?” na każdym ekranie, wprowadzenie, wstecz (także przycisk systemowy), kontrast w obu motywach.

## 5. Naprawione błędy
| Błąd | Skutek przed poprawką | Test |
|---|---|---|
| Minimum ceny porównywane bez przeliczenia waluty | „35 zł” przechodziło przy minimum 8,50 EUR | S7 (mutacja → FAIL) |
| Ponowienie po utracie połączenia zapisywało wiadomość rozmówcy drugi raz | duplikat w historii rozmowy | S12 (mutacja → FAIL) |
| Operacje przerwane restartem zostawały „w toku” | fałszywy stan w dzienniku | S13 |
| Szkic odpowiedzi w Centrum rozmów znikał przy odświeżeniu ekranu | utrata wpisanego tekstu | `v14` |
| Zatrzymana odpowiedź nie pokazywała powodu w rozmowie | właściciel nie wiedział, co poprawić | `v15` |
| PDF: łączenie wierszy, kwarantanna całej strony zamiast zdania, rozbijanie list DOCX | zła ekstrakcja | `ingest-20` |
| Termin bez roku interpretowany jako rok bieżący | przeszłe daty w rejestrze | `core-10` T23 |
| Biblioteka wideo nie odświeżała się po zapisie | nagranie „niewidoczne” | `v16` |
| Komunikat migracji przy pierwszej instalacji; szary nagłówek w jasnym motywie systemu; kontrast przycisków 3,47:1, etykiety 10 px, pola bez etykiet | czytelność | `ui_audit` |
| Proces kompilacji rc.2 (identyczne SHA) i ciche przerwanie skryptu przez SIGPIPE | APK bez zmian | `build-apk.sh`, `BUILD_CONTROL.md` |

## 6. Wyniki testów (szczegóły: `TEST_RESULTS.md`)
- Jednostkowe: **118/118** (w tym `security-20` 17/17).
- Integracyjne na zasobach z APK: **166/166** — e2e 24, addons 8, v10 33, v11 24, v12 16, v13 13, v14 14, v15 8, v17 15, learntest 10, t11 1.
- Rzeczywiste usługi (XTTS-v2): **39/39** — serwer 4 (restart z brakującą próbką, 401 bez tokenu, potwierdzenie usunięcia, tryby głosu: spokojny 6,45 s vs dynamiczny 5,61 s), v04 21, v16 14 (WebM vp9+opus 4,9 s, odtworzenie 720×720).
- Pakiet: `build-apk.sh` 9/9 kontroli; aktualizacja rc.2 → rc.3 → powrót do rc.2 na zasobach z obu APK **18/18** (pamięć, zadanie, rozmowa, uprawnienia zachowane; migracja 2 → 3; przywrócenie).
- UI: **74 widoki, 0 problemów**, 0 błędów JS, wyszukiwarka znajduje 37/37 ekranów.
- Rzeczywisty model AI: **0** (brak klucza). Telefon/emulator: **0**. Moduły odebrane: **0**.

## 7. Niespełnione kryteria
Pierwotne (29): **18 ⛔** — dane z kalendarza i poczty, Gmail, Kalendarz, AUREU, WhatsApp, zdjęcia i nagrania w nauce, jakość modelu (rozmowy, języki, negocjacje, silnik), lustro mimiki, skan twarzy, stały serwer głosu, kalendarz i powiadomienia w menedżerze, Health Connect, biometria; **8 ✗** — ocena wierności klona, tłumaczenie rozmowy głosowej na żywo, komunikacja agent–agent, wdrożona wizytówka, wiele wizytówek, podsumowanie tygodnia, kursy, quizy; **3 ◐** — warianty wyglądu (stroje), ograniczona autonomia, tłumaczenie wideo.
Rozszerzenia (11): ✗ E07 tryb 3D mózgu, ✗ E68 Android Keystore; ⛔ E17 zdjęcia, E18 nagrania, E27 laboratorium z modelem, E43 jakość negocjacji, E51 tłumaczenie wideo, E65 klawiatura, E71 telefon; ◐ E08, E46.

## 8. Znane ograniczenia
- Brak testu na telefonie i emulatorze (brak KVM). Testy na zasobach z APK potwierdzają zawartość pakietu, nie zachowanie WebView.
- Model AI w testach = atrapa sieci: sprawdzona logika (co trafia do modelu, co zostaje zatrzymane), nie jakość odpowiedzi.
- Integracje sprawdzone tylko na atrapie sieci — **nie są oznaczone jako działające**.
- Wideo: animowany model 3D, **nie fotorealizm**; renderowanie w przeglądarce testowej ~14 kl./s (SwiftShader); wersja DE próbki nie wygenerowała się w środowisku bez GPU.
- Klucz szyfrujący z PIN-u (PBKDF2 310 000 + AES-GCM); Android Keystore nieużywany.
- Skaner: emulacja ruchu twarzy z pliku zatrzymuje się na „neutralnej twarzy” identycznie w rc.2 i rc.3 (nie regresja); rozstrzygnie telefon.
- Licencja XTTS-v2 niekomercyjna. `npm audit`: 1 wysoki w narzędziu kompilacji (`tar`), poza APK.

## 9. Zależności zewnętrzne
| Zależność | Do czego | Stan |
|---|---|---|
| Klucz Google Gemini (darmowy) | laboratorium z modelem, zdjęcia/skany, nagrania, jakość rozmów, tłumaczenia | wpisujesz sam w aplikacji |
| Serwer głosu XTTS na Twoim komputerze | klon głosu w rozmowie i wideo | pliki gotowe, uruchomienie — Twoja decyzja |
| Token OAuth Google | Gmail, Kalendarz | brak — integracja niepołączona |
| Dokumentacja API AUREU | konektor AUREU | brak |
| Konto WhatsApp Business (Cloud API) | konektor WhatsApp | brak |
| macOS | kompilacja iOS | brak |

## 10. Zrzuty ekranu
`ALTER-rc3-ekrany.png` — 20 nowych ekranów (pulpit, mapa jasna i ciemna, lista, obszar, Rozwijaj, Laboratorium, „Co ALTER o mnie rozumie”, nauka z PDF, zgoda, kreator, Fabryka, Centrum rozmów, Przygotuj mnie, Centrum kosztów, Mój głos, Wideo, Połączenia, Cykl sprzedaży, pomoc).

## 11–13. Nagrania (zasoby z APK, model = atrapa, oznaczone w kadrze)
- `ALTER-rc3-nagranie-mozg.mp4` (45 s): mapa, przybliżenie, Rozwijaj → podgląd → zatwierdzenie, powiązanie z danych, lista, Laboratorium (symulacja i wywołanie), „Co ALTER o mnie rozumie”.
- `ALTER-rc3-nagranie-nowa-reprezentacja.mp4` (34 s): 12 kroków kreatora, test, aktywacja PIN-em.
- `ALTER-rc3-nagranie-rozmowy-rownolegle.mp4` (29 s): 4 rozmowy (EN/DE/AR/ZH), kolizja terminu, zatrzymana odpowiedź, ochrona przed powtórzeniem, przejęcie, zakończenie, globalny STOP.

## 14. Przykładowe wideo wygenerowane przez ALTER
`ALTER-wiadomosc-pl.mp4` (12,3 s, 720×1280): Twoja głowa 3D ze zdjęcia, Twój klon głosu (XTTS), napisy, znak „Cyfrowa reprezentacja AI · Michał Gajda”. **Plik prywatny** — przekazany tylko Tobie, nie ma go w repozytorium ani w żadnym publicznym miejscu.

## 15–16. APK
`ALTER-AI-1.0.0-rc.3.apk`, SHA-256 `b181182f9c731ff77149789c0be354d113543d96fa2128a2ec4ed9d0969123c2`, `build-info.json` z wersją i commitem (widoczne w ☰ → Aktualizacje).

## 17. Instrukcja testu na telefonie
`TESTY-TELEFON.md`, sekcja **R** (16 punktów, ok. 25 min), potem A–F.

## 18. Decyzje Stwórcy
1. **Klucz Gemini** — wpisz w ☰ → Silnik AI i modele (https://aistudio.google.com/apikey). Odblokowuje testy 5 kryteriów rozszerzeń i 5 pierwotnych.
2. **Serwer głosu** — czy uruchamiamy go na stałe na Twoim komputerze (Windows: `start-voice-windows.ps1`)?
3. **Integracje** — czy ALTER ma w ogóle łączyć się z Gmailem i Kalendarzem (4.12 zdecydowałeś, że nie zajmuję się Twoimi skrzynkami); AUREU — potrzebna dokumentacja API; WhatsApp — czy zakładamy konto Business.
4. **Etap D** — czy zaczynamy od Android Keystore + biometrii, czy od walidacji z prawdziwym modelem (po kluczu).
5. **Odbiór modułów** — po teście na telefonie: które moduły oznaczyć jako ODEBRANE.

## 19. Propozycja następnego etapu (D)
1. Walidacja z prawdziwym modelem: laboratorium, odczyt zdjęć i skanów, transkrypcja, jakość negocjacji, deklaracja języków dopiero po teście (domyka E17, E18, E27, E43, E51 + 5 pierwotnych).
2. Moduł natywny: Android Keystore (owinięcie klucza) i odblokowanie biometrią (E68 + kryterium 20).
3. Komunikacja agent–agent przez kartę sterowania (11), podsumowanie tygodnia (17), wiele wizytówek (15), ocena wierności klona (04).
4. Integracje — wyłącznie po decyzjach z punktu 18.3.

## 20. Zasady zachowane w tym etapie
Nic nie opublikowano (sklep, publiczne repozytorium, usługa). Żadnej płatnej usługi. Wizerunek, głos i nagrania wyłącznie w katalogu prywatnym poza repozytorium. Klucze API nie trafiają do kodu, logów ani APK (sprawdzane przy każdej kompilacji). Żadnych testowych wiadomości do rzeczywistych kontrahentów. Serwery uruchomione do testów zostały zatrzymane.
