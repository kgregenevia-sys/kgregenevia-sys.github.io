// ORDER 002 / pakiety 7–8 — logika panelu głosu (języki tylko po rzeczywistym teście i odsłuchu) i wideo (napisy, znak AI).
import 'fake-indexeddb/auto';
import { test } from 'node:test';
import assert from 'node:assert/strict';
globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} };
globalThis.performance ??= { now: () => Date.now() };
const store = await import('../src/store.js');
const engine = await import('../src/engine.js');
const hub = await import('../src/apihub.js');
const video = await import('../src/video.js');
await store.init(); await store.setupPin('2468'); await engine.ensureDefaults();

test('język „obsługiwany” dopiero po rzeczywistym wygenerowaniu i akceptacji odsłuchu', async () => {
  await hub.setEngineConfig('alter-voice', { url: 'http://voice.local', token: 't' });
  let n = 0;
  globalThis.fetch = async (url, init) => { n++; const b = JSON.parse(init.body); if (b.language === 'ar') return new Response(JSON.stringify({ detail: 'Model głosu nie jest załadowany' }), { status: 503 });
    return new Response(new Uint8Array(4800), { status: 200, headers: { 'X-Synth-Ms': '2100', 'X-Audio-Seconds': '3.10', 'X-Audio-Rms': '0.0800', 'X-Audio-Peak': '0.700', 'X-Audio-Clipping': '0.0000' } }); };
  let s = hub.languageStatus(['pl', 'de', 'ar']); assert.equal(s.approved.length, 0); assert.ok(s.untested.includes('de'));
  const r = await hub.testLanguage('de'); assert.equal(r.technicalOk, true); assert.equal(r.quality.serverMs, 2100);
  s = hub.languageStatus(['pl', 'de', 'ar']); assert.ok(s.generated.includes('de')); assert.ok(!s.approved.includes('de'), 'samo wygenerowanie to jeszcze nie akceptacja');
  await hub.approveLanguage('de', true); s = hub.languageStatus(['pl', 'de', 'ar']); assert.ok(s.approved.includes('de'));
  await assert.rejects(hub.testLanguage('ar'), /503 — Model głosu nie jest załadowany/);
  s = hub.languageStatus(['pl', 'de', 'ar']); assert.ok(s.failed.includes('ar')); assert.match(hub.langTests().ar.error, /Model głosu/);
  await hub.approveLanguage('pl', false); assert.ok(hub.languageStatus(['pl']).rejected.includes('pl'));
  assert.equal(n, 2);
});

test('zablokowany serwer głosu w Centrum Stwórcy = brak wywołań', async () => {
  await store.setSetting('blockedIntegrations', { voice: true });
  assert.equal(hub.voiceServer(), null); await assert.rejects(hub.synthMyVoice('test', 'pl'), /nie jest skonfigurowany/);
  await store.setSetting('blockedIntegrations', {});
});

test('wideo: napisy zgodne z czasem, stały znak AI, formaty i tła', () => {
  const t = 'Cześć Marcin. Cena ustalona, dostawa w siedem dni. Odezwij się!';
  assert.equal(video.captionAt(t, 0, 6000), 'Cześć Marcin.'); assert.equal(video.captionAt(t, 5990, 6000), 'Odezwij się!');
  assert.equal(video.AI_LABEL('Michał Gajda'), 'Cyfrowa reprezentacja AI · Michał Gajda');
  assert.deepEqual(Object.keys(video.FORMATS), ['pion', 'kwadrat', 'poziom']); assert.ok(Object.keys(video.BACKGROUNDS).length >= 4);
});
