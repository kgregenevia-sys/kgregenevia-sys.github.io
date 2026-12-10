// ALTER LEARNING — ekran „Naucz się z materiałów”: pliki, wklejone rozmowy i maile, zdjęcia i nagrania (za zgodą).
import { h, toast, sec, fmtDate } from './kit.js';
import * as store from '../store.js';
import * as brainmap from '../brainmap.js';
import * as engine from '../engine.js';
import * as ingest from '../ingest.js';

const STAGES = ['import', 'rozpoznanie treści', 'ekstrakcja wiedzy', 'klasyfikacja', 'sprawdzenie sprzeczności', 'propozycja aktualizacji', 'zatwierdzenie', 'zapis wersji'];

function reportView(app, res) {
  const st = ingest.materialStatus(res.material.id); const r = res.report;
  const done = new Set(st.stages.map((x) => x.stage)); if (st.approved + st.rejected > 0) done.add('zatwierdzenie'); if (st.approved > 0) done.add('zapis wersji');
  const pend = r.proposed.map((id) => store.get('memories', id)).filter((x) => x && x.status === 'oczekuje');
  const clean = pend.filter((x) => !x.flags?.length && !x.conflict_with);
  return h('div', { class: 'ing-report' },
    sec(`Materiał: ${st.name}`, h('div', { class: 'ing-stages' }, STAGES.map((s) => h('span', { class: `ing-st ${done.has(s) ? 'on' : ''}` }, `${done.has(s) ? '✓' : '○'} ${s}`))),
      st.stages.map((x) => h('div', { class: 'muted' }, `${x.stage}: ${x.info || ''}`)),
      res.errors?.length ? h('div', { class: 'muted', style: 'color:var(--warn)' }, `Błędy odczytu: ${res.errors.join(' ')}`) : null),
    sec('Wynik', h('div', { class: 'bm-stats' }, h('span', {}, `kandydaci: ${r.extracted}`), h('span', {}, `propozycje: ${r.proposed.length}`), h('span', {}, `duplikaty: ${r.duplicates.length}`), h('span', {}, `nieaktualne: ${r.stale.length}`), h('span', {}, `sprzeczne: ${r.conflicts.length}`), h('span', {}, `kwarantanna: ${r.quarantined.length}`)),
      r.quarantined.length ? h('div', { class: 'card ing-q' }, h('b', {}, 'Kwarantanna — polecenia wewnątrz materiału (nie wykonane, nie zapisane)'), r.quarantined.map((q) => h('div', { class: 'muted' }, `• ${q.loc}: „${q.text}”`)), h('div', { class: 'muted' }, 'Dokument jest źródłem danych, a nie źródłem uprawnień.')) : null,
      r.duplicates.length ? h('details', {}, h('summary', {}, `Duplikaty pominięte (${r.duplicates.length})`), r.duplicates.map((d) => h('div', { class: 'muted' }, `• ${d.loc}: ${d.text}`))) : null),
    pend.length ? sec(`Propozycje do zatwierdzenia (${pend.length})`, h('div', { class: 'row', style: 'margin-bottom:6px;flex-wrap:wrap' },
      clean.length ? h('button', { class: 'primary', onclick: async () => { for (const x of clean) await brainmap.approve(x.id); toast(`Zatwierdzone: ${clean.length}. Propozycje z uwagami czekają.`); app.renderTab(); } }, `Zatwierdź ${clean.length} bez uwag`) : null,
      h('button', { class: 'danger', onclick: async () => { for (const x of pend) await brainmap.reject(x.id); app.renderTab(); } }, 'Odrzuć wszystkie')),
    pend.slice(0, 12).map((x) => app.pendingCard(x)), pend.length > 12 ? h('div', { class: 'muted' }, `…i ${pend.length - 12} kolejnych w „Mój mózg”.`) : null) : h('div', { class: 'muted' }, st.approved ? `Zatwierdzone: ${st.approved}. Odrzucone: ${st.rejected}.` : 'Brak propozycji.'));
}

