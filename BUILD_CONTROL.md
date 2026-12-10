# Kontrola kompilacji APK (ORDER 002, sekcja 18)

## Przypadek identycznego SHA-256 w rc.2 — przyczyna

Podczas pracy nad rc.2 jedna z kolejnych kompilacji dała APK o SHA-256 identycznym z poprzednią, mimo zmian w kodzie.

1. `npx cap sync` uruchomiono w powłoce, w której `PATH` wskazywał na Node 22 zamiast Node 24 (`/usr/local/bin`). Capacitor CLI 9 nie działa na tej wersji i zakończył się błędem.
2. Wyjście polecenia było filtrowane (`| grep …`), a kod wyjścia nie był sprawdzany, więc błąd nie był widoczny.
3. `android/app/src/main/assets/public` zawierał zasoby z poprzedniej synchronizacji. Gradle zbudował APK z tych samych starych zasobów, więc wynik był bajt w bajt taki sam.

Błąd wykryło porównanie SHA-256 z poprzednim plikiem. Wydanie rc.2 zbudowano ponownie po ustawieniu poprawnego `PATH`.

## Mechanizm zapobiegawczy: `scripts/build-apk.sh`

| Krok | Co sprawdza | Co zatrzymuje |
|---|---|---|
| 1 | Node ≥ 24, plik podpisu poza repozytorium | zła wersja Node (przyczyna z rc.2) |
| 2 | ta sama wersja w `package.json`, `src/core.js`, `build.gradle` | niespójne numery wersji |
| 3 | czyste drzewo git; commit zapisywany w APK | APK niezgodny z kodem w repozytorium |
| 4 | `rm -rf dist`, `vite build`, `build-info.json` (wersja, commit, czas, hash pakietu JS) | stary `dist` |
| 5 | usunięcie starych zasobów Android, `cap sync` z kontrolą kodu wyjścia, porównanie każdego pliku `dist` z zasobami Android | ciche niepowodzenie synchronizacji |
| 6 | `gradlew clean assembleRelease` | przyrostowa kompilacja ze starych plików |
| 7 | rozpakowanie APK: certyfikat podpisu, `versionCode`/`versionName` z manifestu, `build-info.json` = bieżąca kompilacja, obecność nowych ekranów i workera pdf.js | APK bez nowych funkcji lub z innym podpisem |
| 8 | brak kluczy API, tokenów, hasła keystore, plików głosu/wideo/zdjęć właściciela | wyciek sekretów i materiałów prywatnych |
| 9 | SHA-256 różne od **każdego** wcześniejszego APK w katalogu wyjściowym | powtórka przypadku z rc.2 |

Każdy krok działa w trybie `set -euo pipefail`; pierwszy błąd przerywa kompilację z komunikatem `BŁĄD KOMPILACJI`.

## Użycie

```bash
git commit …   # skrypt odmawia kompilacji z niezatwierdzonymi zmianami
ALTER_KEYSTORE_PROPS=/root/alter-signing/keystore.properties scripts/build-apk.sh /home/claude/out
```

Wynik: `ALTER-AI-<wersja>.apk`, `.apk.sha256`, `.build-info.json`.

Aplikacja pokazuje tę samą wersję i commit w **Ustawienia → Aktualizacje** — po instalacji na telefonie można porównać z `build-info.json`.

## Ograniczenia

- W tym środowisku nie ma KVM, więc emulator Androida nie działa. Testy pakietu uruchamiają zasoby **wyjęte z APK** w Chrome (Playwright) — to sprawdza, że w APK jest właściwy kod, ale nie zastępuje testu na telefonie (WebView, uprawnienia, kamera, mikrofon, powiadomienia).
