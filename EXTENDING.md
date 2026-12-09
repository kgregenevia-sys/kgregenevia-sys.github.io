# Rozbudowa ALTER (nowy moduł)

1. Logika w `src/<moduł>.js` — korzysta z `store` (kolekcje), `engine.callWithFallback` (modele), `core.emit` (zdarzenia).
2. Nowa kolekcja: dodaj do `COLLECTIONS` w `store.js`, podnieś `DB_VER`, dopisz migrację w `core.js` (`MIGRATIONS`, `SCHEMA`).
3. Rejestracja: wpis w `src/modules.js` (`id`, `version`, `api: '1.0'`, `collections`, `permissions`, `section`).
4. Ekran: funkcja `render<Moduł>(m)` w `main.js`, wpis w `DRAWER` i w mapie `renderTab`.
5. Testy: jednostkowe w `tests/*.test.mjs` (warstwa danych przez `fake-indexeddb`), przeglądarkowe w `tests/e2e-browser/`.
6. Bramka: `npm test` + `v10.py` (nawigacja, martwe przyciski, małe ekrany) + regresja → wpis w `TEST_RESULTS.md`, `CHANGELOG.md`.
Zasady: bez atrap — niepodłączona integracja pokazuje swój stan; uprawnienia modułu nie rozszerzają się przy aktualizacji.
