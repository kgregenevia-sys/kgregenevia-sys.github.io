// Baza danych (Cloudflare D1) — schemat tworzy się sam przy pierwszym uruchomieniu.
export const SCHEMA_VERSION = 3;

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS config (k TEXT PRIMARY KEY, v TEXT, updated_at INTEGER)`,
  `CREATE TABLE IF NOT EXISTS contacts (id INTEGER PRIMARY KEY AUTOINCREMENT, channel TEXT NOT NULL, ext_id TEXT NOT NULL, username TEXT, name TEXT, first_seen INTEGER, last_seen INTEGER, last_inbound INTEGER, opted_out INTEGER DEFAULT 0, stage TEXT DEFAULT 'nowy', tags TEXT DEFAULT '', email TEXT, phone TEXT, notes TEXT, source TEXT, UNIQUE(channel, ext_id))`,
  `CREATE TABLE IF NOT EXISTS conversations (id INTEGER PRIMARY KEY AUTOINCREMENT, contact_id INTEGER UNIQUE NOT NULL, status TEXT DEFAULT 'bot', paused_until INTEGER DEFAULT 0, flow TEXT, flow_data TEXT, disclosed INTEGER DEFAULT 0, needs_owner INTEGER DEFAULT 0, owner_reason TEXT, last_preview TEXT, updated_at INTEGER)`,
  `CREATE TABLE IF NOT EXISTS messages (id INTEGER PRIMARY KEY AUTOINCREMENT, conv_id INTEGER NOT NULL, dir TEXT NOT NULL, text TEXT, intent TEXT, source TEXT, status TEXT, ext_mid TEXT, meta TEXT, created_at INTEGER)`,
  `CREATE INDEX IF NOT EXISTS idx_msg_conv ON messages(conv_id, created_at)`,
  `CREATE INDEX IF NOT EXISTS idx_msg_created ON messages(created_at)`,
  `CREATE INDEX IF NOT EXISTS idx_msg_mid ON messages(ext_mid)`,
  `CREATE TABLE IF NOT EXISTS events (id TEXT PRIMARY KEY, created_at INTEGER)`,
  `CREATE TABLE IF NOT EXISTS kb (id INTEGER PRIMARY KEY AUTOINCREMENT, kind TEXT DEFAULT 'wiedza', category TEXT DEFAULT '', title TEXT, content TEXT, tags TEXT DEFAULT '', priority INTEGER DEFAULT 0, active INTEGER DEFAULT 1, uses INTEGER DEFAULT 0, updated_at INTEGER)`,
  `CREATE VIRTUAL TABLE IF NOT EXISTS kb_fts USING fts5(title, content, tags, category, content='kb', content_rowid='id', tokenize='unicode61 remove_diacritics 2')`,
  `CREATE TRIGGER IF NOT EXISTS kb_ai AFTER INSERT ON kb BEGIN INSERT INTO kb_fts(rowid, title, content, tags, category) VALUES (new.id, new.title, new.content, new.tags, new.category); END`,
  `CREATE TRIGGER IF NOT EXISTS kb_ad AFTER DELETE ON kb BEGIN INSERT INTO kb_fts(kb_fts, rowid, title, content, tags, category) VALUES ('delete', old.id, old.title, old.content, old.tags, old.category); END`,
  `CREATE TRIGGER IF NOT EXISTS kb_au AFTER UPDATE ON kb BEGIN INSERT INTO kb_fts(kb_fts, rowid, title, content, tags, category) VALUES ('delete', old.id, old.title, old.content, old.tags, old.category); INSERT INTO kb_fts(rowid, title, content, tags, category) VALUES (new.id, new.title, new.content, new.tags, new.category); END`,
  `CREATE TABLE IF NOT EXISTS links (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE NOT NULL, label TEXT, category TEXT DEFAULT '', url TEXT NOT NULL, discount_code TEXT, discount_desc TEXT, affiliate INTEGER DEFAULT 1, verified_at INTEGER, valid_until INTEGER, active INTEGER DEFAULT 1, clicks INTEGER DEFAULT 0, sent INTEGER DEFAULT 0)`,
  `CREATE TABLE IF NOT EXISTS triggers (id INTEGER PRIMARY KEY AUTOINCREMENT, source TEXT DEFAULT 'comment', keyword TEXT NOT NULL, reply TEXT, link_code TEXT, public_reply TEXT, active INTEGER DEFAULT 1, fired INTEGER DEFAULT 0)`,
  `CREATE TABLE IF NOT EXISTS workshops (id INTEGER PRIMARY KEY AUTOINCREMENT, brand TEXT, title TEXT NOT NULL, starts_at TEXT, place TEXT, price TEXT, seats INTEGER DEFAULT 0, description TEXT, payment_info TEXT, active INTEGER DEFAULT 1)`,
  `CREATE TABLE IF NOT EXISTS registrations (id INTEGER PRIMARY KEY AUTOINCREMENT, workshop_id INTEGER NOT NULL, contact_id INTEGER, name TEXT, email TEXT, phone TEXT, consent INTEGER DEFAULT 0, status TEXT DEFAULT 'zgloszona', created_at INTEGER)`,
  `CREATE TABLE IF NOT EXISTS business_leads (id INTEGER PRIMARY KEY AUTOINCREMENT, contact_id INTEGER, company TEXT, kind TEXT, details TEXT, email TEXT, status TEXT DEFAULT 'nowe', created_at INTEGER)`,
  `CREATE TABLE IF NOT EXISTS usage (day TEXT NOT NULL, provider TEXT NOT NULL, calls INTEGER DEFAULT 0, tokens_in INTEGER DEFAULT 0, tokens_out INTEGER DEFAULT 0, errors INTEGER DEFAULT 0, PRIMARY KEY(day, provider))`,
  `CREATE TABLE IF NOT EXISTS stats (day TEXT NOT NULL, metric TEXT NOT NULL, n INTEGER DEFAULT 0, PRIMARY KEY(day, metric))`,
  `CREATE TABLE IF NOT EXISTS insights (id INTEGER PRIMARY KEY AUTOINCREMENT, created_at INTEGER, kind TEXT, title TEXT, body TEXT, status TEXT DEFAULT 'propozycja')`,
  `CREATE TABLE IF NOT EXISTS audit (id INTEGER PRIMARY KEY AUTOINCREMENT, at INTEGER, actor TEXT, action TEXT, detail TEXT)`,
  `CREATE INDEX IF NOT EXISTS idx_audit_at ON audit(at)`,
];

let migrated = false;

export async function ensureSchema(env) {
  if (migrated) return;
  if (!env.DB) throw new Error('Brak powiązania bazy D1 o nazwie DB');
  let v = 0;
  try {
    const row = await env.DB.prepare(`SELECT v FROM config WHERE k='schema_version'`).first();
    v = row ? Number(row.v) : 0;
  } catch (_) { v = 0; }
  if (v < SCHEMA_VERSION) {
    await env.DB.batch(SCHEMA.map((s) => env.DB.prepare(s)));
    await env.DB.prepare(`INSERT INTO config(k,v,updated_at) VALUES('schema_version',?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v, updated_at=excluded.updated_at`).bind(String(SCHEMA_VERSION), now()).run();
  }
  migrated = true;
  CFG = null;
}

export const now = () => Math.floor(Date.now() / 1000);
export const today = (t = Date.now()) => new Date(t).toISOString().slice(0, 10);

// ---------- konfiguracja (z opcjonalnym szyfrowaniem sekretów) ----------
const SECRET_KEYS = new Set(['ig_token', 'ig_app_secret', 'fb_app_secret', 'fb_page_token', 'wa_token', 'gemini_key', 'link_secret']);

async function aesKey(env) {
  if (!env.MASTER_KEY) return null;
  const raw = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(env.MASTER_KEY));
  return crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);
}
const b64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf)));
const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

async function seal(env, value) {
  const key = await aesKey(env);
  if (!key) return value;
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(value));
  return 'enc:' + b64(iv) + ':' + b64(ct);
}
async function unseal(env, value) {
  if (typeof value !== 'string' || !value.startsWith('enc:')) return value;
  const key = await aesKey(env);
  if (!key) return null;
  const [, iv, ct] = value.split(':');
  try {
    const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(iv) }, key, unb64(ct));
    return new TextDecoder().decode(pt);
  } catch (_) { return null; }
}

export const DEFAULTS = {
  running: '1',             // START/STOP
  mode: 'auto',             // auto | manual
  brand_name: 'zielonamama33',
  owner_name: 'Angelika',
  owner_email: '',
  assistant_name: 'Zielona Asystentka AI',
  tone: 'ciepły, rzeczowy, na „Ty”, krótkie zdania, maksymalnie 1–2 emoji',
  categories: 'Zielona żywność, Napoje i koktajle, Kosmetyki naturalne, Akcesoria, Warsztaty',
  graph_version: 'v24.0',
  verify_token: '',
  llm_order: 'workers_ai,gemini',
  workers_ai_model: '@cf/meta/llama-3.3-70b-instruct-fp8-fast',
  gemini_model: 'gemini-3.5-flash-lite',
  ai_daily_cap: '300',      // maks. wywołań modeli dziennie (kontrola kosztów)
  wa_monthly_cap: '900',    // WhatsApp: darmowe 1000 odpowiedzi/mies. — zostawiamy zapas
  per_contact_daily_cap: '20',
  global_hourly_cap: '400',
  retention_days: '180',
  link_max_age_days: '30',  // link/kod musi być zweryfikowany w ostatnich N dniach
  owner_pause_hours: '12',  // po ręcznej odpowiedzi Angeliki bot milknie w tej rozmowie
  story_mention_thanks: '1',
  ntfy_topic: '',
  payment_info: 'Szczegóły płatności Angelika prześle po potwierdzeniu zapisu.',
};

// pamięć podręczna konfiguracji: 1 zapytanie zamiast kilkudziesięciu na wiadomość (plan Free: maks. 50 zapytań D1 na wywołanie)
let CFG = null, CFG_AT = 0;
const PLAIN = new Map();
async function loadAll(env) {
  if (CFG && Date.now() - CFG_AT < 10000) return CFG;
  const rows = (await env.DB.prepare(`SELECT k, v FROM config`).all()).results || [];
  CFG = new Map(rows.map((r) => [r.k, r.v]));
  CFG_AT = Date.now();
  PLAIN.clear();
  return CFG;
}
export function invalidateConfig() { CFG = null; }
export async function getConfig(env, k) {
  const m = await loadAll(env);
  const v = m.get(k);
  if (v === null || v === undefined) return DEFAULTS[k] ?? null;
  if (!SECRET_KEYS.has(k)) return v;
  if (!PLAIN.has(k)) PLAIN.set(k, await unseal(env, v));
  return PLAIN.get(k);
}
export async function getConfigs(env, keys) {
  const out = {};
  for (const k of keys) out[k] = await getConfig(env, k);
  return out;
}
export async function setConfig(env, k, v) {
  const val = v === null || v === undefined ? null : String(v);
  const stored = val !== null && SECRET_KEYS.has(k) ? await seal(env, val) : val;
  await env.DB.prepare(`INSERT INTO config(k,v,updated_at) VALUES(?,?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v, updated_at=excluded.updated_at`).bind(k, stored, now()).run();
  if (CFG) { CFG.set(k, stored); PLAIN.delete(k); }
}
export async function hasConfig(env, k) {
  const v = (await loadAll(env)).get(k);
  return !!v;
}

export async function audit(env, actor, action, detail = '') {
  await env.DB.prepare(`INSERT INTO audit(at,actor,action,detail) VALUES(?,?,?,?)`).bind(now(), actor, action, String(detail).slice(0, 2000)).run();
}
export async function bump(env, metric, n = 1) {
  await env.DB.prepare(`INSERT INTO stats(day,metric,n) VALUES(?,?,?) ON CONFLICT(day,metric) DO UPDATE SET n=n+excluded.n`).bind(today(), metric, n).run();
}
// zwraca true, jeśli zdarzenie jest nowe (idempotencja webhooków i odpowiedzi prywatnych)
export async function once(env, id) {
  const r = await env.DB.prepare(`INSERT OR IGNORE INTO events(id,created_at) VALUES(?,?)`).bind(id, now()).run();
  return (r.meta?.changes ?? 0) > 0;
}

export async function sha256hex(s) {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
export async function hmacHex(secret, data) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', key, typeof data === 'string' ? new TextEncoder().encode(data) : data);
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
export function randomToken(bytes = 24) {
  const a = crypto.getRandomValues(new Uint8Array(bytes));
  return [...a].map((b) => b.toString(16).padStart(2, '0')).join('');
}
export function timingSafeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}
