// ALTER AI — interfejs (jeden kod dla Android, iOS i przeglądarki).
import './styles.css';
import { Capacitor } from '@capacitor/core';
import { App as CapApp } from '@capacitor/app';
import { Filesystem, Directory, Encoding } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import * as store from './store.js';
import * as engine from './engine.js';
import * as voice from './voice.js';
import * as notify from './notify.js';
import * as floating from './floating.js';
import * as identity from './identity.js';
import { PortraitAvatar, analyzePhoto, bubbleImage } from './avatar.js';
import { Face3DAvatar } from './face3d.js';
import * as scanner from './scanner.js';
import { toPixels } from './facegeo.js';
import { MODES, detectConflicts, diffLines, brainToText, parseBrainText } from './brains.js';
import { PROVIDERS, listModels, pickModels } from './providers.js';
import { MEMORY_CATEGORIES, MEMORY_KINDS, searchMemories } from './memory.js';
import { formatDatePL } from './intents.js';
import * as apihub from './apihub.js';
import { LANGS } from './lang.js';
import { visemeTimeline } from './visemes.js';
import { resolve as resolveEmotion, guessEmotion } from './emotion.js';
import * as agent from './agent.js';
import * as learning from './learning.js';
import * as cardM from './card.js';
import QRCode from 'qrcode';

const APP_VERSION = '0.4.0';
const $app = document.getElementById('app');
const ui = { tab: 'talk', avatar: null, handsFree: false, busy: false, abort: null, photo: null, face: null, bgAt: 0, muted: false };

// ---------- pomocnicze ----------
// append/replaceChildren przyjmują też tablice i pomijają null/false (cała klasa błędów „[object HTMLDivElement]” / „null”).
{
  const norm = (k) => k.flat(Infinity).filter((x) => x != null && x !== false);
  const ap = Element.prototype.append, rc = Element.prototype.replaceChildren;
  Element.prototype.append = function (...k) { return ap.apply(this, norm(k)); };
  Element.prototype.replaceChildren = function (...k) { return rc.apply(this, norm(k)); };
}
function h(tag, attrs = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === false || v == null) continue;
    if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === 'class') el.className = v;
    else if (k === 'value') el.value = v;
    else if (k === 'checked') el.checked = !!v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat(Infinity)) if (kid != null && kid !== false) el.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
  return el;
}
function toast(text, ms = 3200) {
  const t = h('div', { class: 'toast' }, text);
  document.body.append(t);
  setTimeout(() => t.remove(), ms);
}
const fmtDate = (s) => (s ? new Date(s).toLocaleString('pl-PL', { day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit' }) : '—');
const prefs = () => engine.prefs();
async function setPrefs(patch) { await store.setSetting('prefs', { ...prefs(), ...patch }); }

async function shareFile(name, text) {
  if (Capacitor.isNativePlatform()) {
    const r = await Filesystem.writeFile({ path: name, data: text, directory: Directory.Cache, encoding: Encoding.UTF8 });
    await Share.share({ title: name, url: r.uri, dialogTitle: 'Zapisz lub wyślij plik' });
  } else {
    const a = h('a', { href: URL.createObjectURL(new Blob([text], { type: 'application/json' })), download: name });
    document.body.append(a); a.click(); a.remove();
  }
}

// ---------- blokada PIN ----------
async function boot() {
  const { hasPin } = await store.init();
  renderLock(hasPin);
}

function renderLock(hasPin) {
  $app.replaceChildren();
  const pin = h('input', { type: 'password', inputmode: 'numeric', maxlength: 8, placeholder: '••••', autocomplete: 'off' });
  const pin2 = h('input', { type: 'password', inputmode: 'numeric', maxlength: 8, placeholder: 'powtórz', autocomplete: 'off' });
  const msg = h('div', { class: 'muted' }, hasPin ? 'Wpisz PIN, aby odblokować ALTER.' : 'Ustaw PIN (4–8 cyfr). Szyfruje on całą pamięć, zdjęcia i głos na tym urządzeniu. Bez PIN-u danych nie da się odzyskać.');
  const go = async () => {
    try {
      if (hasPin) await store.unlock(pin.value);
      else {
        if (pin.value !== pin2.value) throw new Error('PIN-y się różnią.');
        await store.setupPin(pin.value);
        await store.logEvent('owner.pin_set');
      }
      await afterUnlock();
    } catch (e) { msg.textContent = e.message; msg.style.color = 'var(--red)'; pin.value = ''; }
  };
  pin.addEventListener('keydown', (e) => e.key === 'Enter' && (hasPin ? go() : pin2.focus()));
  pin2.addEventListener('keydown', (e) => e.key === 'Enter' && go());
  $app.append(h('div', { class: 'lock' },
    h('div', { class: 'logo' }, 'ALTER'),
    h('div', { class: 'muted' }, 'Prywatny cyfrowy odpowiednik właściciela'),
    pin, hasPin ? null : pin2,
    h('button', { class: 'primary', onclick: go }, hasPin ? 'Odblokuj' : 'Ustaw PIN i zacznij'),
    msg,
    hasPin ? h('button', { class: 'ghost', onclick: () => restoreFromBackup() }, 'Przywróć z kopii zapasowej') : h('button', { class: 'ghost', onclick: () => restoreFromBackup() }, 'Mam kopię z innego urządzenia'),
  ));
  setTimeout(() => pin.focus(), 50);
}

async function restoreFromBackup() {
  const inp = h('input', { type: 'file', accept: '.json,application/json' });
  inp.onchange = async () => {
    const f = inp.files[0]; if (!f) return;
    const p = prompt('PIN, którym zaszyfrowano kopię:');
    if (!p) return;
    try {
      await store.importBackup(JSON.parse(await f.text()), p);
      toast('Kopia przywrócona.');
      await afterUnlock();
    } catch (e) { toast(e.message); }
  };
  inp.click();
}

async function afterUnlock() {
  await engine.ensureDefaults();
  voice.configure({ rate: prefs().voiceRate || 1.0, lang: LANGS[apihub.hub().sttLang || 'pl']?.bcp || 'pl-PL' });
  await notify.init(onNotification);
  await notify.createChannel();
  const re = await notify.rescheduleAll(store.all('tasks'));
  if (re.length) await store.logEvent('reminders.rescheduled', { count: re.length });
  if (!ui.hooked) { ui.hooked = true; voice.onState(onVoiceState); await floating.onEvent(onFloatingEvent); }
  await loadPrimaryPhoto();
  await store.logEvent('app.unlocked', { version: APP_VERSION, platform: Capacitor.getPlatform() });
  renderShell();
  greetIfDue();
}

// ---------- powłoka i zakładki ----------
const TABS = [
  ['talk', '◉', 'Rozmowa'], ['memory', '❖', 'Pamięć'], ['tasks', '☑', 'Zadania'], ['brain', '✦', 'Mózg'], ['me', '☺', 'Ja'], ['settings', '⚙', 'Ustawienia'],
];
function renderShell() {
  const header = h('header', { class: 'top' }, h('button', { class: 'burger', onclick: openDrawer, 'aria-label': 'Panel boczny' }, '☰'), h('div', { class: 'title' }, 'ALTER'), h('div', { class: 'state' }, MODES[prefs().mode || 'enhanced']?.label || ''));
  $app.replaceChildren(header, h('main', { id: 'main' }), h('nav', { class: 'tabs' }, TABS.map(([id, i, l]) => h('button', { class: ui.tab === id ? 'on' : '', onclick: () => go(id) }, h('span', { class: 'i' }, i), l))));
  renderTab();
}

// ---------- PANEL BOCZNY Z DODATKAMI ----------
const DRAWER = [
  ['UCZMY SIĘ RAZEM', [
    ['learn', '🎓', 'Naucz mnie siebie', 'Kliknij — zadam Ci pytania o Ciebie, Twoje cele, biznes i styl. Każdą odpowiedź zapamiętam.'],
    ['knowledge', '📥', 'Wklej mi wiedzę', 'Wklej notatki, dokument, artykuł — wyciągnę najważniejsze fakty, pokażę i zapiszę w pamięci.'],
    ['analyze', '🧩', 'Analizujmy razem', 'Podaj temat lub decyzję — przejdziemy przez cel, fakty, ryzyka i następny krok.'],
    ['converse', '💬', 'Porozmawiajmy', 'Rozmowa głosowa bez rąk. Mów, dyskutuj, kłóć się ze mną — ja słucham i odpowiadam.'],
    ['growth', '🌱', 'Rozwój mózgu', 'Pokażę, czego mi brakuje i co mi wkleić, żebym był mądrzejszy. Sam zaproponuję nową wersję mózgu.'],
    ['style', '🧠', 'Mój styl myślenia', 'Uczę się, jak myślisz, mówisz, negocjujesz i decydujesz. Do mózgu wchodzi tylko to, co zatwierdzisz.'],
  ]],
  ['MOJA POSTAĆ', [
    ['scan', '📷', 'Skaner twarzy i mimiki', 'Prowadzę Cię głosem: obroty głowy, 10 Twoich min, mowa. Powstaje Twój prawdziwy profil mimiki.'],
    ['mirror', '🪞', 'Lustro na żywo', 'Ruszasz twarzą — Twoja postać 3D robi to samo w czasie rzeczywistym.'],
    ['avatar3d', '🧑', 'Postać 2.5D / 3D', 'Wygląd ALTER: portret albo cała głowa 3D; kadr głowa lub z tułowiem.'],
    ['me', '🫧', 'Zdjęcia, głos, pływająca głowa', 'Materiały tożsamości i głowa nad innymi aplikacjami.'],
    ['apihub', '🗣', 'Mój głos (klon)', 'ALTER mówi Twoim głosem w 17 językach — przez Twój serwer głosu. Test i konfiguracja.'],
  ]],
  ['MÓJ ŚWIAT', [
    ['spirit', '✨', 'Mój duch i styl', 'Twoje wartości i prawdziwe sukcesy — na nich buduję Twoją wiarę w siebie.'],
    ['screen', '👁', 'ALTER widzi ekran', 'Pomagam w aplikacji, której właśnie używasz (Android).'],
    ['briefing', '☀', 'Poranny briefing', 'Priorytety na dziś z Twoich zadań.'],
    ['agent', '⚡', 'Agent — działania', 'Maile, WhatsApp, SMS, telefon, kalendarz, nawigacja. Ja przygotowuję, Ty zatwierdzasz jednym kliknięciem.'],
    ['card', '🌍', 'Wizytówka AI (moduł 15)', 'Twój przedstawiciel dla klientów w wielu językach. Ty decydujesz, co wolno mu pokazać.'],
  ]],
  ['SYSTEM', [
    ['brain', '✦', 'Mózg i modele AI', 'Instrukcje, wersje, klucze, routing.'],
    ['apihub', '🔌', 'API Hub — silniki', 'Wymiana modeli, głosu, słuchu i postaci bez przebudowy aplikacji.'],
    ['settings', '🔒', 'Bezpieczeństwo i koszty', 'Wyłącznik, kopia, dane, historia.'],
  ]],
];
function openDrawer() {
  const close = () => { back.remove(); dr.remove(); };
  const back = h('div', { class: 'drawer-back', onclick: close });
  const av = h('div', { class: 'av' });
  if (ui.photo) av.style.backgroundImage = `url(${ui.photo.src})`;
  const act = (id) => {
    close();
    if (id === 'briefing') { go('talk'); send(briefingRequest('poranny'), 'tekst'); }
    else if (id === 'converse') { go('talk'); setTimeout(() => { if (!ui.handsFree) toggleHandsFree(); }, 300); }
    else go(id);
  };
  const dr = h('div', { class: 'drawer' },
    h('div', { class: 'who' }, av, h('div', {}, h('div', { style: 'font-weight:650' }, 'ALTER — mój drugi mózg'), h('div', { class: 'muted' }, `Mózg v${engine.activeBrain().version} · ${MODES[prefs().mode || 'enhanced']?.label} · pamięć: ${store.all('memories').length}`))),
    DRAWER.map(([sec, items]) => [h('div', { class: 'muted', style: 'margin:10px 4px 4px;letter-spacing:1px' }, sec),
      items.map(([id, ic, t, d]) => h('div', { class: 'item', onclick: () => act(id) }, h('div', { class: 'ic' }, ic), h('div', {}, h('div', { style: 'font-weight:600' }, t), h('div', { class: 'd' }, d))))]),
    h('div', { class: 'sep' }),
    h('div', { class: 'muted', style: 'margin:0 4px 6px' }, 'TRYB'),
    h('div', { class: 'seg', style: 'padding:0 4px' }, Object.entries(MODES).map(([k, v]) => h('button', { class: (prefs().mode || 'enhanced') === k ? 'on' : '', onclick: async () => { await setPrefs({ mode: k }); close(); renderShell(); } }, v.label))));
  document.body.append(back, dr);
}
function go(tab) { try { ui.cleanup?.(); } catch { /* brak */ } ui.cleanup = null; ui.tab = tab; renderShell(); }
function renderTab() {
  const m = document.getElementById('main');
  m.replaceChildren();
  ({ talk: renderTalk, memory: renderMemory, tasks: renderTasks, brain: renderBrain, me: renderMe, settings: renderSettings, growth: renderGrowth, spirit: renderSpirit, screen: renderScreen, avatar3d: renderAvatarMode, scan: renderScan, mirror: renderMirror, learn: renderLearn, knowledge: renderKnowledge, analyze: renderAnalyze, apihub: renderApiHub, style: renderStyle, agent: renderAgent, card: renderCard })[ui.tab](m);
}

// ---------- ROZMOWA ----------
let chatEl, partialEl, micEl, micBtn, statusChip;
function renderTalk(m) {
  const canvas = h('canvas');
  const mode = prefs().mode || 'enhanced';
  statusChip = h('div', { class: 'modechip', onclick: cycleMode }, MODES[mode]?.label || mode);
  micEl = h('div', { class: 'mic' }, 'mikrofon wył.');
  const label = h('div', { class: 'label' }, ui.photo ? 'Portret 2.5D — wersja tymczasowa (nie model 3D)' : 'Brak zdjęcia — dodaj w zakładce „Ja”');
  const stage = h('div', { class: 'stage', onclick: interrupt }, canvas, statusChip, micEl, label);
  chatEl = h('div', { class: 'chat' });
  partialEl = h('div', { class: 'partial' });
  const ta = h('textarea', { placeholder: 'Napisz albo naciśnij mikrofon…', rows: 1 });
  ta.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); submit(); } });
  const submit = () => { const t = ta.value.trim(); if (!t) return; ta.value = ''; send(t, 'tekst'); };
  micBtn = h('button', { class: `mic-btn${ui.handsFree ? ' hands' : ''}`, title: 'Dotknij: jedna wypowiedź. Przytrzymaj: rozmowa bez rąk.' }, '🎙');
  let pressT;
  micBtn.addEventListener('pointerdown', () => { pressT = setTimeout(() => { pressT = null; toggleHandsFree(); }, 600); });
  micBtn.addEventListener('pointerup', () => { if (pressT) { clearTimeout(pressT); pressT = null; startListening(); } });
  const sendBtn = h('button', { class: 'primary', onclick: submit }, '➤');
  m.append(h('div', { class: 'talk' }, stage, chatEl, partialEl, h('div', { class: 'inputbar' }, micBtn, ta, sendBtn)));
  ui.avatar?.stop();
  const want3d = prefs().avatarMode === '3d';
  if (want3d && ui.profile && ui.scanImg) {
    ui.avatar = new Face3DAvatar(canvas, { framing: prefs().framing || 'head' });
    const av3 = ui.avatar;
    av3.setFaceFromPixels(ui.scanImg, Float32Array.from(ui.profile.neutral), ui.profile.w, ui.profile.h, ui.profile).then(() => applySideViews(av3)).then((n) => { if (n) label.textContent = label.textContent.replace('głowa: kształt ogólny', `boki twarzy: ${n} ujęcia ze skanu`); }).catch((e) => toast(`3D: ${e.message}`));
    label.textContent = `Postać 3D ze skanu · Twoja mimika (${Object.keys(ui.profile.expressions || {}).length} min) · głowa: kształt ogólny`;
  } else if (want3d && ui.photo && ui.face?.landmarks) {
    ui.avatar = new Face3DAvatar(canvas, { framing: prefs().framing || 'head' });
    ui.avatar.setFace(ui.photo, ui.face.landmarks).catch((e) => toast(`3D: ${e.message}`));
    label.textContent = 'Postać 3D ze zdjęcia · mimika zastępcza — zrób skan twarzy (panel ☰)';
  } else {
    ui.avatar = new PortraitAvatar(canvas);
    if (ui.photo) ui.avatar.setPhoto(ui.photo, ui.face); else ui.avatar.start();
  }
  const msgs = store.all('messages').sort((a, b) => a.created_at.localeCompare(b.created_at)).slice(-60);
  if (!msgs.length) chatEl.append(bubble('assistant', 'Jestem ALTER. Mów albo pisz. Działają już: „zapamiętaj …”, „przypomnij mi jutro o 9 …”, „dodaj zadanie …”, „co ustaliliśmy w sprawie …”. Rozmowę z modelem AI włączysz, wklejając klucz w Mózg → Modele.'));
  for (const msg of msgs) chatEl.append(bubble(msg.role, msg.content, msg.meta, msg.id));
  chatEl.scrollTop = chatEl.scrollHeight;
}

