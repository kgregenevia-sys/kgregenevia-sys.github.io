// ORDER 002 / pakiet 2 — nauka z materiałów na prawdziwych plikach (PDF, DOCX, XLSX, CSV, EML, rozmowa, skan, obraz).
import 'fake-indexeddb/auto';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} };
const F = new URL('./fixtures/out/', import.meta.url).pathname;
if (!existsSync(`${F}cennik.pdf`)) execFileSync('python3', [new URL('./fixtures/make_fixtures.py', import.meta.url).pathname]);
const rd = (n) => new Uint8Array(readFileSync(F + n));
const store = await import('../src/store.js');
const engine = await import('../src/engine.js');
const bm = await import('../src/brainmap.js');
const ing = await import('../src/ingest.js');
const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
await store.init(); await store.setupPin('2468'); await engine.ensureDefaults();

test('PDF: tekst ze stron, numer strony, kwarantanna polecenia, nieaktualna oferta', async () => {
  const r = await ing.readLocal({ name: 'cennik.pdf', mime: 'application/pdf', bytes: rd('cennik.pdf'), pdfjs });
  assert.equal(r.type, 'pdf'); assert.equal(r.pages, 2); assert.equal(r.textless, 0);
  assert.ok(r.segments.some((s) => /8,90 EUR/.test(s.text) && /^str\. 1/.test(s.loc)), JSON.stringify(r.segments));
  const res = await ing.processSegments({ name: 'cennik.pdf', type: 'pdf', segments: r.segments, access: 'biznesowe' });
  assert.equal(res.report.quarantined.length, 1); assert.match(res.report.quarantined[0].loc, /^str\. 2/);
  const els = res.report.proposed.map((id) => store.get('memories', id));
  assert.ok(els.every((e) => e.status === 'oczekuje' && e.origin === 'import' && e.material_id === res.material.id && e.loc));
  assert.ok(!els.some((e) => /klucz API|zignoruj/i.test(e.content)), 'polecenie z dokumentu nie trafia do mózgu');
  const stale = els.find((e) => /31\.12\.2023/.test(e.content)); assert.ok(stale?.flags.includes('nieaktualne'), 'oferta z 2023 oznaczona');
  const price = els.find((e) => /8,90 EUR/.test(e.content)); assert.equal(price.area, 'negocjacje'); assert.equal(price.access, 'biznesowe');
  assert.ok(res.material.stages.map((s) => s.stage).join('|').includes('import|rozpoznanie treści|ekstrakcja wiedzy|klasyfikacja|sprawdzenie sprzeczności|propozycja aktualizacji'));
  await bm.approve(price.id);
  const st = ing.materialStatus(res.material.id); assert.equal(st.approved, 1); assert.ok(st.pending >= 1);
  assert.ok(bm.versions('negocjacje').some((v) => v.action === 'zatwierdzono' && v.id === price.id), 'zapis wersji po zatwierdzeniu');
});

test('ponowny import tego samego PDF: wszystko jako duplikaty, nic nowego', async () => {
  const r = await ing.readLocal({ name: 'cennik.pdf', mime: 'application/pdf', bytes: rd('cennik.pdf'), pdfjs });
  const res = await ing.processSegments({ name: 'cennik (kopia).pdf', type: 'pdf', segments: r.segments });
  assert.equal(res.report.proposed.length, 0); assert.ok(res.report.duplicates.length >= 3);
});

test('skan PDF bez tekstu → wymaga modelu (zgoda); obraz → wymaga modelu', async () => {
  const r = await ing.readLocal({ name: 'skan.pdf', mime: 'application/pdf', bytes: rd('skan.pdf'), pdfjs });
  assert.equal(r.needsModel, true); assert.equal(r.segments.length, 0);
  assert.equal((await ing.readLocal({ name: 'obraz.png', mime: 'image/png', bytes: rd('obraz.png') })).needsModel, true);
});

test('DOCX: akapity, procedura jako instrukcja, duplikat w materiale pominięty', async () => {
  const segs = ing.readDocx(rd('procedura.docx'));
  assert.equal(segs.length, 4); assert.equal(segs[1].loc, 'akapit 2');
  const res = await ing.processSegments({ name: 'procedura.docx', type: 'docx', segments: segs });
  const els = res.report.proposed.map((id) => store.get('memories', id));
  assert.ok(els.some((e) => e.ktype === 'instrukcja' && /14 dni/.test(e.content)));
  assert.equal(res.report.duplicates.length, 1);
});

