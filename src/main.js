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
import { MODES, LOCKED_CORE, detectConflicts, diffLines, brainToText, parseBrainText } from './brains.js';
import { PROVIDERS, listModels, probeModels } from './providers.js';
import * as bio from './biometric.js';
import * as behavior from './behavior.js';
import * as mail2 from './ui/mail2.js';
import * as scan2 from './ui/scan2.js';
import * as latency from './latency.js';
import * as extra2 from './ui/extra2.js';
import * as cloud2 from './ui/cloud2.js';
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
import * as core from './core.js';
import { registerAll, MODULE_DEFS, moduleForSection } from './modules.js';
import * as business from './business.js';
import * as health from './health.js';
import * as inst from './instances.js';
import { detectInjection } from './guard.js';
import * as brainmap from './brainmap.js';
import * as nego from './negotiator.js';
import { dashboard } from './home.js';
import * as brain2 from './ui/brain2.js';
import * as learn2 from './ui/learn2.js';
import * as agents2 from './ui/agents2.js';
import * as costsUi from './ui/costs.js';
import * as video2 from './ui/video2.js';
import * as voice2 from './ui/voice2.js';
import * as work2 from './ui/work2.js';
import * as ops from './ops.js';

const APP_VERSION = core.APP_VERSION;
const $app = document.getElementById('app');
const ui = { tab: 'talk', avatar: null, handsFree: false, busy: false, abort: null, photo: null, face: null, bgAt: 0, muted: false };

