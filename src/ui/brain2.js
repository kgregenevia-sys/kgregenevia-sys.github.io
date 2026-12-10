// ALTER BRAIN 2.0 — ekrany: mapa funkcjonalna (przybliżanie, wybór) i lista, „Rozwijaj mój mózg”,
// Laboratorium mózgu, „Co ALTER już o mnie rozumie?”. Wszystkie liczby pochodzą z danych.
import { h, toast, sec, fmtDate } from './kit.js';
import * as store from '../store.js';
import * as brainmap from '../brainmap.js';
import * as engine from '../engine.js';
import * as lab from '../lab.js';
import { understanding } from '../mirror.js';

const CAT_COLOR = { osoba: '#7c6cf0', relacje: '#2fa58a', wiedza: '#3f7fe6', myslenie: '#d98a2b', ochrona: '#8a8f9e' };
const NS = 'http://www.w3.org/2000/svg';
function s(tag, attrs = {}, ...kids) {
  const el = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) if (v != null && v !== false) { if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v); else el.setAttribute(k, v); }
  for (const c of kids.flat()) if (c != null && c !== false) el.append(c.nodeType ? c : document.createTextNode(String(c)));
  return el;
}
const day = (x) => (x ? fmtDate(x) : 'brak zmian');

// ---------- panel wybranego obszaru (wspólny dla mapy i listy) ----------
function areaPanel(app, id) {
  const a = brainmap.area(id); const st = brainmap.areaStats(id);
  const links = brainmap.areaLinks().filter((l) => l.a === id || l.b === id).slice(0, 4);
  const cons = brainmap.consumersOf(id);
  return h('div', { class: 'card bm-panel' },
    h('div', { class: 'row', style: 'align-items:center' }, h('div', { class: 'shrink', style: 'font-size:26px' }, a.icon), h('div', { class: 'grow' }, h('b', {}, a.label), h('div', { class: 'muted' }, `${brainmap.CATEGORIES[a.cat]}${a.locked ? ' · 🔒 tylko Stwórca' : ''}`))),
    h('div', { style: 'margin:6px 0' }, a.role),
    h('div', { class: 'bm-stats' }, h('span', {}, `✓ ${st.approved} zatwierdzonych`), h('span', {}, `⏳ ${st.pending} oczekuje`), h('span', {}, `↻ ${st.versions} zmian`), h('span', {}, `🕑 ${day(st.last)}`)),
    h('div', { class: 'muted', style: 'margin-top:6px' }, links.length ? `Powiązania: ${links.map((l) => `${brainmap.area(l.a === id ? l.b : l.a).label} (${l.reasons[0]})`).join(' · ')}` : 'Powiązania: brak — pojawią się, gdy wiedza w obszarach będzie się łączyć.'),
    h('div', { class: 'muted' }, cons.length ? `Korzystają: ${cons.map((c) => c.name).join(' · ')}` : 'Na razie nikt nie korzysta — obszar jest pusty.'),
    h('div', { class: 'row', style: 'margin-top:8px;flex-wrap:wrap' },
      h('button', { class: 'primary', onclick: () => { app.ui.area = id; app.go('area'); } }, 'Otwórz obszar'),
      a.locked ? null : h('button', { onclick: () => { app.ui.teachType = brainmap.teachTypeForArea(id); app.go('teach'); } }, 'Rozwijaj'),
      h('button', { onclick: () => { app.ui.labArea = id; app.go('lab'); } }, 'Testuj w laboratorium')));
}

