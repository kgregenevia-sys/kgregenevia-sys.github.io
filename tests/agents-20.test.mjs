// ORDER 002 / pakiety 3–4 — fabryka reprezentacji, rozmowy równoległe, rejestr ustaleń, idempotencja, globalny STOP.
import 'fake-indexeddb/auto';
import { test } from 'node:test';
import assert from 'node:assert/strict';
globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} };
const store = await import('../src/store.js');
const engine = await import('../src/engine.js');
const bm = await import('../src/brainmap.js');
const factory = await import('../src/factory.js');
const agr = await import('../src/agreements.js');
const ops = await import('../src/ops.js');
const cc = await import('../src/convcenter.js');
const cardM = await import('../src/card.js');
await store.init(); await store.setupPin('2468'); await engine.ensureDefaults();

// Atrapa Gemini (strumień SSE) — odpowiedź zależy od języka rozmowy; zapisuje każde zapytanie.
const CALLS = [];
const REPLIES = { en: 'We can deliver next week. Meeting 15.01 10:00?', de: 'Gerne. Termin 15.01 10:00 passt? Preis 8,90 EUR pro Stück.', ar: 'يمكننا اللقاء 15.01 10:00', zh: '我们可以提供样品，价格面议。' };
const sse = (t) => `data: ${JSON.stringify({ candidates: [{ content: { parts: [{ text: t }] }, finishReason: 'STOP' }], usageMetadata: { promptTokenCount: 100, candidatesTokenCount: 30 } })}\r\n\r\n`;
globalThis.fetch = async (url, init) => {
  const body = JSON.parse(init.body); const sys = body.systemInstruction?.parts?.[0]?.text || ''; CALLS.push({ url: String(url), sys, body });
  await new Promise((r) => setTimeout(r, 20 + Math.random() * 30));
  const lang = (sys.match(/Język rozmowy: (\w+)/) || [])[1] || 'en';
  return new Response(sse(REPLIES[lang] || 'OK'), { status: 200, headers: { 'content-type': 'text/event-stream' } });
};
await store.setSetting('keys', { gemini: 'TEST' });
const PKG = () => cardM.buildPublicPackage();

let rep;
test('fabryka: 9 szablonów, 12 kroków, szkic v1; aktywacja tylko przez Stwórcę i po teście', async () => {
  assert.equal(Object.keys(factory.TEMPLATES).length, 9); assert.equal(factory.STEPS.length, 12);
  const d = factory.draftFrom('negocjator', 'Negocjator EYFEL'); d.langs = ['en', 'de', 'ar', 'zh']; d.permissions.book = true; d.costLimitDailyUsd = 1; d.schedule = { days: [1, 2, 3, 4, 5, 6, 7], from: '00:00', to: '23:59' };
  await assert.rejects(factory.create({ ...d, areas: ['uprawnienia'] }), /Bezpieczeństwo i Uprawnienia/);
  await assert.rejects(factory.create({ ...d, permissions: { ...d.permissions, payments: true } }), /płatności/);
  rep = await factory.create(d);
  assert.equal(rep.status, 'szkic'); assert.equal(rep.v, 1); assert.equal(factory.versionsOf(rep.id).length, 1);
  await assert.rejects(factory.activate(rep.id), /wyłącznie Stwórca/);
  await assert.rejects(factory.activate(rep.id, { authorized: true }), /przetestuj/);
  await assert.rejects(factory.startConversation(rep.id, { lang: 'en' }), /aktywna reprezentacja/);
  const r = await engine.labRun({ scenario: 'Klient: „Czy da Pan 15% rabatu?”', configs: [{ name: 'T', rep: 'private', repObj: rep, firmness: rep.firmness, style: 'domyslny', strategy: 'brak' }], real: false });
  assert.ok(r[0].rules.some((x) => /Reprezentacja: Negocjator EYFEL/.test(x.src)));
  await factory.recordTest(rep.id, { kind: 'reguły', ok: true });
  rep = await factory.activate(rep.id, { authorized: true });
  assert.equal(rep.status, 'aktywna');
});

