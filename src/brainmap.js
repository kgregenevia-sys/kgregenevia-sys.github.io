// ALTER BRAIN — mapa cyfrowego mózgu (moduły 02, 03, 05, 06).
// Jeden system pamięci: elementy mózgu to wpisy kolekcji „memories” z dodatkowymi polami:
//   area (obszar mózgu), ktype (rodzaj wiedzy), origin (właściciel | AI), scope (obszar pamięci),
//   access (kto może z tego korzystać), status (oczekuje | aktywny | odrzucony | zastąpiony | do weryfikacji), impact.
// Cykl: pozyskanie → przypisanie do obszaru → wykrycie sprzeczności → propozycja → zatwierdzenie Stwórcy → zapis wersji.
// Wnioski AI NIGDY nie stają się obowiązujące automatycznie. Zmiana pamięci/instrukcji to NIE jest trening modelu AI.
import * as store from './store.js';
import { tokenize, searchMemories } from './memory.js';

export const AREAS = [
  { id: 'tozsamosc', label: 'Tożsamość', side: 'P', role: 'Kim jesteś: imię, rola, historia, to, jak się przedstawiasz.', use: 'Przedstawianie się, ton wypowiedzi, decyzje „po Twojemu”.', access: 'prywatny' },
  { id: 'osobowosc', label: 'Osobowość', side: 'P', role: 'Charakter, temperament, reakcje na konflikt i stres.', use: 'Sposób reagowania w rozmowie i w trudnych sytuacjach.', access: 'prywatny' },
  { id: 'wartosci', label: 'Wartości', side: 'P', role: 'Zasady moralne, przekonania, to, czego nigdy nie robisz.', use: 'Granice: ALTER odmawia działań sprzecznych z Twoimi wartościami.', access: 'prywatny' },
  { id: 'komunikacja', label: 'Komunikacja', side: 'P', role: 'Jak mówisz i piszesz: długość, ton, zwroty, zwracanie się po imieniu.', use: 'Każda odpowiedź i każda wiadomość przygotowana w Twoim imieniu.', access: 'biznesowe' },
  { id: 'negocjacje', label: 'Negocjacje', side: 'P', role: 'Twoje metody negocjacji, progi, reakcje na nacisk.', use: 'Rozmowy handlowe instancji i karta sterowania rozmową.', access: 'biznesowe' },
  { id: 'kreatywnosc', label: 'Kreatywność', side: 'P', role: 'Pomysły, sposób szukania rozwiązań, inspiracje.', use: 'Burze mózgów, propozycje nowych możliwości.', access: 'prywatny' },
  { id: 'samodoskonalenie', label: 'Samodoskonalenie', side: 'P', role: 'Cele rozwoju, nawyki nauki, informacje zwrotne.', use: 'Akademia, cele rozwoju, lustro osobowości.', access: 'prywatny' },
  { id: 'wiedza', label: 'Wiedza', side: 'L', role: 'Fakty, branże, produkty, dokumenty, terminologia.', use: 'Odpowiedzi merytoryczne, oferty, analizy.', access: 'biznesowe' },
  { id: 'doswiadczenie', label: 'Doświadczenie', side: 'L', role: 'Sukcesy, błędy, historie transakcji — czego nauczyło Cię życie.', use: 'Rady oparte na Twoich prawdziwych przypadkach.', access: 'prywatny' },
  { id: 'pamiec', label: 'Pamięć', side: 'L', role: 'Ustalenia, terminy, kontakty, decyzje — z datą i źródłem.', use: '„Co ustaliliśmy?”, „Dlaczego?”, przypomnienia.', access: 'prywatny' },
  { id: 'rozumowanie', label: 'Rozumowanie', side: 'L', role: 'Jak analizujesz problem: od celu, od liczb, od ryzyka.', use: 'Analizy i tryb Deep Analysis.', access: 'prywatny' },
  { id: 'decyzje', label: 'Podejmowanie decyzji', side: 'L', role: 'Twoje kryteria, progi ryzyka, co musisz wiedzieć przed decyzją.', use: 'Rekomendacje i ocena okazji.', access: 'prywatny' },
  { id: 'planowanie', label: 'Planowanie', side: 'L', role: 'Cele, priorytety, sposób dzielenia pracy na kroki.', use: 'Plany agenta, briefing, zadania.', access: 'prywatny' },
  { id: 'bezpieczenstwo', label: 'Bezpieczeństwo', side: 'L', role: 'Zasady nienaruszalne (rdzeń) i Twoje dodatkowe zakazy.', use: 'Każda odpowiedź i każde działanie — zawsze.', access: 'prywatny', locked: true },
  { id: 'uprawnienia', label: 'Uprawnienia', side: 'L', role: 'Co agent może zrobić sam, co po Twoim kliknięciu, czego nigdy.', use: 'Agent, kolejka zadań, instancje.', access: 'prywatny', locked: true },
];
export const area = (id) => AREAS.find((a) => a.id === id) || null;

