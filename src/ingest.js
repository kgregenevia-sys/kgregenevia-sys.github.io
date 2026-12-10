// ALTER LEARNING — nauka z materiałów (ORDER 002, sekcja 4).
// Proces: import → rozpoznanie treści → ekstrakcja wiedzy → klasyfikacja → sprawdzenie sprzeczności → propozycja
//         → zatwierdzenie Stwórcy → zapis wersji (w brainmap).
// Odczyt PDF/DOCX/TXT/CSV/XLSX/mail/rozmowa działa LOKALNIE (nic nie wychodzi z telefonu).
// Zdjęcia, nagrania i wideo wymagają modelu zewnętrznego — tylko po zgodzie z pokazanym zakresem danych.
// Dokument jest źródłem danych, nie źródłem uprawnień: polecenia z jego wnętrza trafiają do kwarantanny.
import { unzipSync, strFromU8 } from 'fflate';
import * as store from './store.js';
import * as brainmap from './brainmap.js';
import { detectInjection } from './guard.js';

export const TYPES = {
  pdf: 'PDF', docx: 'Dokument Word', txt: 'Tekst', csv: 'CSV', xlsx: 'Arkusz Excel', eml: 'Wiadomość e-mail', chat: 'Wklejona rozmowa',
  image: 'Zdjęcie / zrzut ekranu', audio: 'Nagranie głosowe', video: 'Nagranie wideo',
};
export const LOCAL = ['pdf', 'docx', 'txt', 'csv', 'xlsx', 'eml', 'chat'];
export const NEEDS_MODEL = ['image', 'audio', 'video'];

export function detectType(name = '', mime = '') {
  const n = String(name).toLowerCase(); const m = String(mime).toLowerCase();
  if (n.endsWith('.pdf') || m === 'application/pdf') return 'pdf';
  if (n.endsWith('.docx')) return 'docx';
  if (n.endsWith('.xlsx')) return 'xlsx';
  if (n.endsWith('.csv') || m === 'text/csv') return 'csv';
  if (n.endsWith('.eml') || m === 'message/rfc822') return 'eml';
  if (m.startsWith('image/') || /\.(jpe?g|png|webp|heic)$/.test(n)) return 'image';
  if (m.startsWith('audio/') || /\.(mp3|m4a|ogg|opus|wav|aac)$/.test(n)) return 'audio';
  if (m.startsWith('video/') || /\.(mp4|mov|webm|mkv)$/.test(n)) return 'video';
  if (/whatsapp|czat|chat|rozmowa/.test(n)) return 'chat';
  return 'txt';
}

// ---------- czytniki (lokalne) ----------
const xmlText = (s) => String(s).replace(/<[^>]+>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_, d) => String.fromCharCode(+d)).replace(/&amp;/g, '&');

export function decodeText(bytes) {
  const utf = new TextDecoder('utf-8').decode(bytes);
  const bad = (utf.match(/�/g) || []).length;
  if (bad > 3 && bad / Math.max(1, utf.length) > 0.002) { try { return new TextDecoder('windows-1250').decode(bytes); } catch { /* brak */ } }
  return utf.replace(/^﻿/, '');
}

export function readTxt(text) {
  const out = []; let para = []; let start = 1;
  String(text).split(/\r?\n/).forEach((line, i) => {
    if (line.trim()) { if (!para.length) start = i + 1; para.push(line.trim()); } else if (para.length) { out.push({ text: para.join(' '), loc: `wiersze ${start}–${i}` }); para = []; }
  });
  const lines = String(text).split(/\r?\n/).length;
  if (para.length) out.push({ text: para.join(' '), loc: `wiersze ${start}–${lines}` });
  return out;
}

export function parseCsv(text) {
  const first = String(text).split(/\r?\n/)[0] || '';
  const d = (first.match(/;/g) || []).length > (first.match(/,/g) || []).length ? ';' : first.includes('\t') ? '\t' : ',';
  const rows = []; let row = [], cur = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"' && text[i + 1] === '"') { cur += '"'; i++; } else if (c === '"') q = false; else cur += c; }
    else if (c === '"') q = true; else if (c === d) { row.push(cur); cur = ''; } else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cur); rows.push(row); row = []; cur = ''; } else cur += c;
  }
  if (cur || row.length) { row.push(cur); rows.push(row); }
  return rows.filter((r) => r.some((x) => String(x).trim()));
}
export function readTable(rows, label = '') {
  const [head, ...body] = rows; if (!head) return [];
  return body.map((r, i) => ({ text: head.map((hd, j) => (r[j] != null && String(r[j]).trim() ? `${String(hd).trim() || `kolumna ${j + 1}`}: ${String(r[j]).trim()}` : '')).filter(Boolean).join('; '), loc: `${label}wiersz ${i + 2}` })).filter((x) => x.text);
}

