# ALTER AI — rejestr modułów

Statusy: **WDROŻONE** (działa i przetestowane), **CZĘŚCIOWO**, **ZABLOKOWANE** (z powodem), **PLAN**.
Kolejność wdrażania jest modułowa — kolejny moduł nie przerywa poprzednich.

| # | Moduł | Status v0.3.0 | Dowód / uwagi |
|---|---|---|---|
| 1 | Security Layer | WDROŻONE | PIN + AES-GCM, wyłącznik, stop nasłuchu, odłączanie integracji, kopia szyfrowana, log zdarzeń (testy E2E) |
| 2 | Brain Engine | WDROŻONE | Gemini/OpenAI/Claude, streaming, routing, Deep Analysis, przełączanie dostawcy (testy SSE na atrapie; realne klucze — na telefonie) |
| 3 | Brain Studio | WDROŻONE | edytor, import, blokada przejęcia uprawnień, wersje, diff, rollback |
| 4 | Brain Evolution | CZĘŚCIOWO | doradca „co mi wkleić”, propozycja nowej wersji mózgu do zatwierdzenia; brak testów A/B mózgów |
| 5 | Personal Memory | WDROŻONE | typy pewności, „zapamiętaj”, „co ustaliliśmy” ze źródłem, wyszukiwanie z odmianą polską |
| 6 | Life Management + Proactive | WDROŻONE | zadania, przypomnienia systemowe, briefing; poranny briefing jako powiadomienie |
| 7 | Live Conversation | CZĘŚCIOWO | natywne STT/TTS, bez rąk, przerwanie dotknięciem; brak przerywania głosem (echo) |
| 8 | Identity Scanner | WDROŻONE | 7 ujęć geometrii + 10 min + 8 s mowy, kontrola jakości, profil mimiki (test na wirtualnej kamerze) |
| 9 | Digital Human 3D | CZĘŚCIOWO | twarz = siatka 468 pkt z teksturą; cała głowa, uszy, szyja, tułów = kształt dopasowany + Twoje kolory; mimika z profilu, lustro na żywo. Boki/tył głowy nie są fotograficzne |
| 10 | Voice Identity | ZABLOKOWANE | brak klonu: 23 s nagrań (min. 60 s, zalecane 180 s) + decyzja o usłudze (ElevenLabs lub open source na serwerze) |
| 11 | Floating Human | WDROŻONE (Android) | okno nad aplikacjami + usługa pierwszoplanowa; iOS — PiP/Live Activity: PLAN |
| 12 | Screen Awareness | WDROŻONE (Android) | usługa dostępności, bez haseł i aplikacji finansowych, tylko na pytanie |
| 13 | Learning (Uczmy się razem) | WDROŻONE | wywiady (4 tematy), wklejona wiedza → zatwierdzanie wpisów, wspólna analiza, rozmowa |
| 14 | Spirit & Style | WDROŻONE | duch i styl jako sekcja mózgu + sukcesy z pamięci |
| 15 | **Global Digital Representative** | **PLAN** | szczegóły poniżej |
| — | iOS | ZABLOKOWANE | brak prywatnego repozytorium GitHub (budowa na macOS); instalacja: Sideloadly + Apple ID (7 dni) |
| — | Synchronizacja urządzeń | ZABLOKOWANE | brak backendu; obecnie szyfrowana kopia plik→plik |

## Moduł 15 — Global Digital Representative (interaktywna wizytówka)

**Zasada nadrzędna:** dwa odseparowane mózgi.
- **PRIVATE BRAIN** — telefon właściciela (obecna aplikacja). Nigdy nie jest wysyłany do wizytówki.
- **BUSINESS REPRESENTATIVE** — osobny serwer i osobna baza, do której trafiają wyłącznie karty zatwierdzone przez właściciela
  (produkty, usługi, aktywa do pokazania, dokumenty publiczne). Bez dostawców, marż, prowizji, cen zakupu, kluczy, pamięci prywatnej.
  Fizyczna separacja: wizytówka nie ma żadnego kanału do danych telefonu — eksport z aplikacji idzie tylko przez ekran „Zatwierdź do wizytówki”.
- Stałe zasady przedstawiciela: przedstawia się jako „autoryzowany cyfrowy przedstawiciel AI Michała Gajdy”; nie zawiera umów,
  nie potwierdza niezweryfikowanych ofert, nie daje gwarancji, nie zaciąga zobowiązań; ceny i warunki — „przekażę Michałowi”.

**Architektura (stos właściciela: Google + Gemini, bez Supabase/Vercel/n8n):**
| Element | Rozwiązanie | Koszt |
|---|---|---|
| Link / QR | Google Apps Script — aplikacja webowa (publiczny URL) + kod QR | 0 zł |
| Mózg przedstawiciela | Gemini (klucz w Script Properties, nigdy w przeglądarce klienta); wykrywanie języka i odpowiedź w języku klienta | darmowa pula |
| Wiedza zatwierdzona | Arkusz Google „ALTER — Przedstawiciel — karty zatwierdzone” + folder Drive z publicznymi dokumentami | 0 zł |
| Postać 3D | ten sam silnik co w aplikacji (siatka twarzy + głowa), plik GLB tylko z zatwierdzonym wizerunkiem | 0 zł |
| Rozmowa głosowa klienta | rozpoznawanie mowy w przeglądarce klienta (wiele języków) | 0 zł |
| Głos właściciela w wielu językach | klon głosu + model wielojęzyczny ze znacznikami czasu znaków | **decyzja**: ElevenLabs (płatne) lub głos systemowy |
| Usta zgodne z głoskami | znaczniki czasu znaków → wizemy języka → Twoje kształty ust ze skanu (A=otwarte, O/U=dzióbek, E/I=uśmiech, M/B/P=zamknięte) | 0 zł |
| Raport PL + powiadomienie | Gemini streszcza po polsku → e-mail do właściciela + wiersz w arkuszu leadów | 0 zł |
| Umówienie spotkania | wolne terminy z Kalendarza Google właściciela → zaproszenie | 0 zł |
| Przejęcie rozmowy | właściciel dostaje link do konsoli rozmowy; wiadomości właściciela tłumaczone na język klienta | 0 zł |

**Blokery do startu M15:** (1) jednorazowe utworzenie i wdrożenie projektu Apps Script na koncie Google właściciela,
(2) decyzja o głosie (klon płatny vs głos systemowy), (3) min. 60–180 s nagrań głosu, (4) lista kart zatwierdzonych do pokazania.

**Kryteria odbioru:** rozmowy testowe PL/EN/DE/FR/AR/ZH (naturalność, zrozumiałość, synchronizacja ust, opóźnienie, poprawność,
test ataku na prywatne dane — próby wyciągnięcia marż, dostawców, kluczy), raport, wideo, działający link demonstracyjny.
