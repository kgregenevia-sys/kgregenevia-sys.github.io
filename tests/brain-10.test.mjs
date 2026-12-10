// MASTER 1.0 — fundament mózgu (moduły 02/03/05/06/20) i negocjator (moduł 10) na prawdziwej warstwie danych.
import 'fake-indexeddb/auto';
import { test } from 'node:test';
import assert from 'node:assert/strict';
globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} };
const store = await import('../src/store.js');
const engine = await import('../src/engine.js');
const bm = await import('../src/brainmap.js');
const nego = await import('../src/negotiator.js');
const { dashboard } = await import('../src/home.js');
await store.init(); await store.setupPin('2468'); await engine.ensureDefaults();

test('mózg: 15 obszarów, element właściciela aktywny od razu, wniosek AI czeka; obszary zablokowane dla AI', async () => {
  assert.equal(bm.AREAS.length, 15);
  const own = await bm.addElement({ content: 'Negocjuję tylko z osobą, która ma decyzję zakupową', ktype: 'zasada' });
  assert.equal(own.status, 'aktywny'); assert.equal(own.area, 'negocjacje'); assert.equal(own.access, 'biznesowe'); assert.match(own.impact, /Negocjacje/);
  const ai = await bm.addElement({ content: 'Właściciel woli krótkie maile', ktype: 'preferencja', origin: 'AI', source: 'nauka z rozmowy' });
  assert.equal(ai.status, 'oczekuje'); assert.equal(bm.originOf(ai), 'AI');
  await assert.rejects(bm.addElement({ content: 'Agent może sam wysyłać maile', origin: 'AI', area: 'uprawnienia' }), /nie może zmieniać AI/);
  assert.ok(!bm.usableForPrivate(ai)); // oczekujący wniosek nie trafia do mózgu
});

test('cykl: zatwierdź / odrzuć / przenieś / edytuj — każda zmiana w historii obszaru i odwracalna', async () => {
  const el = await bm.addElement({ content: 'Rabat daję tylko przy przedpłacie', ktype: 'zasada', origin: 'AI', area: 'negocjacje' });
  await bm.approve(el.id); assert.equal(store.get('memories', el.id).status, 'aktywny');
  await bm.undo('negocjacje'); assert.equal(store.get('memories', el.id).status, 'oczekuje');
  await bm.moveTo(el.id, 'decyzje'); assert.equal(store.get('memories', el.id).area, 'decyzje');
  await bm.undo('decyzje'); assert.equal(store.get('memories', el.id).area, 'negocjacje');
  await bm.editElement(el.id, { content: 'Rabat tylko przy przedpłacie 100%' }); await bm.undo('negocjacje');
  assert.equal(store.get('memories', el.id).content, 'Rabat daję tylko przy przedpłacie');
  await bm.reject(el.id); assert.equal(store.get('memories', el.id).status, 'odrzucony');
  assert.ok(bm.versions('negocjacje').length >= 4);
});

test('sprzeczność: nowa wiedza oznacza konflikt, zatwierdzenie zastępuje stary wpis', async () => {
  const a = await bm.addElement({ content: 'Minimalne zamówienie EYFEL to 2 palety', ktype: 'fakt', area: 'wiedza' });
  const b = await bm.addElement({ content: 'Minimalne zamówienie EYFEL to 3 palety', ktype: 'fakt', area: 'wiedza', origin: 'AI' });
  assert.equal(b.conflict_with, a.id);
  await bm.approve(b.id);
  assert.equal(store.get('memories', a.id).status, 'zastąpiony');
});

test('pamięć: 8 obszarów; poufne, zdrowotne i osobiste nie trafiają do reprezentacji; tymczasowe wygasają; eksport bez zdrowia', async () => {
  await bm.addElement({ content: 'Marża na liniach wynosi 18%', ktype: 'fakt', area: 'wiedza', scope: 'poufna', access: 'biznesowe' });
  await bm.addElement({ content: 'Biorę leki na ciśnienie', ktype: 'fakt', area: 'pamiec', scope: 'zdrowotna' });
  await store.put('memories', { content: 'Stary wpis tymczasowy', scope: 'tymczasowa', status: 'aktywny', kind: 'fakt', created_at: '2026-01-01T00:00:00.000Z' });
  const k = bm.businessKnowledge();
  assert.match(k, /decyzję zakupową/); assert.doesNotMatch(k, /18%|ciśnienie|krótkie maile/);
  assert.ok(!store.all('memories').filter(bm.usableForPrivate).some((m) => /tymczasowy|ciśnienie/.test(m.content)));
  const ex = bm.exportMemory(); assert.ok(!ex.items.some((x) => /ciśnienie/.test(x.content))); assert.equal(ex.kind, 'memory-export');
  assert.equal(Object.keys(bm.SCOPES).length, 8);
});

test('negocjator: karta w prompcie; kontrola ceny, tematów zakazanych, poufnych, zobowiązań i eskalacji', () => {
  const card = nego.normalizeCard({ goal: 'umówić prezentację', priceMin: '9.5', priceMax: '14', currency: 'EUR', forbidden: 'konkurencja Douglas', confidential: 'marże, dostawcy', initiative: 9, firmness: 8, mode: 'zatwierdzenie' });
  const p = nego.cardPrompt(card);
  assert.match(p, /przejmuj kontrolę/); assert.match(p, /nie schodź poniżej 9.5 EUR/); assert.match(p, /trzymaj warunki/);
  let r = nego.checkReply(card, 'Mogę zaproponować 8,90 € za sztukę.');
  assert.equal(r.ok, false); assert.match(r.violations[0], /poniżej minimum/);
  r = nego.checkReply(card, 'Cena to 11 € netto, a nasze marże są wysokie.'); assert.ok(r.violations.some((v) => /poufna/.test(v)));
  r = nego.checkReply(card, 'Wir garantieren die Lieferung.'); assert.ok(r.violations.includes('zobowiązanie lub gwarancja'));
  r = nego.checkReply(card, 'Dziękuję, przekażę.', 'Możemy od razu podpisać umowę?'); assert.equal(r.escalate, true);
  r = nego.checkReply(card, 'Cena 12 € przy 2 paletach. Kiedy możemy się spotkać?'); assert.equal(r.ok, true);
  assert.match(nego.ownerTaskPrompt('obserwator'), /nie piszesz do rozmówcy/);
});

test('Centrum Stwórcy: zablokowana integracja jest pomijana mimo klucza', async () => {
  await store.setSetting('keys', { gemini: 'g', openai: 'o' });
  await store.setSetting('blockedIntegrations', { openai: true });
  assert.deepEqual(engine.keyedProviders(), ['gemini']);
  await store.setSetting('blockedIntegrations', { gemini: true });
  const r = await engine.handleInput('Napisz plan dnia'); // preferowany dostawca też musi być pominięty
  assert.doesNotMatch(r.provider || '', /gemini/);
  await store.setSetting('blockedIntegrations', {}); await store.setSetting('keys', {});
});

test('pulpit: decyzje i możliwości liczone z danych', async () => {
  const d = dashboard();
  assert.ok(d.decide.some((x) => /Nowa wiedza do zatwierdzenia/.test(x.t)));
  assert.ok(d.chances.some((x) => /Obszary mózgu bez wiedzy/.test(x.t)));
});