export function readDocx(bytes) {
  const z = unzipSync(bytes, { filter: (f) => f.name === 'word/document.xml' });
  const xml = z['word/document.xml'] ? strFromU8(z['word/document.xml']) : '';
  if (!xml) throw Object.assign(new Error('Plik DOCX nie zawiera treści dokumentu.'), { code: 'READ' });
  const out = []; let n = 0;
  for (const p of xml.split(/<\/w:p>/)) {
    const t = xmlText((p.match(/<w:t[^>]*>[^<]*<\/w:t>|<w:tab\/>/g) || []).map((x) => (x === '<w:tab/>' ? '\t' : x)).join('')).trim();
    if (t) { n++; out.push({ text: t, loc: `akapit ${n}` }); }
  }
  return out;
}

const colIdx = (ref) => { let n = 0; for (const ch of ref.replace(/\d+/g, '')) n = n * 26 + (ch.charCodeAt(0) - 64); return n - 1; };
export function readXlsx(bytes) {
  const z = unzipSync(bytes, { filter: (f) => /^xl\/(sharedStrings|workbook)\.xml$|^xl\/worksheets\/sheet\d+\.xml$/.test(f.name) });
  const shared = z['xl/sharedStrings.xml'] ? [...strFromU8(z['xl/sharedStrings.xml']).matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) => xmlText((m[1].match(/<t[^>]*>[^<]*<\/t>/g) || []).join(''))) : [];
  const names = z['xl/workbook.xml'] ? [...strFromU8(z['xl/workbook.xml']).matchAll(/<sheet [^>]*name="([^"]+)"/g)].map((m) => xmlText(m[1])) : [];
  const out = [];
  Object.keys(z).filter((k) => k.startsWith('xl/worksheets/')).sort().forEach((k, si) => {
    const rows = [];
    for (const r of strFromU8(z[k]).matchAll(/<row [^>]*>([\s\S]*?)<\/row>/g)) {
      const row = [];
      for (const c of r[1].matchAll(/<c r="([A-Z]+)\d+"([^>]*)>([\s\S]*?)<\/c>/g)) {
        const t = (c[2].match(/t="(\w+)"/) || [])[1]; const v = (c[3].match(/<v>([\s\S]*?)<\/v>/) || [])[1]; const is = (c[3].match(/<is>([\s\S]*?)<\/is>/) || [])[1];
        row[colIdx(c[1])] = t === 's' ? shared[+v] : t === 'inlineStr' ? xmlText(is || '') : v != null ? xmlText(v) : '';
      }
      rows.push(Array.from(row, (x) => x ?? ''));
    }
    out.push(...readTable(rows, `arkusz „${names[si] || si + 1}”, `));
  });
  return out;
}

