// Etap D: wybór modeli po rzeczywistym sprawdzeniu, zapas w obrębie dostawcy, nowe klucze Google „AQ.…”.
import 'fake-indexeddb/auto';
import { test } from 'node:test';
import assert from 'node:assert/strict';
globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} };
const store = await import('../src/store.js');
const engine = await import('../src/engine.js');
const prov = await import('../src/providers.js');
const guard = await import('../src/guard.js');
const cardM = await import('../src/card.js');
await store.init(); await store.setupPin('2468'); await engine.ensureDefaults();

// atrapa Google: stan każdego modelu jak na prawdziwym koncie z 10.12.2026
const STATE = { 'gemini-3.8-flash': 200, 'gemini-3.7-flash': 503, 'gemini-3.6-flash': 200, 'gemini-3.5-flash': 200, 'gemini-3.5-flash-lite': 200, 'gemini-3.1-flash-lite': 200, 'gemini-2.5-pro': 404, 'gemini-3.1-pro-preview': 429, 'gemini-2.5-flash': 404 };
const CALLS = [];
const sse = (t) => new Response(`data: ${JSON.stringify({ candidates: [{ content: { parts: [{ text: t }] }, finishReason: 'STOP' }], usageMetadata: { promptTokenCount: 5, candidatesTokenCount: 3 } })}\r\n\r\n`, { status: 200, headers: { 'content-type': 'text/event-stream' } });
globalThis.fetch = async (url) => {
  const m = decodeURIComponent(String(url).match(/models\/([^:?]+)/)?.[1] || ''); CALLS.push(m);
  const st = STATE[m] ?? 404;
  if (st !== 200) return new Response(JSON.stringify({ error: { code: st, message: `stan ${st}` } }), { status: st });
  return /stream/.test(url) ? sse(`odpowiedź z ${m}`) : new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: `odczyt z ${m}` }] } }], usageMetadata: { promptTokenCount: 5, candidatesTokenCount: 3 } }), { status: 200 });
};
const LIST = [...Object.keys(STATE), 'gemini-flash-latest', 'gemini-3.8-flash-tts', 'gemini-3.1-flash-image', 'gemini-pro-latest', 'text-embedding-004'];

test('M1 wybór modeli po sprawdzeniu: bez wycofanych i poza darmową pulą', async () => {
  const r = await prov.probeModels('gemini', 'AQ.test', LIST, { fetchImpl: globalThis.fetch });
  assert.equal(r.economy, 'gemini-3.8-flash'); assert.equal(r.advanced, 'gemini-3.8-flash', 'pro niedostępne → najlepszy działający flash');
  assert.deepEqual(r.unavailable, ['gemini-2.5-pro']);
  assert.ok(!r.fallback.some((m) => /2\.5|3\.7|pro|tts|image/.test(m)), r.fallback.join());
  assert.ok(r.probes.length <= 8 && !r.probes.some((p) => /tts|image|embedding/.test(p.model)));
});

test('M2 wolny model nie zostaje ekonomicznym, gdy jest szybszy działający', async () => {
  // opóźnienia przeskalowane 1:100 (19,7 s → 197 ms), próg wolnego modelu 100 ms (w aplikacji 10 s)
  const delay = { 'gemini-3.8-flash': 197, 'gemini-3.6-flash': 20, 'gemini-3.5-flash': 73 };
  const f = async (url, o) => { const m = decodeURIComponent(url.match(/models\/([^:?]+)/)[1]); await new Promise((r) => setTimeout(r, delay[m] || 5)); return globalThis.fetch(url, o); };
  const r = await prov.probeModels('gemini', 'AQ.test', LIST, { fetchImpl: f, slowMs: 100 });
  assert.equal(r.economy, 'gemini-3.6-flash', 'szybki działający flash do rozmowy');
  assert.equal(r.advanced, 'gemini-3.8-flash', 'zaawansowany może być wolniejszy');
});

test('M3 wycofany model (404) → kolejny model tego samego dostawcy, zapamiętany jako niedostępny', async () => {
  await store.setSetting('keys', { gemini: 'AQ.' + 'x'.repeat(40) });
  await store.setSetting('models', { gemini: { economy: 'gemini-2.5-flash', advanced: 'gemini-2.5-pro', fallback: ['gemini-3.5-flash', 'gemini-3.5-flash-lite'] } });
  CALLS.length = 0; const r = await engine.translatePl('Guten Tag');
  assert.match(r, /gemini-3\.5-flash/); assert.deepEqual(CALLS, ['gemini-2.5-flash', 'gemini-3.5-flash']);
  assert.ok(engine.modelsCfg().gemini.unavailable.includes('gemini-2.5-flash'));
  CALLS.length = 0; await engine.translatePl('Danke'); assert.deepEqual(CALLS, ['gemini-3.5-flash'], 'drugi raz bez wywołania wycofanego modelu');
  assert.ok(store.all('events').some((e) => e.type === 'model.switch'));
});

