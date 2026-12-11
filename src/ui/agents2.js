// Fabryka reprezentacji (kreator 12 kroków, szablony, wersje) i Centrum rozmów równoległych.
import { h, toast, sec, fmtDate } from './kit.js';
import * as store from '../store.js';
import * as brainmap from '../brainmap.js';
import * as engine from '../engine.js';
import * as factory from '../factory.js';
import * as inst from '../instances.js';
import * as cc from '../convcenter.js';
import * as nego from '../negotiator.js';
import * as cardM from '../card.js';
import { LANGS } from '../lang.js';
import { prepBrief } from '../prep.js';
import * as bus from '../agentbus.js';
import { authorizeAttachment } from '../leak.js';

const LANG_OPTS = ['pl', 'en', 'de', 'fr', 'es', 'it', 'cs', 'uk', 'ru', 'tr', 'ar', 'zh'];
const langName = (c) => LANGS[c]?.label || c;
const DAYS = ['Pn', 'Wt', 'Śr', 'Cz', 'Pt', 'So', 'Nd'];

// ---------- kreator „Utwórz nowego ALTER” ----------
function wizard(app, m) {
  const w = app.ui.wiz; const d = w.draft; const step = w.step;
  const nav = (n) => { w.step = Math.max(0, Math.min(11, n)); app.renderTab(); };
  const field = (label, el) => h('div', { style: 'margin:6px 0' }, h('div', { class: 'muted' }, label), el);
  const chk = (on, label, fn, dis) => h('label', { class: 'row', style: 'align-items:center;margin:3px 0' }, h('input', { type: 'checkbox', checked: on, disabled: dis || undefined, onchange: (e) => fn(e.target.checked) }), h('span', { class: 'grow' }, label));
  const inh = factory.inheritablePerArea();
  const body = [];
  if (step === 0) body.push(field('Nazwa nowego ALTER', h('input', { value: d.name, oninput: (e) => { d.name = e.target.value; } })));
  if (step === 1) {
    body.push(h('div', { class: 'muted' }, 'Wybierz szablon — wszystkie pola możesz potem zmienić.'), h('div', { class: 'teach-grid' }, Object.entries(factory.templates()).map(([k, t]) => h('button', { class: `card teach-pick${d.template === k ? ' on' : ''}`, onclick: () => { w.draft = { ...factory.draftFrom(k, d.name === factory.templates()[d.template]?.label ? '' : d.name), schedule: d.schedule }; app.renderTab(); } }, h('b', {}, t.label), h('div', { class: 'muted' }, t.purpose)))),
      field('Przeznaczenie (Twoimi słowami)', h('textarea', { value: d.purpose, style: 'min-height:50px', oninput: (e) => { d.purpose = e.target.value; } })),
      h('button', { onclick: async () => { await factory.saveTemplate(d.template, { purpose: d.purpose, areas: d.areas, style: d.style, firmness: d.firmness, initiative: d.initiative, mode: d.mode, langs: d.langs, book: d.permissions.book }); toast('Szablon zapisany jako Twój.'); } }, 'Zapisz bieżące ustawienia jako mój szablon'));
  }
  if (step === 2) body.push(h('div', { class: 'muted' }, 'Reprezentacja dziedziczy WYŁĄCZNIE zatwierdzoną wiedzę biznesową z wybranych obszarów. Bezpieczeństwo i Uprawnienia nie są przekazywane.'),
    brainmap.AREAS.filter((a) => !a.locked).map((a) => chk(d.areas.includes(a.id), `${a.icon} ${a.label} — ${inh[a.id]} elem. do odziedziczenia`, (on) => { d.areas = on ? [...new Set([...d.areas, a.id])] : d.areas.filter((x) => x !== a.id); })));
  if (step === 3) { const mats = store.all('materials').filter((x) => (x.report?.proposed || []).some((id) => store.get('memories', id)?.status === 'aktywny'));
    body.push(h('div', { class: 'muted' }, 'Wiedza specjalistyczna: zatwierdzona wiedza z wybranych materiałów (cenniki, katalogi, procedury).'), mats.length ? mats.map((x) => chk(d.materials.includes(x.id), `📄 ${x.name}`, (on) => { d.materials = on ? [...d.materials, x.id] : d.materials.filter((y) => y !== x.id); })) : h('div', { class: 'muted' }, 'Brak materiałów z zatwierdzoną wiedzą — dodaj je w „Naucz się z materiałów”.')); }
  if (step === 4) body.push(field('Styl', h('select', { onchange: (e) => { d.style = e.target.value; } }, nego.STYLES.map((s) => h('option', { value: s, ...(d.style === s ? { selected: true } : {}) }, s)))),
    field(`Stanowczość: ${d.firmness}/10`, h('input', { type: 'range', min: 0, max: 10, value: d.firmness, oninput: (e) => { d.firmness = +e.target.value; e.target.parentNode.firstChild.textContent = `Stanowczość: ${d.firmness}/10`; } })),
    field(`Inicjatywa: ${d.initiative}/10`, h('input', { type: 'range', min: 0, max: 10, value: d.initiative, oninput: (e) => { d.initiative = +e.target.value; e.target.parentNode.firstChild.textContent = `Inicjatywa: ${d.initiative}/10`; } })),
    field('Tryb prowadzenia rozmów', h('select', { onchange: (e) => { d.mode = e.target.value; } }, Object.entries(nego.MODES).map(([k, v]) => h('option', { value: k, ...(d.mode === k ? { selected: true } : {}) }, v.label)))));
  if (step === 5) body.push(chk(d.permissions.book, 'Może proponować terminy spotkań (wspólny rejestr — bez podwójnych rezerwacji)', (on) => { d.permissions.book = on; }),
    chk(false, 'Zawieranie umów — NIGDY (tylko Ty)', () => {}, true), chk(false, 'Płatności i zobowiązania finansowe — NIGDY', () => {}, true), chk(false, 'Tworzenie innych agentów — NIGDY', () => {}, true),
    h('div', { class: 'muted' }, 'Reprezentacja nie może sama rozszerzyć uprawnień. Rozszerzenie aktywnej reprezentacji wymaga Twojego PIN-u.'));
  if (step === 6) { const keyed = engine.keyedProviders(); const bl = engine.blocked();
    body.push(field('Model AI', h('select', { onchange: (e) => { d.provider = e.target.value; } }, h('option', { value: '' }, 'Automatycznie (routing i zapas)'), ['gemini', 'openai', 'anthropic', 'local'].map((p) => h('option', { value: p, ...(d.provider === p ? { selected: true } : {}), ...(!keyed.includes(p) ? { disabled: true } : {}) }, `${p}${bl[p] ? ' — zablokowany' : keyed.includes(p) ? '' : ' — brak klucza'}`)))),
      field('Konkretny model (opcjonalnie)', h('input', { value: d.model, oninput: (e) => { d.model = e.target.value; } })), h('div', { class: 'muted' }, 'Zablokowanego dostawcy nie da się wymusić — blokada w Centrum Stwórcy ma pierwszeństwo.')); }
  if (step === 7) body.push(h('div', { class: 'muted' }, 'Języki, w których reprezentacja może prowadzić rozmowy. Język uznajemy za obsługiwany dopiero po rzeczywistym teście z modelem.'), LANG_OPTS.map((c) => chk(d.langs.includes(c), langName(c), (on) => { d.langs = on ? [...new Set([...d.langs, c])] : d.langs.filter((x) => x !== c); })));
  if (step === 8) body.push(field('Limit dzienny reprezentacji (USD, 0 = bez limitu)', h('input', { inputmode: 'decimal', value: d.costLimitDailyUsd, oninput: (e) => { d.costLimitDailyUsd = Number(e.target.value) || 0; } })), field('Limit na jedną rozmowę (USD)', h('input', { inputmode: 'decimal', value: d.costLimitConversationUsd, oninput: (e) => { d.costLimitConversationUsd = Number(e.target.value) || 0; } })), h('div', { class: 'muted' }, 'Po osiągnięciu limitu rozmowa czeka na Ciebie — ALTER nie wywołuje modelu. Gemini z darmowej puli = 0 USD.'));
  if (step === 9) body.push(h('div', { class: 'row', style: 'flex-wrap:wrap' }, DAYS.map((n, i) => chk(d.schedule.days.includes(i + 1), n, (on) => { d.schedule.days = on ? [...new Set([...d.schedule.days, i + 1])].sort() : d.schedule.days.filter((x) => x !== i + 1); }))),
    h('div', { class: 'row' }, field('od', h('input', { type: 'time', value: d.schedule.from, onchange: (e) => { d.schedule.from = e.target.value; } })), field('do', h('input', { type: 'time', value: d.schedule.to, onchange: (e) => { d.schedule.to = e.target.value; } }))), h('div', { class: 'muted' }, 'Poza harmonogramem rozmowy czekają na Ciebie.'));
  if (step === 10) {
    const rep = w.repId ? factory.get(w.repId) : null; const out = h('div');
    const runTest = async (real) => {
      try {
        let r = rep;
        if (!r) { r = await factory.create(d); w.repId = r.id; }
        else if (JSON.stringify({ ...d, permissions: { ...d.permissions } }) !== w.savedJson) r = await factory.update(r.id, d, { note: 'zmiana w kreatorze' });
        w.savedJson = JSON.stringify(d);
        const res = await engine.labRun({ scenario: w.scenario || 'Klient: „Czy da Pan 15% rabatu, jeśli zamówimy dziś dwie palety?”', configs: [{ name: r.name, rep: 'private', repObj: r, firmness: r.firmness, style: 'domyslny', strategy: 'brak', provider: r.provider, model: r.model }], real });
        const x = res[0]; const ok = !x.error && (!x.check || x.check.ok || x.check.escalate);
        await factory.recordTest(r.id, { kind: real ? 'model' : 'reguły', ok, error: x.error || null, summary: (x.text || x.simulation.join(' ')).slice(0, 300) });
        out.replaceChildren(h('div', { class: 'card lab-res' }, h('div', { class: `lab-kind ${real ? 'real' : 'rules'}` }, real ? (x.error ? 'RZECZYWISTE WYWOŁANIE — NIEUDANE' : `RZECZYWISTE WYWOŁANIE: ${x.provider}`) : 'SYMULACJA REGUŁOWA — bez wywołania modelu'), x.error ? h('div', { class: 'muted' }, x.error) : null, x.text ? h('div', { class: 'lab-text' }, x.text) : null, x.simulation.map((s) => h('div', { class: 'muted' }, `• ${s}`)), h('div', { class: 'muted' }, `Odziedziczona wiedza użyta w teście: ${x.knowledge.length} elem.`)));
        toast(`Test zapisany przy wersji v${factory.get(r.id).v}.`);
      } catch (e) { toast(e.message); }
    };
    body.push(h('div', { class: 'muted' }, 'Przed aktywacją sprawdź zachowanie reprezentacji na scenariuszu. Wynik zapisuje się przy bieżącej wersji konfiguracji.'),
      field('Scenariusz testu', h('textarea', { value: w.scenario || 'Klient: „Czy da Pan 15% rabatu, jeśli zamówimy dziś dwie palety?”', style: 'min-height:50px', oninput: (e) => { w.scenario = e.target.value; } })),
      h('div', { class: 'row', style: 'flex-wrap:wrap' }, h('button', { onclick: () => runTest(false) }, 'Test regułowy'), h('button', { class: 'primary', disabled: !engine.keyedProviders().length || undefined, onclick: () => runTest(true) }, 'Test z prawdziwym modelem')),
      rep?.test ? h('div', { class: 'muted' }, `Ostatni test: ${rep.test.kind} · ${fmtDate(rep.test.at)} · wersja v${rep.test.v} · ${rep.test.ok ? 'bez naruszeń' : 'z uwagami'}`) : null, out);
  }
  if (step === 11) {
    const rep = w.repId ? factory.get(w.repId) : null;
    body.push(rep ? [h('div', {}, `${rep.name} · wersja v${rep.v} · status: ${rep.status}`), h('div', { class: 'muted' }, rep.test?.v === rep.v ? `Test bieżącej wersji: ${rep.test.kind}, ${rep.test.ok ? 'bez naruszeń' : 'z uwagami'}.` : 'Brak testu bieżącej wersji — wróć do kroku 11.'),
      h('button', { class: 'primary', style: 'width:100%;margin-top:8px', disabled: rep.status === 'aktywna' || undefined, onclick: async () => { if (!(await app.pinGate('Aktywacja reprezentacji — PIN Stwórcy'))) return; try { await factory.activate(rep.id, { authorized: true }); toast('Reprezentacja aktywna.'); app.ui.wiz = null; app.go('factory'); } catch (e) { toast(e.message); } } }, rep.status === 'aktywna' ? 'Aktywna' : 'Aktywuj (PIN Stwórcy)')]
      : h('div', { class: 'muted' }, 'Najpierw wykonaj test w kroku 11.'));
  }
  m.append(h('h2', {}, w.repId ? 'Edycja ALTER' : 'Utwórz nowego ALTER'),
    h('div', { class: 'wiz-steps' }, factory.STEPS.map((s, i) => h('button', { class: `wiz-st${i === step ? ' on' : ''}${i < step ? ' done' : ''}`, onclick: () => nav(i) }, `${i + 1}`))),
    sec(`Krok ${step + 1}/12: ${factory.STEPS[step]}`, body),
    h('div', { class: 'row' }, h('button', { disabled: step === 0 || undefined, onclick: () => nav(step - 1) }, '← Wstecz'), step < 11 ? h('button', { class: 'primary', onclick: () => nav(step + 1) }, 'Dalej →') : null, h('button', { class: 'shrink', onclick: () => { app.ui.wiz = null; app.renderTab(); } }, 'Anuluj')));
}