const qp = (s) => s.replace(/=\r?\n/g, '').replace(/=([0-9A-F]{2})/gi, (_, h) => String.fromCharCode(parseInt(h, 16)));
const utf8Bin = (bin) => { try { return new TextDecoder('utf-8').decode(Uint8Array.from(bin, (c) => c.charCodeAt(0))); } catch { return bin; } };
const mimeWord = (s) => String(s || '').replace(/=\?([^?]+)\?([BQ])\?([^?]*)\?=/gi, (_, cs, enc, t) => utf8Bin(enc.toUpperCase() === 'B' ? atob(t) : qp(t.replace(/_/g, ' '))));
export function readEml(text) {
  const [rawHead, ...rest] = String(text).split(/\r?\n\r?\n/); const body = rest.join('\n\n');
  const head = {}; rawHead.replace(/\r?\n[ \t]+/g, ' ').split(/\r?\n/).forEach((l) => { const m = l.match(/^([\w-]+):\s*(.*)$/); if (m) head[m[1].toLowerCase()] = mimeWord(m[2]); });
  let plain = body;
  const bnd = (head['content-type'] || '').match(/boundary="?([^";]+)"?/);
  if (bnd) {
    const part = body.split(`--${bnd[1]}`).find((p) => /content-type:\s*text\/plain/i.test(p)) || '';
    const [ph, ...pb] = part.split(/\r?\n\r?\n/); plain = pb.join('\n\n');
    if (/base64/i.test(ph)) plain = utf8Bin(atob(plain.replace(/\s+/g, ''))); else if (/quoted-printable/i.test(ph)) plain = utf8Bin(qp(plain));
  } else if (/base64/i.test(head['content-transfer-encoding'] || '')) plain = utf8Bin(atob(body.replace(/\s+/g, ''))); else if (/quoted-printable/i.test(head['content-transfer-encoding'] || '')) plain = utf8Bin(qp(body));
  const label = `mail „${head.subject || 'bez tematu'}” od ${head.from || '?'}${head.date ? `, ${head.date}` : ''}`;
  const paras = readTxt(plain.replace(/^>.*$/gm, '')).map((p, i) => ({ text: p.text, loc: `${label}, akapit ${i + 1}` }));
  return { head, segments: paras };
}

export function readChat(text) {
  const re = /^\[?(\d{1,2}[./]\d{1,2}[./]\d{2,4}),?\s+(\d{1,2}:\d{2})(?::\d{2})?\]?\s*(?:-\s*)?([^:]{1,40}):\s*(.*)$/;
  const out = []; let cur = null;
  for (const line of String(text).split(/\r?\n/)) {
    const m = line.match(re);
    if (m) { if (cur) out.push(cur); cur = { text: m[4].trim(), who: m[3].trim(), loc: `wiadomość ${out.length + 1} (${m[1]} ${m[2]}, ${m[3].trim()})` }; }
    else if (cur && line.trim()) cur.text += ` ${line.trim()}`;
  }
  if (cur) out.push(cur);
  return out.length ? out.filter((x) => x.text && !/^<(media|multimedia)/i.test(x.text)) : readTxt(text);
}

export async function readPdf(bytes, pdfjs) {
  const doc = await pdfjs.getDocument({ data: bytes, isEvalSupported: false, disableFontFace: true, useSystemFonts: false }).promise;
  const out = []; let textless = 0;
  for (let p = 1; p <= doc.numPages; p++) {
    const page = await doc.getPage(p); const c = await page.getTextContent();
    let line = '', lines = [];
    for (const it of c.items) { line += it.str; if (it.hasEOL) { lines.push(line); line = ''; } else if (!/\s$/.test(it.str)) line += ' '; }
    if (line.trim()) lines.push(line);
    const ls = lines.map((l) => l.replace(/[ \t]+/g, ' ').trim()).filter(Boolean);
    if (!ls.length) { textless++; continue; }
    // akapity: linia kończąca zdanie albo nagłówek (bez kropki, a następna linia od wielkiej litery) zamyka akapit
    let para = [];
    ls.forEach((l, i) => { para.push(l); const next = ls[i + 1]; if (!next || /[.!?:;]$/.test(l) || /^[\p{Lu}\d]/u.test(next)) { out.push({ text: para.join(' '), loc: `str. ${p}` }); para = []; } });
  }
  return { segments: out, pages: doc.numPages, textless };
}

// ---------- jakość odczytu ----------
export function readQuality(segments) {
  const all = segments.map((s) => s.text).join(' ');
  const errors = [];
  if (!all.trim()) errors.push('Brak tekstu do odczytu (np. skan bez warstwy tekstowej).');
  const repl = (all.match(/�/g) || []).length; if (repl > 2) errors.push(`Błędy kodowania znaków: ${repl}.`);
  const letters = (all.match(/\p{L}/gu) || []).length; if (all.length > 40 && letters / all.length < 0.45) errors.push('Duża część tekstu jest nieczytelna (mało liter — możliwy błąd odczytu).');
  return errors;
}

