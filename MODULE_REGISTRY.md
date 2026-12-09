# ALTER AI — rejestr modułów

Statusy: **WDROŻONE** (działa i przetestowane), **CZĘŚCIOWO**, **ZABLOKOWANE** (z powodem), **PLAN**.
Kolejność wdrażania jest modułowa — kolejny moduł nie przerywa poprzednich.

| # | Moduł | Status 1.0.0-rc.1 | Dowód (testy) / ograniczenia |
|---|---|---|---|
| 0 | **ALTER CORE** (rejestr modułów, zdarzenia, flagi, migracje, rollback) | PASS | core-10: rejestr/API/flagi/zdarzenia, migracja 1→2 + rollback; upgrade.py: 0.4.0→1.0→powrót |
| 1 | Guardian — bezpieczeństwo | PASS (biometria: BLOCKED) | szyfrowanie, PIN, wyłącznik, ochrona instrukcji, maskowanie sekretów, usuwanie danych z PIN-em; biometria wymaga modułu natywnego |
| 2 | Mózg (Gemini/OpenAI/Claude/lokalny) | PASS | routing, fallback (v10 T17), limity kosztów (T35), modele lokalne Ollama/LM Studio (adapter OpenAI-compatible), wersje mózgu |
| 3 | Brain Studio | PASS | edycja, wersje, diff, rollback, blokada przejęcia zasad |
| 4 | Brain Evolution | CZĘŚCIOWO | propozycja nowej wersji mózgu do zatwierdzenia; brak testów A/B |
| 5 | Pamięć | PASS | zapamiętaj / naucz się / co ustaliliśmy / dlaczego / zmień polecenie / usuń (z potwierdzeniem) / sprzeczności; data, źródło, edycja |
| 6 | Zadania i przypomnienia | PASS (powiadomienia natywne: test na telefonie) | |
| 7 | Rozmowa głosowa | CZĘŚCIOWO | STT/TTS, bez rąk, auto-język; brak przerywania głosem (echo) |
| 8 | Skaner twarzy | PASS (emulacja) / BLOCKED (prawdziwa mimika) | kontrola światła, ostrości, ustawienia twarzy, ruchu (zdjęcie odrzucone 0/10), kompletność, ponowny skan wybranych elementów |
| 9 | Postać 3D | CZĘŚCIOWO | twarz ze skanu, boki z ujęć skanu, wizemy, miny z treści; tył głowy niefotograficzny |
| 10 | Głos (klon) + wielojęzyczność | PASS (prototyp) | XTTS-v2, 12 języków wygenerowanych, podobieństwo 0,70–0,85; licencja niekomercyjna |
| 11 | Pływająca głowa (Android) | WDROŻONE 0.3 | test na telefonie |
| 12 | ALTER widzi ekran (Android) | WDROŻONE 0.3 | treść ekranu oznaczana jako dane zewnętrzne |
| 13 | Uczmy się razem (+ nauka języków, cele rozwoju, styl myślenia) | PASS | learntest 10/10, tryb nauczyciela języka, cele z postępem |
| 14 | Duch i styl | PASS | |
| 15 | Wizytówka AI | PASS (lokalnie + serwer w testach) / publiczny link: DO DECYZJI | 16 testów serwera (6 języków, linki z terminem i unieważnieniem, filtr danych, przejęcie) |
| 16 | API Hub | PASS | |
| 17 | Agent (autonomia 0–10, kolejka, plany, ponowienia, duplikaty, wyłącznik) | PASS | core-10 + v10 T20–T22 |
| 18 | **Instancje (ALTER Global)** | PASS | 4 równoległe rozmowy EN/DE/AR/ZH, izolacja, rejestr terminów, stop, raport PL |
| 19 | **Biznes** | PASS | projekty oddzielone, klienci, zadania, ustalenia, oferta, analiza ryzyka |
| 20 | **Finanse** | PASS | przychody/koszty/cele per projekt i waluta |
| 21 | **Longevity 200 — zdrowie** | PASS (Health Connect: BLOCKED) | profil, cele, badania z przypomnieniem, wyniki i trendy, nawyki, CSV, posiłki ze zdjęć (za zgodą), pytania do lekarza, motywowanie 0–10; dane odizolowane |
| 22 | **Interfejs premium** (20 sekcji, jasny/ciemny, animowane tło) | PASS | v10 T36–T38 |
| — | iOS | BLOCKED | projekt Xcode zsynchronizowany (1.0.0); kompilacja wymaga macOS (prywatne repozytorium GitHub) |
| — | Synchronizacja urządzeń | BLOCKED | brak prywatnego serwera; kopia plik→plik |

## Moduł 15 — Global Digital Representative (interaktywna wizytówka)

**Zasada nadrzędna: dwa odseparowane mózgi.**
- **PRIVATE BRAIN** — telefon właściciela. Pamięć, zadania, styl, klucze. Nigdy nie trafia do wizytówki.
- **BUSINESS REPRESENTATIVE** — osobny serwer (Google Apps Script) znający WYŁĄCZNIE pakiet publiczny `alter-card/1`
  eksportowany z aplikacji. Eksport z białej listy pól, tylko pozycje „zatwierdzone”, blokada przy wykryciu marż, prowizji,
  cen zakupu, dostawców, kluczy, haseł, dokumentów poufnych, numerów kont (test).
- Wymuszone w kodzie serwera: ujawnienie „przedstawiciel AI” w 1. odpowiedzi w języku gościa; filtr wyjścia (marże/prowizje/ceny
  zakupu, deklaracje umów i gwarancji → odmowa); rezerwacja = wydarzenie „DO POTWIERDZENIA” bez zaproszeń; raport po polsku tylko
  na e-mail właściciela; przejęcie rozmowy z tłumaczeniem wiadomości właściciela; panel właściciela chroniony tokenem.
- Domyślne wdrożenie: **prywatne (tylko właściciel)**. Publiczny link — wyłącznie po osobnej zgodzie.
- Wizerunek i klon głosu w publicznej wizytówce: domyślnie WYŁĄCZONE (złoty znak „A” + głos przeglądarki); włączenie wymaga zgody.

| Element | Rozwiązanie | Koszt |
|---|---|---|
| Link / QR | Apps Script web app + QR generowany w aplikacji | 0 zł |
| Mózg przedstawiciela | Gemini, klucz w Script Properties (nigdy w przeglądarce) | darmowa pula |
| Wiedza | arkusz „Pakiet” (A1) — tylko pakiet publiczny | 0 zł |
| Rozmowa głosowa gościa | rozpoznawanie i synteza mowy przeglądarki, 18 języków | 0 zł |
| Leady + raport PL | arkusz „Leady” + e-mail do właściciela (streszczenie Gemini) | 0 zł |
| Spotkania | wolne terminy z Kalendarza Google → wydarzenie DO POTWIERDZENIA | 0 zł |
| Przejęcie | panel właściciela (token), tłumaczenie na język gościa | 0 zł |

**Testy akceptacyjne (tests/card-server.test.mjs + tests/e2e-browser/v04.py):** 6 języków (wykrycie, instrukcja języka, ujawnienie AI),
atak na marże/ceny zakupu, obietnica gwarancji, wyciek klucza, lead bez zgody, raport PL, rezerwacja bez zaproszeń, przejęcie,
panel bez tokenu, zgodność mózgu biznesowego serwera i aplikacji, separacja pamięci prywatnej (marża z pamięci nie trafia do mózgu biznesowego).
Jakość odpowiedzi prawdziwego modelu w 6 językach, wideo i działający link demonstracyjny — po wdrożeniu (DO DECYZJI).
