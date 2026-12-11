// rc.6 — chmura BEZ kluczy w telefonie: logowanie kontem Google (wtyczka systemowa), token tożsamości przez IAM Credentials,
// mobilny kreator (projekt, rozliczenia, instalacja, budżet), polecenie dla Cloud Shell (pakiet z sumą kontrolną). Sieć: atrapa.
import 'fake-indexeddb/auto';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execSync } from 'node:child_process';
globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} };
const store = await import('../src/store.js');
const net = await import('../src/net.js');
const cloud = await import('../src/cloud.js');
const apihub = await import('../src/apihub.js');
await store.init(); await store.setupPin('2468');
let authCalls = 0; globalThis.AlterGoogleAuthz = { async authorize({ scopes }) { authCalls++; return { accessToken: 'USER.ACCESS', expiresInSec: 3599, grantedScopes: scopes }; } };
const URL0 = 'https://alter-voice-xyz-lm.a.run.app'; const calls = []; let billing = false, svc = false;
net._setTransport(async (url, o) => {
  calls.push({ url, ...o }); const J = (d, s = 200) => ({ status: s, data: d, headers: {} });
  if (url.includes('cloudresourcemanager')) return J({ projectId: 'matangel-ai', projectNumber: '121783488849', name: 'MATANGEL' });
  if (url.includes('cloudbilling')) return J({ billingEnabled: billing, billingAccountName: billing ? 'billingAccounts/000000-AAAAAA-BBBBBB' : '' });
  if (url.includes('billingbudgets')) return J({ budgets: [{ displayName: 'ALTER AI — limit', amount: { specifiedAmount: { units: '40', currencyCode: 'PLN' } } }] });
  if (url.includes('run.googleapis.com')) return svc ? J({ uri: URL0, terminalCondition: { state: 'CONDITION_SUCCEEDED' }, scaling: { scalingMode: 'AUTOMATIC' } }) : J({ error: 'nie ma' }, 404);
  if (url.includes('iamcredentials.googleapis.com')) return J({ token: `IDTOKEN.${JSON.parse(o.body).audience}` });
  if (url.includes('secretmanager')) return J({ payload: { data: Buffer.from('APP-TOK').toString('base64') } });
  if (url === `${URL0}/tts`) return { status: 200, data: new Uint8Array(100), headers: { 'X-Audio-Seconds': '1.2' } };
  return J({}, 404);
});

test('G1 kreator przed logowaniem: tylko krok Google; logowanie przez wtyczkę systemową, token tylko w pamięci', async () => {
  let w = await cloud.wizard(); assert.deepEqual(w.map((s) => s.id), ['google']); assert.equal(w[0].ok, false);
  await cloud.signIn(); assert.equal(authCalls, 1); assert.ok(cloud.signedIn());
  assert.ok(!JSON.stringify(store.all('settings')).includes('USER.ACCESS'), 'token dostępu nie jest zapisywany w bazie');
  assert.equal(cloud.key(), null, 'brak klucza konta usługi w telefonie');
});

test('G2 kreator: projekt z numeru → identyfikator, rozliczenia wyłączone → link, brak usługi → polecenie instalacji', async () => {
  const w = await cloud.wizard(); const by = Object.fromEntries(w.map((s) => [s.id, s]));
  assert.equal(by.project.ok, true); assert.equal(cloud.config().project, 'matangel-ai'); assert.equal(cloud.config().bucket, 'matangel-ai-alter-meter');
  assert.equal(by.billing.ok, false); assert.equal(by.billing.action, 'billing'); assert.match(cloud.LINKS.billing('matangel-ai'), /linkedaccount\?project=matangel-ai/);
  assert.equal(by.install.ok, false); assert.match(by.install.detail, /Cloud Shell/);
  const req = calls.filter((c) => c.url.includes('cloudresourcemanager')).at(-1); assert.equal(req.headers.authorization, 'Bearer USER.ACCESS');
});

test('G3 polecenie dla Cloud Shell: pakiet z sumą kontrolną, podgląd bez kosztów; pakiet rozpakowuje się i zawiera skrypt bez kluczy', async () => {
  const prev = await cloud.installCommand(); const inst = await cloud.installCommand({ preview: false });
  assert.match(prev, /DRY_RUN=1 bash server\/cloudrun\/deploy\.sh$/); assert.match(inst, /ZATWIERDZAM=tak bash/); assert.match(prev, /gcloud config set project matangel-ai/);
  const b64 = prev.match(/echo '([A-Za-z0-9+/=]+)' \| base64 -d/)[1]; const sha = prev.match(/echo '([0-9a-f]{64})  alter\.tgz'/)[1];
  const out = execSync(`echo '${b64}' | base64 -d > /tmp/g3.tgz && echo '${sha}  /tmp/g3.tgz' | sha256sum -c - && tar tzf /tmp/g3.tgz`).toString();
  assert.match(out, /OK/); assert.match(out, /server\/cloudrun\/deploy\.sh/); assert.match(out, /server\/voice\/app_cloud\.py/);
  const deploy = execSync('tar xzf /tmp/g3.tgz -O server/cloudrun/deploy.sh').toString();
  assert.ok(!/keys create/.test(deploy), 'instalacja nie tworzy kluczy'); assert.ok(!/BILLING_OFF|disable_billing|billingAccountName=""/.test(deploy), 'nie odłącza rozliczeń');
  assert.match(deploy, /serviceAccountOpenIdTokenCreator/); assert.match(deploy, /--max-instances 1/); assert.match(deploy, /ALTER_LIMIT_USD=\$\{LIMIT_USD\}/);
});

test('G4 po instalacji: serwer gotowy, budżet znaleziony; Mój głos przez token tożsamości (IAM Credentials) — bez kluczy', async () => {
  billing = true; svc = true;
  const by = Object.fromEntries((await cloud.wizard()).map((s) => [s.id, s]));
  assert.equal(by.billing.ok, true); assert.equal(by.install.ok, true); assert.equal(by.budget.ok, true); assert.match(by.budget.detail, /40 PLN/);
  await cloud.setConfig({ useForVoice: true });
  await apihub.synthMyVoice('Test', 'pl');
  const gen = calls.find((c) => c.url.includes('iamcredentials')); assert.match(gen.url, /serviceAccounts\/alter-invoker%40matangel-ai\.iam\.gserviceaccount\.com:generateIdToken/);
  assert.equal(gen.headers.authorization, 'Bearer USER.ACCESS'); assert.equal(JSON.parse(gen.body).audience, URL0);
  const t = calls.filter((c) => c.url === `${URL0}/tts`).at(-1); assert.equal(t.headers.authorization, `Bearer IDTOKEN.${URL0}`); assert.equal(t.headers['x-alter-token'], 'APP-TOK');
});
