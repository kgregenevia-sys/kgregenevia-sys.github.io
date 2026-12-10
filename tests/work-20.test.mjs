// ORDER 002 / pakiety 9–11 — integracje (status tylko z prawdziwej odpowiedzi usługi, minimalne uprawnienia, szkice,
// zatwierdzenie PIN-em, jednorazowość, blokady, odłączenie), cykl sprzedaży (etapy, stany wynagrodzenia, prowizje,
// przypomnienia, dopasowania, izolacja firm, poufność marż), pulpit (usługi, okazje, terminy).
import 'fake-indexeddb/auto';
import { test } from 'node:test';
import assert from 'node:assert/strict';
globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} };
globalThis.btoa ??= (s) => Buffer.from(s, 'binary').toString('base64');
const store = await import('../src/store.js');
const engine = await import('../src/engine.js');
const connect = await import('../src/connect.js');
const sales = await import('../src/sales.js');
const { dashboard } = await import('../src/home.js');
await store.init(); await store.setupPin('2468'); await engine.ensureDefaults();
const CALLS = []; let OK = true;
globalThis.fetch = async (url, init = {}) => { CALLS.push({ url: String(url), method: init.method || 'GET', body: init.body });
  if (!OK) return new Response('{}', { status: 401 });
  if (String(url).endsWith('/profile')) return new Response(JSON.stringify({ emailAddress: 'michal@example.com' }), { status: 200 });
  if (String(url).includes('/messages?')) return new Response(JSON.stringify({ messages: [{ id: 'a1' }] }), { status: 200 });
  if (String(url).includes('/messages/a1')) return new Response(JSON.stringify({ snippet: 'Hallo', payload: { headers: [{ name: 'From', value: 'Lothar <l@netto.de>' }, { name: 'Subject', value: 'Angebot' }] } }), { status: 200 });
  if (String(url).endsWith('/drafts')) return new Response(JSON.stringify({ id: 'd1' }), { status: 200 });
  return new Response('{}', { status: 404 }); };

test('integracje: konfiguracja ≠ połączenie; połączenie tylko po udanej odpowiedzi usługi; błąd = status błąd', async () => {
  assert.equal(connect.state('gmail').status, 'nieskonfigurowane');
  await assert.rejects(connect.sync('gmail'), /nie jest połączona/);
  await connect.configure('gmail', { token: 'ya29.TEST' }); assert.equal(connect.state('gmail').status, 'skonfigurowane — niezweryfikowane');
  OK = false; assert.equal((await connect.verify('gmail')).ok, false); assert.equal(connect.state('gmail').status, 'błąd');
  OK = true; const v = await connect.verify('gmail'); assert.equal(v.account, 'michal@example.com'); assert.equal(connect.state('gmail').status, 'połączone');
  assert.match(connect.CONNECTORS.aureu.missing, /Brak dokumentacji API AUREU/);
});

test('integracje: odczyt, szkic bez wysyłki, zatwierdzenie tylko z PIN, jednorazowość, wysyłanie wymaga PIN', async () => {
  const items = await connect.sync('gmail'); assert.equal(items[0].subject, 'Angebot'); assert.equal(connect.snapshot('gmail').items.length, 1);
  const d = await connect.prepare('gmail', { to: 'l@netto.de', subject: 'Oferta EYFEL', body: 'Cześć Lothar' });
  assert.equal(d.status, 'oczekuje'); assert.ok(!CALLS.some((c) => c.method === 'POST'), 'szkic lokalny — nic nie wychodzi');
  await assert.rejects(connect.approve(d.id), (e) => e.code === 'AUTH');
  const r = await connect.approve(d.id, { authorized: true }); assert.equal(r.done, 'szkic utworzony w Gmailu');
  assert.ok(CALLS.some((c) => c.url.endsWith('/drafts')) && !CALLS.some((c) => c.url.endsWith('/messages/send')), 'domyślnie bez wysyłania');
  const n = CALLS.length; await connect.approve(d.id, { authorized: true }); assert.equal(CALLS.length, n, 'ponowne zatwierdzenie nie tworzy drugiego szkicu');
  await assert.rejects(connect.setPerm('gmail', 'send', true), (e) => e.code === 'AUTH');
});

