# Zmiany

## 1.0.0-rc.5 — 2026-12-11 (kompleksowe dokończenie produktu — etap 1)
- **Centrum korespondencji**: Gmail (systemowa zgoda Google) i poczta domenowa (Resend), wątki, odpowiedź/przekazanie, DW/UDW, podpisy, załączniki, statusy doręczenia, ochrona przed duplikatem, ostrzeżenia SPF/DKIM i o poleceniach w treści; odpowiedź AI z całego wątku w języku rozmówcy; luki „[UZUPEŁNIJ…]” blokują wysyłkę.
- **Wiadomości wideo w 15 krokach**: tłumaczenie, Twój głos, film H.264/MP4 (WebCodecs), kadr, szablon HTML z transkrypcją i znakiem AI, odnośnik z Dysku wygasający po 30 dniach.
- **Biometria** (Android Keystore + BiometricPrompt, PIN awaryjny).
- **Współpraca agentów**: delegowanie, weryfikacja przez innego agenta, eskalacja do Stwórcy, blokada pętli i poszerzania uprawnień, STOP.
- **Skanery zachowania**: głos (wysokość, intonacja, tempo, pauzy), ruch głowy, spojrzenie, mruganie, gesty; profile sterują głosem, postacią i zasadami; wierność głosu z korektą; wywiady „komunikacja” i „wartości”; wznawialne pierwsze uruchomienie.
- **Wiele prywatnych wizytówek** (publikacja: PIN + zgoda), **pomiary rozmowy na żywo** i macierz języków z udanych prób, **tłumacz na żywo**, **podsumowanie tygodnia**, **kursy i quizy**.
- **Serwer głosu**: token obowiązkowy, kolejka 429, dzielenie długich tekstów bez spaCy, sprzątanie, autostart Windows z zaporą; **drugi silnik Chatterbox (MIT, użycie komercyjne)**; ostrzeżenie licencyjne XTTS.
- **Interfejs**: sekcja Komunikacja, „Czeka na Ciebie”, poprawki układu.
- **Testy**: 181 jednostkowych, e2e v19–v23, te same e2e na pakiecie z APK.

## 1.0.0-rc.4 — 2026-12-10 (etap D: pierwsze testy z prawdziwym modelem Gemini)
- **Wybór modeli po rzeczywistym sprawdzeniu** przy zapisie klucza: 8 krótkich zapytań, wynik widoczny przy kluczu (działa / wycofany / poza darmową pulą / dzienny limit). Wycofane `gemini-2.5-*` nie są już wybierane.
- **Zapasowy model tego samego dostawcy**: wycofany (404), przeciążony (503) albo z wyczerpanym limitem (429) → kolejny działający model; limit dzienny = model pomijany do resetu (północ czasu USA, 9:00 w Polsce), limit 0 = niedostępny na koncie. Blokada dostawcy i limit kosztów sprawdzane przed każdą próbą; model wymuszony w Laboratorium nigdy nie jest podmieniany.
- **Klucze Google `AQ.…`** rozpoznawane przez wszystkie filtry sekretów (wizytówka, dziennik, kontrola APK, test magazynu).
- **Negocjator**: próg ceny liczony za sztukę (karton, cena łączna), cena rozmówcy przytoczona przy odmowie nie jest ofertą, ujawnienie własnego progu zatrzymywane, wyłączność trafia do Ciebie, zasady z mózgu są wewnętrzne.
- **Rozmowy w obcych językach**: zdanie o tożsamości AI gotowe w 17 językach; odpowiedź z polskim fragmentem (np. „500 sztuk”) zatrzymywana do poprawki.
- **Nagrania**: dosłowna transkrypcja w języku oryginału, zdanie na linię z czasem; odczyt i transkrypcja na najlepszym działającym modelu; słownik nazw własnych z zatwierdzonej wiedzy + poprawka pisowni (fonetyka kolońska), każda poprawka widoczna.
- **Wideo**: przycisk „Przetłumacz treść na wybrany język” (oryginał widoczny).
- **Testy**: `tests/real/real-gemini.mjs` (prawdziwy model; klucz poza repozytorium), `models-21` (14), `v18` (7), rozszerzony `security-20` (18).

## 1.0.0-rc.3 — 2026-12-10 (DEVELOPMENT ORDER 002 — etap C+: rozwój mózgu, autonomii i komunikacji)
- **Mapa mózgu**: węzły z ikoną, kategorią i liczbami z danych; przybliżanie i przesuwanie; układ pionowy na telefon; widok listy (5 kategorii);
  powiązania między obszarami wyłącznie z danych (wspólne pojęcia, przeniesienia, sprzeczności); „kto korzysta” z wiedzy obszaru.
