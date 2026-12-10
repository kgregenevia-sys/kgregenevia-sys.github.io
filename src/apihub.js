// ALTER AI — API Hub: jeden rejestr wszystkich silników (modele, głos, rozpoznawanie mowy, postać).
// Silnik wymienia się w ustawieniach — reszta aplikacji woła Hub, a nie konkretnego dostawcę.
// Klucze żyją wyłącznie w zaszyfrowanym magazynie telefonu. Publiczna wizytówka (moduł 15) ma osobny
// serwer z własnymi kluczami po stronie serwera — telefon nigdy nie wysyła tam kluczy ani pamięci prywatnej.
import * as store from './store.js';
import { PROVIDERS } from './providers.js';

export const ENGINE_TYPES = {
  llm: 'Modele językowe (mózg)',
  tts: 'Synteza mowy (głos)',
  stt: 'Rozpoznawanie mowy (słuch)',
  avatar: 'Postać',
};

export const ENGINES = [
  ...Object.entries(PROVIDERS).map(([id, p]) => ({ id, type: 'llm', label: p.label, fields: ['key'], keyUrl: p.keyUrl, cost: id === 'gemini' ? 'darmowa pula' : 'płatne wg zużycia' })),
  { id: 'system-tts', type: 'tts', label: 'Głos systemu telefonu', fields: [], cost: '0 zł', note: 'Offline, wiele języków, NIE Twój głos.' },
  { id: 'alter-voice', type: 'tts', label: 'Mój głos — ALTER Voice Server', fields: ['url', 'token'], cost: '0 zł (własny serwer / Hugging Face Space)', note: 'Klon Twojego głosu (XTTS-v2, 17 języków). Działa, gdy serwer jest uruchomiony.' },
  { id: 'system-stt', type: 'stt', label: 'Rozpoznawanie mowy systemu', fields: [], cost: '0 zł', note: 'Na Androidzie zwykle usługa Google.' },
  { id: 'face3d', type: 'avatar', label: 'ALTER 3D (na telefonie)', fields: [], cost: '0 zł' },
  { id: 'portrait25d', type: 'avatar', label: 'Portret 2.5D', fields: [], cost: '0 zł' },
];

const DEFAULT_HUB = { active: { tts: 'system-tts', stt: 'system-stt', avatar: 'face3d' }, config: {}, lang: 'auto' };

export function hub() { return { ...DEFAULT_HUB, ...(store.get('settings', 'hub')?.value || {}) }; }
export async function setHub(patch) {
  const h = hub();
  const next = { ...h, ...patch, active: { ...h.active, ...(patch.active || {}) }, config: { ...h.config, ...(patch.config || {}) } };
  await store.setSetting('hub', next);
  await store.logEvent('hub.changed', { active: next.active });
  return next;
}
export function engineConfig(id) { return hub().config[id] || {}; }
export async function setEngineConfig(id, cfg) { return setHub({ config: { [id]: { ...engineConfig(id), ...cfg } } }); }
export const activeEngine = (type) => hub().active[type];

// ---------- ALTER Voice Server (Twój klon głosu) ----------
export function voiceServer() {
  if ((store.get('settings', 'blockedIntegrations')?.value || {}).voice) return null;
  const c = engineConfig('alter-voice');
  return c.url ? { url: c.url.replace(/\/$/, ''), token: c.token || '' } : null;
}

const authHeaders = (vs) => (vs.token ? { authorization: `Bearer ${vs.token}`, 'x-alter-token': vs.token } : {});

export async function voiceServerHealth() {
  const vs = voiceServer();
  if (!vs) return { ok: false, reason: 'brak adresu serwera' };
  try {
    const r = await fetch(`${vs.url}/health`, { headers: authHeaders(vs) });
    if (!r.ok) return { ok: false, reason: `HTTP ${r.status}` };
    return { ok: true, ...(await r.json()) };
  } catch (e) { return { ok: false, reason: e.message }; }
}

/** Synteza Twoim głosem. Zwraca { blob, ms } albo rzuca błąd (aplikacja wtedy wraca do głosu systemu). */
export async function synthMyVoice(text, lang, { signal } = {}) {
  const vs = voiceServer();
  if (!vs) throw new Error('Serwer głosu nie jest skonfigurowany.');
  const t0 = performance.now();
  const r = await fetch(`${vs.url}/tts`, {
    method: 'POST', signal,
    headers: { 'content-type': 'application/json', ...authHeaders(vs) },
    body: JSON.stringify({ text, language: lang }),
  });
  if (!r.ok) throw new Error(`Serwer głosu: HTTP ${r.status}`);
  const blob = await r.blob();
  await store.put('costs', { provider: 'alter-voice', model: 'xtts-v2', input: text.length, output: 0, usd: 0, purpose: 'tts', ts: new Date().toISOString(), latency_ms: Math.round(performance.now() - t0) });
  return { blob, latencyMs: Math.round(performance.now() - t0) };
}

/** Dodanie nagrania do profilu głosu na serwerze — wyłącznie po wyraźnej zgodzie właściciela (consent=tak). */
export async function enrollVoice(bytes, mime = 'audio/ogg', name = 'probka') {
  const vs = voiceServer();
  if (!vs) throw new Error('Serwer głosu nie jest skonfigurowany.');
  const ext = mime.includes('wav') ? 'wav' : mime.includes('mp4') || mime.includes('m4a') ? 'm4a' : mime.includes('webm') ? 'webm' : mime.includes('mpeg') ? 'mp3' : 'ogg';
  const fd = new FormData();
  fd.append('file', new Blob([bytes], { type: mime }), `${name}.${ext}`);
  const r = await fetch(`${vs.url}/enroll?consent=tak`, { method: 'POST', body: fd, headers: authHeaders(vs) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.detail || `HTTP ${r.status}`);
  await store.logEvent('voice.enrolled', { seconds: j.added_seconds, total: j.seconds });
  return j;
}