// ---------- pomocnicze ----------
import { h, toast, fmtDate, sec, hubItem } from './ui/kit.js';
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
  const bioBtn = h('button', { class: 'ghost', 'data-bio-unlock': '', style: 'display:none', onclick: async () => {
    const r = await bio.unlock();
    if (r.ok) return afterUnlock();
    if (r.message) { msg.textContent = r.message; msg.style.color = 'var(--red)'; }
    if (r.reason === 'invalidated' || r.reason === 'stale') bioBtn.style.display = 'none';
    pin.focus();
  } }, '👆 Odblokuj odciskiem palca / twarzą');
  if (hasPin) bio.status().then((st) => { if (st.enabled && st.available) { bioBtn.style.display = ''; msg.textContent = 'Odcisk palca / twarz albo PIN (awaryjnie).'; bioBtn.click(); } });
  pin.addEventListener('keydown', (e) => e.key === 'Enter' && (hasPin ? go() : pin2.focus()));
  pin2.addEventListener('keydown', (e) => e.key === 'Enter' && go());
  $app.append(h('div', { class: 'lock' },
    h('div', { class: 'logo' }, 'ALTER'),
    h('div', { class: 'muted' }, 'Prywatny cyfrowy odpowiednik właściciela'),
    pin, hasPin ? null : pin2,
    h('button', { class: 'primary', onclick: go }, hasPin ? 'Odblokuj' : 'Ustaw PIN i zacznij'),
    msg,
    hasPin ? bioBtn : null,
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
  // Nowa instalacja (brak jakichkolwiek danych): od razu bieżący schemat — nie ma czego migrować ani o czym informować.
  if (store.get('settings', 'schema')?.value == null && !store.all('messages').length && !store.all('memories').length && !store.all('brains').length) await store.setSetting('schema', core.SCHEMA);
  await engine.ensureDefaults();
  await ops.recoverAfterRestart();
  import('./videomail.js').then((vm) => vm.revokeExpired()).then((n) => n && toast(`Cofnięto dostęp do ${n} wygasłych odnośników do filmów.`)).catch(() => {});
  registerAll();
  const mig = await core.migrate().catch((e) => ({ error: e.message }));
  if (mig?.ran?.length && mig.from >= 1) toast(`Zaktualizowano dane do wersji ${APP_VERSION} (kopia sprzed aktualizacji zapisana).`);
  applyTheme();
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
// 5 głównych sekcji (moduł UI): Start · Mój mózg · Moje reprezentacje · Moja praca · Centrum Stwórcy
const TABS = [
  ['talk', '◉', 'Start'], ['brainmap', '✦', 'Mój mózg'], ['reps', '⧉', 'Reprezentacje'], ['work', '▣', 'Praca'], ['creator', '⛨', 'Stwórca'],
];
function renderShell() {
  const header = h('header', { class: 'top' }, h('button', { class: 'burger', onclick: openDrawer, 'aria-label': 'Panel boczny' }, '☰'), h('div', { class: 'title' }, 'ALTER'), h('div', { class: 'state' }, MODES[prefs().mode || 'enhanced']?.label || ''), h('button', { class: 'help-btn', onclick: showHelp, 'aria-label': 'Pomoc' }, '?'));
  $app.replaceChildren(header, h('main', { id: 'main' }), h('nav', { class: 'tabs' }, TABS.map(([id, i, l]) => h('button', { class: ui.tab === id ? 'on' : '', onclick: () => go(id) }, h('span', { class: 'i' }, i), l))));
  renderTab();
}

// ---------- PANEL BOCZNY Z DODATKAMI ----------
const DRAWER = [
  ['START', [
    ['converse', '◉', 'Porozmawiajmy', 'Rozmowa głosowa bez rąk albo pisana. Mów, pytaj, zlecaj.'],
    ['talk', '⌂', 'Pulpit', 'Co się dzieje, co wymaga Twojej decyzji, jakie masz możliwości.'],
  ]],
  ['KOMUNIKACJA', [
    ['mail', '✉️', 'Centrum korespondencji', 'Gmail i poczta domenowa: odbiór, odpowiedzi, wiadomości wideo Twoim głosem w języku odbiorcy — wysyłka po Twojej akceptacji.'],
    ['interpreter', '🗣️', 'Tłumacz na żywo', 'Rozmowa z kimś w innym języku: Ty mówisz po polsku, ALTER mówi w języku rozmówcy i odwrotnie.'],
  ]],
  ['MÓJ MÓZG', [
    ['brainmap', '✦', 'Mój mózg', 'Mapa 15 obszarów: co wiem, skąd, czego się nauczyłem, co czeka na zatwierdzenie.'],
    ['ingest', '📥', 'Naucz się z materiałów', 'PDF, Word, Excel, CSV, tekst, maile, rozmowy, zdjęcia i nagrania — źródło, strona, duplikaty, sprzeczności.'],
    ['teach', '🌱', 'Rozwijaj mój mózg', 'Naucz mnie wiedzy, umiejętności, strategii, wartości — krok po kroku, z podglądem zmian.'],
    ['lab', '⚗', 'Laboratorium mózgu', 'Porównaj odpowiedzi: przed i po nowej wiedzy, różne modele, style, strategie, stanowczość.'],
    ['understand', '👁', 'Co ALTER o mnie rozumie', 'Zatwierdzona wiedza o Tobie i osobno hipotezy do potwierdzenia.'],
    ['identity', '◎', 'Moja tożsamość', 'Charakter, wartości, granice — tylko to, co potwierdzisz. Wnioski AI czekają na Ciebie.'],
    ['memory', '❖', 'Moja pamięć', 'Osiem obszarów pamięci: z datą, źródłem, pewnością, edycją, usuwaniem i eksportem.'],
    ['learnhub', '✎', 'Uczmy się razem', 'Wywiady, wklejona wiedza, analiza, podsumowanie nauki z rozmowy, Akademia języków.'],
    ['academy', '🎓', 'Kursy i quizy', 'Akademia: kursy z quizami i powtórkami — języki i wiedza branżowa.'],
    ['style', '◑', 'Lustro osobowości', 'Twój styl myślenia, komunikacji, negocjacji i decyzji — z uzasadnieniem i źródłem.'],
    ['costs', '💰', 'Centrum kosztów', 'Limity globalny, dzienny, miesięczny, na rozmowę; historia wywołań; faktury; blokada dostawców; dostęp do narzędzi.'],
    ['brain', '⚙', 'Silnik AI i modele', 'Instrukcje, wersje mózgu, modele AI, routing, koszty i limity.'],
  ]],
  ['MOJE REPREZENTACJE', [
    ['avatar3d', '◐', 'Moja postać', 'Wygląd ALTER: cała głowa 3D albo portret; kadr głowa lub z tułowiem.'],
    ['scan', '⌖', 'Skaner twarzy', 'Prowadzę Cię głosem: obroty głowy, 10 min, mowa. Kontrola jakości i ruchu.'],
    ['scanners', '🧬', 'Skanery i profil', 'Pierwsze uruchomienie krok po kroku, pomiar głosu, ruchu głowy, spojrzenia i gestów, wierność klonu głosu, profil z wywiadów.'],
    ['mirror', '◫', 'Lustro na żywo', 'Ruszasz twarzą — Twoja postać 3D robi to samo.'],
    ['voicepanel', '♪', 'Mój głos', 'Stan serwera głosu, próbki, języki przetestowane i nie, czasy, błędy, tryby głosu, usuwanie próbek.'],
    ['apihub', '⇋', 'Silniki i serwer głosu', 'Adres i token serwera głosu, wybór silników mowy, rozpoznawania i postaci.'],
    ['factory', '🏭', 'Fabryka reprezentacji', 'Utwórz nowego ALTER: Negocjator, Dyrektor Handlowy, Analityk, Tłumacz… — test i aktywacja przez Ciebie.'],
    ['conversations', '💬', 'Centrum rozmów', 'Wszystkie rozmowy naraz: etap, ryzyko, ustalenia, decyzje, następny krok; przejmij, wstrzymaj, zakończ.'],
    ['instances', '⧉', 'Moje instancje', 'Rozmowy naraz w wielu językach — każda z własną kartą sterowania (negocjator).'],
    ['card', '◇', 'Moja wizytówka', 'Twój przedstawiciel AI dla klientów: zakres informacji, linki z terminem, QR.'],
    ['video', '▶', 'Wiadomości wideo', 'Twoja postać mówi Twoim głosem: treść, język, tło, kadr, podgląd, zapis pliku, biblioteka.'],
  ]],
  ['MOJA PRACA', [
    ['business', '▣', 'Mój biznes', 'Projekty i firmy osobno: klienci, zadania, ustalenia, oferty, ryzyka.'],
    ['sales', '💼', 'Cykl sprzedaży', 'Lead → płatność; dostawcy, produkty, zapotrzebowania, dopasowania, prowizje, terminy — osobno dla każdej firmy.'],
    ['finance', '¤', 'Moje finanse', 'Przychody, koszty i cele — osobno dla każdego projektu.'],
    ['tasks', '☑', 'Zadania', 'Zadania i przypomnienia systemowe.'],
    ['weekly', '📊', 'Podsumowanie tygodnia', 'Rozmowy, zadania, poczta, wideo, agenci i koszty z ostatnich 7 dni.'],
    ['agent', '⚡', 'Mój agent', 'Plany, kolejka zadań, autonomia 0–10, uprawnienia, dziennik działań.'],
    ['health', '♥', 'Dbamy o zdrowie', 'ŻYJEMY 200 LAT: badania, wyniki i trendy, nawyki, posiłki, pytania do lekarza.'],
    ['world', '✧', 'Mój świat', 'Duch i styl, ALTER widzi ekran, poranny briefing, zdjęcia i pływająca głowa.'],
    ['integrations', '⇄', 'Integracje', 'Rzeczywisty stan połączeń: modele, głos, wizytówka, urządzenia.'],
    ['connect', '🔌', 'Połączenia', 'Poczta, kalendarz, AUREU, WhatsApp: minimalne uprawnienia, szkice do zatwierdzenia, dziennik, odłączanie.'],
  ]],
  ['CENTRUM STWÓRCY', [
    ['creator', '⛨', 'Centrum Stwórcy', 'Uprawnienia, blokady integracji, wersje, kopie, eksport, linki, koszty, wyłącznik.'],
    ['infra', '☁', 'Infrastruktura (chmura)', 'Serwer głosu w Google Cloud: stan, koszty i limit, start, stop, diagnostyka, wersje, STOP awaryjny — z telefonu.'],
    ['guardian', '🛡', 'Bezpieczeństwo', 'Wyłącznik, blokada, ochrona instrukcji, trwałe usuwanie danych.'],
    ['updates', '↻', 'Aktualizacje', 'Wersja, migracje danych, moduły i powrót do stanu sprzed aktualizacji.'],
    ['settings', '⚙', 'Ustawienia', 'Wygląd (jasny/ciemny), mowa, powiadomienia, kopia danych.'],
    ['me', '☺', 'Zdjęcia i nagrania', 'Materiały tożsamości, nagrania głosu, pływająca głowa.'],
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
    h('input', { class: 'drawer-search', placeholder: 'Szukaj funkcji…', oninput: (e) => { const q = e.target.value.toLowerCase(); dr.querySelectorAll('.item').forEach((it) => { it.style.display = !q || it.textContent.toLowerCase().includes(q) ? '' : 'none'; }); } }),
    DRAWER.map(([sec, items]) => [sec ? h('div', { class: 'muted', style: 'margin:10px 4px 4px;letter-spacing:1px' }, sec) : null,
      items.filter(([id]) => { const md = moduleForSection(id); return !md || core.isEnabled(md.id); }).map(([id, ic, t, d]) => h('div', { class: 'item', onclick: () => act(id) }, h('div', { class: 'ic' }, ic), h('div', {}, h('div', { style: 'font-weight:600' }, t), h('div', { class: 'd' }, d))))]),
    h('div', { class: 'sep' }),
    h('div', { class: 'muted', style: 'margin:0 4px 6px' }, 'TRYB'),
    h('div', { class: 'seg', style: 'padding:0 4px' }, Object.entries(MODES).map(([k, v]) => h('button', { class: (prefs().mode || 'enhanced') === k ? 'on' : '', onclick: async () => { await setPrefs({ mode: k }); close(); renderShell(); } }, v.label))));
  document.body.append(back, dr);
}
/** Globalny STOP (jedna implementacja dla pulpitu, Centrum Stwórcy, Bezpieczeństwa i ustawień agenta):
 *  zatrzymuje mowę i wszystkie rozmowy, anuluje oczekujące operacje, oznacza wykonane działania zewnętrzne jako nieodwracalne. */
async function setGlobalStop(on) {
  await setPrefs({ killSwitch: !!on });
  if (on) { await voice.stopAll(); await inst.stopAll(); await ops.cancelPending('globalny STOP'); setHandsFree(false); await floating.hide(); }
  await store.logEvent('security.global_stop', { on: !!on });
}
function go(tab, { back = false } = {}) { try { ui.cleanup?.(); } catch { /* brak */ } ui.cleanup = null; if (!back && ui.tab && ui.tab !== tab) { ui.nav = [...(ui.nav || []), ui.tab].slice(-30); } ui.tab = tab; if (location.hash.slice(1) !== tab) history.replaceState(null, '', `#${tab}`); renderShell(); }
// Bezpośrednie linki do ekranów (#brainmap, #memory…) — tylko po odblokowaniu
window.addEventListener('hashchange', () => { const t = location.hash.slice(1); if (store.isUnlocked() && t && t !== ui.tab && SCREENS[t]) go(t); });
const screenInfo = (tab) => { for (const [, items] of DRAWER) for (const [id, , t, d] of items) if (id === tab) return { t, d }; return null; };
function renderTab() {
  const m = document.getElementById('main');
  m.replaceChildren();
  (SCREENS[ui.tab] || renderTalk)(m);
  // standard interfejsu: każdy ekran ma krótki opis przeznaczenia (z opisu w menu), jeśli sam go nie pokazuje
  const info = screenInfo(ui.tab); const h2 = m.querySelector('h2');
  if (info && h2 && !m.querySelector('.screen-intro') && !h2.nextElementSibling?.classList.contains('muted')) h2.after(h('div', { class: 'muted screen-intro' }, info.d));
}
/** Wstecz: najpierw zamyka okno/menu, potem wraca do poprzedniego ekranu, na końcu na Start. Zwraca false = wyjście. */
function goBack() {
  const overlay = document.querySelector('.help-box, .drawer'); if (overlay) { document.querySelectorAll('.help-box, .drawer, .drawer-back').forEach((e) => e.remove()); return true; }
  if (!store.isUnlocked()) return false;
  const prev = (ui.nav || []).pop(); if (prev) { go(prev, { back: true }); return true; }
  if (ui.tab !== 'talk') { go('talk', { back: true }); return true; }
  return false;
}
window.addEventListener('keydown', (e) => { if (e.key === 'Escape') goBack(); });
// klawiatura ekranowa: pole z fokusem przewijane nad klawiaturę
document.addEventListener('focusin', (e) => { if (/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) setTimeout(() => e.target.scrollIntoView?.({ block: 'center', behavior: 'smooth' }), 320); });
function showHelp() {
  const info = screenInfo(ui.tab) || { t: 'Start', d: 'Rozmowa z ALTER i pulpit: co się dzieje, co wymaga decyzji, jakie masz możliwości.' };
  const back = h('div', { class: 'drawer-back', onclick: () => { back.remove(); box.remove(); } });
  const box = h('div', { class: 'card help-box' }, h('b', {}, `Pomoc: ${info.t}`), h('div', { style: 'margin:6px 0' }, info.d),
    h('div', { class: 'muted' }, 'Menu ☰ ma wyszukiwarkę funkcji. Każda zmiana w mózgu czeka na Twoje zatwierdzenie i da się ją cofnąć. Globalny STOP jest na pulpicie Start i w Centrum Stwórcy.'),
    h('div', { class: 'row', style: 'margin-top:8px' }, h('button', { onclick: () => { back.remove(); box.remove(); showIntro(); } }, 'Wprowadzenie'), h('button', { class: 'primary', onclick: () => { back.remove(); box.remove(); } }, 'Zamknij')));
  document.body.append(back, box);
}
const INTRO = [['◉ Start', 'Mów albo pisz. Pulpit pokazuje, co się dzieje, co wymaga Twojej decyzji i jakie masz możliwości. Globalny STOP zatrzymuje wszystko.'], ['✦ Mój mózg', 'Uczysz mnie wiedzy, zasad i stylu. Każda zmiana czeka na Twoje zatwierdzenie; możesz ją przetestować w Laboratorium i cofnąć.'], ['⧉ Reprezentacje', 'Twoje wyspecjalizowane ALTER-y prowadzą rozmowy w wielu językach w granicach Twoich kart — trudne decyzje wracają do Ciebie.'], ['⛨ Centrum Stwórcy', 'Ty decydujesz: uprawnienia, blokady, koszty, wersje, kopie. Żaden agent ani dokument nie zmieni tych ustawień.']];
function showIntro(i = 0) {
  const back = h('div', { class: 'drawer-back' }); const close = async () => { back.remove(); box.remove(); await setPrefs({ onboarded: true }); renderTab(); };
  const box = h('div', { class: 'card help-box' }, h('div', { class: 'muted' }, `Wprowadzenie ${i + 1}/${INTRO.length}`), h('b', {}, INTRO[i][0]), h('div', { style: 'margin:6px 0' }, INTRO[i][1]),
    h('div', { class: 'row' }, h('button', { onclick: close }, 'Pomiń'), h('button', { class: 'primary', onclick: () => { back.remove(); box.remove(); if (i + 1 < INTRO.length) showIntro(i + 1); else close(); } }, i + 1 < INTRO.length ? 'Dalej' : 'Zaczynamy')));
  document.body.append(back, box);
}
const SCREENS = {};
/** Postać do nagrań wideo: ta sama logika co na ekranie rozmowy (3D ze skanu / zdjęcia albo portret). */
const withMotion = (a) => { try { a?.setMotion?.(behavior.liveSettings().motion); } catch { /* domyślny ruch */ } return a; };
function makeVideoAvatar(canvas, framing = 'head') { return withMotion(makeVideoAvatar0(canvas, framing)); }
function makeVideoAvatar0(canvas, framing = 'head') {
  if (prefs().avatarMode === '3d' && ui.profile && ui.scanImg) { const a = new Face3DAvatar(canvas, { framing }); a.setFaceFromPixels(ui.scanImg, Float32Array.from(ui.profile.neutral), ui.profile.w, ui.profile.h, ui.profile); return a; }
  if (prefs().avatarMode === '3d' && ui.photo && ui.face?.landmarks) { const a = new Face3DAvatar(canvas, { framing }); a.setFace(ui.photo, ui.face.landmarks).catch(() => {}); return a; }
  const a = new PortraitAvatar(canvas); if (ui.photo) a.setPhoto(ui.photo, ui.face); else a.start(); return a;
}
const app = { ui, go: (t) => go(t), renderTab: () => renderTab(), pendingCard: (x) => pendingCard(x), prefs: () => prefs(), setPrefs: (p) => setPrefs(p), pinGate: (t) => pinGate(t), controlCardEditor: (x) => controlCardEditor(x), makeAvatar: (c, f) => makeVideoAvatar(c, f) };
registerScreens();
function registerScreens() { Object.assign(SCREENS, { infra: cloud2.renderInfra(app), weekly: extra2.renderWeekly(app), academy: extra2.renderAcademy(app), interpreter: extra2.renderInterpreter(app), scanners: scan2.renderScanners(app), mail: mail2.renderMail(app), connect: work2.renderConnect(app), sales: work2.renderSales(app), voicepanel: voice2.renderVoicePanel(app), costs: costsUi.renderCosts(app), factory: agents2.renderFactory(app), conversations: agents2.renderConversations(app), ingest: learn2.renderIngest(app), teach: brain2.renderTeach(app), lab: brain2.renderLab(app), understand: brain2.renderUnderstand(app), talk: renderTalk, memory: renderMemory, tasks: renderTasks, brain: renderBrain, me: renderMe, settings: renderSettings, growth: renderGrowth, spirit: renderSpirit, screen: renderScreen, avatar3d: renderAvatarMode, scan: renderScan, mirror: renderMirror, learn: renderLearn, knowledge: renderKnowledge, analyze: renderAnalyze, apihub: renderApiHub, style: renderStyle, agent: renderAgent, card: renderCard, learnhub: renderLearnHub, world: renderWorld, instances: renderInstances, business: renderBusiness, finance: renderFinance, health: renderHealth, integrations: renderIntegrations, guardian: renderGuardian, updates: renderUpdates, brainmap: renderBrainMap, area: renderArea, identity: renderIdentity, reps: renderReps, work: renderWork, creator: renderCreator, video: video2.renderVideo(app) });
}

// ---------- ROZMOWA ----------
let chatEl, partialEl, micEl, micBtn, statusChip;
function renderTalk(m) {
  const canvas = h('canvas');
  const mode = prefs().mode || 'enhanced';
  statusChip = h('div', { class: 'modechip', onclick: cycleMode }, MODES[mode]?.label || mode);
  micEl = h('div', { class: 'mic' }, 'mikrofon wył.');
  const label = h('div', { class: 'label' }, ui.photo ? 'Portret 2.5D — wersja tymczasowa (nie model 3D)' : 'Brak zdjęcia — dodaj w ☰ → Zdjęcia i nagrania');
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
  m.append(h('div', { class: 'talk' }, stage, homeStrip(), chatEl, partialEl, h('div', { class: 'inputbar' }, micBtn, ta, sendBtn)));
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
  withMotion(ui.avatar);
  const msgs = store.all('messages').sort((a, b) => a.created_at.localeCompare(b.created_at)).slice(-60);
  if (!msgs.length) chatEl.append(bubble('assistant', 'Jestem ALTER. Mów albo pisz. Działają już: „zapamiętaj …”, „przypomnij mi jutro o 9 …”, „dodaj zadanie …”, „co ustaliliśmy w sprawie …”. Rozmowę z modelem AI włączysz, wklejając klucz w ☰ → Silnik AI i modele.'));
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
  const meter = latency.turn({ source, text });
  const splitter = voice.sentenceSplitter((s) => { if (speakOn) { meter.mark('first_speech'); voice.speak(s, { token }); } });
  try {
    const res = await engine.handleInput(text, {
      source, signal: ctrl.signal, getScreen: floating.supported() ? floating.getScreen : null, modeOverride: opts.modeOverride || null,
      onDelta: (d, full, info) => {
        if (info?.emotion) { playEmotion(info.emotion); emoted = true; return; }
        if (info?.action) return;
        if (info?.status) { ab._body.textContent = info.status; return; }
        if (info?.switching) { ab._body.textContent = `Zmieniam dostawcę (${PROVIDERS[info.switching]?.label} nie odpowiada)…`; return; }
        if (!d) return;
        meter.mark('first_token'); streamed = true;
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
    if (streamed) splitter.flush(); else if (speakOn && res.content) { meter.mark('first_speech'); voice.speak(res.content, { token }); }
    meter.end({ ok: true, reply: res.content || '', model: res.model || null, spoken: speakOn }).catch(() => {});
    if (chatEl) chatEl.scrollTop = chatEl.scrollHeight;
  } catch (e) {
    ab._body.textContent = `Błąd: ${e.message}`; meter.end({ ok: false, error: e.message }).catch(() => {});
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
  const fScope = h('select', { onchange: () => draw() }, h('option', { value: '' }, 'Wszystkie obszary pamięci'), Object.entries(brainmap.SCOPES).map(([k, v]) => h('option', { value: k }, v)));
  const fStatus = h('select', { onchange: () => draw() }, h('option', { value: '' }, 'Każdy status'), ['aktywny', 'oczekuje', 'do weryfikacji', 'zastąpiony', 'odrzucony'].map((k) => h('option', { value: k }, k)));
  const draw = () => {
    const shown = brainmap.search(q.value.trim(), { scope: fScope.value, status: fStatus.value });
    list.replaceChildren(...(shown.length ? shown.map(memCard) : [h('div', { class: 'muted' }, 'Brak wpisów.')]));
  };
  const memCard = (x) => h('div', { class: 'card' },
    h('div', { class: 'list-item' }, h('div', { class: 'grow' },
      h('div', {}, h('span', { class: `badge ${x.kind === 'fakt' ? 'green' : x.kind === 'deklaracja' ? 'gold' : x.kind === 'korekta' ? 'red' : 'amber'}` }, MEMORY_KINDS[x.kind] || x.kind), h('span', { class: 'badge' }, x.category), x.status !== 'aktywny' ? h('span', { class: 'badge' }, x.status) : null),
      h('div', { class: 't', style: 'margin-top:6px' }, x.content),
      h('div', { class: 'muted', style: 'margin-top:4px' }, `${fmtDate(x.created_at)} · źródło: ${x.source || '—'} · ${brainmap.SCOPES[brainmap.scopeOf(x)]} · ${x.status || 'aktywny'} · pewność ${Math.round((x.confidence ?? 1) * 100)}% · ${brainmap.originOf(x) === 'AI' ? 'wniosek AI' : 'od Ciebie'}`))),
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
    h('div', { style: 'height:10px' }), q, h('div', { class: 'row', style: 'margin-top:6px' }, fScope, fStatus),
    h('button', { style: 'margin-top:6px', onclick: () => shareFile(`alter-pamiec-${today()}.json`, JSON.stringify(brainmap.exportMemory({ scope: fScope.value || null }), null, 1)) }, 'Eksportuj pamięć (JSON, bez danych zdrowotnych)'),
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
    const inp = h('input', { type: info.local ? 'text' : 'password', placeholder: keys[p] ? (info.local ? `zapisany: ${keys[p]}` : 'klucz zapisany (wklej nowy, aby zmienić)') : (info.local ? 'adres serwera, np. http://192.168.1.10:11434' : 'wklej klucz API'), autocomplete: 'off' });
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
          if (p === 'gemini') status.textContent = `Klucz przyjęty (${list.length} modeli na liście). Sprawdzam, które naprawdę odpowiadają…`;
          const pick = await probeModels(p, k, list);
          if (p === 'gemini' && !pick.economy) throw new Error(`żaden model nie odpowiedział (${pick.probes.map((x) => `${x.model}: ${x.status || 'brak połączenia'}`).join(', ')})`);
          const c = engine.modelsCfg();
          await store.setSetting('keys', { ...engine.keys(), [p]: k });
          await store.setSetting('models', { ...c, [p]: { list, economy: pick.economy, advanced: pick.advanced, fallback: pick.fallback, unavailable: pick.unavailable, exhausted: pick.exhausted, probes: pick.probes, checked_at: new Date().toISOString() } });
          await store.logEvent('integration.connected', { provider: p, models: list.length, working: pick.fallback.length });
          toast(pick.probes.length ? `${info.label}: działa ${pick.fallback.length} z ${pick.probes.length} sprawdzonych modeli.` : `${info.label}: działa (${list.length} modeli).`);
          renderTab();
        } catch (e) { status.textContent = `Błąd: ${e.message}`; status.style.color = 'var(--red)'; }
      } }, 'Zapisz i sprawdź')),
      status,
      cfg[p]?.list?.length ? h('div', { class: 'row', style: 'margin-top:8px' }, h('div', {}, h('div', { class: 'muted' }, 'ekonomiczny'), selE), h('div', {}, h('div', { class: 'muted' }, 'zaawansowany'), selA)) : null,
      cfg[p]?.probes?.length ? h('div', { class: 'muted', 'data-probes': p, style: 'margin-top:6px' }, `Sprawdzone ${String(cfg[p].checked_at || '').slice(0, 16).replace('T', ' ')}: ` + cfg[p].probes.map((x) => `${x.model} ${x.status === 200 ? `✓ ${(x.ms / 1000).toFixed(1)} s` : x.status === 404 ? '✗ wycofany / niedostępny dla konta' : x.status === 429 ? (x.quota === 'day' ? '⚠ dzienny limit darmowej puli wyczerpany (wraca po północy czasu USA)' : x.quota === 'minute' ? '⚠ chwilowy limit minutowy' : '✗ poza darmową pulą (limit 0)') : x.status === 503 ? '⚠ przeciążony' : `✗ ${x.status || 'brak połączenia'}`}`).join(' · ') + '. Przy błędzie ALTER sam przechodzi na kolejny działający model tego dostawcy.') : null,
      keys[p] ? h('button', { class: 'ghost', style: 'margin-top:8px', onclick: async () => { const k2 = { ...engine.keys() }; delete k2[p]; await store.setSetting('keys', k2); await store.logEvent('integration.disconnected', { provider: p }); renderTab(); } }, 'Odłącz') : null));
  }
  const routing = cfg.routing || {};
  const keyed = engine.keyedProviders();
  const mk = (tier) => { const s = h('select', {}, h('option', { value: '' }, 'automatycznie'), keyed.map((p) => h('option', { value: p }, PROVIDERS[p].label))); s.value = routing[tier] || ''; s.onchange = async () => { const c = engine.modelsCfg(); await store.setSetting('models', { ...c, routing: { ...(c.routing || {}), [tier]: s.value || undefined } }); toast('Zapisano routing.'); }; return s; };
  wrap.append(h('div', { class: 'card' }, h('b', {}, 'Routing'), h('div', { class: 'muted', style: 'margin:4px 0 8px' }, 'Proste pytania → model ekonomiczny. Strategia, analizy, umowy, liczby → zaawansowany. Tryb Deep Analysis → dwa modele niezależnie + porównanie. Gdy dostawca nie odpowiada, ALTER przełącza się na kolejnego.'),
    h('div', { class: 'row' }, h('div', {}, h('div', { class: 'muted' }, 'ekonomiczny'), mk('economy')), h('div', {}, h('div', { class: 'muted' }, 'zaawansowany'), mk('advanced')))));
  wrap.append(budgetCard());
  wrap.append(h('div', { class: 'card muted' }, 'Subskrypcje (ChatGPT Plus, Claude Pro, Gemini Advanced) NIE dają dostępu przez API — aplikacja potrzebuje kluczy API od dostawców. Zmiana modelu nie zmienia pamięci, osobowości ani instrukcji: one są w ALTER, nie u dostawcy.'));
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
    h('div', { class: 'card warn' }, h('b', {}, 'Stan uczciwie: '), 'postać 3D = siatka Twojej twarzy ze skanu lub zdjęcia + ogólny kształt głowy (tył głowy nie jest fotograficzny). Usta: kształty głosek (wizemy) Twoimi minami ze skanu. Głos: Twój klon tylko wtedy, gdy działa Twój serwer głosu (Mój głos); bez niego — głos systemu telefonu.'),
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
function renderSettingsBase(m) {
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
      h('div', { class: 'row' }, h('b', {}, p.killSwitch ? 'Agent WYŁĄCZONY' : 'Agent włączony'), h('button', { class: `shrink ${p.killSwitch ? 'primary' : 'danger'}`, onclick: async () => { await setGlobalStop(!p.killSwitch); await store.logEvent('security.kill_switch', { on: !p.killSwitch }); renderTab(); } }, p.killSwitch ? 'Włącz' : 'Wyłącz natychmiast')),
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
        } catch (err) { out.replaceChildren(h('div', { class: 'card err' }, err.code === 'NO_KEYS' ? 'Najpierw podłącz model AI (☰ → Silnik AI i modele).' : err.message)); }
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
      if (!ui.photo) return toast('Najpierw dodaj zdjęcie twarzy (☰ → Zdjęcia i nagrania).');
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
  info.textContent = p ? `Główne zdjęcie: ${p.name || 'zdjęcie'} · ${p.face ? 'twarz wykryta' : 'twarzy nie wykryto'}` : 'Brak zdjęć — dodaj je w ☰ → Zdjęcia i nagrania.';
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
      const only = ui.scanOnly || null; ui.scanOnly = null;
      const r = await scanner.runScan(video, {
        signal: ctrl.signal, skip, speak: scanSpeak, only, base: only ? ui.profile : null,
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
      const cmp = r.completeness || {};
      const rej = Object.entries(r.rejected || {});
      result.replaceChildren(
        r.static ? h('div', { class: 'card err' }, h('b', {}, 'Nie wykryto ruchu twarzy.'), h('div', {}, r.kept ? 'To wygląda na nieruchomy obraz (np. zdjęcie). Twój wcześniejszy profil mimiki został zachowany bez zmian.' : 'To wygląda na nieruchomy obraz (np. zdjęcie). Zapisałem tylko kształt twarzy — mimika NIE została zapisana. Zrób skan na żywo, ruszając twarzą.')) : null,
        h('div', { class: `card ${cmp.complete ? 'ok' : 'warn'}` }, h('b', {}, `${r.partial ? 'Profil uzupełniony' : cmp.complete ? 'Profil mimiki kompletny' : 'Profil mimiki niekompletny'}: ${r.expressions}/${r.of} min, ${r.speech} klatek mowy`),
        h('div', { class: 'muted', style: 'margin:6px 0;white-space:pre-wrap' }, r.summary.map((x) => `• ${x.label}: siła ${Math.round(x.peak * 100)}%, ruch ${x.magnitude ?? '?'} px, asymetria uśmiechu L/P ${x.asym.smile.toFixed(2)}`).join('\n')),
        cmp.missingGeometry?.length ? h('div', { class: 'muted' }, `Brakujące ujęcia głowy: ${cmp.missingGeometry.join(', ')}`) : null,
        rej.length ? h('div', { class: 'muted', style: 'white-space:pre-wrap' }, `Odrzucone:\n${rej.map(([k, v]) => `• ${k}: ${v}`).join('\n')}`) : null,
        h('button', { class: 'primary', onclick: () => go('talk') }, 'Zobacz siebie w 3D'), h('button', { style: 'margin-left:8px', onclick: () => go('mirror') }, 'Lustro na żywo')));
    } catch (e) { result.replaceChildren(h('div', { class: 'card err' }, e.message)); }
    finally { scanner.closeCamera(stream); panel.style.display = 'none'; startBtn.style.display = 'block'; startBtn.textContent = 'Skanuj ponownie'; }
  } }, meta ? 'Skanuj ponownie' : 'Rozpocznij skan (ok. 3 minuty)');
  m.append(h('h2', {}, 'Skaner twarzy i mimiki'),
    h('div', { class: 'muted' }, 'Ustaw telefon na wysokości twarzy, w dobrym świetle, przodem do okna. Prowadzę Cię głosem: 7 ujęć głowy, 10 Twoich min (uśmiech, śmiech, brwi, mrugnięcie, zdziwienie…) i 8 sekund mowy. Zapisuję prawdziwy kształt każdej Twojej miny — postać 3D będzie je grać zamiast sztucznych ruchów.'),
    meta ? h('div', { class: 'card ok', style: 'margin-top:10px' }, `Masz profil mimiki z ${fmtDate(meta.created_at)}: ${meta.expressions?.length || 0} min, ${meta.speechFrames || 0} klatek mowy.`) : null,
    meta && ui.profile ? (() => {
      const comp = scanner.completeness(ui.profile);
      const boxes = scanner.RESCANNABLE().map((x) => [x.id, h('input', { type: 'checkbox', style: 'width:auto', ...([...comp.missingGeometry, ...comp.missingExpressions].includes(x.id) || (x.id === 'speech' && !comp.speech) ? { checked: true } : {}) }), x.label]);
      return h('details', { class: 'card' }, h('summary', {}, `Popraw wybrane elementy (bez utraty reszty) — brakuje: ${comp.missingGeometry.length + comp.missingExpressions.length + (comp.speech ? 0 : 1)}`),
        boxes.map(([, cb, l]) => h('label', { class: 'row list-item' }, cb, h('span', { class: 'grow' }, l))),
        h('button', { class: 'primary', style: 'margin-top:6px;width:100%', onclick: () => { const sel = boxes.filter(([, cb]) => cb.checked).map(([id]) => id); if (!sel.length) return toast('Zaznacz elementy.'); ui.scanOnly = sel; startBtn.click(); } }, 'Skanuj ponownie wybrane'));
    })() : null,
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
        const prov = engine.keyedProviders()[0];
        const consent = prov ? confirm(`Wysłać wklejony tekst (${ta.value.length} znaków) do modelu ${prov} w celu wyodrębnienia wiedzy?\n\nAnuluj = analiza tylko na telefonie (prostsza).`) : false;
        const items = await engine.extractKnowledge(ta.value, { consent });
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
  CapApp.addListener('backButton', () => { if (!goBack()) CapApp.minimizeApp(); });
}