test('M4 przeciążenie (503) → ponowienie raz, potem kolejny model', async () => {
  await store.setSetting('models', { gemini: { economy: 'gemini-3.7-flash', advanced: 'gemini-3.7-flash', fallback: ['gemini-3.5-flash-lite'] } });
  CALLS.length = 0; const r = await engine.translatePl('Hallo');
  assert.match(r, /3\.5-flash-lite/); assert.deepEqual(CALLS, ['gemini-3.7-flash', 'gemini-3.7-flash', 'gemini-3.5-flash-lite']);
  assert.ok(!engine.modelsCfg().gemini.unavailable?.includes('gemini-3.7-flash'), '503 to chwilowe przeciążenie — nie oznaczamy jako niedostępny');
});

test('M5 wymuszony model (laboratorium) nie jest podmieniany', async () => {
  await store.setSetting('models', { gemini: { economy: 'gemini-3.5-flash', fallback: ['gemini-3.5-flash-lite'] } });
  CALLS.length = 0;
  const r = await engine.labRun({ scenario: 'rabat', configs: [{ name: 'A', provider: 'gemini', model: 'gemini-2.5-pro' }], real: true });
  assert.deepEqual(CALLS, ['gemini-2.5-pro'], 'żadnego cichego przełączenia');
  assert.match(JSON.stringify(r), /404|błąd|error/i);
});

test('M6 zablokowany dostawca: zero wywołań mimo listy zapasowej', async () => {
  await store.setSetting('blockedIntegrations', { gemini: true }); CALLS.length = 0;
  await assert.rejects(engine.translatePl('x')); assert.equal(CALLS.length, 0);
  await assert.rejects(engine.mediaToText({ bytes: new Uint8Array([1, 2]), mime: 'image/png', type: 'image', consent: true })); assert.equal(CALLS.length, 0);
  await store.setSetting('blockedIntegrations', {});
});

test('M7 limit kosztów sprawdzany także przed modelem zapasowym', async () => {
  await store.setSetting('prices', { gemini: { input: 1e6, output: 1e6 } });
  await store.setSetting('budget', { dailyUsd: 0, monthlyUsd: 0, totalUsd: 0.5 });
  await store.setSetting('models', { gemini: { economy: 'gemini-2.5-pro', fallback: ['gemini-3.5-flash'] } });
  CALLS.length = 0; await assert.rejects(engine.translatePl('x'.repeat(50)), (e) => e.code === 'BUDGET'); assert.equal(CALLS.length, 0);
  await store.setSetting('budget', { dailyUsd: 0, monthlyUsd: 0, totalUsd: 0 }); await store.setSetting('prices', null);
});

test('M8 zdjęcia/nagrania: najlepszy model; 404 → kolejny model, ten sam dostawca', async () => {
  await store.setSetting('models', { gemini: { economy: 'gemini-3.5-flash-lite', advanced: 'gemini-2.5-flash', fallback: ['gemini-3.5-flash'] } });
  CALLS.length = 0; const r = await engine.mediaToText({ bytes: new Uint8Array([1, 2, 3]), mime: 'image/png', type: 'image', consent: true });
  assert.equal(r.model, 'gemini-3.5-flash'); assert.deepEqual(CALLS, ['gemini-2.5-flash', 'gemini-3.5-flash']);
});

test('M9 klucz Google w nowym formacie „AQ.…” wykrywany i maskowany', () => {
  const k = 'AQ.SYNTHETIC-unit-test-key-0000000000000000000';
  assert.ok(guard.hasSecret(`klucz: ${k}`)); assert.doesNotMatch(guard.maskSecrets(`x ${k} y`), /unit-test-key/);
  assert.ok(cardM.findForbidden(`Mój klucz ${k}`).length > 0, 'wizytówka blokuje klucz w treści');
  assert.ok(!guard.hasSecret('FAQ. Odpowiedzi na częste pytania klientów są poniżej'), 'brak fałszywego alarmu na zwykłym tekście');
});

// --- limity darmowej puli (treść błędów jak z prawdziwego API 10.12.2026) ---
const Q_DAY = JSON.stringify({ error: { code: 429, message: 'You exceeded your current quota... Quota exceeded for metric: generativelanguage.googleapis.com/generate_content_free_tier_requests, limit: 20, model: gemini-3.6-flash', details: [{ violations: [{ quotaId: 'GenerateRequestsPerDayPerProjectPerModel-FreeTier', quotaValue: '20' }] }] } });
const Q_PLAN = JSON.stringify({ error: { code: 429, message: 'You exceeded your current quota... Quota exceeded for metric: generate_content_free_tier_input_token_count, limit: 0, model: gemini-3.1-pro' } });
const Q_MIN = JSON.stringify({ error: { code: 429, message: 'Quota exceeded for metric: generate_content_free_tier_requests, limit: 10, quotaId: GenerateRequestsPerMinutePerProjectPerModel-FreeTier' } });

