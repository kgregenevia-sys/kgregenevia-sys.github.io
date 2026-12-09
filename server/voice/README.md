# ALTER Voice Server — Twój głos w 17 językach (0 zł)

Silnik: **XTTS-v2** (open source, klonowanie z próbki 6+ s). Języki: pl, en, de, fr, es, it, pt, nl, cs, tr, ru, ar, zh-cn, ja, ko, hu, hi.

## Bezpieczeństwo
- Każde żądanie wymaga tokenu (`ALTER_TOKEN`, nagłówek `Authorization: Bearer …`). Bez tokenu: 401.
- Próbki głosu leżą tylko na tym serwerze (`VOICE_DIR`). **Nigdy w repozytorium.**
- Rozwój profilu (`POST /enroll`) tylko z parametrem `consent=tak` — aplikacja pyta o zgodę przy każdym nagraniu.
- Serwer czyści nagrania: filtr pasmowy, redukcja szumu, usuwanie ciszy, wyrównanie głośności.

## Licencja
XTTS-v2 = Coqui Public Model License (**użytek niekomercyjny**). Do komercjalizacji: wymiana silnika na model z licencją
komercyjną (np. OpenVoice V2 — MIT) z tym samym interfejsem `/tts` — aplikacja nie wymaga zmian.

## Uruchomienie (wybierz jedno)
1. **Prywatny Hugging Face Space (Docker, CPU, darmowy):** nowy Space → SDK „Docker” → **Private** → wgraj `Dockerfile`, `app.py`,
   `requirements.txt` → w ustawieniach Space dodaj sekret `ALTER_TOKEN` → po starcie wyślij nagranie przez aplikację
   (API Hub → „Dodaj do klonu”). Darmowy CPU: ok. 10–30 s na zdanie.
2. **Własny serwer / komputer z kartą graficzną:** `docker build -t alter-voice . && docker run -p 7860:7860 -e ALTER_TOKEN=… -v /dane/glos:/data/voice alter-voice`.
   Z GPU synteza ok. 1–2 s na zdanie.

W aplikacji: ☰ → **Mój głos (klon)** → adres serwera + token → „Sprawdź serwer” → „Powiedz próbkę”.

## API
- `GET /health` → `{ok, engine, license, languages, samples, seconds}`
- `POST /tts` `{text, language, speed}` → `audio/wav` (nagłówek `X-Synth-Ms`)
- `POST /enroll?consent=tak` (multipart `file`) → dodaje oczyszczone nagranie do profilu
