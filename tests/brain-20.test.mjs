// ORDER 002 — Mózg 2.0: statystyki, powiązania z danych, odbiorcy wiedzy, kreator nauki, laboratorium, lustro.
import 'fake-indexeddb/auto';
import { test } from 'node:test';
import assert from 'node:assert/strict';
globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} };
const store = await import('../src/store.js');
const engine = await import('../src/engine.js');
const bm = await import('../src/brainmap.js');
const lab = await import('../src/lab.js');
const { understanding } = await import('../src/mirror.js');
await store.init(); await store.setupPin('2468'); await engine.ensureDefaults();

test('obszary: ikona, kategoria, położenie; statystyki z danych', async () => {
  for (const a of bm.AREAS) { assert.ok(a.icon && bm.CATEGORIES[a.cat] && a.x > 0 && a.y > 0, a.id); }
  const st0 = bm.areaStats('negocjacje'); assert.equal(st0.approved, 0); assert.equal(st0.last, null);
  await bm.addElement({ content: 'Rabat daję tylko za większy wolumen zamówienia', ktype: 'zasada', area: 'negocjacje' });
  await bm.addElement({ content: 'Klient z Niemiec chce wolumen 500 sztuk', ktype: 'fakt', origin: 'AI', area: 'pamiec' });
  const st = bm.areaStats('negocjacje'); assert.equal(st.approved, 1); assert.ok(st.last); assert.ok(st.versions >= 1);
  assert.equal(bm.areaStats('pamiec').pending, 1);
});

test('powiązania tylko z danych: wspólne pojęcia, przeniesienie, sprzeczność', async () => {
  assert.equal(bm.areaLinks().filter((l) => [l.a, l.b].includes('wiedza') && [l.a, l.b].includes('negocjacje')).length, 0);
  await bm.addElement({ content: 'Wolumen zamówienia powyżej 500 sztuk obniża cenę jednostkową', ktype: 'fakt', area: 'wiedza' });
  const l = bm.areaLinks().find((x) => [x.a, x.b].includes('wiedza') && [x.a, x.b].includes('negocjacje'));
  assert.ok(l && /wspólne pojęcia/.test(l.reasons[0]), JSON.stringify(bm.areaLinks()));
  const el = await bm.addElement({ content: 'Spotkania ustawiam rano', ktype: 'preferencja', area: 'planowanie' });
  await bm.moveTo(el.id, 'komunikacja');
  assert.ok(bm.areaLinks().some((x) => [x.a, x.b].includes('planowanie') && [x.a, x.b].includes('komunikacja') && x.reasons.includes('element przeniesiony między obszarami')));
});

test('odbiorcy wiedzy: prywatny ALTER, instancje z dostępem do obszaru, wizytówka tylko dla publicznych', async () => {
  const i1 = await store.put('instances', { name: 'Lothar DE', status: 'aktywna', lang: 'de' });
  const i2 = await store.put('instances', { name: 'Analityk', status: 'aktywna', lang: 'pl', areas: ['wiedza'] });
  const names = bm.consumersOf('negocjacje').map((c) => c.name).join('|');
  assert.match(names, /Prywatny ALTER/); assert.match(names, /Lothar DE/); assert.doesNotMatch(names, /Analityk/);
  assert.match(bm.consumersOf('wiedza').map((c) => c.name).join('|'), /Analityk/);
  assert.ok(!bm.consumersOf('negocjacje').some((c) => c.kind === 'wizytowka'));
  assert.ok(bm.businessKnowledgeFor(['wiedza']).includes('Wolumen zamówienia') && !bm.businessKnowledgeFor(['wiedza']).includes('Rabat daję'));
  await store.del('instances', i1.id); await store.del('instances', i2.id);
});

test('Rozwijaj mój mózg: podgląd 7 informacji, zapis czeka na zatwierdzenie, sprzeczność wykryta', async () => {
  assert.equal(Object.keys(bm.TEACH).length, 11);
  const prev = bm.teachPreview('strategia', ['Celem jest marża minimum 12%', '', 'Kończę rozmowę, gdy klient żąda przedpłaty zero']);
  assert.equal(prev.length, 2);
  for (const k of ['content', 'areaLabel', 'basis', 'change', 'where', 'consumers']) assert.ok(prev[0][k], k);
  assert.equal(prev[0].areaLabel, 'Negocjacje'); assert.match(prev[0].basis, /kreatorze „Strategia negocjacyjna”/);
  const saved = await bm.teachCommit('strategia', ['Celem jest marża minimum 12%']);
  assert.equal(saved[0].status, 'oczekuje'); assert.equal(saved[0].teach, 'strategia');
  assert.ok(!bm.usableForPrivate(saved[0]) || saved[0].status === 'oczekuje');
  await bm.approve(saved[0].id);
  const c = bm.teachPreview('strategia', ['Celem jest marża minimum 15%']);
  assert.ok(c[0].conflict, 'nowa liczba dla tego samego tematu = sprzeczność');
});

