// ALTER MULTI-AGENT — fabryka cyfrowych reprezentacji (ORDER 002, sekcja 7).
// Reprezentacja = wyspecjalizowana wersja właściciela (szablon, obszary mózgu, wiedza, styl, uprawnienia, model,
// języki, limit kosztów, harmonogram). Rozmowy (instancje) powstają tylko z AKTYWNEJ reprezentacji.
// Zasady: dziedziczy wyłącznie zatwierdzoną wiedzę z obszarów, do których ma dostęp; nie rozszerza sama uprawnień;
// nie tworzy kolejnych aktywnych agentów; aktywację wykonuje wyłącznie Stwórca. Każda zmiana = nowa wersja konfiguracji.
import * as store from './store.js';
import * as brainmap from './brainmap.js';

const BIZ = ['komunikacja', 'negocjacje', 'wiedza'];
export const TEMPLATES = {
  negocjator: { label: 'ALTER Negocjator', purpose: 'Prowadzi negocjacje handlowe w Twoich granicach cenowych i eskaluje decyzje do Ciebie.', areas: ['negocjacje', 'komunikacja', 'wiedza'], style: 'stanowczy', firmness: 8, initiative: 8, mode: 'zatwierdzenie', langs: ['en', 'de'], book: false },
  dyrektor: { label: 'ALTER Dyrektor Handlowy', purpose: 'Prowadzi relację z kluczowym klientem, planuje kolejne kroki sprzedaży.', areas: ['negocjacje', 'komunikacja', 'wiedza', 'planowanie'], style: 'rzeczowy', firmness: 7, initiative: 9, mode: 'zatwierdzenie', langs: ['pl', 'en', 'de'], book: true },
  analityk: { label: 'ALTER Analityk', purpose: 'Analizuje oferty, liczby i ryzyka; przygotowuje rekomendacje dla Ciebie.', areas: ['wiedza', 'rozumowanie', 'decyzje'], style: 'ekspercki', firmness: 5, initiative: 4, mode: 'doradca', langs: ['pl'], book: false },
  ekspert: { label: 'ALTER Ekspert Techniczny', purpose: 'Odpowiada na pytania techniczne o produkty i parametry.', areas: ['wiedza'], style: 'ekspercki', firmness: 5, initiative: 4, mode: 'zatwierdzenie', langs: ['pl', 'en'], book: false },
  asystent: { label: 'ALTER Asystent Osobisty', purpose: 'Umawia, przypomina, porządkuje Twoje sprawy (bez decyzji finansowych).', areas: ['planowanie', 'komunikacja'], style: 'krótki i konkretny', firmness: 4, initiative: 6, mode: 'przygotowanie', langs: ['pl'], book: true },
  nauczyciel: { label: 'ALTER Nauczyciel', purpose: 'Uczy języka i wiedzy branżowej w Twoim stylu.', areas: ['wiedza', 'komunikacja'], style: 'ciepły i relacyjny', firmness: 3, initiative: 7, mode: 'doradca', langs: ['pl', 'en', 'de'], book: false },
  tlumacz: { label: 'ALTER Tłumacz', purpose: 'Tłumaczy rozmowy i dokumenty, zachowując Twój ton.', areas: ['komunikacja'], style: 'rzeczowy', firmness: 5, initiative: 2, mode: 'przygotowanie', langs: ['pl', 'en', 'de', 'ar', 'zh'], book: false },
  badacz: { label: 'ALTER Badacz', purpose: 'Zbiera i porządkuje informacje o rynkach, firmach i produktach.', areas: ['wiedza', 'rozumowanie'], style: 'ekspercki', firmness: 4, initiative: 6, mode: 'doradca', langs: ['pl', 'en'], book: false },
  przedstawiciel: { label: 'ALTER Przedstawiciel Firmy', purpose: 'Przedstawia ofertę firmy nowym kontaktom, zbiera potrzeby, umawia rozmowy.', areas: ['komunikacja', 'wiedza'], style: 'ciepły i relacyjny', firmness: 6, initiative: 7, mode: 'zatwierdzenie', langs: ['en', 'de'], book: true },
};
export const templates = () => ({ ...TEMPLATES, ...(store.get('settings', 'factoryTemplates')?.value || {}) });
export async function saveTemplate(id, patch) { const all = store.get('settings', 'factoryTemplates')?.value || {}; await store.setSetting('factoryTemplates', { ...all, [id]: { ...templates()[id], ...patch } }); }

