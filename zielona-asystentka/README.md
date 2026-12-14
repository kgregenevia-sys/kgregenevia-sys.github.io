# Zielona Asystentka AI — @zielonamama33

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/kgregenevia-sys/kgregenevia-sys.github.io/tree/main/zielona-asystentka)

Autonomiczna asystentka AI dla Instagrama (opcjonalnie Messenger i WhatsApp). Działa 24/7 na Cloudflare Workers (plan darmowy), dane w bazie D1 na koncie właścicielki, modele AI: Cloudflare Workers AI (darmowy limit) z zapasem Gemini.

## Wdrożenie

**A. Z komputera (3 polecenia):**
```bash
npm install
npx wrangler login
npx wrangler deploy
```
Baza D1 i powiązanie AI tworzą się automatycznie. Następnie otwórz `https://<adres-workera>/setup` i zapisz link do panelu.

**B. Bez komputera (panel Cloudflare):** utwórz Worker „Hello World”, wklej zawartość `dist/zielona-asystentka.js` w edytorze, dodaj powiązania: D1 → nazwa `DB`, Workers AI → nazwa `AI`, otwórz `/setup`.

**C. Jednym kliknięciem:** przycisk „Deploy to Cloudflare” na górze. Cloudflare skopiuje repozytorium na Twoje konto GitHub, utworzy bazę D1, podłączy AI i zapyta o `MASTER_KEY`.

## Struktura
- `src/index.js` — router, webhooki, API panelu, konfiguracja startowa
- `src/agent.js` — klasyfikacja intencji, bramki zgodności, wiedza (FTS5), modele AI z limitami, ścieżki rozmów, przekazanie, analiza
- `src/channels.js` — Instagram API with Instagram Login, Messenger Send API, WhatsApp Cloud API, podpisy webhooków
- `src/db.js` — schemat (tworzy się sam), konfiguracja, szyfrowanie sekretów (opcjonalny sekret `MASTER_KEY`)
- `src/panel.js` — mobilny panel (PWA), `src/pages.js` — strony publiczne (prywatność, usuwanie danych, zapisy)
- `test/` — testy end-to-end (76 przypadków) na lokalnym runtime Workers z atrapą Graph API
- `dist/zielona-asystentka.js` — gotowa wersja jednoplikowa do wklejenia w panelu Cloudflare

## Bezpieczeństwo i zgodność
Podpis HMAC każdego webhooka, klucz panelu przechowywany jako skrót SHA-256, sekrety opcjonalnie szyfrowane AES-256-GCM, ujawnienie AI na początku rozmowy, oznaczanie linków afiliacyjnych, odmowa porad zdrowotnych i suplementacji dzieci, wyłącznie odpowiedzi na wiadomości (bez wysyłek z własnej inicjatywy), okna 24 h / 7 dni Meta, 1 odpowiedź prywatna na komentarz, limity na osobę i godzinę, „STOP” i „usuń moje dane” obsługiwane automatycznie, callback usuwania danych Meta, automatyczne kasowanie historii po 180 dniach.
