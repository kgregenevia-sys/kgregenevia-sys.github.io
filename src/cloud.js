// ALTER — infrastruktura w chmurze sterowana z telefonu (rc.6).
// Dostawcy są wymienni: 'gcp-cloudrun' (Google Cloud Run) albo 'url' (dowolny serwer głosu pod własnym adresem).
// Aplikacja nie zależy od jednego silnika ani jednej chmury: serwer głosu ma zawsze ten sam interfejs (/health, /tts, /enroll…).
//
// Bezpieczeństwo (rc.6): BEZ stałych kluczy w telefonie. Logowanie kontem Google Stwórcy (systemowe okno Google na Androidzie)
// daje krótkotrwały token dostępu (~1 h). Do wywołania niepublicznej usługi Cloud Run telefon prosi Google (IAM Credentials)
// o jednorazowy token tożsamości w imieniu konta „alter-invoker”, które ma wyłącznie prawo wywołania tej jednej usługi.
// Cofnięcie dostępu: myaccount.google.com → Bezpieczeństwo → aplikacje innych firm. Tryb z kluczem konta usługi — tylko awaryjnie.
import * as store from './store.js';
import { request } from './net.js';

export const PROVIDERS = {
  'gcp-cloudrun': { label: 'Google Cloud Run (Warszawa)', manage: true, note: 'Start/stop, koszty, zużycie i wersje z telefonu. Skala do zera — płacisz tylko za pracę.' },
  url: { label: 'Własny adres serwera głosu', manage: false, note: 'Dowolny serwer z interfejsem ALTER Voice (np. inna chmura). Bez sterowania kosztami z aplikacji.' },
};
// Stawki USD (Cloud Run, rozliczanie za czas żądań; Warszawa = Tier 2 — przyjęte z zapasem). Koszty stałe: rejestr obrazów.
export const RATES = { cpu: 0.0000336, mem: 0.0000035, arGbMonth: 0.10, arFreeGb: 0.5, imageGb: 5.6 };
const DEFAULTS = { provider: 'gcp-cloudrun', auth: 'google', account: '', project: '', projectNumber: '', region: 'europe-central2', service: 'alter-voice', invoker: 'alter-invoker', bucket: '', url: '', vcpu: 4, memGib: 8, limitUsd: 8, budgetUsd: 10, useForVoice: false };

export const config = () => ({ ...DEFAULTS, ...(store.get('settings', 'cloudInfra')?.value || {}) });
export async function setConfig(patch) {
  const next = { ...config(), ...patch };
  if (next.project && !next.bucket) next.bucket = `${next.project}-alter-meter`;
  await store.setSetting('cloudInfra', next); await store.logEvent('cloud.config', { provider: next.provider, region: next.region, service: next.service });
  return next;
}
export const frozen = () => !!store.get('settings', 'cloudFrozen')?.value?.on;
export const consent = () => store.get('settings', 'cloudVoiceConsent')?.value || null;
export const POLICY_VERSION = 'bio-cloud-1';

// ---------- klucz konta usługi (telefon) ----------
export function key() { return store.get('settings', 'cloudSA')?.value || null; }
export function keyInfo() { const k = key(); return k ? { email: k.client_email, project: k.project_id, id: (k.private_key_id || '').slice(0, 8) } : null; }
// Tryb awaryjny (niezalecany): klucz konta usługi zaimportowany do zaszyfrowanej bazy. Domyślnie NIEużywany.
export async function importKey(text) {
  let k; try { k = typeof text === 'string' ? JSON.parse(text) : text; } catch { throw new Error('To nie jest plik klucza JSON.'); }
  if (k?.type !== 'service_account' || !k.client_email || !k.private_key?.includes('PRIVATE KEY') || !k.project_id) throw new Error('Plik nie wygląda na klucz konta usługi Google (service_account).');
  if (!/^alter-phone@/.test(k.client_email)) throw new Error(`To klucz konta ${k.client_email} — zaimportuj klucz konta „alter-phone” (ma tylko potrzebne uprawnienia).`);
  await store.setSetting('cloudSA', { type: k.type, project_id: k.project_id, client_email: k.client_email, private_key_id: k.private_key_id, private_key: k.private_key, token_uri: k.token_uri || 'https://oauth2.googleapis.com/token' });
  await setConfig({ auth: 'key', ...(config().project ? {} : { project: k.project_id }) });
  tokens.clear(); await store.logEvent('cloud.key_imported', { email: k.client_email });   // bez treści klucza
  return keyInfo();
}
export async function removeKey(pin) {
  if (!(await store.verifyPin(pin))) throw new Error('Błędny PIN.');
  await store.del('settings', 'cloudSA'); await setConfig({ auth: 'google' }); tokens.clear(); await store.logEvent('cloud.key_removed', {});
}

