// ALTER BUSINESS — centrum działalności (ORDER 002, sekcja 13).
// Cykl: lead → zapytanie → kwalifikacja → oferta → negocjacje → zamówienie → umowa → realizacja → faktura → płatność.
// Przestrzeń biznesowa = projekt (firma). Dane jednej przestrzeni nigdy nie trafiają automatycznie do innej:
// każda funkcja wymaga projectId i odmawia operacji na rekordzie z innej przestrzeni.
// Marże i koszty zakupu są poufne: nie trafiają do wizytówki, rozmów ani eksportu bez PIN-u.
import * as store from './store.js';

export const STAGES = ['lead', 'zapytanie', 'kwalifikacja', 'oferta', 'negocjacje', 'zamówienie', 'umowa', 'realizacja', 'faktura', 'płatność'];
export const STAGE_LABEL = { lead: 'Lead', zapytanie: 'Zapytanie', kwalifikacja: 'Kwalifikacja', oferta: 'Oferta', negocjacje: 'Negocjacje', zamówienie: 'Zamówienie', umowa: 'Umowa', realizacja: 'Realizacja', faktura: 'Faktura', płatność: 'Płatność' };
export const COMP = ['potencjalne', 'uzgodnione', 'wymagalne', 'zafakturowane', 'otrzymane'];
const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

function own(col, id, projectId) {
  const r = store.get(col, id); if (!r) throw new Error('Brak rekordu.');
  if (r.project_id !== projectId) { store.logEvent('business.cross_space_blocked', { col, id, from: r.project_id, to: projectId }); throw Object.assign(new Error('Rekord należy do innej przestrzeni biznesowej — dostęp zablokowany.'), { code: 'ISOLATION' }); }
  return r;
}
export const inSpace = (col, projectId) => store.all(col).filter((r) => r.project_id === projectId);

/** Stan wynagrodzenia wynikający z etapu (można jawnie podnieść, np. „wymagalne” po terminie płatności). */
export function compensationFor(stage, d = {}) {
  if (stage === 'płatność' || d.paid_at) return 'otrzymane';
  if (stage === 'faktura') return d.payment_due && new Date(d.payment_due) < new Date() ? 'wymagalne' : 'zafakturowane';
  if (stage === 'realizacja') return 'wymagalne';
  if (['umowa', 'zamówienie'].includes(stage)) return 'uzgodnione';
  return 'potencjalne';
}
export function commissionOf(d) {
  const v = Number(d.value) || 0; const c = d.commission || {};
  return c.type === '%' ? Math.round(v * (Number(c.value) || 0)) / 100 : Number(c.value) || 0;
}
export function marginOf(d) { const p = Number(d.value) || 0, k = Number(d.cost) || 0; return p > 0 && k > 0 ? Math.round(((p - k) / p) * 1000) / 10 : null; }

export async function createDeal(projectId, { title, client = '', value = 0, currency = 'EUR', commission = null, cost = null, payment_due = null, stage = 'lead' }) {
  if (!projectId) throw new Error('Wybierz przestrzeń biznesową (firmę).');
  if (!String(title || '').trim()) throw new Error('Podaj nazwę transakcji.');
  const d = await store.put('deals', { project_id: projectId, title: title.trim(), client, value: Number(value) || 0, currency, commission, cost: cost != null ? Number(cost) : null, payment_due, stage, compensation: compensationFor(stage), history: [{ stage, at: new Date().toISOString() }], docs: [], contacts: [] });
  await store.logEvent('business.deal_created', { id: d.id, project: projectId });
  return d;
}