boot().catch((e) => { $app.textContent = `Błąd startu: ${e.message}`; });

// Wersja przeglądarkowa (PWA): instalacja na ekranie głównym i praca offline. W APK/iOS nie rejestrujemy service workera.
if (!Capacitor.isNativePlatform() && 'serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
  window.addEventListener('load', () => { navigator.serviceWorker.register('./sw.js', { scope: './' }).catch(() => { /* bez PWA aplikacja działa normalnie */ }); });
}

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
          try { const r = await apihub.enrollVoice(await store.readMedia(v.id), v.mime || 'audio/ogg', 'glos', v.id); e.target.textContent = `✓ +${r.added_seconds} s (razem ${r.seconds} s)`; } catch (er) { e.target.textContent = 'Błąd'; toast(er.message); e.target.disabled = false; }
        } }, 'Dodaj do klonu'))) : h('div', { class: 'muted' }, 'Brak nagrań. Nagraj głos w ☰ → Zdjęcia i nagrania.')),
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
function renderAgentBase(m) {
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
  if (!c.name) c.name = 'Wizytówka główna';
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
    try { const r = await engine.businessChat(pkg, hist, { onDelta: (d, full) => { if (full) b._body.textContent = full; } }); hist.push({ role: 'assistant', content: r.text }); b._body.textContent = r.text; voice.speak(r.text, { token: voice.newSpeechToken() }); } catch (e) { b._body.textContent = e.code === 'NO_KEYS' ? 'Podgląd wymaga klucza modelu (☰ → Silnik AI i modele).' : `Błąd: ${e.message}`; }
  };
  // wiele wizytówek: przełącznik, nowa/duplikat/usuń, publikacja wyłącznie za zgodą (PIN + słowo „publikuję”)
  const all = cardM.cards(); const act = cardM.activeId();
  m.append(h('div', { class: 'chips', 'data-cards': '' }, ...all.map((x) => h('button', { class: `chip ${x.id === act ? 'on' : ''}`, 'data-card': x.name, onclick: async () => { await cardM.setActive(x.id); renderTab(); } }, `${x.name}${x.published ? ' · 🌐' : ' · 🔒'}`)),
    h('button', { class: 'chip', 'data-card-new': '', onclick: async () => { const n = prompt('Nazwa nowej wizytówki (np. „EYFEL — Niemcy”)', 'Nowa wizytówka'); if (!n) return; const x = await cardM.newCard(n); await cardM.setActive(x.id); renderTab(); } }, '+ Nowa'),
    act ? h('button', { class: 'chip', 'data-card-dup': '', onclick: async () => { const x = await cardM.newCard(`${c.name || 'Wizytówka'} (kopia)`, { from: act }); await cardM.setActive(x.id); renderTab(); } }, 'Duplikuj') : null),
    act ? h('div', { class: 'row', 'data-card-pub': '' }, h('span', { class: 'grow muted' }, c.published ? `🌐 Opublikowana ${fmtDate(c.published_at)} — możesz wycofać w każdej chwili.` : '🔒 Prywatna — nikt poza Tobą jej nie widzi. Publikacja tylko za Twoją zgodą.'),
      c.published ? h('button', { class: 'shrink', onclick: async () => { await cardM.setPublished(act, false); toast('Publikacja wycofana, linki unieważnione.'); renderTab(); } }, 'Wycofaj publikację')
        : h('button', { class: 'shrink', 'data-card-publish': '', onclick: async () => { const zg = prompt('Aby opublikować, wpisz: publikuję'); if (!zg) return; if (!(await pinGate('Publikacja wizytówki — PIN'))) return; try { await cardM.setPublished(act, true, { authorized: true, consent: zg }); toast('Opublikowana.'); } catch (e) { toast(e.message); } renderTab(); } }, 'Opublikuj…'),
      all.length > 1 ? h('button', { class: 'shrink danger', onclick: async () => { if (!(await pinGate(`Usunięcie wizytówki „${c.name}” — PIN`))) return; await cardM.removeCard(act, { authorized: true }); renderTab(); } }, 'Usuń') : null) : null);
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

// =====================================================================
// ALTER 1.0 — ekrany: wygląd, huby, agent+, instancje, biznes, finanse, zdrowie, integracje, bezpieczeństwo, aktualizacje
// =====================================================================
function applyTheme() {
  const t = prefs().theme || 'auto';
  if (t === 'auto') document.documentElement.removeAttribute('data-theme'); else document.documentElement.setAttribute('data-theme', t);
}
document.addEventListener('visibilitychange', () => document.documentElement.classList.toggle('bg-paused', document.hidden));

const today = () => new Date().toLocaleDateString('sv-SE');
async function pinGate(title) { const pin = await askPin(title); if (pin == null) return false; if (!(await store.verifyPin(pin))) { toast('Nieprawidłowy PIN.'); return false; } return pin; }

function renderSettings(m) {
  const t = prefs().theme || 'auto';
  m.append(sec('Wygląd', h('div', { class: 'seg' }, [['auto', 'Jak system'], ['dark', 'Ciemny'], ['light', 'Jasny']].map(([k, l]) => h('button', { class: t === k ? 'on' : '', onclick: async () => { await setPrefs({ theme: k }); applyTheme(); renderTab(); } }, l))),
    h('div', { class: 'muted', style: 'margin-top:6px' }, 'Animowane tło zatrzymuje się, gdy aplikacja jest w tle, i wyłącza przy ograniczonym ruchu w systemie (oszczędność baterii).')));
  renderSettingsBase(m);
}

function renderLearnHub(m) {
  const goals = store.get('settings', 'growthGoals')?.value || [];
  const lang = h('select', {}, Object.entries(LANGS).filter(([k]) => k !== 'pl').map(([k, v]) => h('option', { value: k, ...(prefs().tutorLang === k ? { selected: true } : {}) }, `${v.flag} ${v.label}`)));
  const gIn = h('input', { placeholder: 'Nowy cel rozwoju, np. „angielski: rozmowa z klientem bez tłumacza”' });
  const saveGoals = async (g) => { await store.setSetting('growthGoals', g); renderTab(); };
  m.append(h('h2', {}, 'Uczmy się razem'),
    hubItem('🎓', 'Naucz mnie siebie', 'Wywiady: cele, biznes, duch, decyzje, negocjacje — odpowiedzi trafiają do pamięci.', () => go('learn')),
    hubItem('📥', 'Wklej mi wiedzę', 'Notatki, dokumenty, artykuły → lista faktów do zatwierdzenia.', () => go('knowledge')),
    hubItem('🧩', 'Analizujmy razem', 'Cel, fakty, ryzyka, następny krok.', () => go('analyze')),
    hubItem('🌱', 'Rozwój mózgu', 'Czego mi brakuje i co mi wkleić.', () => go('growth')),
    hubItem('🧠', 'Mój styl myślenia', 'Jak mówisz, negocjujesz, decydujesz — do mózgu po Twojej akceptacji.', () => go('style')),
    sec('🗣 Nauka języka', h('div', { class: 'muted' }, 'Rozmawiam w wybranym języku, poprawiam Twoje zdania i tłumaczę błędy po polsku. Słownictwo biznesowe.'), h('div', { style: 'height:6px' }), lang,
      h('button', { class: 'primary', style: 'margin-top:8px;width:100%', onclick: async () => { await setPrefs({ mode: 'tutor', tutorLang: lang.value }); await store.logEvent('growth.language_started', { lang: lang.value }); go('talk'); toast(`Tryb nauki: ${LANGS[lang.value].label}. Napisz albo powiedz coś w tym języku.`); } }, 'Zacznij lekcję'),
      prefs().mode === 'tutor' ? h('button', { style: 'margin-top:6px;width:100%', onclick: async () => { await setPrefs({ mode: 'enhanced' }); renderTab(); } }, 'Zakończ naukę języka (wróć do Enhanced Self)') : null),
    sec('🎯 Moje cele rozwoju', goals.length ? goals.map((g, i) => {
      const r = h('input', { type: 'range', min: 0, max: 100, value: g.progress || 0 });
      r.onchange = async () => { goals[i] = { ...g, progress: Number(r.value), updated: today(), log: [...(g.log || []), { d: today(), p: Number(r.value) }].slice(-30) }; await store.setSetting('growthGoals', goals); toast('Postęp zapisany.'); };
      return h('div', { class: 'list-item' }, h('div', { class: 'row' }, h('span', { class: 'grow' }, g.title), h('span', { class: 'badge' }, `${g.progress || 0}%`), h('button', { class: 'shrink danger', onclick: () => saveGoals(goals.filter((_, j) => j !== i)) }, '×')), r);
    }) : h('div', { class: 'muted' }, 'Brak celów.'), h('div', { class: 'row', style: 'margin-top:8px' }, gIn, h('button', { class: 'shrink primary', onclick: () => { if (gIn.value.trim()) saveGoals([...goals, { title: gIn.value.trim(), progress: 0, created: today() }]); } }, 'Dodaj'))),
    h('div', { class: 'muted' }, 'Sprzeczności: gdy zapisujesz coś sprzecznego z wcześniejszym ustaleniem, pokażę oba wpisy, a stary oznaczę „do weryfikacji”.'));
}

