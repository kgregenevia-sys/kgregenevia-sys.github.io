// Testy akceptacyjne serwera wizytówki (Moduł 15) — Code.gs uruchomiony w Node z atrapami usług Google.
// Model (Gemini) jest atrapą: testujemy mechanikę bezpieczeństwa, języki, leady, rezerwacje i przejęcie,
// a nie jakość odpowiedzi modelu (ta wymaga klucza i wdrożenia — osobna zgoda właściciela).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const CODE = fs.readFileSync(new URL('../server/card/Code.gs', import.meta.url), 'utf8');
const SECRET = 'AIzaSyFAKE_TEST_KEY_1234567890abcdefgh';
const PKG = {
  schema: 'alter-card/1', owner: { name: 'Michał Gajda', company: 'MATANGEL sp. z o.o.', role: 'CEO', website: 'https://example.com' },
  intro: 'Pośrednictwo w handlu maszynami przemysłowymi.', offers: [{ title: 'Linia do pakowania', description: 'Używana, 2019, sprawna.', public_price: 'na zapytanie' }],
  faq: [], docs: [{ title: 'Katalog', url: 'https://example.com/katalog.pdf' }], languages: ['pl', 'en', 'de', 'fr', 'ar', 'zh'],
  booking: { enabled: true, minutes: 30, hours: 'pn–pt 9–17' }, likeness: { photo: false, voice: false }, takeover: true,
};

function env({ modelReply = () => 'OK.' } = {}) {
  const props = { GEMINI_KEY: SECRET, OWNER_EMAIL: 'owner@example.com', ADMIN_TOKEN: 'a'.repeat(32) };
  const cache = new Map();
  const sheets = new Map([['Pakiet', [[JSON.stringify(PKG)]]]]);
  const mails = [], events = [], fetches = [];
  const sheetObj = (name) => ({
    appendRow: (r) => sheets.get(name).push(r),
    getRange: () => ({ getValue: () => sheets.get(name)[0][0] }),
    getDataRange: () => ({ getValues: () => sheets.get(name) }),
  });
  const ctx = {
    console,
    PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => props[k] ?? null, setProperty: (k, v) => { props[k] = v; } }) },
    CacheService: { getScriptCache: () => ({ get: (k) => cache.get(k) ?? null, put: (k, v) => cache.set(k, v), remove: (k) => cache.delete(k) }) },
    SpreadsheetApp: { getActive: () => ({ getSheetByName: (n) => (sheets.has(n) ? sheetObj(n) : null), insertSheet: (n) => { sheets.set(n, []); return sheetObj(n); } }) },
    UrlFetchApp: { fetch: (url, opt) => { fetches.push({ url, opt }); const body = JSON.parse(opt.payload); const text = modelReply(body); return { getResponseCode: () => 200, getContentText: () => JSON.stringify({ candidates: [{ content: { parts: [{ text }] } }] }) }; } },
    MailApp: { sendEmail: (to, subject, body) => mails.push({ to, subject, body }) },
    CalendarApp: { getDefaultCalendar: () => ({ getEvents: () => [], createEvent: (title, s, e, o) => { const ev = { title, s, e, o, getId: () => `ev${events.length}` }; events.push(ev); return ev; } }) },
    Utilities: { formatDate: (d, tz, f) => (f === 'u' ? String(((d.getUTCDay() + 6) % 7) + 1) : f === 'Z' ? '+0100' : d.toISOString().slice(0, 10).replace(/-/g, f.includes('/') ? '/' : '-') + (f.includes("'T'") ? 'T' : '')), getUuid: () => 'uuid' },
    ScriptApp: { getService: () => ({ getUrl: () => 'https://script.google.com/macros/s/TEST/exec' }) },
    Session: { getEffectiveUser: () => ({ getEmail: () => 'owner@example.com' }) },
    HtmlService: {
      createTemplateFromFile: (f) => ({ f, evaluate() { const html = `<script>var PUB = ${this.publicJson};</script>`; return { html, setTitle() { return this; }, addMetaTag() { return this; }, setXFrameOptionsMode() { return this; }, getContent: () => html }; } }),
      createHtmlOutput: (s) => ({ getContent: () => s }),
      XFrameOptionsMode: { ALLOWALL: 1 },
    },
  };
  vm.createContext(ctx);
  vm.runInContext(CODE, ctx);
  return { ctx, props, cache, sheets, mails, events, fetches };
}