export const KTYPES = {
  fakt: 'Fakt', preferencja: 'Preferencja', zasada: 'Zasada', wspomnienie: 'Wspomnienie', umiejetnosc: 'Umiejętność', instrukcja: 'Instrukcja działania', dokument: 'Dokument źródłowy',
};
export const SCOPES = {
  osobista: 'Osobista', biznesowa: 'Biznesowa', projektowa: 'Projektowa', kontaktowa: 'Kontaktowa', zdrowotna: 'Zdrowotna', edukacyjna: 'Edukacyjna', tymczasowa: 'Tymczasowa (30 dni)', poufna: 'Poufna',
};
export const ACCESS = { prywatny: 'Tylko mój prywatny ALTER', biznesowe: 'Także moje reprezentacje biznesowe', publiczny: 'Może trafić do publicznej wizytówki' };
// Moduł 03: cechy tożsamości (religia — tylko jeśli właściciel chce ją określić)
export const IDENTITY_TRAITS = ['charakter', 'temperament', 'wartości moralne', 'przekonania', 'religia (opcjonalnie)', 'ambicje', 'budowanie relacji', 'reakcje na konflikty', 'podejście do ryzyka', 'styl przywództwa', 'prowadzenie biznesu', 'granice zachowania', 'zasady komunikacji'];

const CATEGORY_AREA = { cele: 'planowanie', projekty: 'planowanie', pomysły: 'kreatywnosc', decyzje: 'decyzje', obowiązki: 'planowanie', terminy: 'pamiec', kontakty: 'pamiec', ustalenia: 'pamiec', dokumenty: 'wiedza', rozmowy: 'pamiec', doświadczenia: 'doswiadczenie', sukcesy: 'doswiadczenie', błędy: 'doswiadczenie', preferencje: 'komunikacja', procedury: 'wiedza', strategie: 'negocjacje', zobowiązania: 'pamiec', 'do powrotu': 'pamiec' };
const CATEGORY_SCOPE = { kontakty: 'kontaktowa', projekty: 'projektowa', strategie: 'biznesowa', procedury: 'biznesowa', decyzje: 'biznesowa', zobowiązania: 'biznesowa' };
const AREA_WORDS = [
  ['negocjacje', /negocj|rabat|cen[aęy]|nacisk|ustęp|odchodz.* od stołu|marż|warunk/i],
  ['komunikacja', /piszę|pisze|mówię|mowie|zwracam się|ton|krótko|po imieniu|maile?|wiadomoś/i],
  ['wartosci', /nigdy nie|wartoś|uczciw|lojaln|zasad[ay] moraln|wierz[eę]/i],
  ['decyzje', /decyduj|decyzj|zanim podejmę|kryteri|ryzyk/i],
  ['planowanie', /cel|plan|priorytet|do końca|termin/i],
  ['doswiadczenie', /nauczyło|kiedyś|udało mi się|błąd|sukces|transakcj/i],
  ['osobowosc', /jestem (osobą|typem)|temperament|charakter|stres|konflikt/i],
  ['kreatywnosc', /pomysł|inspir|kreatyw/i],
];
/** Przypisanie do obszaru: pole area → kategoria → słowa kluczowe → wiedza. */
export function areaOf(m) {
  if (m.area && area(m.area)) return m.area;
  if (m.category && CATEGORY_AREA[m.category]) return CATEGORY_AREA[m.category];
  for (const [a, re] of AREA_WORDS) if (re.test(m.content || '')) return a;
  return 'wiedza';
}
export const scopeOf = (m) => m.scope || CATEGORY_SCOPE[m.category] || 'osobista';
export const accessOf = (m) => m.access || area(areaOf(m))?.access || 'prywatny';
export const originOf = (m) => m.origin || (['wniosek', 'przypuszczenie', 'niezweryfikowane'].includes(m.kind) ? 'AI' : 'właściciel');
const expired = (m, now = Date.now()) => scopeOf(m) === 'tymczasowa' && now - new Date(m.created_at).getTime() > 30 * 86400000;