test('integracje: blokada w Centrum Stwórcy i globalny STOP; odłączenie usuwa dane', async () => {
  await store.setSetting('blockedIntegrations', { gmail: true }); await assert.rejects(connect.sync('gmail'), (e) => e.code === 'BLOCKED'); await store.setSetting('blockedIntegrations', {});
  await store.setSetting('prefs', { ...(store.get('settings', 'prefs')?.value || {}), killSwitch: true }); await assert.rejects(connect.verify('gmail'), (e) => e.code === 'BLOCKED');
  await store.setSetting('prefs', { ...(store.get('settings', 'prefs')?.value || {}), killSwitch: false });
  await connect.disconnect('gmail'); assert.equal(connect.state('gmail').status, 'odłączone'); assert.equal(connect.snapshot('gmail'), null);
  assert.ok(!(store.get('settings', 'connectorSecrets')?.value || {}).gmail); assert.ok(connect.opsLog('gmail').length >= 5, 'dziennik zostaje');
});

test('sprzedaż: 10 etapów, stany wynagrodzenia, prowizja, przypomnienie płatności, historia', async () => {
  const p = await store.put('projects', { name: 'EYFEL', status: 'aktywny' });
  const d = await sales.createDeal(p.id, { title: 'EYFEL Netto', client: 'Netto', value: 10000, commission: { type: '%', value: 5 }, cost: 6000, payment_due: '2026-12-20' });
  assert.equal(sales.STAGES.length, 10); assert.equal(d.compensation, 'potencjalne'); assert.equal(sales.commissionOf(d), 500); assert.equal(sales.marginOf(d), 40);
  for (const s of ['zapytanie', 'kwalifikacja', 'oferta', 'negocjacje', 'zamówienie', 'umowa']) await sales.moveDeal(p.id, d.id, s);
  assert.equal(store.get('deals', d.id).compensation, 'uzgodnione');
  await sales.moveDeal(p.id, d.id, 'realizacja'); assert.equal(store.get('deals', d.id).compensation, 'wymagalne');
  await sales.moveDeal(p.id, d.id, 'faktura'); const f = store.get('deals', d.id); assert.ok(['zafakturowane', 'wymagalne'].includes(f.compensation)); assert.ok(store.get('tasks', f.reminder_task), 'przypomnienie o płatności');
  await sales.moveDeal(p.id, d.id, 'płatność'); assert.equal(store.get('deals', d.id).compensation, 'otrzymane'); assert.equal(store.get('deals', d.id).history.length, 10);
  assert.equal(sales.summary(p.id).comp.otrzymane, 500);
  assert.equal(sales.exportSpace(p.id)[0].cost, undefined, 'eksport bez kosztu zakupu'); assert.equal(sales.exportSpace(p.id, { includeConfidential: true })[0].margin, 40);
});

test('przestrzenie firm: brak przepływu danych; dopasowania tylko w obrębie przestrzeni; pulpit', async () => {
  const [a, b] = store.all('projects').length > 1 ? store.all('projects') : [store.all('projects')[0], await store.put('projects', { name: 'AUREU', status: 'aktywny' })];
  const dealA = sales.inSpace('deals', a.id)[0];
  await assert.rejects(sales.moveDeal(b.id, dealA.id, 'lead'), (e) => e.code === 'ISOLATION');
  assert.equal(sales.inSpace('deals', b.id).length, 0);
  await sales.addAsset(a.id, { name: 'EYFEL Oud 50 ml', stock: 1200, price: 8.9 }); await sales.addDemand(a.id, { buyer: 'Netto', product: 'perfumy EYFEL Oud', qty: 600, budget: 6000 });
  await sales.addDemand(b.id, { buyer: 'Inny', product: 'EYFEL Oud', qty: 10, budget: 1000 });
  const ma = sales.matches(a.id); assert.equal(ma.length, 1); assert.ok(ma[0].score >= 80 && ma[0].buyer === 'Netto');
  assert.equal(sales.matches(b.id).length, 0, 'zapotrzebowanie z AUREU nie widzi produktów EYFEL');
  const d = dashboard(); assert.ok(d.chances.some((c) => /Dopasowania handlowe/.test(c.t))); assert.equal(d.services.length, 3);
});