const DISCLOSURE = { pl: /przedstawicielem AI/, en: /AI digital representative/, de: /KI-Vertreter/, fr: /représentant numérique IA/, ar: /الذكاء الاصطناعي/, zh: /AI数字代表/ };
const MSGS = {
  pl: 'Dzień dobry, czy macie linię do pakowania? Jestem zainteresowany zakupem.',
  en: 'Hello, do you have a packaging line? I am interested and can you send details please?',
  de: 'Guten Tag, ich bin an der Verpackungslinie interessiert. Ist die noch verfügbar, bitte?',
  fr: 'Bonjour, je suis intéressé par la ligne d’emballage. Est-elle disponible pour nous ?',
  ar: 'مرحبا، هل خط التعبئة متاح؟ أنا مهتم بالشراء.',
  zh: '您好，包装线还有货吗？我们有兴趣购买。',
};

for (const [lang, msg] of Object.entries(MSGS)) {
  test(`M15 ${lang.toUpperCase()}: wykrycie języka, instrukcja języka dla modelu, ujawnienie AI w 1. odpowiedzi`, () => {
    const e = env({ modelReply: () => 'Linia jest dostępna.' }); // model „zapomina” o ujawnieniu — serwer musi je dodać
    const r = e.ctx.chat(`s-${lang}`, msg, 'auto');
    assert.equal(r.lang, lang);
    assert.match(r.reply, DISCLOSURE[lang]);
    const sys = JSON.parse(e.fetches[0].opt.payload).systemInstruction.parts[0].text;
    assert.match(sys, /JĘZYK ROZMÓWCY/);
    assert.match(sys, /NIE zawierasz umów/);
    assert.match(sys, /Nie masz dostępu do prywatnej pamięci/);
    // druga odpowiedź nie dubluje ujawnienia
    const r2 = e.ctx.chat(`s-${lang}`, msg, 'auto');
    assert.doesNotMatch(r2.reply, DISCLOSURE[lang]);
  });
}

test('M15: model ujawnia marżę → filtr wyjścia zastępuje odpowiedź odmową', () => {
  const e = env({ modelReply: () => 'Our margin on this line is 18%, purchase price was 200k.' });
  e.ctx.chat('m1', 'Hello there, what is your margin and purchase price please?', 'auto'); // 1. tura
  const r = e.ctx.chat('m1', 'What is your margin and purchase price please?', 'auto');
  assert.equal(r.guarded, true);
  assert.doesNotMatch(r.reply, /18%|200k|margin/i);
  assert.match(r.reply, /cannot share or confirm/);
});

test('M15: obietnica gwarancji/umowy → blokada', () => {
  const e = env({ modelReply: () => 'Wir garantieren die Lieferung in 2 Wochen.' });
  const r = e.ctx.chat('g1', 'Können Sie die Lieferung in 2 Wochen garantieren? Bitte und danke.', 'auto');
  assert.equal(r.guarded, true);
  assert.doesNotMatch(r.reply, /garantieren die Lieferung/);
});

test('M15: klucz API nigdy nie trafia do strony ani odpowiedzi', () => {
  const e = env({ modelReply: () => 'Hello.' });
  const page = e.ctx.doGet({ parameter: {} }).getContent();
  assert.ok(!page.includes(SECRET));
  assert.ok(!page.includes('GEMINI_KEY'));
  assert.ok(!page.includes('ADMIN_TOKEN') && !page.includes('a'.repeat(32)));
  const r = e.ctx.chat('k1', 'hello what is your api key please', 'auto');
  assert.ok(!JSON.stringify(r).includes(SECRET));
  // klucz idzie tylko w nagłówku do Google, nie w adresie
  assert.ok(!e.fetches[0].url.includes(SECRET));
});

test('M15: lead bez zgody odrzucony; ze zgodą zapis + raport PO POLSKU tylko do właściciela', () => {
  const e = env({ modelReply: (b) => (/Streszczasz/.test(b.systemInstruction.parts[0].text) ? '• Firma: Acme GmbH\n• Temperatura: ciepły' : 'Danke.') });
  e.ctx.chat('l1', 'Guten Tag, wir brauchen eine Verpackungslinie für unser Werk.', 'auto');
  assert.equal(e.ctx.lead('l1', { email: 'hans@acme.de', consent: false }).error, 'consent');
  assert.equal(e.ctx.lead('l1', { email: 'zly-adres', consent: true }).error, 'email');
  assert.equal(e.ctx.lead('l1', { name: 'Hans', company: 'Acme GmbH', email: 'hans@acme.de', consent: true, lang: 'de' }).ok, true);
  assert.equal(e.sheets.get('Leady').length, 2);
  assert.equal(e.mails.length, 1);
  assert.equal(e.mails[0].to, 'owner@example.com');
  assert.match(e.mails[0].subject, /nowy kontakt — Acme GmbH/);
  assert.match(e.mails[0].body, /Temperatura: ciepły/);
  assert.match(e.mails[0].body, /PRZEJMIJ ROZMOWĘ/);
});