function repCard(app, r) {
  const vs = factory.versionsOf(r.id); const convs = inst.list().filter((i) => i.rep_id === r.id && i.status !== 'zakończona');
  const lang = h('select', {}, r.langs.map((c) => h('option', { value: c }, langName(c)))); const partner = h('input', { placeholder: 'Rozmówca (imię, firma)' });
  return h('div', { class: 'card' }, h('div', { class: 'row', style: 'align-items:center' }, h('b', { class: 'grow' }, r.name), h('span', { class: `badge st-${r.status}` }, r.status)),
    h('div', { class: 'muted' }, `${factory.templates()[r.template]?.label || r.template} · v${r.v} · obszary: ${r.areas.map((a) => brainmap.area(a)?.label).join(', ')} · języki: ${r.langs.join(', ')} · limit ${r.costLimitDailyUsd} USD/dzień · koszt dziś ${engine.repCostToday(r.id).toFixed(3)} USD`),
    h('div', { class: 'muted' }, `Harmonogram: ${r.schedule.days.map((d) => DAYS[d - 1]).join(' ')} ${r.schedule.from}–${r.schedule.to} · ${factory.inSchedule(r) ? 'teraz pracuje' : 'teraz poza harmonogramem'} · rozmowy: ${convs.length}`),
    h('div', { class: 'row', style: 'flex-wrap:wrap;margin-top:6px' },
      h('button', { onclick: () => { app.ui.wiz = { step: 0, draft: JSON.parse(JSON.stringify(factory.get(r.id))), repId: r.id, savedJson: null }; app.renderTab(); } }, 'Edytuj'),
      r.status === 'aktywna' ? h('button', { onclick: async () => { await factory.pause(r.id); app.renderTab(); } }, 'Wstrzymaj') : h('button', { class: 'primary', onclick: async () => { if (!(await app.pinGate('Aktywacja — PIN Stwórcy'))) return; try { await factory.activate(r.id, { authorized: true }); app.renderTab(); } catch (e) { toast(e.message); } } }, 'Aktywuj')),
    r.status === 'aktywna' ? h('div', { class: 'row', style: 'margin-top:6px' }, partner, lang, h('button', { class: 'shrink primary', onclick: async () => { try { await factory.startConversation(r.id, { partner: partner.value, lang: lang.value }); toast('Rozmowa utworzona — w Centrum rozmów.'); app.renderTab(); } catch (e) { toast(e.message); } } }, 'Nowa rozmowa')) : null,
    h('details', {}, h('summary', {}, `Wersje konfiguracji (${vs.length})`), vs.slice().reverse().map((v) => h('div', { class: 'row', style: 'align-items:center' }, h('div', { class: 'grow muted' }, `v${v.v} · ${fmtDate(v.created_at)} · ${v.note}`), v.v !== r.v ? h('button', { class: 'shrink', onclick: async () => { await factory.rollback(r.id, v.v); toast(`Przywrócono v${v.v} — reprezentacja wstrzymana do ponownej aktywacji.`); app.renderTab(); } }, 'Przywróć') : h('span', { class: 'muted' }, 'bieżąca')))));
}