test('M10 klasyfikacja limitów: dzienny / limit 0 / minutowy', () => {
  assert.equal(prov.quotaKind(429, Q_DAY), 'day'); assert.equal(prov.quotaKind(429, Q_PLAN), 'plan'); assert.equal(prov.quotaKind(429, Q_MIN), 'minute'); assert.equal(prov.quotaKind(503, Q_DAY), null);
});

test('M11 dzienny limit: od razu kolejny model, bez ponowienia; pomijany do resetu', async () => {
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url, o) => { const m = decodeURIComponent(String(url).match(/models\/([^:?]+)/)[1]); if (m === 'gemini-3.6-flash') { CALLS.push(m); return new Response(Q_DAY, { status: 429 }); } return realFetch(url, o); };
  await store.setSetting('models', { gemini: { economy: 'gemini-3.6-flash', fallback: ['gemini-3.5-flash'] } });
  CALLS.length = 0; const r = await engine.translatePl('Hallo');
  assert.match(r, /3\.5-flash/); assert.deepEqual(CALLS, ['gemini-3.6-flash', 'gemini-3.5-flash'], 'jedno zapytanie na wyczerpany model, bez ponowienia');
  assert.equal(engine.modelsCfg().gemini.exhausted['gemini-3.6-flash'], prov.pacificDay());
  CALLS.length = 0; await engine.translatePl('Danke'); assert.deepEqual(CALLS, ['gemini-3.5-flash'], 'do resetu limitu bez wywołań wyczerpanego modelu');
  // następny dzień rozliczeniowy: model znów brany pod uwagę
  await store.setSetting('models', { ...engine.modelsCfg(), gemini: { ...engine.modelsCfg().gemini, exhausted: { 'gemini-3.6-flash': '2000-01-01' } } });
  assert.equal(engine.modelCandidates('gemini', 'economy')[0], 'gemini-3.6-flash');
  globalThis.fetch = realFetch;
});

test('M12 sprawdzenie modeli przy zapisie klucza: limit 0 = niedostępny, dzienny limit = zapas na później', async () => {
  const f = async (url, o) => { const m = decodeURIComponent(url.match(/models\/([^:?]+)/)[1]); if (m === 'gemini-3.6-flash') return new Response(Q_DAY, { status: 429 }); if (m === 'gemini-3.1-pro-preview') return new Response(Q_PLAN, { status: 429 }); return globalThis.fetch(url, o); };
  const r = await prov.probeModels('gemini', 'AQ.test', LIST, { fetchImpl: f });
  assert.ok(r.unavailable.includes('gemini-3.1-pro-preview') && r.unavailable.includes('gemini-2.5-pro'));
  assert.ok(r.fallback.includes('gemini-3.6-flash') && r.fallback.indexOf('gemini-3.6-flash') > r.fallback.indexOf(r.economy), 'wyczerpany na dziś — w zapasie, za działającymi');
  assert.equal(r.exhausted['gemini-3.6-flash'], prov.pacificDay()); assert.notEqual(r.economy, 'gemini-3.6-flash');
});

test('M13 polski fragment w obcojęzycznej odpowiedzi wykrywany, bez fałszywych alarmów', () => {
  assert.deepEqual(engine.polishFragments('Encomenda mínima de 500 sztuk.'), ['sztuk']);
  assert.deepEqual(engine.polishFragments('Ich bin der Vertreter von Michał Gajda, Herr Łukasz.', ['Łukasz']), []);
  assert.deepEqual(engine.polishFragments('Jsem zástupce, cena je 10,90 EUR za kus.'), [], 'czeskie „cena” to nie polski fragment');
  assert.deepEqual(engine.polishFragments('Merhaba, Michał Gajda adına çalışıyorum.'), []);
});

test('M14 pisownia nazw w transkrypcji: to samo brzmienie → słownik; inne słowa bez zmian; poprawki jawne', async () => {
  const ingest = await import('../src/ingest.js');
  assert.equal(ingest.colognePhonetic('EYFEL'), ingest.colognePhonetic('Eifel'));
  const r = ingest.fixSpelling('Hallo Nadia, hier spricht Loter von Neto. Wir bestellen 500 Flaschen Eifel.', ['EYFEL', 'Netto', 'Lothar']);
  assert.equal(r.text, 'Hallo Nadia, hier spricht Lothar von Netto. Wir bestellen 500 Flaschen EYFEL.');
  assert.equal(r.fixes.length, 3);
});
