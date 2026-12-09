# Podłączanie modeli AI

| Dostawca | Klucz | Koszt |
|---|---|---|
| Google Gemini | https://aistudio.google.com/apikey | darmowa pula (limity dzienne) |
| OpenAI | https://platform.openai.com/api-keys | płatne wg zużycia |
| Anthropic Claude | https://console.anthropic.com/settings/keys | płatne wg zużycia |
| Model lokalny | adres serwera Ollama (`ollama serve`, http://IP:11434) lub LM Studio (OpenAI-compatible) | 0 zł za tokeny |

☰ → Mój mózg → Modele → wklej klucz (lub adres) → aplikacja sprawdza go i sama dobiera modele: ekonomiczny i zaawansowany.
**Subskrypcje** (ChatGPT Plus, Claude Pro, Gemini Advanced) nie dają dostępu przez API — potrzebne są klucze API.

- Routing: proste pytania → model ekonomiczny; strategia, analizy, umowy, liczby → zaawansowany; tryb Deep Analysis → dwa
  modele niezależnie + porównanie. Awaria dostawcy → automatycznie następny (fallback).
- Limity kosztów: Mój mózg → Koszty i limity (dzienny/miesięczny USD). Po przekroczeniu płatne modele nie są wywoływane.
- Zmiana modelu nie zmienia pamięci, osobowości ani instrukcji — są w ALTER, nie u dostawcy.
- Model lokalny z telefonu: komputer i telefon w tej samej sieci; adres http w sieci lokalnej może wymagać zgody systemu na ruch bez szyfrowania.