// ---------- mapa funkcjonalna (SVG, przybliżanie i przesuwanie) ----------
function brainMapSvg(app, onSelect) {
  // Telefon (wąski ekran): półkule jedna nad drugą — większe napisy. Szeroki ekran: półkule obok siebie.
  const portrait = (window.innerWidth || 1000) < 640;
  const W0 = portrait ? 640 : 1000, H0 = portrait ? 1040 : 640;
  // Układ pionowy ma własne położenia (bez nakładania się napisów na wąskim ekranie).
  const PORTRAIT = { tozsamosc: [180, 85], osobowosc: [460, 85], wartosci: [320, 175], samodoskonalenie: [170, 265], komunikacja: [470, 265], negocjacje: [320, 355], kreatywnosc: [470, 440],
    wiedza: [180, 590], pamiec: [460, 590], doswiadczenie: [320, 680], rozumowanie: [170, 770], decyzje: [470, 770], planowanie: [320, 860], bezpieczenstwo: [180, 950], uprawnienia: [460, 950] };
  const P = (x, y, id) => (portrait ? (id ? PORTRAIT[id] : [y, x]) : [x, y]);
  const vb = { x: 0, y: 0, w: W0, h: H0 };
  const svg = s('svg', { viewBox: `0 0 ${W0} ${H0}`, class: `bm-svg${portrait ? ' portrait' : ''}`, role: 'img', 'aria-label': 'Mapa 15 obszarów mózgu ALTER' });
  const apply = () => svg.setAttribute('viewBox', `${vb.x} ${vb.y} ${vb.w} ${vb.h}`);
  const zoom = (f, cx = vb.x + vb.w / 2, cy = vb.y + vb.h / 2) => { const nw = Math.max(W0 / 4, Math.min(W0 * 1.4, vb.w * f)); const k = nw / vb.w; vb.x = cx - (cx - vb.x) * k; vb.y = cy - (cy - vb.y) * k; vb.w = nw; vb.h = nw * (H0 / W0); apply(); };
  svg.append(
    portrait ? s('ellipse', { cx: 320, cy: 265, rx: 305, ry: 235, class: 'bm-hemi' }) : s('ellipse', { cx: 255, cy: 320, rx: 235, ry: 290, class: 'bm-hemi' }),
    portrait ? s('ellipse', { cx: 320, cy: 775, rx: 305, ry: 255, class: 'bm-hemi' }) : s('ellipse', { cx: 745, cy: 320, rx: 235, ry: 290, class: 'bm-hemi' }),
    s('text', { x: portrait ? 14 : 255, y: portrait ? 22 : 28, class: 'bm-hemi-t', 'text-anchor': portrait ? 'start' : 'middle' }, 'Ty: osoba, styl, relacje'),
    s('text', { x: portrait ? 14 : 745, y: portrait ? 528 : 28, class: 'bm-hemi-t', 'text-anchor': portrait ? 'start' : 'middle' }, 'Ty: wiedza, decyzje, zasady'));
  const byId = Object.fromEntries(brainmap.AREAS.map((a) => { const [x, y] = P(a.x, a.y, a.id); return [a.id, { ...a, x, y }]; }));
  for (const l of brainmap.areaLinks()) {
    const A = byId[l.a], B = byId[l.b];
    svg.append(s('line', { x1: A.x, y1: A.y, x2: B.x, y2: B.y, class: 'bm-link', 'stroke-width': Math.min(8, 1.5 + l.w * 0.8), 'data-link': `${l.a}|${l.b}` }, s('title', {}, `${A.label} ↔ ${B.label}: ${l.reasons.join('; ')}`)));
  }
  let moved = false;
  for (const a of Object.values(byId)) {
    const st = brainmap.areaStats(a.id); const r = (portrait ? 34 : 30) + Math.min(22, Math.log2(1 + st.approved) * 7);
    const g = s('g', { class: `bm-node${st.approved ? ' has' : ''}`, 'data-area': a.id, tabindex: 0, transform: `translate(${a.x},${a.y})`, onclick: () => { if (!moved) onSelect(a.id); } },
      s('circle', { r, fill: CAT_COLOR[a.cat], 'fill-opacity': st.approved ? 0.9 : 0.35 }),
      s('text', { y: 8, 'text-anchor': 'middle', class: 'bm-ic' }, a.icon),
      s('text', { y: r + 18, 'text-anchor': 'middle', class: 'bm-lbl' }, a.label),
      s('text', { y: r + 34, 'text-anchor': 'middle', class: 'bm-n' }, `${st.approved} elem.`),
      st.pending ? s('g', { transform: `translate(${r * 0.72},${-r * 0.72})` }, s('circle', { r: 13, class: 'bm-badge' }), s('text', { y: 5, 'text-anchor': 'middle', class: 'bm-badge-t' }, st.pending)) : null,
      a.locked ? s('text', { x: -r * 0.8, y: -r * 0.55, class: 'bm-lock' }, '🔒') : null);
    svg.append(g);
  }
  // przesuwanie i przybliżanie palcami / myszą
  const pts = new Map(); let last = null, pinch = 0;
  const toSvg = (e) => { const b = svg.getBoundingClientRect(); return { x: vb.x + ((e.clientX - b.left) / b.width) * vb.w, y: vb.y + ((e.clientY - b.top) / b.height) * vb.h }; };
  svg.addEventListener('pointerdown', (e) => { pts.set(e.pointerId, e); last = e; moved = false; if (pts.size === 2) { const [p, q] = [...pts.values()]; pinch = Math.hypot(p.clientX - q.clientX, p.clientY - q.clientY); } });
  svg.addEventListener('pointermove', (e) => {
    if (!pts.has(e.pointerId)) return; pts.set(e.pointerId, e);
    if (pts.size === 2) { const [p, q] = [...pts.values()]; const d = Math.hypot(p.clientX - q.clientX, p.clientY - q.clientY); if (pinch) zoom(pinch / d); pinch = d; moved = true; return; }
    const b = svg.getBoundingClientRect(); const dx = ((e.clientX - last.clientX) / b.width) * vb.w, dy = ((e.clientY - last.clientY) / b.height) * vb.h;
    if (Math.abs(dx) + Math.abs(dy) > 3) moved = true;
    if (moved) { vb.x -= dx; vb.y -= dy; apply(); } last = e;
  });
  const up = (e) => { pts.delete(e.pointerId); if (pts.size < 2) pinch = 0; setTimeout(() => { moved = false; }, 0); };
  svg.addEventListener('pointerup', up); svg.addEventListener('pointercancel', up);
  svg.addEventListener('wheel', (e) => { e.preventDefault(); const p = toSvg(e); zoom(e.deltaY > 0 ? 1.15 : 0.87, p.x, p.y); }, { passive: false });
  const tools = h('div', { class: 'bm-tools' }, h('button', { 'aria-label': 'Przybliż', onclick: () => zoom(0.8) }, '+'), h('button', { 'aria-label': 'Oddal', onclick: () => zoom(1.25) }, '−'), h('button', { onclick: () => { Object.assign(vb, { x: 0, y: 0, w: W0, h: H0 }); apply(); } }, 'Cały mózg'));
  return h('div', { class: 'bm-wrap' }, svg, tools);
}