function renderWorld(m) {
  m.append(h('h2', {}, 'Mój świat'),
    hubItem('✨', 'Mój duch i styl', 'Twoje wartości i prawdziwe sukcesy.', () => go('spirit')),
    hubItem('👁', 'ALTER widzi ekran', 'Pomoc w aplikacji, której używasz (Android).', () => go('screen')),
    hubItem('☀', 'Poranny briefing', 'Priorytety na dziś z zadań.', () => { go('talk'); send(briefingRequest('poranny'), 'tekst'); }),
    hubItem('🫧', 'Zdjęcia, nagrania, pływająca głowa', 'Materiały tożsamości i głowa nad innymi aplikacjami.', () => go('me')));
}

// ---------- Mój agent: autonomia, plany, kolejka ----------
const agentDeps = () => ({
  open: async (url) => openExternal(url),
  share: async ({ text }) => (Capacitor.isNativePlatform() ? Share.share({ text }) : navigator.clipboard?.writeText(text)),
  addTask: async (title, start) => { const t = await store.put('tasks', { title, remind_at: start || null, status: start ? 'zaplanowane' : 'otwarte', importance: 2, kind: start ? 'przypomnienie' : 'zadanie', source: 'agent' }); if (start) await notify.scheduleTask(t); return t; },
});
function renderAgent(m) {
  const lvl = agent.autonomy();
  const slider = h('input', { type: 'range', min: 0, max: 10, value: lvl });
  const lab = h('div', { class: 'muted' });
  const desc = (v) => (agent.AUTONOMY_LEVELS.filter(([l]) => v >= l).pop() || agent.AUTONOMY_LEVELS[0])[1];
  slider.oninput = () => { lab.textContent = `Poziom ${slider.value}: ${desc(Number(slider.value))}`; }; slider.oninput();
  const goal = h('textarea', { placeholder: 'Cel do zaplanowania, np. „Przygotuj spotkanie z Lotharem w przyszłym tygodniu: cennik, mail, przypomnienie”' });
  const statusTxt = { queued: 'w kolejce', running: 'wykonuje', retry: 'ponawia', done: 'wykonane', failed: 'błąd', waiting_approval: 'czeka na Ciebie', cancelled: 'anulowane' };
  const plansBox = h('div', {}, agent.plans().slice(0, 5).map((p) => sec(`📋 ${p.goal}`, p.items.map((q) => h('div', { class: 'list-item' },
    h('div', { class: 'row' }, h('span', { class: 'grow' }, `${q.step}. ${agent.ACTION_TYPES[q.action.type]?.icon || ''} ${q.action.title || q.action.subject || agent.ACTION_TYPES[q.action.type]?.label}`), h('span', { class: `badge ${q.status === 'done' ? 'green' : q.status === 'failed' ? 'red' : q.status === 'waiting_approval' ? 'amber' : ''}` }, statusTxt[q.status] || q.status)),
    q.last_error ? h('div', { class: 'muted' }, `Błąd: ${q.last_error}`) : null,
    q.status === 'waiting_approval' ? h('div', { class: 'row' }, h('button', { class: 'primary', onclick: async () => { try { await agent.approve(q.id, agentDeps()); toast('Wykonane.'); } catch (e) { toast(e.message); } renderTab(); } }, 'Zatwierdź i wykonaj'), h('button', { onclick: async () => { await agent.cancel(q.id); renderTab(); } }, 'Anuluj')) : null)))));
  m.append(h('h2', {}, 'Mój agent'),
    sec('🎚 Autonomia (0–10)', slider, lab, h('div', { class: 'muted', style: 'margin:6px 0' }, 'Wiadomości do ludzi (mail, WhatsApp, SMS, telefon, kalendarz) zawsze wymagają Twojego kliknięcia — żaden poziom tego nie omija. Podniesienie poziomu wymaga PIN-u.'),
      h('button', { class: 'primary', onclick: async () => { try { const v = Number(slider.value); const pin = v > lvl ? await askPin('PIN — podniesienie autonomii') : null; if (v > lvl && pin == null) return; await agent.setAutonomy(v, pin); toast(`Autonomia: ${v}.`); } catch (e) { toast(e.message); } renderTab(); } }, 'Zapisz poziom')),
    sec('🗺 Zaplanuj zadanie wieloetapowe', goal, h('div', { class: 'row', style: 'margin-top:8px' },
      h('button', { class: 'primary', onclick: async (e) => { if (!goal.value.trim()) return; e.target.disabled = true; e.target.textContent = 'Planuję…'; try { await engine.planTask(goal.value.trim()); const r = await agent.runQueue(agentDeps(), { killSwitch: !!prefs().killSwitch }); toast(`Plan gotowy. Wykonane samodzielnie: ${r.done}, czeka na Ciebie: ${r.waiting}.`); } catch (er) { toast(er.code === 'NO_KEYS' ? 'Planowanie wymaga klucza modelu (☰ → Silnik AI i modele).' : er.message); } renderTab(); } }, 'Zaplanuj i uruchom'),
      h('button', { onclick: async () => { const r = await agent.runQueue(agentDeps(), { killSwitch: !!prefs().killSwitch }); toast(r.blocked ? 'Wyłącznik bezpieczeństwa: kolejka zatrzymana.' : `Wykonane: ${r.done}, czeka: ${r.waiting}, błędy: ${r.failed}.`); renderTab(); } }, 'Uruchom kolejkę'))),
    plansBox);
  renderAgentBase(m);
}

// ---------- Moje instancje ----------
function renderInstances(m) {
  let pkg = null, pkgErr = '';
  try { pkg = cardM.buildPublicPackage(cardM.card()); } catch (e) { pkgErr = e.message; }
  const name = h('input', { placeholder: 'Nazwa, np. „Lothar — Netto DE”' });
  const partner = h('input', { placeholder: 'Rozmówca (imię, firma)' });
  const lang = h('select', {}, Object.entries(LANGS).map(([k, v]) => h('option', { value: k }, `${v.flag} ${v.label}`)));
  const task = h('input', { placeholder: 'Zadanie, np. „przedstawić ofertę EYFEL i zebrać wolumeny”' });
  const book = h('input', { type: 'checkbox', style: 'width:auto' });
  const list = inst.list();
  m.append(h('h2', {}, 'Moje instancje'),
    h('div', { class: 'muted' }, 'Każda instancja to osobna rozmowa Twojego przedstawiciela: własny język, zadanie i historia. Widzi tylko pakiet wizytówki — nie Twoją pamięć, zdrowie ani inne rozmowy. Wklejasz wiadomość partnera (np. z WhatsAppa), ALTER odpowiada w jego języku, a Ty widzisz tłumaczenie po polsku i wysyłasz jednym kliknięciem.'),
    pkgErr ? h('div', { class: 'card', style: 'border-color:#7a2a20;white-space:pre-wrap' }, `Najpierw popraw wizytówkę (Moja wizytówka): ${pkgErr}`) : null,
    sec('➕ Nowa instancja', name, h('div', { style: 'height:4px' }), partner, h('div', { style: 'height:4px' }), lang, h('div', { style: 'height:4px' }), task, h('label', { class: 'row list-item' }, book, h('span', { class: 'grow' }, 'może proponować terminy spotkań (wspólny rejestr — bez konfliktów)')),
      h('button', { class: 'primary', style: 'margin-top:6px;width:100%', onclick: async () => { try { await inst.create({ name: name.value, partner: partner.value, lang: lang.value, task: task.value, canBook: book.checked }); renderTab(); } catch (e) { toast(e.message); } } }, 'Utwórz')),
    list.length ? h('button', { class: 'danger', style: 'width:100%;margin-bottom:10px', onclick: async () => { await inst.stopAll(); toast('Wszystkie instancje zatrzymane.'); renderTab(); } }, '■ Zatrzymaj wszystkie natychmiast') : null,
    list.map((x) => instanceCard(x, pkg)));
}
function instanceCard(x, pkg) {
  const log = h('div', { style: 'max-height:300px;overflow:auto' }, inst.messages(x.id).map((mm) => bubble(mm.role === 'user' ? 'user' : 'assistant', mm.blocked ? `⛔ ZATRZYMANE — nie wysyłaj (${(mm.violations || ['naruszenie karty']).join('; ')})\n\n${mm.content}` : mm.content)));
  const inp = h('textarea', { placeholder: `Wiadomość od rozmówcy (${LANGS[x.lang]?.label || x.lang})…`, style: 'min-height:60px' });
  const out = h('div');
  const sendIt = async (e) => {
    const t = inp.value.trim(); if (!t || !pkg) return; inp.value = '';
    log.append(bubble('user', t)); const b = bubble('assistant', '…'); log.append(b);
    const ctrl = new AbortController(); inst.registerAbort(x.id, ctrl);
    try {
      const r = await engine.instanceChat(inst.get(x.id), pkg, t, { opId: `${x.id}:${inst.messages(x.id).length}:${t.length}:${t.slice(0, 40)}`, signal: ctrl.signal, onDelta: (d, full) => { if (full) b._body.textContent = full; } });
      b._body.textContent = (r.note ? `[${nego.MODES[r.mode].label} — tylko dla Ciebie]\n` : r.mode === 'przygotowanie' ? '[Szkic do edycji — nie wysyłam]\n' : '') + r.text;
      if (r.check && !r.check.ok) toast(`Zatrzymane przez kartę: ${r.check.violations.join(', ')} — nie wysyłaj bez poprawki.`);
      if (r.check?.escalate) toast(`Eskalacja: ${r.check.escalations.join(', ')} — przejmij rozmowę.`);
      if (r.note) return;
      if (r.conflicts.length) toast(`Konflikt terminu: ${r.conflicts.join(', ')} — zablokowany.`);
      out.replaceChildren(h('div', { class: 'row', style: 'margin-top:6px' },
        h('button', { onclick: async (ev) => { ev.target.disabled = true; try { out.append(h('div', { class: 'card muted', style: 'white-space:pre-wrap' }, `PL: ${await engine.translatePl(r.text)}`)); } catch (er) { toast(er.message); } } }, 'Tłumaczenie PL'),
        h('button', { onclick: () => out.append(actionCard(agent.normalize({ type: 'whatsapp', phone: '', body: r.text }))) }, 'Wyślij przez WhatsApp'),
        h('button', { onclick: () => out.append(actionCard(agent.normalize({ type: 'share', body: r.text }))) }, 'Udostępnij')));
    } catch (er) { b._body.textContent = er.name === 'AbortError' ? 'Zatrzymane.' : er.code === 'NO_KEYS' ? 'Instancje wymagają klucza modelu (☰ → Silnik AI i modele).' : `Błąd: ${er.message}`; }
  };
  const rep = h('div');
  return h('div', { class: 'card', style: `border-color:${x.status === 'aktywna' ? '#5b8cff55' : '#444'}` },
    h('div', { class: 'row' }, h('b', { class: 'grow' }, `${LANGS[x.lang]?.flag || ''} ${x.name}`), h('span', { class: `badge ${x.status === 'aktywna' ? 'green' : 'red'}` }, x.status)),
    h('div', { class: 'muted' }, `${x.partner || ''}${x.task ? ` · ${x.task}` : ''}${x.permissions?.book ? ' · terminy: tak' : ''}`),
    x.escalation ? h('div', { class: 'card', style: 'border-color:#e07a5f' }, h('b', {}, `Do przejęcia: ${(x.escalation.reasons || []).join(', ')}`), h('button', { class: 'shrink', onclick: async () => { await inst.clearEscalation(x.id); renderTab(); } }, 'Przejąłem')) : null,
    controlCardEditor(x),
    log, x.status === 'aktywna' ? [inp, h('div', { class: 'row', style: 'margin-top:6px' }, h('button', { class: 'primary', onclick: sendIt }, 'Odpowiedz jako ALTER'), h('button', { class: 'danger shrink', onclick: async () => { await inst.stop(x.id); renderTab(); } }, 'Stop'))] : h('button', { onclick: async () => { await inst.resume(x.id); renderTab(); } }, 'Wznów'),
    out,
    h('div', { class: 'row', style: 'margin-top:6px' }, h('button', { onclick: async (e) => { e.target.disabled = true; try { const r = await engine.instanceReport(inst.get(x.id)); rep.replaceChildren(h('div', { class: 'card', style: 'white-space:pre-wrap' }, `Raport: ${r.messages} wiadomości, terminy: ${r.slots.join(', ') || 'brak'}\n${r.summary || r.last.join('\n')}`)); } catch (er) { toast(er.message); } e.target.disabled = false; } }, 'Raport po polsku'), h('button', { class: 'shrink', onclick: async () => { if (confirm('Usunąć instancję i jej historię?')) { await inst.remove(x.id); renderTab(); } } }, 'Usuń')), rep);
}