// ---------- tokeny Google (JWT RS256 → oauth2) ----------
const tokens = new Map();
const b64u = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const b64uStr = (s) => b64u(new TextEncoder().encode(s));
function pemToDer(pem) { const b = atob(pem.replace(/-----[^-]+-----/g, '').replace(/\s+/g, '')); const u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u.buffer; }
export async function signJwt(claims, k = key()) {
  const head = { alg: 'RS256', typ: 'JWT', ...(k.private_key_id ? { kid: k.private_key_id } : {}) };
  const data = `${b64uStr(JSON.stringify(head))}.${b64uStr(JSON.stringify(claims))}`;
  const ck = await crypto.subtle.importKey('pkcs8', pemToDer(k.private_key), { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
  return `${data}.${b64u(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', ck, new TextEncoder().encode(data)))}`;
}
const authz = () => { const C = globalThis.Capacitor; return globalThis.AlterGoogleAuthz || (C?.isNativePlatform?.() && C.registerPlugin ? C.registerPlugin('GoogleAuthz') : null); };
export const CLOUD_SCOPES = ['https://www.googleapis.com/auth/cloud-platform'];
/** Logowanie kontem Google Stwórcy (okno systemowe). interactive=false — tylko odświeżenie bez okna, gdy zgoda już jest. */
export async function signIn({ interactive = true } = {}) {
  const p = authz(); if (!p) throw Object.assign(new Error('Logowanie Google działa w aplikacji na telefonie.'), { code: 'NO_NATIVE' });
  if (!interactive && !store.get('settings', 'cloudGoogle')?.value?.granted) throw Object.assign(new Error('Zaloguj się kontem Google w ☰ → Infrastruktura.'), { code: 'NEED_SIGNIN' });
  const r = await p.authorize({ scopes: CLOUD_SCOPES, ...(config().account ? { account: config().account } : {}) });
  tokens.set('access:', { token: r.accessToken, exp: Date.now() + Math.min(3300, r.expiresInSec || 3300) * 1000 });
  await store.setSetting('cloudGoogle', { granted: true, at: new Date().toISOString(), scopes: r.grantedScopes || CLOUD_SCOPES });   // bez tokenu (żyje tylko w pamięci)
  await store.logEvent('cloud.signed_in', {}); return true;
}
export const signedIn = () => !!store.get('settings', 'cloudGoogle')?.value?.granted;
async function mint(kind, aud) {
  const id = `${kind}:${aud || ''}`; const c = tokens.get(id); if (c && c.exp > Date.now() + 60_000) return c.token;
  if (config().auth !== 'key' || !key()) {   // tryb domyślny: konto Google, bez kluczy w telefonie
    if (kind === 'access') { await signIn({ interactive: false }); return tokens.get('access:').token; }
    const cf = config(); if (!cf.project) throw new Error('Brak projektu Google Cloud — przejdź kreator w ☰ → Infrastruktura.');
    const sa = `${cf.invoker}@${cf.project}.iam.gserviceaccount.com`;
    const r = await request(`https://iamcredentials.googleapis.com/v1/projects/-/serviceAccounts/${encodeURIComponent(sa)}:generateIdToken`, { method: 'POST', headers: { authorization: `Bearer ${await mint('access')}` }, json: { audience: aud, includeEmail: true }, timeoutMs: 20000 });
    if (!r.data?.token) throw new Error('Google nie wydał tokenu tożsamości.');
    tokens.set(id, { token: r.data.token, exp: Date.now() + 55 * 60_000 }); return r.data.token;
  }
  const k = key();
  const iat = Math.floor(Date.now() / 1000);
  const claims = { iss: k.client_email, sub: k.client_email, aud: k.token_uri, iat, exp: iat + 3600, ...(kind === 'id' ? { target_audience: aud } : { scope: 'https://www.googleapis.com/auth/cloud-platform' }) };
  const body = `grant_type=${encodeURIComponent('urn:ietf:params:oauth:grant-type:jwt-bearer')}&assertion=${await signJwt(claims, k)}`;
  const r = await request(k.token_uri, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body, timeoutMs: 20000 });
  const token = kind === 'id' ? r.data?.id_token : r.data?.access_token; if (!token) throw new Error('Google nie wydał tokenu.');
  tokens.set(id, { token, exp: Date.now() + 55 * 60_000 }); return token;
}
export const accessToken = () => mint('access');
export const idToken = (audience) => mint('id', audience);
const api = async (url, opt = {}) => request(url, { ...opt, headers: { ...(opt.headers || {}), authorization: `Bearer ${await accessToken()}` }, timeoutMs: opt.timeoutMs || 30000 });

// ---------- Cloud Run: stan, start, stop ----------
const svc = () => { const c = config(); return `https://run.googleapis.com/v2/projects/${c.project}/locations/${c.region}/services/${c.service}`; };
export function describe(s) {
  const manual0 = s?.scaling?.scalingMode === 'MANUAL' && Number(s?.scaling?.manualInstanceCount || 0) === 0;
  const internal = s?.ingress === 'INGRESS_TRAFFIC_INTERNAL_ONLY';
  const cond = s?.terminalCondition || {}; const ok = cond.state === 'CONDITION_SUCCEEDED';
  const ctr = s?.template?.containers?.[0] || {};
  return { state: manual0 || internal ? 'zatrzymany' : ok ? 'gotowy' : cond.state ? 'błąd' : 'nieznany', ready: ok && !manual0 && !internal, stoppedBy: manual0 ? 'skalowanie 0' : internal ? 'ruch tylko wewnętrzny' : null,
    url: s?.uri || '', image: ctr.image || '', cpu: ctr.resources?.limits?.cpu, memory: ctr.resources?.limits?.memory, maxInstances: s?.template?.scaling?.maxInstanceCount ?? null,
    revision: s?.latestReadyRevision?.split('/').pop() || '', message: cond.message || '', updated: s?.updateTime || '' };
}
export async function status() {
  const c = config();
  if (c.provider !== 'gcp-cloudrun') return { state: c.url ? 'własny serwer' : 'nieskonfigurowany', url: c.url, ready: !!c.url, manage: false };
  const d = describe((await api(svc())).data);
  if (d.url && d.url !== c.url) await setConfig({ url: d.url });
  await store.setSetting('cloudStatus', { ...d, at: new Date().toISOString() });
  return { ...d, manage: true };
}
async function needPin(pin) { if (!(await store.verifyPin(pin))) throw new Error('Błędny PIN.'); }
export async function stop(pin) { await needPin(pin); return stopRemote('na żądanie właściciela'); }
async function stopRemote(reason) {
  const r = await api(`${svc()}?update_mask=launchStage,scaling.scalingMode,scaling.manualInstanceCount`, { method: 'PATCH', json: { launchStage: 'BETA', scaling: { scalingMode: 'MANUAL', manualInstanceCount: 0 } } });
  await store.logEvent('cloud.stopped', { reason }); return r.data;
}
export async function start(pin) {
  await needPin(pin);
  if (frozen()) throw new Error('Włączony jest STOP awaryjny — najpierw go zdejmij (PIN).');
  const r = await api(`${svc()}?update_mask=launchStage,scaling.scalingMode,scaling.manualInstanceCount,ingress`, { method: 'PATCH', json: { launchStage: 'BETA', ingress: 'INGRESS_TRAFFIC_ALL', scaling: { scalingMode: 'AUTOMATIC', manualInstanceCount: null } } });
  await store.logEvent('cloud.started', {}); return r.data;
}
/** STOP awaryjny: bez PIN-u (ma działać natychmiast), wyłącza serwer i blokuje każde wywołanie chmury z aplikacji. */
export async function emergencyStop() {
  await store.setSetting('cloudFrozen', { on: true, at: new Date().toISOString() });
  let remote = null;
  try { if (config().provider === 'gcp-cloudrun' && key()) { await stopRemote('STOP awaryjny'); remote = 'wyłączony'; } } catch (e) { remote = `nie udało się: ${e.message}`; }
  await store.logEvent('cloud.emergency_stop', { remote }); return { local: 'zablokowane', remote };
}
export async function unfreeze(pin) { await needPin(pin); await store.setSetting('cloudFrozen', { on: false, at: new Date().toISOString() }); await store.logEvent('cloud.unfrozen', {}); }

// ---------- koszty i zużycie ----------
export const rate = (c = config()) => c.vcpu * RATES.cpu + c.memGib * RATES.mem;
const monthStart = (d = new Date()) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1));
export async function meter() {
  const c = config(); const m = new Date().toISOString().slice(0, 7);
  try { const r = await api(`https://storage.googleapis.com/storage/v1/b/${c.bucket}/o/${encodeURIComponent(`meter/${m}.json`)}?alt=media`); return { ok: true, month: m, ...(r.data || {}) }; }
  catch (e) { if (e.status === 404) return { ok: true, month: m, seconds: 0, usd_est: 0, requests: 0, rejected: 0 }; return { ok: false, error: e.status ? `HTTP ${e.status}` : e.message }; }
}
export async function usage() {
  const c = config(); const end = new Date(); const startT = monthStart(end);
  const q = (metric, extra = '') => `https://monitoring.googleapis.com/v3/projects/${c.project}/timeSeries?filter=${encodeURIComponent(`metric.type="run.googleapis.com/${metric}" AND resource.labels.service_name="${c.service}"${extra}`)}&interval.startTime=${startT.toISOString()}&interval.endTime=${end.toISOString()}&aggregation.alignmentPeriod=${Math.max(60, Math.round((end - startT) / 1000))}s&aggregation.perSeriesAligner=ALIGN_SUM&aggregation.crossSeriesReducer=REDUCE_SUM`;
  const sum = (d) => (d?.timeSeries || []).reduce((a, ts) => a + (ts.points || []).reduce((b, p) => b + Number(p.value?.doubleValue ?? p.value?.int64Value ?? 0), 0), 0);
  try {
    const [bt, rq] = await Promise.all([api(q('container/billable_instance_time')), api(q('request_count'))]);
    const seconds = Math.round(sum(bt.data) * 10) / 10;
    return { ok: true, seconds, requests: Math.round(sum(rq.data)), usd: Math.round(seconds * rate(c) * 10000) / 10000, source: 'Google Cloud Monitoring' };
  } catch (e) { return { ok: false, error: e.status ? `HTTP ${e.status}` : e.message }; }
}
export function fixedMonthly() { return Math.max(0, (RATES.imageGb - RATES.arFreeGb) * RATES.arGbMonth); }
export async function costs() {
  const c = config(); const [m, u] = await Promise.all([meter(), usage()]);
  const compute = Math.max(m.ok ? m.usd_est || 0 : 0, u.ok ? u.usd : 0);   // bierzemy większą z dwóch miar
  const fixed = fixedMonthly(); const total = Math.round((compute + fixed) * 100) / 100;
  return { month: new Date().toISOString().slice(0, 7), compute: Math.round(compute * 100) / 100, fixed: Math.round(fixed * 100) / 100, total, budgetUsd: c.budgetUsd, limitUsd: c.limitUsd,
    pct: Math.round((total / c.budgetUsd) * 100), meter: m, usage: u, perMinute: Math.round(rate(c) * 60 * 10000) / 10000 };
}

