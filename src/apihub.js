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
  // rc.6: serwer głosu w chmurze (Cloud Run) — adres i uwierzytelnienie z modułu Infrastruktura
  const cc = store.get('settings', 'cloudInfra')?.value;
  if (cc?.useForVoice && cc.provider === 'gcp-cloudrun' && cc.url) return { url: cc.url.replace(/\/$/, ''), token: '', cloud: true };
  const c = engineConfig('alter-voice');
  return c.url ? { url: c.url.replace(/\/$/, ''), token: c.token || '' } : null;
}

const authHeaders = (vs) => (vs.token ? { authorization: `Bearer ${vs.token}`, 'x-alter-token': vs.token } : {});
/** Nagłówki dla serwera głosu: własny serwer — token; chmura — token tożsamości Google + token aplikacji (z Secret Manager). */
async function hdrs(vs) { if (!vs.cloud) return authHeaders(vs); return (await import('./cloud.js')).voiceHeaders(vs.url); }

export async function voiceServerHealth() {
  const vs = voiceServer();
  if (!vs) return { ok: false, reason: 'brak adresu serwera' };
  const { request } = await import('./net.js');
  try {
    const r = await request(`${vs.url}/health`, { headers: await hdrs(vs), timeoutMs: vs.cloud ? 120000 : 15000 });
    const d = r.data || {}; await store.setSetting('voiceHealth', { engine: d.engine, license: d.license, commercial_use: d.commercial_use ?? null, languages: d.languages || [], at: new Date().toISOString() });
    return { ok: true, ...d };
  }
  catch (e) { return { ok: false, reason: e.status ? `HTTP ${e.status}` : e.message }; }
}

/** Synteza Twoim głosem. Zwraca { blob, ms } albo rzuca błąd (aplikacja wtedy wraca do głosu systemu). */
export async function synthMyVoice(text, lang, { signal, style = null, speed = null, idempotencyKey = null } = {}) {
  const vs = voiceServer();
  if (!vs) throw new Error('Serwer głosu nie jest skonfigurowany.');
  const t0 = performance.now();
  // natywny transport na telefonie: serwer w sieci domowej (http) albo przez Tailscale (https) — bez blokad przeglądarki
  const { request } = await import('./net.js');
  let r;
  // kolejność: jawny parametr → Twoje ustawienie → zatwierdzony profil głosu (tempo skorygowane pomiarem wierności) → domyślne serwera
  const bh = await import('./behavior.js'); const prof = bh.liveSettings().voice; const fix = bh.voiceCorrection();
  const sp = speed ?? hub().voiceSpeed ?? (prof ? Math.round(prof.speed * (fix || 1) * 100) / 100 : fix || null);
  const json = { text, language: lang, style: style || hub().voiceStyle || prof?.style || 'naturalny', ...(sp ? { speed: Math.max(0.7, Math.min(1.4, sp)) } : {}) };
  const H0 = { ...(await hdrs(vs)), ...(idempotencyKey ? { 'idempotency-key': String(idempotencyKey).slice(0, 100) } : {}) }; const call = () => request(`${vs.url}/tts`, { method: 'POST', headers: H0, json, raw: true, timeoutMs: 600000 });
  try {
    try { r = await call(); }
    catch (e) { // serwer zajęty (kolejka pełna) albo chwilowo bez sieci → jedno ponowienie po wskazanym czasie
      if (e.status === 409 && vs.cloud) { await reenrollCloud(); r = await call(); return finishSynth(r, text, lang, t0, vs); }   // chmura nie przechowuje próbek — dosyłamy je i ponawiamy
      if (e.status !== 429 && !e.network) throw e;
      const ra = Number(Object.entries(e.headers || {}).find(([k]) => k.toLowerCase() === 'retry-after')?.[1]) || 8;
      await new Promise((res) => setTimeout(res, Math.min(20, ra) * 1000)); r = await call();
    }
  } catch (e) { if (e.code) throw e; let d = {}; try { d = JSON.parse(new TextDecoder().decode(e.body)); } catch {} throw Object.assign(new Error(e.status ? `Serwer głosu: HTTP ${e.status}${d.detail ? ` — ${d.detail}` : ''}` : `Serwer głosu nieosiągalny (${e.message}).`), { status: e.status || 0 }); }
  return finishSynth(r, text, lang, t0, vs);
}
async function finishSynth(r, text, lang, t0, vs) {
  const blob = new Blob([r.data], { type: 'audio/wav' });
  const H = Object.fromEntries(Object.entries(r.headers || {}).map(([k, v]) => [k.toLowerCase(), v]));
  const hd = (k) => Number(H[k.toLowerCase()] || 0);
  const quality = { serverMs: hd('X-Synth-Ms'), seconds: hd('X-Audio-Seconds'), rms: hd('X-Audio-Rms'), peak: hd('X-Audio-Peak'), clipping: hd('X-Audio-Clipping') };
  const vh = store.get('settings', 'voiceHealth')?.value; let usd = 0;
  if (vs.cloud) { const c = await import('./cloud.js'); usd = Math.round(((quality.serverMs || (performance.now() - t0)) / 1000) * c.rate() * 10000) / 10000; }
  await store.put('costs', { provider: vs.cloud ? 'alter-voice-cloud' : 'alter-voice', model: vh?.engine || 'alter-voice', input: text.length, output: 0, usd, purpose: 'tts', lang, ts: new Date().toISOString(), latency_ms: Math.round(performance.now() - t0) });
  (await import('./latency.js')).recordClone(lang, { ok: quality.seconds > 0.3 && quality.rms > 0.003, ms: Math.round(performance.now() - t0), seconds: quality.seconds }).catch(() => {});
  return { blob, latencyMs: Math.round(performance.now() - t0), quality };
}

