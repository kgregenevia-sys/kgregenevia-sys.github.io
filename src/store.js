// ALTER AI — lokalny, szyfrowany magazyn danych (IndexedDB + AES-GCM).
// Klucz szyfrujący powstaje z PIN-u właściciela (PBKDF2, 310 000 iteracji) i istnieje tylko w pamięci.
// Bez PIN-u danych nie da się odczytać — także z kopii zapasowej.

const DB_NAME = 'alter-ai';
const DB_VER = 4;
// v1.0 (schemat 2): zdrowie, projekty, finanse, klienci, instancje, sesje instancji, kolejka agenta — osobne kolekcje (izolacja modułów).
export const COLLECTIONS = ['memories', 'tasks', 'messages', 'brains', 'events', 'costs', 'settings', 'media', 'health', 'projects', 'clients', 'finance', 'instances', 'sessions', 'queue',
  // rc.3 (schemat 3): materiały do nauki, rejestr ustaleń, dziennik operacji (idempotencja), wersje reprezentacji,
  // integracje, cykl sprzedaży, dostawcy, aktywa/produkty, zapotrzebowania, wiadomości wideo
  'materials', 'agreements', 'ops', 'reps', 'repversions', 'connectors', 'deals', 'partners', 'assets', 'demands', 'videos',
  // rc.5 (schemat 4): konta i wiadomości e-mail, komunikacja agent–agent, profile ze skanerów i wywiadów, akademia, wizytówki
  'mailaccounts', 'mail', 'agentmsgs', 'profiles', 'courses', 'cards'];

let db = null;
let key = null;
const cache = new Map(); // col -> Map(id -> obj)

const enc = new TextEncoder();
const dec = new TextDecoder();
const b64 = (buf) => {
  const u = new Uint8Array(buf);
  let s = '';
  for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000));
  return btoa(s);
};
const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

function openDb() {
  return new Promise((resolve, reject) => {
    const r = indexedDB.open(DB_NAME, DB_VER);
    r.onupgradeneeded = () => {
      const d = r.result;
      if (!d.objectStoreNames.contains('meta')) d.createObjectStore('meta');
      for (const c of COLLECTIONS) if (!d.objectStoreNames.contains(c)) d.createObjectStore(c, { keyPath: 'id' });
    };
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}

function tx(store, mode, fn) {
  return new Promise((resolve, reject) => {
    const t = db.transaction(store, mode);
    const s = t.objectStore(store);
    let out;
    Promise.resolve(fn(s)).then((v) => { out = v; });
    t.oncomplete = () => resolve(out);
    t.onerror = () => reject(t.error);
  });
}
const reqP = (r) => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });

async function deriveKey(pin, salt) {
  const base = await crypto.subtle.importKey('raw', enc.encode(pin), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: 310_000, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

async function encryptBytes(bytes, k = key) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, k, bytes);
  const out = new Uint8Array(12 + ct.byteLength);
  out.set(iv, 0); out.set(new Uint8Array(ct), 12);
  return out;
}
async function decryptBytes(bytes, k = key) {
  const iv = bytes.slice(0, 12);
  return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, k, bytes.slice(12)));
}
const encryptJson = async (obj) => encryptBytes(enc.encode(JSON.stringify(obj)));
const decryptJson = async (bytes) => JSON.parse(dec.decode(await decryptBytes(bytes)));

export async function init() {
  db = await openDb();
  const salt = await tx('meta', 'readonly', (s) => reqP(s.get('salt')));
  return { hasPin: !!salt };
}

export const isUnlocked = () => !!key;

export async function setupPin(pin) {
  if (!/^\d{4,8}$/.test(pin)) throw new Error('PIN musi mieć od 4 do 8 cyfr.');
  const salt = crypto.getRandomValues(new Uint8Array(16));
  key = await deriveKey(pin, salt);
  const check = await encryptBytes(enc.encode('ALTER-OK'));
  await tx('meta', 'readwrite', (s) => { s.put(salt, 'salt'); s.put(check, 'check'); s.put(new Date().toISOString(), 'created_at'); });
  for (const c of COLLECTIONS) cache.set(c, new Map());
}

export async function unlock(pin) {
  const [salt, check] = await tx('meta', 'readonly', async (s) => [await reqP(s.get('salt')), await reqP(s.get('check'))]);
  const k = await deriveKey(pin, salt);
  try {
    const v = dec.decode(await decryptBytes(check, k));
    if (v !== 'ALTER-OK') throw new Error();
  } catch {
    throw new Error('Nieprawidłowy PIN.');
  }
  key = k;
  await loadAll();
}

/** Potwierdzenie PIN-em bez zmiany stanu (zmiany uprawnień agenta wymagają akceptacji właściciela). */
export async function verifyPin(pin) {
  const [salt, check] = await tx('meta', 'readonly', async (s) => [await reqP(s.get('salt')), await reqP(s.get('check'))]);
  try { return dec.decode(await decryptBytes(check, await deriveKey(String(pin || ''), salt))) === 'ALTER-OK'; } catch { return false; }
}

export function lock() { key = null; cache.clear(); }

