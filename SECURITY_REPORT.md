# ALTER AI 1.0.0-rc.2 — raport bezpieczeństwa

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

## Zmiany w 1.0.0-rc.2
- Wnioski AI i importy nigdy nie zmieniają mózgu bez zatwierdzenia; obszary Bezpieczeństwo i Uprawnienia są dla nich zablokowane (test brain-10).
- Blokada integracji w Centrum Stwórcy (z PIN-em) obejmuje także preferowanego dostawcę — wykryty i naprawiony błąd obejścia (test v11).
- Mózg biznesowy instancji dostaje tylko zatwierdzoną wiedzę biznesową/publiczną; tożsamość, zdrowie, wpisy osobiste i poufne — nie (test v11).
- Negocjator zatrzymuje odpowiedź z ceną poza widełkami, tematem zakazanym, danymi poufnymi lub zobowiązaniem i eskaluje do właściciela.
- Testy kamery czytają prywatne nagranie twarzy ze zmiennej `ALTER_FAKECAM`; w repozytorium nie ma ścieżki ani pliku.