/** rc.6: WAV → AAC (serwer głosu, ffmpeg) — gdy telefon nie ma kodera AAC; film MP4 = H.264 + AAC, odtwarzany wszędzie. */
export async function encodeAac(blob) {
  const vs = voiceServer(); if (!vs) throw new Error('Serwer głosu nie jest skonfigurowany.');
  const u8 = new Uint8Array(await blob.arrayBuffer()); let bin = '';
  for (let i = 0; i < u8.length; i += 0x8000) bin += String.fromCharCode(...u8.subarray(i, i + 0x8000));
  const { request } = await import('./net.js');
  const r = await request(`${vs.url}/encode/aac`, { method: 'POST', headers: await hdrs(vs), json: { wav_b64: btoa(bin) }, raw: true, timeoutMs: 180000 });
  return r.data;
}

// ---------- ORDER 002: panel głosu — stan serwera, diagnostyka, języki przetestowane, usuwanie próbek ----------
export const VOICE_STYLES = { naturalny: 'Naturalny', spokojny: 'Spokojny (wolniej, równiej)', dynamiczny: 'Dynamiczny (szybciej, żywiej)', stanowczy: 'Stanowczy (równo, pewnie)' };
export const TEST_SENTENCES = { pl: 'Dzień dobry, mówi cyfrowy przedstawiciel Michała Gajdy.', en: 'Good morning, this is the digital representative of Michał Gajda.', de: 'Guten Tag, hier spricht der digitale Vertreter von Michał Gajda.', fr: 'Bonjour, ici le représentant numérique de Michał Gajda.', es: 'Buenos días, le habla el representante digital de Michał Gajda.', it: 'Buongiorno, sono il rappresentante digitale di Michał Gajda.', pt: 'Bom dia, fala o representante digital de Michał Gajda.', nl: 'Goedendag, u spreekt met de digitale vertegenwoordiger van Michał Gajda.', cs: 'Dobrý den, mluví digitální zástupce Michała Gajdy.', tr: 'Günaydın, Michał Gajda’nın dijital temsilcisi konuşuyor.', ru: 'Добрый день, говорит цифровой представитель Михала Гайды.', ar: 'صباح الخير، معكم الممثل الرقمي لميخائيل غايدا.', zh: '您好，我是米哈乌·盖达的数字代表。', ja: 'こんにちは、ミハウ・ガイダのデジタル代理人です。', ko: '안녕하세요, 미하우 가이다의 디지털 대리인입니다.', hu: 'Jó napot, Michał Gajda digitális képviselője beszél.', hi: 'नमस्ते, मैं मिहाउ गायदा का डिजिटल प्रतिनिधि हूँ।' };
export const langTests = () => store.get('settings', 'voiceLangTests')?.value || {};
async function saveLangTest(lang, patch) { await store.setSetting('voiceLangTests', { ...langTests(), [lang]: { ...(langTests()[lang] || {}), ...patch } }); }