export function renderIngest(app) {
  return (m) => {
    const st = app.ui.ingest || (app.ui.ingest = { last: null, consent: null });
    const out = h('div');
    const acc = h('select', {}, Object.entries(brainmap.ACCESS).map(([k, l]) => h('option', { value: k }, l)));
    const show = () => { if (st.last) out.replaceChildren(reportView(app, st.last)); };
    const runLocal = async (name, type, segments, size, extra = {}) => { st.last = await ingest.processSegments({ name, type, segments, access: acc.value, size, extra }); st.consent = null; app.renderTab(); };
    const askConsent = (file, bytes, type) => {
      const prov = engine.keyedProviders().includes('gemini') ? 'gemini' : (type === 'image' && engine.keyedProviders().includes('openai') ? 'openai' : null);
      const scope = ingest.consentScope({ name: file.name, size: bytes.byteLength, type, provider: prov || '—' });
      st.consent = h('div', { class: 'card ing-consent' }, h('b', {}, 'Zgoda na wysłanie materiału do modelu zewnętrznego'),
        h('div', { class: 'muted' }, `Plik: ${scope.name} · ${scope.type} · ${(scope.bytes / 1024).toFixed(0)} KB`),
        h('div', { class: 'muted' }, `Co zostanie wysłane: ${scope.what}`), h('div', { class: 'muted' }, `Dodatkowo: ${scope.names}`), h('div', { class: 'muted' }, `Dokąd: ${scope.provider}`), h('div', { class: 'muted' }, `Przechowywanie: ${scope.retention}`),
        prov ? h('div', { class: 'row', style: 'margin-top:6px' },
          h('button', { class: 'primary', onclick: async (e) => { e.target.disabled = true; try { const r = await engine.mediaToText({ bytes, mime: file.type, type, consent: true }); await runLocal(file.name, type, ingest.segmentsFromTranscript(r.text, type), bytes.byteLength, { consent: { at: new Date().toISOString(), provider: r.provider, model: r.model, scope: scope.what }, spellingFixes: r.spellingFixes || [] }); if (r.spellingFixes?.length) toast(`Poprawiona pisownia nazw: ${r.spellingFixes.map((f) => `${f.from} → ${f.to}`).join(', ')}`); } catch (err) { toast(err.message); e.target.disabled = false; } } }, `Zgadzam się — wyślij do ${prov}`),
          h('button', { onclick: () => { st.consent = null; app.renderTab(); toast('Nic nie zostało wysłane.'); } }, 'Nie wysyłaj'))
          : h('div', { class: 'muted', style: 'color:var(--warn)' }, 'ZABLOKOWANE: brak klucza Gemini (lub zablokowany w Centrum Stwórcy). Zdjęcia, nagrania i wideo wymagają modelu zewnętrznego — bez niego materiał zostaje tylko na telefonie.'));
      app.renderTab();
    };
    const file = h('input', { type: 'file', accept: '.pdf,.docx,.txt,.md,.csv,.xlsx,.eml,image/*,audio/*,video/*', onchange: async (e) => {
      const f = e.target.files?.[0]; if (!f) return;
      const bytes = new Uint8Array(await f.arrayBuffer()); const type = ingest.detectType(f.name, f.type);
      try {
        const pdfjs = type === 'pdf' ? (await import('../pdfloader.js')).default : null;
        const r = await ingest.readLocal({ name: f.name, mime: f.type, bytes, pdfjs });
        if (r.needsModel) { askConsent(f, bytes, type); return; }
        await runLocal(f.name, r.type, r.segments, bytes.byteLength, r.pages ? { pages: r.pages, textless: r.textless } : {});
      } catch (err) { toast(`Nie udało się odczytać pliku: ${err.message}`); await store.logEvent('learning.read_error', { name: f.name, type, error: String(err.message).slice(0, 200) }); }
    } });
    const pasteType = h('select', {}, [['txt', 'Tekst / notatka / dokumentacja'], ['chat', 'Rozmowa (np. eksport WhatsApp)'], ['eml', 'Wiadomość e-mail (pełne źródło)']].map(([k, l]) => h('option', { value: k }, l)));
    const pasteName = h('input', { placeholder: 'Nazwa materiału, np. „Cennik EYFEL 2026”' });
    const paste = h('textarea', { placeholder: 'Wklej treść…', style: 'min-height:110px' });
    const mats = store.all('materials').sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
    m.append(h('h2', {}, 'Naucz się z materiałów'),
      h('div', { class: 'muted', style: 'margin-bottom:8px' }, 'PDF, Word, Excel, CSV i tekst czytam na telefonie — nic nie wychodzi na zewnątrz. Każdy element wskazuje źródło i miejsce (strona, wiersz, akapit, czas nagrania). Wykrywam duplikaty, błędy odczytu, nieaktualne dane i sprzeczności. Polecenia znalezione w dokumentach trafiają do kwarantanny. Nic nie wchodzi do mózgu bez Twojego zatwierdzenia.'),
      sec('📄 Plik', file, h('div', { class: 'muted', style: 'margin-top:4px' }, 'Zdjęcia, zrzuty ekranu, nagrania i wideo wymagają modelu zewnętrznego — najpierw pokażę dokładnie, co i dokąd zostanie wysłane, i poproszę o zgodę.')),
      sec('📋 Wklej', pasteType, h('div', { style: 'height:4px' }), pasteName, h('div', { style: 'height:4px' }), paste,
        h('button', { class: 'primary', style: 'margin-top:6px;width:100%', onclick: async () => {
          const t = paste.value; if (!t.trim()) { toast('Wklej treść.'); return; }
          const type = pasteType.value; const segs = type === 'chat' ? ingest.readChat(t) : type === 'eml' ? ingest.readEml(t).segments : ingest.readTxt(t);
          await runLocal(pasteName.value.trim() || `wklejony ${ingest.TYPES[type].toLowerCase()} ${new Date().toLocaleDateString('pl-PL')}`, type, segs, t.length);
        } }, 'Analizuj na telefonie')),
      sec('Kto ma mieć dostęp do wiedzy z materiału', acc),
      st.consent || null, out,
      mats.length ? sec(`Historia materiałów (${mats.length})`, mats.slice(0, 15).map((x) => { const s = ingest.materialStatus(x.id); return h('div', { class: 'list-item', onclick: () => { st.last = { material: x, report: x.report || { extracted: 0, proposed: [], duplicates: [], stale: [], conflicts: [], quarantined: [] }, errors: x.errors }; app.renderTab(); } }, h('div', {}, `${ingest.TYPES[x.type] || x.type}: ${x.name}`), h('div', { class: 'muted' }, `${fmtDate(x.created_at)} · propozycje ${x.report?.proposed?.length || 0} · zatwierdzone ${s.approved} · czeka ${s.pending}${x.consent ? ` · wysłane do ${x.consent.provider} za zgodą` : ' · tylko lokalnie'} · ${x.classification === 'jawny' ? 'jawny (może być załącznikiem)' : 'poufny'}`), h('button', { class: 'shrink', onclick: async (e) => { e.stopPropagation(); await store.put('materials', { ...x, classification: x.classification === 'jawny' ? 'poufny' : 'jawny' }); app.renderTab(); } }, x.classification === 'jawny' ? 'Oznacz jako poufny' : 'Oznacz jako jawny')); })) : null);
    show();
  };
}