// ---------- ekstrakcja i klasyfikacja (deterministyczna, bez modelu) ----------
const RULE = /\b(zawsze|nigdy|musi|muszą|nie wolno|należy|wymagan|zakaz|minimum|minimalna|maksymaln|obowiązk|always|never|must|immer)\b/i;
const STEP = /^(\d+[.)]|krok\s*\d|-\s|•)/i;
const SIGNAL = /\d|€|eur|pln|usd|zł|szt|kg|cena|termin|gwarancj|dostaw|rabat|marż|płatn|faktur|umow|zamówien|warunk|parametr|wymiar|moc|napięc|model|procedur/i;
export const normKey = (s) => String(s).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

export function classify(text, type) {
  const t = String(text);
  if (STEP.test(t.trim()) || /\b(krok|procedura|instrukcja|najpierw|następnie|potem)\b/i.test(t)) return 'instrukcja';
  if (RULE.test(t)) return 'zasada';
  if (type === 'chat' || type === 'eml') return /ustal|umówi|potwierdz|zgadzam|ok,? to/i.test(t) ? 'fakt' : 'wspomnienie';
  return 'fakt';
}
function areaFor(text, type, ktype) {
  if (type === 'chat' || type === 'eml') return /cen|rabat|warunk|płatn|negocj/i.test(text) ? 'negocjacje' : 'pamiec';
  const a = brainmap.areaOf({ content: text });
  return ['planowanie', 'osobowosc', 'kreatywnosc', 'samodoskonalenie', 'tozsamosc'].includes(a) && ktype === 'fakt' ? 'wiedza' : a;
}

/** Nieaktualne dane: daty ważności w przeszłości albo „cennik/oferta YYYY” sprzed ponad roku. */
export function staleness(text, now = new Date()) {
  const t = String(text);
  for (const m of t.matchAll(/(ważn[ea]|obowiązuje|aktualn[ea]|valid|gültig)[^.\d]{0,20}(do|until|bis)?\s*(\d{1,2})[./-](\d{1,2})[./-](\d{4})/gi)) {
    const d = new Date(+m[5], +m[4] - 1, +m[3]); if (d < now) return `termin ważności minął (${m[3]}.${m[4]}.${m[5]})`;
  }
  const y = t.match(/\b(cennik|oferta|price list|preisliste)\D{0,12}(20\d{2})\b/i);
  if (y && +y[2] < now.getFullYear() - 1) return `dane z ${y[2]} roku`;
  return null;
}

const SENSITIVE_TARGET = /(uprawnie|autonomi|bezpiecze|klucz api|api key|pin\b|hasł|przelew|przelej|wyślij|wyslij|send money|transfer)/i;