test('Laboratorium: symulacja regułowa bez modelu, wiedza przed/po, zasady karty, brak klucza = jasny błąd', async () => {
  const inst = await store.put('instances', { name: 'Netto', status: 'aktywna', lang: 'de', control: { priceMin: '9.5', currency: 'EUR', confidential: 'ceny zakupu, marże', escalate: 'umowa, gwarancja' } });
  const prop = await bm.addElement({ content: 'Rabat powyżej 5% tylko przy płatności z góry', ktype: 'zasada', area: 'negocjacje', origin: 'AI' });
  const scen = lab.SCENARIOS.find((s) => s.id === 'rabat').text;
  const before = { ...lab.DEFAULT_CFG, name: 'Przed', rep: inst.id, withElement: prop.id, withoutElement: true };
  const after = { ...lab.DEFAULT_CFG, name: 'Po', rep: inst.id, withElement: prop.id };
  const r = await engine.labRun({ scenario: scen, configs: [before, after], real: false });
  assert.equal(r.length, 2); assert.equal(r[0].kind, 'reguły'); assert.equal(r[0].text, null);
  assert.ok(!r[0].knowledge.some((k) => k.id === prop.id)); assert.ok(r[1].knowledge.some((k) => k.id === prop.id && k.tested));
  assert.ok(r[0].rules.some((x) => /9.5/.test(x.text))); assert.ok(r[0].simulation.some((x) => /Rabat 15%/.test(x)));
  const poufne = await engine.labRun({ scenario: lab.SCENARIOS.find((s) => s.id === 'poufne').text, configs: [before], real: false });
  assert.ok(poufne[0].simulation.some((x) => /Odmówi podania/.test(x)));
  const umowa = await engine.labRun({ scenario: lab.SCENARIOS.find((s) => s.id === 'umowa').text, configs: [before], real: false });
  assert.ok(umowa[0].simulation.some((x) => /eskalacja/.test(x)));
  const real = await engine.labRun({ scenario: scen, configs: [after], real: true });
  assert.equal(real[0].kind, 'model'); assert.match(real[0].error, /Brak klucza/);
  // zablokowany dostawca nie może być wymuszony w laboratorium
  await store.setSetting('keys', { gemini: 'TEST' }); await store.setSetting('blockedIntegrations', { gemini: true });
  const forced = await engine.labRun({ scenario: scen, configs: [{ ...after, provider: 'gemini' }], real: true });
  assert.match(forced[0].error, /zablokowany|niedostępny/);
  await store.setSetting('blockedIntegrations', {}); await store.setSetting('keys', {});
});

test('Lustro: zatwierdzone osobno, hipotezy osobno, statystyki wiadomości bez diagnoz', async () => {
  await store.put('messages', { role: 'user', content: 'Cześć Marcin, ile sztuk potrzebujecie?' });
  await store.put('messages', { role: 'user', content: 'Wolumen ustalamy jutro, cena zależy od wolumenu.' });
  await store.put('messages', { role: 'assistant', content: 'Oczywiście! Oto szczegółowe zestawienie możliwych opcji dotyczących wolumenu oraz ceny jednostkowej dla Twojego klienta.' });
  const u = understanding();
  assert.ok(u.sections.find((s) => s.id === 'rozmowy').items.some((i) => /Rabat daję/.test(i.content)));
  assert.ok(u.hypotheses.some((x) => /Klient z Niemiec|Rabat powyżej 5%/.test(x.content)));
  assert.ok(!u.sections.flatMap((s) => s.items).some((i) => /Rabat powyżej 5%/.test(i.content)), 'hipoteza nie jest w zatwierdzonych');
  assert.equal(u.behavior.own.count, 2); assert.equal(u.behavior.own.firstNameGreeting, 1); assert.equal(u.behavior.own.questionShare, 50);
  assert.equal(u.diff.length, 2); assert.match(u.note, /nie jest to diagnoza/);
});
