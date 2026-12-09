# ALTER — Wizytówka AI (Moduł 15) na Google Apps Script (0 zł)

## Co robi
Klient otwiera link (bez instalacji), rozmawia pisząc lub głosem w swoim języku z Twoim **autoryzowanym przedstawicielem AI**.
Przedstawiciel zna tylko pakiet publiczny z aplikacji, kwalifikuje klienta, proponuje spotkanie, zbiera kontakt (za zgodą),
a Ty dostajesz raport po polsku na e-mail z linkiem „Przejmij rozmowę”.

## Wdrożenie (jednorazowo, ok. 10 min)
1. Nowy Arkusz Google „ALTER — Wizytówka” → Rozszerzenia → Apps Script.
2. Wklej pliki: `Code.gs`, `Index.html`, `Admin.html`; w Ustawieniach projektu włącz „Pokaż plik manifestu” i wklej `appsscript.json`.
3. Uruchom funkcję `setup` (zgody Google: arkusz, poczta do Ciebie, kalendarz, połączenia zewnętrzne).
4. Ustawienia projektu → Właściwości skryptu → dodaj `GEMINI_KEY` (klucz z https://aistudio.google.com/app/apikey).
5. W aplikacji ALTER: ☰ → Wizytówka AI → „Sprawdź i eksportuj pakiet” → „Kopiuj” → wklej do arkusza „Pakiet”, komórka A1.
6. Wdróż → Nowe wdrożenie → Aplikacja internetowa → Wykonaj jako: Ja → **Kto ma dostęp: Tylko ja** (test prywatny).
7. Skopiuj adres `…/exec` do aplikacji (Wizytówka → Link i kod QR).

**Publiczny dostęp** („Każdy”) zmieniasz sam w kroku 6 — dopiero po swojej decyzji. Do tego czasu link działa tylko dla Ciebie.

## Gwarancje w kodzie (testy: `tests/card-server.test.mjs`)
- Klucz modelu tylko w Właściwościach skryptu — nie ma go w stronie ani w odpowiedziach.
- Pierwsza odpowiedź zawsze ujawnia, że to przedstawiciel AI (w języku gościa).
- Filtr wyjścia: marże, prowizje, ceny zakupu, deklaracje umów i gwarancji → uprzejma odmowa i „przekażę właścicielowi”.
- Rezerwacja = wydarzenie „[DO POTWIERDZENIA]” w Twoim kalendarzu, **bez zaproszeń**; potwierdzasz Ty.
- Kontakt zapisywany tylko ze zgodą gościa; raport wyłącznie na Twój adres (brak wysyłki do gości, brak masowej poczty).
- Panel przejęcia chroniony losowym tokenem (`ADMIN_TOKEN`, generuje `setup`).