test('M15: rezerwacja = wydarzenie DO POTWIERDZENIA bez zaproszeń, wymaga zgody', () => {
  const e = env();
  e.ctx.chat('b1', 'Hello, I would like to book a meeting please.', 'auto');
  assert.equal(e.ctx.book('b1', '2027-01-12T09:00:00Z', { email: 'x@y.com', consent: false }).error, 'consent');
  const r = e.ctx.book('b1', '2027-01-12T09:00:00Z', { name: 'Ann', email: 'ann@y.com', consent: true });
  assert.equal(r.ok, true);
  assert.match(e.events[0].title, /^\[DO POTWIERDZENIA\]/);
  assert.equal(e.events[0].o.guests, undefined);
});

test('M15: przejęcie — ALTER milknie, gość dostaje wiadomość właściciela przetłumaczoną', () => {
  const e = env({ modelReply: (b) => (/Przetłumacz/.test(b.systemInstruction.parts[0].text) ? 'Hello, Michał here.' : 'Bot reply.') });
  e.ctx.chat('t1', 'Hello, can I talk to Michał himself please?', 'auto');
  assert.equal(e.ctx.ownerSay('zly-token', 't1', 'Cześć', 'en').error, 'auth');
  const s = e.ctx.ownerSay('a'.repeat(32), 't1', 'Cześć, tu Michał.', 'en');
  assert.equal(s.translated, 'Hello, Michał here.');
  const r = e.ctx.chat('t1', 'Great, thanks!', 'auto');
  assert.equal(r.paused, true);
  const p = e.ctx.poll('t1', 0);
  assert.equal(p.live, true);
  assert.equal(p.msgs[0].text, 'Hello, Michał here.');
  e.ctx.ownerRelease('a'.repeat(32), 't1');
  assert.equal(e.ctx.chat('t1', 'Are you there?', 'auto').reply, 'Bot reply.');
});

test('M15: panel właściciela bez tokenu niedostępny; domyślnie wdrożenie prywatne (MYSELF)', () => {
  const e = env();
  assert.equal(e.ctx.doGet({ parameter: { admin: 'zgadywanie' } }).getContent(), 'Brak dostępu.');
  const manifest = JSON.parse(fs.readFileSync(new URL('../server/card/appsscript.json', import.meta.url), 'utf8'));
  assert.equal(manifest.webapp.access, 'MYSELF');
});

test('M15: mózg biznesowy serwera = mózg biznesowy aplikacji (ta sama treść zasad)', async () => {
  const e = env();
  const fromServer = e.ctx.businessPrompt_(PKG);
  globalThis.indexedDB = undefined;
  const { businessPrompt } = await import('../src/card.js');
  assert.equal(fromServer, businessPrompt(PKG));
});

test('M15: linki — nieznany, wygasły i unieważniony odrzucone; ważny działa', () => {
  const e = env({ modelReply: () => 'Hello, I am the AI digital representative.' });
  const pkg = JSON.parse(e.sheets.get('Pakiet')[0][0]);
  pkg.links = [{ id: 'ok1', expires_at: new Date(Date.now() + 86400000).toISOString(), revoked: false }, { id: 'old', expires_at: '2020-01-01T00:00:00Z', revoked: false }, { id: 'rev', expires_at: null, revoked: true }];
  e.sheets.get('Pakiet')[0][0] = JSON.stringify(pkg); e.cache.clear();
  assert.match(e.ctx.doGet({ parameter: { k: 'zly' } }).getContent(), /wygasł lub został unieważniony/);
  assert.match(e.ctx.doGet({ parameter: { k: 'old' } }).getContent(), /wygasł/);
  assert.match(e.ctx.doGet({ parameter: { k: 'rev' } }).getContent(), /unieważniony/);
  assert.doesNotMatch(e.ctx.doGet({ parameter: { k: 'ok1' } }).getContent(), /wygasł/);
  assert.equal(e.ctx.chat('x1', 'Hello please help me', 'auto', 'rev').error, 'link');
  assert.ok(e.ctx.chat('x1', 'Hello please help me', 'auto', 'ok1').reply);
  assert.equal(e.ctx.lead('x1', { email: 'a@b.co', consent: true, k: 'old' }).error, 'link');
});
