// ALTER LONGEVITY 200 — „ŻYJEMY 200 LAT” (aspiracja, nie obietnica medyczna).
// Profil, cele, badania profilaktyczne z przypomnieniami, wyniki i trendy, nawyki (sen, woda, ruch, waga),
// posiłki ze zdjęć (za zgodą — zdjęcie idzie do modelu), pytania do lekarza, intensywność motywowania 0–10.
// Dane zdrowotne leżą w osobnej kolekcji „health”: nie trafiają do wizytówki, instancji ani projektów.
// ALTER nie diagnozuje i nie zastępuje lekarza.
import * as store from './store.js';

export const DISCLAIMER = 'ALTER wspiera nawyki i porządkuje wyniki. Nie diagnozuje i nie zastępuje lekarza — w razie niepokojących objawów skontaktuj się z lekarzem.';

export const HABITS = {
  sleep_h: { label: 'Sen', unit: 'h', goal: 7.5 },
  water_l: { label: 'Woda', unit: 'l', goal: 2.5 },
  steps: { label: 'Kroki', unit: 'kroków', goal: 8000 },
  activity_min: { label: 'Aktywność', unit: 'min', goal: 30 },
  weight_kg: { label: 'Waga', unit: 'kg', goal: null },
};

// Typowe badania profilaktyczne dorosłych — punkt wyjścia; częstotliwość ustala lekarz.
export const EXAM_PRESETS = [
  { name: 'Morfologia krwi', months: 12 }, { name: 'Lipidogram', months: 12 }, { name: 'Glukoza na czczo', months: 12 },
  { name: 'Ciśnienie tętnicze', months: 6 }, { name: 'Kontrola stomatologiczna', months: 6 }, { name: 'Badanie wzroku', months: 24 },
];

const items = (kind) => store.all('health').filter((h) => h.kind === kind);
export const profile = () => items('profile')[0] || null;
export async function saveProfile(p) { const cur = profile(); return store.put('health', { ...(cur || {}), ...p, kind: 'profile' }); }
export const goals = () => items('goal');
export async function addGoal(g) { if (!String(g.title || '').trim()) throw new Error('Podaj cel.'); return store.put('health', { ...g, kind: 'goal', status: 'aktywny' }); }

// ---------- badania ----------
export const exams = () => items('exam').sort((a, b) => String(a.next_date).localeCompare(String(b.next_date)));
export function addMonths(dateStr, months) { const d = new Date(`${dateStr}T09:00:00`); d.setMonth(d.getMonth() + months); return d.toISOString().slice(0, 10); }
export async function saveExam({ id, name, months, last_date }, scheduleReminder) {
  if (!name || !(months > 0)) throw new Error('Podaj nazwę badania i co ile miesięcy.');
  const next = last_date ? addMonths(last_date, months) : new Date().toISOString().slice(0, 10);
  const e = await store.put('health', { id, kind: 'exam', name, months: Number(months), last_date: last_date || null, next_date: next });
  if (scheduleReminder) await scheduleReminder(`Badanie: ${name}`, new Date(`${next}T09:00:00`), e.id);
  return e;
}
export const dueExams = (now = new Date(), days = 30) => exams().filter((e) => new Date(`${e.next_date}T09:00:00`).getTime() <= now.getTime() + days * 86400000);

// ---------- wyniki i trendy ----------
export async function addResult({ name, value, unit = '', date, ref_low = null, ref_high = null }) {
  const v = Number(String(value).replace(',', '.'));
  if (!name || !Number.isFinite(v)) throw new Error('Podaj nazwę i liczbową wartość wyniku.');
  return store.put('health', { kind: 'result', name: name.trim(), value: v, unit, date: date || new Date().toISOString().slice(0, 10), ref_low: ref_low === '' ? null : ref_low != null ? Number(ref_low) : null, ref_high: ref_high === '' ? null : ref_high != null ? Number(ref_high) : null });
}
export const results = (name) => items('result').filter((r) => !name || r.name.toLowerCase() === name.toLowerCase()).sort((a, b) => String(a.date).localeCompare(String(b.date)));
export const resultNames = () => [...new Set(items('result').map((r) => r.name))];

/** Trend: nachylenie prostej (zmiana na 30 dni), ostatni vs poprzedni, poza zakresem referencyjnym. */
export function trend(name) {
  const r = results(name);
  if (!r.length) return null;
  const last = r[r.length - 1], prev = r[r.length - 2] || null;
  let slope30 = null;
  if (r.length >= 2) {
    const xs = r.map((x) => new Date(x.date).getTime() / 86400000), ys = r.map((x) => x.value);
    const mx = xs.reduce((a, b) => a + b) / xs.length, my = ys.reduce((a, b) => a + b) / ys.length;
    const num = xs.reduce((s, x, i) => s + (x - mx) * (ys[i] - my), 0), den = xs.reduce((s, x) => s + (x - mx) ** 2, 0);
    slope30 = den ? Math.round((num / den) * 30 * 100) / 100 : 0;
  }
  const out = (x) => (x.ref_low != null && x.value < x.ref_low) || (x.ref_high != null && x.value > x.ref_high);
  return { name, count: r.length, last, prev, change: prev ? Math.round((last.value - prev.value) * 100) / 100 : null, slope30, outOfRange: out(last), direction: slope30 == null ? '—' : slope30 > 0 ? 'rośnie' : slope30 < 0 ? 'spada' : 'stabilnie' };
}