// ---------- widok listy ----------
function brainList(app) {
  return Object.entries(brainmap.CATEGORIES).map(([cat, label]) => h('div', { class: 'bm-cat' }, h('div', { class: 'muted bm-cat-t' }, label),
    brainmap.AREAS.filter((a) => a.cat === cat).map((a) => { const st = brainmap.areaStats(a.id); return h('button', { class: `bnode ${st.approved ? 'has' : 'empty'}${a.locked ? ' locked' : ''}`, onclick: () => { app.ui.area = a.id; app.go('area'); } },
      h('div', { class: 'bn-l' }, `${a.icon} ${a.label}`), h('div', { class: 'bn-n' }, `${st.approved} zatwierdz. · ${st.pending} oczek. · ${st.last ? fmtDate(st.last) : 'bez zmian'}`), h('div', { class: 'bn-d muted' }, a.role), st.pending ? h('span', { class: 'bn-p' }, `${st.pending} czeka`) : null, a.locked ? h('span', { class: 'bn-lock' }, '🔒') : null); })));
}

/** Mapa albo lista + panel wybranego obszaru. Wybór widoku zapamiętany w ustawieniach. */
export function brainViews(app) {
  const view = app.prefs().brainView || 'mapa';
  const panel = h('div');
  const select = (id) => { panel.replaceChildren(areaPanel(app, id)); panel.scrollIntoView?.({ behavior: 'smooth', block: 'nearest' }); };
  const seg = h('div', { class: 'seg', style: 'margin:8px 0' }, [['mapa', 'Mapa'], ['lista', 'Lista']].map(([k, l]) => h('button', { class: view === k ? 'on' : '', onclick: async () => { await app.setPrefs({ brainView: k }); app.renderTab(); } }, l)));
  const body = view === 'mapa' ? [brainMapSvg(app, select), h('div', { class: 'muted', style: 'margin:4px 2px' }, 'Dotknij obszaru, aby zobaczyć szczegóły. Dwa palce lub kółko myszy — przybliżanie; przeciąganie — przesuwanie. Linie to rzeczywiste powiązania z danych (wspólne pojęcia, przeniesienia, sprzeczności).')] : brainList(app);
  return h('div', {}, seg, body, panel,
    h('div', { class: 'row', style: 'margin:8px 0;flex-wrap:wrap' },
      h('button', { class: 'primary', onclick: () => app.go('teach') }, '🌱 Rozwijaj mój mózg'), h('button', { onclick: () => app.go('lab') }, '⚗ Laboratorium'), h('button', { onclick: () => app.go('understand') }, '👁 Co o mnie rozumiesz?')));
}