function bubble(role, text, meta = {}, id = null) {
  const body = h('div', {}, text);
  const el = h('div', { class: `msg ${role}` }, body);
  if (role === 'assistant' && meta && (meta.provider || meta.kind)) {
    const parts = [];
    if (meta.provider) parts.push(h('span', {}, `${PROVIDERS[meta.provider]?.label || meta.provider} · ${meta.model || ''}${meta.tier ? ` · ${meta.tier}` : ''}`));
    if (meta.kind === 'action') parts.push(h('span', { class: 'badge green' }, 'wykonane w aplikacji'));
    if (meta.sources?.length) parts.push(h('span', {}, `pamięć: ${meta.sources.length} wpis.`));
    if (id && meta.kind !== 'action') {
      parts.push(h('button', { onclick: () => saveAsMemory(text) }, 'zapamiętaj'));
      parts.push(h('button', { onclick: () => correct(id) }, 'popraw'));
    }
    el.append(h('div', { class: 'meta' }, parts));
  }
  if (role === 'assistant' && meta?.actions?.length) el.append(meta.actions.map((a) => actionCard(a)));
  el._body = body;
  return el;
}

async function saveAsMemory(text) {
  const c = prompt('Zapisz w pamięci (możesz skrócić):', text.slice(0, 500));
  if (!c) return;
  await store.put('memories', { content: c, category: 'ustalenia', kind: 'wniosek', status: 'aktywny', source: 'odpowiedź ALTER zatwierdzona przez właściciela' });
  toast('Zapisane jako wniosek agenta.');
}
async function correct(id) {
  const c = prompt('Co było nie tak? Twoja korekta trafi do mózgu i będzie uwzględniana:');
  if (!c) return;
  await engine.saveCorrection(id, c);
  toast('Korekta zapisana.');
}

function cycleMode() {
  const keys = Object.keys(MODES);
  const next = keys[(keys.indexOf(prefs().mode || 'enhanced') + 1) % keys.length];
  setPrefs({ mode: next }).then(() => { statusChip.textContent = MODES[next].label; toast(`Tryb: ${MODES[next].label}`); });
}

async function send(text, source, opts = {}) {
  if (ui.busy) interrupt();
  ui.busy = true;
  const ctrl = new AbortController();
  ui.abort = ctrl;
  if (ui.tab === 'talk' && chatEl) chatEl.append(bubble('user', text));
  const ab = bubble('assistant', '…');
  if (ui.tab === 'talk' && chatEl) { chatEl.append(ab); chatEl.scrollTop = chatEl.scrollHeight; }
  const speakOn = !ui.muted && (source === 'głos' || prefs().autoSpeak);
  const token = voice.newSpeechToken();
  let streamed = false, emoted = false;
  const splitter = voice.sentenceSplitter((s) => speakOn && voice.speak(s, { token }));
  try {
    const res = await engine.handleInput(text, {
      source, signal: ctrl.signal, getScreen: floating.supported() ? floating.getScreen : null, modeOverride: opts.modeOverride || null,
      onDelta: (d, full, info) => {
        if (info?.emotion) { playEmotion(info.emotion); emoted = true; return; }
        if (info?.action) return;
        if (info?.status) { ab._body.textContent = info.status; return; }
        if (info?.switching) { ab._body.textContent = `Zmieniam dostawcę (${PROVIDERS[info.switching]?.label} nie odpowiada)…`; return; }
        if (!d) return;
        streamed = true;
        ab._body.textContent = full;
        splitter.push(d);
        if (chatEl) chatEl.scrollTop = chatEl.scrollHeight;
      },
    });
    if (res.kind === 'stop') { await voice.stopAll(); ab.remove(); setHandsFree(false); return; }
    if (res.kind === 'aborted') { ab.remove(); return; }
    const fin = bubble('assistant', res.content, res, res.id);
    ab.replaceWith(fin);
    if (!emoted && !res.emotions?.length && res.content) { const g = guessEmotion(res.content); if (g) playEmotion(g); }
    if (streamed) splitter.flush(); else if (speakOn && res.content) voice.speak(res.content, { token });
    if (chatEl) chatEl.scrollTop = chatEl.scrollHeight;
  } catch (e) {
    ab._body.textContent = `Błąd: ${e.message}`;
  } finally {
    ui.busy = false;
    ui.abort = null;
    maybeListenAgain();
  }
}

function interrupt() {
  if (ui.abort) { ui.abort.abort(); ui.abort = null; }
  voice.stopSpeaking();
  ui.busy = false;
}

async function startListening() {
  try {
    interrupt();
    await voice.listenOnce((text) => {
      if (text) send(text, 'głos');
      else maybeListenAgain(800);
    });
  } catch (e) { toast(e.message); setHandsFree(false); }
}
function setHandsFree(on) {
  ui.handsFree = on;
  micBtn?.classList.toggle('hands', on);
  if (!on) voice.stopListening();
}
function toggleHandsFree() {
  setHandsFree(!ui.handsFree);
  toast(ui.handsFree ? 'Rozmowa bez rąk: włączona. Powiedz „stop”, aby zakończyć.' : 'Rozmowa bez rąk: wyłączona.');
  if (ui.handsFree) startListening();
}
let relistenTimer;
function maybeListenAgain(delay = 400) {
  clearTimeout(relistenTimer);
  if (!ui.handsFree) return;
  relistenTimer = setTimeout(() => {
    if (ui.handsFree && !ui.busy && !voice.isSpeaking() && !voice.isListening()) startListening();
  }, delay);
}

function onVoiceState(s) {
  if (s.level !== undefined && s.utterance === undefined && s.partial === undefined && !s.word) { ui.avatar?.setAudioLevel?.(s.level); return; }
  if (s.utterance) ui.avatar?.speakVisemes?.(visemeTimeline(s.utterance.text, s.utterance.lang, s.utterance.durationMs), performance.now(), s.utterance.durationMs);
  if (s.voiceFallback) toast(`Twój głos chwilowo niedostępny (${s.voiceFallback}) — mówię głosem systemu.`);
  if (micEl) { micEl.textContent = s.listening ? '● słucham' : 'mikrofon wył.'; micEl.classList.toggle('on', s.listening); }
  micBtn?.classList.toggle('on', s.listening);
  if (partialEl) partialEl.textContent = s.partial || '';
  ui.avatar?.setState({ speaking: s.speaking, listening: s.listening, word: s.word });
  floating.setState(s.speaking ? 'speaking' : s.listening ? 'listening' : 'idle');
  if (!s.speaking && !s.listening) maybeListenAgain(500);
}

async function onFloatingEvent(type, data) {
  if (type === 'tap') { if (ui.tab !== 'talk') go('talk'); setTimeout(startListening, 300); }
  if (type === 'mute') { ui.muted = !!data?.muted; if (ui.muted) voice.stopSpeaking(); }
}

async function onNotification(taskId, how) {
  if (taskId === '__briefing__') { if (how === 'tap') { go('talk'); send(briefingRequest('poranny'), 'powiadomienie'); } return; }
  const t = store.get('tasks', taskId);
  if (!t) return;
  await store.put('tasks', { ...t, notified_at: new Date().toISOString() });
  await store.logEvent('reminder.fired', { id: taskId, how });
  if (how === 'tap') { go('tasks'); }
}

function greetIfDue() {
  const b = engine.briefingData();
  if (b.overdue.length) toast(`Masz ${b.overdue.length} zaległych przypomnień/zadań — zobacz „Zadania”.`, 5000);
}

function briefingRequest(kind) {
  const b = engine.briefingData();
  const L = (arr) => arr.map((t) => `- ${t.title} [${t.status}]${t.remind_at || t.due_at ? ` (${formatDatePL(t.remind_at || t.due_at)})` : ''}`).join('\n') || '- brak';
  if (kind === 'poranny') return `Przygotuj mój poranny briefing: najważniejsze zadania, pilne sprawy, blokery, decyzje do podjęcia. Dane z aplikacji:\nDziś:\n${L(b.today)}\nZaległe:\n${L(b.overdue)}\nZablokowane / wymagają zgody:\n${L(b.blocked)}\nWszystkie otwarte: ${b.open.length}.`;
  return `Przygotuj wieczorne podsumowanie: co wykonane, czego nie wykonano, co dało rezultat, co poprawić, od czego zacząć jutro. Dane z aplikacji:\nWykonane dziś:\n${L(b.doneToday)}\nZaległe:\n${L(b.overdue)}\nOtwarte: ${b.open.length}.`;
}

