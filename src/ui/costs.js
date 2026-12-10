// Centrum kosztów (ORDER 002, sekcja 14): limity, ostrzeżenia, historia wywołań, sumy, porównanie z fakturami,
// blokada dostawców (PIN) i dostęp do narzędzi. Kwoty są szacowane z tokenów i cennika — rzeczywiste wpisujesz z faktur.
import { h, toast, sec, fmtDate } from './kit.js';
import * as store from '../store.js';
import * as engine from '../engine.js';
import * as agent from '../agent.js';

export function renderCosts(app) {
  return (m) => {
    const st = engine.budgetStatus(); const b = st.limits; const f = {};
    const num = (k, label) => h('div', {}, h('div', { class: 'muted' }, label), (f[k] = h('input', { inputmode: 'decimal', value: b[k] })));
    const costs = store.all('costs').sort((a, c) => String(c.ts || c.created_at).localeCompare(String(a.ts || a.created_at)));
    const sum = (key) => { const o = {}; for (const c of costs) { const k = key(c); o[k] = (o[k] || 0) + (c.usd || 0); } return Object.entries(o).sort((a, c) => c[1] - a[1]); };
    const reps = new Map(store.all('reps').map((r) => [r.id, r.name])); const insts = new Map(store.all('instances').map((i) => [i.id, i]));
    const repOf = (c) => { const id = String(c.purpose || '').startsWith('instance:') ? c.purpose.slice(9) : null; const i = id && insts.get(id); return i ? (i.rep_id ? reps.get(i.rep_id) || 'reprezentacja usunięta' : `rozmowa: ${i.name}`) : 'prywatny ALTER / inne'; };
    const month = new Date().toISOString().slice(0, 7); const actual = store.get('settings', 'actualCosts')?.value || {};
    const bl = engine.blocked(); const perms = agent.permissions();
    m.append(h('h2', {}, 'Centrum kosztów'), h('div', { class: 'muted', style: 'margin-bottom:8px' }, 'Kwoty są SZACOWANE z liczby tokenów i cennika (dostawcy nie podają kwoty w odpowiedzi). Przed każdym wywołaniem rezerwuję jego maksymalny koszt, więc równoległe rozmowy nie przekroczą limitu. Po osiągnięciu limitu kolejne wywołania są blokowane.'),
      st.blockedBy.length ? h('div', { class: 'card err' }, `Zablokowane — osiągnięty limit: ${st.blockedBy.join(', ')}.`) : null,
      st.warn.length ? h('div', { class: 'card', style: 'border-color:#d9a441' }, `⚠ Blisko limitu: ${st.warn.join(' · ')}`) : null,
      sec('Wydatki', h('div', { class: 'bm-stats' }, h('span', {}, `dziś ${st.day.toFixed(4)} USD`), h('span', {}, `miesiąc ${st.month.toFixed(4)} USD`), h('span', {}, `łącznie ${st.total.toFixed(4)} USD`), h('span', {}, `w toku ${st.reserved.toFixed(4)} USD`))),
      sec('Limity (0 = bez limitu)', h('div', { class: 'row', style: 'flex-wrap:wrap' }, num('dailyUsd', 'dzienny USD'), num('monthlyUsd', 'miesięczny USD'), num('totalUsd', 'globalny USD'), num('perConversationUsd', 'na rozmowę USD'), num('warnAt', 'ostrzeż przy (0–1)')),
        h('div', { class: 'muted' }, 'Limit na reprezentację i na jej rozmowy ustawiasz w Fabryce reprezentacji.'),
        h('button', { class: 'primary', style: 'margin-top:6px', onclick: async () => { const nb = {}; for (const [k, el] of Object.entries(f)) nb[k] = Math.max(0, Number(String(el.value).replace(',', '.')) || 0); nb.warnAt = Math.min(1, nb.warnAt || 0.8); await store.setSetting('budget', { ...b, ...nb }); await store.logEvent('budget.changed', nb); toast('Limity zapisane.'); app.renderTab(); } }, 'Zapisz limity')),
      sec('Według dostawcy', sum((c) => c.provider).map(([k, v]) => h('div', { class: 'muted' }, `${k}: ${v.toFixed(4)} USD (szac.)`)), costs.length ? null : h('div', { class: 'muted' }, 'Brak wywołań.')),
      sec('Według reprezentacji', sum(repOf).map(([k, v]) => h('div', { class: 'muted' }, `${k}: ${v.toFixed(4)} USD`))),
      sec(`Rzeczywiste koszty z faktur — ${month}`, ['openai', 'anthropic', 'gemini'].map((p) => { const est = costs.filter((c) => c.provider === p && String(c.ts || c.created_at).startsWith(month)).reduce((s, c) => s + (c.usd || 0), 0); const inp = h('input', { inputmode: 'decimal', placeholder: 'kwota z faktury USD', value: actual[p]?.[month] ?? '' });
        return h('div', { class: 'row', style: 'align-items:center' }, h('div', { class: 'grow' }, `${p}: szacowane ${est.toFixed(4)} USD`), inp, h('button', { class: 'shrink', onclick: async () => { await store.setSetting('actualCosts', { ...actual, [p]: { ...(actual[p] || {}), [month]: Number(inp.value) || 0 } }); toast('Zapisane.'); app.renderTab(); } }, 'Zapisz'), actual[p]?.[month] != null ? h('span', { class: 'muted' }, `różnica ${(actual[p][month] - est).toFixed(4)}`) : null); })),
      sec('Dostawcy modeli (blokada wymaga PIN-u)', ['gemini', 'openai', 'anthropic', 'local'].map((p) => h('label', { class: 'row', style: 'align-items:center' }, h('input', { type: 'checkbox', checked: !!bl[p], onchange: async (e) => { if (!(await app.pinGate(`${e.target.checked ? 'Blokada' : 'Odblokowanie'}: ${p} — PIN`))) { e.target.checked = !e.target.checked; return; } await store.setSetting('blockedIntegrations', { ...engine.blocked(), [p]: e.target.checked }); await store.logEvent('creator.integration_block', { integration: p, blocked: e.target.checked }); toast(`${p}: ${e.target.checked ? 'zablokowany' : 'odblokowany'}.`); } }), h('span', { class: 'grow' }, `Zablokuj: ${p}`)))),
      sec('Dostęp do narzędzi (działania agenta)', Object.entries(agent.ACTION_TYPES).map(([k, a]) => h('div', { class: 'muted' }, `${perms[k] ? '✓' : '✗'} ${a.label}`)), h('button', { style: 'margin-top:6px', onclick: () => app.go('agent') }, 'Zmień uprawnienia agenta →')),
      sec(`Historia wywołań (${costs.length})`, costs.slice(0, 60).map((c) => h('div', { class: 'muted cost-row' }, `${fmtDate(c.ts || c.created_at)} · ${c.provider}/${c.model || '—'} · ${c.purpose || '—'} · we ${c.input ?? 0} / wy ${c.output ?? 0} tok. · ${(c.usd || 0).toFixed(5)} USD`))));
  };
}