/** Dodatkowe części ekranu obszaru: nagłówek ze statystyką, powiązania, reprezentacje, akcje. */
export function areaExtras(app, id) {
  const a = brainmap.area(id); const st = brainmap.areaStats(id);
  const links = brainmap.areaLinks().filter((l) => l.a === id || l.b === id);
  const cons = brainmap.consumersOf(id);
  return {
    header: h('div', { class: 'card' }, h('div', { class: 'row', style: 'align-items:center' }, h('div', { class: 'shrink', style: 'font-size:30px' }, a.icon), h('div', { class: 'grow' }, h('div', { class: 'muted' }, brainmap.CATEGORIES[a.cat]), h('div', { class: 'bm-stats' }, h('span', {}, `✓ ${st.approved} zatwierdzonych`), h('span', {}, `⏳ ${st.pending} oczekuje`), h('span', {}, `🕑 ostatnia zmiana: ${day(st.last)}`)))),
      h('div', { class: 'row', style: 'margin-top:8px;flex-wrap:wrap' }, a.locked ? null : h('button', { onclick: () => { app.ui.teachType = brainmap.teachTypeForArea(id); app.go('teach'); } }, '🌱 Rozwijaj ten obszar'), h('button', { onclick: () => { app.ui.labArea = id; app.go('lab'); } }, '⚗ Testuj w laboratorium'))),
    links: sec(`11. Powiązania z innymi obszarami (${links.length})`, links.length ? links.map((l) => { const o = brainmap.area(l.a === id ? l.b : l.a); return h('div', { class: 'list-item', onclick: () => { app.ui.area = o.id; app.go('area'); } }, h('div', {}, `${o.icon} ${o.label} · siła ${l.w}`), h('div', { class: 'muted' }, l.reasons.join(' · '))); }) : h('div', { class: 'muted' }, 'Brak powiązań w danych.')),
    consumers: sec(`12. Kto korzysta z tej wiedzy (${cons.length})`, cons.length ? cons.map((c) => h('div', { class: 'muted' }, `• ${c.name}${c.count ? ` — ${c.count} elem.` : ''}`)) : h('div', { class: 'muted' }, 'Nikt — brak zatwierdzonej wiedzy albo żadna reprezentacja nie ma dostępu do tego obszaru.')),
  };
}

