// ALTER AI — Learning Engine: uczy się, JAK właściciel myśli, komunikuje się, negocjuje i decyduje.
// Dwa źródła: (1) obserwacje liczone lokalnie z jego wiadomości (bez sieci, bez modelu),
// (2) propozycja profilu stylu od modelu. Profil trafia do mózgu dopiero po akceptacji właściciela;
// każda wersja jest zapisana (historia, cofnięcie). ALTER nie zmienia sam swojego stylu ani uprawnień.
import * as store from './store.js';
import { detectLang, LANGS } from './lang.js';

export const DIMENSIONS = {
  komunikacja: 'Jak się komunikuję',
  negocjacje: 'Jak negocjuję',
  decyzje: 'Jak podejmuję decyzje',
  myslenie: 'Jak myślę i rozwiązuję problemy',
};

const IMPERATIVE = /^(zrób|zrob|napisz|daj|wyślij|wyslij|sprawdź|sprawdz|przygotuj|dodaj|ustaw|zadzwoń|przypomnij|policz|pokaż|pokaz|znajdź|znajdz|odpisz|zapamiętaj|zapamietaj|wrzuć|wrzuc|ogarnij|dawaj|rób|rob|weź|wez|zacznij|kontynuuj|popraw|usuń|usun)\b/i;
const OPENER_STOP = new Set(['i', 'a', 'w', 'z', 'na', 'to', 'do', 'że', 'ze', 'o', 'się']);

/** Obserwacje stylu z wiadomości właściciela (deterministyczne, lokalne). */
export function observedStats(messages = store.all('messages')) {
  const own = messages.filter((m) => m.role === 'user' && typeof m.content === 'string' && m.content.trim());
  if (!own.length) return { count: 0 };
  const words = own.map((m) => m.content.trim().split(/\s+/).length);
  const avg = words.reduce((a, b) => a + b, 0) / own.length;
  const pct = (f) => Math.round((own.filter(f).length / own.length) * 100);
  const openers = new Map();
  for (const m of own) {
    const w = m.content.trim().toLowerCase().split(/\s+/).find((x) => x.length > 2 && !OPENER_STOP.has(x));
    if (w) openers.set(w.replace(/[^\p{L}]/gu, ''), (openers.get(w.replace(/[^\p{L}]/gu, '')) || 0) + 1);
  }
  const langs = new Map();
  for (const m of own) { const l = detectLang(m.content, 'pl'); langs.set(l, (langs.get(l) || 0) + 1); }
  return {
    count: own.length,
    avgWords: Math.round(avg * 10) / 10,
    voicePct: pct((m) => m.source === 'głos'),
    questionsPct: pct((m) => /\?/.test(m.content)),
    commandsPct: pct((m) => IMPERATIVE.test(m.content.trim())),
    exclaimPct: pct((m) => /!/.test(m.content)),
    numbersPct: pct((m) => /\d/.test(m.content)),
    topOpeners: [...openers].filter(([w]) => w).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([w, c]) => `${w} (${c})`),
    languages: [...langs].sort((a, b) => b[1] - a[1]).map(([l, c]) => `${LANGS[l]?.label || l} ${Math.round((c / own.length) * 100)}%`),
  };
}

/** Opis obserwacji słowami — trafia do propozycji jako dowód, nie jako fakt o charakterze. */
export function statsSummary(s) {
  if (!s.count) return 'Brak wiadomości do analizy.';
  return [
    `Wiadomości: ${s.count}, średnio ${s.avgWords} słów (${s.avgWords < 12 ? 'krótko i konkretnie' : s.avgWords < 30 ? 'średnio' : 'obszernie'}).`,
    `Polecenia: ${s.commandsPct}%, pytania: ${s.questionsPct}%, wykrzyknienia: ${s.exclaimPct}%, liczby: ${s.numbersPct}%, głosem: ${s.voicePct}%.`,
    s.topOpeners.length ? `Najczęstsze pierwsze słowa: ${s.topOpeners.join(', ')}.` : '',
    `Języki: ${s.languages.join(', ')}.`,
  ].filter(Boolean).join('\n');
}

export function styleProfile() { return store.get('settings', 'styleProfile')?.value || null; }
export function pendingProposal() { return store.get('settings', 'styleProposal')?.value || null; }
export function styleHistory() { return store.get('settings', 'styleHistory')?.value || []; }

export async function saveProposal(p) {
  await store.setSetting('styleProposal', { ...p, created_at: new Date().toISOString() });
  await store.logEvent('learning.style_proposed', { dims: Object.keys(p.profile || {}) });
}

/** Akceptacja właściciela — dopiero wtedy styl wchodzi do mózgu. Poprzednia wersja trafia do historii. */
export async function approveProposal(edited = null) {
  const p = pendingProposal(); if (!p) throw new Error('Brak propozycji do akceptacji.');
  const prev = styleProfile();
  const profile = edited || p.profile;
  const version = (prev?.version || 0) + 1;
  await store.setSetting('styleHistory', [...styleHistory(), ...(prev ? [prev] : [])].slice(-20));
  await store.setSetting('styleProfile', { profile, version, approved_at: new Date().toISOString(), evidence: p.evidence || '' });
  await store.setSetting('styleProposal', null);
  await store.logEvent('learning.style_approved', { version });
  return version;
}
export async function rejectProposal() {
  await store.setSetting('styleProposal', null);
  await store.logEvent('learning.style_rejected', {});
}
export async function rollbackStyle() {
  const h = styleHistory(); const prev = h[h.length - 1];
  await store.setSetting('styleProfile', prev || null);
  await store.setSetting('styleHistory', h.slice(0, -1));
  await store.logEvent('learning.style_rollback', { to: prev?.version || 0 });
  return prev?.version || 0;
}

/** Zatwierdzony profil w formie dla mózgu. */
export function styleForPrompt() {
  const s = styleProfile(); if (!s?.profile) return '';
  return Object.entries(DIMENSIONS).map(([k, label]) => {
    const v = s.profile[k]; if (!v || (Array.isArray(v) && !v.length)) return '';
    return `${label}: ${Array.isArray(v) ? v.join('; ') : v}`;
  }).filter(Boolean).join('\n');
}

/** Materiał do propozycji: jego własne wypowiedzi + odpowiedzi z wywiadów (bez odpowiedzi ALTER). */
export function proposalMaterial(limit = 120) {
  const own = store.all('messages').filter((m) => m.role === 'user').slice(-limit).map((m) => `- ${String(m.content).slice(0, 400)}`);
  const decl = store.all('memories').filter((m) => m.kind === 'deklaracja' || m.category === 'preferencje' || m.category === 'strategie').slice(-80).map((m) => `- ${m.content}`);
  return { own: own.join('\n'), decl: decl.join('\n') };
}