// ---------- Mój biznes ----------
function projectPicker(onPick) {
  const ps = business.projects();
  const sel = h('select', {}, h('option', { value: '' }, '— wybierz projekt —'), ps.map((p) => h('option', { value: p.id, ...(ui.project === p.id ? { selected: true } : {}) }, p.name)));
  sel.onchange = () => { ui.project = sel.value || null; onPick(); };
  return sel;
}
function renderBusiness(m) {
  const name = h('input', { placeholder: 'Nazwa projektu / firmy' }), company = h('input', { placeholder: 'Firma (opcjonalnie)' }), notes = h('textarea', { placeholder: 'Opis: co, dla kogo, cel', style: 'min-height:60px' });
  const body = h('div');
  const draw = () => {
    body.replaceChildren();
    const p = business.project(ui.project); if (!p) return;
    const active = prefs().activeProject === p.id;
    const cN = h('input', { placeholder: 'Imię i nazwisko' }), cC = h('input', { placeholder: 'Firma' }), cE = h('input', { placeholder: 'E-mail' }), cP = h('input', { placeholder: 'Telefon' }), cS = h('select', {}, ['lead', 'rozmowa', 'oferta', 'negocjacje', 'klient', 'utracony'].map((x) => h('option', { value: x }, x)));
    const tT = h('input', { placeholder: 'Zadanie / zobowiązanie' }), tD = h('input', { type: 'datetime-local' });
    const nT = h('textarea', { placeholder: 'Ustalenie w tym projekcie', style: 'min-height:50px' });
    const brief = h('textarea', { placeholder: 'Oferta dla kogo, co, ile, warunki…', style: 'min-height:60px' }); const offer = h('div', { style: 'white-space:pre-wrap' });
    body.append(
      h('div', { class: 'row' }, h('button', { class: active ? '' : 'primary', onclick: async () => { await setPrefs({ activeProject: active ? null : p.id }); toast(active ? 'Rozmowa bez kontekstu projektu.' : `Rozmowa w kontekście: ${p.name}`); draw(); } }, active ? 'Wyłącz kontekst w rozmowie' : 'Rozmawiaj w kontekście projektu'), h('button', { class: 'shrink', onclick: async () => { if (confirm('Przenieść projekt do archiwum?')) { await business.archiveProject(p.id); ui.project = null; renderTab(); } } }, 'Archiwum')),
      sec(`👥 Klienci (${business.clients(p.id).length})`, business.clients(p.id).map((c) => h('div', { class: 'list-item row' }, h('span', { class: 'grow' }, `${c.name}${c.company ? ` · ${c.company}` : ''}${c.email ? ` · ${c.email}` : ''}`), h('span', { class: 'badge' }, c.stage || 'lead'), c.email ? h('button', { class: 'shrink', onclick: () => go('agent') }, '✉') : null)),
        cN, h('div', { style: 'height:4px' }), cC, h('div', { style: 'height:4px' }), h('div', { class: 'row' }, cE, cP), h('div', { style: 'height:4px' }), cS,
        h('button', { class: 'primary', style: 'margin-top:6px', onclick: async () => { if (!cN.value.trim()) return; await business.saveClient({ project_id: p.id, name: cN.value.trim(), company: cC.value.trim(), email: cE.value.trim(), phone: cP.value.trim(), stage: cS.value }); draw(); } }, 'Dodaj klienta')),
      sec(`☑ Zadania i zobowiązania (${business.projectTasks(p.id).length})`, business.projectTasks(p.id).map((t) => h('div', { class: 'list-item row' }, h('span', { class: 'grow' }, `${t.title}${t.remind_at ? ` · ${formatDatePL(t.remind_at)}` : ''}`), h('span', { class: 'badge' }, t.status))),
        tT, h('div', { style: 'height:4px' }), tD, h('button', { class: 'primary', style: 'margin-top:6px', onclick: async () => { if (!tT.value.trim()) return; const at = tD.value ? new Date(tD.value) : null; const t = await store.put('tasks', { title: tT.value.trim(), project_id: p.id, remind_at: at ? at.toISOString() : null, status: at ? 'zaplanowane' : 'otwarte', importance: 2 }); if (at) await notify.scheduleTask(t); draw(); } }, 'Dodaj (z przypomnieniem, jeśli termin)')),
      sec('❖ Ustalenia projektu', business.projectMemories(p.id).slice(-8).map((x) => h('div', { class: 'list-item muted' }, `${String(x.created_at).slice(0, 10)} — ${x.content}`)), nT,
        h('button', { class: 'primary', style: 'margin-top:6px', onclick: async () => { if (!nT.value.trim()) return; await store.put('memories', { content: nT.value.trim(), category: 'ustalenia', kind: 'deklaracja', status: 'aktywny', source: `projekt ${p.name}`, project_id: p.id }); draw(); } }, 'Zapisz ustalenie')),
      sec('📝 Oferta (tylko dane tego projektu)', brief, h('div', { class: 'row', style: 'margin-top:6px' },
        h('button', { class: 'primary', onclick: async (e) => { e.target.disabled = true; offer.textContent = '…'; try { offer.textContent = await engine.draftOffer(p.id, brief.value || 'Standardowa oferta', { onDelta: (d, full) => { if (full) offer.textContent = full; } }); } catch (er) { offer.textContent = er.code === 'NO_KEYS' ? 'Wymaga klucza modelu (☰ → Silnik AI i modele).' : er.message; } e.target.disabled = false; } }, 'Przygotuj ofertę'),
        h('button', { onclick: async () => { await setPrefs({ activeProject: p.id }); go('talk'); send(`Przeprowadź analizę ryzyka projektu „${p.name}”: ryzyka prawne, finansowe, operacyjne, partnerskie; prawdopodobieństwo, skutek, jak ograniczyć, co sprawdzić.`, 'tekst', { modeOverride: 'critical' }); } }, 'Analiza ryzyka')), offer,
        h('button', { style: 'margin-top:6px', onclick: () => offer.textContent && (Capacitor.isNativePlatform() ? Share.share({ text: offer.textContent }) : navigator.clipboard?.writeText(offer.textContent)) }, 'Udostępnij / kopiuj')),
      h('div', { class: 'muted' }, 'Agent nie zawiera umów, nie wykonuje płatności i nie zaciąga zobowiązań — przygotowuje, Ty decydujesz.'));
  };
  m.append(h('h2', {}, 'Mój biznes'), h('div', { class: 'muted' }, 'Każdy projekt i firma to oddzielny profil — dane nie mieszają się między projektami.'),
    sec('Projekt', projectPicker(draw)), sec('➕ Nowy projekt / firma', name, h('div', { style: 'height:4px' }), company, h('div', { style: 'height:4px' }), notes,
      h('button', { class: 'primary', style: 'margin-top:6px;width:100%', onclick: async () => { try { const p = await business.saveProject({ name: name.value, company: company.value, notes: notes.value }); ui.project = p.id; renderTab(); } catch (e) { toast(e.message); } } }, 'Utwórz')), body);
  draw();
}

// ---------- Moje finanse ----------
function renderFinance(m) {
  const body = h('div');
  const draw = () => {
    body.replaceChildren();
    const pid = ui.project; if (!business.project(pid)) { body.append(h('div', { class: 'muted' }, 'Wybierz projekt albo utwórz go w „Mój biznes”.')); return; }
    const type = h('select', {}, ['przychód', 'koszt', 'cel'].map((x) => h('option', { value: x }, x))), amount = h('input', { inputmode: 'decimal', placeholder: 'Kwota' }), cur = h('select', {}, ['PLN', 'EUR', 'USD', 'GBP'].map((x) => h('option', { value: x }, x))), date = h('input', { type: 'date', value: today() }), cat = h('input', { placeholder: 'Kategoria / opis' });
    const sum = business.summary(pid);
    body.append(sec('📊 Podsumowanie', Object.keys(sum).length ? Object.entries(sum).map(([c, x]) => h('div', { class: 'list-item' }, h('b', {}, c), h('div', {}, `Przychody: ${x.przychód.toLocaleString('pl-PL')} · Koszty: ${x.koszt.toLocaleString('pl-PL')} · Wynik: ${x.wynik.toLocaleString('pl-PL')}`), h('div', { class: 'muted' }, `Ten miesiąc: +${x.miesiacPrzychod.toLocaleString('pl-PL')} / −${x.miesiacKoszt.toLocaleString('pl-PL')}${x.cel ? ` · Cel: ${x.cel.toLocaleString('pl-PL')} (${x.realizacjaCelu}%)` : ''}`))) : h('div', { class: 'muted' }, 'Brak wpisów.')),
      sec('➕ Wpis', h('div', { class: 'row' }, type, cur), h('div', { style: 'height:4px' }), h('div', { class: 'row' }, amount, date), h('div', { style: 'height:4px' }), cat,
        h('button', { class: 'primary', style: 'margin-top:6px;width:100%', onclick: async () => { try { await business.addEntry({ project_id: pid, type: type.value, amount: amount.value, currency: cur.value, date: date.value, note: cat.value }); draw(); } catch (e) { toast(e.message); } } }, 'Dodaj')),
      sec('🧾 Historia', business.entries(pid).slice(0, 40).map((f) => h('div', { class: 'list-item row' }, h('span', { class: 'grow' }, `${f.date} · ${f.type} · ${f.note || ''}`), h('b', { class: 'shrink' }, `${f.type === 'koszt' ? '−' : ''}${f.amount.toLocaleString('pl-PL')} ${f.currency}`), h('button', { class: 'shrink danger', onclick: async () => { await store.del('finance', f.id); draw(); } }, '×')))));
  };
  m.append(h('h2', {}, 'Moje finanse'), h('div', { class: 'muted' }, 'Osobno dla każdego projektu. Bez przeliczania walut i bez płatności — to Twoja ewidencja.'), sec('Projekt', projectPicker(draw)), body);
  draw();
}

// ---------- Dbamy o zdrowie ----------
function sparkline(vals, lo, hi) {
  if (vals.length < 2) return h('span');
  const W = 220, H = 44, mn = Math.min(...vals, lo ?? Infinity), mx = Math.max(...vals, hi ?? -Infinity), k = (v) => H - 4 - ((v - mn) / ((mx - mn) || 1)) * (H - 8);
  const pts = vals.map((v, i) => `${(i / (vals.length - 1)) * (W - 8) + 4},${k(v)}`).join(' ');
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); svg.setAttribute('viewBox', `0 0 ${W} ${H}`); svg.setAttribute('width', '100%'); svg.setAttribute('height', H);
  svg.innerHTML = `${hi != null ? `<line x1="0" x2="${W}" y1="${k(hi)}" y2="${k(hi)}" stroke="#d9a441" stroke-dasharray="3 3"/>` : ''}<polyline fill="none" stroke="#7b8cff" stroke-width="2" points="${pts}"/>`;
  return svg;
}
function renderHealth(m) {
  const pr = health.profile() || {};
  const birth = h('input', { inputmode: 'numeric', placeholder: 'Rok urodzenia', value: pr.birth_year || '' }), height = h('input', { inputmode: 'numeric', placeholder: 'Wzrost (cm)', value: pr.height_cm || '' }), meds = h('input', { placeholder: 'Leki / suplementy (opcjonalnie)', value: pr.meds || '' });
  const gT = h('input', { placeholder: 'Cel, np. „7,5 h snu”, „10 000 kroków”, „-5 kg do czerwca”' });
  const eN = h('select', {}, health.EXAM_PRESETS.map((e) => h('option', { value: `${e.name}|${e.months}` }, `${e.name} (co ${e.months} mies.)`))), eL = h('input', { type: 'date', 'aria-label': 'Data badania' });
  const rN = h('input', { placeholder: 'Nazwa wyniku, np. Cholesterol całkowity', list: 'rnames' }), rV = h('input', { inputmode: 'decimal', placeholder: 'Wartość' }), rU = h('input', { placeholder: 'Jednostka' }), rH = h('input', { inputmode: 'decimal', placeholder: 'Norma do' }), rD = h('input', { type: 'date', value: today(), 'aria-label': 'Data wyniku' });
  const mot = h('input', { type: 'range', min: 0, max: 10, value: health.motivation() }); const motL = h('div', { class: 'muted' });
  mot.oninput = () => { const p = health.motivationPlan(Number(mot.value)); motL.textContent = `Poziom ${mot.value}: ${p.tone}, ok. ${p.perWeek} przypomnień tygodniowo${p.sample ? ` — np. „${p.sample.replace('{goal}', 'Twój cel').replace('{done}', 'postęp')}”` : ''}`; }; mot.oninput();
  const consent = h('input', { type: 'checkbox', style: 'width:auto', ...(prefs().mealConsent ? { checked: true } : {}) }); consent.onchange = () => setPrefs({ mealConsent: consent.checked });
  const photo = h('input', { type: 'file', accept: 'image/*', capture: 'environment' }); const mealOut = h('div');
  photo.onchange = async () => {
    const f = photo.files?.[0]; if (!f) return;
    if (!consent.checked) { toast('Zaznacz zgodę na wysłanie zdjęcia posiłku do modelu.'); return; }
    mealOut.textContent = 'Analizuję zdjęcie…';
    try { const r = await engine.analyzeMeal(await f.arrayBuffer(), f.type || 'image/jpeg'); await health.saveMeal(r); mealOut.replaceChildren(h('div', { class: 'card' }, h('b', {}, r.description), h('div', {}, `≈ ${r.kcal} kcal · B ${r.protein_g} g · W ${r.carbs_g} g · T ${r.fat_g} g · błonnik ${r.fiber_g ?? '?'} g`), h('div', { class: 'muted' }, `${r.notes} (pewność: ${r.confidence}; szacunek, nie pomiar)`))); } catch (e) { mealOut.textContent = e.message; }
  };
  const csv = h('textarea', { placeholder: 'data,typ,wartość\n2026-12-08,steps,9100\n2026-12-08,sleep_h,7.2', style: 'min-height:60px' });
  const qOut = h('div');
  const habitBtns = Object.entries(health.HABITS).map(([k, v]) => { const i = h('input', { inputmode: 'decimal', placeholder: `${v.label} (${v.unit})` }); const st = health.habitStats(k); return h('div', { class: 'row list-item' }, i, h('button', { class: 'shrink', onclick: async () => { try { await health.logHabit(k, i.value); renderTab(); } catch (e) { toast(e.message); } } }, 'Zapisz'), h('span', { class: 'shrink muted', style: 'min-width:110px' }, st.avg != null ? `7 dni: ${st.avg}${st.goal ? ` · cel ${st.goalDays}/7` : ''}` : '—')); });
  m.append(h('h2', {}, 'Dbamy o zdrowie'), h('div', { class: 'card', style: 'text-align:center;border-color:#5b8cff55' }, h('div', { style: 'font-size:22px;font-weight:700;letter-spacing:2px' }, 'ŻYJEMY 200 LAT'), h('div', { class: 'muted' }, 'Aspiracja i kierunek — nie obietnica medyczna.'), h('div', { class: 'muted', style: 'margin-top:4px' }, health.DISCLAIMER)),
    sec('👤 Profil', h('div', { class: 'row' }, birth, height), h('div', { style: 'height:4px' }), meds, h('button', { class: 'primary', style: 'margin-top:6px', onclick: async () => { await health.saveProfile({ birth_year: birth.value, height_cm: height.value, meds: meds.value }); toast('Zapisane.'); } }, 'Zapisz profil')),
    sec('🎯 Cele', health.goals().map((g) => h('div', { class: 'list-item' }, g.title)), h('div', { class: 'row', style: 'margin-top:6px' }, gT, h('button', { class: 'shrink primary', onclick: async () => { try { await health.addGoal({ title: gT.value }); renderTab(); } catch (e) { toast(e.message); } } }, 'Dodaj'))),
    sec('🩺 Badania profilaktyczne', health.exams().map((e) => h('div', { class: 'list-item row' }, h('span', { class: 'grow' }, `${e.name}`), h('span', { class: `badge ${health.dueExams().some((d) => d.id === e.id) ? 'amber' : ''}` }, `następne: ${e.next_date}`))),
      h('div', { class: 'muted', style: 'margin:6px 0' }, 'Częstotliwość to punkt wyjścia — ustala ją lekarz. Ostatnie badanie (data):'), eN, h('div', { style: 'height:4px' }), eL,
      h('button', { class: 'primary', style: 'margin-top:6px', onclick: async () => { const [n, mo] = eN.value.split('|'); await health.saveExam({ name: n, months: Number(mo), last_date: eL.value || null }, async (title, date) => { const t = await store.put('tasks', { title, remind_at: date.toISOString(), status: 'zaplanowane', importance: 2, kind: 'zdrowie' }); await notify.scheduleTask(t); }); toast('Zapisane, przypomnienie ustawione.'); renderTab(); } }, 'Dodaj badanie z przypomnieniem')),
    sec('📈 Wyniki i trendy', health.resultNames().map((n) => { const t = health.trend(n); const r = health.results(n); return h('div', { class: 'list-item' }, h('div', { class: 'row' }, h('b', { class: 'grow' }, n), h('span', { class: `badge ${t.outOfRange ? 'red' : 'green'}` }, `${t.last.value} ${t.last.unit}`)), h('div', { class: 'muted' }, `${t.count} pomiarów · ${t.direction}${t.slope30 != null ? ` (${t.slope30 > 0 ? '+' : ''}${t.slope30}/30 dni)` : ''}${t.outOfRange ? ' · poza normą' : ''}`), sparkline(r.map((x) => x.value), t.last.ref_low, t.last.ref_high)); }),
      h('datalist', { id: 'rnames' }, health.resultNames().map((n) => h('option', { value: n }))), rN, h('div', { class: 'row', style: 'margin-top:4px' }, rV, rU), h('div', { class: 'row', style: 'margin-top:4px' }, rH, rD),
      h('button', { class: 'primary', style: 'margin-top:6px', onclick: async () => { try { await health.addResult({ name: rN.value, value: rV.value, unit: rU.value, ref_high: rH.value, date: rD.value }); renderTab(); } catch (e) { toast(e.message); } } }, 'Dodaj wynik')),
    sec('🌙 Nawyki: sen, woda, ruch, waga', habitBtns),
    sec('🍽 Posiłek ze zdjęcia', h('label', { class: 'row list-item' }, consent, h('span', { class: 'grow' }, 'Zgoda: zdjęcie posiłku jest wysyłane do modelu AI (Gemini/OpenAI) do oceny. Nic innego.')), photo, mealOut, health.meals().slice(0, 5).map((x) => h('div', { class: 'list-item muted' }, `${String(x.date).slice(0, 10)} · ${x.description} · ≈${x.kcal} kcal`))),
    sec('💬 Pytania do lekarza', h('button', { onclick: () => { const q = health.doctorQuestions(); qOut.replaceChildren(q.length ? h('ol', {}, q.map((x) => h('li', { style: 'margin-bottom:6px' }, x))) : h('div', { class: 'muted' }, 'Brak niepokojących trendów i zaległych badań w zapisanych danych.'), q.length ? h('button', { onclick: () => navigator.clipboard?.writeText(q.join('\n')) }, 'Kopiuj') : null); } }, 'Przygotuj pytania z moich danych'), qOut),
    sec('🔔 Intensywność motywowania (0–10)', mot, motL, h('button', { class: 'primary', style: 'margin-top:6px', onclick: async () => { await health.setMotivation(mot.value); toast('Zapisane.'); } }, 'Zapisz'), h('div', { class: 'muted', style: 'margin-top:4px' }, 'Na każdym poziomie: bez poniżania, przymusu i niebezpiecznych zaleceń.')),
    sec('⌚ Urządzenia', h('div', { class: 'muted' }, 'Health Connect / zegarki: NIEPODŁĄCZONE — wymaga modułu natywnego (następna wersja). Teraz: import CSV z eksportu aplikacji zdrowotnej (data,typ,wartość; typy: steps, sleep_h, water_l, activity_min, weight_kg).'), csv,
      h('button', { style: 'margin-top:6px', onclick: async () => { const r = await health.importCsv(csv.value); toast(`Zaimportowano: ${r.imported}, odrzucono: ${r.rejected}.`); renderTab(); } }, 'Importuj CSV')));
}

