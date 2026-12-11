// Ekran: Skanery i profil — pierwsze uruchomienie (wznawialne), pomiary głosu/ruchu/gestów, wierność głosu, profile z wywiadów.
import { h, toast, sec, fmtDate } from './kit.js';
import * as store from '../store.js';
import * as bh from '../behavior.js';
import * as scanner from '../scanner.js';
import * as engine from '../engine.js';
import * as apihub from '../apihub.js';
import { poseProxy } from '../facegeo.js';
import * as scanImport from '../scanimport.js';

const READ_TEXT = 'Dzień dobry, tu Michał. Dziękuję za wiadomość. Przygotowałem ofertę, cena i termin dostawy są w załączniku. Zadzwonię jutro przed południem, żeby omówić szczegóły.';
const say = async (t) => { try { const v = await import('../voice.js'); await Promise.race([v.speak(t), new Promise((r) => setTimeout(r, Math.min(6000, 900 + t.length * 65)))]); } catch { /* bez głosu */ } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

/** Kroki pierwszego uruchomienia — stan liczony z PRAWDZIWYCH danych (wznawianie = przejście do pierwszego niezrobionego). */
export function onboardingSteps() {
  return [
    { id: 'pin', label: 'PIN i szyfrowanie danych', done: true },
    { id: 'model', label: 'Klucz modelu AI', done: (engine.keyedProviders?.() || []).length > 0, go: 'brain' },
    { id: 'face', label: 'Skan twarzy, geometrii głowy i mimiki', done: !!scanner.latestProfileMeta(), go: 'scan' },
    { id: 'glos', label: 'Pomiar głosu (wysokość, intonacja, tempo)', done: !!bh.current('glos'), go: 'scanners', scan: 'glos' },
    { id: 'ruch', label: 'Ruch głowy, spojrzenie, mruganie', done: !!bh.current('ruch'), go: 'scanners', scan: 'ruch' },
    { id: 'gesty', label: 'Gesty rąk', done: !!bh.current('gesty'), go: 'scanners', scan: 'gesty' },
    { id: 'klon', label: 'Serwer głosu z Twoimi próbkami (klon głosu)', done: !!apihub.voiceServer(), go: 'voicepanel' },
    ...['osobowosc', 'komunikacja', 'decyzje', 'negocjacje', 'wartosci'].map((k) => ({ id: k, label: `Wywiad: ${bh.KINDS[k].label}`, done: !!bh.current(k), go: 'learn', interview: Object.entries(engine.INTERVIEW_PROFILE).find(([, v]) => v === k)?.[0] })),
    { id: 'mail', label: 'Konto poczty (Gmail lub domena)', done: store.all('mailaccounts').length > 0, go: 'mail' },
  ];
}

export function renderScanners(app) {
  return function (m) {
    const ui = (app.ui.scans ||= { run: null, msg: '', live: '', progress: 0, result: null });
    const steps = onboardingSteps(); const done = steps.filter((s) => s.done).length; const next = steps.find((s) => !s.done);
    m.append(h('h2', {}, 'Skanery i profil'), h('div', { class: 'muted' }, 'Pomiary i wywiady, z których powstaje Twoja reprezentacja. Wynik działa dopiero po Twoim zatwierdzeniu. Wszystko zostaje zaszyfrowane na telefonie.'));
    m.append(importCard(app));
    m.append(sec(`Pierwsze uruchomienie — ${done}/${steps.length}`, h('div', { class: 'bar' }, h('i', { style: `width:${Math.round((done / steps.length) * 100)}%` })),
      h('div', { 'data-onboarding': '' }, ...steps.map((s) => h('div', { class: 'row' }, h('span', { class: s.done ? 'ok-text' : 'muted' }, s.done ? '✓' : '○'), h('span', { class: 'grow' }, ` ${s.label}`)))),
      next ? h('button', { class: 'primary', 'data-continue': next.id, onclick: async () => {
        if (next.scan) { ui.run = next.scan; app.renderTab(); return; }
        if (next.interview) { await engine.startInterview(next.interview); app.go('talk'); return; }
        app.go(next.go);
      } }, `Kontynuuj: ${next.label} →`) : h('div', { class: 'ok-text' }, '✓ Wszystkie kroki wykonane — pomiary możesz powtarzać w każdej chwili.')));
    if (ui.run) return m.append(runPanel(app, ui));
    for (const k of ['glos', 'ruch', 'gesty']) m.append(scanCard(app, ui, k));
    m.append(fidelityCard(app, ui));
    m.append(interviewCard(app));
  };
}

function profileBlock(app, p) {
  if (!p) return null;
  return h('div', { class: 'list-item', 'data-profile': p.kind, 'data-status': p.status },
    h('div', { class: 'row' }, h('b', { class: 'grow' }, `v${p.v || 1} · ${fmtDate(p.created_at)}`), h('span', { class: `badge ${p.status === 'zatwierdzony' ? 'ok' : p.quality?.ok === false ? 'bad' : ''}` }, p.status.replace('_', ' '))),
    h('div', {}, p.summary || ''),
    p.quality?.issues?.length ? h('div', { class: 'warn-box' }, ...p.quality.issues.map((x) => h('div', {}, `⚠ ${x}`))) : null,
    p.quality?.notes?.length ? h('div', { class: 'muted' }, ...p.quality.notes.map((x) => h('div', {}, `ℹ ${x}`))) : null,
    p.status === 'do_zatwierdzenia' ? h('div', { class: 'row', style: 'gap:6px' },
      h('button', { class: 'primary shrink', 'data-approve': p.kind, disabled: p.quality?.ok === false, onclick: async () => { try { await bh.approve(p.id); toast('Zatwierdzone — od teraz kształtuje Twoją reprezentację.'); } catch (e) { toast(e.message); } app.renderTab(); } }, '✓ Zatwierdź'),
      h('button', { class: 'shrink', onclick: async () => { await bh.reject(p.id); app.renderTab(); } }, 'Odrzuć')) : null);
}

const WHAT = {
  glos: 'Wpływa na: tempo i styl Twojego głosu w wiadomościach wideo, długość wypowiedzi (~60 s w Twoim tempie), opis stylu dla AI.',
  ruch: 'Wpływa na: kiwanie i obroty głowy postaci, częstotliwość mrugania.',
  gesty: 'Zapisywane w profilu. Postać to głowa/popiersie — gesty rąk nie są animowane (brak modelu ciała).',
};
function scanCard(app, ui, kind) {
  const list = bh.profiles(kind).slice(0, 3);
  return sec(`${bh.KINDS[kind].icon} ${bh.KINDS[kind].label}`, h('div', { class: 'muted' }, WHAT[kind]),
    ...list.map((p) => profileBlock(app, p)),
    h('button', { class: list.length ? '' : 'primary', 'data-start': kind, onclick: () => { ui.run = kind; ui.result = null; ui.msg = ''; app.renderTab(); } }, list.length ? '↻ Zmierz ponownie' : '▶ Rozpocznij pomiar'));
}

function runPanel(app, ui) {
  const kind = ui.run; const instr = h('div', { class: 'scan-instr', 'data-instr': '' }, 'Przygotuj się…'); const live = h('div', { class: 'muted', 'data-live': '' });
  const bar = h('div', { class: 'bar' }, h('i', { style: 'width:0%' })); const video = h('video', { playsinline: true, muted: true, autoplay: true, style: `width:100%;max-width:360px;border-radius:12px;display:${kind === 'glos' ? 'none' : 'block'};margin:0 auto;transform:scaleX(-1)` });
  const text = h('div', { class: 'card', style: 'display:none;font-size:18px;line-height:1.5', 'data-read': '' }, READ_TEXT);
  const out = h('div', { 'data-result': '' });
  const ctrl = { stopped: false, stop() { this.stopped = true; } };
  const prog = (p) => { bar.firstChild.style.width = `${Math.round(clamp(p, 0, 1) * 100)}%`; };
  const start = h('button', { class: 'primary', 'data-go': '', onclick: async () => {
    start.disabled = true; out.replaceChildren();
    try {
      const res = kind === 'glos' ? await captureVoice({ instr, live, text, prog, ctrl }) : await captureMotion({ kind, video, instr, live, prog, ctrl });
      const p = await bh.saveScan(kind, res);
      out.append(profileBlock(app, p), res.quality.ok ? h('div', { class: 'ok-text' }, 'Pomiar poprawny. Zatwierdź, aby zaczął działać.') : h('div', { class: 'bad-text' }, 'Pomiar ma problemy — popraw warunki i powtórz krok.'));
      await say(res.quality.ok ? 'Gotowe. Sprawdź wynik i zatwierdź.' : `Trzeba powtórzyć. ${res.quality.issues[0] || ''}`);
    } catch (e) { out.append(h('div', { class: 'bad-text' }, `Nie udało się: ${e.message}`)); }
    start.disabled = false; start.textContent = '↻ Powtórz krok';
  } }, 'Start');
  return sec(`${bh.KINDS[kind].icon} Pomiar: ${bh.KINDS[kind].label}`, instr, bar, live, text, video, h('div', { class: 'row', style: 'gap:6px' }, start, h('button', { onclick: () => { ctrl.stop(); ui.run = null; app.renderTab(); } }, 'Zakończ')), out);
}

async function captureVoice({ instr, live, text, prog, ctrl }) {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
  const ac = new (window.AudioContext || window.webkitAudioContext)(); const src = ac.createMediaStreamSource(stream); const an = ac.createAnalyser(); an.fftSize = 2048; src.connect(an);
  const buf = new Float32Array(an.fftSize); let lvTimer = setInterval(() => { an.getFloatTimeDomainData(buf); let s = 0; for (const v of buf) s += v * v; const db = 20 * Math.log10(Math.sqrt(s / buf.length) + 1e-9); live.textContent = `Poziom: ${db.toFixed(0)} dB ${db < -45 ? '· za cicho' : db > -6 ? '· za głośno' : '· dobrze'}`; }, 200);
  const rec = async (secs) => {
    const mr = new MediaRecorder(stream); const ch = []; mr.ondataavailable = (e) => e.data.size && ch.push(e.data);
    mr.start(); const t0 = performance.now(); while (performance.now() - t0 < secs * 1000 && !ctrl.stopped) { await sleep(200); }
    await new Promise((r) => { mr.onstop = r; mr.stop(); });
    const ab = await new Blob(ch).arrayBuffer(); const au = await ac.decodeAudioData(ab); return { pcm: au.getChannelData(0), sr: au.sampleRate };
  };
  try {
    instr.textContent = 'Krok 1/2: przeczytaj na głos tekst poniżej — naturalnie, jak do klienta.'; text.style.display = 'block'; await say('Przeczytaj na głos tekst z ekranu, naturalnie, jak do klienta.');
    prog(0.05); const a = await rec(14); prog(0.5);
    instr.textContent = 'Krok 2/2: opowiedz swobodnie przez 15 sekund, czym się zajmujesz.'; text.style.display = 'none'; await say('Teraz opowiedz swobodnie, czym się zajmujesz.');
    const b = await rec(16); prog(0.95);
    const ra = bh.analyzeVoice(a.pcm, a.sr, { text: READ_TEXT }); const rb = bh.analyzeVoice(b.pcm, b.sr);
    // wysokość, intonacja, tempo, pauzy — z mowy swobodnej; słowa/min — z czytania
    const metrics = { ...rb.metrics, words_per_min: ra.metrics.words_per_min, read: { syllables_per_s: ra.metrics.syllables_per_s, f0_median_hz: ra.metrics.f0_median_hz } };
    const issues = [...new Set([...ra.quality.issues.map((x) => `Czytanie: ${x}`), ...rb.quality.issues.map((x) => `Mowa swobodna: ${x}`)])];
    prog(1); return { metrics, quality: { ok: !issues.length, score: Math.round((ra.quality.score + rb.quality.score) / 2), issues } };
  } finally { clearInterval(lvTimer); stream.getTracks().forEach((t) => t.stop()); ac.close(); }
}

async function captureMotion({ kind, video, instr, live, prog, ctrl }) {
  const stream = await scanner.openCamera(video); const frames = []; let stopT = null;
  try {
    instr.textContent = 'Ustaw telefon stabilnie, twarz w środku kadru' + (kind === 'gesty' ? ', dłonie widoczne przy twarzy.' : '.');
    await say(kind === 'gesty' ? 'Ustaw telefon tak, żeby było widać twarz i dłonie. Za chwilę opowiedz coś, gestykulując naturalnie.' : 'Ustaw telefon stabilnie. Za chwilę opowiedz coś swobodnie, patrząc jak zwykle.');
    const secs = 20; let t0 = null;
    stopT = await scanner.behaviorTracker(video, (f) => {
      if (t0 == null) t0 = f.t; const el = (f.t - t0) / 1000; prog(el / secs);
      const pose = f.P ? poseProxy(f.P) : null;
      frames.push({ t: f.t, yaw: pose ? Math.asin(clamp(pose.yaw / 0.45, -1, 1)) : NaN, pitch: pose ? pose.pitch / 0.3 : NaN, roll: 0, gaze: f.P ? bh.gazeFrom(f.P) : null, ear: f.P ? bh.eyeOpenness(f.P) : null, hands: f.hands, faceW: f.faceW });
      live.textContent = `${f.P ? 'twarz ✓' : 'twarz ✗ — wróć do kadru'}${kind === 'gesty' ? ` · dłonie: ${f.hands.length}` : ''} · ${Math.max(0, Math.ceil(secs - el))} s`;
    }, { hands: kind === 'gesty' });
    instr.textContent = 'Mów swobodnie przez 20 sekund (np. o swojej firmie).'; await say('Zaczynamy. Mów swobodnie.');
    const s0 = performance.now(); while (performance.now() - s0 < secs * 1000 + 500 && !ctrl.stopped) await sleep(250);
  } finally { stopT?.(); scanner.closeCamera(stream); }
  return kind === 'gesty' ? bh.analyzeHands(frames) : bh.analyzeMotion(frames);
}

function fidelityCard(app, ui) {
  const own = bh.current('glos'); const hist = bh.fidelityHistory('glos').slice(0, 5);
  const out = h('div', { 'data-fidelity': '' });
  return sec('🎯 Wierność Twojego głosu (klon ↔ Ty)', h('div', { class: 'muted' }, 'ALTER mówi zdanie Twoim klonem, mierzy je i porównuje z Twoim zatwierdzonym pomiarem głosu. Korekty stosujesz Ty.'),
    !own ? h('div', { class: 'muted' }, 'Najpierw zmierz i zatwierdź swój głos.') : h('button', { 'data-fidelity-run': '', onclick: async (e) => {
      e.target.disabled = true; out.textContent = 'Generuję zdanie Twoim klonem i mierzę…';
      try {
        const r = await apihub.synthMyVoice(READ_TEXT, 'pl', { speed: null });
        const ac = new (window.AudioContext || window.webkitAudioContext)(); const au = await ac.decodeAudioData(await r.blob.arrayBuffer()); ac.close();
        const cm = bh.analyzeVoice(au.getChannelData(0), au.sampleRate).metrics; const cmp = bh.compareVoice(own.metrics, cm);
        ui.fid = cmp; await bh.saveFidelity('glos', cmp); app.renderTab();
      } catch (err) { out.textContent = `Nie udało się: ${err.message}`; e.target.disabled = false; }
    } }, '▶ Zmierz wierność głosu'),
    ui.fid ? h('div', { class: 'card' }, h('b', {}, `Ocena: ${ui.fid.score}/100`), h('div', { class: 'muted' }, Object.entries(ui.fid.parts).map(([k, v]) => `${k}: ${v}`).join(' · ')),
      ...ui.fid.fixes.map((f) => h('div', {}, `• ${f.text}`)),
      ui.fid.fixes.some((f) => f.speedFactor) ? h('button', { class: 'primary', onclick: async () => { await bh.saveFidelity('glos', ui.fid, { apply: true }); ui.fid = null; toast('Korekta tempa zapisana.'); app.renderTab(); } }, 'Zastosuj korektę tempa') : null) : null,
    out, hist.length ? h('details', {}, h('summary', {}, `Historia pomiarów (${hist.length})`), ...hist.map((x) => h('div', { class: 'muted' }, `${fmtDate(x.created_at)} · ${x.score}/100 · tempo ×${x.diffs?.tempo_ratio} · wysokość ${x.diffs?.f0_pct}%${x.applied ? ' · korekta zastosowana' : ''}`))) : null,
    bh.voiceCorrection() ? h('div', { class: 'muted' }, `Aktywna korekta tempa: ×${bh.voiceCorrection()}`) : null);
}

function interviewCard(app) {
  const kinds = ['osobowosc', 'komunikacja', 'decyzje', 'negocjacje', 'wartosci'];
  return sec('🧭 Profil z wywiadów', h('div', { class: 'muted' }, 'Po każdym wywiadzie ALTER streszcza Twoje odpowiedzi. Zatwierdzony profil trafia do zasad Twojej reprezentacji (rozmowy, maile, agenci).'),
    ...kinds.map((k) => { const p = bh.profiles(k)[0]; const iv = Object.entries(engine.INTERVIEW_PROFILE).find(([, v]) => v === k)?.[0];
      return h('div', {}, h('div', { class: 'row' }, h('b', { class: 'grow' }, `${bh.KINDS[k].icon} ${bh.KINDS[k].label}`), iv ? h('button', { class: 'shrink', onclick: async () => { await engine.startInterview(iv); app.go('talk'); } }, p ? 'Wywiad ponownie' : 'Rozpocznij wywiad') : null), p ? profileBlock(app, p) : h('div', { class: 'muted' }, 'Jeszcze brak.')); }));
}

/** rc.6: pakiety ze Skanera Stwórcy (link HTTPS) → profil Stwórcy. Odszyfrowanie hasłem skanera, zapis w zaszyfrowanej bazie. */
function importCard(app) {
  const st = scanImport.status(); const n = st.filter((x) => x.ok).length;
  const pw = h('input', { type: 'password', placeholder: 'hasło skanera', 'data-scan-pw': '' }); const out = h('div', { class: 'muted', 'data-scan-out': '' });
  const file = h('input', { type: 'file', accept: '.zip,application/zip', multiple: true, style: 'display:none', 'data-scan-file': '', onchange: async () => {
    if (!pw.value) { out.textContent = 'Najpierw wpisz hasło skanera.'; return; }
    const lines = [];
    for (const f of file.files) { out.textContent = `Odszyfrowuję ${f.name}…`; try { const r = await scanImport.importPackage(new Uint8Array(await f.arrayBuffer()), pw.value); lines.push(`✓ ${r.title} · jakość ${r.score}/100 · ${(r.size / 1e6).toFixed(1)} MB`); } catch (e) { lines.push(`✗ ${f.name}: ${e.message}`); } }
    pw.value = ''; app.renderTab(); setTimeout(() => { const o = document.querySelector('[data-scan-out]'); if (o) o.textContent = lines.join('\n'); }, 50);
  } });
  return sec(`📥 Materiał ze Skanera Stwórcy — ${n}/10 etapów`,
    h('div', { class: 'bar' }, h('i', { style: `width:${n * 10}%` })),
    h('div', { class: 'muted', style: 'margin:6px 0' }, 'Zaimportuj zaszyfrowane pakiety (.zip) zapisane w Skanerze Stwórcy. Nagrania trafią do zaszyfrowanej pamięci telefonu i posłużą do budowy Twojej reprezentacji 3D oraz profilu zachowania. Nic nie jest wysyłane.'),
    ...st.map((x) => h('div', { class: 'row' }, h('span', { class: x.ok ? 'ok-text' : 'muted' }, x.ok ? '✓' : '○'), h('span', { class: 'grow' }, ` ${x.title}`), h('span', { class: 'muted' }, x.ok ? `${x.score}/100` : 'brak'))),
    h('button', { class: 'primary', style: 'margin:6px 0', 'data-live-scanner': '', onclick: () => openLiveScanner(app) }, '📷 Skaner na żywo — 10 etapów (podgląd kamery)'),
    pw, h('div', { class: 'row', style: 'margin-top:6px' }, h('button', { onclick: () => file.click() }, 'Importuj pakiety skanu (.zip)…'), file),
    h('pre', { style: 'white-space:pre-wrap;margin:6px 0 0' }, out));
}

/** Skaner Stwórcy wewnątrz aplikacji: kamera na żywo (uprawnienia aplikacji), wyniki trafiają prosto do profilu (bez plików). */
function openLiveScanner(app) {
  globalThis.__alterScanImport = (bytes, pw) => scanImport.importPackage(bytes, pw);
  const close = () => { wrap.remove(); delete globalThis.__alterScanImport; app.renderTab(); };
  const fr = h('iframe', { src: 'skaner/index.html', allow: 'camera; microphone; fullscreen', style: 'border:0;width:100%;height:calc(100% - 52px);background:#fff' });
  const wrap = h('div', { 'data-live-scanner-frame': '', style: 'position:fixed;inset:0;z-index:9999;background:#0e2a30' },
    h('div', { class: 'row', style: 'height:52px;padding:0 10px;color:#fff;align-items:center' }, h('b', { class: 'grow' }, 'Skaner Stwórcy'), h('button', { class: 'shrink', onclick: close }, '✕ Zamknij')), fr);
  document.body.append(wrap);
}
