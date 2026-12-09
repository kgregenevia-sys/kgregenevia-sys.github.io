// ALTER BUSINESS & FINANCE — projekty i firmy jako oddzielne profile.
// Każdy klient, wpis finansowy, zadanie i notatka ma project_id; kontekst dla modelu buduje się tylko
// z danych JEDNEGO projektu (brak mieszania). Agent nie zawiera umów, nie płaci i nie zaciąga zobowiązań.
import * as store from './store.js';

export const projects = () => store.all('projects').filter((p) => p.status !== 'archiwum').sort((a, b) => a.name.localeCompare(b.name, 'pl'));
export const project = (id) => (id ? store.get('projects', id) : null);
export async function saveProject(p) {
  if (!String(p.name || '').trim()) throw new Error('Podaj nazwę projektu.');
  const r = await store.put('projects', { status: 'aktywny', type: 'projekt', ...p, name: p.name.trim() });
  await store.logEvent('business.project_saved', { id: r.id });
  return r;
}
export async function archiveProject(id) { const p = project(id); if (p) await store.put('projects', { ...p, status: 'archiwum' }); }

export const clients = (pid) => store.all('clients').filter((c) => c.project_id === pid);
export async function saveClient(c) { if (!c.project_id) throw new Error('Klient musi należeć do projektu.'); return store.put('clients', c); }

export const entries = (pid) => store.all('finance').filter((f) => f.project_id === pid).sort((a, b) => String(b.date).localeCompare(String(a.date)));
export async function addEntry(e) {
  const amount = Number(String(e.amount).replace(',', '.'));
  if (!e.project_id) throw new Error('Wpis musi należeć do projektu.');
  if (!['koszt', 'przychód', 'cel'].includes(e.type)) throw new Error('Typ: koszt, przychód albo cel.');
  if (!Number.isFinite(amount) || amount <= 0) throw new Error('Kwota musi być liczbą większą od zera.');
  const r = await store.put('finance', { currency: 'PLN', date: new Date().toISOString().slice(0, 10), ...e, amount: Math.round(amount * 100) / 100 });
  await store.logEvent('finance.entry', { project_id: e.project_id, type: e.type });
  return r;
}

/** Podsumowanie finansów projektu (w walutach osobno — bez przeliczania kursów). */
export function summary(pid, now = new Date()) {
  const mon = now.toISOString().slice(0, 7);
  const by = {};
  for (const f of entries(pid)) {
    const c = (by[f.currency] ||= { przychód: 0, koszt: 0, cel: 0, miesiacPrzychod: 0, miesiacKoszt: 0 });
    c[f.type] += f.amount;
    if (String(f.date).startsWith(mon)) { if (f.type === 'przychód') c.miesiacPrzychod += f.amount; if (f.type === 'koszt') c.miesiacKoszt += f.amount; }
  }
  for (const c of Object.values(by)) { c.wynik = Math.round((c.przychód - c.koszt) * 100) / 100; c.realizacjaCelu = c.cel ? Math.round((c.przychód / c.cel) * 100) : null; }
  return by;
}

export const projectTasks = (pid) => store.all('tasks').filter((t) => t.project_id === pid);
export const projectMemories = (pid) => store.all('memories').filter((m) => m.project_id === pid && m.status === 'aktywny');

/** Kontekst JEDNEGO projektu dla modelu. Bez danych zdrowotnych i bez innych projektów. */
export function projectContext(pid) {
  const p = project(pid); if (!p) return '';
  const fin = Object.entries(summary(pid)).map(([cur, s]) => `${cur}: przychody ${s.przychód}, koszty ${s.koszt}, wynik ${s.wynik}${s.cel ? `, cel ${s.cel} (${s.realizacjaCelu}%)` : ''}`).join('; ');
  return [
    `Projekt: ${p.name}${p.company ? ` (${p.company})` : ''} — ${p.type || 'projekt'}, status ${p.status}.`,
    p.notes ? `Opis: ${p.notes}` : '',
    clients(pid).length ? `Klienci: ${clients(pid).map((c) => `${c.name}${c.company ? ` (${c.company})` : ''}${c.stage ? ` [${c.stage}]` : ''}`).join(', ')}` : '',
    fin ? `Finanse: ${fin}` : '',
    projectTasks(pid).length ? `Zadania: ${projectTasks(pid).slice(0, 10).map((t) => `${t.title} [${t.status}]`).join('; ')}` : '',
    projectMemories(pid).length ? `Ustalenia: ${projectMemories(pid).slice(-10).map((m) => m.content).join(' | ')}` : '',
  ].filter(Boolean).join('\n');
}

/** Zobowiązania z terminem (przypomnienia) — tylko dla wskazanego projektu. */
export function upcomingObligations(pid, days = 14, now = new Date()) {
  const lim = now.getTime() + days * 86400000;
  return projectTasks(pid).filter((t) => (t.due_at || t.remind_at) && new Date(t.due_at || t.remind_at).getTime() <= lim && !['wykonane', 'anulowane'].includes(t.status));
}