// Metadane systemowe (np. migawka przed migracją) — zapisywane jako zaszyfrowane kopie, nie jawnie.
export async function putMeta(name, value) { await tx('meta', 'readwrite', (s) => s.put(value, name)); }
export async function getMeta(name) { return tx('meta', 'readonly', (s) => reqP(s.get(name))); }
export async function delMeta(name) { await tx('meta', 'readwrite', (s) => s.delete(name)); }
export async function delWhere(col, pred) { let n = 0; for (const r of all(col)) if (pred(r)) { await del(col, r.id); n++; } return n; }

async function loadAll() {
  for (const c of COLLECTIONS) {
    const rows = await tx(c, 'readonly', (s) => reqP(s.getAll()));
    const m = new Map();
    for (const r of rows) {
      try {
        const obj = c === 'media' ? { id: r.id, ...(await decryptJson(r.meta)), _blob: r.blob } : await decryptJson(r.enc);
        m.set(r.id, obj);
      } catch { /* uszkodzony rekord — pomijamy, nie przerywamy */ }
    }
    cache.set(c, m);
  }
}

export const uid = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(16).slice(2)}`);

export function all(col) { return [...(cache.get(col)?.values() ?? [])]; }
export function get(col, id) { return cache.get(col)?.get(id) ?? null; }

export async function put(col, obj) {
  if (!key) throw new Error('Aplikacja zablokowana.');
  const now = new Date().toISOString();
  const rec = { ...obj, id: obj.id || uid(), created_at: obj.created_at || now, updated_at: now };
  const bytes = await encryptJson(rec);
  await tx(col, 'readwrite', (s) => s.put({ id: rec.id, enc: bytes }));
  cache.get(col).set(rec.id, rec);
  return rec;
}

export async function del(col, id) {
  await tx(col, 'readwrite', (s) => s.delete(id));
  cache.get(col)?.delete(id);
}

// Pliki (zdjęcia, nagrania głosu, materiały biometryczne) — zawsze szyfrowane, nigdy nie wysyłane.
export async function putMedia(meta, arrayBuffer) {
  if (!key) throw new Error('Aplikacja zablokowana.');
  const id = meta.id || uid();
  const rec = { ...meta, id, created_at: meta.created_at || new Date().toISOString(), size: arrayBuffer.byteLength };
  const blob = await encryptBytes(new Uint8Array(arrayBuffer));
  const metaEnc = await encryptJson(rec);
  await tx('media', 'readwrite', (s) => s.put({ id, meta: metaEnc, blob }));
  cache.get('media').set(id, { ...rec, _blob: blob });
  return rec;
}
export async function readMedia(id) {
  const m = cache.get('media')?.get(id);
  if (!m) return null;
  return decryptBytes(m._blob);
}

export async function getSetting(name, fallback = null) {
  return get('settings', name)?.value ?? fallback;
}
export async function setSetting(name, value) {
  return put('settings', { id: name, value });
}

export async function logEvent(type, detail = {}, correlation_id = null) {
  return put('events', { type, detail, correlation_id, ts: new Date().toISOString() });
}

// Kopia zapasowa: cała baza zaszyfrowana tym samym PIN-em (do przeniesienia na inne urządzenie).
export async function exportBackup() {
  const out = { app: 'ALTER AI', format: 1, exported_at: new Date().toISOString(), meta: {}, data: {} };
  const [salt, check] = await tx('meta', 'readonly', async (s) => [await reqP(s.get('salt')), await reqP(s.get('check'))]);
  out.meta = { salt: b64(salt), check: b64(check) };
  for (const c of COLLECTIONS) {
    const rows = await tx(c, 'readonly', (s) => reqP(s.getAll()));
    out.data[c] = rows.map((r) => (c === 'media' ? { id: r.id, meta: b64(r.meta), blob: b64(r.blob) } : { id: r.id, enc: b64(r.enc) }));
  }
  return out;
}

export async function importBackup(json, pin) {
  if (json?.app !== 'ALTER AI') throw new Error('To nie jest kopia ALTER AI.');
  const salt = unb64(json.meta.salt);
  const k = await deriveKey(pin, salt);
  try { await decryptBytes(unb64(json.meta.check), k); } catch { throw new Error('PIN nie pasuje do tej kopii.'); }
  await wipe(false);
  await tx('meta', 'readwrite', (s) => { s.put(salt, 'salt'); s.put(unb64(json.meta.check), 'check'); });
  for (const c of COLLECTIONS) {
    const rows = json.data[c] || [];
    await tx(c, 'readwrite', (s) => {
      for (const r of rows) s.put(c === 'media' ? { id: r.id, meta: unb64(r.meta), blob: unb64(r.blob) } : { id: r.id, enc: unb64(r.enc) });
    });
  }
  key = k;
  await loadAll();
}

export async function wipe(resetMeta = true) {
  for (const c of COLLECTIONS) await tx(c, 'readwrite', (s) => s.clear());
  if (resetMeta) await tx('meta', 'readwrite', (s) => s.clear());
  cache.clear();
  if (resetMeta) key = null;
}
