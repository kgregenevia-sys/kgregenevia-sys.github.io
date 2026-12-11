// rc.6 — Infrastruktura w chmurze sterowana z telefonu (Cloud Run): klucz, tokeny, start/stop, STOP awaryjny, koszty,
// uwierzytelnienie serwera głosu, zgoda biometryczna i automatyczne dosyłanie próbek. Sieć: atrapa (bez prawdziwego Google).
import 'fake-indexeddb/auto';
import { test } from 'node:test';
import assert from 'node:assert/strict';
globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} };
const store = await import('../src/store.js');
const net = await import('../src/net.js');
const cloud = await import('../src/cloud.js');
const apihub = await import('../src/apihub.js');
await store.init(); await store.setupPin('2468');

// syntetyczny klucz RSA (tylko test) w formacie pliku konta usługi Google
const kp = await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
const der = new Uint8Array(await crypto.subtle.exportKey('pkcs8', kp.privateKey));
const pem = `-----BEGIN PRIVATE KEY-----\n${Buffer.from(der).toString('base64').match(/.{1,64}/g).join('\n')}\n-----END PRIVATE KEY-----\n`;
const SA = { type: 'service_account', project_id: 'alter-test-project', private_key_id: 'abcdef1234567890', private_key: pem, client_email: 'alter-phone@alter-test-project.iam.gserviceaccount.com', token_uri: 'https://oauth2.googleapis.com/token' };
const URL0 = 'https://alter-voice-abc123-lm.a.run.app';
const SVC = 'https://run.googleapis.com/v2/projects/alter-test-project/locations/europe-central2/services/alter-voice';

let calls = []; let svcState = { scaling: { scalingMode: 'AUTOMATIC' }, ingress: 'INGRESS_TRAFFIC_ALL' }; let tts = []; let samplesOnServer = 0;
const json = (data, status = 200, headers = {}) => ({ status, data, headers });
net._setTransport(async (url, o) => {
  calls.push({ url, ...o });
  if (url === SA.token_uri) { const p = new URLSearchParams(o.body); const claims = JSON.parse(Buffer.from(p.get('assertion').split('.')[1], 'base64url')); return json(claims.target_audience ? { id_token: `ID.${claims.target_audience}` } : { access_token: 'ACCESS.1', expires_in: 3599 }); }
  if (url.startsWith(SVC) && o.method === 'GET' && !url.includes('/revisions')) return json({ uri: URL0, ...svcState, terminalCondition: { state: 'CONDITION_SUCCEEDED' }, latestReadyRevision: `${SVC}/revisions/alter-voice-00002-xyz`, template: { containers: [{ image: 'europe-central2-docker.pkg.dev/alter-test-project/alter/voice:rc6-1', resources: { limits: { cpu: '4', memory: '8Gi' } } }], scaling: { maxInstanceCount: 1 } } });
  if (url.startsWith(SVC) && o.method === 'PATCH') { const b = JSON.parse(o.body); if (b.scaling) svcState = { ...svcState, scaling: b.scaling }; if (b.ingress) svcState.ingress = b.ingress; return json({ name: 'operations/1' }); }
  if (url.includes('secretmanager.googleapis.com')) return json({ payload: { data: Buffer.from('APP-TOKEN-SYNTH').toString('base64') } });
  if (url.includes('storage.googleapis.com')) return json({ seconds: 600, usd_est: 0.0974, requests: 12, rejected: 0, limit_usd: 8 });
  if (url.includes('monitoring.googleapis.com')) return json({ timeSeries: [{ points: [{ value: { doubleValue: url.includes('billable_instance_time') ? 640 : 14 } }] }] });
  if (url === `${URL0}/tts`) {
    tts.push(o);
    if (svcState.limit) return { status: 402, data: new TextEncoder().encode(JSON.stringify({ detail: 'Miesięczny limit wydatków serwera głosu (8.00 USD) został osiągnięty' })), headers: {} };
    if (!samplesOnServer) return { status: 409, data: new TextEncoder().encode(JSON.stringify({ detail: 'Brak próbek głosu' })), headers: {} };
    return { status: 200, data: new Uint8Array(4000), headers: { 'X-Synth-Ms': '42000', 'X-Audio-Seconds': '7.2', 'X-Audio-Rms': '0.05', 'X-Audio-Peak': '0.6', 'X-Audio-Clipping': '0' } };
  }
  return json({ error: 'nieznany adres w teście' }, 404);
});
// /enroll idzie przez fetch (FormData) — atrapa
globalThis.fetch = async (url, o) => { calls.push({ url, method: o?.method, headers: o?.headers }); if (String(url).includes('/enroll')) { samplesOnServer++; return new Response(JSON.stringify({ ok: true, added_seconds: 14, seconds: 14 * samplesOnServer }), { status: 200 }); } return new Response('{}', { status: 404 }); };

