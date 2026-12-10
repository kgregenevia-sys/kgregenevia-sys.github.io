// Ekrany „Połączenia” (integracje) i „Cykl sprzedaży” (przestrzenie firm, lejek, rejestry, dopasowania, wynagrodzenia).
import { h, toast, sec, fmtDate } from './kit.js';
import * as store from '../store.js';
import * as connect from '../connect.js';
import * as sales from '../sales.js';

export function renderConnect(app) {
  return (m) => {
    m.append(h('h2', {}, 'Połączenia'), h('div', { class: 'muted', style: 'margin-bottom:8px' }, 'Poczta, kalendarz, AUREU i WhatsApp przez jeden wspólny system: minimalne uprawnienia (odczyt + szkice, bez wysyłania), zatwierdzanie działań PIN-em, dziennik operacji i odłączanie z usunięciem danych. Status „połączone” pojawia się dopiero po udanym zapytaniu do prawdziwej usługi.'));
    for (const [id, c] of Object.entries(connect.CONNECTORS)) {
      const st = connect.state(id); const f = {}; const snap = connect.snapshot(id); const out = h('div');
      const cls = st.status === 'połączone' ? 'ok' : st.status === 'błąd' ? 'hi' : 'mid';
      m.append(h('div', { class: `card conv risk-${cls}`, 'data-connector': id },
        h('div', { class: 'row', style: 'align-items:center' }, h('b', { class: 'grow' }, c.label), h('span', { class: 'badge' }, st.status)),
        h('div', { class: 'muted' }, `Autoryzacja: ${c.auth}`), h('div', { class: 'muted' }, `Zakres (minimalny): ${c.scopes.join(', ')}`),
        h('div', { class: 'muted' }, `Uprawnienia: odczyt ${st.perms.read ? '✓' : '✗'} · szkice ${st.perms.draft ? '✓' : '✗'} · wysyłanie ${st.perms.send ? '✓ (włączone PIN-em)' : '✗'}`),
        c.missing ? h('div', { class: 'muted', style: 'color:var(--warn)' }, `Brakująca zależność: ${c.missing}`) : null,
        st.error ? h('div', { class: 'muted', style: 'color:var(--danger-text)' }, `Błąd: ${st.error}`) : null,
        st.account ? h('div', { class: 'muted' }, `Konto: ${st.account}`) : null, st.last_sync ? h('div', { class: 'muted' }, `Ostatni odczyt: ${fmtDate(st.last_sync)} · ${st.count} pozycji`) : null,
        h('details', {}, h('summary', {}, st.status === 'nieskonfigurowane' || st.status === 'odłączone' ? 'Podaj dane dostępowe' : 'Zmień dane dostępowe'),
          c.fields.map((k) => (f[k] = h('input', { placeholder: { token: 'token / klucz', url: 'adres API, np. https://xxx.supabase.co', table: 'tabela (np. offers)', phoneId: 'ID numeru WhatsApp' }[k], type: k === 'token' ? 'password' : 'text', style: 'margin-top:4px' }))),
          c.keyUrl ? h('div', { class: 'muted' }, `Gdzie wygenerować: ${c.keyUrl}`) : null,
          h('button', { class: 'primary', style: 'margin-top:6px', onclick: async () => { try { await connect.configure(id, Object.fromEntries(Object.entries(f).map(([k, el]) => [k, el.value.trim()]))); const r = await connect.verify(id); toast(r.ok ? 'Połączono (zweryfikowane).' : `Nie udało się: ${r.status || r.error}`); app.renderTab(); } catch (e) { toast(e.message); } } }, 'Zapisz i sprawdź połączenie')),
        h('div', { class: 'row', style: 'flex-wrap:wrap;margin-top:6px' },
          st.status === 'połączone' && st.perms.read ? h('button', { onclick: async (e) => { e.target.disabled = true; try { const it = await connect.sync(id); toast(`Odczytano: ${it.length}.`); app.renderTab(); } catch (err) { toast(err.message); e.target.disabled = false; } } }, 'Odczytaj') : null,
          st.status === 'połączone' ? h('button', { onclick: async () => { if (st.perms.send) { await connect.setPerm(id, 'send', false); app.renderTab(); return; } if (!(await app.pinGate(`Włączenie wysyłania przez ${c.label} — PIN`))) return; await connect.setPerm(id, 'send', true, { authorized: true }); app.renderTab(); } }, st.perms.send ? 'Wyłącz wysyłanie' : 'Włącz wysyłanie (PIN)') : null,
          st.status !== 'nieskonfigurowane' && st.status !== 'odłączone' ? h('button', { class: 'danger', onclick: async () => { if (!confirm(`Odłączyć ${c.label}? Dane dostępowe i pobrane dane zostaną usunięte.`)) return; await connect.disconnect(id); app.renderTab(); } }, 'Odłącz') : null),
        snap?.items?.length ? h('details', {}, h('summary', {}, `Pobrane dane (${snap.items.length})`), snap.items.slice(0, 15).map((x) => h('div', { class: 'muted' }, `• ${x.subject || x.title || x.name || JSON.stringify(x).slice(0, 80)}${x.from ? ` — ${x.from}` : ''}${x.start ? ` — ${fmtDate(x.start)}` : ''}`))) : null,
        (() => { const drafts = connect.opsLog(id).filter((o) => o.kind === 'connect.draft'); return drafts.length ? h('details', {}, h('summary', {}, `Szkice do zatwierdzenia (${drafts.filter((d) => d.status === 'oczekuje').length})`), drafts.slice(0, 8).map((d) => h('div', { class: 'list-item' }, h('div', {}, `${d.to}: ${d.subject}`), h('div', { class: 'muted' }, `${d.status}${d.result?.done ? ` — ${d.result.done}` : ''}`), d.status === 'oczekuje' ? h('button', { class: 'shrink primary', onclick: async () => { if (!(await app.pinGate('Zatwierdzenie wiadomości — PIN'))) return; try { const r = await connect.approve(d.id, { authorized: true }); toast(r.done); app.renderTab(); } catch (e) { toast(e.message); } } }, 'Zatwierdź (PIN)') : null))) : null; })(),
        id === 'gmail' && st.status === 'połączone' ? (() => { const to = h('input', { placeholder: 'Do (adres e-mail)' }), su = h('input', { placeholder: 'Temat' }), bo = h('textarea', { placeholder: 'Treść', style: 'min-height:50px' });
          return h('details', {}, h('summary', {}, 'Przygotuj wiadomość (szkic do zatwierdzenia)'), to, su, bo, h('button', { class: 'primary', style: 'margin-top:4px', onclick: async () => { try { await connect.prepare(id, { to: to.value, subject: su.value, body: bo.value }); toast('Szkic czeka na Twoje zatwierdzenie.'); app.renderTab(); } catch (e) { toast(e.message); } } }, 'Przygotuj szkic')); })() : null,
        h('details', {}, h('summary', {}, 'Dziennik operacji'), connect.opsLog(id).slice(0, 12).map((o) => h('div', { class: 'muted' }, `${fmtDate(o.created_at)} · ${o.kind} · ${o.status}`))), out));
    }
  };
}