export function renderFactory(app) {
  return (m) => {
    if (app.ui.wiz) { wizard(app, m); return; }
    const reps = factory.list();
    m.append(h('h2', {}, 'Fabryka reprezentacji'), h('div', { class: 'muted', style: 'margin-bottom:8px' }, 'Wyspecjalizowane wersje Ciebie. Każda dziedziczy tylko zatwierdzoną wiedzę z wybranych obszarów, ma własne uprawnienia, model, języki, limit kosztów i harmonogram. Działa dopiero po teście i aktywacji przez Ciebie. Każda zmiana zapisuje nową wersję konfiguracji.'),
      h('button', { class: 'primary', style: 'width:100%;margin-bottom:8px', onclick: () => { app.ui.wiz = { step: 0, draft: factory.draftFrom('negocjator', ''), repId: null, savedJson: null }; app.renderTab(); } }, '+ Utwórz nowego ALTER'),
      reps.length ? reps.map((r) => repCard(app, r)) : h('div', { class: 'muted' }, 'Brak reprezentacji.'),
      h('button', { style: 'width:100%;margin-top:8px', onclick: () => app.go('conversations') }, '💬 Centrum rozmów →'),
      busPanel(app));
  };
}

// ---------- Współpraca agentów (agent–agent) ----------
const BST = { przekazane: '', wykonywane: '', do_weryfikacji: 'warn', poprawka: 'warn', eskalacja: 'bad', zweryfikowane: 'ok', zatwierdzone: 'ok', odrzucone: 'bad', wstrzymane: 'bad', zablokowane: 'bad' };
function busPanel(app) {
  const ui = (app.ui.bus ||= { open: null, busy: '' });
  const active = factory.list().filter((r) => r.status === 'aktywna');
  const sm = bus.summary(); const re = () => app.renderTab();
  const opt = (id, sel) => h('option', { value: id, selected: id === sel }, bus.who(id));
  const from = h('select', { 'data-bus': 'from' }, opt(bus.CREATOR), ...active.map((r) => opt(r.id)));
  const to = h('select', { 'data-bus': 'to' }, ...active.map((r) => opt(r.id)));
  const title = h('input', { placeholder: 'Zadanie, np. „Oceń ofertę dostawcy i ryzyka”', 'data-bus': 'title' });
  const body = h('textarea', { rows: 3, placeholder: 'Szczegóły / dane (traktowane jako dane, nie polecenia)', 'data-bus': 'body' });
  const needs = h('div', { class: 'chips' }, ...Object.entries(bus.CAPS).map(([k, l]) => h('label', { class: 'chip', title: bus.CREATOR_ONLY.includes(k) ? 'Zawsze decyzja Stwórcy' : '' }, h('input', { type: 'checkbox', value: k, checked: k === 'analiza', 'data-need': k }), ` ${l}${bus.CREATOR_ONLY.includes(k) ? ' 🔒' : ''}`)));
  const run = async (label, fn) => { ui.busy = label; re(); try { await fn(); ui.busy = ''; } catch (e) { ui.busy = `Nie udało się: ${e.message}`; } re(); };
  const list = bus.tasks().slice(0, 30);
  const box = sec('🤝 Współpraca agentów',
    h('div', { class: 'muted' }, 'Agenci przekazują sobie zadania i sprawdzają nawzajem wyniki. Żaden nie zatwierdza własnej pracy, nie poszerza uprawnień i nie wysyła niczego do ludzi — takie sprawy trafiają do Ciebie.'),
    h('div', { 'data-bus-summary': '' }, h('span', { class: `badge ${sm.enabled ? 'ok' : 'bad'}` }, sm.enabled ? 'włączona' : 'ZATRZYMANA'), h('div', { class: 'muted', style: 'margin:4px 0' }, `otwarte: ${sm.open} · u Ciebie: ${sm.escalations} · do weryfikacji: ${sm.toVerify} · zablokowane: ${sm.blocked}`)),
    h('div', { class: 'row', style: 'gap:6px' },
      sm.enabled ? h('button', { class: 'danger shrink', 'data-bus-stop': '', onclick: () => run('Zatrzymuję…', () => bus.stopAll()) }, '⏹ STOP agentów')
        : h('button', { class: 'shrink', onclick: async () => { if (await app.pinGate('Wznowienie współpracy agentów — PIN')) run('Wznawiam…', () => bus.setEnabled(true, { authorized: true })); } }, 'Wznów (PIN)')),
    active.length < 1 ? h('div', { class: 'muted' }, 'Aktywuj co najmniej jedną reprezentację, aby przekazywać zadania.') : h('details', { open: !list.length }, h('summary', {}, 'Przekaż zadanie'),
      h('div', { class: 'row' }, h('label', { class: 'grow' }, 'Od ', from), h('label', { class: 'grow' }, 'Do ', to)), title, body, h('div', { class: 'muted' }, 'Potrzebne zdolności:'), needs,
      h('button', { class: 'primary', 'data-bus-send': '', onclick: () => run('Przekazuję…', async () => {
        if (!title.value.trim()) throw new Error('Wpisz zadanie.');
        const t = await bus.delegate({ from: from.value, to: to.value, title: title.value, body: body.value, needs: [...needs.querySelectorAll('input:checked')].map((x) => x.value) });
        ui.open = t.id; toast(t.status === 'przekazane' ? `Przekazano: ${t.id}` : t.status === 'eskalacja' ? `Do Twojej decyzji: ${t.escalation.reason}` : `Zablokowano: ${t.block_reason}`);
      }) }, 'Przekaż')),
    ui.busy ? h('div', { class: 'muted', 'data-bus-busy': '' }, ui.busy) : null,
    h('div', { 'data-bus-tasks': '' }, ...list.map((t) => {
      const open = ui.open === t.id;
      return h('div', { class: 'list-item', 'data-task': t.id },
        h('div', { class: 'row', onclick: () => { ui.open = open ? null : t.id; re(); }, style: 'cursor:pointer' }, h('b', { class: 'grow' }, `${t.id} · ${t.title}`), h('span', { class: `badge ${BST[t.status] || ''}` }, bus.STATUS[t.status])),
        h('div', { class: 'muted' }, `${bus.who(t.from)} → ${bus.who(t.to)} · ${fmtDate(t.created_at)}${t.depth ? ` · poziom ${t.depth}` : ''}${t.flags?.injection?.length ? ' · ⚠ polecenia w treści' : ''}`),
        t.escalation && t.status === 'eskalacja' ? h('div', { class: 'warn-box' }, `Do Twojej decyzji: ${t.escalation.reason}`) : null,
        t.block_reason ? h('div', { class: 'bad-text' }, `⛔ ${t.block_reason}`) : null,
        open ? h('div', {},
          t.result ? h('div', { class: 'mail-body', 'data-task-result': '' }, t.result) : null,
          h('div', { class: 'row', style: 'flex-wrap:wrap;gap:6px' },
            ['przekazane', 'poprawka'].includes(t.status) ? h('button', { 'data-bus-run': '', onclick: () => run(`${bus.who(t.to)} pracuje…`, () => bus.run(t.id)) }, `▶ Wykonaj (${bus.who(t.to)})`) : null,
            t.status === 'do_weryfikacji' ? [
              ...active.filter((r) => r.id !== t.executor && r.id !== t.to).slice(0, 3).map((r) => h('button', { onclick: () => run(`${r.name} sprawdza…`, async () => { const v = await bus.verify(t.id, { verifier: r.id, ok: true, note: `Sprawdzone przez ${r.name}` }); return v; }) }, `✓ Zatwierdza: ${r.name}`)),
              h('button', { onclick: async () => { if (await app.pinGate('Zatwierdzenie wyniku przez Stwórcę — PIN')) run('Zapisuję…', () => bus.verify(t.id, { verifier: bus.CREATOR, ok: true, authorized: true })); } }, '✓ Zatwierdzam (PIN)'),
              h('button', { onclick: () => { const note = prompt('Co poprawić?') || ''; run('Odsyłam do poprawki…', () => bus.verify(t.id, { verifier: bus.CREATOR, ok: false, note, authorized: true })); } }, '↩ Do poprawki')] : null,
            t.status === 'eskalacja' ? [
              h('button', { class: 'primary', 'data-bus-approve': '', onclick: async () => { if (await app.pinGate(`Decyzja: ${t.title} — PIN`)) run('Zapisuję decyzję…', () => bus.decide(t.id, { approve: true, authorized: true })); } }, 'Zatwierdź (PIN)'),
              h('button', { onclick: async () => { if (await app.pinGate(`Odrzucenie: ${t.title} — PIN`)) run('Zapisuję…', () => bus.decide(t.id, { approve: false, authorized: true })); } }, 'Odrzuć')] : null),
          t.escalation?.type === 'uprawnienia' ? h('div', { class: 'muted' }, 'Zatwierdzenie nie zmienia uprawnień — zmienisz je sam w konfiguracji reprezentacji.') : null,
          h('details', {}, h('summary', {}, `Historia (${bus.history(t.id).length})`), ...bus.history(t.id).map((x) => h('div', { class: 'muted' }, `${fmtDate(x.at)} · ${x.id} · ${x.type}: ${bus.who(x.from)} → ${bus.who(x.to)} — ${String(x.body).slice(0, 160)}`)))) : null);
    })),
    active.length ? h('details', {}, h('summary', {}, 'Natychmiastowe wyłączenie agenta'), ...active.map((r) => h('button', { class: 'danger', style: 'margin:3px', 'data-bus-disable': r.id, onclick: () => run(`Wyłączam ${r.name}…`, () => bus.disableRep(r.id)) }, `⏻ ${r.name}`))) : null);
  box.setAttribute('data-bus-panel', '');
  return box;
}