test('CL1 import klucza: tylko konto alter-phone; klucz prywatny nie trafia do dziennika ani eksportu', async () => {
  await assert.rejects(cloud.importKey('{"type":"x"}'), /service_account/);
  await assert.rejects(cloud.importKey({ ...SA, client_email: 'owner@alter-test-project.iam.gserviceaccount.com' }), /alter-phone/);
  const i = await cloud.importKey(JSON.stringify(SA));
  assert.equal(i.email, SA.client_email); assert.equal(cloud.config().project, 'alter-test-project'); assert.equal(cloud.config().bucket, 'alter-test-project-alter-meter');
  const ev = JSON.stringify(store.all('events')); assert.ok(!ev.includes('PRIVATE KEY'));
  assert.ok(!JSON.stringify(cloud.exportConfig()).includes('PRIVATE KEY'));
});

test('CL2 token Google: JWT RS256 podpisany w telefonie (weryfikowalny), właściwe pola, pamięć podręczna', async () => {
  calls = [];
  assert.equal(await cloud.accessToken(), 'ACCESS.1'); await cloud.accessToken();
  const tok = calls.filter((c) => c.url === SA.token_uri); assert.equal(tok.length, 1, 'drugi raz z pamięci');
  const jwt = new URLSearchParams(tok[0].body).get('assertion'); const [h, p, s] = jwt.split('.');
  const pub = await crypto.subtle.exportKey('spki', kp.publicKey); const vk = await crypto.subtle.importKey('spki', pub, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
  assert.ok(await crypto.subtle.verify('RSASSA-PKCS1-v1_5', vk, Buffer.from(s, 'base64url'), new TextEncoder().encode(`${h}.${p}`)), 'podpis poprawny');
  const cl = JSON.parse(Buffer.from(p, 'base64url')); assert.equal(cl.iss, SA.client_email); assert.equal(cl.aud, SA.token_uri); assert.match(cl.scope, /cloud-platform/); assert.equal(cl.exp - cl.iat, 3600);
  assert.equal(JSON.parse(Buffer.from(h, 'base64url')).kid, SA.private_key_id);
});

test('CL3 stan usługi: gotowy / zatrzymany (skala 0) / ruch wewnętrzny; adres zapisany', async () => {
  const s = await cloud.status(); assert.equal(s.state, 'gotowy'); assert.equal(s.url, URL0); assert.equal(cloud.config().url, URL0); assert.equal(s.revision, 'alter-voice-00002-xyz');
  assert.equal(cloud.describe({ scaling: { scalingMode: 'MANUAL', manualInstanceCount: 0 }, terminalCondition: { state: 'CONDITION_SUCCEEDED' } }).state, 'zatrzymany');
  assert.equal(cloud.describe({ ingress: 'INGRESS_TRAFFIC_INTERNAL_ONLY', terminalCondition: { state: 'CONDITION_SUCCEEDED' } }).stoppedBy, 'ruch tylko wewnętrzny');
  assert.equal(cloud.describe({ terminalCondition: { state: 'CONDITION_FAILED', message: 'x' } }).state, 'błąd');
});

test('CL4 stop i start wymagają PIN-u; właściwe wywołania Cloud Run Admin API v2', async () => {
  calls = [];
  await assert.rejects(cloud.stop('0000'), /PIN/); assert.equal(calls.length, 0, 'zły PIN — zero wywołań');
  await cloud.stop('2468');
  const p = calls.find((c) => c.method === 'PATCH'); assert.ok(p.url.includes('update_mask=launchStage,scaling.scalingMode,scaling.manualInstanceCount'));
  assert.deepEqual(JSON.parse(p.body).scaling, { scalingMode: 'MANUAL', manualInstanceCount: 0 }); assert.equal(p.headers.authorization, 'Bearer ACCESS.1');
  assert.equal((await cloud.status()).state, 'zatrzymany');
  await cloud.start('2468'); const b = JSON.parse(calls.filter((c) => c.method === 'PATCH').pop().body);
  assert.equal(b.scaling.scalingMode, 'AUTOMATIC'); assert.equal(b.ingress, 'INGRESS_TRAFFIC_ALL'); assert.equal((await cloud.status()).state, 'gotowy');
});

test('CL5 koszty: licznik serwera + pomiar Google (większy) + koszty stałe; procent budżetu', async () => {
  const k = await cloud.costs();
  assert.equal(k.meter.usd_est, 0.0974); assert.equal(k.usage.seconds, 640); assert.equal(k.usage.requests, 14);
  assert.ok(Math.abs(k.compute - 0.1) < 0.011, 'większa z miar: 640 s × stawka'); assert.equal(k.fixed, 0.51); assert.equal(k.total, Math.round((k.compute + k.fixed) * 100) / 100);
  assert.equal(k.pct, Math.round((k.total / 10) * 100)); assert.ok(k.perMinute > 0.009 && k.perMinute < 0.011);
});

test('CL6 Mój głos w chmurze: token tożsamości Google + token aplikacji; bez zgody próbki NIE są wysyłane', async () => {
  await cloud.setConfig({ useForVoice: true });
  const vs = apihub.voiceServer(); assert.equal(vs.cloud, true); assert.equal(vs.url, URL0);
  calls = [];
  await assert.rejects(apihub.synthMyVoice('Dzień dobry', 'pl'), (e) => e.code === 'CONSENT');
  const t = tts.at(-1); assert.equal(t.headers.authorization, `Bearer ID.${URL0}`); assert.equal(t.headers['x-alter-token'], 'APP-TOKEN-SYNTH');
  assert.equal(calls.filter((c) => String(c.url).includes('/enroll')).length, 0, 'zero przesłanych próbek bez zgody');
  await assert.rejects(apihub.enrollVoice(new Uint8Array(10), 'audio/wav', 'glos'), (e) => e.code === 'CONSENT');
});

test('CL7 po zgodzie (PIN): serwer bez próbek → aplikacja dosyła zgodzone nagrania i ponawia; koszt naliczony', async () => {
  await assert.rejects(cloud.setConsent(true, '1111'), /PIN/);
  await cloud.setConsent(true, '2468'); assert.equal(cloud.consent().policy, cloud.POLICY_VERSION);
  const med = await store.putMedia({ type: 'voice', mime: 'audio/wav', name: 'glos-1' }, new Uint8Array(3000).buffer);
  await store.putMedia({ type: 'voice', mime: 'audio/wav', name: 'niezgodzone' }, new Uint8Array(3000).buffer);
  await store.setSetting('voiceProfileSamples', [med.id]);
  calls = [];
  const r = await apihub.synthMyVoice('Dzień dobry, tu Michał.', 'pl');
  assert.equal(r.quality.seconds, 7.2); assert.equal(calls.filter((c) => String(c.url).includes('/enroll')).length, 1, 'wysłane tylko zgodzone nagranie');
  const cost = store.all('costs').filter((c) => c.provider === 'alter-voice-cloud').pop(); assert.ok(cost.usd > 0.005 && cost.usd < 0.01, `42 s pracy ≈ 0,0068 USD (${cost.usd})`);
});

test('CL8 limit wydatków osiągnięty: czytelny komunikat, bez ponawiania w kółko', async () => {
  svcState.limit = true; const n = tts.length;
  await assert.rejects(apihub.synthMyVoice('Test', 'pl'), /402.*limit wydatków/);
  assert.equal(tts.length - n, 1, 'jedna próba'); svcState.limit = false;
});

test('CL9 STOP awaryjny: bez PIN-u, natychmiast — serwer wyłączony, aplikacja nie wywołuje chmury; zdjęcie tylko z PIN-em', async () => {
  calls = [];
  const r = await cloud.emergencyStop(); assert.equal(r.remote, 'wyłączony'); assert.ok(cloud.frozen());
  assert.equal(JSON.parse(calls.find((c) => c.method === 'PATCH').body).scaling.manualInstanceCount, 0);
  const n = tts.length; await assert.rejects(apihub.synthMyVoice('Test', 'pl'), (e) => e.code === 'FROZEN'); assert.equal(tts.length, n, 'zero wywołań serwera głosu');
  await assert.rejects(cloud.start('2468'), /STOP awaryjny/);
  await assert.rejects(cloud.unfreeze('9999'), /PIN/); await cloud.unfreeze('2468'); assert.equal(cloud.frozen(), false);
});

test('CL10 kopia konfiguracji: bez sekretów, odtworzenie tylko znanych pól; aktualizacja obrazu — tylko poprawny adres', async () => {
  const ex = cloud.exportConfig(); assert.equal(ex.format, 'alter-cloud-1'); assert.equal(ex.key.email, SA.client_email);
  await cloud.importConfig({ format: 'alter-cloud-1', config: { region: 'europe-central2', service: 'alter-voice', evil: 'x' } });
  assert.equal(cloud.config().evil, undefined);
  await assert.rejects(cloud.updateImage('docker.io/hacker/voice:latest', '2468'), /Nieprawidłowy adres obrazu/);
});