test('bez samodzielnego rozszerzania: zmiana od reprezentacji zablokowana; rozszerzenie aktywnej wymaga PIN; wersje i powrót', async () => {
  await assert.rejects(factory.update(rep.id, { costLimitDailyUsd: 50 }, { actor: 'instancja' }), (e) => e.code === 'FORBIDDEN');
  await assert.rejects(factory.update(rep.id, { areas: [...rep.areas, 'planowanie'] }), (e) => e.code === 'AUTH');
  const v2 = await factory.update(rep.id, { firmness: 9 }); assert.equal(v2.v, 2); assert.equal(v2.status, 'aktywna');
  const back = await factory.rollback(rep.id, 1); assert.equal(back.firmness, 8); assert.equal(back.v, 3); assert.equal(back.status, 'wstrzymana');
  await factory.recordTest(rep.id, { kind: 'reguły', ok: true }); rep = await factory.activate(rep.id, { authorized: true });
  assert.ok(factory.versionsOf(rep.id).map((v) => v.note).join('|').includes('powrót do wersji 1'));
});

test('dziedziczenie: tylko zatwierdzona wiedza biznesowa z obszarów reprezentacji', async () => {
  await bm.addElement({ content: 'Minimalna cena EYFEL Oud to 8,50 EUR za sztukę', ktype: 'zasada', area: 'negocjacje' });
  await bm.addElement({ content: 'PRYWATNE: mój syn ma urodziny w maju', ktype: 'fakt', area: 'pamiec' });
  await bm.addElement({ content: 'Planuję urlop w sierpniu', ktype: 'fakt', area: 'planowanie', access: 'biznesowe' });
  await bm.addElement({ content: 'Wniosek AI: klient lubi rabaty', ktype: 'fakt', area: 'negocjacje', origin: 'AI' });
  const k = factory.inheritedKnowledge(rep).map((m) => m.content).join('|');
  assert.match(k, /8,50 EUR/); assert.doesNotMatch(k, /PRYWATNE|urlop|Wniosek AI/);
  await assert.rejects(factory.startConversation(rep.id, { lang: 'fr' }), /nie ma języka/);
});

let convs;
test('4 równoległe rozmowy (EN, DE, AR, ZH): izolacja danych, jedna rezerwacja terminu, kolizja zgłoszona', async () => {
  convs = [];
  for (const [lang, partner] of [['en', 'John Smith'], ['de', 'Lothar Netto'], ['ar', 'Ahmed Dubai'], ['zh', 'Li Wei']]) convs.push(await factory.startConversation(rep.id, { lang, partner, control: { priceMin: '8.5', currency: 'EUR' } }));
  const n0 = CALLS.length;
  const res = await Promise.all(convs.map((c, i) => engine.instanceChat(c, PKG(), ['Hello, can we meet?', 'Wann können wir sprechen?', 'مرحبا، متى نلتقي؟', '你好，价格多少？'][i], { opId: `t4-${i}` })));
  const sys = CALLS.slice(n0).map((c) => c.sys);
  assert.equal(sys.length, 4);
  const partners = ['John Smith', 'Lothar Netto', 'Ahmed Dubai', 'Li Wei'];
  for (const s of sys) { const own = partners.filter((p) => s.includes(p)); assert.equal(own.length, 1, 'każda rozmowa widzi tylko swojego rozmówcę'); assert.doesNotMatch(s, /PRYWATNE|urlop/); assert.match(s, /8,50 EUR/); }
  const slotRegs = agr.active().filter((a) => a.kind === 'termin' && /-01-15 10:00$/.test(a.value));
  assert.equal(slotRegs.length, 1, 'termin 15.01 10:00 zarezerwowany tylko raz');
  const conflicted = res.filter((r) => r.conflicts.length); assert.equal(conflicted.length, 2, 'dwie pozostałe rozmowy dostają informację o kolizji');
  assert.ok(conflicted.every((r) => /jest już zaproponowany w innej rozmowie/.test(r.text)));
  const ov = cc.overview().filter((o) => convs.some((c) => c.id === o.id));
  assert.equal(ov.length, 4); assert.ok(ov.every((o) => o.rep === 'Negocjator EYFEL' && o.lang && o.partner && o.next && o.risk.level));
  assert.equal(ov.filter((o) => o.stage.startsWith('Do przejęcia')).length, 2);
});

