import test from 'node:test';
import assert from 'node:assert/strict';
import { parseWhen, detectIntent } from '../src/intents.js';

// Środa, 9 grudnia 2026, 10:00 czasu lokalnego
const NOW = new Date(2026, 11, 9, 10, 0, 0);
const at = (d) => [d.getFullYear(), d.getMonth() + 1, d.getDate(), d.getHours(), d.getMinutes()];

test('za X minut / godzin / pół godziny', () => {
  assert.deepEqual(at(parseWhen('za 15 minut zadzwoń', NOW).date), [2026, 12, 9, 10, 15]);
  assert.deepEqual(at(parseWhen('za 2 godziny', NOW).date), [2026, 12, 9, 12, 0]);
  assert.deepEqual(at(parseWhen('za pół godziny', NOW).date), [2026, 12, 9, 10, 30]);
  assert.deepEqual(at(parseWhen('za godzinę', NOW).date), [2026, 12, 9, 11, 0]);
  assert.deepEqual(at(parseWhen('za 3 dni', NOW).date), [2026, 12, 12, 10, 0]);
});
test('jutro / dziś / pojutrze', () => {
  assert.deepEqual(at(parseWhen('jutro o 9:30 wysłać ofertę', NOW).date), [2026, 12, 10, 9, 30]);
  assert.deepEqual(at(parseWhen('jutro rano', NOW).date), [2026, 12, 10, 9, 0]);
  assert.deepEqual(at(parseWhen('dziś o 18', NOW).date), [2026, 12, 9, 18, 0]);
  assert.deepEqual(at(parseWhen('pojutrze wieczorem', NOW).date), [2026, 12, 11, 19, 0]);
});
test('dzień tygodnia i data', () => {
  assert.deepEqual(at(parseWhen('w piątek o 10', NOW).date), [2026, 12, 11, 10, 0]);
  assert.deepEqual(at(parseWhen('w środę o 9', NOW).date), [2026, 12, 16, 9, 0]); // dziś środa 10:00 → 9:00 minęła → za tydzień
  assert.deepEqual(at(parseWhen('15.12 o 14:00', NOW).date), [2026, 12, 15, 14, 0]);
  assert.deepEqual(at(parseWhen('20 grudnia o 8', NOW).date), [2026, 12, 20, 8, 0]);
  assert.deepEqual(at(parseWhen('5 stycznia', NOW).date), [2027, 1, 5, 9, 0]);
});
test('sama godzina: dziś albo jutro', () => {
  assert.deepEqual(at(parseWhen('o 18:30', NOW).date), [2026, 12, 9, 18, 30]);
  assert.deepEqual(at(parseWhen('o 8', NOW).date), [2026, 12, 10, 8, 0]);
  assert.equal(parseWhen('kup mleko', NOW), null);
});
test('intencje', () => {
  assert.deepEqual(detectIntent('Zapamiętaj, że spotkanie z Adrianem jest w piątek', NOW), { type: 'remember', content: 'spotkanie z Adrianem jest w piątek', category: 'terminy' });
  assert.equal(detectIntent('zapamiętaj: mój cel na grudzień to zamknąć transakcję', NOW).category, 'cele');
  const r = detectIntent('przypomnij mi jutro o 9 żeby zadzwonić do Adriana', NOW);
  assert.equal(r.type, 'remind');
  assert.equal(r.content, 'zadzwonić do Adriana');
  assert.deepEqual(at(r.when), [2026, 12, 10, 9, 0]);
  const r2 = detectIntent('Przypomnij mi o wysłaniu faktury', NOW);
  assert.equal(r2.type, 'remind'); assert.equal(r2.when, null);
  assert.deepEqual(detectIntent('co ustaliliśmy w sprawie siarki?', NOW), { type: 'recall', query: 'siarki' });
  assert.equal(detectIntent('Co ustaliliśmy?', NOW).type, 'recall');
  assert.equal(detectIntent('dodaj zadanie: wysłać katalog do Netto do piątku', NOW).type, 'task');
  assert.equal(detectIntent('stop', NOW).type, 'stop');
  assert.equal(detectIntent('jak się masz?', NOW).type, 'chat');
});