// ---------- token aplikacji i nagłówki dla serwera głosu ----------
let appTok = null;
export async function appToken() {
  if (appTok) return appTok;
  const c = config();
  const r = await api(`https://secretmanager.googleapis.com/v1/projects/${c.project}/secrets/alter-voice-token/versions/latest:access`);
  appTok = atob(r.data?.payload?.data || ''); if (!appTok) throw new Error('Nie udało się odczytać tokenu serwera głosu.');
  return appTok;
}
export async function voiceHeaders(url) {
  if (frozen()) throw Object.assign(new Error('STOP awaryjny chmury jest włączony — serwer głosu zablokowany.'), { code: 'FROZEN' });
  return { authorization: `Bearer ${await idToken(url)}`, 'x-alter-token': await appToken() };
}
export const _reset = () => { tokens.clear(); appTok = null; };

// ---------- diagnostyka ----------
export async function diagnostics({ wake = false } = {}) {
  const out = []; const step = async (name, fn) => { const t0 = Date.now(); try { const d = await fn(); out.push({ name, ok: true, detail: d, ms: Date.now() - t0 }); return d; } catch (e) { out.push({ name, ok: false, detail: e.message, ms: Date.now() - t0 }); return null; } };
  await step('Dostęp Google', async () => { if (config().auth === 'key' && keyInfo()) return `klucz awaryjny ${keyInfo().email}`; if (!signedIn()) throw new Error('zaloguj się kontem Google'); return 'konto Google (bez kluczy)'; });
  if (!signedIn() && !(config().auth === 'key' && key())) return out;
  await step('Token Google (podpis w telefonie)', async () => { await accessToken(); return 'wydany'; });
  const st = await step('Usługa Cloud Run', async () => { const s = await status(); return `${s.state}${s.revision ? ` · ${s.revision}` : ''}`; });
  await step('Licznik wydatków (bucket)', async () => { const m = await meter(); if (!m.ok) throw new Error(m.error); return `${(m.usd_est || 0).toFixed(2)} / ${config().limitUsd} USD`; });
  if (wake && st && !/zatrzymany/.test(st)) await step('Serwer głosu odpowiada (/health)', async () => {
    const url = config().url; const r = await request(`${url}/health`, { headers: await voiceHeaders(url), timeoutMs: 120000 });
    return `${r.data?.engine} · ${r.data?.license} · próbki: ${r.data?.samples}`;
  });
  await store.logEvent('cloud.diagnostics', { ok: out.every((x) => x.ok), steps: out.length });
  return out;
}