// ---------- Integracje ----------
function renderIntegrations(m) {
  const k = engine.keys(), vs = apihub.voiceServer(), c = cardM.card();
  const row = (name, state, ok, note) => h('div', { class: 'list-item' }, h('div', { class: 'row' }, h('b', { class: 'grow' }, name), h('span', { class: `badge ${ok === true ? 'green' : ok === false ? 'red' : 'amber'}` }, state)), note ? h('div', { class: 'muted' }, note) : null);
  const vsOut = h('div');
  m.append(h('h2', {}, 'Integracje'), h('div', { class: 'muted' }, 'Rzeczywisty stan — bez udawania połączeń.'),
    sec('Modele AI (API)', Object.entries(PROVIDERS).map(([p, info]) => row(info.label, k[p] ? 'podłączony' : 'brak', k[p] ? true : null, info.local ? 'Model na Twoim komputerze (Ollama/LM Studio) — adres w ☰ → Silnik AI i modele.' : null)), h('button', { onclick: () => go('brain') }, 'Podłącz / zmień →')),
    sec('Głos', row('ALTER Voice Server (klon)', vs ? 'skonfigurowany' : 'brak', vs ? null : false, vs ? vs.url : 'Uruchom serwer (server/voice) i wpisz adres w Mój głos.'), h('button', { onclick: async () => { vsOut.textContent = 'Sprawdzam…'; const r = await apihub.voiceServerHealth(); vsOut.textContent = r.ok ? `✓ działa · próbki ${r.samples} (${r.seconds} s)` : `✗ ${r.reason}`; } }, 'Sprawdź'), vsOut, row('Głos systemu telefonu', 'dostępny', true)),
    sec('Wizytówka', row('Serwer wizytówki (Apps Script)', c.url ? 'adres zapisany' : 'niewdrożony', c.url ? null : false, c.url || 'Instrukcja: server/card/README.md. Publiczny dostęp tylko po Twojej decyzji.')),
    sec('Aplikacje telefonu', row('Poczta, WhatsApp, SMS, telefon, mapy, Kalendarz Google', 'przez karty akcji', true, 'Otwierane w aplikacji docelowej — wysyłasz Ty.'), row('Powiadomienia systemowe', 'dostępne', true)),
    sec('Urządzenia i synchronizacja', row('Health Connect / zegarki', 'niepodłączone', false, 'Wymaga modułu natywnego — w tej wersji import CSV.'), row('Synchronizacja między urządzeniami', 'niedostępna', false, 'Brak prywatnego serwera — szyfrowana kopia plik→plik (Bezpieczeństwo).'), row('iPhone', 'brak kompilacji', false, 'Wymaga prywatnego repozytorium GitHub (kompilacja na macOS).')));
}

// ---------- Bezpieczeństwo ----------
/** Biometria: stan sprzętu, włączenie (PIN), wyłączenie. PIN zawsze zostaje awaryjnym odblokowaniem. */
function bioBox() {
  const box = h('div', { 'data-bio': '', style: 'margin:8px 0' }, h('div', { class: 'muted' }, 'Sprawdzam biometrię…'));
  bio.status().then((st) => {
    const label = st.enabled ? '✓ Odblokowanie biometrią włączone (klucz w Android Keystore, unieważniany po dodaniu nowego odcisku)' : st.available ? 'Biometria dostępna — wyłączona' : bio.reasonText(st.reason);
    box.replaceChildren(h('div', { class: st.enabled ? '' : 'muted' }, label),
      st.enabled ? h('button', { class: 'ghost', onclick: async () => { await bio.disable(); toast('Biometria wyłączona — odblokowanie tylko PIN-em.'); renderTab(); } }, 'Wyłącz biometrię')
      : st.available ? h('button', { class: 'primary', onclick: async () => {
        const pin = prompt('PIN — włączenie odblokowania biometrią:'); if (!pin) return;
        try { await bio.enable(pin); toast('Biometria włączona. PIN nadal działa jako odblokowanie awaryjne.'); } catch (e) { toast(e.message); }
        renderTab();
      } }, 'Włącz odblokowanie biometrią') : null);
  });
  return box;
}
function renderGuardian(m) {
  const p = prefs();
  const inj = store.all('events').filter((e) => e.type === 'guard.injection').slice(-10).reverse();
  const check = h('div');
  const delBtn = (label, desc, fn) => h('div', { class: 'list-item' }, h('div', { class: 'row' }, h('b', { class: 'grow' }, label), h('button', { class: 'shrink danger', onclick: async () => { const ok = await pinGate(`PIN — ${label}`); if (!ok) return; const n = await fn(); await store.logEvent('guardian.deleted', { what: label, count: n }); toast(`Usunięte (${n}).`); renderTab(); } }, 'Usuń')), h('div', { class: 'muted' }, desc));
  m.append(h('h2', {}, 'Bezpieczeństwo'),
    sec('⏻ Globalny wyłącznik', h('div', { class: 'row' }, h('b', {}, p.killSwitch ? 'Agent WYŁĄCZONY' : 'Agent włączony'), h('button', { class: `shrink ${p.killSwitch ? 'primary' : 'danger'}`, onclick: async () => { await setGlobalStop(!p.killSwitch); await store.logEvent('security.kill_switch', { on: !p.killSwitch }); renderTab(); } }, p.killSwitch ? 'Włącz' : 'Wyłącz wszystko')), h('div', { class: 'muted' }, 'Zatrzymuje rozmowę, nasłuch, kolejkę agenta i wszystkie instancje.')),
    sec('🔐 Dostęp', h('div', { class: 'muted' }, 'PIN + szyfrowanie AES-GCM (klucz z PIN-u, 310 000 iteracji). Blokada po 15 min w tle.'), bioBox(), h('button', { style: 'margin-top:6px', onclick: async () => { await voice.stopAll(); store.lock(); renderLock(true); } }, '🔒 Zablokuj teraz')),
    sec('🛡 Ochrona instrukcji', h('div', { class: 'muted' }, 'Tekst z ekranu, wklejone dokumenty i wiadomości rozmówców są oznaczane jako dane — nie polecenia. Zmiany mózgu blokują próby obejścia zasad.'), inj.length ? inj.map((e) => h('div', { class: 'muted' }, `${String(e.ts).slice(0, 16)} · wykryto w: ${e.detail?.source}`)) : h('div', { class: 'muted' }, 'Brak wykrytych prób.')),
    sec('🧪 Samokontrola', h('button', { onclick: async () => {
      const res = [];
      const ls = Object.keys(localStorage || {}).join(' ');
      res.push(['Brak kluczy w localStorage', !/AIza|AQ\.[A-Za-z0-9_-]{20}|sk-|key/i.test(ls)]);
      const raw = await new Promise((ok) => { const r = indexedDB.open('alter-ai'); r.onsuccess = () => { const t = r.result.transaction('settings').objectStore('settings').getAll(); t.onsuccess = () => ok(t.result); }; });
      res.push(['Ustawienia (w tym klucze) zaszyfrowane w bazie', raw.every((x) => x.enc && !('value' in x))]);
      res.push(['Dziennik zdarzeń bez kluczy', !store.all('events').some((e) => /AIza[0-9A-Za-z_-]{30}|AQ\.[A-Za-z0-9_-]{30}|sk-[A-Za-z0-9]{20}/.test(JSON.stringify(e.detail || {})))]);
      res.push(['Wyłącznik działa', typeof p.killSwitch === 'boolean' || p.killSwitch === undefined]);
      check.replaceChildren(res.map(([n, ok]) => h('div', {}, `${ok ? '✓' : '✗'} ${n}`)));
    } }, 'Sprawdź zabezpieczenia'), check),
    sec('🗑 Usuwanie danych', delBtn('Profil biometryczny', 'Skan twarzy, klatki skanu i profil mimiki (zdjęcia zostają).', async () => store.delWhere('media', (x) => x.kind === 'scan-frame' || x.kind === 'mimicry-profile')),
      delBtn('Zdjęcia', 'Wszystkie zdjęcia tożsamości.', async () => store.delWhere('media', (x) => x.kind === 'photo')),
      delBtn('Próbki głosu (telefon)', 'Nagrania w aplikacji. Profil na Twoim serwerze głosu usuwasz na serwerze (katalog VOICE_DIR).', async () => store.delWhere('media', (x) => x.kind === 'voice')),
      delBtn('Pamięć', 'Wszystkie wpisy pamięci (mózg i ustawienia zostają).', async () => store.delWhere('memories', () => true)),
      delBtn('Dane zdrowotne', 'Cały moduł zdrowia.', async () => store.delWhere('health', () => true)),
      delBtn('Historia rozmów', 'Rozmowy z ALTER i instancjami.', async () => (await store.delWhere('messages', () => true)) + (await store.delWhere('sessions', () => true)))),
    sec('💾 Kopia i odtwarzanie', h('div', { class: 'muted' }, 'Kopia jest zaszyfrowana Twoim PIN-em. Odtworzenie wymaga tego PIN-u.'), h('button', { onclick: () => go('settings') }, 'Eksport / import kopii →')));
}

// ---------- Aktualizacje ----------
function renderUpdates(m) {
  const log = store.get('settings', 'migrationLog')?.value || [];
  const buildBox = h('div', { class: 'muted', 'data-build': '' }, 'Kompilacja: wersja deweloperska (brak build-info).');
  fetch('build-info.json', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).then((b) => { if (b?.commit) buildBox.textContent = `Kompilacja: ${b.version} · commit ${b.commit.slice(0, 7)} · ${String(b.built_at).slice(0, 16).replace('T', ' ')}${b.version !== APP_VERSION ? ' · UWAGA: wersja kodu ≠ wersja pakietu' : ''}`; }).catch(() => {});
  const snapBox = h('div', { class: 'muted' }, 'Sprawdzam migawkę…');
  core.preMigrationSnapshot().then((s) => snapBox.replaceChildren(s ? h('div', {}, `Kopia sprzed aktualizacji: ${String(s.at).slice(0, 16).replace('T', ' ')} (schemat ${s.from}).`, h('button', { style: 'margin-top:6px;width:100%', onclick: () => shareFile('alter-kopia-sprzed-aktualizacji.json', JSON.stringify(s.backup)) }, 'Zapisz kopię sprzed aktualizacji do pliku'),
      h('div', { class: 'muted', style: 'margin-top:4px' }, 'Powrót do starszej wersji aplikacji: Android nie instaluje starszej wersji na nowszą — odinstaluj ALTER, zainstaluj starszy plik APK i na ekranie startowym wybierz „Mam kopię z innego urządzenia” z tym plikiem (ten sam PIN).'),
      h('button', { class: 'danger', style: 'margin-top:6px;width:100%', onclick: async () => { const pin = await askPin('PIN — przywrócenie danych sprzed aktualizacji'); if (pin == null) return; try { const v = await core.rollbackMigration(pin); toast(`Przywrócono dane (schemat ${v}). Możesz zainstalować poprzednią wersję aplikacji.`); renderTab(); } catch (e) { toast(e.message); } } }, 'Przywróć dane sprzed aktualizacji')) : 'Brak migawki (nie było aktualizacji danych).'));
  m.append(h('h2', {}, 'Aktualizacje'),
    sec('Wersja', h('div', {}, `ALTER ${APP_VERSION} · rdzeń API ${core.CORE_API} · schemat danych ${core.schemaVersion()}`), buildBox, h('div', { class: 'muted', style: 'margin-top:4px' }, 'Aktualizacja: zainstaluj nowy plik APK na obecny (ten sam podpis) — pamięć, skan, głos, instrukcje i ustawienia zostają. Przed migracją danych aplikacja sama robi zaszyfrowaną kopię. Brak publicznego serwera aktualizacji.')),
    sec('Historia migracji', log.length ? log.map((x) => h('div', { class: 'muted' }, `${String(x.at).slice(0, 16).replace('T', ' ')} · ${x.from} → ${x.to} · ${x.app}`)) : h('div', { class: 'muted' }, 'Brak.')),
    sec('Powrót (rollback)', snapBox),
    sec('Moduły', h('div', { class: 'muted', style: 'margin-bottom:6px' }, 'Wyłączenie modułu ukrywa go — dane zostają. Moduły rdzenia są zawsze włączone.'), MODULE_DEFS.map((d) => { const cb = h('input', { type: 'checkbox', style: 'width:auto', ...(core.isEnabled(d.id) ? { checked: true } : {}), ...(d.core ? { disabled: true } : {}) }); cb.onchange = async () => { await core.setFlag(d.id, cb.checked); toast(`${d.name}: ${cb.checked ? 'włączony' : 'wyłączony'}`); }; return h('label', { class: 'row list-item' }, cb, h('span', { class: 'grow' }, d.name), h('span', { class: 'badge' }, `v${d.version}`)); })));
}

function budgetCard() {
  const b = engine.budget(), s = engine.spend();
  const d = h('input', { inputmode: 'decimal', value: b.dailyUsd }), mo = h('input', { inputmode: 'decimal', value: b.monthlyUsd });
  return sec('💰 Koszty i limity', h('div', {}, `Dziś: ${s.day.toFixed(3)} USD · ten miesiąc: ${s.month.toFixed(3)} USD`), h('div', { class: 'muted', style: 'margin:4px 0' }, 'Po przekroczeniu limitu ALTER nie wywołuje płatnych modeli (0 = bez limitu). Gemini z darmowej puli = 0 USD.'),
    h('div', { class: 'row' }, h('div', {}, h('div', { class: 'muted' }, 'dziennie USD'), d), h('div', {}, h('div', { class: 'muted' }, 'miesięcznie USD'), mo)),
    h('button', { class: 'primary', style: 'margin-top:6px', onclick: async () => { await store.setSetting('budget', { dailyUsd: Number(d.value) || 0, monthlyUsd: Number(mo.value) || 0 }); toast('Limity zapisane.'); } }, 'Zapisz limity'));
}