/** Przejście etapu (do przodu lub wstecz). Faktura tworzy przypomnienie o terminie płatności. */
export async function moveDeal(projectId, id, stage) {
  const d = own('deals', id, projectId); if (!STAGES.includes(stage)) throw new Error('Nieznany etap.');
  const next = { ...d, stage, compensation: compensationFor(stage, d), history: [...(d.history || []), { stage, at: new Date().toISOString() }], ...(stage === 'płatność' ? { paid_at: new Date().toISOString() } : {}) };
  const saved = await store.put('deals', next);
  if (stage === 'faktura' && d.payment_due && !d.reminder_task) {
    const t = await store.put('tasks', { title: `Płatność: ${d.title} (${d.value} ${d.currency})`, status: 'otwarte', remind_at: new Date(new Date(d.payment_due).getTime() - 864e5).toISOString(), due_at: d.payment_due, project_id: projectId, source: 'cykl sprzedaży' });
    await store.put('deals', { ...saved, reminder_task: t.id });
  }
  await store.logEvent('business.deal_stage', { id, stage });
  return store.get('deals', id);
}
export async function setCompensation(projectId, id, state) { const d = own('deals', id, projectId); if (!COMP.includes(state)) throw new Error('Nieznany stan wynagrodzenia.'); return store.put('deals', { ...d, compensation: state }); }
export async function addContact(projectId, id, note) { const d = own('deals', id, projectId); return store.put('deals', { ...d, contacts: [...(d.contacts || []), { at: new Date().toISOString(), note }] }); }
export async function attachDoc(projectId, id, materialId) { const d = own('deals', id, projectId); const m = store.get('materials', materialId); if (!m) throw new Error('Brak dokumentu.'); return store.put('deals', { ...d, docs: [...(d.docs || []), { material_id: materialId, name: m.name }] }); }

export async function addPartner(projectId, p) { return store.put('partners', { project_id: projectId, kind: 'dostawca', ...p }); }
export async function addAsset(projectId, a) { return store.put('assets', { project_id: projectId, ...a, stock: a.stock != null ? Number(a.stock) : null, price: Number(a.price) || 0, cost: a.cost != null ? Number(a.cost) : null }); }
export async function addDemand(projectId, d) { return store.put('demands', { project_id: projectId, status: 'otwarte', ...d, qty: Number(d.qty) || 0, budget: Number(d.budget) || 0 }); }

/** Dopasowania handlowe: zapotrzebowanie ↔ aktywo/produkt — tylko w obrębie jednej przestrzeni. */
export function matches(projectId) {
  const assets = inSpace('assets', projectId), out = [];
  for (const d of inSpace('demands', projectId).filter((x) => x.status === 'otwarte')) {
    const want = norm(d.product || d.need).split(/\s+/).filter((w) => w.length >= 3);
    for (const a of assets) {
      const name = norm(a.name); const hit = want.filter((w) => name.includes(w)).length; if (!hit) continue;
      const qtyOk = a.stock == null || !d.qty || d.qty <= a.stock; const budgetOk = !d.budget || !a.price || d.budget >= a.price * (d.qty || 1);
      const score = Math.round(((hit / want.length) * 60 + (qtyOk ? 20 : 0) + (budgetOk ? 20 : 0)));
      out.push({ demand: d.id, buyer: d.buyer, asset: a.id, product: a.name, score, qtyOk, budgetOk, why: `${hit}/${want.length} słów nazwy${qtyOk ? '' : ', za mały stan'}${budgetOk ? '' : ', budżet poniżej ceny'}` });
    }
  }
  return out.sort((a, b) => b.score - a.score);
}

/** Podsumowanie przestrzeni: lejek, wynagrodzenia wg stanu, prowizje, terminy płatności. */
export function summary(projectId, now = new Date()) {
  const ds = inSpace('deals', projectId); const byStage = Object.fromEntries(STAGES.map((s) => [s, ds.filter((d) => d.stage === s).length]));
  const comp = Object.fromEntries(COMP.map((c) => [c, ds.filter((d) => d.compensation === c).reduce((s, d) => s + commissionOf(d), 0)]));
  const due = ds.filter((d) => d.payment_due && d.stage !== 'płatność').map((d) => ({ id: d.id, title: d.title, due: d.payment_due, overdue: new Date(d.payment_due) < now })).sort((a, b) => a.due.localeCompare(b.due));
  return { deals: ds.length, byStage, comp, due, value: ds.reduce((s, d) => s + (Number(d.value) || 0), 0) };
}

/** Eksport transakcji przestrzeni: bez marż i kosztów zakupu, chyba że autoryzowano (PIN). */
export function exportSpace(projectId, { includeConfidential = false } = {}) {
  return inSpace('deals', projectId).map((d) => { const x = { ...d }; if (!includeConfidential) { delete x.cost; x.margin = null; } else x.margin = marginOf(d); return x; });
}