// ---------- wersje serwera: aktualizacja i powrót ----------
export async function revisions() {
  const r = await api(`${svc()}/revisions`);
  return (r.data?.revisions || []).map((v) => ({ name: v.name.split('/').pop(), image: v.containers?.[0]?.image || '', created: v.createTime, ready: (v.conditions || []).some((c) => c.type === 'Ready' && c.state === 'CONDITION_SUCCEEDED') }));
}
export async function rollback(revision, pin) {
  await needPin(pin);
  const r = await api(`${svc()}?update_mask=traffic`, { method: 'PATCH', json: { traffic: [{ type: 'TRAFFIC_TARGET_ALLOCATION_TYPE_REVISION', revision, percent: 100 }] } });
  await store.logEvent('cloud.rollback', { revision }); return r.data;
}
export async function updateImage(image, pin) {
  await needPin(pin);
  if (!/^[a-z0-9-]+-docker\.pkg\.dev\/[^/]+\/[^/]+\/voice:[\w.-]+$/.test(image)) throw new Error('Nieprawidłowy adres obrazu (oczekiwany: REGION-docker.pkg.dev/PROJEKT/alter/voice:WERSJA).');
  const s = (await api(svc())).data; const ctr = { ...(s.template.containers[0]), image };
  const r = await api(`${svc()}?update_mask=template.containers`, { method: 'PATCH', json: { template: { ...s.template, containers: [ctr, ...s.template.containers.slice(1)] } } });
  await store.logEvent('cloud.update_image', { image }); return r.data;
}