/** Test języka: rzeczywiste wygenerowanie zdania. Język jest „przetestowany” dopiero po Twoim odsłuchu i akceptacji. */
export async function testLanguage(lang, { signal } = {}) {
  try {
    const r = await synthMyVoice(TEST_SENTENCES[lang] || TEST_SENTENCES.en, lang, { signal });
    const okAudio = r.quality.seconds > 0.8 && r.quality.rms > 0.005 && r.quality.clipping < 0.01;
    await saveLangTest(lang, { at: new Date().toISOString(), generated: true, technicalOk: okAudio, ms: r.quality.serverMs || r.latencyMs, quality: r.quality, approved: null, error: null });
    await store.logEvent('voice.lang_test', { lang, ok: okAudio, ms: r.quality.serverMs });
    return { ...r, technicalOk: okAudio };
  } catch (e) { await saveLangTest(lang, { at: new Date().toISOString(), generated: false, technicalOk: false, error: e.message, approved: null }); throw e; }
}
export async function approveLanguage(lang, ok) { await saveLangTest(lang, { approved: !!ok, approved_at: new Date().toISOString() }); await store.logEvent('voice.lang_approved', { lang, ok: !!ok }); }
/** Podział języków: zaakceptowane (odsłuchane), wygenerowane technicznie, z błędem, nieprzetestowane. */
export function languageStatus(serverLangs = []) {
  const t = langTests(); const all = [...new Set([...(serverLangs.map((l) => (l === 'zh-cn' ? 'zh' : l))), ...Object.keys(TEST_SENTENCES)])];
  return { approved: all.filter((l) => t[l]?.approved === true), generated: all.filter((l) => t[l]?.generated && t[l]?.approved !== true && t[l]?.approved !== false), rejected: all.filter((l) => t[l]?.approved === false), failed: all.filter((l) => t[l] && !t[l].generated), untested: all.filter((l) => !t[l]) };
}
export async function voiceDiag() {
  const vs = voiceServer(); if (!vs) return { ok: false, reason: 'brak adresu serwera' };
  const { request } = await import('./net.js');
  try { const r = await request(`${vs.url}/diag`, { headers: await hdrs(vs), timeoutMs: vs.cloud ? 120000 : 15000 }); return { ok: true, ...(r.data || {}) }; } catch (e) { return { ok: false, reason: e.status ? `HTTP ${e.status}` : e.message }; }
}
/** Usunięcie wszystkich próbek głosu na serwerze (nieodwracalne; w aplikacji poprzedzone PIN-em). */
export async function deleteVoiceSamples() {
  const vs = voiceServer(); if (!vs) throw new Error('Serwer głosu nie jest skonfigurowany.');
  const r = await fetch(`${vs.url}/voice?confirm=USUN`, { method: 'DELETE', headers: await hdrs(vs) });
  const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.detail || `HTTP ${r.status}`);
  await store.setSetting('voiceLangTests', {}); await store.logEvent('voice.samples_deleted', { deleted: j.deleted });
  return j;
}

/** Dodanie nagrania do profilu głosu na serwerze — wyłącznie po wyraźnej zgodzie właściciela (consent=tak). */
export async function enrollVoice(bytes, mime = 'audio/ogg', name = 'probka', mediaId = null) {
  const vs = voiceServer();
  if (!vs) throw new Error('Serwer głosu nie jest skonfigurowany.');
  if (vs.cloud && !(await import('./cloud.js')).consent()) throw Object.assign(new Error('Brak Twojej zgody na przetwarzanie próbek głosu w chmurze — zobacz ☰ → Infrastruktura → Dane biometryczne.'), { code: 'CONSENT' });
  const ext = mime.includes('wav') ? 'wav' : mime.includes('mp4') || mime.includes('m4a') ? 'm4a' : mime.includes('webm') ? 'webm' : mime.includes('mpeg') ? 'mp3' : 'ogg';
  const fd = new FormData();
  fd.append('file', new Blob([bytes], { type: mime }), `${name}.${ext}`);
  const r = await fetch(`${vs.url}/enroll?consent=tak`, { method: 'POST', body: fd, headers: await hdrs(vs) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.detail || `HTTP ${r.status}`);
  if (mediaId) { const ids = new Set(profileSamples()); ids.add(mediaId); await store.setSetting('voiceProfileSamples', [...ids]); }
  await store.logEvent('voice.enrolled', { seconds: j.added_seconds, total: j.seconds, cloud: !!vs.cloud });
  return j;
}
/** Nagrania, które zgodziłeś się dołączyć do klonu (identyfikatory w zaszyfrowanej bazie telefonu). */
export const profileSamples = () => store.get('settings', 'voiceProfileSamples')?.value || [];
/** Chmura trzyma próbki tylko w pamięci instancji — po jej wyłączeniu aplikacja dosyła je sama (za Twoją zgodą). */
export async function reenrollCloud() {
  const c = await import('./cloud.js');
  if (!c.consent()) throw Object.assign(new Error('Serwer głosu w chmurze nie ma Twoich próbek, a zgoda na ich przesłanie nie została udzielona (☰ → Infrastruktura).'), { code: 'CONSENT' });
  const ids = profileSamples().filter((id) => store.get('media', id));
  if (!ids.length) throw Object.assign(new Error('Brak nagrań w profilu głosu do przesłania — dodaj je w „Mój głos”.'), { code: 'NO_SAMPLES' });
  let n = 0;
  for (const id of ids) { const m = store.get('media', id); await enrollVoice(await store.readMedia(id), m.mime || 'audio/ogg', 'glos', id); n++; }
  await store.logEvent('voice.cloud_reenrolled', { samples: n }); return n;
}