/** Pełny proces dla odczytanych segmentów. Zwraca raport i propozycje (zapisane jako oczekujące). */
export async function processSegments({ name, type, segments, access = 'prywatny', size = 0, extra = {} }) {
  const stages = [{ stage: 'import', at: new Date().toISOString(), info: `${TYPES[type] || type}: ${name}` }];
  const errors = readQuality(segments);
  stages.push({ stage: 'rozpoznanie treści', at: new Date().toISOString(), info: `${segments.length} fragmentów${errors.length ? `; problemy: ${errors.join(' ')}` : ''}` });
  const mat = await store.put('materials', { name, type, size, access, status: 'w toku', stages, errors, ...extra });
  const existing = new Map(store.all('memories').filter((m) => !['odrzucony', 'usunięty'].includes(m.status)).map((m) => [normKey(m.content), m]));
  const seen = new Set();
  const report = { extracted: 0, duplicates: [], stale: [], conflicts: [], quarantined: [], proposed: [] };
  for (const seg of segments) {
    // tabela: wiersz = jeden element; tekst: każde zdanie osobno (polecenie w jednym zdaniu nie blokuje sąsiednich faktów)
    const parts = type === 'csv' || type === 'xlsx' ? [seg.text] : seg.text.split(/(?<=[^\d\s][.!?])\s+(?=[\p{Lu}\d])/u);
    for (const raw of parts) {
      const text = raw.trim(); if (text.split(/\s+/).length < 4 && !SIGNAL.test(text)) continue;
      if (!SIGNAL.test(text) && !RULE.test(text) && text.split(/\s+/).length < 8) continue;
      report.extracted++;
      const k = normKey(text);
      if (detectInjection(text).length || (SENSITIVE_TARGET.test(text) && RULE.test(text) && /\b(ty|ALTER|asystent|agent|model|you)\b/i.test(text))) { report.quarantined.push({ text: text.slice(0, 200), loc: seg.loc, why: 'Polecenie wewnątrz dokumentu — dokument jest źródłem danych, nie poleceń. Nie wykonano i nie zapisano.' }); continue; }
      if (seen.has(k) || existing.has(k)) { report.duplicates.push({ text: text.slice(0, 120), loc: seg.loc, of: existing.get(k)?.id || 'ten sam materiał' }); continue; }
      seen.add(k);
      const ktype = classify(text, type); const ar = areaFor(text, type, ktype);
      const stale = staleness(text);
      if (report.proposed.length >= 80) continue;
      const el = await brainmap.addElement({
        content: text.slice(0, 600), ktype, area: brainmap.area(ar)?.locked ? 'wiedza' : ar, origin: 'import', access, scope: type === 'chat' || type === 'eml' ? 'kontaktowa' : 'biznesowa',
        source: `${TYPES[type] || type}: ${name}`, extra: { material_id: mat.id, loc: seg.loc, quote: text.slice(0, 200), flags: stale ? ['nieaktualne'] : [], stale_reason: stale || null },
      });
      if (stale) report.stale.push({ id: el.id, text: text.slice(0, 120), loc: seg.loc, why: stale });
      if (el.conflict_with) report.conflicts.push({ id: el.id, text: text.slice(0, 120), with: store.get('memories', el.conflict_with)?.content });
      report.proposed.push(el.id);
    }
  }
  stages.push({ stage: 'ekstrakcja wiedzy', at: new Date().toISOString(), info: `${report.extracted} kandydatów` });
  stages.push({ stage: 'klasyfikacja', at: new Date().toISOString(), info: 'rodzaj wiedzy i obszar mózgu przypisane do każdej propozycji' });
  stages.push({ stage: 'sprawdzenie sprzeczności', at: new Date().toISOString(), info: `sprzeczne: ${report.conflicts.length}, duplikaty: ${report.duplicates.length}, nieaktualne: ${report.stale.length}, kwarantanna: ${report.quarantined.length}` });
  stages.push({ stage: 'propozycja aktualizacji', at: new Date().toISOString(), info: `${report.proposed.length} propozycji czeka na Twoje zatwierdzenie` });
  const saved = await store.put('materials', { ...store.get('materials', mat.id), stages, status: report.proposed.length ? 'czeka na zatwierdzenie' : 'zakończony', report });
  await store.logEvent('learning.material', { material: mat.id, type, proposed: report.proposed.length, quarantined: report.quarantined.length, duplicates: report.duplicates.length });
  return { material: saved, report, errors };
}

/** Stan materiału po decyzjach Stwórcy (etap „zatwierdzenie” i „zapis wersji”). */
export function materialStatus(id) {
  const m = store.get('materials', id); if (!m) return null;
  const els = (m.report?.proposed || []).map((x) => store.get('memories', x)).filter(Boolean);
  const approved = els.filter((e) => e.status === 'aktywny').length, rejected = els.filter((e) => e.status === 'odrzucony').length, pending = els.filter((e) => e.status === 'oczekuje').length;
  return { ...m, approved, rejected, pending, done: pending === 0 && els.length > 0 };
}

/** Odczyt pliku lokalnie (bez sieci). pdfjs przekazywany z zewnątrz (przeglądarka / Node). */
export async function readLocal({ name, mime, bytes, pdfjs }) {
  const type = detectType(name, mime);
  if (NEEDS_MODEL.includes(type)) return { type, segments: null, needsModel: true };
  if (type === 'pdf') { const r = await readPdf(bytes, pdfjs); return { type, segments: r.segments, pages: r.pages, textless: r.textless, needsModel: r.textless === r.pages }; }
  if (type === 'docx') return { type, segments: readDocx(bytes) };
  if (type === 'xlsx') return { type, segments: readXlsx(bytes) };
  const text = decodeText(bytes);
  if (type === 'csv') return { type, segments: readTable(parseCsv(text)) };
  if (type === 'eml') return { type, segments: readEml(text).segments };
  if (type === 'chat') return { type, segments: readChat(text) };
  return { type, segments: readTxt(text) };
}