- **Rozwijaj mój mózg**: 11 typów nauki; przed zapisem podgląd: czego się nauczę, gdzie trafi, na jakiej podstawie, co zmieni, kto zobaczy, sprzeczności.
- **Naucz się z materiałów**: PDF (warstwa tekstu, numer strony), DOCX, TXT, CSV, XLSX, EML, eksport WhatsApp; 8 widocznych etapów;
  duplikaty, błędy odczytu, dane przestarzałe, sprzeczności; polecenia w dokumentach trafiają do kwarantanny; zgoda i zakres przed wysłaniem do modelu.
- **Laboratorium mózgu**: te same scenariusze dla różnych konfiguracji obok siebie; symulacja regułowa wyraźnie oddzielona od wywołania modelu.
- **Co ALTER o mnie rozumie**: zatwierdzona wiedza osobno, hipotezy osobno, bez diagnoz.
- **Fabryka reprezentacji**: kreator 12 kroków, 9 szablonów, wersje konfiguracji i przywracanie, aktywacja tylko przez Ciebie, harmonogram i limity kosztów.
- **Centrum rozmów**: wszystkie rozmowy naraz (etap, ryzyko, decyzje, następny krok, tłumaczenie); przejmij / wstrzymaj / zakończ;
  wspólny rejestr ustaleń (terminy, wyłączność, ceny, stany); ID operacji — ponowienie nie dubluje wiadomości ani wywołań.
- **Negocjator**: pełna karta (strategia, warunki, płatność, moment zatwierdzenia, sekrety), „Przygotuj mnie do rozmowy”,
  wykrywanie wycieku przez tłumaczenie, parafrazę, walutę, jednostkę, załącznik; minimum ceny sprawdzane po przeliczeniu waluty.
- **Mój głos**: panel serwera (model, próbki, jakość, języki z rzeczywistym statusem, czas, przyczyna błędu), tryby głosu, manifest próbek
  (brak cichej utraty po restarcie), usuwanie na żądanie, pliki uruchomienia na Twoim komputerze.
- **Wiadomości wideo**: tekst → głos (klon) → animowana postać 3D → napisy → plik WebM; tła, kadry, formaty, biblioteka, znak AI; udostępnienie tylko z PIN-em.
- **Połączenia**: Gmail, Kalendarz, AUREU, WhatsApp — uprawnienia minimalne, szkic → zatwierdzenie, dziennik, rozłączenie (bez tokenów = niepołączone).
- **Cykl sprzedaży**: 10 etapów, dostawcy, produkty i aktywa, zapotrzebowania, dopasowania, wynagrodzenia (5 stanów), osobne przestrzenie firm.
- **Centrum kosztów**: limity łączny/dzienny/miesięczny/na reprezentację/na rozmowę, rezerwacja kosztu przed wywołaniem, faktury vs szacunek, blokada dostawcy.
- **Pulpit**: szybkie przyciski, stan usług, okazje, terminy płatności. **UI**: opis i „?” na każdym ekranie, wprowadzenie, wstecz, kontrast w obu motywach.
- **Bezpieczeństwo**: 17 testów sekcji 17; przerwane operacje oznaczane po restarcie; globalny STOP anuluje oczekujące operacje.
- **Kompilacja**: `scripts/build-apk.sh` — weryfikacja wersji, commitu, zasobów, funkcji, podpisu, sekretów i SHA (przyczyna identycznego SHA w rc.2: `BUILD_CONTROL.md`).
- **Dane**: schemat 3 (migracja rc.2 → rc.3 bez rozszerzania uprawnień; przetestowana na zasobach z obu APK).

## 1.0.0-rc.2 — 2026-12-10 (MASTER DEVELOPMENT ORDER 1.0, etap B: fundament cyfrowego mózgu)
- **Mapa mózgu (02)**: 15 obszarów w dwóch półkulach; każdy obszar pokazuje 10 części (rola, zawartość, typy wiedzy, źródła,
  historia, oczekujące, wpływ, sprzeczności, wersje, dostęp); zatwierdź / edytuj / odrzuć / przetestuj (symulacja przed–po) /
  przenieś; cofnięcie ostatniej zmiany w obszarze; Bezpieczeństwo i Uprawnienia zablokowane dla AI.