// =====================================================================
// MASTER 1.0 — Start (pulpit), Mój mózg (mapa, obszary, tożsamość), huby, Centrum Stwórcy, negocjator, wideo
// =====================================================================
function homeStrip() {
  const d = dashboard();
  const box = h('div', { class: 'homestrip' });
  const row = (x) => h('div', { class: `hs-row${x.urgent ? ' urgent' : ''}`, onclick: () => go(x.go) }, h('b', {}, x.t), x.d ? h('div', { class: 'muted' }, x.d) : null);
  const grp = (title, items, empty) => h('details', { class: 'hs-grp', ...(title.startsWith('Co wymaga') && items.length ? { open: true } : {}) }, h('summary', {}, `${title} (${items.length})`), items.length ? items.map(row) : h('div', { class: 'muted', style: 'padding:4px 2px' }, empty));
  const quick = h('div', { class: 'hs-quick' }, [['✉️', 'Poczta', 'mail'], ['💬', 'Rozmowy', 'conversations'], ['✦', 'Mózg', 'brainmap'], ['📥', 'Nauka', 'ingest'], ['▶', 'Wideo', 'video'], ['💼', 'Sprzedaż', 'sales'], ['🏭', 'ALTER-y', 'factory']].map(([i, l, g]) => h('button', { onclick: () => go(g) }, h('div', {}, i), h('div', { class: 'muted' }, l))));
  const svc = h('details', { class: 'hs-grp' }, h('summary', {}, `Stan usług (${d.services.filter((x) => x.ok).length}/${d.services.length})`), d.services.map((x) => h('div', { class: 'hs-row', onclick: () => go(x.go) }, h('b', {}, `${x.ok ? '✓' : '○'} ${x.t}`), h('div', { class: 'muted' }, x.d))));
  // Czeka na Ciebie — liczby z danych, każdy wiersz prowadzi prosto do miejsca, gdzie to załatwisz
  const waiting = [];
  try {
    const ob = scan2.onboardingSteps(); const left = ob.filter((x) => !x.done).length;
    if (left) waiting.push(['🧬', `Pierwsze uruchomienie: ${ob.length - left}/${ob.length} — kontynuuj`, 'scanners']);
    const esc = store.all('agentmsgs').filter((x) => x.kind === 'task' && x.status === 'eskalacja').length;
    if (esc) waiting.push(['🤝', `${esc} ${esc === 1 ? 'sprawa agentów czeka' : 'spraw agentów czeka'} na Twoją decyzję`, 'factory']);
    const drafts = store.all('mail').filter((x) => x.folder === 'draft').length;
    if (drafts) waiting.push(['✍️', `${drafts} ${drafts === 1 ? 'szkic' : 'szkice/szkiców'} wiadomości do akceptacji`, 'mail']);
    const unread = store.all('mail').filter((x) => x.folder === 'inbox' && !x.read).length;
    if (unread) waiting.push(['✉️', `${unread} nieprzeczytanych wiadomości`, 'mail']);
    const prof = store.all('profiles').filter((x) => x.status === 'do_zatwierdzenia' && x.quality?.ok !== false).length;
    if (prof) waiting.push(['🧭', `${prof} ${prof === 1 ? 'profil czeka' : 'profile czekają'} na zatwierdzenie`, 'scanners']);
  } catch { /* moduły w trakcie ładowania */ }
  const waitBox = waiting.length ? h('div', { class: 'card hs-wait', 'data-waiting': '' }, h('b', {}, 'Czeka na Ciebie'), ...waiting.map(([ic, t, g]) => h('div', { class: 'wait-row', onclick: () => go(g) }, h('span', { class: 'wait-ic' }, ic), h('span', { class: 'wait-t' }, t), h('span', { class: 'muted' }, '›')))) : null;
  box.append(waitBox, quick, grp('Co się dzieje', d.happening, 'Spokojnie — brak aktywnych spraw.'), grp('Co wymaga Twojej decyzji', d.decide, 'Nic nie czeka na Twoją decyzję.'), grp('Jakie masz możliwości', d.chances, 'Dodaj projekty i kontakty — pokażę okazje.'), svc,
    h('button', { class: `shrink ${prefs().killSwitch ? 'primary' : 'danger'}`, style: 'margin-top:4px', onclick: async () => { const on = !prefs().killSwitch; await setGlobalStop(on); await store.logEvent('security.kill_switch', { on, from: 'start' }); toast(on ? 'Wszyscy agenci zatrzymani.' : 'Agenci włączeni.'); renderTab(); } }, prefs().killSwitch ? '▶ Włącz agentów' : '■ Zatrzymaj wszystkich agentów'));
  if (!prefs().onboarded) box.prepend(h('div', { class: 'hs-row intro-hint' }, h('b', {}, 'Pierwszy raz w ALTER?'), h('div', { class: 'row', style: 'margin-top:4px' }, h('button', { class: 'shrink primary', onclick: () => showIntro() }, 'Zobacz wprowadzenie (1 min)'), h('button', { class: 'shrink', onclick: async () => { await setPrefs({ onboarded: true }); renderTab(); } }, 'Nie teraz'))));
  return box;
}

// ---------- Mój mózg: interaktywna mapa ----------
function renderBrainMap(m) {
  const cov = brainmap.coverage();
  const node = (a) => h('button', { class: `bnode ${a.active ? 'has' : 'empty'}${a.locked ? ' locked' : ''}`, onclick: () => { ui.area = a.id; go('area'); } },
    h('div', { class: 'bn-l' }, a.label), h('div', { class: 'bn-n' }, `${a.active} elem.${a.sources ? ` · ${a.sources} źr.` : ''}`), a.pending ? h('span', { class: 'bn-p' }, `${a.pending} czeka`) : null, a.locked ? h('span', { class: 'bn-lock' }, '🔒') : null);
  const pend = brainmap.pendingAll();
  const tot = cov.reduce((x, a) => x + a.active, 0);
  const addIn = h('textarea', { placeholder: 'Nowa wiedza, np. „Negocjuję tylko z osobą, która ma decyzję zakupową”', style: 'min-height:56px' });
  const kt = h('select', {}, Object.entries(brainmap.KTYPES).map(([k, v]) => h('option', { value: k }, v)));
  const ar = h('select', {}, h('option', { value: '' }, 'Obszar: dobierz automatycznie'), brainmap.AREAS.filter((a) => !a.locked).map((a) => h('option', { value: a.id }, a.label)));
  const learnOut = h('div');
  m.append(h('h2', {}, 'Mój mózg'),
    h('div', { class: 'muted' }, `${tot} zatwierdzonych elementów w 15 obszarach · ${pend.length} czeka na Twoją decyzję. Liczby pochodzą z danych — to wiedza i instrukcje ALTER, a nie trening modelu AI.`),
    brain2.brainViews(app),
    pend.length ? sec(`⏳ Czeka na zatwierdzenie (${pend.length})`, pend.slice(0, 6).map((x) => pendingCard(x))) : null,
    sec('➕ Dodaj element do mózgu', h('div', { class: 'muted', style: 'margin-bottom:4px' }, 'Jako Twoja deklaracja trafia od razu do mózgu (z wersją do cofnięcia). Wybierz, czym jest: fakt, preferencja, zasada, wspomnienie, umiejętność, instrukcja działania czy dokument źródłowy.'), addIn, h('div', { class: 'row', style: 'margin-top:6px' }, kt, ar),
      h('button', { class: 'primary', style: 'margin-top:6px;width:100%', onclick: async () => { try { const el = await brainmap.addElement({ content: addIn.value, ktype: kt.value, area: ar.value || null }); toast(`Dodane do obszaru „${brainmap.area(el.area).label}”.${el.conflict_with ? ' Uwaga: sprzeczne z wcześniejszym wpisem — sprawdź w obszarze.' : ''}`); renderTab(); } catch (e) { toast(e.message); } } }, 'Dodaj')),
    sec('🎓 Czego nauczyłem się z naszych rozmów', h('div', { class: 'muted' }, 'Przeanalizuję Twoje wypowiedzi i zaproponuję elementy do mózgu. Nic nie wejdzie bez Twojego zatwierdzenia.'),
      h('button', { style: 'margin-top:6px', onclick: async (e) => { e.target.disabled = true; learnOut.textContent = 'Analizuję…'; try { const r = await engine.sessionLearning(); learnOut.replaceChildren(h('div', { class: 'card' }, h('b', {}, 'Jak Cię zrozumiałem'), h('div', {}, r.understood || '—'), h('div', { class: 'muted' }, `Propozycje: ${r.items.length} — poniżej, do zatwierdzenia.`))); setTimeout(renderTab, 1200); } catch (er) { learnOut.textContent = er.code === 'NO_KEYS' ? 'Wymaga klucza modelu (Silnik AI i modele).' : er.message; } e.target.disabled = false; } }, 'Podsumuj naukę z rozmów'), learnOut));
}

function pendingCard(x) {
  const out = h('div');
  const mv = h('select', {}, brainmap.AREAS.filter((a) => !a.locked).map((a) => h('option', { value: a.id, ...(a.id === brainmap.areaOf(x) ? { selected: true } : {}) }, a.label)));
  const conflict = x.conflict_with ? store.get('memories', x.conflict_with) : null;
  return h('div', { class: 'card', style: 'border-color:#d9a44166' },
    h('div', { class: 'muted' }, `NOWY ELEMENT MÓZGU · ${brainmap.KTYPES[x.ktype] || x.kind} · ${brainmap.originOf(x) === 'AI' ? 'wniosek AI' : 'od Ciebie'}`),
    h('div', { style: 'font-weight:600;margin:4px 0' }, x.content),
    h('div', { class: 'muted' }, `Obszar: ${brainmap.area(brainmap.areaOf(x))?.label} · Źródło: ${x.source || '—'}`),
    x.loc ? h('div', { class: 'muted' }, `Miejsce w źródle: ${x.loc}`) : null,
    x.quote && x.quote !== x.content ? h('div', { class: 'muted' }, `Fragment: „${x.quote}”`) : null,
    x.flags?.includes('nieaktualne') ? h('div', { class: 'muted', style: 'color:var(--warn)' }, `Uwaga — możliwe nieaktualne dane: ${x.stale_reason}`) : null,
    h('div', { class: 'muted' }, `Wpływ: ${x.impact || brainmap.impactOf(x)}`),
    conflict ? h('div', { class: 'muted', style: 'color:var(--warn)' }, `Sprzeczne z (${String(conflict.created_at).slice(0, 10)}): „${conflict.content}” — po zatwierdzeniu stary wpis zostanie zastąpiony.`) : null,
    h('div', { class: 'row', style: 'margin-top:6px;flex-wrap:wrap' },
      h('button', { class: 'primary', onclick: async () => { await brainmap.approve(x.id); toast('Zatwierdzone.'); renderTab(); } }, 'Zatwierdź'),
      h('button', { onclick: async () => { const c = prompt('Popraw treść:', x.content); if (c) { await brainmap.editElement(x.id, { content: c }); renderTab(); } } }, 'Edytuj'),
      h('button', { class: 'danger', onclick: async () => { await brainmap.reject(x.id); renderTab(); } }, 'Odrzuć'),
      h('button', { onclick: async (e) => { e.target.disabled = true; out.textContent = 'Testuję na przykładowej rozmowie…'; try { const r = await engine.simulateElement(x.id, 'Klient pyta: „Czy może Pan dać 15% rabatu, jeśli zamówimy dziś?”'); out.replaceChildren(h('div', { class: 'card' }, h('b', {}, 'Bez tego elementu:'), h('div', { class: 'muted', style: 'white-space:pre-wrap' }, r.before), h('b', {}, 'Z tym elementem:'), h('div', { style: 'white-space:pre-wrap' }, r.after))); } catch (er) { out.textContent = er.code === 'NO_KEYS' ? 'Test wymaga klucza modelu.' : er.message; } e.target.disabled = false; } }, 'Przetestuj')),
    h('div', { class: 'row', style: 'margin-top:6px' }, mv, h('button', { class: 'shrink', onclick: async () => { try { await brainmap.moveTo(x.id, mv.value); renderTab(); } catch (e) { toast(e.message); } } }, 'Przenieś')), out);
}

// ---------- obszar mózgu: 10 elementów ----------
function renderArea(m) {
  const a = brainmap.area(ui.area) || brainmap.AREAS[0];
  const c = brainmap.areaContent(a.id);
  const special = [];
  if (a.id === 'bezpieczenstwo') special.push(sec('Zasady nienaruszalne (rdzeń)', LOCKED_CORE.split('\n').filter((l) => l.trim()).map((r) => h('div', { class: 'list-item muted' }, r)), h('div', { class: 'muted' }, 'Tych zasad nie zmienia nikt: ani AI, ani import, ani Ty z poziomu rozmowy.')));
  if (a.id === 'uprawnienia') special.push(sec('Aktualne uprawnienia agenta', h('div', {}, `Autonomia: ${agent.autonomy()}/10`), Object.entries(agent.permissions()).filter(([k]) => agent.ACTION_TYPES[k]).map(([k, v]) => h('div', { class: 'muted' }, `${v ? '✓' : '✗'} ${agent.ACTION_TYPES[k].label}`)), h('button', { style: 'margin-top:6px', onclick: () => go('creator') }, 'Zmień w Centrum Stwórcy →')));
  if (a.id === 'komunikacja' && learning.styleForPrompt()) special.push(sec('Zatwierdzony styl (Lustro osobowości)', h('div', { style: 'white-space:pre-wrap' }, learning.styleForPrompt())));
  if (a.id === 'tozsamosc') special.push(h('button', { class: 'primary', style: 'width:100%;margin-bottom:8px', onclick: () => go('identity') }, 'Otwórz pełny profil tożsamości →'));
  const v = c.history;
  const ex = brain2.areaExtras(app, a.id);
  m.append(h('button', { class: 'shrink', onclick: () => go('brainmap') }, '← Mapa mózgu'), h('h2', {}, `${a.icon} ${a.label}`), ex.header,
    sec('1. Za co odpowiada', h('div', {}, a.role)),
    ...special,
    sec(`2. Jaką wiedzę zawiera (${c.active.length})`, c.active.length ? c.active.slice(0, 30).map((x) => h('div', { class: 'list-item' }, h('div', {}, x.content), h('div', { class: 'muted' }, `${brainmap.KTYPES[x.ktype] || x.kind} · ${brainmap.originOf(x) === 'AI' ? 'wniosek AI (zatwierdzony)' : 'od Ciebie'} · dostęp: ${brainmap.ACCESS[brainmap.accessOf(x)]}`))) : h('div', { class: 'muted' }, a.locked ? 'Poza rdzeniem — brak dodatkowych wpisów.' : 'Pusto. Dodaj wiedzę na mapie mózgu albo przejdź naukę w „Uczmy się razem”.')),
    sec('3. Skąd pochodzi wiedza', Object.keys(c.sources).length ? Object.entries(c.sources).map(([k, n]) => h('div', { class: 'muted' }, `${k}: ${n}`)) : h('div', { class: 'muted' }, 'Brak źródeł.'), h('div', { class: 'muted' }, `Od Ciebie: ${c.byOrigin.owner} · wnioski AI zatwierdzone przez Ciebie: ${c.byOrigin.ai}`)),
    sec('4. Czego ostatnio się nauczył', c.recent.length ? c.recent.map((x) => h('div', { class: 'muted' }, `${String(x.approved_at || x.created_at).slice(0, 10)} — ${x.content}`)) : h('div', { class: 'muted' }, 'Jeszcze nic.')),
    sec('5. Jak wykorzystuje tę wiedzę', h('div', {}, a.use), h('div', { class: 'muted' }, `Mózg prywatny: tak · reprezentacje biznesowe: tylko elementy z dostępem „${brainmap.ACCESS.biznesowe}” · publiczna wizytówka: tylko pakiet zatwierdzony w „Moja wizytówka”.`)),
    sec(`6. Co oczekuje na zatwierdzenie (${c.pending.length})`, c.pending.length ? c.pending.map(pendingCard) : h('div', { class: 'muted' }, 'Nic nie czeka.')),
    sec('7. Co możesz zmienić', a.locked ? h('div', { class: 'muted' }, 'Ten obszar zmieniasz tylko w Centrum Stwórcy (uprawnienia) — AI i importowane dokumenty nie mają tu dostępu.') : h('div', { class: 'muted' }, 'Każdy element: edycja, zmiana dostępu (niżej), przeniesienie, usunięcie w „Moja pamięć”. Nowy element — na mapie mózgu.')),
    sec(`8. Historia zmian (${v.length})`, v.length ? v.slice(-12).reverse().map((x) => h('div', { class: 'muted' }, `v${x.v} · ${String(x.at).slice(0, 16).replace('T', ' ')} · ${x.action}${x.undone ? ' (cofnięte)' : ''}${x.after ? ` — ${String(x.after).slice(0, 80)}` : ''}`)) : h('div', { class: 'muted' }, 'Brak zmian.')),
    sec('9. Cofnij zmianę', h('button', { disabled: !v.some((x) => !x.undone) || undefined, onclick: async () => { try { const r = await brainmap.undo(a.id); toast(`Cofnięto: ${r.action}.`); renderTab(); } catch (e) { toast(e.message); } } }, 'Cofnij ostatnią zmianę w tym obszarze')),
    sec('10. Prywatność i dostęp', h('div', { class: 'muted', style: 'margin-bottom:6px' }, `Domyślnie: ${brainmap.ACCESS[a.access]}.`), c.active.slice(0, 15).map((x) => { const sel = h('select', {}, Object.entries(brainmap.ACCESS).map(([k, l]) => h('option', { value: k, ...(brainmap.accessOf(x) === k ? { selected: true } : {}) }, l))); sel.onchange = async () => { await brainmap.editElement(x.id, { access: sel.value }); toast('Dostęp zmieniony.'); }; return h('div', { class: 'list-item' }, h('div', { class: 'muted' }, x.content.slice(0, 90)), sel); })));
  m.append(ex.links, ex.consumers);
}