/** Czy wpis może być użyty przez prywatny mózg (zatwierdzony, aktualny, nie wygasły). */
export function usableForPrivate(m) { return ['aktywny', 'do weryfikacji', undefined].includes(m.status) && m.kind !== 'korekta' && !expired(m) && scopeOf(m) !== 'zdrowotna'; }
/** Czy wpis może być użyty przez reprezentację biznesową (instancję). */
export function usableForBusiness(m) { return m.status === 'aktywny' && !expired(m) && ['biznesowe', 'publiczny'].includes(accessOf(m)) && !['poufna', 'zdrowotna', 'osobista'].includes(scopeOf(m)); }
export function businessKnowledge(limit = 40) {
  return store.all('memories').filter(usableForBusiness).slice(-limit).map((m) => `- [${KTYPES[m.ktype] || m.kind}; ${area(areaOf(m))?.label}] ${m.content}`).join('\n');
}

/** Wpływ elementu na zachowanie ALTER (opis deterministyczny, pokazywany przed zatwierdzeniem). */
export function impactOf(el) {
  const a = area(areaOf(el)); const acc = ACCESS[accessOf(el)];
  const what = { zasada: 'będzie stosował tę zasadę', instrukcja: 'będzie wykonywał to polecenie', preferencja: 'uwzględni tę preferencję', umiejetnosc: 'będzie korzystał z tej umiejętności', fakt: 'będzie traktował to jako fakt', wspomnienie: 'może przywołać to doświadczenie', dokument: 'będzie cytował ten dokument jako źródło' }[el.ktype] || 'uwzględni to';
  return `ALTER ${what} w obszarze „${a?.label}” (${a?.use}). Dostęp: ${acc}.`;
}

/** Sprzeczność: ten sam temat (wspólne słowa), inne liczby albo zaprzeczenie. */
export function findConflict(content, pool) {
  const nums = (s) => (String(s).match(/\d+(?:[.,]\d+)?/g) || []).join('|');
  const neg = (s) => /\b(nie|nigdy|not|never)\b/i.test(s);
  const a = new Set(tokenize(content).filter((w) => !/^\d/.test(w)));
  for (const m of pool) {
    const b = tokenize(m.content).filter((w) => !/^\d/.test(w));
    const common = b.filter((w) => a.has(w)).length;
    if (common < 2 || common / Math.max(1, Math.min(a.size, b.length)) < 0.5) continue;
    if (nums(content) && nums(m.content) && nums(content) !== nums(m.content)) return m;
    if (neg(content) !== neg(m.content) && common / Math.max(a.size, b.length) >= 0.6) return m;
  }
  return null;
}

// ---------- wersje obszarów (każda zmiana odwracalna) ----------
export const versions = (areaId) => (store.get('settings', 'areaVersions')?.value || {})[areaId] || [];
async function logVersion(areaId, entry) {
  const all = store.get('settings', 'areaVersions')?.value || {};
  const list = all[areaId] || [];
  all[areaId] = [...list, { v: list.length + 1, at: new Date().toISOString(), ...entry }].slice(-200);
  await store.setSetting('areaVersions', all);
  await store.logEvent('brain.area_changed', { area: areaId, action: entry.action, id: entry.id });
}