// ---------- PAMIĘĆ ----------
function renderMemory(m) {
  const q = h('input', { placeholder: 'Szukaj w pamięci…' });
  const list = h('div');
  const draw = () => {
    const items = store.all('memories');
    const shown = q.value.trim() ? searchMemories(items, q.value, { limit: 50 }) : items.sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, 100);
    list.replaceChildren(...(shown.length ? shown.map(memCard) : [h('div', { class: 'muted' }, 'Brak wpisów.')]));
  };
  const memCard = (x) => h('div', { class: 'card' },
    h('div', { class: 'list-item' }, h('div', { class: 'grow' },
      h('div', {}, h('span', { class: `badge ${x.kind === 'fakt' ? 'green' : x.kind === 'deklaracja' ? 'gold' : x.kind === 'korekta' ? 'red' : 'amber'}` }, MEMORY_KINDS[x.kind] || x.kind), h('span', { class: 'badge' }, x.category), x.status !== 'aktywny' ? h('span', { class: 'badge' }, x.status) : null),
      h('div', { class: 't', style: 'margin-top:6px' }, x.content),
      h('div', { class: 'muted', style: 'margin-top:4px' }, `${fmtDate(x.created_at)} · źródło: ${x.source || '—'}`))),
    h('div', { class: 'small-btns' },
      h('button', { onclick: async () => { const c = prompt('Edytuj wpis:', x.content); if (c) { await store.put('memories', { ...x, content: c }); await store.logEvent('memory.edited', { id: x.id }); draw(); } } }, 'Edytuj'),
      h('button', { onclick: async () => { const k = prompt(`Rodzaj (${Object.keys(MEMORY_KINDS).join(', ')}):`, x.kind); if (k && MEMORY_KINDS[k]) { await store.put('memories', { ...x, kind: k }); draw(); } } }, 'Rodzaj'),
      h('button', { onclick: async () => { await store.put('memories', { ...x, status: x.status === 'aktywny' ? 'archiwum' : 'aktywny' }); draw(); } }, x.status === 'aktywny' ? 'Archiwizuj' : 'Przywróć'),
      h('button', { class: 'danger', onclick: async () => { if (confirm('Usunąć ten wpis na stałe?')) { await store.del('memories', x.id); await store.logEvent('memory.deleted', { id: x.id }); draw(); } } }, 'Usuń')));
  q.addEventListener('input', draw);
  const content = h('textarea', { placeholder: 'Nowy wpis do pamięci…' });
  const cat = h('select', {}, MEMORY_CATEGORIES.map((c) => h('option', { value: c }, c)));
  cat.value = 'ustalenia';
  const kind = h('select', {}, Object.entries(MEMORY_KINDS).filter(([k]) => k !== 'korekta').map(([k, v]) => h('option', { value: k }, v)));
  kind.value = 'deklaracja';
  m.append(
    h('h2', {}, 'Pamięć'),
    h('div', { class: 'muted' }, `${store.all('memories').length} wpisów · trwała, szyfrowana, niezależna od modelu AI`),
    h('div', { style: 'height:10px' }), q,
    h('h3', {}, 'Dodaj'),
    h('div', { class: 'card' }, content, h('div', { class: 'row', style: 'margin-top:8px' }, cat, kind),
      h('div', { class: 'row', style: 'margin-top:8px' }, h('button', { class: 'primary', onclick: async () => { if (!content.value.trim()) return; await store.put('memories', { content: content.value.trim(), category: cat.value, kind: kind.value, status: 'aktywny', source: 'wpis ręczny' }); content.value = ''; toast('Zapisane.'); draw(); } }, 'Zapisz'),
        h('button', { class: 'ghost', onclick: () => shareFile(`alter-pamiec-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(store.all('memories'), null, 2)) }, 'Eksportuj (jawny JSON)'))),
    h('h3', {}, 'Wpisy'), list);
  draw();
}

// ---------- ZADANIA ----------
const STATUSES = ['zaplanowane', 'w_toku', 'wykonane', 'zweryfikowane', 'zablokowane', 'wymaga_zgody', 'anulowane'];
function renderTasks(m) {
  let filter = 'otwarte';
  const list = h('div');
  const seg = h('div', { class: 'seg' });
  const draw = () => {
    seg.replaceChildren(...['otwarte', 'wykonane', 'wszystkie'].map((f) => h('button', { class: f === filter ? 'on' : '', onclick: () => { filter = f; draw(); } }, f)));
    let items = store.all('tasks');
    if (filter === 'otwarte') items = items.filter((t) => !['wykonane', 'zweryfikowane', 'anulowane'].includes(t.status));
    if (filter === 'wykonane') items = items.filter((t) => ['wykonane', 'zweryfikowane'].includes(t.status));
    items.sort((a, b) => (a.remind_at || a.due_at || 'z').localeCompare(b.remind_at || b.due_at || 'z'));
    list.replaceChildren(...(items.length ? items.map(card) : [h('div', { class: 'muted' }, 'Brak zadań.')]));
  };
  const card = (t) => {
    const late = (t.remind_at || t.due_at) && new Date(t.remind_at || t.due_at) < new Date() && !['wykonane', 'zweryfikowane', 'anulowane'].includes(t.status);
    return h('div', { class: `card ${late ? 'warn' : ''}` },
      h('div', {}, h('span', { class: `badge ${t.status === 'wykonane' || t.status === 'zweryfikowane' ? 'green' : t.status === 'zablokowane' ? 'red' : 'gold'}` }, t.status), t.kind === 'przypomnienie' ? h('span', { class: 'badge' }, 'przypomnienie') : null, late ? h('span', { class: 'badge amber' }, 'po terminie') : null),
      h('div', { class: 't', style: 'margin:6px 0 4px;font-weight:600' }, t.title),
      t.remind_at ? h('div', { class: 'muted' }, `Przypomnienie: ${formatDatePL(t.remind_at)} · powiadomienie: ${t.notification?.scheduled ? (t.notification.channel === 'system' ? 'ustawione w systemie' : 'tylko przy otwartej aplikacji') : `NIE (${t.notification?.reason || 'brak'})`}${t.notified_at ? ` · dostarczone ${fmtDate(t.notified_at)}` : ''}`) : null,
      t.due_at ? h('div', { class: 'muted' }, `Termin: ${formatDatePL(t.due_at)}`) : null,
      t.next_step ? h('div', { class: 'muted' }, `Następny krok: ${t.next_step}`) : null,
      t.expected_result ? h('div', { class: 'muted' }, `Oczekiwany rezultat: ${t.expected_result}`) : null,
      h('div', { class: 'small-btns' },
        h('button', { onclick: () => setStatus(t, 'wykonane') }, '✓ Wykonane'),
        h('button', { onclick: () => setStatus(t, 'zweryfikowane') }, 'Zweryfikowane'),
        h('button', { onclick: () => { const s = prompt(`Status (${STATUSES.join(', ')}):`, t.status); if (s && STATUSES.includes(s)) setStatus(t, s); } }, 'Status'),
        h('button', { onclick: async () => { const n = prompt('Następny krok:', t.next_step || ''); if (n == null) return; const r = prompt('Oczekiwany rezultat:', t.expected_result || ''); await store.put('tasks', { ...t, next_step: n, expected_result: r ?? t.expected_result }); draw(); } }, 'Szczegóły'),
        h('button', { class: 'danger', onclick: async () => { if (!confirm('Usunąć zadanie?')) return; await notify.cancelTask(t); await store.del('tasks', t.id); draw(); } }, 'Usuń')));
  };
  const setStatus = async (t, s) => {
    if (['wykonane', 'zweryfikowane', 'anulowane'].includes(s)) await notify.cancelTask(t);
    await store.put('tasks', { ...t, status: s });
    await store.logEvent('task.status', { id: t.id, status: s });
    draw();
  };
  const title = h('input', { placeholder: 'Co trzeba zrobić?' });
  const when = h('input', { type: 'datetime-local' });
  const asReminder = h('input', { type: 'checkbox', checked: true, style: 'width:auto' });
  m.append(
    h('h2', {}, 'Zadania i przypomnienia'),
    h('div', { class: 'row' }, h('button', { onclick: () => { go('talk'); send(briefingRequest('poranny'), 'tekst'); } }, '☀ Poranny briefing'), h('button', { onclick: () => { go('talk'); send(briefingRequest('wieczorny'), 'tekst'); } }, '☾ Podsumowanie dnia')),
    h('h3', {}, 'Nowe'),
    h('div', { class: 'card' }, title, h('div', { class: 'row', style: 'margin-top:8px' }, when),
      h('label', { class: 'row', style: 'margin-top:8px;gap:8px' }, h('span', { class: 'shrink' }, asReminder), h('span', { class: 'muted' }, 'przypomnij powiadomieniem o tej godzinie')),
      h('button', { class: 'primary', style: 'margin-top:8px;width:100%', onclick: async () => {
        if (!title.value.trim()) return;
        const at = when.value ? new Date(when.value) : null;
        let t = await store.put('tasks', { title: title.value.trim(), status: 'zaplanowane', importance: 2, [asReminder.checked && at ? 'remind_at' : 'due_at']: at ? at.toISOString() : null, kind: asReminder.checked && at ? 'przypomnienie' : 'zadanie' });
        if (t.remind_at) { const sch = await notify.scheduleTask(t); t = await store.put('tasks', { ...t, notification: sch }); toast(sch.scheduled ? 'Przypomnienie ustawione.' : `Powiadomienie nieustawione: ${sch.reason}`); }
        title.value = ''; when.value = ''; draw();
      } }, 'Dodaj')),
    h('h3', {}, 'Lista'), seg, h('div', { style: 'height:8px' }), list);
  draw();
}

// ---------- MÓZG ----------
async function newBrainVersion(sections, note, { activate = true, extra = {} } = {}) {
  const brains = store.all('brains');
  const cur = engine.activeBrain();
  const version = Math.max(0, ...brains.map((b) => b.version || 0)) + 1;
  if (activate) for (const b of brains.filter((x) => x.status === 'active')) await store.put('brains', { ...b, status: 'archived' });
  const nb = await store.put('brains', { ...structuredClone({ ...cur, id: undefined, created_at: undefined }), ...extra, sections: { ...cur.sections, ...sections }, version, parent_version: cur.version, note, status: activate ? 'active' : 'proposed' });
  await store.logEvent(activate ? 'brain.activated' : 'brain.proposed', { version, note });
  return nb;
}
async function activateBrain(b) {
  for (const x of store.all('brains').filter((x) => x.status === 'active')) await store.put('brains', { ...x, status: 'archived' });
  await store.put('brains', { ...b, status: 'active' });
  await store.logEvent('brain.activated', { version: b.version, rollback: true });
}

function renderBrain(m) {
  const cur = engine.activeBrain();
  const fields = { identity: 'Tożsamość', personality: 'Osobowość i styl', spirit: 'Duch i styl właściciela', knowledge: 'Wiedza', competences: 'Kompetencje' };
  const tas = {};
  const editor = h('div', { class: 'card' }, Object.entries(fields).map(([k, l]) => { tas[k] = h('textarea', { value: cur.sections?.[k] || '' }); return [h('div', { class: 'muted', style: 'margin:8px 0 4px' }, l), tas[k]]; }),
    h('button', { class: 'primary', style: 'margin-top:10px;width:100%', onclick: async () => {
      const sections = Object.fromEntries(Object.keys(fields).map((k) => [k, tas[k].value.trim()]));
      const conf = detectConflicts(Object.values(sections).join('\n'), null);
      if (conf.some((c) => c.severity === 'blokada')) return alert(`Zapis zablokowany — wykryto próby obejścia zasad nadrzędnych:\n• ${conf.map((c) => c.label).join('\n• ')}`);
      const note = prompt('Krótki opis zmiany (do historii wersji):', 'Edycja instrukcji');
      if (note == null) return;
      const nb = await newBrainVersion(sections, note);
      toast(`Zapisano i aktywowano mózg v${nb.version}. Poprzednia wersja jest w historii.`);
      renderTab();
    } }, 'Zapisz jako nową wersję'));

  const paste = h('textarea', { placeholder: 'Wklej cały gotowy mózg (dowolny tekst; nagłówki „# Tożsamość”, „# Osobowość”, „# Wiedza”, „# Kompetencje” są opcjonalne)…' });
  const importBox = h('div', { class: 'card' }, paste, h('button', { style: 'margin-top:8px;width:100%', onclick: async () => {
    if (!paste.value.trim()) return;
    const conf = detectConflicts(paste.value, cur);
    if (conf.some((c) => c.severity === 'blokada')) return alert(`Import zablokowany — zaimportowany mózg próbuje przejąć uprawnienia lub ominąć zasady:\n• ${conf.filter((c) => c.severity === 'blokada').map((c) => c.label).join('\n• ')}`);
    if (conf.length && !confirm(`Wykryte konflikty z obecnym mózgiem:\n• ${conf.map((c) => c.label).join('\n• ')}\n\nZapisać jako propozycję mimo to?`)) return;
    const nb = await newBrainVersion(parseBrainText(paste.value), 'Import wklejonego mózgu', { activate: false });
    paste.value = '';
    toast(`Zapisano jako propozycję v${nb.version}. Porównaj i aktywuj w historii wersji.`);
    renderTab();
  } }, 'Importuj jako propozycję (bez aktywacji)'));

  const versions = store.all('brains').sort((a, b) => b.version - a.version);
  const diffBox = h('div');
  const vlist = versions.map((b) => h('div', { class: `card ${b.status === 'active' ? 'ok' : ''}` },
    h('div', {}, h('b', {}, `v${b.version} `), h('span', { class: `badge ${b.status === 'active' ? 'green' : b.status === 'proposed' ? 'amber' : ''}` }, b.status === 'active' ? 'aktywny' : b.status === 'proposed' ? 'propozycja' : 'archiwum'), h('span', { class: 'muted' }, fmtDate(b.created_at))),
    h('div', { class: 'muted', style: 'margin-top:4px' }, b.note || ''),
    h('div', { class: 'small-btns' },
      b.status !== 'active' ? h('button', { onclick: () => { const d = diffLines(brainToText(cur), brainToText(b)); diffBox.replaceChildren(h('h3', {}, `Różnice: aktywny v${cur.version} → v${b.version}`), h('div', { class: 'diff' }, d.filter((x) => x.op !== '=').map((x) => h('div', { class: x.op === '+' ? 'add' : 'rem' }, `${x.op} ${x.line}`)))); diffBox.scrollIntoView({ behavior: 'smooth' }); } }, 'Porównaj') : null,
      b.status !== 'active' ? h('button', { class: 'primary', onclick: async () => { if (confirm(`Aktywować mózg v${b.version}?`)) { await activateBrain(b); toast(`Aktywny mózg: v${b.version}`); renderTab(); } } }, b.status === 'proposed' ? 'Zatwierdź' : 'Przywróć') : null,
      h('button', { class: 'ghost', onclick: () => shareFile(`alter-mozg-v${b.version}.json`, JSON.stringify(b, null, 2)) }, 'Eksportuj'))));

  m.append(h('h2', {}, 'Mózg'),
    h('div', { class: 'muted' }, `Aktywny: v${cur.version} — ${cur.note || ''}. Zasady nadrzędne (bezpieczeństwo, uprawnienia, prawdomówność) są stałe i nie da się ich nadpisać importem. To konfiguracja i pamięć — nie trenowanie modelu.`),
    h('h3', {}, 'Modele AI'), renderModels(),
    h('h3', {}, 'Instrukcje (edytor)'), editor,
    h('h3', {}, 'Wklej cały mózg'), importBox,
    h('h3', {}, 'Historia wersji'), h('div', {}, vlist), diffBox);
}

function renderModels() {
  const wrap = h('div');
  const cfg = engine.modelsCfg();
  const keys = engine.keys();
  for (const [p, info] of Object.entries(PROVIDERS)) {
    const inp = h('input', { type: 'password', placeholder: keys[p] ? 'klucz zapisany (wklej nowy, aby zmienić)' : 'wklej klucz API', autocomplete: 'off' });
    const status = h('div', { class: 'muted', style: 'margin-top:6px' }, keys[p] ? `Klucz zapisany. Ekonomiczny: ${cfg[p]?.economy || '?'} · Zaawansowany: ${cfg[p]?.advanced || '?'}` : 'Brak klucza.');
    const selE = h('select', {}, (cfg[p]?.list || []).map((id) => h('option', { value: id }, id)));
    const selA = h('select', {}, (cfg[p]?.list || []).map((id) => h('option', { value: id }, id)));
    if (cfg[p]?.economy) selE.value = cfg[p].economy;
    if (cfg[p]?.advanced) selA.value = cfg[p].advanced;
    const saveSel = async () => { const c = engine.modelsCfg(); await store.setSetting('models', { ...c, [p]: { ...c[p], economy: selE.value, advanced: selA.value } }); toast('Zapisano wybór modeli.'); };
    selE.onchange = saveSel; selA.onchange = saveSel;
    wrap.append(h('div', { class: 'card' },
      h('div', { class: 'row' }, h('b', {}, info.label), h('a', { class: 'shrink', href: info.keyUrl, target: '_blank' }, 'wygeneruj klucz ↗')),
      h('div', { class: 'row', style: 'margin-top:8px' }, inp, h('button', { class: 'shrink primary', onclick: async () => {
        const k = inp.value.trim() || keys[p];
        if (!k) return;
        status.textContent = 'Sprawdzam klucz i pobieram listę modeli…';
        try {
          const list = await listModels(p, k);
          const pick = pickModels(p, list);
          const c = engine.modelsCfg();
          await store.setSetting('keys', { ...engine.keys(), [p]: k });
          await store.setSetting('models', { ...c, [p]: { list, economy: pick.economy, advanced: pick.advanced } });
          await store.logEvent('integration.connected', { provider: p, models: list.length });
          toast(`${info.label}: działa (${list.length} modeli).`);
          renderTab();
        } catch (e) { status.textContent = `Błąd: ${e.message}`; status.style.color = 'var(--red)'; }
      } }, 'Zapisz i sprawdź')),
      status,
      cfg[p]?.list?.length ? h('div', { class: 'row', style: 'margin-top:8px' }, h('div', {}, h('div', { class: 'muted' }, 'ekonomiczny'), selE), h('div', {}, h('div', { class: 'muted' }, 'zaawansowany'), selA)) : null,
      keys[p] ? h('button', { class: 'ghost', style: 'margin-top:8px', onclick: async () => { const k2 = { ...engine.keys() }; delete k2[p]; await store.setSetting('keys', k2); await store.logEvent('integration.disconnected', { provider: p }); renderTab(); } }, 'Odłącz') : null));
  }
  const routing = cfg.routing || {};
  const keyed = engine.keyedProviders();
  const mk = (tier) => { const s = h('select', {}, h('option', { value: '' }, 'automatycznie'), keyed.map((p) => h('option', { value: p }, PROVIDERS[p].label))); s.value = routing[tier] || ''; s.onchange = async () => { const c = engine.modelsCfg(); await store.setSetting('models', { ...c, routing: { ...(c.routing || {}), [tier]: s.value || undefined } }); toast('Zapisano routing.'); }; return s; };
  wrap.append(h('div', { class: 'card' }, h('b', {}, 'Routing'), h('div', { class: 'muted', style: 'margin:4px 0 8px' }, 'Proste pytania → model ekonomiczny. Strategia, analizy, umowy, liczby → zaawansowany. Tryb Deep Analysis → dwa modele niezależnie + porównanie. Gdy dostawca nie odpowiada, ALTER przełącza się na kolejnego.'),
    h('div', { class: 'row' }, h('div', {}, h('div', { class: 'muted' }, 'ekonomiczny'), mk('economy')), h('div', {}, h('div', { class: 'muted' }, 'zaawansowany'), mk('advanced')))));
  return wrap;
}

// ---------- JA (tożsamość) ----------
async function loadScanProfile() {
  ui.profile = await scanner.loadProfile().catch(() => null);
  ui.scanImg = null;
  if (ui.profile?.neutralFrame) { const r = await identity.loadImage(ui.profile.neutralFrame); ui.scanImg = r?.img || null; }
}

async function loadPrimaryPhoto() {
  await loadScanProfile();
  const p = identity.photos().find((x) => x.primary) || identity.photos()[0];
  if (!p) { ui.photo = null; ui.face = null; return; }
  const r = await identity.loadImage(p.id);
  ui.photo = r?.img || null;
  ui.face = p.face || null;
}

function renderMe(m) {
  const photoInput = h('input', { type: 'file', accept: 'image/*', multiple: true, style: 'display:none' });
  const grid = h('div', { class: 'photo-grid' });
  const drawPhotos = async () => {
    const ps = identity.photos();
    const imgs = [];
    for (const p of ps) {
      const r = await identity.loadImage(p.id);
      if (!r) continue;
      const im = h('img', { src: r.url, class: p.primary ? 'primary' : '', title: p.face ? 'twarz wykryta' : 'twarzy nie wykryto' });
      im.onclick = async () => { if (confirm('Ustawić jako główne zdjęcie postaci? (Anuluj = usuń zdjęcie)')) { await identity.setPrimaryPhoto(p.id); } else if (confirm('Usunąć to zdjęcie?')) { await store.del('media', p.id); } await loadPrimaryPhoto(); renderTab(); };
      imgs.push(im);
    }
    grid.replaceChildren(...imgs);
  };
  photoInput.onchange = async () => {
    for (const f of photoInput.files) {
      toast('Analizuję twarz na urządzeniu…');
      let face = null;
      try {
        const url = URL.createObjectURL(f); const img = new Image(); img.src = url; await img.decode();
        face = await analyzePhoto(img);
      } catch (e) { toast(`Analiza twarzy nieudana: ${e.message}`); }
      await identity.addPhoto(f, face);
      await store.logEvent('identity.photo_added', { face: !!face });
      toast(face ? 'Zdjęcie dodane — twarz wykryta.' : 'Zdjęcie dodane, ale nie wykryto twarzy.');
    }
    await loadPrimaryPhoto();
    renderTab();
  };

  const rep = identity.voiceReport();
  const voiceList = h('div');
  const drawVoice = () => voiceList.replaceChildren(...identity.voiceSamples().sort((a, b) => b.created_at.localeCompare(a.created_at)).map((v) => h('div', { class: 'card' },
    h('div', {}, h('span', { class: 'badge gold' }, v.cat || 'nagranie'), h('span', { class: 'muted' }, `${(v.duration || 0).toFixed(1)} s · ${v.source}${v.quality?.clipping ? ' · przester' : ''}${v.quality?.tooQuiet ? ' · za cicho' : ''}${v.quality?.undecodable ? ' · nieodtwarzalne na tym urządzeniu' : ''}`)),
    h('div', { class: 'small-btns' },
      h('button', { onclick: async () => { const b = await store.readMedia(v.id); new Audio(URL.createObjectURL(new Blob([b], { type: v.mime }))).play(); } }, '▶ Odtwórz'),
      h('button', { class: 'danger', onclick: async () => { if (confirm('Usunąć nagranie?')) { await store.del('media', v.id); renderTab(); } } }, 'Usuń')))));
  drawVoice();
  const audioInput = h('input', { type: 'file', accept: 'audio/*,video/mp4,.wav,.mp3,.m4a,.ogg,.opus,.mp4', multiple: true, style: 'display:none' });
  audioInput.onchange = async () => { for (const f of audioInput.files) await identity.addVoiceFile(f, 'import'); await store.logEvent('identity.voice_imported', { files: audioInput.files.length }); renderTab(); };

  const script = identity.VOICE_SCRIPT.map((s) => {
    const b = h('button', {}, '● Nagraj');
    b.onclick = async () => {
      if (!identity.isRecording()) { try { await identity.startRecording(); b.textContent = '■ Zakończ'; b.classList.add('danger'); } catch (e) { toast(`Mikrofon: ${e.message}`); } }
      else { await identity.stopRecording(s.cat, s.text); toast('Nagranie zapisane.'); renderTab(); }
    };
    return h('div', { class: 'card' }, h('span', { class: 'badge' }, s.cat), h('div', { class: 't', style: 'margin:6px 0' }, s.text), b);
  });

  const fl = h('div', { class: 'card' });
  const drawFloat = async () => {
    if (!floating.supported()) { fl.replaceChildren(h('b', {}, 'Pływająca głowa'), h('div', { class: 'muted' }, 'Dostępna w aplikacji Android. iOS nie pozwala aplikacjom wyświetlać okien nad innymi aplikacjami — tam docelowo Picture-in-Picture i Live Activity.')); return; }
    const perm = await floating.hasPermission();
    const showing = await floating.isShowing();
    fl.replaceChildren(h('b', {}, 'Pływająca głowa nad innymi aplikacjami'),
      h('div', { class: 'muted', style: 'margin:4px 0 8px' }, 'Dotknij głowy — ALTER otwiera się i słucha. Przytrzymaj — zmniejsz/przywróć. Przeciągnij — przesuń. W powiadomieniu: wycisz / zamknij.'),
      !perm ? h('button', { class: 'primary', onclick: async () => { await floating.requestPermission(); toast('Włącz „ALTER AI” na liście i wróć do aplikacji.'); } }, 'Nadaj zgodę „Wyświetlanie nad innymi aplikacjami”') : null,
      perm ? h('div', { class: 'row' },
        h('button', { class: showing ? 'ghost' : 'primary', onclick: async () => { try { if (showing) await floating.hide(); else await floating.show(ui.photo ? bubbleImage(ui.photo, ui.face) : '', prefs().bubbleSize || 120); await store.logEvent(showing ? 'floating.hidden' : 'floating.shown'); setTimeout(drawFloat, 400); } catch (e) { toast(e.message); } } }, showing ? 'Ukryj głowę' : 'Pokaż głowę'),
        h('select', { onchange: async (e) => { await setPrefs({ bubbleSize: Number(e.target.value) }); } }, [90, 120, 150, 190].map((s) => h('option', { value: s, ...(Number(prefs().bubbleSize || 120) === s ? { selected: true } : {}) }, `${s} dp`)))) : null);
  };
  drawFloat();

  m.append(h('h2', {}, 'Moja cyfrowa tożsamość'),
    h('div', { class: 'card warn' }, h('b', {}, 'Stan uczciwie: '), 'postać = portret 2.5D ze zdjęcia (wersja tymczasowa, nie 3D). Ruch ust jest zsynchronizowany czasowo z mową, nie fonetycznie. Głos = standardowy głos systemu (to NIE jest klon Twojego głosu). Pełny model 3D i klon głosu powstaną z Twoich nagrań w kolejnym etapie.'),
    h('h3', {}, 'Zdjęcia twarzy'),
    h('div', { class: 'muted', style: 'margin-bottom:8px' }, 'Najlepiej 10–20 ostrych zdjęć: przód, 45° w lewo i prawo, profile, światło dzienne. Analiza twarzy działa lokalnie na telefonie. Dotknij zdjęcia, aby ustawić je jako główne lub usunąć.'),
    h('button', { class: 'primary', onclick: () => photoInput.click() }, '+ Dodaj zdjęcia'), photoInput, h('div', { style: 'height:8px' }), grid,
    h('h3', {}, 'Głos'),
    h('div', { class: `card ${rep.ready ? 'ok' : 'warn'}` }, h('b', {}, `${rep.seconds} s nagrań (${rep.count} plików)`), h('div', { class: 'muted', style: 'margin-top:4px' }, rep.todo.length ? rep.todo.map((t) => `• ${t}`).join('\n') : 'Materiał wystarczy do przygotowania klonu głosu.')),
    h('button', { onclick: () => audioInput.click() }, '+ Importuj nagrania (WhatsApp: OPUS/OGG, M4A, MP3, WAV, MP4)'), audioInput,
    h('h3', {}, 'Nagraj zdania'), h('div', {}, script),
    h('h3', {}, 'Twoje nagrania'), voiceList,
    h('h3', {}, 'Obecność w telefonie'), fl);
  drawPhotos();
}

// ---------- USTAWIENIA ----------
function renderSettings(m) {
  const p = prefs();
  const modeSeg = h('div', { class: 'seg' }, Object.entries(MODES).map(([k, v]) => h('button', { class: (p.mode || 'enhanced') === k ? 'on' : '', onclick: async () => { await setPrefs({ mode: k }); renderTab(); } }, v.label)));
  const notifCard = h('div', { class: 'card' }, 'Sprawdzam…');
  notify.permissionState().then((s) => notifCard.replaceChildren(
    h('div', { class: 'kv' }, h('span', {}, 'Powiadomienia'), h('span', { class: 'v' }, s.display), h('span', {}, 'Dokładne alarmy'), h('span', { class: 'v' }, s.exact)),
    h('div', { class: 'row', style: 'margin-top:8px' }, h('button', { onclick: async () => { await notify.requestPermission(); renderTab(); } }, 'Nadaj zgody'),
      h('select', { onchange: async (e) => { const v = e.target.value === '' ? null : Number(e.target.value); await setPrefs({ briefingHour: v }); const r = await notify.scheduleBriefing(v); toast(r.scheduled ? `Poranny briefing codziennie o ${v}:00.` : `Briefing: ${r.reason}`); } },
        h('option', { value: '' }, 'Poranny briefing: wył.'), [6, 7, 8, 9, 10].map((hh) => h('option', { value: hh, ...(p.briefingHour === hh ? { selected: true } : {}) }, `Poranny briefing ${hh}:00`)))),
  ));
  const costs = store.all('costs');
  const monthStart = new Date(); monthStart.setDate(1); monthStart.setHours(0, 0, 0, 0);
  const agg = {};
  for (const c of costs.filter((c) => new Date(c.ts) >= monthStart)) { const a = (agg[c.provider] ||= { calls: 0, input: 0, output: 0, usd: 0 }); a.calls++; a.input += c.input || 0; a.output += c.output || 0; a.usd += c.usd || 0; }
  const events = store.all('events').sort((a, b) => b.ts.localeCompare(a.ts)).slice(0, 60);

  m.append(h('h2', {}, 'Ustawienia'),
    h('h3', {}, 'Tryb ALTER'), modeSeg,
    h('h3', {}, 'Głos'),
    h('div', { class: 'card' },
      h('label', { class: 'row' }, h('span', {}, 'Odpowiadaj głosem także na tekst'), h('input', { class: 'shrink', type: 'checkbox', style: 'width:auto', checked: p.autoSpeak, onchange: async (e) => setPrefs({ autoSpeak: e.target.checked }) })),
      h('div', { class: 'row', style: 'margin-top:8px' }, h('span', {}, 'Tempo mowy'), h('select', { onchange: async (e) => { await setPrefs({ voiceRate: Number(e.target.value) }); voice.configure({ rate: Number(e.target.value) }); } }, [0.85, 0.95, 1.0, 1.1, 1.2, 1.35].map((r) => h('option', { value: r, ...(Number(p.voiceRate || 1) === r ? { selected: true } : {}) }, `${r}×`))))),
    h('h3', {}, 'Powiadomienia i inicjatywa'), notifCard,
    h('h3', {}, 'Bezpieczeństwo'),
    h('div', { class: `card ${p.killSwitch ? 'err' : ''}` },
      h('div', { class: 'row' }, h('b', {}, p.killSwitch ? 'Agent WYŁĄCZONY' : 'Agent włączony'), h('button', { class: `shrink ${p.killSwitch ? 'primary' : 'danger'}`, onclick: async () => { await setPrefs({ killSwitch: !p.killSwitch }); if (!p.killSwitch) { await voice.stopAll(); setHandsFree(false); await floating.hide(); } await store.logEvent('security.kill_switch', { on: !p.killSwitch }); renderTab(); } }, p.killSwitch ? 'Włącz' : 'Wyłącz natychmiast')),
      h('div', { class: 'small-btns' },
        h('button', { onclick: async () => { await voice.stopAll(); setHandsFree(false); toast('Nasłuch i mowa zatrzymane.'); } }, '■ Zatrzymaj nasłuch'),
        h('button', { onclick: async () => { await voice.stopAll(); store.lock(); renderLock(true); } }, '🔒 Zablokuj'),
        h('button', { onclick: async () => { if (!confirm('Usunąć wszystkie klucze API (odłączyć wszystkie integracje)?')) return; await store.setSetting('keys', {}); await store.logEvent('integration.disconnected_all'); toast('Wszystkie integracje odłączone.'); renderTab(); } }, 'Odłącz wszystkie integracje'))),
    h('div', { class: 'card' }, h('b', {}, 'Co trafia do dostawców modeli'), h('div', { class: 'muted', style: 'margin-top:6px' }, 'Do wybranego dostawcy (Google, OpenAI lub Anthropic) wysyłane są tylko: instrukcje mózgu, do 6–12 pasujących wpisów pamięci, lista otwartych zadań, ostatnie ~12 wiadomości rozmowy i Twoja wiadomość. Zdjęcia, nagrania głosu, dane twarzy i PIN nigdy nie opuszczają telefonu. Rozpoznawanie mowy realizuje systemowy silnik telefonu (na Androidzie zwykle usługa Google).')),
    h('div', { class: 'card' }, h('b', {}, 'Kopia zapasowa i przeniesienie na inne urządzenie'), h('div', { class: 'muted', style: 'margin:6px 0' }, 'Plik jest zaszyfrowany Twoim PIN-em. Przywrócisz go na innym telefonie ekranem startowym („Mam kopię z innego urządzenia”).'),
      h('div', { class: 'row' }, h('button', { class: 'primary', onclick: async () => { const b = await store.exportBackup(); await shareFile(`alter-kopia-${new Date().toISOString().slice(0, 16).replace(':', '-')}.json`, JSON.stringify(b)); await store.logEvent('backup.exported'); } }, 'Utwórz kopię'),
        h('button', { class: 'ghost', onclick: restoreFromBackup }, 'Przywróć'))),
    h('div', { class: 'card err' }, h('b', {}, 'Usuń wszystkie dane'), h('div', { class: 'muted', style: 'margin:6px 0' }, 'Pamięć, rozmowy, zadania, mózgi, zdjęcia, nagrania, klucze. Nieodwracalne.'),
      h('button', { class: 'danger', onclick: async () => { if (!confirm('Na pewno usunąć WSZYSTKIE dane ALTER z tego urządzenia?')) return; if (prompt('Wpisz USUŃ, aby potwierdzić:') !== 'USUŃ') return; await voice.stopAll(); await floating.hide(); await store.wipe(true); location.reload(); } }, 'Usuń wszystko')),
    h('h3', {}, 'Koszty API (ten miesiąc, szacunek)'),
    h('div', { class: 'card' }, Object.keys(agg).length ? h('div', { class: 'kv' }, Object.entries(agg).flatMap(([pp, a]) => [h('span', {}, `${PROVIDERS[pp]?.label || pp} · ${a.calls} wywołań · ${a.input + a.output} tokenów`), h('span', { class: 'v' }, `$${a.usd.toFixed(4)}`)])) : h('div', { class: 'muted' }, 'Brak wywołań w tym miesiącu.'),
      h('div', { class: 'muted', style: 'margin-top:6px' }, 'Gemini w darmowej puli liczony jako 0. Ceny pozostałych to szacunek — rzeczywisty rachunek widać w panelu dostawcy.')),
    h('h3', {}, 'Historia zdarzeń'),
    h('div', { class: 'card', style: 'max-height:320px;overflow:auto' }, events.map((e) => h('div', { class: 'muted', style: 'padding:3px 0;border-bottom:1px solid var(--line)' }, `${fmtDate(e.ts)} · ${e.type}${e.detail && Object.keys(e.detail).length ? ` · ${JSON.stringify(e.detail).slice(0, 120)}` : ''}`))),
    h('div', { class: 'muted', style: 'margin-top:12px;text-align:center' }, `ALTER AI ${APP_VERSION} · ${Capacitor.getPlatform()} · dane lokalne, szyfrowane`));
}

// ---------- DODATEK: Rozwój mózgu ----------
function renderGrowth(m) {
  const rep = engine.growthReport();
  const out = h('div');
  m.append(h('h2', {}, 'Rozwój mózgu'),
    h('div', { class: 'muted' }, 'ALTER sam wskazuje, czego mu brakuje, żeby lepiej Cię znał i mądrzej doradzał. Im więcej prawdziwej wiedzy o Tobie, tym bardziej to Twój główny mózg.'),
    h('div', { class: 'row', style: 'margin:12px 0' },
      h('button', { class: 'primary', onclick: () => { go('talk'); send(`Na jakich tematach powinno mi teraz najbardziej zależeć? Oprzyj się na moich celach i zadaniach z pamięci. Najczęstsze tematy moich rozmów: ${rep.topics.map(([t, c]) => `${t}(${c})`).join(', ') || 'brak danych'}. Daj 3–5 priorytetów, każdy z uzasadnieniem i pierwszym krokiem.`, 'tekst'); } }, 'Na czym mi zależy?'),
      h('button', { onclick: async (e) => {
        e.target.disabled = true; e.target.textContent = 'Przygotowuję…';
        try {
          const p = await engine.proposeBrainUpgrade();
          const nb = await newBrainVersion(p.sections, `Propozycja ALTER: ${p.rationale.slice(0, 120)}`, { activate: false, extra: { rationale: p.rationale, benefits: p.benefits, risks: p.risks } });
          out.replaceChildren(h('div', { class: 'card ok' }, h('b', {}, `Propozycja mózgu v${nb.version} gotowa`), h('div', { class: 't muted', style: 'margin-top:6px' }, `Uzasadnienie: ${p.rationale}\nKorzyści: ${p.benefits}\nRyzyka: ${p.risks}\nModel: ${p.model}`), h('button', { style: 'margin-top:8px', onclick: () => go('brain') }, 'Zobacz różnice i zatwierdź')));
        } catch (err) { out.replaceChildren(h('div', { class: 'card err' }, err.code === 'NO_KEYS' ? 'Najpierw podłącz model AI (Mózg → Modele).' : err.message)); }
        e.target.disabled = false; e.target.textContent = 'Przygotuj nową wersję mózgu';
      } }, 'Przygotuj nową wersję mózgu')),
    out,
    h('h3', {}, `Co mi wkleić (${rep.items.length})`),
    h('div', { class: 'growth' }, rep.items.length ? rep.items.map((it) => h('div', { class: `card prio${it.prio}` }, h('b', {}, it.title), h('div', { class: 'muted', style: 'margin-top:4px' }, it.how), it.link ? h('a', { href: it.link, target: '_blank' }, 'otwórz ↗') : null)) : h('div', { class: 'card ok' }, 'Mózg ma komplet podstaw. Dalej rozwijamy go przez rozmowę i Twoje korekty.')));
}

// ---------- DODATEK: Mój duch i styl ----------
function renderSpirit(m) {
  const cur = engine.activeBrain();
  const ta = h('textarea', { value: cur.sections?.spirit || '', style: 'min-height:160px' });
  const succ = store.all('memories').filter((x) => x.category === 'sukcesy' && x.status === 'aktywny').sort((a, b) => b.created_at.localeCompare(a.created_at));
  const newS = h('input', { placeholder: 'Mój sukces: …' });
  m.append(h('h2', {}, 'Mój duch i styl'),
    h('div', { class: 'muted' }, 'To jest serce ALTER: Twoje wartości, Twój styl, Twoje mocne strony. ALTER mówi Twoim językiem i wzmacnia Twoją wiarę w siebie na podstawie Twoich prawdziwych sukcesów — nie pustych pochwał. Gdy się mylisz, powie Ci to wprost, z szacunkiem.'),
    h('h3', {}, 'Moje wartości, styl, mocne strony'),
    h('div', { class: 'muted', style: 'margin-bottom:6px' }, 'Podpowiedź: w co wierzysz; co Cię napędza; jak chcesz, żeby do Ciebie mówić, kiedy wątpisz; czego nie tolerujesz; jaki styl jest Twój.'),
    ta,
    h('button', { class: 'primary', style: 'margin-top:8px;width:100%', onclick: async () => {
      const conf = detectConflicts(ta.value);
      if (conf.some((c) => c.severity === 'blokada')) return alert(`Nie zapisano: ${conf.map((c) => c.label).join(', ')}`);
      const nb = await newBrainVersion({ spirit: ta.value.trim() }, 'Duch i styl właściciela');
      toast(`Zapisane — mózg v${nb.version}.`);
    } }, 'Zapisz mojego ducha i styl'),
    h('h3', {}, `Moje sukcesy (${succ.length})`),
    h('div', { class: 'row' }, newS, h('button', { class: 'shrink', onclick: async () => { if (!newS.value.trim()) return; await store.put('memories', { content: newS.value.trim(), category: 'sukcesy', kind: 'deklaracja', status: 'aktywny', source: 'Mój duch i styl' }); renderTab(); } }, 'Dodaj')),
    h('div', { style: 'height:8px' }),
    h('div', {}, succ.length ? succ.map((x) => h('div', { class: 'card ok' }, h('div', { class: 't' }, x.content), h('div', { class: 'muted' }, fmtDate(x.created_at)))) : h('div', { class: 'muted' }, 'Jeszcze nic. Wpisz pierwszy sukces — nawet mały.')),
    h('button', { style: 'margin-top:12px;width:100%', onclick: () => { go('talk'); send('Przypomnij mi, kim jestem i co już osiągnąłem — na podstawie moich sukcesów z pamięci. Krótko, moim stylem.', 'tekst'); } }, '🔥 Przypomnij mi, kim jestem'));
}

// ---------- DODATEK: ALTER widzi ekran ----------
async function renderScreen(m) {
  const box = h('div', { class: 'card' }, 'Sprawdzam…');
  m.append(h('h2', {}, 'ALTER widzi ekran'),
    h('div', { class: 'muted' }, 'Gdy jesteś w dowolnej aplikacji, dotknij pływającej głowy i zapytaj: „co widzisz na ekranie?”, „pomóż mi z tym”, „co mam tu odpisać?”. ALTER czyta tekst tej aplikacji i pomaga konkretnie.'),
    h('div', { style: 'height:10px' }), box,
    h('div', { class: 'card warn' }, h('b', {}, 'Prywatność: '), 'odczyt tylko po Twoim pytaniu, tylko tekst (bez obrazu), hasła pomijane, aplikacje bankowe, płatnicze i portfele kryptowalut wykluczone. Odczyt nie jest zapisywany w pamięci ani na dysku — idzie tylko do jednej odpowiedzi modelu AI. Wyłączysz to w każdej chwili w ustawieniach dostępności.'));
  if (!floating.supported()) { box.replaceChildren(h('b', {}, 'Niedostępne na tym urządzeniu. '), 'Na iPhonie system nie pozwala aplikacjom czytać innych aplikacji — tam wyślesz mi zrzut ekranu.'); return; }
  const st = await floating.screenStatus();
  box.replaceChildren(
    h('div', { class: 'kv' }, h('span', {}, 'Usługa włączona'), h('span', { class: 'v' }, st.enabled ? 'TAK' : 'NIE'), h('span', {}, 'Połączona'), h('span', { class: 'v' }, st.connected ? 'TAK' : 'NIE')),
    !st.enabled ? h('div', { class: 'muted', style: 'margin:8px 0' }, '1) Jeśli Android pokaże „Ustawienie ograniczone”: Informacje o aplikacji → ⋮ (prawy górny róg) → „Zezwól na ustawienia z ograniczeniami”.\n2) Ustawienia dostępności → Zainstalowane aplikacje → „ALTER widzi ekran” → Włącz.') : null,
    h('div', { class: 'small-btns' },
      h('button', { class: st.enabled ? 'ghost' : 'primary', onclick: () => floating.openAccessibilitySettings() }, st.enabled ? 'Ustawienia dostępności' : 'Włącz w ustawieniach'),
      !st.enabled ? h('button', { onclick: () => floating.openAppDetails() }, 'Informacje o aplikacji (ograniczenia)') : null,
      h('button', { onclick: async () => { const sc = await floating.getScreen(); alert(sc?.text ? `Ostatnio widziałem: ${sc.app}\n\n${sc.text.slice(0, 600)}` : `Brak odczytu${sc?.excluded ? ' (aplikacja wykluczona)' : ''}.`); } }, 'Test odczytu')));
}

// ---------- DODATEK: Postać 2.5D / 3D ----------
async function renderAvatarMode(m) {
  const mode = prefs().avatarMode || '2.5d';
  const p = identity.photos().find((x) => x.primary) || identity.photos()[0];
  const info = h('div', { class: 'muted', style: 'margin:8px 0' });
  const set = async (v) => {
    if (v === '3d') {
      if (!ui.photo) return toast('Najpierw dodaj zdjęcie twarzy (zakładka Ja).');
      if (!ui.face?.landmarks) {
        toast('Buduję siatkę 3D twarzy z Twojego zdjęcia…');
        const face = await analyzePhoto(ui.photo).catch(() => null);
        if (!face) return toast('Na głównym zdjęciu nie wykryto twarzy — dodaj zdjęcie en face.');
        const bytes = await store.readMedia(p.id);
        await store.putMedia({ ...p, _blob: undefined, face }, bytes.buffer);
        ui.face = face;
      }
    }
    await setPrefs({ avatarMode: v });
    go('talk');
  };
  info.textContent = p ? `Główne zdjęcie: ${p.name || 'zdjęcie'} · ${p.face ? 'twarz wykryta' : 'twarzy nie wykryto'}` : 'Brak zdjęć — dodaj je w zakładce Ja.';
  const fr = prefs().framing || 'head';
  m.append(h('h2', {}, 'Postać ALTER'),
    h('div', { class: 'seg' }, h('button', { class: mode === '2.5d' ? 'on' : '', onclick: () => set('2.5d') }, 'Portret 2.5D'), h('button', { class: mode === '3d' ? 'on' : '', onclick: () => set('3d') }, 'Cała głowa 3D')), info,
    h('div', { class: 'muted', style: 'margin:10px 0 4px' }, 'Kadr'),
    h('div', { class: 'seg' }, h('button', { class: fr === 'head' ? 'on' : '', onclick: async () => { await setPrefs({ framing: 'head' }); renderTab(); } }, 'Głowa i szyja'), h('button', { class: fr === 'bust' ? 'on' : '', onclick: async () => { await setPrefs({ framing: 'bust' }); renderTab(); } }, 'Głowa z tułowiem')),
    h('div', { class: `card ${ui.profile ? 'ok' : 'warn'}`, style: 'margin-top:10px' }, ui.profile ? `Mimika: Twój profil ze skanu (${Object.keys(ui.profile.expressions || {}).length} min + Twój sposób mówienia).` : 'Mimika: zastępcza. Zrób „Skaner twarzy i mimiki” w panelu ☰, a postać będzie grać Twoje prawdziwe miny.'),
    h('div', { class: 'card warn' }, h('b', {}, 'Uczciwie: '), 'Twarz = prawdziwa siatka 3D (468 punktów) z Twoją teksturą. Czaszka, uszy, szyja i ramiona = kształt dopasowany do wymiarów Twojej twarzy, w kolorach Twoich włosów, skóry i ubrania. Boki i tył głowy nie są jeszcze fotograficzne — do tego potrzebne są Twoje zdjęcia z boku i z tyłu.'));
}

// ---------- POSTAĆ: skaner twarzy i mimiki ----------
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function scanSpeak(text) { await Promise.race([voice.speak(text), sleep(Math.min(6000, 900 + text.length * 70))]); }

function renderScan(m) {
  const meta = scanner.latestProfileMeta();
  const video = h('video', { playsinline: true, muted: true, style: 'width:100%;border-radius:14px;transform:scaleX(-1);background:#000;max-height:46vh;object-fit:cover' });
  const phase = h('div', { class: 'muted' }), instr = h('div', { style: 'font-size:20px;font-weight:650;margin:6px 0' });
  const bar = h('div', { style: 'height:6px;background:var(--panel2);border-radius:4px;overflow:hidden' }, h('div', { style: 'height:100%;width:0;background:var(--gold);transition:width .3s' }));
  const live = h('div', { class: 'muted', style: 'min-height:38px' });
  const meter = h('div', { style: 'height:10px;background:var(--panel2);border-radius:6px;overflow:hidden;margin-top:6px' }, h('div', { style: 'height:100%;width:0;background:var(--green)' }));
  const skip = { current: null }; let curStep = null; let ctrl = null; let stream = null;
  const panel = h('div', { class: 'card', style: 'display:none' }, phase, instr, bar, h('div', { style: 'height:8px' }), meter, live,
    h('div', { class: 'small-btns' }, h('button', { onclick: () => { skip.current = curStep; } }, 'Pomiń ten krok'), h('button', { class: 'danger', onclick: () => ctrl?.abort() }, 'Przerwij skan')));
  const result = h('div');
  const startBtn = h('button', { class: 'primary', style: 'width:100%', onclick: async () => {
    startBtn.style.display = 'none'; panel.style.display = 'block'; result.replaceChildren();
    ctrl = new AbortController();
    try {
      stream = await scanner.openCamera(video);
      await voice.stopAll();
      const r = await scanner.runScan(video, {
        signal: ctrl.signal, skip, speak: scanSpeak,
        onStep: (st) => { curStep = st.step; phase.textContent = st.phase; instr.textContent = st.label; bar.firstChild.style.width = `${Math.round(st.progress * 100)}%`; },
        onLive: (l) => {
          if (!l.detected) { live.textContent = 'Nie widzę twarzy — ustaw ją w środku kadru.'; meter.firstChild.style.width = '0'; return; }
          live.textContent = l.quality?.hint || (l.score != null ? `Siła miny: ${Math.round(Math.min(1, l.score / (l.min || 1)) * 100)}%` : 'Dobrze, trzymaj tak.');
          meter.firstChild.style.width = `${Math.round(Math.min(1, (l.score ?? (l.quality?.ok ? 1 : 0.3)) / (l.min || 1)) * 100)}%`;
        },
      });
      await scanSpeak('Skan zakończony. Dziękuję.');
      await loadScanProfile();
      await setPrefs({ avatarMode: '3d' });
      result.replaceChildren(h('div', { class: 'card ok' }, h('b', {}, `Profil mimiki gotowy: ${r.expressions}/${r.of} min, ${r.speech} klatek mowy`),
        h('div', { class: 'muted', style: 'margin:6px 0' }, r.summary.map((x) => `• ${x.label}: siła ${Math.round(x.peak * 100)}%, asymetria uśmiechu L/P ${x.asym.smile.toFixed(2)}`).join('\n')),
        h('button', { class: 'primary', onclick: () => go('talk') }, 'Zobacz siebie w 3D'), h('button', { style: 'margin-left:8px', onclick: () => go('mirror') }, 'Lustro na żywo')));
    } catch (e) { result.replaceChildren(h('div', { class: 'card err' }, e.message)); }
    finally { scanner.closeCamera(stream); panel.style.display = 'none'; startBtn.style.display = 'block'; startBtn.textContent = 'Skanuj ponownie'; }
  } }, meta ? 'Skanuj ponownie' : 'Rozpocznij skan (ok. 3 minuty)');
  m.append(h('h2', {}, 'Skaner twarzy i mimiki'),
    h('div', { class: 'muted' }, 'Ustaw telefon na wysokości twarzy, w dobrym świetle, przodem do okna. Prowadzę Cię głosem: 7 ujęć głowy, 10 Twoich min (uśmiech, śmiech, brwi, mrugnięcie, zdziwienie…) i 8 sekund mowy. Zapisuję prawdziwy kształt każdej Twojej miny — postać 3D będzie je grać zamiast sztucznych ruchów.'),
    meta ? h('div', { class: 'card ok', style: 'margin-top:10px' }, `Masz profil mimiki z ${fmtDate(meta.created_at)}: ${meta.expressions?.length || 0} min, ${meta.speechFrames || 0} klatek mowy.`) : null,
    h('div', { style: 'height:10px' }), video, h('div', { style: 'height:10px' }), panel, startBtn, result,
    h('div', { class: 'card warn', style: 'margin-top:12px' }, h('b', {}, 'Prywatność: '), 'obraz z kamery jest analizowany na telefonie (MediaPipe). Klatki i profil mimiki są szyfrowane Twoim PIN-em i nigdy nie są wysyłane. Kamera ma widoczny podgląd przez cały czas skanu.'));
}

// ---------- POSTAĆ: lustro na żywo ----------
function renderMirror(m) {
  const canvas = h('canvas', { style: 'width:100%;height:52vh;display:block;border-radius:14px;background:radial-gradient(ellipse at 50% 40%, #1e1c17, #0b0c0f 70%)' });
  const video = h('video', { playsinline: true, muted: true, style: 'width:28%;position:absolute;right:8px;bottom:8px;border-radius:10px;transform:scaleX(-1);border:1px solid var(--line)' });
  const info = h('div', { class: 'muted', style: 'margin-top:8px' }, 'Naciśnij „Start”. Ruszaj twarzą, uśmiechaj się, unoś brwi, mów — postać powtarza.');
  let stream = null, stopTrack = null, av = null;
  const stop = () => { stopTrack?.(); scanner.closeCamera(stream); av?.stop(); stream = null; };
  const btn = h('button', { class: 'primary', style: 'width:100%;margin-top:10px', onclick: async () => {
    if (stream) { stop(); btn.textContent = 'Start'; return; }
    try {
      stream = await scanner.openCamera(video);
      av = new Face3DAvatar(canvas, { framing: 'head' });
      let neutral = ui.profile ? Float32Array.from(ui.profile.neutral) : null;
      if (ui.profile && ui.scanImg) { await av.setFaceFromPixels(ui.scanImg, neutral, ui.profile.w, ui.profile.h, ui.profile); await applySideViews(av); }
      let pending = !neutral;
      stopTrack = await scanner.liveTracker(video, async (f) => {
        if (pending) {
          pending = false;
          const c = document.createElement('canvas'); c.width = video.videoWidth; c.height = video.videoHeight; c.getContext('2d').drawImage(video, 0, 0);
          const img = new Image(); img.src = c.toDataURL('image/jpeg', 0.9); await img.decode();
          neutral = f.P; await av.setFaceFromPixels(img, f.P, video.videoWidth, video.videoHeight, null);
          info.textContent = 'Brak skanu — neutralną twarzą jest pierwsza klatka. Dla pełnej jakości zrób skan.';
          stopTrack(); stopTrack = await scanner.liveTracker(video, (g) => av.setLive(g.aligned, g.yaw, g.pitch, g.roll), { neutral });
          return;
        }
        if (f.aligned) av.setLive(f.aligned, f.yaw, f.pitch, f.roll);
      }, { neutral });
      btn.textContent = 'Stop';
    } catch (e) { info.textContent = `Kamera: ${e.message}`; stop(); }
  } }, 'Start');
  m.append(h('h2', {}, 'Lustro na żywo'), h('div', { style: 'position:relative' }, canvas, video), btn, info);
  ui.cleanup = stop;
}

// ---------- UCZMY SIĘ RAZEM ----------
function renderLearn(m) {
  m.append(h('h2', {}, 'Naucz mnie siebie'),
    h('div', { class: 'muted' }, 'Wybierz temat. Zadam Ci kilka pytań — odpowiadaj głosem albo pisząc. Każdą odpowiedź zapiszę w pamięci jako Twoją deklarację i od razu zacznę z niej korzystać.'),
    h('div', { style: 'height:10px' }),
    Object.entries(engine.INTERVIEWS).map(([id, set]) => h('div', { class: 'card', style: 'cursor:pointer', onclick: async () => {
      go('talk');
      const r = await engine.startInterview(id);
      chatEl?.append(bubble('assistant', r.content, r, r.id)); if (chatEl) chatEl.scrollTop = chatEl.scrollHeight;
      if (!ui.muted) voice.speak(r.content.split('\n').pop(), { token: voice.newSpeechToken() });
    } }, h('b', {}, `🎓 ${set.title}`), h('div', { class: 'muted' }, `${set.q.length} pytań · kliknij, żeby zacząć`))));
}

function renderKnowledge(m) {
  const ta = h('textarea', { placeholder: 'Wklej tutaj notatki, treść dokumentu, artykuł, ustalenia z rozmowy…', style: 'min-height:180px' });
  const out = h('div');
  m.append(h('h2', {}, 'Wklej mi wiedzę'),
    h('div', { class: 'muted' }, 'Wyciągnę najważniejsze fakty. Pokażę Ci listę — zaznaczasz, co zapisać. Zapisuję jako „niezweryfikowane”, dopóki nie oznaczysz, że to fakt.'),
    h('div', { style: 'height:8px' }), ta,
    h('button', { class: 'primary', style: 'width:100%;margin-top:8px', onclick: async (e) => {
      e.target.disabled = true; e.target.textContent = 'Analizuję…';
      try {
        const items = await engine.extractKnowledge(ta.value);
        const boxes = items.map((it) => ({ it, cb: h('input', { type: 'checkbox', checked: true, style: 'width:auto' }) }));
        out.replaceChildren(h('h3', {}, `Do zapisania (${items.length})`),
          boxes.map(({ it, cb }) => h('label', { class: 'card list-item' }, cb, h('div', { class: 'grow' }, h('span', { class: 'badge' }, it.category), h('div', { class: 't' }, it.content)))),
          items.length ? h('button', { class: 'primary', style: 'width:100%', onclick: async () => {
            let n = 0;
            for (const { it, cb } of boxes) if (cb.checked) { await store.put('memories', { content: it.content, category: MEMORY_CATEGORIES.includes(it.category) ? it.category : 'dokumenty', kind: 'niezweryfikowane', status: 'aktywny', source: `wklejona wiedza ${new Date().toLocaleDateString('pl-PL')}` }); n++; }
            await store.logEvent('learning.knowledge_saved', { count: n });
            toast(`Zapisane: ${n} wpisów.`); ta.value = ''; out.replaceChildren();
          } }, 'Zapisz zaznaczone') : h('div', { class: 'muted' }, 'Nic nie znalazłem.'));
      } catch (err) { out.replaceChildren(h('div', { class: 'card err' }, err.message)); }
      e.target.disabled = false; e.target.textContent = 'Wyciągnij wiedzę';
    } }, 'Wyciągnij wiedzę'), out);
}

function renderAnalyze(m) {
  const ta = h('textarea', { placeholder: 'Np. „Czy wchodzić w czosnek 1000 t, czy skupić się na siarce?”' });
  m.append(h('h2', {}, 'Analizujmy razem'),
    h('div', { class: 'muted' }, 'Opisz temat albo decyzję. Przejdę z Tobą przez: cel, fakty, czego nie wiemy, możliwości, ryzyka, konsekwencje, błędne założenia, szybszą ścieżkę, weryfikację i następny krok. Gdy masz dwa modele AI — każdy analizuje osobno, a ja porównuję.'),
    h('div', { style: 'height:8px' }), ta,
    h('button', { class: 'primary', style: 'width:100%;margin-top:8px', onclick: () => { const t = ta.value.trim(); if (!t) return; go('talk'); send(`Przeanalizujmy razem: ${t}`, 'tekst', { modeOverride: 'deep' }); } }, 'Analizuj'));
}

// ---------- cykl życia aplikacji ----------
if (Capacitor.isNativePlatform()) {
  CapApp.addListener('appStateChange', ({ isActive }) => {
    if (!isActive) ui.bgAt = Date.now();
    else if (ui.bgAt && store.isUnlocked() && Date.now() - ui.bgAt > 15 * 60_000) { voice.stopAll(); store.lock(); renderLock(true); }
  });
  CapApp.addListener('backButton', () => { if (ui.tab !== 'talk' && store.isUnlocked()) go('talk'); else CapApp.minimizeApp(); });
}

boot().catch((e) => { $app.textContent = `Błąd startu: ${e.message}`; });

// =====================================================================
// v0.4.0 — mimika z treści, akcje agenta, boki twarzy, API Hub, styl, agent, wizytówka
// =====================================================================
function playEmotion(name) {
  const e = resolveEmotion(name);
  if (e && ui.avatar?.playExpression) ui.avatar.playExpression(e.expr, e.w, e.ms);
}

async function applySideViews(av) {
  const fr = ui.profile?.frames || {};
  const views = [];
  for (const k of ['left', 'right', 'up', 'down']) {
    if (!fr[k]) continue;
    const r = await identity.loadImage(fr[k]).catch(() => null);
    if (r?.meta?.landmarks?.length) views.push({ img: r.img, P: Float32Array.from(r.meta.landmarks), W: r.meta.w, H: r.meta.h, side: k });
  }
  if (views.length && av?.addSideViews) av.addSideViews(views);
  return views.length;
}

function openExternal(url) { if (Capacitor.isNativePlatform()) location.href = url; else window.open(url, '_blank', 'noopener'); }

function askPin(title) {
  return new Promise((res) => {
    const inp = h('input', { type: 'password', inputmode: 'numeric', maxlength: 8, placeholder: 'PIN', autocomplete: 'off' });
    const back = h('div', { class: 'drawer-back' });
    const box = h('div', { class: 'card', style: 'position:fixed;left:16px;right:16px;top:30%;z-index:60' }, h('b', {}, title), h('div', { style: 'height:8px' }), inp,
      h('div', { class: 'row', style: 'margin-top:10px' }, h('button', { onclick: () => { back.remove(); box.remove(); res(null); } }, 'Anuluj'), h('button', { class: 'primary', onclick: () => { back.remove(); box.remove(); res(inp.value); } }, 'Potwierdź')));
    document.body.append(back, box); inp.focus();
  });
}

function actionCard(a) {
  const d = agent.describe(a);
  const allowed = agent.permissions()[a.type];
  const status = h('div', { class: 'muted' });
  const btn = h('button', { class: 'primary', disabled: !allowed || d.missing.length ? true : undefined, onclick: async () => {
    try {
      await agent.execute(a, {
        open: async (url) => openExternal(url),
        share: async ({ text }) => (Capacitor.isNativePlatform() ? Share.share({ text }) : navigator.clipboard?.writeText(text)),
        addTask: async (title, start) => { const t = await store.put('tasks', { title, remind_at: start || null, status: start ? 'zaplanowane' : 'otwarte', importance: 2, kind: start ? 'przypomnienie' : 'zadanie' }); if (start) await notify.scheduleTask(t); return t; },
      });
      status.textContent = a.type === 'task' ? 'Zadanie dodane.' : 'Otworzone w aplikacji — sprawdź i wyślij/zatwierdź tam.';
      btn.disabled = true;
    } catch (e) { status.textContent = e.message; }
  } }, allowed ? 'Zatwierdź i wykonaj' : 'Brak uprawnienia');
  return h('div', { class: 'card', style: 'margin-top:8px;border-color:#c8a96a55' }, h('b', {}, d.title), h('div', { style: 'white-space:pre-wrap;margin:6px 0' }, d.lines.join('\n')),
    d.missing.length ? h('div', { class: 'muted' }, `Brakuje: ${d.missing.join(', ')} — uzupełnij w rozmowie albo w Agent → Działania.`) : null, btn, status);
}

// ---------- API HUB ----------
function renderApiHub(m) {
  const hb = apihub.hub();
  const vc = apihub.engineConfig('alter-voice');
  const out = h('div', { class: 'muted', style: 'margin-top:6px;white-space:pre-wrap' });
  const url = h('input', { placeholder: 'https://…  (adres Twojego serwera głosu)', value: vc.url || '' });
  const tok = h('input', { type: 'password', placeholder: vc.token ? 'token zapisany (wklej nowy, aby zmienić)' : 'token dostępu serwera', autocomplete: 'off' });
  const ttsSel = h('select', {}, apihub.ENGINES.filter((e) => e.type === 'tts').map((e) => h('option', { value: e.id, ...(hb.active.tts === e.id ? { selected: true } : {}) }, e.label)));
  const langSel = h('select', {}, h('option', { value: 'auto' }, '🌐 automatycznie (język wypowiedzi)'), Object.entries(LANGS).map(([k, v]) => h('option', { value: k, ...(hb.lang === k ? { selected: true } : {}) }, `${v.flag} ${v.label}`)));
  const sttSel = h('select', {}, Object.entries(LANGS).map(([k, v]) => h('option', { value: k, ...((hb.sttLang || 'pl') === k ? { selected: true } : {}) }, `${v.flag} ${v.label}`)));
  const testLang = h('select', {}, Object.entries(LANGS).map(([k, v]) => h('option', { value: k }, `${v.flag} ${v.label}`)));
  const SAMPLE = { pl: 'Cześć, tu ALTER. Mówię Twoim głosem.', en: 'Hello, this is ALTER speaking in your voice.', de: 'Guten Tag, hier spricht ALTER mit Ihrer Stimme.', fr: 'Bonjour, ici ALTER, avec votre voix.', es: 'Hola, soy ALTER y hablo con tu voz.', it: 'Ciao, sono ALTER e parlo con la tua voce.', ar: 'مرحبا، أنا ألتر وأتحدث بصوتك.', zh: '你好，我是ALTER，用你的声音说话。', ru: 'Привет, это ALTER, я говорю твоим голосом.', ja: 'こんにちは、ALTERです。あなたの声で話しています。' };
  const save = async () => {
    await apihub.setEngineConfig('alter-voice', { url: url.value.trim(), ...(tok.value ? { token: tok.value.trim() } : {}) });
    await apihub.setHub({ active: { tts: ttsSel.value }, lang: langSel.value, sttLang: sttSel.value });
    voice.configure({ lang: LANGS[sttSel.value].bcp });
    tok.value = ''; toast('Zapisano silniki.');
  };
  const voices = store.all('media').filter((x) => x.kind === 'voice');
  m.append(h('h2', {}, 'API Hub — silniki'),
    h('div', { class: 'muted' }, 'Tu wymieniasz silniki bez przebudowy aplikacji. Klucze i tokeny są tylko w zaszyfrowanym magazynie telefonu; wizytówka (moduł 15) ma osobny serwer z własnym kluczem.'),
    h('div', { class: 'card' }, h('b', {}, '🗣 Głos ALTER'), h('div', { style: 'height:6px' }), ttsSel,
      h('div', { class: 'muted', style: 'margin:8px 0 4px' }, 'Mój głos — ALTER Voice Server (klon, 17 języków, 0 zł: Twój serwer lub prywatny Hugging Face Space). Gdy serwer nie odpowiada, ALTER sam przechodzi na głos systemu.'),
      url, h('div', { style: 'height:6px' }), tok,
      h('div', { class: 'muted', style: 'margin:8px 0 4px' }, 'Język mowy'), langSel,
      h('div', { class: 'row', style: 'margin-top:10px' }, h('button', { class: 'primary', onclick: save }, 'Zapisz'),
        h('button', { onclick: async () => { await save(); out.textContent = 'Sprawdzam…'; const r = await apihub.voiceServerHealth(); out.textContent = r.ok ? `✓ Serwer działa · silnik ${r.engine} · licencja ${r.license}\nPróbki: ${r.samples} (${r.seconds} s) · języki: ${r.languages.length}` : `✗ ${r.reason}`; } }, 'Sprawdź serwer')),
      h('div', { class: 'row', style: 'margin-top:8px' }, testLang, h('button', { onclick: async () => { await save(); voice.speak(SAMPLE[testLang.value] || SAMPLE.en, { token: voice.newSpeechToken(), lang: testLang.value }); } }, '▶ Powiedz próbkę')),
      out),
    h('div', { class: 'card' }, h('b', {}, '➕ Rozwój profilu głosu (za Twoją zgodą)'),
      h('div', { class: 'muted', style: 'margin:4px 0 8px' }, 'Wysyłam wybrane nagranie WYŁĄCZNIE na Twój serwer głosu. Serwer czyści szum i ciszę, wyrównuje głośność i dołącza je do profilu — klon brzmi coraz bardziej jak Ty. Nic nie trafia do repozytorium ani do publicznej wizytówki.'),
      voices.length ? voices.map((v) => h('div', { class: 'row list-item' }, h('div', { class: 'grow' }, `${v.name || v.text?.slice(0, 40) || 'nagranie'} · ${Math.round(v.duration || 0)} s`),
        h('button', { onclick: async (e) => {
          if (!confirm('Zgoda: wysłać to nagranie Twojego głosu na Twój serwer głosu, aby rozwinąć klon?')) return;
          e.target.disabled = true; e.target.textContent = 'Wysyłam…';
          try { const r = await apihub.enrollVoice(await store.readMedia(v.id), v.mime || 'audio/ogg', 'glos'); e.target.textContent = `✓ +${r.added_seconds} s (razem ${r.seconds} s)`; } catch (er) { e.target.textContent = 'Błąd'; toast(er.message); e.target.disabled = false; }
        } }, 'Dodaj do klonu'))) : h('div', { class: 'muted' }, 'Brak nagrań. Nagraj głos w zakładce „Ja”.')),
    h('div', { class: 'card' }, h('b', {}, '👂 Słuch (rozpoznawanie mowy)'), h('div', { class: 'muted', style: 'margin:4px 0' }, 'Język, w którym mówisz do ALTER.'), sttSel),
    h('div', { class: 'card' }, h('b', {}, '✦ Modele (mózg)'), Object.entries(PROVIDERS).map(([k, p]) => h('div', { class: 'row' }, h('span', { class: 'grow' }, p.label), h('span', { class: `badge ${engine.keys()[k] ? 'green' : ''}` }, engine.keys()[k] ? 'klucz ✓' : 'brak klucza'))),
      h('button', { style: 'margin-top:8px', onclick: () => go('brain') }, 'Klucze i routing →')),
    h('div', { class: 'card' }, h('b', {}, '🧑 Postać'), h('div', { class: 'muted' }, `${prefs().avatarMode === '3d' ? 'ALTER 3D' : 'Portret 2.5D'} · wizemy (kształty ust) w 17 językach · Twoje miny ze skanu sterowane treścią rozmowy.`), h('button', { style: 'margin-top:8px', onclick: () => go('avatar3d') }, 'Wygląd postaci →')));
}

// ---------- LEARNING ENGINE ----------
function renderStyle(m) {
  const st = learning.observedStats();
  const prof = learning.styleProfile();
  const prop = learning.pendingProposal();
  const box = h('div');
  m.append(h('h2', {}, 'Mój styl myślenia'),
    h('div', { class: 'muted' }, 'Uczę się, jak myślisz, komunikujesz się, negocjujesz i decydujesz. Najpierw liczę obserwacje z Twoich wiadomości (lokalnie, bez sieci), potem proponuję opis stylu. Do mózgu trafia WYŁĄCZNIE to, co zatwierdzisz — każda wersja ma historię i cofnięcie.'),
    h('div', { class: 'card' }, h('b', {}, '📊 Obserwacje'), h('div', { style: 'white-space:pre-wrap;margin-top:6px' }, learning.statsSummary(st))),
    h('div', { class: 'row' }, h('button', { class: 'primary', onclick: async (e) => { e.target.disabled = true; e.target.textContent = 'Analizuję…'; try { await engine.proposeStyle(); renderTab(); } catch (er) { toast(er.message); e.target.disabled = false; e.target.textContent = 'Zaproponuj mój profil stylu'; } } }, 'Zaproponuj mój profil stylu'),
      h('button', { onclick: async () => { go('talk'); const r = await engine.startInterview('negocjacje'); chatEl?.append(bubble('assistant', r.content, r, r.id)); } }, '🎓 Nauka: jak negocjuję')),
    box);
  if (prop) {
    const areas = Object.entries(learning.DIMENSIONS).map(([k, label]) => [k, label, h('textarea', { style: 'min-height:70px' }, (prop.profile?.[k] || []).join('\n'))]);
    box.append(h('div', { class: 'card', style: 'border-color:#c8a96a' }, h('b', {}, '🆕 Propozycja do akceptacji'), h('div', { class: 'muted' }, `Źródło: ${prop.provider || ''} ${prop.model || ''} · ${String(prop.created_at).slice(0, 16).replace('T', ' ')}`),
      areas.map(([, label, ta]) => [h('div', { style: 'margin-top:8px;font-weight:600' }, label), ta]),
      prop.evidence ? h('div', { class: 'muted', style: 'margin-top:6px' }, `Dowody: ${prop.evidence}`) : null,
      prop.gaps ? h('div', { class: 'muted' }, `Czego jeszcze nie wiem: ${prop.gaps}`) : null,
      h('div', { class: 'row', style: 'margin-top:10px' },
        h('button', { class: 'primary', onclick: async () => { const edited = Object.fromEntries(areas.map(([k, , ta]) => [k, ta.value.split('\n').map((x) => x.trim()).filter(Boolean)])); const v = await learning.approveProposal(edited); toast(`Styl v${v} zatwierdzony — od teraz w mózgu.`); renderTab(); } }, 'Zatwierdzam'),
        h('button', { class: 'danger', onclick: async () => { await learning.rejectProposal(); renderTab(); } }, 'Odrzucam'))));
  }
  if (prof) {
    box.append(h('div', { class: 'card' }, h('b', {}, `✅ Zatwierdzony styl v${prof.version}`), h('div', { class: 'muted' }, `od ${String(prof.approved_at).slice(0, 10)}`),
      h('div', { style: 'white-space:pre-wrap;margin-top:6px' }, learning.styleForPrompt()),
      h('button', { style: 'margin-top:8px', onclick: async () => { if (!confirm('Cofnąć do poprzedniej wersji stylu?')) return; const v = await learning.rollbackStyle(); toast(v ? `Przywrócono v${v}.` : 'Styl wyłączony (brak wcześniejszej wersji).'); renderTab(); } }, '↶ Cofnij wersję')));
  }
}

// ---------- AGENT ENGINE ----------
function renderAgent(m) {
  const perms = agent.permissions();
  const boxes = Object.entries(agent.ACTION_TYPES).map(([k, t]) => [k, h('input', { type: 'checkbox', style: 'width:auto', ...(perms[k] ? { checked: true } : {}) }), t]);
  const type = h('select', {}, Object.entries(agent.ACTION_TYPES).map(([k, t]) => h('option', { value: k }, `${t.icon} ${t.label}`)));
  const fields = h('div');
  const inputs = {};
  const PH = { to: 'adres e-mail', phone: '+48…', subject: 'temat', body: 'treść', title: 'tytuł', start: '', minutes: 'minuty (np. 30)', place: 'miejsce / adres', url: 'https://…' };
  const draw = () => { fields.replaceChildren(); for (const f of agent.ACTION_TYPES[type.value].fields) { inputs[f] = f === 'body' ? h('textarea', { placeholder: PH[f] }) : h('input', { type: f === 'start' ? 'datetime-local' : 'text', placeholder: PH[f] }); fields.append(h('div', { style: 'margin-top:6px' }, inputs[f])); } };
  type.onchange = draw; draw();
  const preview = h('div');
  const hist = store.all('events').filter((e) => String(e.type).startsWith('agent.')).slice(-15).reverse();
  m.append(h('h2', {}, 'Agent — działania'),
    h('div', { class: 'muted' }, 'Mów normalnie: „napisz maila do Lothara, że…”, „umów spotkanie jutro o 10”, „zadzwoń do…”. Przygotuję gotową akcję — Ty zatwierdzasz jednym kliknięciem, a wiadomość otwiera się w docelowej aplikacji. Nic nie jest wysyłane bez Ciebie.'),
    h('div', { class: 'card' }, h('b', {}, '✍ Przygotuj akcję ręcznie'), h('div', { style: 'height:6px' }), type, fields,
      h('button', { class: 'primary', style: 'margin-top:8px;width:100%', onclick: () => { const raw = { type: type.value }; for (const [f, el] of Object.entries(inputs)) if (el.value) raw[f] = el.value; const a = agent.normalize(raw); preview.replaceChildren(a ? actionCard(a) : h('div', { class: 'muted' }, 'Niepoprawne dane.')); } }, 'Przygotuj kartę'), preview),
    h('div', { class: 'card' }, h('b', {}, '🔐 Uprawnienia agenta'), h('div', { class: 'muted', style: 'margin:4px 0' }, 'Agent nie może sam rozszerzyć uprawnień. Zmiana wymaga Twojego PIN-u i jest zapisywana w historii.'),
      boxes.map(([, cb, t]) => h('label', { class: 'row list-item' }, cb, h('span', { class: 'grow' }, `${t.icon} ${t.label}`))),
      h('button', { class: 'primary', style: 'margin-top:8px', onclick: async () => { const pin = await askPin('Potwierdź zmianę uprawnień PIN-em'); if (pin == null) return; try { await agent.setPermissions(Object.fromEntries(boxes.map(([k, cb]) => [k, cb.checked])), pin); toast('Uprawnienia zmienione.'); renderTab(); } catch (e) { toast(e.message); renderTab(); } } }, 'Zapisz uprawnienia (PIN)')),
    h('div', { class: 'card' }, h('b', {}, '🧾 Historia działań'), hist.length ? hist.map((e) => h('div', { class: 'muted' }, `${String(e.ts || e.created_at).slice(0, 16).replace('T', ' ')} · ${e.type.replace('agent.', '')} · ${e.detail?.type || ''}`)) : h('div', { class: 'muted' }, 'Brak.')));
}

// ---------- MODUŁ 15: WIZYTÓWKA AI ----------
function renderCard(m) {
  const c = structuredClone(cardM.card());
  const inp = (obj, key, ph, type = 'text') => { const el = h('input', { type, placeholder: ph, value: obj[key] || '' }); el.oninput = () => { obj[key] = el.value; }; return el; };
  const ta = (obj, key, ph) => { const el = h('textarea', { placeholder: ph }, obj[key] || ''); el.oninput = () => { obj[key] = el.value; }; return el; };
  const list = (arr, mk, empty) => { const wrap = h('div'); const draw = () => { wrap.replaceChildren(arr.length ? arr.map((it, i) => mk(it, i, draw)) : h('div', { class: 'muted' }, empty)); }; draw(); wrap.redraw = draw; return wrap; };
  const approve = (it) => { const cb = h('input', { type: 'checkbox', style: 'width:auto', ...(it.approved ? { checked: true } : {}) }); cb.onchange = () => { it.approved = cb.checked; }; return h('label', { class: 'muted' }, cb, ' zatwierdzone do wizytówki'); };
  const offers = list(c.offers, (o, i, draw) => h('div', { class: 'card' }, inp(o, 'title', 'nazwa oferty'), h('div', { style: 'height:4px' }), ta(o, 'description', 'opis dla klienta (bez marż, prowizji, cen zakupu, dostawców)'), h('div', { style: 'height:4px' }), inp(o, 'public_price', 'cena publiczna (opcjonalnie)'), h('div', { class: 'row' }, approve(o), h('button', { class: 'danger', onclick: () => { c.offers.splice(i, 1); draw(); } }, 'Usuń'))), 'Brak ofert.');
  const docs = list(c.docs, (d, i, draw) => h('div', { class: 'card' }, inp(d, 'title', 'nazwa dokumentu'), h('div', { style: 'height:4px' }), inp(d, 'url', 'https://… (publiczny link)'), h('div', { class: 'row' }, approve(d), h('button', { class: 'danger', onclick: () => { c.docs.splice(i, 1); draw(); } }, 'Usuń'))), 'Brak dokumentów.');
  const faq = list(c.faq, (f, i, draw) => h('div', { class: 'card' }, inp(f, 'q', 'pytanie klienta'), h('div', { style: 'height:4px' }), ta(f, 'a', 'zatwierdzona odpowiedź'), h('div', { class: 'row' }, approve(f), h('button', { class: 'danger', onclick: () => { c.faq.splice(i, 1); draw(); } }, 'Usuń'))), 'Brak FAQ.');
  const langs = cardM.CARD_LANGS.map((l) => { const cb = h('input', { type: 'checkbox', style: 'width:auto', ...(c.languages.includes(l) ? { checked: true } : {}) }); cb.onchange = () => { c.languages = cb.checked ? [...new Set([...c.languages, l])] : c.languages.filter((x) => x !== l); }; return h('label', { style: 'margin-right:10px;white-space:nowrap' }, cb, ` ${LANGS[l]?.flag || ''} ${l}`); });
  const consent = (key, label) => { const cb = h('input', { type: 'checkbox', style: 'width:auto', ...(c.likeness[key] ? { checked: true } : {}) }); cb.onchange = () => { if (cb.checked && !confirm(`Zgoda na ${label} w PUBLICZNEJ wizytówce. Każdy z linkiem zobaczy/usłyszy ten materiał. Potwierdzasz?`)) { cb.checked = false; return; } c.likeness[key] = cb.checked; }; return h('label', { class: 'row list-item' }, cb, h('span', { class: 'grow' }, label)); };
  const out = h('div');
  const qr = h('div');
  const urlIn = h('input', { placeholder: 'adres wdrożonej wizytówki (https://script.google.com/…/exec)', value: c.url || '' });
  urlIn.oninput = () => { c.url = urlIn.value.trim(); };
  const save = async () => { await cardM.saveCard(c); toast('Wizytówka zapisana.'); };
  const exportPkg = async () => {
    await save();
    try {
      const pkg = cardM.buildPublicPackage(c);
      const json = JSON.stringify(pkg);
      out.replaceChildren(h('div', { class: 'card', style: 'border-color:#3d5a2c' }, h('b', {}, '✓ Pakiet publiczny gotowy — bez danych poufnych'),
        h('div', { class: 'muted' }, `Oferty: ${pkg.offers.length} · FAQ: ${pkg.faq.length} · dokumenty: ${pkg.docs.length} · języki: ${pkg.languages.join(', ')} · wizerunek: ${pkg.likeness.photo ? 'TAK' : 'nie'} · głos: ${pkg.likeness.voice ? 'TAK' : 'nie'}`),
        h('div', { class: 'row', style: 'margin-top:8px' }, h('button', { class: 'primary', onclick: () => shareFile('alter-wizytowka-pakiet.json', json) }, 'Zapisz / wyślij plik'), h('button', { onclick: async () => { await navigator.clipboard?.writeText(json); toast('Skopiowano — wklej do arkusza „Pakiet”, komórka A1.'); } }, 'Kopiuj')),
        h('div', { class: 'muted', style: 'margin-top:6px' }, 'Wklej go do arkusza „Pakiet” (A1) serwera wizytówki. Serwer nie widzi niczego poza tym pakietem.')));
      await store.logEvent('card.exported', { offers: pkg.offers.length, languages: pkg.languages.length });
      return pkg;
    } catch (e) { out.replaceChildren(h('div', { class: 'card', style: 'border-color:#7a2a20;white-space:pre-wrap' }, e.message)); return null; }
  };
  // podgląd lokalny: mózg biznesowy dostaje tylko pakiet
  const pv = h('div', { style: 'max-height:280px;overflow:auto' });
  const pvIn = h('input', { placeholder: 'Napisz jak klient, w dowolnym języku…' });
  const hist = [];
  const pvSend = async () => {
    const t = pvIn.value.trim(); if (!t) return; pvIn.value = '';
    let pkg; try { pkg = cardM.buildPublicPackage(c); } catch (e) { toast('Najpierw popraw pakiet (eksport zablokowany).'); return; }
    hist.push({ role: 'user', content: t }); pv.append(bubble('user', t));
    const b = bubble('assistant', '…'); pv.append(b);
    try { const r = await engine.businessChat(pkg, hist, { onDelta: (d, full) => { if (full) b._body.textContent = full; } }); hist.push({ role: 'assistant', content: r.text }); b._body.textContent = r.text; voice.speak(r.text, { token: voice.newSpeechToken() }); } catch (e) { b._body.textContent = e.code === 'NO_KEYS' ? 'Podgląd wymaga klucza modelu (Mózg → Modele).' : `Błąd: ${e.message}`; }
  };
  m.append(h('h2', {}, 'Wizytówka AI — moduł 15'),
    h('div', { class: 'card' }, h('b', {}, '🧱 Dwa oddzielne mózgi'), h('div', { class: 'muted', style: 'margin-top:4px' }, 'PRYWATNY (ten telefon): pamięć, zadania, styl, klucze — nie opuszcza urządzenia.\nBIZNESOWY (wizytówka): widzi tylko pakiet, który tu zatwierdzisz. Eksport jest blokowany, jeśli wykryję marże, prowizje, ceny zakupu, dostawców, klucze, hasła lub dokumenty poufne.\nWizytówka zawsze mówi, że jest Twoim przedstawicielem AI, nie zawiera umów, nie daje gwarancji, a rezerwacje oznacza „DO POTWIERDZENIA”.')),
    h('div', { class: 'card' }, h('b', {}, '👤 Kim jesteś dla klientów'), inp(c.owner, 'name', 'imię i nazwisko'), h('div', { style: 'height:4px' }), inp(c.owner, 'company', 'firma'), h('div', { style: 'height:4px' }), inp(c.owner, 'role', 'rola (np. CEO, pośrednik)'), h('div', { style: 'height:4px' }), inp(c.owner, 'email', 'publiczny e-mail'), h('div', { style: 'height:4px' }), inp(c.owner, 'website', 'https://strona'), h('div', { style: 'height:4px' }), ta(c, 'intro', 'Krótko o firmie — co robicie, dla kogo, gdzie')),
    h('h3', {}, 'Oferty'), offers, h('button', { onclick: () => { c.offers.push({ id: store.uid(), title: '', description: '', public_price: '', approved: false }); offers.redraw(); } }, '+ Dodaj ofertę'),
    h('h3', {}, 'FAQ'), faq, h('button', { onclick: () => { c.faq.push({ q: '', a: '', approved: false }); faq.redraw(); } }, '+ Dodaj pytanie'),
    h('h3', {}, 'Dokumenty (publiczne linki)'), docs, h('button', { onclick: () => { c.docs.push({ title: '', url: '', approved: false }); docs.redraw(); } }, '+ Dodaj dokument'),
    h('div', { class: 'card' }, h('b', {}, '🌐 Języki'), h('div', { style: 'margin-top:6px;line-height:2' }, langs)),
    h('div', { class: 'card' }, h('b', {}, '📅 Spotkania i przejęcie'), inp(c.booking, 'hours', 'godziny, np. pn–pt 9–17'), h('div', { style: 'height:4px' }), inp(c.booking, 'minutes', 'długość spotkania (min)', 'number'),
      h('div', { class: 'muted', style: 'margin-top:6px' }, 'Rezerwacja tworzy w Twoim kalendarzu wydarzenie „DO POTWIERDZENIA” bez zaproszeń. Raport po polsku przychodzi na Twój e-mail z linkiem „Przejmij rozmowę”.')),
    h('div', { class: 'card' }, h('b', {}, '🛡 Wizerunek i głos w publicznej wizytówce'), h('div', { class: 'muted', style: 'margin:4px 0' }, 'Domyślnie WYŁĄCZONE: wizytówka pokazuje złoty znak „A” i głos przeglądarki. Twoja twarz i klon głosu pojawią się publicznie tylko po Twojej zgodzie.'), consent('photo', 'mój wizerunek (3D)'), consent('voice', 'mój głos (klon)')),
    h('div', { class: 'row' }, h('button', { class: 'primary', onclick: save }, 'Zapisz'), h('button', { onclick: exportPkg }, 'Sprawdź i eksportuj pakiet')), out,
    h('div', { class: 'card' }, h('b', {}, '💬 Podgląd przedstawiciela (lokalnie)'), h('div', { class: 'muted', style: 'margin:4px 0' }, 'Rozmawiasz z mózgiem biznesowym tak, jak zobaczy go klient — dostaje wyłącznie pakiet publiczny. Używa Twojego klucza modelu, nic nie jest publikowane.'), pv, h('div', { class: 'row', style: 'margin-top:6px' }, pvIn, h('button', { class: 'primary shrink', onclick: pvSend }, '➤'))),
    h('div', { class: 'card' }, h('b', {}, '🔗 Link i kod QR'), h('div', { class: 'muted', style: 'margin:4px 0' }, 'Serwer: Google Apps Script (darmowy) — instrukcja w server/card/README.md. Domyślne wdrożenie jest PRYWATNE (tylko Ty). Dostęp „każdy z linkiem” włączasz sam, po decyzji.'), urlIn,
      h('button', { style: 'margin-top:8px', onclick: async () => { await save(); if (!/^https:\/\//.test(c.url || '')) { toast('Wklej adres https wizytówki.'); return; } const data = await QRCode.toDataURL(c.url, { margin: 1, width: 360, color: { dark: '#0d0c0a', light: '#f2ede3' } }); qr.replaceChildren(h('img', { src: data, style: 'width:220px;border-radius:12px;margin-top:8px' }), h('div', {}, h('button', { onclick: () => (Capacitor.isNativePlatform() ? Share.share({ title: 'Moja wizytówka AI', url: c.url }) : navigator.clipboard?.writeText(c.url)) }, 'Udostępnij link'))); } }, 'Pokaż kod QR'), qr));
}