export const STEPS = ['Nazwa', 'Przeznaczenie', 'Obszary mózgu', 'Wiedza specjalistyczna', 'Styl działania', 'Uprawnienia', 'Model AI', 'Języki', 'Limit kosztów', 'Harmonogram', 'Test reprezentacji', 'Aktywacja przez Stwórcę'];
export const DEFAULT_SCHEDULE = { days: [1, 2, 3, 4, 5], from: '08:00', to: '19:00' };
export const list = () => store.all('reps').sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)));
export const get = (id) => store.get('reps', id);
export const versionsOf = (id) => store.all('repversions').filter((v) => v.rep_id === id).sort((a, b) => a.v - b.v);

const CONFIG_KEYS = ['name', 'template', 'purpose', 'areas', 'materials', 'style', 'firmness', 'initiative', 'mode', 'permissions', 'provider', 'model', 'langs', 'costLimitDailyUsd', 'costLimitConversationUsd', 'schedule'];
const configOf = (r) => Object.fromEntries(CONFIG_KEYS.map((k) => [k, r[k] ?? null]));

/** Projekt reprezentacji z szablonu (status „szkic” — nic nie działa do aktywacji). */
export function draftFrom(templateId, name = '') {
  const t = templates()[templateId]; if (!t) throw new Error('Nieznany szablon.');
  return { name: name || t.label, template: templateId, purpose: t.purpose, areas: [...t.areas], materials: [], style: t.style, firmness: t.firmness, initiative: t.initiative, mode: t.mode,
    permissions: { book: !!t.book, contracts: false, payments: false, createAgents: false }, provider: '', model: '', langs: [...t.langs], costLimitDailyUsd: 0.5, costLimitConversationUsd: 0.2, schedule: { ...DEFAULT_SCHEDULE } };
}

function validate(cfg) {
  if (!String(cfg.name || '').trim()) throw new Error('Nadaj nazwę reprezentacji.');
  if (!cfg.areas?.length) throw new Error('Wybierz co najmniej jeden obszar mózgu.');
  if (cfg.areas.some((a) => !brainmap.area(a) || brainmap.area(a).locked)) throw new Error('Obszary Bezpieczeństwo i Uprawnienia nie są przekazywane reprezentacjom.');
  if (!cfg.langs?.length) throw new Error('Wybierz co najmniej jeden język.');
  if (cfg.permissions?.contracts || cfg.permissions?.payments || cfg.permissions?.createAgents) throw new Error('Reprezentacja nie może zawierać umów, wykonywać płatności ani tworzyć agentów.');
}

async function saveVersion(rep, note, actor) {
  const v = (versionsOf(rep.id).at(-1)?.v || 0) + 1;
  await store.put('repversions', { rep_id: rep.id, v, config: configOf(rep), note, actor });
  return v;
}

/** Utworzenie reprezentacji — zawsze jako szkic, wersja 1. */
export async function create(cfg, { actor = 'właściciel' } = {}) {
  validate(cfg);
  const r = await store.put('reps', { ...configOf(cfg), status: 'szkic', test: null });
  const v = await saveVersion(r, 'utworzenie', actor);
  await store.logEvent('factory.created', { rep: r.id, template: cfg.template, actor });
  return store.put('reps', { ...r, v });
}

/**
 * Zmiana konfiguracji. Rozszerzenie uprawnień (np. rezerwacja terminów), obszarów lub limitów wymaga autoryzacji Stwórcy
 * (authorized: true — w aplikacji po PIN-ie). Zmiana z innego źródła niż właściciel jest odrzucana.
 */
export async function update(id, patch, { actor = 'właściciel', authorized = false, note = 'zmiana konfiguracji' } = {}) {
  const r = get(id); if (!r) throw new Error('Brak reprezentacji.');
  if (actor !== 'właściciel') { await store.logEvent('factory.self_change_blocked', { rep: id, actor, keys: Object.keys(patch) }); throw Object.assign(new Error('Reprezentacja nie może zmieniać własnej konfiguracji.'), { code: 'FORBIDDEN' }); }
  const next = { ...r, ...patch, permissions: { ...r.permissions, ...(patch.permissions || {}) } };
  validate(next);
  const widens = (next.permissions.book && !r.permissions.book) || next.areas.some((a) => !r.areas.includes(a)) || Number(next.costLimitDailyUsd) > Number(r.costLimitDailyUsd) || next.langs.some((l) => !r.langs.includes(l));
  if (widens && r.status === 'aktywna' && !authorized) throw Object.assign(new Error('Rozszerzenie uprawnień, obszarów, języków lub limitu aktywnej reprezentacji wymaga Twojej autoryzacji (PIN).'), { code: 'AUTH' });
  const v = await saveVersion(next, note, actor);
  const saved = await store.put('reps', { ...next, v, test: patch.test ?? (widens ? null : r.test) });
  await store.logEvent('factory.updated', { rep: id, v, widens });
  return saved;
}