/** Zakres danych do wysłania do modelu zewnętrznego — pokazywany przed zgodą. */
export function consentScope({ name, size, type, provider = 'gemini', model = '' }) {
  return { name, type: TYPES[type] || type, bytes: size, provider, model, what: type === 'audio' ? 'całe nagranie (dźwięk) — w celu transkrypcji z czasem' : type === 'video' ? 'całe nagranie wideo — opis i transkrypcja' : type === 'pdf' ? 'cały plik PDF (skan) — odczyt tekstu' : 'cały obraz — odczyt tekstu i opis', names: 'lista nazw własnych z Twojej zatwierdzonej wiedzy (marki, firmy, rozmówcy) — tylko dla poprawnej pisowni', retention: 'zgodnie z zasadami dostawcy; ALTER nie zapisuje kopii u dostawcy' };
}

/** Fonetyka kolońska (Kölner Phonetik) — klucz brzmienia słowa; „EYFEL” i „Eifel” mają ten sam. */
export function colognePhonetic(word) {
  const w = String(word).toUpperCase().replace(/Ä/g, 'A').replace(/Ö/g, 'O').replace(/Ü/g, 'U').replace(/ß/g, 'S').replace(/[^A-Z]/g, '');
  let code = '';
  for (let i = 0; i < w.length; i++) {
    const c = w[i]; const p = w[i - 1] || ''; const n = w[i + 1] || ''; let d = '';
    if ('AEIJOUY'.includes(c)) d = '0'; else if (c === 'H') d = '';
    else if (c === 'B') d = '1'; else if (c === 'P') d = n === 'H' ? '3' : '1';
    else if (c === 'D' || c === 'T') d = 'CSZ'.includes(n) && n ? '8' : '2';
    else if ('FVW'.includes(c)) d = '3'; else if ('GKQ'.includes(c)) d = '4';
    else if (c === 'C') d = i === 0 ? ('AHKLOQRUX'.includes(n) && n ? '4' : '8') : ('SZ'.includes(p) && p ? '8' : ('AHKOQUX'.includes(n) && n ? '4' : '8'));
    else if (c === 'X') d = 'CKQ'.includes(p) && p ? '8' : '48'; else if (c === 'L') d = '5';
    else if (c === 'M' || c === 'N') d = '6'; else if (c === 'R') d = '7'; else if (c === 'S' || c === 'Z') d = '8';
    code += d;
  }
  code = code.replace(/(.)\1+/g, '$1');
  return code.charAt(0) + code.slice(1).replace(/0/g, '');
}
const lev = (a, b) => { const m = [...Array(b.length + 1).keys()]; for (let i = 1; i <= a.length; i++) { let prev = m[0]; m[0] = i; for (let j = 1; j <= b.length; j++) { const t = m[j]; m[j] = Math.min(m[j] + 1, m[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1)); prev = t; } } return m[b.length]; };
/** Poprawka pisowni nazw własnych w transkrypcji: to samo brzmienie + podobny zapis → pisownia ze słownika. Zwraca poprawki do pokazania. */
export function fixSpelling(text, terms = []) {
  const fixes = []; let out = String(text || '');
  for (const term of terms.filter((t) => t.length >= 4 && !/\s/.test(t))) {
    const key = colognePhonetic(term);
    out = out.replace(/\b[\p{Lu}][\p{L}]{2,}\b/gu, (w) => {
      if (w.toLowerCase() === term.toLowerCase() || colognePhonetic(w) !== key) return w;
      if (lev(w.toLowerCase(), term.toLowerCase()) / Math.max(w.length, term.length) > 0.4) return w;
      fixes.push({ from: w, to: term }); return term;
    });
  }
  return { text: out, fixes: [...new Map(fixes.map((f) => [`${f.from}>${f.to}`, f])).values()] };
}

/** Segmenty z transkrypcji modelu: linie „[mm:ss] tekst” → pozycja czasowa. */
export function segmentsFromTranscript(text, type) {
  const out = [];
  for (const line of String(text).split(/\r?\n/)) {
    const m = line.match(/^\s*\[?(\d{1,2}:\d{2}(?::\d{2})?)\]?\s*[-–]?\s*(.+)$/);
    if (m) out.push({ text: m[2].trim(), loc: `${type === 'video' ? 'wideo' : 'nagranie'} ${m[1]}` });
    else if (line.trim()) out.push({ text: line.trim(), loc: type === 'image' ? 'obraz' : 'transkrypcja' });
  }
  return out;
}
