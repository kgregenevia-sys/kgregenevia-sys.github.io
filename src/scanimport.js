// rc.6: import pakietów ze Skanera Stwórcy (link HTTPS) do profilu Stwórcy w ALTER.
// Pakiet = ZIP bez kompresji: manifest.json + nagranie.enc (porcje: [długość u32 LE][IV 12 B][szyfrogram AES-256-GCM + tag]).
// Klucz z hasła skanera: PBKDF2-SHA256 (liczba iteracji i sól w manifeście). Odszyfrowane nagranie trafia do zaszyfrowanej bazy
// telefonu (kolekcja media, rodzaj „scan”) — nigdzie nie jest wysyłane. Materiał do budowy reprezentacji 3D i profilu zachowania.
import * as store from './store.js';

const dec = new TextDecoder();
/** Odczyt ZIP-a bez kompresji (metoda 0) z katalogu centralnego. */
export function readZip(u8) {
  const v = new DataView(u8.buffer, u8.byteOffset, u8.byteLength); let e = -1;
  for (let i = u8.length - 22; i >= Math.max(0, u8.length - 65557); i--) if (v.getUint32(i, true) === 0x06054b50) { e = i; break; }
  if (e < 0) throw new Error('To nie jest pakiet skanu (brak struktury ZIP).');
  const n = v.getUint16(e + 10, true); let p = v.getUint32(e + 16, true); const files = {};
  for (let k = 0; k < n; k++) {
    if (v.getUint32(p, true) !== 0x02014b50) throw new Error('Uszkodzony pakiet skanu.');
    const method = v.getUint16(p + 10, true), size = v.getUint32(p + 20, true), nl = v.getUint16(p + 28, true), xl = v.getUint16(p + 30, true), cl = v.getUint16(p + 32, true), off = v.getUint32(p + 42, true);
    const name = dec.decode(u8.subarray(p + 46, p + 46 + nl));
    if (method !== 0) throw new Error('Pakiet skanu ma nieobsługiwaną kompresję.');
    const lnl = v.getUint16(off + 26, true), lxl = v.getUint16(off + 28, true); const start = off + 30 + lnl + lxl;
    files[name] = u8.subarray(start, start + size); p += 46 + nl + xl + cl;
  }
  return files;
}
const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
async function deriveKey(pw, kdf) {
  const b = await crypto.subtle.importKey('raw', new TextEncoder().encode(pw), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', salt: unb64(kdf.salt), iterations: kdf.iterations, hash: 'SHA-256' }, b, { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
}
/** Sprawdza i odszyfrowuje pakiet. Zwraca { manifest, bytes }. Złe hasło = błąd, nic nie jest zapisywane. */
export async function openPackage(u8, password) {
  const f = readZip(u8 instanceof Uint8Array ? u8 : new Uint8Array(u8));
  if (!f['manifest.json'] || !f['nagranie.enc']) throw new Error('Pakiet nie zawiera nagrania skanu.');
  const man = JSON.parse(dec.decode(f['manifest.json']));
  if (man.format !== 'alter-scan-1' || man.cipher !== 'AES-256-GCM' || man.kdf?.alg !== 'PBKDF2-SHA256') throw new Error('Nieznany format pakietu skanu.');
  const key = await deriveKey(password, man.kdf); const enc = f['nagranie.enc']; const v = new DataView(enc.buffer, enc.byteOffset, enc.byteLength); const parts = []; let i = 0, total = 0;
  try {
    while (i < enc.length) { const n = v.getUint32(i, true); const ch = enc.subarray(i + 4, i + 4 + n); const pt = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: ch.subarray(0, 12) }, key, ch.subarray(12))); parts.push(pt); total += pt.length; i += 4 + n; }
  } catch { throw new Error('Nieprawidłowe hasło skanera albo uszkodzony pakiet.'); }
  if (man.stage?.size && total !== man.stage.size) throw new Error('Rozmiar odszyfrowanego nagrania nie zgadza się z manifestem.');
  const bytes = new Uint8Array(total); let o = 0; for (const p of parts) { bytes.set(p, o); o += p.length; }
  return { manifest: man, bytes };
}
/** Import do profilu Stwórcy: nagranie (zaszyfrowane w bazie telefonu) + ocena jakości. Ponowny import etapu zastępuje poprzedni. */
export async function importPackage(u8, password) {
  const { manifest, bytes } = await openPackage(u8, password); const st = manifest.stage;
  for (const old of store.all('media').filter((m) => m.kind === 'scan' && m.stage === st.stage)) await store.del('media', old.id);
  const rec = await store.putMedia({ kind: 'scan', type: 'video', stage: st.stage, title: st.title, mime: st.mime || 'video/mp4', name: st.name, duration: st.dur, w: st.w, h: st.h, score: st.score, quality: st.quality, recorded_at: st.at, source: 'Skaner Stwórcy (link)', analysis: 'oczekuje' }, bytes.buffer);
  await store.logEvent('scan.imported', { stage: st.stage, score: st.score, mb: Math.round(bytes.length / 1e5) / 10 });
  return { id: rec.id, stage: st.stage, title: st.title, score: st.score, size: bytes.length };
}
export const STAGE_ORDER = ['twarz-przod', 'twarz-katy', 'glowa-360', 'sylwetka', 'mimika', 'spojrzenie', 'dlonie', 'glos-czytanie', 'glos-emocje', 'rozmowa'];
/** Stan materiału skanu w profilu: które etapy są, jakiej jakości, czego brakuje. */
export function status() {
  const have = Object.fromEntries(store.all('media').filter((m) => m.kind === 'scan').map((m) => [m.stage, m]));
  return STAGE_ORDER.map((s) => ({ stage: s, ok: !!have[s], title: have[s]?.title || s, score: have[s]?.score ?? null, at: have[s]?.recorded_at || null, analysis: have[s]?.analysis || null }));
}
