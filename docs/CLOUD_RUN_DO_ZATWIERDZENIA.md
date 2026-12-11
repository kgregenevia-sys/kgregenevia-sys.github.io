# ALTER AI — serwer głosu w Google Cloud Run: konfiguracja do zatwierdzenia (rc.6, 11.12.2026)

Status: **przygotowane i przetestowane lokalnie, NIC nie zostało uruchomione w chmurze.** Żaden płatny zasób nie istnieje, żadna próbka głosu nie trafiła do chmury.

## 1. Konfiguracja

| Element | Wartość |
|---|---|
| Projekt | istniejący projekt Google Cloud nr 121783488849 (konto kg.regenevia@gmail.com) — bez nowych kont i subskrypcji |
| Region | europe-central2 (Warszawa) — usługa, obrazy, bucket licznika, sekret, funkcja wyłącznika |
| Usługa | Cloud Run `alter-voice`, 4 vCPU / 8 GiB, min. 0 / maks. **1** instancja, **1** żądanie naraz, limit czasu 10 min |
| Rozliczanie | za czas obsługi żądań (CPU tylko w trakcie pracy), skala do zera — bezczynność = 0 zł za moc |
| Dostęp | **bez dostępu publicznego** (`--no-allow-unauthenticated`): wpuszcza tylko konto `alter-phone` (Twój telefon) + token aplikacji z Secret Manager |
| Silnik | Chatterbox Multilingual **V3** (Resemble AI, licencja MIT — użycie komercyjne dozwolone), wagi przypięte do rewizji `5bb1f6e…`, biblioteka do commitu `ab55923…` |
| Obraz | Artifact Registry `alter` (Warszawa), zasada: trzymaj 2 ostatnie wersje |
| Wymienność | aplikacja zna dostawców `gcp-cloudrun` i `url` (dowolny serwer z interfejsem ALTER Voice) — zmiana chmury lub silnika bez przebudowy aplikacji |

## 2. Koszty (USD, szacunek ostrożny)

Stawki przyjęte z zapasem (Warszawa = Tier 2): CPU 0,0000336 USD/vCPU·s, RAM 0,0000035 USD/GiB·s → **0,0097 USD za minutę pracy** (0,58 USD/h).

| Pozycja | Miesięcznie |
|---|---|
| Moc obliczeniowa — 1 wiadomość wideo ~30 s (start ~30 s + synteza ~2–2,5 min na 4 vCPU) | ~0,03 USD / wiadomość |
| Rejestr obrazów (~5,6 GB, 0,5 GB gratis) | ~0,51 USD (stałe) |
| Cloud Build (budowa obrazu, maszyna domyślna) | 0 USD — 2 500 min/mies. gratis |
| Secret Manager, Pub/Sub, funkcja wyłącznika, bucket licznika, logi | ~0 USD (w darmowych limitach) |
| Darmowy limit Cloud Run (konto rozliczeniowe) | odlicza ok. 5 USD mocy/mies. (licznik ALTER go NIE odlicza — zawyża) |

Przy limicie 10 USD: ok. **300 wiadomości wideo/mies.** (więcej po odliczeniu darmowego limitu Google).

## 3. Rzeczywiste ograniczenie wydatków (nie tylko powiadomienia)

1. **Konstrukcja**: maks. 1 instancja × 1 żądanie → najwyższe możliwe tempo wydawania 0,58 USD/h.
2. **Twardy limit w serwerze (8 USD/mies.)**: każda sekunda pracy (także start instancji i /health) jest doliczana do licznika w Cloud Storage (zapis warunkowy, bez gubienia sekund przy 2 instancjach). Po przekroczeniu serwer odpowiada **402 zanim uruchomi model**. Gdy licznika nie da się odczytać — odmowa (503), nie praca „na kredyt”.
3. **Budżet 10 USD** (w walucie konta, np. 40 PLN) z progami 50/90/100% → Pub/Sub → funkcja `alter-killswitch`: przy 100% **wyłącza serwer** (skalowanie ręczne 0 instancji; gdyby API odmówiło — odcina ruch z internetu).
4. **Opcjonalnie (Twoja decyzja)**: przy 120% budżetu odłączenie rozliczeń całego projektu. Domyślnie WYŁĄCZONE — odłączenie rozliczeń zatrzymuje wszystko w projekcie.
5. **Telefon**: STOP awaryjny bez PIN-u (natychmiast), start ponownie tylko z PIN-em; każde wywołanie liczone w Centrum kosztów.