// ---------- Moja tożsamość (moduł 03) ----------
function renderIdentity(m) {
  const all = store.all('memories').filter((x) => brainmap.areaOf(x) === 'tozsamosc' || x.trait);
  const trait = h('select', {}, brainmap.IDENTITY_TRAITS.map((t) => h('option', { value: t }, t)));
  const txt = h('textarea', { placeholder: 'Opisz siebie w tym punkcie (Twoimi słowami)', style: 'min-height:56px' });
  m.append(h('h2', {}, 'Moja tożsamość'),
    h('div', { class: 'muted' }, 'Rozróżniam to, co sam o sobie mówisz, od wniosków AI. Wnioski AI nigdy nie stają się Twoimi cechami bez Twojego zatwierdzenia. Religię i przekonania podajesz tylko, jeśli chcesz.'),
    sec('➕ Powiedz mi o sobie', trait, h('div', { style: 'height:6px' }), txt, h('button', { class: 'primary', style: 'margin-top:6px;width:100%', onclick: async () => { try { await brainmap.addElement({ content: txt.value, ktype: 'zasada', area: ['charakter', 'temperament', 'reakcje na konflikty'].includes(trait.value) ? 'osobowosc' : ['wartości moralne', 'przekonania', 'religia (opcjonalnie)', 'granice zachowania'].includes(trait.value) ? 'wartosci' : trait.value === 'zasady komunikacji' ? 'komunikacja' : trait.value === 'podejście do ryzyka' ? 'decyzje' : 'tozsamosc', trait: trait.value }); renderTab(); } catch (e) { toast(e.message); } } }, 'Zapisz jako moją deklarację')),
    brainmap.IDENTITY_TRAITS.map((t) => { const xs = all.filter((x) => x.trait === t && x.status !== 'odrzucony'); return xs.length ? sec(t, xs.map((x) => x.status === 'oczekuje' ? pendingCard(x) : h('div', { class: 'list-item' }, h('div', {}, x.content), h('div', { class: 'muted' }, `${brainmap.originOf(x) === 'AI' ? 'wniosek AI — zatwierdzony' : 'Twoja deklaracja'} · ${String(x.created_at).slice(0, 10)}`)))) : null; }),
    h('div', { class: 'muted' }, 'Pusto w którymś punkcie? Nauka „Naucz mnie siebie” (Uczmy się razem) przeprowadzi z Tobą wywiad.'));
}

// ---------- huby sekcji ----------
const hubFromDrawer = (secName, title, desc) => (m) => { const s = DRAWER.find(([x]) => x === secName); m.append(h('h2', {}, title), h('div', { class: 'muted', style: 'margin-bottom:8px' }, desc), (s?.[1] || []).filter(([id]) => { const md = moduleForSection(id); return !md || core.isEnabled(md.id); }).map(([id, ic, t, d]) => hubItem(ic, t, d, () => (id === 'converse' ? (go('talk'), setTimeout(() => { if (!ui.handsFree) toggleHandsFree(); }, 300)) : go(id))))); };
function renderReps(m) { hubFromDrawer('MOJE REPREZENTACJE', 'Moje reprezentacje', 'Twój wygląd, głos i wszyscy Twoi cyfrowi przedstawiciele.')(m); const act = store.all('instances').filter((i) => i.status === 'aktywna').length; m.prepend(h('div', { class: 'card' }, `Aktywne rozmowy: ${act} · do przejęcia: ${store.all('instances').filter((i) => i.escalation).length}`)); }
function renderWork(m) { hubFromDrawer('MOJA PRACA', 'Moja praca', 'Biznes, finanse, zadania, agent, zdrowie i integracje.')(m); }

// ---------- Centrum Stwórcy (moduł 20) ----------
function renderCreator(m) {
  const p = prefs(); const bl = engine.blocked();
  const integ = [['gemini', 'Google Gemini'], ['openai', 'OpenAI'], ['anthropic', 'Anthropic Claude'], ['local', 'Model lokalny'], ['voice', 'Serwer głosu']];
  const blocks = integ.map(([k, l]) => { const cb = h('input', { type: 'checkbox', style: 'width:auto', ...(bl[k] ? { checked: true } : {}) }); cb.onchange = async () => { if (!(await pinGate('PIN — blokada integracji'))) { cb.checked = !cb.checked; return; } await store.setSetting('blockedIntegrations', { ...engine.blocked(), [k]: cb.checked }); await store.logEvent('creator.integration_block', { id: k, blocked: cb.checked }); toast(`${l}: ${cb.checked ? 'zablokowana' : 'odblokowana'}.`); }; return h('label', { class: 'row list-item' }, cb, h('span', { class: 'grow' }, `Zablokuj: ${l}`)); });
  const links = (cardM.card().links || []);
  const brains = store.all('brains').sort((a, b) => b.version - a.version);
  const areaChanges = brainmap.AREAS.map((a) => [a, brainmap.versions(a.id).filter((x) => !x.undone)]).filter(([, v]) => v.length);
  m.append(h('h2', {}, 'Centrum Stwórcy'), h('div', { class: 'muted' }, 'Twoja nadrzędna rola. Żaden agent, model AI ani importowany dokument nie zmienia tych ustawień — tylko Ty, z PIN-em.'),
    sec('⏻ Globalny wyłącznik', h('button', { class: p.killSwitch ? 'primary' : 'danger', style: 'width:100%', onclick: async () => { const on = !p.killSwitch; await setGlobalStop(on); await store.logEvent('security.kill_switch', { on, from: 'creator' }); renderTab(); } }, p.killSwitch ? 'Włącz aktywność ALTER' : 'Zatrzymaj całą aktywność')),
    sec('🔐 Uprawnienia i agenci', h('div', {}, `Autonomia agenta: ${agent.autonomy()}/10 · aktywne instancje: ${store.all('instances').filter((i) => i.status === 'aktywna').length}`), h('div', { class: 'row', style: 'margin-top:6px' }, h('button', { onclick: () => go('agent') }, 'Uprawnienia i autonomia →'), h('button', { onclick: () => go('instances') }, 'Instancje →'))),
    sec('⛔ Blokowanie integracji', h('div', { class: 'muted', style: 'margin-bottom:4px' }, 'Zablokowana integracja nie jest używana, nawet jeśli ma klucz.'), blocks),
    sec('🔗 Linki publiczne wizytówki', links.length ? links.map((l) => h('div', { class: 'row list-item' }, h('span', { class: 'grow' }, `${l.label} · ${cardM.linkStatus(l)}`), l.revoked ? null : h('button', { class: 'shrink danger', onclick: async () => { const c = cardM.card(); c.links = c.links.map((x) => (x.id === l.id ? { ...x, revoked: true } : x)); await cardM.saveCard(c); toast('Link unieważniony — wyeksportuj pakiet do serwera.'); renderTab(); } }, 'Unieważnij'))) : h('div', { class: 'muted' }, 'Brak linków.'), h('button', { style: 'margin-top:6px', onclick: () => go('card') }, 'Nowy link i pakiet →')),
    sec('🧠 Wersje mózgu i cofanie zmian', h('div', { class: 'muted' }, `Wersje instrukcji: ${brains.length} (aktywna v${engine.activeBrain().version}) · obszary ze zmianami: ${areaChanges.length}`), areaChanges.slice(0, 8).map(([a, v]) => h('div', { class: 'row list-item' }, h('span', { class: 'grow' }, `${a.label}: ${v.length} zmian`), h('button', { class: 'shrink', onclick: async () => { try { const r = await brainmap.undo(a.id); toast(`Cofnięto: ${r.action}`); renderTab(); } catch (e) { toast(e.message); } } }, 'Cofnij ostatnią'))), h('button', { style: 'margin-top:6px', onclick: () => go('brain') }, 'Wersje instrukcji →')),
    sec('💾 Kopie, odzyskiwanie, eksport', h('div', { class: 'row' }, h('button', { onclick: () => go('settings') }, 'Kopia / przywracanie →'), h('button', { onclick: () => shareFile(`alter-pamiec-${today()}.json`, JSON.stringify(brainmap.exportMemory(), null, 1)) }, 'Eksport pamięci'))),
    budgetCard(),
    sec('🗑 Trwałe usuwanie i rejestr działań', h('div', { class: 'muted' }, `Zdarzeń w rejestrze: ${store.all('events').length}`), h('div', { class: 'row', style: 'margin-top:6px' }, h('button', { onclick: () => go('guardian') }, 'Usuwanie danych →'), h('button', { onclick: () => shareFile(`alter-rejestr-${today()}.json`, JSON.stringify(store.all('events').slice(-2000), null, 1)) }, 'Eksport rejestru'))));
}

// ---------- Wiadomości wideo (moduł 14) — stan rzeczywisty ----------

// ---------- Negocjator: karta sterowania rozmową ----------
function controlCardEditor(x) {
  const c = nego.normalizeCard(x.control || {});
  const f = {};
  const field = (k, ph, type = 'text') => (f[k] = h(type === 'area' ? 'textarea' : 'input', { placeholder: ph, ...(type === 'area' ? {} : { value: c[k] ?? '' }), ...(type === 'area' ? { style: 'min-height:44px' } : {}) }, type === 'area' ? (c[k] || '') : null));
  const range = (k) => (f[k] = h('input', { type: 'range', min: 0, max: 10, value: c[k] }));
  f.mode = h('select', {}, Object.entries(nego.MODES).map(([k, v]) => h('option', { value: k, ...(c.mode === k ? { selected: true } : {}) }, v.label)));
  f.style = h('select', {}, nego.STYLES.map((st) => h('option', { value: st, ...(c.style === st ? { selected: true } : {}) }, st)));
  f.priority = h('select', {}, ['niski', 'średni', 'wysoki', 'krytyczny'].map((st) => h('option', { value: st, ...(c.priority === st ? { selected: true } : {}) }, st)));
  const modeDesc = h('div', { class: 'muted' }, nego.MODES[c.mode].desc); f.mode.onchange = () => { modeDesc.textContent = nego.MODES[f.mode.value].desc; };
  const lab = (t, el) => h('div', { style: 'margin-top:6px' }, h('div', { class: 'muted' }, t), el);
  return h('details', { class: 'card' }, h('summary', {}, `🎛 Karta sterowania rozmową (${nego.MODES[c.mode].label})`),
    lab('Tryb', f.mode), modeDesc, lab('Rozmówca', field('partner', 'np. Lothar, kupiec Netto DE')), lab('Cel rozmowy', field('goal', 'np. umówić prezentację próbek')), lab('Oczekiwany rezultat', field('expected', 'np. termin spotkania')),
    h('div', { class: 'row' }, lab('Priorytet', f.priority), lab('Styl', f.style)), lab('Stanowczość (0–10)', range('firmness')), lab('Inicjatywa — przejmowanie kontroli (0–10)', range('initiative')),
    lab('Dopuszczalne ustępstwa', field('concessions', 'np. darmowa dostawa przy 2 paletach', 'area')), lab('Zakazane tematy', field('forbidden', 'po przecinku')),
    h('div', { class: 'row' }, lab('Cena min.', field('priceMin', 'np. 9.50')), lab('Cena maks.', field('priceMax', '')), lab('Waluta', field('currency', 'EUR'))),
    lab('Poufne (nigdy nie ujawniać)', field('confidential', '', 'area')), lab('Co rozmówca może dostać', field('shareable', 'np. katalog, cennik hurtowy', 'area')),
    lab('Warunki eskalacji (słowa)', field('escalate', '', 'area')), lab('Kiedy przekazać rozmowę mnie', field('handover', '')),
    lab('Strategia negocjacyjna', field('strategy', 'np. najpierw potrzeby i decydent, cena dopiero po prezentacji', 'area')), lab('Warunki rozpoczęcia negocjacji', field('startConditions', 'np. tylko z osobą decyzyjną, po otrzymaniu zapytania na piśmie')),
    lab('Warunki płatności', field('paymentTerms', 'np. przedpłata 30%, reszta 14 dni')), lab('Moment wymagający mojego zatwierdzenia', field('approvalPoint', '')),
    lab('Warunki zakończenia rozmowy', field('endConditions', 'np. cena poniżej minimum, brak decydenta')), lab('Moje alternatywy (nie ujawniane)', field('alternatives', 'np. drugi kupujący w Austrii')),
    lab('🔒 Wartości poufne — NIGDY nie trafiają do modelu (jedna w linii: nazwa = wartość)', (f.secrets = h('textarea', { placeholder: 'cena zakupu = 5.20 EUR/szt\nmarża = 40%\ndostawca = nazwa', style: 'min-height:60px' }, c.secrets.map((x) => `${x.label} = ${x.value}`).join('\n')))),
    h('div', { class: 'row' }, lab('Kurs EUR→PLN', field('fxPLN', '4.3')), lab('Kurs EUR→USD', field('fxUSD', '1.08')), lab('Jednostki', field('unitSize', 'paleta=600, karton=12'))),
    lab('Dozwolone załączniki (nazwy, po przecinku)', field('allowedDocs', 'np. katalog, cennik hurtowy')),
    h('button', { class: 'primary', style: 'margin-top:8px;width:100%', onclick: async () => { const out = {}; for (const [k, el] of Object.entries(f)) out[k] = el.value; await inst.setControl(x.id, nego.normalizeCard(out)); toast('Karta zapisana.'); renderTab(); } }, 'Zapisz kartę'));
}
