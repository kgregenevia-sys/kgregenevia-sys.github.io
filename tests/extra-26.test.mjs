// Podsumowanie tygodnia, Akademia (kursy, quizy, powtórki), tłumacz rozmowy — logika bez sieci.
import 'fake-indexeddb/auto';
import { test } from 'node:test';
import assert from 'node:assert/strict';
globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} };
const store = await import('../src/store.js');
const weekly = await import('../src/weekly.js');
const academy = await import('../src/academy.js');
const interp = await import('../src/interpreter.js');
await store.init(); await store.setupPin('2468');

test('W1 tydzień liczony z danych; stare wpisy pominięte', async () => {
  await store.put('messages', { role: 'user', content: 'a' }); await store.put('messages', { role: 'assistant', content: 'b' });
  await store.put('mail', { folder: 'sent', status: 'delivered', account_id: 'x', to: [] }); await store.put('mail', { folder: 'inbox', account_id: 'x', to: [] });
  await store.put('messages', { role: 'user', content: 'stare', created_at: '2020-01-01T00:00:00Z' });
  const d = weekly.weekData(); assert.equal(d.conversations.mine, 1); assert.equal(d.mail.sent, 1); assert.equal(d.mail.received, 1);
  assert.match(weekly.weekText(d), /Poczta: 1 odebranych, 1 wysłanych/);
});
const COURSE = { title: 'Niemiecki w negocjacjach', lessons: [{ title: 'Otwarcie', content: 'Guten Tag…', quiz: [{ q: 'Jak powiedzieć „cena”?', options: ['Preis', 'Haus', 'Zug', 'Tisch'], correct: 0, why: 'Preis = cena' }, { q: '„Lieferung” to?', options: ['płatność', 'dostawa', 'umowa', 'rabat'], correct: 1, why: 'dostawa' }] }] };
test('A1 kurs z modelu: walidacja struktury, zapis, quiz, powtórki 1/3/7 dni', async () => {
  await assert.rejects(academy.createCourse('x', { model: async () => ({ text: '{"title":"zły","lessons":[{"title":"a","content":"b","quiz":[{"q":"?","options":["1","2"],"correct":5}]}]}' }) }), /odrzucony/);
  const c = await academy.createCourse('Niemiecki', { model: async () => ({ text: `Oto kurs: ${JSON.stringify(COURSE)}`, model: 'atrapa' }) });
  const r = await academy.answerQuiz(c.id, 0, [0, 2]); assert.equal(r.score, 50); assert.equal(r.passed, false);
  const now = new Date(); assert.equal(academy.dueReviews(now).length, 0); const later = new Date(now.getTime() + 86400000 + 1000); assert.equal(academy.dueReviews(later).length, 1);
  let x = await academy.answerReview(c.id, 0, 1, 1, later); assert.equal(x.ok, true); assert.equal(x.done, false);
  const ok2 = await academy.answerQuiz(c.id, 0, [0, 1]); assert.equal(ok2.passed, true); assert.equal(academy.courseProgress(store.get('courses', c.id)).passed, 1);
  assert.equal(store.get('courses', c.id).review.length, 0, 'poprawna odpowiedź w quizie zdejmuje powtórkę');
});
test('T1 tłumacz: kierunek PL→DE i DE→PL, zapis przebiegu i pomiaru', async () => {
  const spoken = [];
  const a = await interp.translateTurn('Dzień dobry, jaka jest cena?', { who: 'ja', partnerLang: 'de', translate: async (t, l) => ({ text: `[${l}] Guten Tag, wie ist der Preis?` }), speak: async (t, l) => spoken.push([t, l]) });
  const b = await interp.translateTurn('Der Preis ist 1,2 Millionen.', { who: 'rozmowca', partnerLang: 'de', translate: async (t, l) => ({ text: `[${l}] Cena to 1,2 mln.` }), speak: async (t, l) => spoken.push([t, l]) });
  assert.equal(a.to, 'de'); assert.equal(b.to, 'pl'); assert.deepEqual(spoken.map((x) => x[1]), ['de', 'pl']);
  assert.equal(interp.history().length, 2); assert.ok((store.get('settings', 'turnLatency')?.value || []).some((e) => e.source === 'tłumacz'));
});