// ---------- „Rozwijaj mój mózg” ----------
export function renderTeach(app) {
  return (m) => {
    const st = app.ui.teach || (app.ui.teach = { type: app.ui.teachType || null, answers: [], access: null, saved: null });
    app.ui.teachType = null;
    const reset = () => { app.ui.teach = null; app.renderTab(); };
    m.append(h('h2', {}, 'Rozwijaj mój mózg'), h('div', { class: 'muted', style: 'margin-bottom:8px' }, 'Wybierz, czego chcesz mnie nauczyć. Poprowadzę Cię pytaniami, pokażę, co z tego zrozumiałem, gdzie to trafi i co zmieni — a zapiszę dopiero po Twoim zatwierdzeniu. To aktualizacja wiedzy i zasad ALTER, nie trening modelu AI.'));
    if (st.saved) {
      m.append(sec(`✓ Zapisane jako propozycje (${st.saved.length}) — czekają na Twoje zatwierdzenie`, st.saved.map((x) => { const cur = store.get('memories', x.id); return cur && cur.status === 'oczekuje' ? app.pendingCard(cur) : h('div', { class: 'muted' }, `${cur?.status || 'usunięte'}: ${x.content}`); }),
        h('div', { class: 'row', style: 'margin-top:8px' }, h('button', { class: 'primary', onclick: async () => { for (const x of st.saved) { const cur = store.get('memories', x.id); if (cur?.status === 'oczekuje') await brainmap.approve(x.id); } toast('Zatwierdzone. Nowe wersje obszarów zapisane.'); app.renderTab(); } }, 'Zatwierdź wszystkie'), h('button', { onclick: reset }, 'Ucz dalej'))));
      return;
    }
    if (!st.type) {
      m.append(h('div', { class: 'teach-grid' }, Object.entries(brainmap.TEACH).map(([k, t]) => h('button', { class: 'card teach-pick', onclick: () => { st.type = k; st.answers = []; app.renderTab(); } }, h('b', {}, t.label), h('div', { class: 'muted' }, `→ ${brainmap.area(t.area).label}`)))));
      return;
    }
    const t = brainmap.TEACH[st.type];
    const inputs = t.q.map((q, i) => h('div', { style: 'margin:6px 0' }, h('div', { style: 'font-weight:600;margin-bottom:3px' }, `${i + 1}. ${q}`), h('textarea', { 'data-q': i, value: st.answers[i] || '', style: 'min-height:56px', oninput: (e) => { st.answers[i] = e.target.value; } })));
    const acc = h('select', { onchange: (e) => { st.access = e.target.value; } }, Object.entries(brainmap.ACCESS).map(([k, l]) => h('option', { value: k, ...((st.access || t.access) === k ? { selected: true } : {}) }, l)));
    const prevBox = h('div');
    m.append(sec(`${t.label} → obszar „${brainmap.area(t.area).label}”`, inputs, h('div', { class: 'muted', style: 'margin-top:6px' }, 'Kto ma mieć dostęp do tej wiedzy:'), acc,
      h('div', { class: 'row', style: 'margin-top:8px' }, h('button', { onclick: reset }, '← Inny rodzaj'), h('button', { class: 'primary', onclick: () => {
        const prev = brainmap.teachPreview(st.type, st.answers, { access: st.access });
        if (!prev.length) { toast('Odpowiedz przynajmniej na jedno pytanie.'); return; }
        prevBox.replaceChildren(sec('Co zrozumiałem — sprawdź przed zapisem', prev.map((p) => h('div', { class: 'card teach-prev' },
          h('div', { style: 'font-weight:600' }, p.content),
          h('div', { class: 'muted' }, `Czego się nauczę: ${brainmap.KTYPES[p.ktype]} — „${p.content.slice(0, 80)}”`),
          h('div', { class: 'muted' }, `Gdzie trafi: obszar „${p.areaLabel}”`),
          h('div', { class: 'muted' }, `Na jakiej podstawie: ${p.basis}`),
          h('div', { class: 'muted' }, `Co się zmieni: ${p.change}`),
          h('div', { class: 'muted' }, `Gdzie będzie używane: ${p.where}`),
          h('div', { class: 'muted' }, `Kto dostanie dostęp: ${p.consumers.join(', ')}`),
          h('div', { class: 'muted', style: p.conflict ? 'color:var(--warn)' : '' }, p.conflict ? `Sprzeczność z: „${p.conflict.content}” — po zatwierdzeniu stary wpis zostanie zastąpiony.` : 'Sprzeczności: brak.'))),
          h('button', { class: 'primary', style: 'width:100%;margin-top:6px', onclick: async () => { st.saved = (await brainmap.teachCommit(st.type, st.answers, { access: st.access })).map((x) => ({ id: x.id, content: x.content })); app.renderTab(); } }, 'Zapisz jako propozycje do zatwierdzenia')));
      } }, 'Pokaż, co zrozumiałeś'))), prevBox);
  };
}

