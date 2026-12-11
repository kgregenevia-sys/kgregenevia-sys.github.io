# Chatterbox Multilingual V3 — test na głosie Stwórcy (11.12.2026)

Wzorzec: 1 oczyszczona próbka (22,9 s). Te same 3 zdania, oficjalne API (commit `ab55923`, `t3_model="v3"` / `"v2"`), CPU 2 rdzenie.
Podobieństwo mówcy: Resemblyzer, kosinus do nagrania Stwórcy (ta sama osoba, dwie połowy nagrania = 0,955; obcy głos = 0,478).
Zrozumiałość: Whisper-small → WER (odsetek błędnych słów).

| Wariant | PL podob. | DE podob. | EN podob. | PL WER | DE WER | EN WER |
|---|---|---|---|---|---|---|
| **Chatterbox V3** | **0,915** | **0,906** | **0,897** | 0,05 | **0,00** | **0,16** |
| Chatterbox V2 | 0,903 | 0,899 | 0,865 | 0,05 | 0,00 | 0,24 |
| XTTS-v2 (CPML, niekomercyjny; inne zdania) | 0,778 | 0,696 | 0,708 | — | — | — |

Wnioski: V3 ≥ V2 we wszystkich trzech językach (podobieństwo i zrozumiałość). Błędy EN dotyczą imion na początku zdania („Hi Lothar, this is Michał”).
Czas: ~7,5 s mowy na minutę obliczeń (2 rdzenie); model 5 GB RAM. Licencja: MIT (repozytorium kodu i karta modelu) — użycie komercyjne dozwolone; znak wodny PerTh w każdym nagraniu.
Pojedyncza próba na wariant — różnice rzędu 0,01 mieszczą się w rozrzucie; decyzję potwierdza odsłuch Stwórcy.
