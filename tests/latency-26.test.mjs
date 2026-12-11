// Pomiary rozmowy i macierz języków: tylko udane, zmierzone próby oznaczają język jako działający.
import 'fake-indexeddb/auto';
import { test } from 'node:test';
import assert from 'node:assert/strict';
globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} };
const store = await import('../src/store.js');
const lat = await import('../src/latency.js');
await store.init(); await store.setupPin('2468');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
test('L1 tura: czasy do pierwszego tokenu i mowy, mediany per język', async () => {
  for (let i = 0; i < 3; i++) { const m = lat.turn({ source: 'głos', text: 'Hallo, wie geht es Ihnen heute?' }); await sleep(20); m.mark('first_token'); await sleep(10); m.mark('first_speech'); m.mark('first_token'); await m.end({ ok: true, reply: 'Mir geht es gut, danke der Nachfrage. Wie kann ich helfen?', spoken: true }); }
  const de = lat.stats().find((s) => s.lang === 'de'); assert.equal(de.ok, 3); assert.equal(de.voiceIn, 3); assert.ok(de.first_token_ms >= 15 && de.first_speech_ms > de.first_token_ms && de.total_ms >= de.first_speech_ms);
});
test('L2 macierz: język bez udanej próby = nie sprawdzono; błąd nie potwierdza', async () => {
  const m = lat.turn({ text: 'Bonjour, pouvez-vous m’aider avec la commande?' }); await m.end({ ok: false, error: 'quota' });
  await lat.recordClone('ja', { ok: false, ms: 900 });
  const mx = Object.fromEntries(lat.matrix().map((r) => [r.lang, r]));
  assert.equal(mx.de.verified, true); assert.equal(mx.de.spoken, true);
  assert.equal(mx.fr?.verified ?? false, false); assert.equal(mx.ja?.clone ?? false, false);
  await lat.recordClone('pl', { ok: true, ms: 7000, seconds: 8.7 }); assert.equal(Object.fromEntries(lat.matrix().map((r) => [r.lang, r])).pl.clone, true);
});