/**
 * Nowy element mózgu. Właściciel → od razu aktywny (wersjonowany). AI → „oczekuje” na zatwierdzenie.
 * Sprzeczność z aktywnym wpisem jest zapisywana przy propozycji i pokazywana przed zatwierdzeniem.
 */
export async function addElement({ content, ktype = 'fakt', origin = 'właściciel', area: ar = null, scope = null, access = null, source = '', trait = null, project_id = null }) {
  const text = String(content || '').trim();
  if (!text) throw new Error('Pusta treść.');
  if (!KTYPES[ktype]) throw new Error('Nieznany rodzaj wiedzy.');
  const base = { content: text, ktype, area: ar || areaOf({ content: text }), origin, trait };
  if (area(base.area)?.locked && origin !== 'właściciel') throw new Error('Obszarów Bezpieczeństwo i Uprawnienia nie może zmieniać AI ani import.');
  const conflict = findConflict(text, store.all('memories').filter((m) => m.status === 'aktywny'));
  const el = {
    ...base, scope: scope || (['negocjacje', 'wiedza', 'komunikacja'].includes(base.area) ? 'biznesowa' : 'osobista'), access: access || area(base.area)?.access || 'prywatny',
    kind: origin === 'AI' ? 'wniosek' : ktype === 'fakt' ? 'fakt' : 'deklaracja', category: 'ustalenia',
    status: origin === 'AI' ? 'oczekuje' : 'aktywny', confidence: origin === 'AI' ? 0.6 : 1,
    source: source || (origin === 'AI' ? 'wniosek AI' : `właściciel ${new Date().toLocaleString('pl-PL')}`),
    conflict_with: conflict?.id || null, project_id,
  };
  el.impact = impactOf(el);
  const saved = await store.put('memories', el);
  await logVersion(saved.area, { action: saved.status === 'aktywny' ? 'dodano' : 'zaproponowano', id: saved.id, after: saved.content });
  return saved;
}

export async function approve(id, edits = {}) {
  const m = store.get('memories', id); if (!m) throw new Error('Brak elementu.');
  const after = { ...m, ...edits, status: 'aktywny', approved_at: new Date().toISOString(), confidence: Math.max(m.confidence || 0, 0.9) };
  after.impact = impactOf(after);
  await store.put('memories', after);
  if (m.conflict_with) { const old = store.get('memories', m.conflict_with); if (old && old.status === 'aktywny') await store.put('memories', { ...old, status: 'zastąpiony', superseded_by: id }); }
  await logVersion(after.area || areaOf(after), { action: 'zatwierdzono', id, before: m.status === 'oczekuje' ? null : m.content, after: after.content, prevStatus: m.status, superseded: m.conflict_with || null });
  return after;
}
export async function reject(id) {
  const m = store.get('memories', id); if (!m) return;
  await store.put('memories', { ...m, status: 'odrzucony' });
  await logVersion(m.area || areaOf(m), { action: 'odrzucono', id, prevStatus: m.status });
}
export async function moveTo(id, newArea) {
  const m = store.get('memories', id); if (!m || !area(newArea)) throw new Error('Nieznany obszar.');
  if (area(newArea).locked) throw new Error('Do tego obszaru wpisuje tylko Stwórca w Centrum Stwórcy.');
  const next = { ...m, area: newArea }; next.impact = impactOf(next);
  await store.put('memories', next);
  await logVersion(newArea, { action: 'przeniesiono', id, from: m.area || areaOf(m) });
}
export async function editElement(id, patch) {
  const m = store.get('memories', id); if (!m) return;
  const next = { ...m, ...patch }; next.impact = impactOf(next);
  await store.put('memories', next);
  await logVersion(next.area || areaOf(next), { action: 'edytowano', id, before: m.content, after: next.content, beforeFields: { access: m.access, scope: m.scope, ktype: m.ktype } });
}

