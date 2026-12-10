# Aktualizacja ALTER AI

## Z 0.4.0 (lub starszej) do 1.0.0-rc.2
1. (Zalecane) Ustawienia → Kopia zapasowa → zapisz plik kopii.
2. Zainstaluj `ALTER-AI-1.0.0-rc.2.apk` na obecną aplikację (ten sam podpis — Android zachowuje dane).
3. Odblokuj PIN-em. Aplikacja sama: robi zaszyfrowaną migawkę danych, migruje schemat 1 → 2, zapisuje historię migracji.
4. Sprawdź: ☰ → Aktualizacje (wersja, schemat 2, historia migracji).

Aktualizacja **nie rozszerza uprawnień agenta**: dotychczasowe uprawnienia zostają, nowe rodzaje działań są wyłączone, autonomia = 2.

## Powrót
- **Dane** (w nowej wersji): ☰ → Aktualizacje → „Przywróć dane sprzed aktualizacji” (PIN).
- **Starsza wersja aplikacji**: Android nie instaluje starszej wersji na nowszą. ☰ → Aktualizacje → „Zapisz kopię sprzed
  aktualizacji do pliku” → odinstaluj ALTER → zainstaluj starszy APK → ekran startowy „Mam kopię z innego urządzenia” → plik + ten sam PIN.
  (Przetestowane: upgrade.py — 0.4.0 → 1.0 → powrót do 0.4.0 z pliku, dane czytelne.)

## Moduły
☰ → Aktualizacje → Moduły: wyłączenie modułu ukrywa go, dane zostają. Moduły rdzenia są zawsze włączone.