- **Typy wiedzy**: fakt, preferencja, zasada, wspomnienie, umiejętność, instrukcja, dokument źródłowy; pochodzenie: Ty / AI / import.
- **Nauka (05)**: „Podsumuj naukę z rozmów” — wnioski AI czekają na decyzję; sprzeczności oznaczane, zatwierdzenie zastępuje stary wpis.
- **Pamięć (06)**: 8 zakresów (osobista, biznesowa, projektowa, kontaktowa, zdrowotna, edukacyjna, tymczasowa 30 dni, poufna), filtry, eksport.
- **Tożsamość (03)**: 13 cech, deklaracje właściciela oddzielone od wniosków AI.
- **Negocjator (10)**: karta sterowania rozmową per instancja, 5 trybów, kontrola każdej odpowiedzi, eskalacja na pulpit.
- **Start (01)**: pulpit — co się dzieje, co wymaga decyzji, jakie są możliwości; globalne zatrzymanie.
- **Centrum Stwórcy (20)**: wyłącznik, uprawnienia, blokada integracji, unieważnianie linków, wersje mózgu, kopia i eksport, dziennik.
- **Nawigacja**: 5 sekcji + wyszukiwarka funkcji; adresy ekranów.
- **Poprawki**: blokada integracji była omijana przez preferowanego dostawcę; domyślny zakres pamięci przy automatycznym przypisaniu obszaru.
- **Interfejs**: równe pola wyboru, czytelne komunikaty w jasnym motywie, podpowiedzi wskazują nowe miejsca w menu.
- **Rejestr 20 modułów** z postępem liczonym wyłącznie z kryteriów potwierdzonych testem (`MODULE_REGISTRY.md`).

## 1.0.0-rc.1 — 2026-12-09 (Release Candidate)
- **ALTER CORE**: rejestr modułów z wersjami i interfejsem API, szyna zdarzeń, flagi funkcji, migracje danych (schemat 2)
  z zaszyfrowaną migawką i przywróceniem; eksport kopii sprzed aktualizacji do pliku.
- **Interfejs premium**: 20 sekcji panelu, czerń/grafit z niebieskimi i fioletowymi akcentami, animowane tło (pauza w tle,
  wyłączane przy ograniczonym ruchu), tryb jasny/ciemny, cele dotyku 44 px.
- **Mózg**: modele lokalne (Ollama/LM Studio), limity kosztów dzienne/miesięczne, informacja: subskrypcja ≠ API.
- **Pamięć**: „naucz się”, „dlaczego…”, „zmień moje wcześniejsze polecenie”, „usuń tę informację” (z potwierdzeniem), wykrywanie sprzeczności.
- **Agent**: autonomia 0–10 (z PIN-em), plany wieloetapowe, kolejka z deduplikacją i ponowieniami, zatwierdzanie, dziennik.
- **Instancje (ALTER Global)**: równoległe rozmowy w wielu językach, izolacja, rejestr terminów bez konfliktów, stop, raport PL, tłumaczenie.
- **Biznes i finanse**: projekty i firmy jako oddzielne profile, klienci, zadania z przypomnieniami, ustalenia, oferty, analiza ryzyka, ewidencja finansów.
- **Longevity 200**: profil, cele, badania z przypomnieniami, wyniki i trendy, nawyki, import CSV, posiłki ze zdjęć (za zgodą), pytania do lekarza, motywowanie 0–10.
- **Uczmy się razem**: hub, nauka języków (tryb nauczyciela), cele rozwoju z postępem.
- **Wizytówka**: linki z terminem ważności i unieważnieniem.
- **Skaner**: wykrywanie braku ruchu (zdjęcie odrzucane), ustawienia twarzy w kadrze, raport kompletności, ponowny skan wybranych elementów.
- **Guardian**: ochrona przed przejęciem instrukcji, maskowanie sekretów, usuwanie danych biometrycznych/głosu/pamięci/zdrowia z PIN-em, samokontrola.

## 0.4.0 — klon głosu XTTS-v2 (17 języków), API Hub, wizemy i boki twarzy, wizytówka AI, styl myślenia, agent z kartami akcji
## 0.3.0 — skaner twarzy i mimiki, lustro na żywo, cała głowa 3D, panel Uczmy się razem
## 0.2.x — pływająca głowa, ALTER widzi ekran, poranny briefing, wywiady
## 0.1.0 — pamięć, mózg wymienny, zadania i przypomnienia, PIN i szyfrowanie
