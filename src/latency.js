// ALTER — pomiary rozmowy na żywo i macierz języków liczona WYŁĄCZNIE z udanych prób (rc.5).
// Język jest „działa”, gdy w tym języku faktycznie: rozpoznano mowę / model odpowiedział / mowa została odtworzona / klon głosu zsyntetyzował.
import * as store from './store.js';
import { detectLang, LANGS } from './lang.js';

const KEY = 'turnLatency'; const MAX = 300;
const log = () => store.get('settings', KEY)?.value || [];
export async function record(e) {
  const rec = { at: new Date().toISOString(), ...e };
  await store.setSetting(KEY, [...log(), rec].slice(-MAX));
  return rec;
}
/** Pomiar jednej tury: start() przy wysłaniu, mark('first_token'|'first_speech'|…), end({ ok, lang, source, model }). */
export function turn({ source = 'tekst', text = '' } = {}) {
  const t0 = performance.now(); const marks = {};
  return {
    mark(name) { if (marks[name] == null) marks[name] = Math.round(performance.now() - t0); },
    end({ ok = true, reply = '', model = null, spoken = false, error = null } = {}) {
      const lang = detectLang(reply || text, 'pl');
      return record({ kind: 'turn', source, lang, in_lang: detectLang(text, 'pl'), ok, spoken: spoken && marks.first_speech != null, model, error: error ? String(error).slice(0, 160) : null, first_token_ms: marks.first_token ?? null, first_speech_ms: marks.first_speech ?? null, total_ms: Math.round(performance.now() - t0) });
    },
  };
}
export const recordClone = (lang, { ok, ms, seconds } = {}) => record({ kind: 'clone', lang, ok: !!ok, total_ms: ms ?? null, seconds: seconds ?? null });

const med = (xs) => { const a = xs.filter((x) => x != null).sort((x, y) => x - y); return a.length ? a[Math.floor(a.length / 2)] : null; };
/** Statystyki per język: mediany czasów i liczba udanych prób. */
export function stats() {
  const by = {};
  for (const e of log()) {
    const s = (by[e.lang] ||= { lang: e.lang, turns: 0, ok: 0, voiceIn: 0, spoken: 0, clone: 0, cloneOk: 0, ft: [], fs: [], tot: [], cl: [] });
    if (e.kind === 'clone') { s.clone++; if (e.ok) { s.cloneOk++; s.cl.push(e.total_ms); } continue; }
    s.turns++; if (e.ok) s.ok++; if (e.ok && e.source === 'głos' && e.in_lang === e.lang) s.voiceIn++; if (e.spoken) s.spoken++;
    if (e.ok) { s.ft.push(e.first_token_ms); s.fs.push(e.first_speech_ms); s.tot.push(e.total_ms); }
  }
  return Object.values(by).map((s) => ({ lang: s.lang, label: LANGS[s.lang]?.label || s.lang, turns: s.turns, ok: s.ok, voiceIn: s.voiceIn, spoken: s.spoken, cloneOk: s.cloneOk, clone: s.clone,
    first_token_ms: med(s.ft), first_speech_ms: med(s.fs), total_ms: med(s.tot), clone_ms: med(s.cl) })).sort((a, b) => b.turns - a.turns);
}
/** Macierz: dla każdej obsługiwanej w aplikacji pozycji — co POTWIERDZONO pomiarem; reszta „nie sprawdzono”. */
export function matrix() {
  const st = Object.fromEntries(stats().map((s) => [s.lang, s]));
  return Object.entries(LANGS).map(([lang, l]) => { const s = st[lang]; return { lang, label: l.label, reply: !!s?.ok, voiceIn: !!s?.voiceIn, spoken: !!s?.spoken, clone: !!s?.cloneOk, verified: !!(s?.ok && (s.spoken || s.cloneOk)) }; });
}
