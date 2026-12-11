// Ekran „Wiadomości wideo”: treść, język, głos, tło, kadr, format → podgląd → zapis; biblioteka i historia.
import { h, toast, sec, fmtDate } from './kit.js';
import * as store from '../store.js';
import * as apihub from '../apihub.js';
import * as video from '../video.js';
import * as cardM from '../card.js';
import { LANGS } from '../lang.js';
import * as engine from '../engine.js';

export function renderVideo(app) {
  return (m) => {
    const st = app.ui.vid || (app.ui.vid = { text: '', lang: 'pl', voice: apihub.voiceServer() ? 'klon' : 'napisy', background: 'gabinet', format: 'pion', framing: 'head', captions: true, last: null });
    const sel = (opts, val, on) => h('select', { onchange: (e) => on(e.target.value) }, Object.entries(opts).map(([k, l]) => h('option', { value: k, ...(val === k ? { selected: true } : {}) }, typeof l === 'string' ? l : l.label)));
    const owner = cardM.buildPublicPackage().owner?.name || 'właściciel';
    const stage = h('canvas', { class: 'vid-avatar', width: 512, height: 512 });
    const prog = h('div', { class: 'muted' }, st.msg || ''); st.msg = ''; const prev = h('div');
    const vs = apihub.voiceServer();
    const show = async (v) => { const b = await video.videoBlob(v); const url = URL.createObjectURL(b); const el = h('video', { src: url, controls: true, playsinline: true, class: 'vid-player' });
      prev.replaceChildren(sec(`Podgląd — ${fmtDate(v.created_at)}`, el, h('div', { class: 'muted' }, `${(v.durationMs / 1000).toFixed(1)} s · ${(v.size / 1024).toFixed(0)} KB · ${v.withVoice ? 'Twój klon głosu' : 'bez głosu (napisy)'} · ${v.width}×${v.height} · animowana postać (nie fotorealistyczne wideo)`),
        h('div', { class: 'row', style: 'margin-top:6px;flex-wrap:wrap' },
          h('a', { class: 'btn', href: url, download: `ALTER-wideo-${String(v.created_at).slice(0, 10)}.webm` }, 'Zapisz plik'),
          h('button', { onclick: async () => { if (!(await app.pinGate('Udostępnienie nagrania osobie trzeciej — PIN'))) return; const to = prompt('Komu udostępniasz (imię / firma)?') || '—'; await video.markShared(v, to); try { const f = new File([b], 'ALTER-wideo.webm', { type: b.type }); if (navigator.canShare?.({ files: [f] })) await navigator.share({ files: [f], title: 'Wiadomość wideo' }); else toast('Zapisz plik i wyślij go samodzielnie.'); } catch { /* anulowano */ } } }, 'Udostępnij (PIN)'),
          h('button', { onclick: () => { st.text = v.text; st.lang = v.lang; app.renderTab(); } }, 'Popraw treść i wygeneruj ponownie'))));
    };
    const gen = async (e) => {
      if (!st.text.trim()) { toast('Wpisz treść wiadomości.'); return; }
      e.target.disabled = true; prog.textContent = 'Przygotowuję postać…';
      const avatar = app.makeAvatar(stage, st.framing);
      try {
        let audio = null;
        if (st.voice === 'klon') { prog.textContent = 'Generuję Twój głos na serwerze głosu…'; const r = await apihub.synthMyVoice(st.text, st.lang); audio = r.blob; }
        prog.textContent = 'Nagrywam animację zsynchronizowaną z głosem…';
        const r = await video.record({ aacEncode: audio && apihub.voiceServer() ? (b) => apihub.encodeAac(b) : null, text: st.text, lang: st.lang, audioBlob: audio, avatar, background: st.background, format: st.format, framing: st.framing, captions: st.captions, ownerName: owner, onFrame: (n, ms) => { if (n % 15 === 0) prog.textContent = `Nagrywam… ${(ms / 1000).toFixed(1)} s`; } });
        const v = await video.saveVideo({ text: st.text, lang: st.lang, background: st.background, format: st.format, framing: st.framing, captions: st.captions, withVoice: r.withVoice, durationMs: r.durationMs, frames: r.frames, width: r.width, height: r.height }, r.blob);
        st.msg = `Gotowe: ${(r.durationMs / 1000).toFixed(1)} s, ${r.frames} klatek.`; st.last = v.id; avatar?.stop?.(); app.renderTab(); return;
      } catch (err) { prog.textContent = `Nie udało się: ${err.message}`; await video.logAttempt(st, err.message); }
      avatar?.stop?.(); e.target.disabled = false;
    };
    const lib = video.library();
    m.append(h('h2', {}, 'Wiadomości wideo'),
      h('div', { class: 'muted', style: 'margin-bottom:8px' }, 'Twoja postać mówi Twoim głosem. To animowany model (3D ze skanu lub portret) — nie fotorealistyczne wideo twarzy. Każdy kadr ma trwałe oznaczenie „Cyfrowa reprezentacja AI”. Nagrania zostają na telefonie (szyfrowane); udostępnienie komuś wymaga PIN-u.'),
      sec('1. Treść', h('textarea', { value: st.text, style: 'min-height:80px', placeholder: 'np. Cześć Lothar, przesyłam krótko podsumowanie oferty EYFEL…', oninput: (e) => { st.text = e.target.value; } })),
      sec('2. Język i głos', sel(Object.fromEntries(Object.entries(LANGS).map(([k, v]) => [k, `${v.flag} ${v.label}`])), st.lang, (v) => { st.lang = v; }),
        engine.keyedProviders().length ? h('button', { 'data-translate': '', onclick: async (e) => {
          if (!st.text.trim()) return toast('Najpierw wpisz treść.');
          e.target.disabled = true; e.target.textContent = 'Tłumaczę…';
          try { const r = await engine.translateTo(st.text, st.lang); st.original = st.text; st.text = r.text; toast(`Przetłumaczono na ${LANGS[st.lang]?.label} (${r.model}). Sprawdź treść przed nagraniem.`); }
          catch (err) { toast(`Tłumaczenie nie powiodło się: ${err.message}`); }
          app.renderTab();
        } }, `Przetłumacz treść na wybrany język`) : h('div', { class: 'muted' }, 'Tłumaczenie treści wymaga klucza modelu (☰ → Silnik AI).'),
        st.original ? h('div', { class: 'muted' }, `Oryginał: ${st.original.slice(0, 160)}`) : null,
        sel({ klon: `Mój głos (klon)${vs ? '' : ' — serwer głosu nieskonfigurowany'}`, napisy: 'Bez głosu — z napisami' }, st.voice, (v) => { st.voice = v; }),
        vs ? null : h('div', { class: 'muted' }, 'Klon głosu wymaga serwera głosu na osobnym komputerze (☰ → Mój głos). Bez niego nagranie powstanie bez dźwięku, z napisami.')),
      sec('3. Wygląd', h('div', { class: 'muted' }, 'Tło'), sel(Object.fromEntries(Object.entries(video.BACKGROUNDS).map(([k, v]) => [k, v.label])), st.background, (v) => { st.background = v; }),
        h('div', { class: 'muted' }, 'Kadr'), sel(video.FRAMING, st.framing, (v) => { st.framing = v; }), h('div', { class: 'muted' }, 'Format'), sel(Object.fromEntries(Object.entries(video.FORMATS).map(([k, v]) => [k, v.label])), st.format, (v) => { st.format = v; }),
        h('label', { class: 'row', style: 'align-items:center' }, h('input', { type: 'checkbox', checked: st.captions, onchange: (e) => { st.captions = e.target.checked; } }), h('span', { class: 'grow' }, 'Napisy w nagraniu'))),
      h('div', { class: 'vid-stage' }, stage), h('button', { class: 'primary', style: 'width:100%;margin:8px 0', onclick: gen }, '🎬 Wygeneruj wideo'), prog, prev,
      sec(`Biblioteka nagrań (${lib.length})`, lib.length ? lib.map((v) => h('div', { class: 'list-item' }, h('div', { onclick: () => show(v) }, `${fmtDate(v.created_at)} · ${LANGS[v.lang]?.flag || ''} ${String(v.text).slice(0, 60)}`), h('div', { class: 'muted' }, `${(v.durationMs / 1000).toFixed(1)} s · ${v.withVoice ? 'mój głos' : 'napisy'} · historia: ${(v.history || []).map((x) => x.action).join(', ')}`), h('button', { class: 'shrink danger', onclick: async () => { if (confirm('Usunąć nagranie?')) { await video.remove(v); app.renderTab(); } } }, 'Usuń'))) : h('div', { class: 'muted' }, 'Brak nagrań.')));
    if (st.last) { const v = store.get('videos', st.last); if (v) show(v); }
  };
}