// ---------- zgoda na przetwarzanie próbek głosu w chmurze ----------
export async function setConsent(on, pin) {
  await needPin(pin);
  await store.setSetting('cloudVoiceConsent', on ? { at: new Date().toISOString(), policy: POLICY_VERSION } : null);
  await store.logEvent('cloud.voice_consent', { on: !!on, policy: POLICY_VERSION });
}
export async function purgeRemote() {
  const url = config().url; if (!url) throw new Error('Brak adresu serwera.');
  const r = await request(`${url}/cloud/purge`, { method: 'POST', headers: await voiceHeaders(url), timeoutMs: 120000 });
  await store.logEvent('cloud.purged', { files: r.data?.deleted }); return r.data;
}

// ---------- kopia i odtworzenie konfiguracji (bez sekretów) ----------
export function exportConfig() { const c = config(); return { format: 'alter-cloud-1', exported_at: new Date().toISOString(), config: c, key: keyInfo() }; }
export async function importConfig(json) {
  const j = typeof json === 'string' ? JSON.parse(json) : json;
  if (j?.format !== 'alter-cloud-1' || !j.config) throw new Error('To nie jest kopia konfiguracji chmury ALTER.');
  const allowed = Object.fromEntries(Object.entries(j.config).filter(([k]) => k in DEFAULTS));
  return setConfig(allowed);
}