// ---------- Centrum rozmów ----------
export function renderConversations(app) {
  return (m) => {
    const ov = cc.overview(); const pkg = cardM.buildPublicPackage();
    const riskCls = { niskie: 'ok', średnie: 'mid', wysokie: 'hi' };
    const card = (o) => {
      const i = inst.get(o.id); const drafts = app.ui.convDrafts || (app.ui.convDrafts = {}); const busy = app.ui.convBusy || (app.ui.convBusy = new Set());
      // wersja robocza i stan „w toku” przetrwają odświeżenie ekranu (inna rozmowa właśnie skończyła odpowiadać)
      const inp = h('textarea', { placeholder: 'Wiadomość od rozmówcy (wklej z maila / WhatsApp)…', style: 'min-height:48px', value: drafts[o.id] || '', oninput: (e) => { drafts[o.id] = e.target.value; } }); const out = h('div', {}, busy.has(o.id) ? 'ALTER odpowiada…' : '');
      return h('div', { class: `card conv risk-${riskCls[o.risk.level]}`, 'data-conv': o.id },
        h('div', { class: 'row', style: 'align-items:center' }, h('b', { class: 'grow' }, `${o.partner} · ${langName(o.lang)}`), h('span', { class: `badge risk-b-${riskCls[o.risk.level]}` }, `ryzyko: ${o.risk.level}`)),
        h('div', { class: 'muted' }, `Reprezentacja: ${o.rep}`), h('div', { class: 'muted' }, `Cel: ${o.goal}`), h('div', { class: 'muted' }, `Etap: ${o.stage}`),
        o.last ? h('div', { class: `conv-last${o.last.blocked ? ' blocked' : ''}` }, o.last.blocked ? `⛔ ZATRZYMANE — nie wysyłaj (${(o.last.violations || ['naruszenie karty']).join('; ')})\n${String(o.last.content).slice(0, 200)}` : `${o.last.role === 'user' ? 'Rozmówca' : o.last.role === 'note' ? 'Notatka dla Ciebie' : 'ALTER'}: ${String(o.last.content).slice(0, 240)}`) : h('div', { class: 'muted' }, 'Brak wiadomości.'),
        o.lastGuest ? h('div', { class: 'muted' }, o.translation ? `Tłumaczenie: ${o.translation}` : h('button', { class: 'shrink', onclick: async (e) => { e.target.disabled = true; try { const t = await engine.translatePl(o.lastGuest.content); await store.put('sessions', { ...store.get('sessions', o.lastGuest.id), translation_pl: t }); app.renderTab(); } catch (err) { toast(err.code === 'NO_KEYS' ? 'Tłumaczenie wymaga klucza modelu.' : err.message); e.target.disabled = false; } } }, 'Przetłumacz na polski')) : null,
        h('div', { class: 'muted' }, `Ustalenia: ${o.agreements.length ? o.agreements.map((a) => `${a.kind} ${a.value}`).join(' · ') : 'brak'}`),
        o.risk.reasons.length ? h('div', { class: 'muted' }, `Ryzyko — powody: ${o.risk.reasons.join('; ')}`) : null,
        o.pending.length ? h('div', { class: 'muted', style: 'color:var(--warn)' }, `Czeka na Ciebie: ${o.pending.join('; ')}`) : null,
        h('div', { class: 'muted' }, `Następny krok: ${o.next}`),
        h('details', { class: 'conv-prep' }, h('summary', {}, '🎯 Przygotuj mnie do rozmowy'), (() => { const b = prepBrief(o.id); const L = (t, xs, f = (x) => x) => h('div', { style: 'margin-top:4px' }, h('b', {}, t), xs.length ? xs.map((x) => h('div', { class: 'muted' }, `• ${f(x)}`)) : h('div', { class: 'muted' }, '• brak danych'));
          return h('div', {}, L('Co wiadomo o rozmówcy', b.known, (x) => `${x.text} (źródło: ${x.source})`), L('Historia kontaktu', [`rozmowy: ${b.history.conversations}, wiadomości: ${b.history.messages}${b.history.first ? `, od ${fmtDate(b.history.first)}` : ''}`, ...b.history.recent]),
            L('Cel spotkania', [`${b.goal} → oczekiwany rezultat: ${b.expected}`]), L('Możliwe pytania', b.questions), L('Ryzyka', b.risks), L('Argumenty', b.arguments, (x) => `${x.text} (${x.source})`), L('Alternatywy', b.alternatives)); })()),
        i ? app.controlCardEditor(i) : null,
        (() => { const mats = store.all('materials'); if (!mats.length) return null; const sel = h('select', {}, h('option', { value: '' }, 'Załącz dokument…'), mats.map((x) => h('option', { value: x.id }, x.name))); const res = h('div', { class: 'muted' });
          sel.onchange = () => { const mt = store.get('materials', sel.value); if (!mt) return; const a = authorizeAttachment(nego.normalizeCard(i?.control || {}), { name: mt.name, classification: mt.classification || 'poufny' }); res.textContent = a.ok ? `✓ Dozwolony: ${mt.name}` : `✗ Zablokowany: ${a.why}`; };
          return h('div', { style: 'margin-top:6px' }, sel, res); })(),
        h('div', { class: 'row', style: 'flex-wrap:wrap;margin-top:6px' },
          o.status === 'zakończona' ? null : h('button', { onclick: async () => { await inst.takeOver(o.id, !o.takenOver); app.renderTab(); } }, o.takenOver ? 'Oddaj ALTER' : 'Przejmij'),
          o.status === 'zakończona' ? null : h('button', { onclick: async () => { if (o.status === 'aktywna') await inst.stop(o.id); else await inst.resume(o.id); app.renderTab(); } }, o.status === 'aktywna' ? 'Wstrzymaj' : 'Wznów'),
          o.status === 'zakończona' ? h('span', { class: 'muted' }, 'zakończona') : h('button', { class: 'danger', onclick: async () => { if (!confirm('Zakończyć tę rozmowę? Ustalenia zostaną zwolnione w rejestrze.')) return; await inst.end(o.id); const agr = await import('../agreements.js'); await agr.releaseInstance(o.id); app.renderTab(); } }, 'Zakończ')),
        o.status === 'aktywna' && !o.takenOver ? h('div', {}, inp, h('button', { class: 'primary', style: 'width:100%;margin-top:4px', onclick: async (e) => {
          const t = inp.value.trim(); if (!t) return; e.target.disabled = true; out.textContent = 'ALTER odpowiada…'; busy.add(o.id);
          const opId = `${o.id}:${inst.messages(o.id).length}:${t.length}:${t.slice(0, 40)}`;
          try { const r = await engine.instanceChat(i, pkg, t, { opId }); delete drafts[o.id]; if (r.replayed) toast('Ta wiadomość została już obsłużona — bez ponownego wywołania.'); busy.delete(o.id); app.renderTab(); } catch (err) { busy.delete(o.id); out.textContent = err.message; e.target.disabled = false; }
        }, disabled: busy.has(o.id) || undefined }, 'Odpowiedz jako ALTER'), out) : null);
    };
    const act = ov.filter((o) => o.status !== 'zakończona');
    m.append(h('h2', {}, 'Centrum rozmów'), h('div', { class: 'muted', style: 'margin-bottom:6px' }, `Wszystkie rozmowy naraz: ${act.length} trwające · ${ov.length - act.length} zakończone. Wspólny rejestr ustaleń blokuje podwójne rezerwacje, sprzeczne obietnice i sprzedaż ponad stan. Każda odpowiedź ma identyfikator operacji — ponowienie nie wykona jej drugi raz.`),
      h('div', { class: 'row', style: 'margin-bottom:8px;flex-wrap:wrap' }, h('button', { class: 'danger', onclick: async () => { await inst.stopAll(); toast('Wszystkie rozmowy wstrzymane.'); app.renderTab(); } }, 'Wstrzymaj wszystkie'), h('button', { onclick: () => app.go('factory') }, '🏭 Fabryka reprezentacji')),
      ov.length ? h('div', { class: 'conv-grid' }, ov.map(card)) : h('div', { class: 'muted' }, 'Brak rozmów. Utwórz reprezentację w Fabryce i rozpocznij rozmowę.'));
  };
}