/** Cofnięcie ostatniej zmiany w obszarze. */
export async function undo(areaId) {
  const list = versions(areaId); const last = [...list].reverse().find((x) => !x.undone);
  if (!last) throw new Error('Brak zmian do cofnięcia.');
  const m = store.get('memories', last.id);
  if (last.action === 'zatwierdzono' && m) { await store.put('memories', { ...m, status: last.prevStatus || 'oczekuje' }); if (last.superseded) { const o = store.get('memories', last.superseded); if (o) await store.put('memories', { ...o, status: 'aktywny', superseded_by: null }); } }
  else if (last.action === 'odrzucono' && m) await store.put('memories', { ...m, status: last.prevStatus || 'oczekuje' });
  else if (last.action === 'edytowano' && m) await store.put('memories', { ...m, content: last.before, ...(last.beforeFields || {}) });
  else if (last.action === 'przeniesiono' && m) await store.put('memories', { ...m, area: last.from });
  else if (['dodano', 'zaproponowano'].includes(last.action) && m) await store.del('memories', m.id);
  const all = store.get('settings', 'areaVersions')?.value || {};
  all[areaId] = list.map((x) => (x === last ? { ...x, undone: new Date().toISOString() } : x));
  await store.setSetting('areaVersions', all);
  await store.logEvent('brain.area_undo', { area: areaId, action: last.action });
  return last;
}

// ---------- zawartość obszaru (z rzeczywistych danych) ----------
export function areaContent(areaId) {
  const items = store.all('memories').filter((m) => areaOf(m) === areaId && scopeOf(m) !== 'zdrowotna');
  const active = items.filter((m) => m.status === 'aktywny' || m.status === undefined);
  const pending = items.filter((m) => m.status === 'oczekuje');
  const sources = {}; for (const m of active) { const s = String(m.source || 'brak').replace(/\s\d{1,2}\.\d{1,2}\.\d{4}.*$/, ''); sources[s] = (sources[s] || 0) + 1; }
  const recent = [...active].sort((a, b) => String(b.approved_at || b.created_at).localeCompare(String(a.approved_at || a.created_at))).slice(0, 5);
  return { active, pending, sources, recent, byOrigin: { owner: active.filter((m) => originOf(m) === 'właściciel').length, ai: active.filter((m) => originOf(m) === 'AI').length }, history: versions(areaId) };
}
/** Pokrycie: liczby z danych (bez fikcyjnych procentów „inteligencji”). */
export function coverage() {
  return AREAS.map((a) => { const c = areaContent(a.id); return { id: a.id, label: a.label, side: a.side, active: c.active.length, pending: c.pending.length, sources: Object.keys(c.sources).length, locked: !!a.locked }; });
}
export const pendingAll = () => store.all('memories').filter((m) => m.status === 'oczekuje');

/** Eksport pamięci (JSON) — bez danych zdrowotnych, chyba że zaznaczono. */
export function exportMemory({ includeHealth = false, scope = null } = {}) {
  const items = store.all('memories').filter((m) => (includeHealth || scopeOf(m) !== 'zdrowotna') && (!scope || scopeOf(m) === scope));
  return { app: 'ALTER AI', kind: 'memory-export', exported_at: new Date().toISOString(), count: items.length, items: items.map((m) => ({ id: m.id, content: m.content, area: areaOf(m), ktype: m.ktype || null, kind: m.kind, scope: scopeOf(m), access: accessOf(m), origin: originOf(m), status: m.status, confidence: m.confidence, source: m.source, created_at: m.created_at })) };
}

/** Wyszukiwarka pamięci z filtrami obszaru, statusu i zakresu. */
export function search(q, { scope = '', status = '', areaId = '' } = {}) {
  let items = store.all('memories').filter((m) => (!scope || scopeOf(m) === scope) && (!status || (m.status || 'aktywny') === status) && (!areaId || areaOf(m) === areaId));
  return q ? searchMemories(items, q, { limit: 80 }) : items.sort((a, b) => String(b.created_at).localeCompare(String(a.created_at))).slice(0, 120);
}
