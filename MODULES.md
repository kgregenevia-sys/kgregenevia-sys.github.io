# ALTER AI — rejestr modułów

Statusy: **WDROŻONE** (działa i przetestowane), **CZĘŚCIOWO**, **ZABLOKOWANE** (z powodem), **PLAN**.
Kolejność wdrażania jest modułowa — kolejny moduł nie przerywa poprzednich.

| # | Moduł | Status v0.4.0 | Dowód / uwagi |
|---|---|---|---|
| 1 | Security Layer | WDROŻONE | PIN + AES-GCM, wyłącznik, stop nasłuchu, kopia szyfrowana, log zdarzeń; v0.4: zmiany uprawnień agenta tylko z PIN-em (verifyPin) |
| 2 | Brain Engine | WDROŻONE | Gemini/OpenAI/Claude, streaming, routing, Deep Analysis, przełączanie dostawcy |
| 3 | Brain Studio | WDROŻONE | edytor, import, blokada przejęcia uprawnień, wersje, diff, rollback |
| 4 | Brain Evolution | CZĘŚCIOWO | doradca „co mi wkleić”, propozycja nowej wersji mózgu do zatwierdzenia; brak testów A/B mózgów |
| 5 | Personal Memory | WDROŻONE | typy pewności, „zapamiętaj”, „co ustaliliśmy” ze źródłem, wyszukiwanie z odmianą polską |
| 6 | Life Management + Proactive | WDROŻONE | zadania, przypomnienia systemowe, briefing |
| 7 | Live Conversation | CZĘŚCIOWO | natywne STT/TTS, bez rąk; v0.4: automatyczny język każdego zdania, mowa Twoim głosem (serwer); brak przerywania głosem (echo) |
| 8 | Identity Scanner | WDROŻONE | 7 ujęć geometrii + 10 min + 8 s mowy, kontrola jakości, profil mimiki |
| 9 | Digital Human 3D | CZĘŚCIOWO→rozbudowane | v0.4: boki twarzy teksturowane z ujęć lewo/prawo/góra/dół skanu (bez szwów, test syntetyczny), wizemy w 17 językach grane Twoimi kształtami ust, miny sterowane treścią ([[emocja]]), skóra (sheen), odblaski oczu. Tył głowy nadal nie jest fotograficzny |
| 10 | Voice Identity (Voice Engine) | **WDROŻONE (prototyp)** | XTTS-v2 open source, 0 zł: klon z 23 s nagrania, 12 języków wygenerowanych, podobieństwo do oryginału 0,70–0,85 (inny głos 0,48; Ty vs Ty 0,96). Serwer: server/voice (token, czyszczenie, rozwój profilu za zgodą). Licencja XTTS niekomercyjna — do komercjalizacji wymiana silnika (OpenVoice V2, MIT) bez zmian w aplikacji |
| 10a | Multilingual Engine | WDROŻONE | 17 języków syntezy, wykrywanie języka bez sieci, wybór stały/auto w API Hub |
| 11 | Floating Human | WDROŻONE (Android) | okno nad aplikacjami + usługa pierwszoplanowa; iOS — PLAN |
| 12 | Screen Awareness | WDROŻONE (Android) | usługa dostępności, bez haseł i aplikacji finansowych, tylko na pytanie |
| 13 | Learning (Uczmy się razem) | WDROŻONE | 5 tematów nauki (nowy: „Jak negocjuję i decyduję”), wklejona wiedza, analiza, rozmowa |
| 13a | **Learning Engine (styl)** | WDROŻONE | obserwacje stylu liczone lokalnie, propozycja profilu (komunikacja, negocjacje, decyzje, myślenie) → akceptacja właściciela → mózg; historia i cofnięcie |
| 14 | Spirit & Style | WDROŻONE | duch i styl jako sekcja mózgu + sukcesy z pamięci |
| 15 | **Global Digital Representative** | **WDROŻONE (kod + testy), wdrożenie publiczne: DO DECYZJI** | aplikacja: ekran wizytówki, eksport pakietu z blokadą danych poufnych, podgląd mózgu biznesowego, QR; serwer: server/card (Apps Script). 15 testów akceptacyjnych (PL/EN/DE/FR/AR/ZH) |
| 16 | **API Hub** | WDROŻONE | jeden rejestr silników (modele, głos, słuch, postać), wymiana bez przebudowy, test serwera głosu, klucze tylko w magazynie telefonu |
| 17 | **Agent Engine** | WDROŻONE | akcje e-mail, WhatsApp, SMS, telefon, kalendarz, nawigacja, strona, zadanie, udostępnianie — przygotowanie przez model, wykonanie wyłącznie po kliknięciu; uprawnienia z PIN-em; historia |
| — | iOS | ZABLOKOWANE | brak prywatnego repozytorium GitHub (budowa na macOS); instalacja: Sideloadly + Apple ID (7 dni) |
| — | Synchronizacja urządzeń | ZABLOKOWANE | brak backendu; obecnie szyfrowana kopia plik→plik |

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