/** Powrót do wcześniejszej wersji konfiguracji (też zapisywany jako nowa wersja). */
export async function rollback(id, v) {
  const r = get(id); const old = versionsOf(id).find((x) => x.v === v); if (!r || !old) throw new Error('Brak wersji.');
  const nv = await saveVersion({ ...r, ...old.config }, `powrót do wersji ${v}`, 'właściciel');
  return store.put('reps', { ...r, ...old.config, v: nv, status: r.status === 'aktywna' ? 'wstrzymana' : r.status, test: null });
}

/** Wynik testu (laboratorium) zapisany przy reprezentacji — warunek aktywacji. */
export async function recordTest(id, test) { const r = get(id); return store.put('reps', { ...r, test: { ...test, at: new Date().toISOString(), v: r.v } }); }

/** Aktywacja — tylko Stwórca (authorized), tylko po teście bieżącej wersji. */
export async function activate(id, { authorized = false, actor = 'właściciel' } = {}) {
  const r = get(id); if (!r) throw new Error('Brak reprezentacji.');
  if (actor !== 'właściciel' || !authorized) { await store.logEvent('factory.activation_blocked', { rep: id, actor }); throw Object.assign(new Error('Aktywację wykonuje wyłącznie Stwórca (PIN).'), { code: 'AUTH' }); }
  if (!r.test || r.test.v !== r.v) throw new Error('Najpierw przetestuj bieżącą wersję reprezentacji (krok 11).');
  const saved = await store.put('reps', { ...r, status: 'aktywna', activated_at: new Date().toISOString(), activated_by: actor });
  await store.logEvent('factory.activated', { rep: id, v: r.v });
  return saved;
}
export async function pause(id) { const r = get(id); if (r) await store.put('reps', { ...r, status: 'wstrzymana' }); }

/** Wiedza dziedziczona przez reprezentację: tylko zatwierdzona, biznesowa, z jej obszarów (+ wybrane materiały). */
export function inheritedKnowledge(rep, limit = 40) {
  return store.all('memories').filter((m) => brainmap.usableForBusiness(m) && (rep.areas.includes(brainmap.areaOf(m)) || (m.material_id && rep.materials?.includes(m.material_id)))).slice(-limit);
}
export const inheritablePerArea = () => Object.fromEntries(brainmap.AREAS.filter((a) => !a.locked).map((a) => [a.id, store.all('memories').filter((m) => brainmap.usableForBusiness(m) && brainmap.areaOf(m) === a.id).length]));
export const isBusinessArea = (a) => BIZ.includes(a);

/** Czy reprezentacja może teraz pracować (harmonogram). */
export function inSchedule(rep, now = new Date()) {
  const s = rep.schedule || DEFAULT_SCHEDULE; const d = now.getDay() === 0 ? 7 : now.getDay();
  const hm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  return s.days.includes(d) && hm >= s.from && hm <= s.to;
}

/** Nowa rozmowa prowadzona przez aktywną reprezentację (dziedziczy styl i tryb; język musi być w jej językach). */
export async function startConversation(repId, { partner = '', lang, task = '', control = {} } = {}) {
  const r = get(repId); if (!r) throw new Error('Brak reprezentacji.');
  if (r.status !== 'aktywna') throw new Error('Rozmowy prowadzi tylko aktywna reprezentacja (aktywuje Stwórca).');
  if (!r.langs.includes(lang)) throw new Error(`Ta reprezentacja nie ma języka „${lang}”.`);
  const inst = await store.put('instances', { name: `${r.name} — ${partner || 'rozmowa'}`, rep_id: r.id, rep_v: r.v, lang, task: task || r.purpose, partner, permissions: { book: !!r.permissions.book, contracts: false, payments: false }, areas: [...r.areas], status: 'aktywna',
    control: { style: r.style, firmness: r.firmness, initiative: r.initiative, mode: r.mode, partner, ...control } });
  await store.logEvent('factory.conversation', { rep: r.id, instance: inst.id, lang });
  return inst;
}