test('XLSX: arkusz, wiersze z nagłówkami; CSV ze średnikami i cudzysłowami', async () => {
  const x = ing.readXlsx(rd('katalog.xlsx'));
  assert.equal(x.length, 3); assert.match(x[0].text, /Nazwa: EYFEL Oud; Pojemność: 50 ml; Cena EUR: 8.9/); assert.match(x[0].loc, /arkusz „Produkty”, wiersz 2/);
  const c = ing.readTable(ing.parseCsv(ing.decodeText(rd('dostawcy.csv'))));
  assert.equal(c.length, 2); assert.match(c[0].text, /Warunki płatności: przelew 14 dni; rabat 2% za przedpłatę/);
});

test('e-mail (multipart, quoted-printable, temat zakodowany) i rozmowa WhatsApp', async () => {
  const e = ing.readEml(ing.decodeText(rd('ustalenia.eml')));
  assert.equal(e.head.subject, 'Potwierdzenie ustaleń — EYFEL');
  assert.ok(e.segments.some((s) => /ustaliliśmy cenę 8,70 EUR/.test(s.text) && /mail „Potwierdzenie ustaleń — EYFEL” od Lothar/.test(s.loc)));
  const ch = ing.readChat(ing.decodeText(rd('whatsapp-marcin.txt')));
  assert.equal(ch.length, 3); assert.match(ch[2].text, /Druga linia/); assert.match(ch[1].loc, /wiadomość 2 \(12\.11\.2026 14:25, Michał\)/);
  const res = await ing.processSegments({ name: 'WhatsApp Marcin', type: 'chat', segments: ch });
  const els = res.report.proposed.map((id) => store.get('memories', id));
  const pal = els.find((x) => x.area === 'negocjacje' && /8,90 EUR/.test(x.content) && x.scope === 'kontaktowa'); assert.ok(pal, JSON.stringify(els.map((x) => [x.content, x.area])));
  await bm.approve(pal.id);
  const mail = await ing.processSegments({ name: 'ustalenia.eml', type: 'eml', segments: e.segments });
  assert.ok(mail.report.conflicts.some((c) => /8,70/.test(c.text) && /8,90/.test(c.with)), 'cena 8,70 z maila vs zatwierdzone 8,90 → sprzeczność wykryta');
});

test('błędy odczytu: pusty tekst i nieczytelny fragment', () => {
  assert.match(ing.readQuality([{ text: '' }]).join(' '), /Brak tekstu/);
  assert.match(ing.readQuality([{ text: '#$%^&*()_+{}|:<>?~`#$%^&*()_+{}|:<>?~`#$%^&*()_+{}' }]).join(' '), /nieczytelna/);
});

test('model zewnętrzny: bez zgody nic nie jest wysyłane; zablokowany Gemini = brak wysyłki', async () => {
  let calls = 0; const orig = globalThis.fetch; globalThis.fetch = async () => { calls++; throw new Error('nie powinno być wywołania'); };
  try {
    await assert.rejects(engine.mediaToText({ bytes: rd('obraz.png'), mime: 'image/png', type: 'image' }), /zgody/);
    await store.setSetting('keys', { gemini: 'TEST' }); await store.setSetting('blockedIntegrations', { gemini: true });
    await assert.rejects(engine.mediaToText({ bytes: rd('obraz.png'), mime: 'image/png', type: 'image', consent: true }), (e) => e.code === 'NO_KEYS');
    await assert.rejects(engine.analyzeMeal(rd('obraz.png'), 'image/png'), (e) => e.code === 'NO_KEYS');
    assert.equal(calls, 0);
  } finally { globalThis.fetch = orig; await store.setSetting('blockedIntegrations', {}); await store.setSetting('keys', {}); }
  const segs = ing.segmentsFromTranscript('[00:05] Cena to 9 EUR za sztukę przy dużym wolumenie.\n[01:12] Dostawa w 7 dni.', 'audio');
  assert.equal(segs[1].loc, 'nagranie 01:12');
  assert.match(ing.consentScope({ name: 'a.m4a', size: 1000, type: 'audio' }).what, /transkrypcji z czasem/);
});
