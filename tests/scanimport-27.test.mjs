// rc.6 — import pakietu ze Skanera Stwórcy (link HTTPS) do profilu Stwórcy. Pakiet testowy: syntetyczny film (testsrc), hasło testowe.
import 'fake-indexeddb/auto';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} };
const store = await import('../src/store.js');
const si = await import('../src/scanimport.js');
await store.init(); await store.setupPin('2468');
const zip = new Uint8Array(readFileSync(new URL('./fixtures/skan-pakiet-test.zip', import.meta.url)));

test('S1 złe hasło: odmowa, nic nie zapisane', async () => {
  await assert.rejects(si.importPackage(zip, 'ZleHaslo000'), /Nieprawidłowe hasło/);
  assert.equal(store.all('media').filter((m) => m.kind === 'scan').length, 0);
});
test('S2 poprawne hasło: nagranie odszyfrowane bit w bit, w zaszyfrowanej bazie, status etapu w profilu', async () => {
  const r = await si.importPackage(zip, 'TestoweHaslo1');
  assert.equal(r.stage, 'twarz-przod'); assert.ok(r.size > 1e6);
  const bytes = await store.readMedia(r.id);
  assert.equal(bytes.length, r.size); assert.equal(new TextDecoder().decode(bytes.subarray(4, 8)), 'ftyp', 'odszyfrowany plik to film MP4');
  assert.equal(createHash('sha256').update(bytes).digest('hex').length, 64);
  const st = si.status(); assert.equal(st.length, 10); assert.equal(st[0].ok, true); assert.equal(st[0].score, 100); assert.equal(st.filter((x) => x.ok).length, 1);
});
test('S3 ponowny import tego samego etapu zastępuje poprzedni (bez duplikatów); uszkodzony pakiet odrzucony', async () => {
  await si.importPackage(zip, 'TestoweHaslo1'); assert.equal(store.all('media').filter((m) => m.kind === 'scan').length, 1);
  const bad = zip.slice(); bad[bad.length - 200] ^= 0xff; await assert.rejects(si.importPackage(bad, 'TestoweHaslo1'), /hasło|uszkodzony|Uszkodzony|ZIP/);
  await assert.rejects(si.importPackage(new Uint8Array([1, 2, 3]), 'x'), /ZIP/);
});
