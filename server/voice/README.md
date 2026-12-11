# ALTER Voice Server (rc.5)

Prywatny serwer Twojego głosu dla aplikacji ALTER. Działa na Twoim komputerze (Windows/Linux), próbki głosu nie opuszczają tego katalogu.

## Silniki i licencje (stan sprawdzony 11.12.2026)

| Silnik | Plik | Licencja | Użycie komercyjne | Języki | Wymagania (CPU) | Zmierzone w ALTER |
|---|---|---|---|---|---|---|
| XTTS-v2 (Coqui) | `app.py` | Coqui Public Model License 1.0 | **NIE** — tylko niekomercyjne; działalność przynosząca przychód jest wykluczona | 17 (pl, en, de, fr, es, it, pt, nl, cs, tr, ru, ar, zh, ja, ko, hu, hi) | ≥ 8 GB RAM, model ~1,9 GB | wierność DE 80/100; 23,7 s mowy w 72 s (2 rdzenie) |
| Chatterbox Multilingual (Resemble AI) | `app_chatterbox.py` | MIT | **TAK** | 23 (m.in. pl, en, de, fr, es, it, pt, nl, tr, ru, ar, zh, ja, ko, hi; **bez cs i hu**) | ≥ 16 GB RAM zalecane (na 8 GB proces został zabity przez brak pamięci po syntezie) | wierność PL 87/100, DE 79/100; ~60 s na 7 s mowy (2 rdzenie) |

* Chatterbox dodaje do każdego nagrania niesłyszalny znak wodny PerTh — zgodne z zasadą oznaczania treści AI.
* Aplikacja pokazuje licencję aktywnego silnika (Mój głos) i ostrzega przed wysłaniem wiadomości handlowej Twoim głosem, gdy silnik jest niekomercyjny.
* To nie jest porada prawna — przy wątpliwościach co do „użycia komercyjnego” skonsultuj prawnika.

## Instalacja na Windows

1. Python 3.11–3.13, katalog `C:\alter-voice` z plikami `app.py`, `app_chatterbox.py`, `requirements.txt`.
2. XTTS: `python -m venv venv; .\venv\Scripts\pip install -r requirements.txt`
3. Chatterbox (osobne środowisko — inne wersje torch/transformers):
   `python -m venv venv-chatterbox; .\venv-chatterbox\Scripts\pip install torch==2.6.0 torchaudio==2.6.0 --index-url https://download.pytorch.org/whl/cpu; .\venv-chatterbox\Scripts\pip install chatterbox-tts==0.1.7 fastapi uvicorn python-multipart soundfile`
4. Autostart (PowerShell jako administrator):
   `powershell -ExecutionPolicy Bypass -File start-voice-windows.ps1 -Token "<min. 24 losowe znaki>" -Engine chatterbox`
   — zadanie w Harmonogramie (start po zalogowaniu, restart co minutę po awarii), zapora tylko dla sieci lokalnej i Tailscale, dziennik `voice-server.log` (rotacja > 20 MB).
   `-Status` pokazuje stan, port i ostatnie wpisy; `-Uninstall` usuwa autostart i regułę zapory (próbki zostają).
5. Dostęp z telefonu poza domem: Tailscale na komputerze i telefonie; `tailscale serve --https=443 http://localhost:7860`; w ALTER adres `https://<komputer>.<tailnet>.ts.net`.

## Bezpieczeństwo i obciążenie

* Bez `ALTER_TOKEN` serwer odmawia pracy (503). Token porównywany w stałym czasie; nagłówek `Authorization: Bearer` albo `X-Alter-Token`.
* Kolejka: `ALTER_MAX_QUEUE` (domyślnie 3) syntez naraz w toku/oczekiwaniu; nadmiar → 429 z `Retry-After` (aplikacja odczekuje i ponawia raz).
* Długi tekst dzielony na zdania w limitach znaków danego języka (bez spaCy), łączenie z pauzą 140 ms; nagłówek `X-Text-Parts`.
* Nagranie do `/enroll` maks. 25 MB i tylko z `consent=tak`; pliki tymczasowe `alter-voice-*` sprzątane przy starcie (starsze niż 1 h).
* `/health` zwraca: silnik, licencję, `commercial_use`, kolejkę, próbki, ostrzeżenia. `/diag`: dysk, katalog próbek, statystyki per język.

## Testy (w repozytorium)

* `python server/voice/tests/test_split.py` — dzielenie tekstu (5/5).
* Na żywym serwerze sprawdzono: 401 bez tokenu i ze złym tokenem; 5 równoległych żądań → 3 obsłużone kolejno, 2 × 429 natychmiast; usunięcie starego pliku tymczasowego przy starcie; synteza PL/DE obu silników.
