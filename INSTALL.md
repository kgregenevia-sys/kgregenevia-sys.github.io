# Instalacja

## Android (bez sklepu — plik APK)
1. Skopiuj `ALTER-AI-1.0.0-rc.1.apk` na telefon i otwórz go.
2. Zezwól na instalowanie z tego źródła → Zainstaluj (ostrzeżenie Play Protect: „Zainstaluj mimo to” — aplikacja jest podpisana Twoim kluczem, spoza sklepu).
3. Ustaw PIN (zalecane 6–8 cyfr). Podłącz model: ☰ → Mój mózg → Modele (klucz Gemini: https://aistudio.google.com/apikey).
4. Opcjonalnie: ☰ → Mój głos (serwer głosu, `server/voice/README.md`), ☰ → Moja wizytówka (`server/card/README.md`).

## iPhone
Projekt Xcode (`ios/App`) jest zsynchronizowany z wersją 1.0.0. **Kompilacja wymaga macOS** — przez prywatne repozytorium
GitHub (workflow `.github/workflows/ios.yml` buduje niepodpisany IPA) i instalację Sideloadly + Apple ID (7 dni). Stan: BLOCKED.