// ---------- rc.6: mobilny kreator konfiguracji chmury (wszystko z telefonu, bez komputera) ----------
/** Polecenie do wklejenia w Google Cloud Shell (przeglądarka telefonu). preview=true — podgląd bez tworzenia czegokolwiek. */
export async function installCommand({ preview = true } = {}) {
  const { BUNDLE_B64, BUNDLE_SHA256 } = await import('./cloudbundle.js'); const p = config().project || 'PROJEKT';
  return `mkdir -p ~/alter && cd ~/alter && echo '${BUNDLE_B64}' | base64 -d > alter.tgz && echo '${BUNDLE_SHA256}  alter.tgz' | sha256sum -c - && tar xzf alter.tgz && gcloud config set project ${p} && ${preview ? 'DRY_RUN=1' : 'ZATWIERDZAM=tak'} bash server/cloudrun/deploy.sh`;
}
export const LINKS = {
  billing: (p) => `https://console.cloud.google.com/billing/linkedaccount?project=${encodeURIComponent(p)}`,
  shell: () => 'https://shell.cloud.google.com/?show=terminal',
  budgets: () => 'https://console.cloud.google.com/billing/budgets',
};
/** Stan kreatora: każdy krok sprawdzany prawdziwym zapytaniem do Google (gdy jesteś zalogowany). */
export async function wizard() {
  const c = config(); const steps = []; const add = (id, label, ok, detail = '', action = null) => steps.push({ id, label, ok, detail, action });
  add('google', 'Logowanie kontem Google (bez kluczy w telefonie)', signedIn(), signedIn() ? 'zalogowano' : 'dotknij „Zaloguj Google”', 'signIn');
  if (!signedIn()) return steps;
  let proj = null;
  try { proj = (await api(`https://cloudresourcemanager.googleapis.com/v1/projects/${encodeURIComponent(c.project || c.projectNumber || '121783488849')}`)).data; if (proj?.projectId && proj.projectId !== c.project) await setConfig({ project: proj.projectId, projectNumber: proj.projectNumber, bucket: `${proj.projectId}-alter-meter` }); add('project', 'Projekt Google Cloud', !!proj?.projectId, proj ? `${proj.name || ''} (${proj.projectId}, nr ${proj.projectNumber})` : ''); }
  catch (e) { add('project', 'Projekt Google Cloud', false, e.status ? `HTTP ${e.status}` : e.message); return steps; }
  const pid = config().project; let bill = null;
  try { bill = (await api(`https://cloudbilling.googleapis.com/v1/projects/${pid}/billingInfo`)).data; add('billing', 'Rozliczenia włączone (płatne zasoby dopiero po instalacji)', !!bill?.billingEnabled, bill?.billingEnabled ? 'włączone' : 'wyłączone — włącz przyciskiem', 'billing'); }
  catch (e) { add('billing', 'Rozliczenia', false, e.status ? `HTTP ${e.status}` : e.message, 'billing'); }
  let svcOk = false;
  try { const s = await status(); svcOk = !!s.url; add('install', 'Serwer głosu zainstalowany (Cloud Shell)', svcOk, `${s.state} · ${s.url}`, 'install'); }
  catch (e) { add('install', 'Serwer głosu zainstalowany (Cloud Shell)', false, e.status === 404 ? 'jeszcze nie — skopiuj polecenie i wklej w Cloud Shell' : (e.status ? `HTTP ${e.status}` : e.message), 'install'); }
  if (bill?.billingAccountName) {
    try { const b = (await api(`https://billingbudgets.googleapis.com/v1/${bill.billingAccountName}/budgets`)).data; const mine = (b?.budgets || []).find((x) => x.displayName === 'ALTER AI — limit'); add('budget', 'Budżet z automatycznym wyłącznikiem', !!mine, mine ? `${mine.amount?.specifiedAmount?.units || '?'} ${mine.amount?.specifiedAmount?.currencyCode || ''} / mies.` : 'tworzy go instalacja'); }
    catch (e) { add('budget', 'Budżet z automatycznym wyłącznikiem', false, e.status ? `HTTP ${e.status}` : e.message); }
  }
  add('consent', 'Zgoda na próbki głosu w chmurze (tylko RAM)', !!consent(), consent() ? `udzielona ${consent().at.slice(0, 10)}` : 'po Twojej decyzji', 'consent');
  if (svcOk) add('voice', 'Używaj serwera w chmurze dla „Mój głos”', !!config().useForVoice, config().useForVoice ? 'tak' : 'włącz po teście', 'useForVoice');
  await store.setSetting('cloudWizard', { at: new Date().toISOString(), done: steps.filter((s) => s.ok).length, total: steps.length });
  return steps;
}