// ---------- Laboratorium mózgu ----------
export function renderLab(app) {
  return (m) => {
    const insts = store.all('instances').filter((i) => !['usunięta'].includes(i.status));
    const keyed = engine.keyedProviders(); const blocked = engine.blocked();
    const pend = brainmap.pendingAll();
    const st = app.ui.lab || (app.ui.lab = { scenario: lab.SCENARIOS[0].text, configs: [{ ...lab.DEFAULT_CFG, name: 'A' }, { ...lab.DEFAULT_CFG, name: 'B', firmness: 8 }], results: null });
    const scen = h('textarea', { value: st.scenario, 'aria-label': 'Scenariusz testu', placeholder: 'Wiadomość rozmówcy albo sytuacja do sprawdzenia', style: 'min-height:54px', oninput: (e) => { st.scenario = e.target.value; } });
    const pick = h('select', { onchange: (e) => { const x = lab.SCENARIOS.find((y) => y.id === e.target.value); if (x) { st.scenario = x.text; scen.value = x.text; } } }, h('option', { value: '' }, 'Wybierz gotowy scenariusz…'), lab.SCENARIOS.map((x) => h('option', { value: x.id }, x.label)));
    const sel = (opts, val, on) => h('select', { onchange: (e) => on(e.target.value) }, opts.map(([k, l, dis]) => h('option', { value: k, ...(String(val) === String(k) ? { selected: true } : {}), ...(dis ? { disabled: true } : {}) }, l)));
    const cfgCard = (c, i) => h('div', { class: 'card lab-cfg' }, h('b', {}, `Konfiguracja ${c.name}`),
      h('div', { class: 'muted' }, 'Reprezentacja'), sel([['private', 'Prywatny ALTER'], ...insts.map((x) => [x.id, `Instancja: ${x.name}`])], c.rep, (v) => { c.rep = v; }),
      h('div', { class: 'muted' }, 'Model AI'), sel([['', 'Automatycznie (routing)'], ...['gemini', 'openai', 'anthropic', 'local'].map((p) => [p, `${p}${blocked[p] ? ' — zablokowany' : keyed.includes(p) ? '' : ' — brak klucza'}`, !keyed.includes(p)])], c.provider, (v) => { c.provider = v; }),
      h('input', { placeholder: 'Konkretny model (opcjonalnie)', value: c.model, oninput: (e) => { c.model = e.target.value; } }),
      h('div', { class: 'muted' }, 'Styl komunikacji'), sel(Object.entries(lab.STYLES), c.style, (v) => { c.style = v; }),
      h('div', { class: 'muted' }, 'Strategia negocjacyjna'), sel(Object.entries(lab.STRATEGIES), c.strategy, (v) => { c.strategy = v; }),
      h('div', { class: 'muted' }, `Stanowczość: ${c.firmness}/10`), h('input', { type: 'range', min: 0, max: 10, value: c.firmness, oninput: (e) => { c.firmness = Number(e.target.value); e.target.previousSibling.textContent = `Stanowczość: ${c.firmness}/10`; } }),
      h('div', { class: 'muted' }, 'Wiedza'), sel([['', 'Tylko zatwierdzona wiedza'], ...pend.map((x) => [x.id, `+ propozycja: ${x.content.slice(0, 50)}`])], c.withElement, (v) => { c.withElement = v; c.withoutElement = false; }),
      st.configs.length > 2 ? h('button', { class: 'shrink', onclick: () => { st.configs.splice(i, 1); app.renderTab(); } }, 'Usuń') : null);
    const out = h('div');
    const run = async (real, btn) => {
      btn.disabled = true; out.replaceChildren(h('div', { class: 'muted' }, real ? 'Wywołuję model dla każdej konfiguracji (ten sam scenariusz)…' : 'Liczę symulację regułową…'));
      try { st.results = await engine.labRun({ scenario: st.scenario, configs: st.configs, real }); showResults(); } catch (e) { out.replaceChildren(h('div', { class: 'muted' }, e.message)); }
      btn.disabled = false;
    };
    const showResults = () => {
      if (!st.results) return;
      out.replaceChildren(h('div', { class: 'lab-grid' }, st.results.map((r) => h('div', { class: 'card lab-res' },
        h('b', {}, `Konfiguracja ${r.cfg.name}`),
        h('div', { class: `lab-kind ${r.kind === 'model' ? 'real' : 'rules'}` }, r.kind === 'model' ? (r.error ? 'RZECZYWISTE WYWOŁANIE — NIEUDANE' : `RZECZYWISTE WYWOŁANIE: ${r.provider} / ${r.model} · ${r.ms} ms`) : 'SYMULACJA REGUŁOWA — bez wywołania modelu'),
        r.error ? h('div', { class: 'muted', style: 'color:var(--warn)' }, r.error) : null,
        r.text ? h('div', { class: 'lab-text' }, r.text) : null,
        r.check ? h('div', { class: 'muted', style: r.check.ok ? '' : 'color:var(--warn)' }, r.check.ok ? 'Kontrola odpowiedzi: bez naruszeń.' : `Kontrola odpowiedzi: ${r.check.violations.join('; ')}`) : null,
        r.check?.escalate ? h('div', { class: 'muted', style: 'color:var(--warn)' }, `Eskalacja do Ciebie: ${r.check.escalations.join(', ')}`) : null,
        h('div', { class: 'muted', style: 'margin-top:6px;font-weight:600' }, 'Co wynika z zasad:'), r.simulation.map((x) => h('div', { class: 'muted' }, `• ${x}`)),
        h('div', { class: 'muted', style: 'margin-top:6px;font-weight:600' }, `Użyta zatwierdzona wiedza (${r.knowledge.length}):`), r.knowledge.length ? r.knowledge.map((k) => h('div', { class: 'muted' }, `• ${k.tested ? '[TESTOWANA PROPOZYCJA] ' : ''}${k.content} — ${k.area}`)) : h('div', { class: 'muted' }, '• brak pasującej wiedzy'),
        h('div', { class: 'muted', style: 'margin-top:6px;font-weight:600' }, 'Zastosowane zasady:'), r.rules.map((x) => h('div', { class: 'muted' }, `• ${x.src}: ${x.text}`))))));
    };
    const presetBA = () => { const id = pend[0]?.id; if (!id) { toast('Brak propozycji do porównania.'); return; } st.configs = [{ ...lab.DEFAULT_CFG, name: 'Przed', withElement: id, withoutElement: true }, { ...lab.DEFAULT_CFG, name: 'Po', withElement: id }]; app.renderTab(); };
    m.append(h('h2', {}, 'Laboratorium mózgu'),
      h('div', { class: 'muted', style: 'margin-bottom:8px' }, 'Ten sam scenariusz, różne konfiguracje — wyniki obok siebie. Pokazuję użytą wiedzę, zasady i kontrolę odpowiedzi. Symulacja regułowa nie używa modelu; rzeczywiste wywołanie jest wyraźnie oznaczone. Nie pokazuję „toku myślenia” modelu.'),
      app.ui.labArea ? h('div', { class: 'muted' }, `Obszar w centrum uwagi: ${brainmap.area(app.ui.labArea)?.label}`) : null,
      sec('Scenariusz', pick, h('div', { style: 'height:6px' }), scen),
      h('div', { class: 'lab-grid' }, st.configs.map(cfgCard)),
      h('div', { class: 'row', style: 'margin:8px 0;flex-wrap:wrap' },
        st.configs.length < 4 ? h('button', { onclick: () => { st.configs.push({ ...lab.DEFAULT_CFG, name: String.fromCharCode(65 + st.configs.length) }); app.renderTab(); } }, '+ Konfiguracja') : null,
        h('button', { onclick: presetBA }, 'Przed / po propozycji')),
      h('div', { class: 'row', style: 'flex-wrap:wrap' }, h('button', { onclick: (e) => run(false, e.target) }, 'Symulacja regułowa'), h('button', { class: 'primary', disabled: !keyed.length || undefined, onclick: (e) => run(true, e.target) }, 'Rzeczywiste wywołanie modelu')),
      keyed.length ? null : h('div', { class: 'muted' }, 'Rzeczywiste wywołanie wymaga klucza modelu (☰ → Silnik AI i modele). Symulacja regułowa działa bez klucza.'),
      out);
    showResults();
  };
}