export function renderSales(app) {
  return (m) => {
    const projects = store.all('projects').filter((p) => p.status !== 'archiwum');
    const st = app.ui.sales || (app.ui.sales = { pid: projects[0]?.id || null, tab: 'lejek' });
    if (!projects.length) { m.append(h('h2', {}, 'Cykl sprzedaży'), h('div', { class: 'muted' }, 'Najpierw utwórz przestrzeń biznesową (firmę/projekt) w „Mój biznes”.'), h('button', { onclick: () => app.go('business') }, 'Mój biznes →')); return; }
    if (!projects.some((p) => p.id === st.pid)) st.pid = projects[0].id;
    const pid = st.pid; const sum = sales.summary(pid); const deals = sales.inSpace('deals', pid);
    const tabs = h('div', { class: 'seg', style: 'flex-wrap:wrap;margin:6px 0' }, [['lejek', 'Lejek'], ['dostawcy', 'Dostawcy'], ['produkty', 'Produkty i aktywa'], ['zapotrzebowania', 'Zapotrzebowania'], ['dopasowania', 'Dopasowania']].map(([k, l]) => h('button', { class: st.tab === k ? 'on' : '', onclick: () => { st.tab = k; app.renderTab(); } }, l)));
    const inp = (ph) => h('input', { placeholder: ph });
    m.append(h('h2', {}, 'Cykl sprzedaży'), h('div', { class: 'muted' }, 'Lead → zapytanie → kwalifikacja → oferta → negocjacje → zamówienie → umowa → realizacja → faktura → płatność. Każda firma ma osobną przestrzeń — dane nie przechodzą między nimi. Marże i koszty zakupu są poufne.'),
      h('div', { class: 'muted', style: 'margin-top:6px' }, 'Przestrzeń biznesowa'), h('select', { onchange: (e) => { st.pid = e.target.value; app.renderTab(); } }, projects.map((p) => h('option', { value: p.id, ...(p.id === pid ? { selected: true } : {}) }, p.name))),
      sec('Wynagrodzenie (prowizje) wg stanu', h('div', { class: 'bm-stats' }, sales.COMP.map((c) => h('span', {}, `${c}: ${sum.comp[c].toFixed(2)}`))), sum.due.length ? h('div', { class: 'muted' }, `Terminy płatności: ${sum.due.map((d) => `${d.title} ${String(d.due).slice(0, 10)}${d.overdue ? ' (PO TERMINIE)' : ''}`).join(' · ')}`) : null), tabs);
    if (st.tab === 'lejek') {
      const t = inp('Transakcja, np. „EYFEL — 2 palety dla Netto”'), cl = inp('Klient'), val = inp('Wartość'), com = inp('Prowizja, np. 5% albo 300'), cost = inp('Koszt zakupu (poufne)'), due = h('input', { type: 'date' });
      m.append(sec('➕ Nowa transakcja', t, cl, h('div', { class: 'row' }, val, com), cost, h('div', { class: 'muted' }, 'Termin płatności'), due,
        h('button', { class: 'primary', style: 'margin-top:6px', onclick: async () => { try { const c = String(com.value).trim(); await sales.createDeal(pid, { title: t.value, client: cl.value, value: val.value, commission: c ? { type: c.endsWith('%') ? '%' : 'kwota', value: parseFloat(c) } : null, cost: cost.value ? Number(cost.value) : null, payment_due: due.value || null }); app.renderTab(); } catch (e) { toast(e.message); } } }, 'Dodaj')),
        sales.STAGES.map((s) => { const ds = deals.filter((d) => d.stage === s); return ds.length ? sec(`${sales.STAGE_LABEL[s]} (${ds.length})`, ds.map((d) => { const i = sales.STAGES.indexOf(d.stage); return h('div', { class: 'list-item', 'data-deal': d.id }, h('div', {}, `${d.title}${d.client ? ` — ${d.client}` : ''}`),
          h('div', { class: 'muted' }, `${d.value} ${d.currency} · prowizja ${sales.commissionOf(d).toFixed(2)} · wynagrodzenie: ${d.compensation}${d.payment_due ? ` · płatność do ${d.payment_due}` : ''}${d.cost != null ? ` · marża: poufne` : ''} · historia: ${(d.history || []).length} zmian`),
          h('div', { class: 'row', style: 'flex-wrap:wrap' }, i > 0 ? h('button', { class: 'shrink', onclick: async () => { await sales.moveDeal(pid, d.id, sales.STAGES[i - 1]); app.renderTab(); } }, `← ${sales.STAGE_LABEL[sales.STAGES[i - 1]]}`) : null, i < sales.STAGES.length - 1 ? h('button', { class: 'shrink primary', onclick: async () => { await sales.moveDeal(pid, d.id, sales.STAGES[i + 1]); app.renderTab(); } }, `${sales.STAGE_LABEL[sales.STAGES[i + 1]]} →`) : null)); })) : null; }));
    }
    if (st.tab === 'dostawcy') { const n = inp('Dostawca'), k = inp('Kraj'), w = inp('Warunki (poufne)'); m.append(sec('Rejestr dostawców', sales.inSpace('partners', pid).map((p) => h('div', { class: 'list-item' }, h('div', {}, p.name), h('div', { class: 'muted' }, `${p.country || ''} · warunki: poufne`))), n, k, w, h('button', { class: 'primary', onclick: async () => { await sales.addPartner(pid, { name: n.value, country: k.value, terms: w.value }); app.renderTab(); } }, 'Dodaj dostawcę'))); }
    if (st.tab === 'produkty') { const n = inp('Produkt / aktywo'), s = inp('Stan (szt.)'), p = inp('Cena sprzedaży'), c = inp('Koszt (poufne)'); m.append(sec('Rejestr produktów i aktywów', sales.inSpace('assets', pid).map((a) => h('div', { class: 'list-item' }, h('div', {}, a.name), h('div', { class: 'muted' }, `stan ${a.stock ?? '—'} · cena ${a.price}${a.cost != null ? ' · koszt: poufne' : ''}`))), n, h('div', { class: 'row' }, s, p), c, h('button', { class: 'primary', onclick: async () => { await sales.addAsset(pid, { name: n.value, stock: s.value || null, price: p.value, cost: c.value || null }); app.renderTab(); } }, 'Dodaj'))); }
    if (st.tab === 'zapotrzebowania') { const b = inp('Kupujący'), n = inp('Czego szuka'), q = inp('Ilość'), bu = inp('Budżet'); m.append(sec('Zapotrzebowania', sales.inSpace('demands', pid).map((d) => h('div', { class: 'list-item' }, h('div', {}, `${d.buyer}: ${d.product || d.need}`), h('div', { class: 'muted' }, `ilość ${d.qty} · budżet ${d.budget} · ${d.status}`))), b, n, h('div', { class: 'row' }, q, bu), h('button', { class: 'primary', onclick: async () => { await sales.addDemand(pid, { buyer: b.value, product: n.value, qty: q.value, budget: bu.value }); app.renderTab(); } }, 'Dodaj'))); }
    if (st.tab === 'dopasowania') { const ms = sales.matches(pid); m.append(sec(`Dopasowania handlowe (${ms.length})`, ms.length ? ms.map((x) => h('div', { class: 'list-item' }, h('div', {}, `${x.buyer} ↔ ${x.product}`), h('div', { class: 'muted' }, `zgodność ${x.score}% · ${x.why}`))) : h('div', { class: 'muted' }, 'Brak dopasowań w tej przestrzeni.'))); }
  };
}