// ---------- nawyki ----------
export async function logHabit(type, value, date) {
  if (!HABITS[type]) throw new Error('Nieznany nawyk.');
  const v = Number(String(value).replace(',', '.'));
  if (!Number.isFinite(v) || v < 0) throw new Error('Podaj liczbę.');
  return store.put('health', { kind: 'habit', type, value: v, date: date || new Date().toISOString().slice(0, 10) });
}
export function habitStats(type, days = 7, now = new Date()) {
  const from = new Date(now.getTime() - (days - 1) * 86400000).toISOString().slice(0, 10);
  const rows = items('habit').filter((h) => h.type === type && h.date >= from);
  const byDay = {}; for (const r of rows) byDay[r.date] = (type === 'weight_kg' || type === 'sleep_h') ? r.value : (byDay[r.date] || 0) + r.value;
  const vals = Object.values(byDay);
  const avg = vals.length ? Math.round((vals.reduce((a, b) => a + b) / vals.length) * 100) / 100 : null;
  const g = HABITS[type].goal;
  return { type, days: vals.length, avg, goal: g, goalDays: g ? vals.filter((v) => v >= g).length : null };
}
/** Import CSV z innych aplikacji/zegarków: data,typ,wartość (np. 2026-12-01,steps,8450). */
export async function importCsv(text) {
  let n = 0, bad = 0;
  for (const line of String(text).split(/\r?\n/)) {
    const [d, t, v] = line.split(/[;,\t]/).map((x) => x?.trim());
    if (!d || !/^\d{4}-\d{2}-\d{2}$/.test(d) || !HABITS[t] || !Number.isFinite(Number(v))) { if (line.trim() && !/^data|^date/i.test(line)) bad++; continue; }
    await logHabit(t, v, d); n++;
  }
  return { imported: n, rejected: bad };
}

// ---------- posiłki ----------
export const meals = () => items('meal').sort((a, b) => String(b.date).localeCompare(String(a.date)));
export async function saveMeal(m) { return store.put('health', { kind: 'meal', date: new Date().toISOString().slice(0, 16), ...m }); }

// ---------- motywowanie 0–10 ----------
export function motivation() { const v = store.get('settings', 'healthMotivation')?.value; return v == null ? 3 : v; }
export async function setMotivation(v) { await store.setSetting('healthMotivation', Math.max(0, Math.min(10, Math.round(Number(v))))); }
/** Ton i częstotliwość — bez poniżania, przymusu i niebezpiecznych zaleceń, na każdym poziomie. */
export function motivationPlan(level = motivation()) {
  if (level === 0) return { perWeek: 0, tone: 'wyłączone', sample: null };
  if (level <= 3) return { perWeek: 2, tone: 'łagodny', sample: 'Pamiętasz o swoim celu? Mały krok dziś wystarczy.' };
  if (level <= 6) return { perWeek: 7, tone: 'przyjazny, codzienny', sample: 'Dziś cel: {goal}. Masz {done}. Zróbmy resztę.' };
  if (level <= 9) return { perWeek: 14, tone: 'stanowczy', sample: 'Ustaliłeś {goal}. Jest {done}. Zrób to teraz — 15 minut.' };
  return { perWeek: 21, tone: 'bardzo stanowczy, z szacunkiem', sample: 'To Twój cel, nie mój: {goal}. Jest {done}. Bez wymówek — zaczynamy teraz.' };
}

// ---------- pytania do lekarza ----------
export function doctorQuestions() {
  const qs = [];
  for (const n of resultNames()) {
    const t = trend(n); if (!t) continue;
    if (t.outOfRange) qs.push(`Mój wynik „${n}” = ${t.last.value} ${t.last.unit} (${t.last.date}) jest poza zakresem referencyjnym. Co to może oznaczać i czy potrzebne są dodatkowe badania?`);
    else if (t.count >= 3 && t.slope30 && Math.abs(t.slope30) > 0) qs.push(`„${n}” ${t.direction} (zmiana ok. ${t.slope30} ${t.last.unit} na 30 dni, ${t.count} pomiarów). Czy ten trend wymaga uwagi?`);
  }
  for (const e of dueExams()) qs.push(`Zbliża się termin badania „${e.name}” (${e.next_date}). Czy w moim przypadku ta częstotliwość jest odpowiednia?`);
  const s = habitStats('sleep_h'); if (s.avg != null && s.avg < 6) qs.push(`Śpię średnio ${s.avg} h. Co mogę poprawić i czy warto to diagnozować?`);
  if (profile()?.meds) qs.push(`Przyjmuję: ${profile().meds}. Czy któreś z nich wymagają kontroli wyników?`);
  return qs;
}