Odrzucone żądania bez uprawnień nie docierają do kontenera i nie są rozliczane (usługa niepubliczna).

## 4. Dane biometryczne — przechowywanie, przetwarzanie, usuwanie

- **Co**: wyłącznie nagrania Twojego głosu, które zatwierdziłeś w „Mój głos” (lista w zaszyfrowanej bazie telefonu).
- **Kiedy wysyłane**: tylko po Twojej zgodzie (PIN, zasady `bio-cloud-1`), tylko gdy serwer ich nie ma (po starcie instancji).
- **Transport**: HTTPS (TLS), do usługi niepublicznej (token tożsamości Google + token aplikacji).
- **Przechowywanie**: wyłącznie RAM instancji (katalog tymczasowy w pamięci). Brak dysku, brak bucketa, brak kopii zapasowej, nigdy w obrazie kontenera, nigdy w logach (serwer nie zapisuje treści ani próbek; dziennik żądań wyłączony).
- **Przetwarzanie**: oczyszczenie nagrania (ffmpeg) → wzorzec głosu (12 s) w RAM → synteza → plik audio wraca do telefonu.
- **Usuwanie**: (a) przycisk „Usuń próbki z serwera teraz”, (b) automatycznie po 15 min bez pracy, (c) przy STOP / wyłączeniu instancji (SIGTERM), (d) skala do zera = instancja przestaje istnieć razem z pamięcią.
- **Wycofanie zgody**: aplikacja przestaje wysyłać próbki; dotychczasowe znikają najpóźniej z końcem życia instancji, a „Usuń teraz” kasuje je natychmiast.
- **Znak wodny**: każde nagranie Chatterbox zawiera niesłyszalny znak wodny PerTh (oznaczenie treści AI).

## 5. Co robisz Ty (z telefonu, bez komputera)

1. Włączasz rozliczenia w projekcie: https://console.cloud.google.com/billing/linkedaccount?project=121783488849
2. Otwierasz Cloud Shell (https://shell.cloud.google.com), wklejasz jedno polecenie instalacji (podgląd `DRY_RUN=1` niczego nie tworzy; instalacja wymaga `ZATWIERDZAM=tak`).
3. Pobierasz z Cloud Shell plik `alter-phone-key.json` i importujesz go w ALTER: ☰ → Infrastruktura → Importuj plik klucza; potem usuwasz plik z Cloud Shell.

## 6. Testy (dowody)

| Test | Wynik |
|---|---|
| Serwer w trybie chmurowym (leniwy model, RAM, limit 402, purge, bezczynność, cisza, zapis warunkowy) | 14/14 |
| Wyłącznik budżetu (reguły, wywołanie API v2, obejście przez ruch wewnętrzny, opcja odłączenia rozliczeń) | 7/7 |
| Aplikacja — testy jednostkowe (w tym 10 nowych: klucz, JWT RS256, start/stop, STOP awaryjny, koszty, zgoda, dosyłanie próbek, limit) | 191/191 |
| Ekran „Infrastruktura” w przeglądarce telefonu (atrapa Google) | 14/14 |
| Tor wiadomości wideo z prawdziwym Chatterbox V3 (przechwycona, NIE wysłana) | 9/9 |
| Skrypt instalacji — podgląd z atrapą gcloud | 22 polecenia, bez błędów |

Niezweryfikowane do czasu uruchomienia: budowa obrazu w Cloud Build, rzeczywisty czas startu i syntezy na 4 vCPU, działanie skalowania ręcznego (funkcja oznaczona przez Google jako BETA), opóźnienie danych budżetu.
