// Biometria + Android Keystore: logika aplikacji z atrapą wtyczki natywnej (sama wtyczka — test na telefonie).
import 'fake-indexeddb/auto';
import { test } from 'node:test';
import assert from 'node:assert/strict';
globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} };
const store = await import('../src/store.js');
const bio = await import('../src/biometric.js');
await store.init(); await store.setupPin('2468');
await store.put('memories', { content: 'dane sprzed włączenia biometrii', status: 'aktywny' });

// atrapa zachowująca się jak SecureUnlockPlugin: sekret „w Keystore”, unieważnienie po zmianie odcisków, wybór PIN-u
const mock = { secret: null, available: true, reason: 'ok', invalidate: false, userChoosesPin: false, calls: [],
  async isAvailable() { return { available: this.available, reason: this.reason, enrolled: this.secret != null }; },
  async enroll({ secret }) { this.calls.push('enroll'); this.secret = secret; return { enrolled: true }; },
  async unlock() { this.calls.push('unlock');
    if (this.userChoosesPin) throw Object.assign(new Error('Wybrano PIN.'), { code: 'pin_fallback' });
    if (this.invalidate) { this.secret = null; throw Object.assign(new Error('zmieniono odciski'), { code: 'invalidated' }); }
    if (this.secret == null) throw Object.assign(new Error('brak'), { code: 'not_enrolled' });
    return { secret: this.secret }; },
  async disable() { this.secret = null; return { enrolled: false }; } };
bio._setPlugin(mock);

test('B1 włączenie wymaga poprawnego PIN-u; zły PIN nic nie zapisuje w Keystore', async () => {
  await assert.rejects(bio.enable('1111'), (e) => e.code === 'BAD_PIN'); assert.equal(mock.secret, null);
  await bio.enable('2468'); assert.equal(mock.secret, '2468'); assert.equal((await bio.status()).enabled, true);
});

test('B2 odblokowanie biometrią otwiera te same zaszyfrowane dane (bez migracji danych)', async () => {
  store.lock(); assert.equal(store.isUnlocked(), false);
  const r = await bio.unlock(); assert.ok(r.ok); assert.ok(store.isUnlocked());
  assert.ok(store.all('memories').some((m) => m.content === 'dane sprzed włączenia biometrii'));
});

test('B3 wybór „Użyj PIN-u” → ekran PIN, biometria zostaje włączona', async () => {
  store.lock(); mock.userChoosesPin = true;
  const r = await bio.unlock(); assert.equal(r.fallback, 'pin'); assert.equal(store.isUnlocked(), false); assert.equal((await bio.status()).enabled, true);
  mock.userChoosesPin = false; await store.unlock('2468');
});

test('B4 nowy odcisk w systemie unieważnia klucz → biometria wyłączona, PIN działa', async () => {
  store.lock(); mock.invalidate = true;
  const r = await bio.unlock(); assert.equal(r.reason, 'invalidated'); assert.equal((await bio.status()).enabled, false);
  await store.unlock('2468'); assert.ok(store.isUnlocked()); mock.invalidate = false;
});

test('B5 sprzęt bez biometrii: jasny powód, włączenie odrzucone, PIN bez zmian', async () => {
  mock.available = false; mock.reason = 'not_enrolled';
  const st = await bio.status(); assert.equal(st.available, false); assert.match(bio.reasonText(st.reason), /odcisku palca/);
  await assert.rejects(bio.enable('2468'), (e) => e.code === 'not_enrolled');
  mock.available = true; mock.reason = 'ok';
});

test('B6 wyłączenie usuwa sekret z Keystore; przeglądarka bez wtyczki = tylko PIN', async () => {
  await bio.enable('2468'); await bio.disable(); assert.equal(mock.secret, null); assert.equal((await bio.status()).enabled, false);
  bio._setPlugin(null); const st = await bio.status(); assert.equal(st.reason, 'web'); bio._setPlugin(mock);
});

test('B7 PIN nigdy nie trafia do bazy ani do dziennika', async () => {
  await bio.enable('2468');
  assert.ok(!store.all('events').some((e) => JSON.stringify(e.detail || {}).includes('2468')));
  assert.equal(await store.getMeta('biometric_pin'), undefined);
});