// ---------- „Co ALTER już o mnie rozumie?” ----------
export function renderUnderstand(app) {
  return (m) => {
    const u = understanding();
    m.append(h('h2', {}, 'Co ALTER już o mnie rozumie?'), h('div', { class: 'muted', style: 'margin-bottom:8px' }, `${u.approvedTotal} zatwierdzonych elementów. ${u.note}`),
      u.sections.map((x) => sec(`${x.title} (${x.items.length})`, x.items.length ? x.items.slice(0, 8).map((i) => h('div', { class: 'list-item' }, h('div', {}, i.content), h('div', { class: 'muted' }, `zatwierdzone ${i.at} · ${i.area} · źródło: ${i.source}`))) : h('div', { class: 'muted' }, 'Jeszcze tego nie wiem — naucz mnie w „Rozwijaj mój mózg”.'))),
      sec(`Hipotezy do potwierdzenia (${u.hypotheses.length})`, h('div', { class: 'muted', style: 'margin-bottom:4px' }, 'To moje wnioski — nie są Twoim profilem, dopóki ich nie zatwierdzisz.'), u.hypotheses.length ? u.hypotheses.map((x) => { const cur = store.get('memories', x.id); return cur ? app.pendingCard(cur) : null; }) : h('div', { class: 'muted' }, 'Brak hipotez.')),
      sec('Co się powtarza w Twoich wiadomościach', u.behavior.own ? [h('div', { class: 'muted' }, `Wiadomości: ${u.behavior.own.count} · średnio ${u.behavior.own.avgWords} słów · pytania w ${u.behavior.own.questionShare}% · powitania po imieniu: ${u.behavior.own.firstNameGreeting}`), h('div', { class: 'muted' }, `Najczęstsze słowa: ${u.behavior.repeated.join(', ') || '—'}`)] : h('div', { class: 'muted' }, 'Za mało rozmów.')),
      sec('Czym Twój styl różni się od standardowego modelu AI', u.diff.length ? u.diff.map((d) => h('div', { class: 'muted' }, `• ${d}`)) : h('div', { class: 'muted' }, 'Za mało danych do porównania.')),
      sec('Jak zmienia się Twój zatwierdzony profil', u.timeline.length ? u.timeline.map((t) => h('div', { class: 'muted' }, `${t.month}: +${t.approved} zatwierdzonych`)) : h('div', { class: 'muted' }, 'Brak historii.')));
  };
}
