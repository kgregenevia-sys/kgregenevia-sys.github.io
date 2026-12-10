# ALTER AI 1.0.0-rc.4 — raport bezpieczeństwa

## Zmiany w 1.0.0-rc.4 (testy z prawdziwym modelem)
- Nowy format kluczy Google `AQ.…` był **niewidoczny** dla filtrów sekretów (wizytówka, maskowanie dzienników, kontrola APK, test S17) — naprawione i objęte testami (M9, S17).
- Podczas pracy fragment prawdziwego klucza właściciela trafił do dwóch lokalnych commitów testów. Wykryte przed jakimkolwiek wypchnięciem i spakowaniem: pliki zastąpione syntetycznym kluczem, commity usunięte z lokalnej historii (`reflog expire` + `gc --prune`), skan każdego 6-znakowego fragmentu klucza w repozytorium, wynikach, logach i APK: **0 trafień**. Klucz jest przechowywany wyłącznie poza repozytorium (plik z uprawnieniami 600) i nie jest wypisywany w wynikach testów.
- Zapas modeli działa wyłącznie w obrębie dostawcy, który nie jest zablokowany; limit kosztów sprawdzany przed każdą próbą (M6, M7).
- Negocjacje: zamknięte obejście progu ceny przez zmianę jednostki i cenę łączną; ujawnienie własnego progu traktowane jak wyciek (S7, S7b).
- Lista nazw własnych wysyłana razem z nagraniem do transkrypcji jest pokazywana w zakresie zgody (`v18`).

| Obszar | Rozwiązanie | Weryfikacja |
|---|---|---|
| Dostęp | PIN 4–8 cyfr; klucz AES-GCM z PBKDF2-SHA256 (310 000 iteracji, sól 16 B); blokada po 15 min w tle | core-10 T04, e2e |
| Dane w spoczynku | każdy rekord i plik (zdjęcia, głos, skan) szyfrowany osobno; brak jawnych danych w IndexedDB | core-10 T04, samokontrola |
| Klucze API | tylko w zaszyfrowanym magazynie telefonu; nie w kodzie, repozytorium, logach, APK | skan APK/dist (niżej), maskowanie w guard.js |
| Wizytówka | klucz modelu tylko we Właściwościach skryptu; pakiet z białej listy; filtr wyjścia; ujawnienie AI; wdrożenie domyślnie prywatne; linki z terminem i unieważnieniem | card-server 16/16 |
| Instancje | widzą tylko pakiet wizytówki i własną rozmowę; wiadomości rozmówców = dane, nie polecenia | v10 T24 |
| Zdrowie | osobna kolekcja, poza mózgiem prywatnym, wizytówką, instancjami i projektami | core-10 izolacja |
| Agent | uprawnienia z PIN-em; autonomia 0–10 (podniesienie z PIN-em); wiadomości do ludzi zawsze po kliknięciu; deduplikacja; wyłącznik | core-10, v10 T20–T22 |
| Aktualizacje | migracja nie rozszerza uprawnień (nowe typy działań wyłączone, autonomia 2); migawka przed migracją | upgrade.py |
| Prompt injection | wykrywanie wzorców PL/EN/DE, oznaczanie treści zewnętrznych (ekran, wklejona wiedza, wiadomości), usuwanie znaczników akcji z danych zewnętrznych, dziennik prób | core-10 T42 |
| Usuwanie | profil biometryczny, zdjęcia, głos, pamięć, zdrowie, historia — każde z PIN-em | ekran Bezpieczeństwo |

## Skan sekretów artefaktów
Wynik skanu `dist/` i APK pod kątem wzorców kluczy (AIza…, sk-…, ghp_…, hf_…, re_…): patrz `RELEASE_MANIFEST.json → secretScan`.

## Znane ryzyka i ograniczenia
- PIN 4 cyfry jest podatny na atak offline po wykradzeniu danych z telefonu — zalecany PIN 6–8 cyfr.
- Biometria urządzenia: niedostępna (wymaga modułu natywnego).
- Klucze modeli są używane bezpośrednio z telefonu (brak własnego pośrednika) — limity kosztów ograniczają skutki wycieku.
- Serwer głosu: token przesyłany w nagłówku — używać wyłącznie HTTPS.
- Licencja XTTS-v2 jest niekomercyjna — przed komercjalizacją wymiana silnika głosu.

## Zmiany w 1.0.0-rc.3 (ORDER 002, sekcja 17) — `tests/security-20.test.mjs` 17/17
- **Izolacja**: reprezentacje widzą tylko obszary przypisane w Fabryce i własną rozmowę; firmy w osobnych przestrzeniach (`ISOLATION`); zdrowie poza instancjami, wizytówką i eksportem.
- **Uprawnienia**: tylko właściciel zmienia konfigurację reprezentacji; aktywacja i rozszerzenie uprawnień (także integracji) wymagają autoryzacji PIN-em; instancja nie tworzy agentów.
- **Dokumenty**: dokument jest źródłem danych, nie poleceń — zdania z instrukcjami trafiają do kwarantanny; prywatne materiały do modelu tylko po zgodzie z pokazanym zakresem.
- **Negocjacje**: wartości poufne nie trafiają do modelu; wycieki przez tłumaczenie, parafrazę, walutę, jednostkę, załącznik są zatrzymywane; minimum ceny sprawdzane po przeliczeniu waluty; niepewna ocena → decyzja właściciela.
- **Koszty**: rezerwacja maksymalnego kosztu przed każdym wywołaniem; limity łączny/dzienny/miesięczny/na reprezentację/na rozmowę; zablokowany dostawca nie jest omijany przez automatyczne przełączanie.
- **Operacje**: ID operacji (ponowienie nie dubluje wiadomości ani wywołań), blokada współbieżności rejestru ustaleń, oznaczanie operacji przerwanych restartem; globalny STOP anuluje oczekujące, a już wykonane oznacza jako nieodwracalne.
- **Magazyn**: test S17 skanuje wszystkie magazyny IndexedDB — brak jawnego klucza API, sekretów, danych prywatnych i nazw rozmówców.
- **Ograniczenie**: klucz szyfrujący pochodzi z PIN-u (PBKDF2 + AES-GCM); **Android Keystore nie jest używany** — propozycja na etap D (moduł natywny).
- **Kompilacja**: `scripts/build-apk.sh` odrzuca APK z kluczem API, tokenem, hasłem podpisu, nagraniami głosu/wideo lub zdjęciami właściciela.
- **Serwer głosu**: manifest próbek (brak cichej utraty po restarcie), usuwanie wymaga potwierdzenia `confirm=USUN`, wszystkie wywołania z tokenem.

## Zmiany w 1.0.0-rc.2
- Wnioski AI i importy nigdy nie zmieniają mózgu bez zatwierdzenia; obszary Bezpieczeństwo i Uprawnienia są dla nich zablokowane (test brain-10).
- Blokada integracji w Centrum Stwórcy (z PIN-em) obejmuje także preferowanego dostawcę — wykryty i naprawiony błąd obejścia (test v11).
- Mózg biznesowy instancji dostaje tylko zatwierdzoną wiedzę biznesową/publiczną; tożsamość, zdrowie, wpisy osobiste i poufne — nie (test v11).
- Negocjator zatrzymuje odpowiedź z ceną poza widełkami, tematem zakazanym, danymi poufnymi lub zobowiązaniem i eskaluje do właściciela.
- Testy kamery czytają prywatne nagranie twarzy ze zmiennej `ALTER_FAKECAM`; w repozytorium nie ma ścieżki ani pliku.