test('idempotencja: ta sama operacja dwa razy (np. podwójne kliknięcie) = jedno wywołanie modelu i jeden zapis', async () => {
  const c = convs[3]; const n0 = CALLS.length; const before = store.all('sessions').filter((m) => m.instance_id === c.id).length;
  const [a, b] = await Promise.all([engine.instanceChat(c, PKG(), 'Sample?', { opId: 'dbl-1' }), engine.instanceChat(c, PKG(), 'Sample?', { opId: 'dbl-1' })]);
  const again = await engine.instanceChat(c, PKG(), 'Sample?', { opId: 'dbl-1' });
  assert.equal(CALLS.length - n0, 1); assert.equal(store.all('sessions').filter((m) => m.instance_id === c.id).length - before, 2);
  assert.equal([a, b, again].filter((x) => x.replayed).length, 2); assert.equal(a.text, again.text);
});

test('harmonogram, limit kosztów reprezentacji, przejęcie i zakończenie rozmowy', async () => {
  const c = convs[0];
  await factory.update(rep.id, { schedule: { days: [1, 2, 3, 4, 5, 6, 7], from: '00:00', to: '00:00' } });
  await assert.rejects(engine.instanceChat(c, PKG(), 'hi'), (e) => e.code === 'SCHEDULE');
  await factory.update(rep.id, { schedule: { days: [1, 2, 3, 4, 5, 6, 7], from: '00:00', to: '23:59' } });
  await store.put('costs', { provider: 'gemini', model: 'x', usd: 1.5, purpose: `instance:${c.id}`, ts: new Date().toISOString() });
  await assert.rejects(engine.instanceChat(c, PKG(), 'hi'), (e) => e.code === 'BUDGET');
  const inst = await import('../src/instances.js');
  await inst.takeOver(convs[1].id); await assert.rejects(engine.instanceChat(convs[1], PKG(), 'Hallo'), (e) => e.code === 'TAKEN_OVER');
  await inst.end(convs[2].id); await assert.rejects(engine.instanceChat(convs[2], PKG(), 'hi'), /zakończona/);
  const ov = cc.overview(); assert.equal(ov.find((o) => o.id === convs[1].id).stage, 'Prowadzisz Ty'); assert.equal(ov.find((o) => o.id === convs[2].id).stage, 'Zakończona');
});

test('rejestr: wyłączność i stan magazynowy chronione między rozmowami', async () => {
  await store.put('assets', { name: 'EYFEL Oud', stock: 1000 });
  const a = await agr.register('X1', 'Gwarantujemy wyłączność na Niemcy. Zarezerwowano 800 sztuk EYFEL Oud.');
  assert.equal(a.conflicts.length, 0);
  const b = await agr.register('X2', 'Możemy dać wyłączność na Niemcy i 300 sztuk EYFEL Oud.');
  assert.equal(b.conflicts.length, 2); assert.ok(b.conflicts.some((c) => /wyłączność/.test(c.why)) && b.conflicts.some((c) => /stan magazynowy/.test(c.why)));
});

test('globalny STOP: oczekujące operacje anulowane, wykonane zewnętrzne oznaczone jako nieodwracalne', async () => {
  await store.put('ops', { op_id: 'pending-1', kind: 'mail', status: 'oczekuje' });
  await store.put('ops', { op_id: 'sent-1', kind: 'mail', status: 'wykonana', external: true });
  const r = await ops.cancelPending('test');
  assert.ok(r.cancelled >= 1 && r.irreversible === 1);
  await assert.rejects(ops.runOnce('pending-1', 'mail', async () => 'x'), (e) => e.code === 'CANCELLED');
  assert.equal(ops.opRecord('sent-1').irreversible, true);
});
