# ALTER — instrukcja użytkownika (1.0.0-rc.5)

ALTER to Twoja prywatna cyfrowa reprezentacja na telefonie: rozmawia Twoim stylem, pisze i nagrywa wiadomości Twoim głosem w języku klienta, a każda wiadomość do człowieka wychodzi dopiero po Twojej akceptacji (PIN lub odcisk palca).

## 1. Pierwsze uruchomienie (ok. 30 min, można przerywać)
1. Ustaw PIN — szyfruje wszystkie dane na telefonie.
2. ☰ → **Skanery i profil** → „Kontynuuj” prowadzi przez kolejne kroki; postęp zostaje zapisany.
   - Klucz modelu AI (darmowy Gemini: https://aistudio.google.com/apikey) → ☰ → Silnik AI i modele.
   - Skan twarzy i mimiki (prowadzę głosem), pomiar głosu (czytasz tekst + mówisz 15 s), ruch głowy i spojrzenie (mówisz 20 s), gesty (dłonie w kadrze).
   - Wywiady: osobowość, komunikacja, decyzje, negocjacje, wartości.
   - Konto poczty.
3. Każdy wynik pomiaru i wywiadu **zatwierdzasz** — dopiero wtedy kształtuje Twoją reprezentację. Pomiar ze złą jakością trzeba powtórzyć.

## 2. Odblokowanie odciskiem palca / twarzą
☰ → Bezpieczeństwo → „Włącz odblokowanie biometrią” (potwierdzasz PIN-em). PIN zawsze działa awaryjnie. Dodanie nowego odcisku w telefonie wyłącza biometrię w ALTER — włącz ją ponownie.

## 3. Centrum korespondencji
- **Dodaj konto**: Gmail („Połącz z Google” — systemowe okno zgody) albo poczta domenowa (klucz API Resend). Każde konto to osobna tożsamość i osobna przestrzeń firmy.
- **Pobierz pocztę** → wątek → „ALTER: przygotuj odpowiedź” (czyta cały wątek, pisze w języku rozmówcy, po imieniu) albo „Odpowiedz wideo”.
- Polecenia ukryte w cudzych mailach są oznaczane ⚠ i nie są wykonywane.
- Jeśli ALTER czegoś nie wie (cena, termin), wstawia „[UZUPEŁNIJ: …]” — wysyłka jest zablokowana, dopóki tego nie uzupełnisz.
- **Zatwierdź i wyślij** wymaga PIN-u. Odpowiedź wychodzi zawsze z konta, na które przyszła wiadomość. Status doręczenia: „Odśwież status”.

## 4. Wiadomość wideo Twoim głosem
1. Nowa wiadomość → forma „Wideo” → wpisz polecenie z faktami (np. cena, termin) → „Przygotuj treść”: dostajesz treść po polsku i tłumaczenie.
2. „Wypowiedź z treści” → „Mój głos” → „Wygeneruj film” (postać mówi Twoim głosem z ruchem ust, napisami i stałym znakiem „Cyfrowa reprezentacja AI”).
3. „Podgląd u odbiorcy” → „Zatwierdź i wyślij” (PIN). Film idzie jako MP4; opcjonalnie odnośnik z Twojego Dysku wygasający po 30 dniach („Cofnij dostęp” w każdej chwili).
4. Pamiętaj: wysłanego załącznika ani pobranego filmu nie da się wycofać.
5. Głos: serwer głosu na Twoim komputerze (`server/voice/README.md`). Do wiadomości handlowych używaj silnika **Chatterbox (licencja MIT)** — XTTS pozwala tylko na użycie niekomercyjne; ALTER ostrzega przed wysłaniem.

## 5. Tłumacz na żywo
☰ → Tłumacz na żywo → wybierz język rozmówcy → „Mówię ja (PL)” / „Mówi rozmówca”. ALTER tłumaczy i wypowiada tłumaczenie; czasy każdej tury widać w ☰ → Mój głos → „Rozmowa na żywo — pomiary i języki”. Język jest oznaczony jako działający dopiero po udanej próbie.

## 6. Agenci
☰ → Fabryka reprezentacji: tworzysz wyspecjalizowane wersje siebie (Negocjator, Analityk…) — aktywacja PIN-em. **Współpraca agentów**: przekazujesz zadanie, agent wykonuje, wynik sprawdza inny agent albo Ty. Umowy, płatności, wysyłka do ludzi i zmiany uprawnień zawsze trafiają do Ciebie („Czeka na Ciebie” na pulpicie). „⏹ STOP agentów” zatrzymuje wszystko natychmiast; wznowienie tylko PIN-em.

## 7. Wizytówki
☰ → Moja wizytówka: wiele wizytówek (np. osobno dla EYFEL Niemcy). Wszystkie są prywatne. Publikacja tylko po wpisaniu „publikuję” i PIN-ie; treści poufne (marże, prowizje, dostawcy, ceny zakupu) blokują publikację. „Wycofaj publikację” unieważnia linki.

## 8. Nauka i przegląd
- **Kursy i quizy**: temat → kurs z lekcjami i quizem; błędy wracają w powtórkach po 1, 3 i 7 dniach.
- **Podsumowanie tygodnia**: liczby z Twoich danych; „Opisz mój tydzień” — model dostaje wyłącznie liczby.

## 9. Bezpieczeństwo w skrócie
PIN szyfruje dane; klucze API tylko w zaszyfrowanym magazynie (nigdy w aplikacji ani kopii); globalny STOP na pulpicie; każda wiadomość do człowieka wymaga Twojej akceptacji; cudze polecenia w mailach i dokumentach traktowane jako dane; poczta z domeny tylko 1:1 (bez masowej wysyłki).
