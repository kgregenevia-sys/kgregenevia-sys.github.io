// ALTER AI — głos: rozpoznawanie mowy (STT) i synteza (TTS).
// Na telefonie: natywne silniki systemu (Android SpeechRecognizer / iOS Speech, systemowy TTS).
// Silnik głosu wybiera API Hub: „Mój głos” (ALTER Voice Server — klon właściciela, 17 języków)
// albo głos systemu. Gdy serwer nie odpowiada, ALTER sam wraca do głosu systemu (zdanie nie ginie).
// Język każdego zdania jest wykrywany automatycznie (albo ustawiony na stałe w Hubie).
import { Capacitor } from '@capacitor/core';
import * as apihub from './apihub.js';
import { detectLang, LANGS } from './lang.js';
import { estimateSpeechMs } from './visemes.js';
import { SpeechRecognition } from '@capacitor-community/speech-recognition';
import { TextToSpeech } from '@capacitor-community/text-to-speech';

const native = () => Capacitor.isNativePlatform();
const listeners = new Set();
const state = { listening: false, speaking: 0, lang: 'pl-PL', rate: 1.0, lastLang: 'pl', fallbackNoted: false };
let playChain = Promise.resolve();
let currentAudio = null;
let aborters = new Set();
let audioCtx = null;
let webRec = null;
let lastPartial = '';
let finalCb = null;
let speakToken = 0;

export function onState(fn) { listeners.add(fn); return () => listeners.delete(fn); }
function emit(extra = {}) { for (const fn of listeners) fn({ listening: state.listening, speaking: state.speaking > 0, ...extra }); }

export function configure({ rate, lang } = {}) { if (rate) state.rate = rate; if (lang) state.lang = lang; }

export async function sttAvailable() {
  if (native()) { try { return (await SpeechRecognition.available()).available; } catch { return false; } }
  return !!(window.SpeechRecognition || window.webkitSpeechRecognition);
}

export async function ensureMicPermission() {
  if (native()) {
    let p = await SpeechRecognition.checkPermissions();
    if (p.speechRecognition !== 'granted') p = await SpeechRecognition.requestPermissions();
    return p.speechRecognition === 'granted';
  }
  return true;
}

let nativeHooked = false;
async function hookNative() {
  if (nativeHooked) return;
  nativeHooked = true;
  await SpeechRecognition.addListener('partialResults', (d) => {
    lastPartial = d.matches?.[0] || lastPartial;
    emit({ partial: lastPartial });
  });
  await SpeechRecognition.addListener('listeningState', (d) => {
    if (d.status === 'stopped' && state.listening) finishListening();
  });
}

function finishListening() {
  state.listening = false;
  const text = lastPartial.trim();
  lastPartial = '';
  emit({ partial: '' });
  const cb = finalCb; finalCb = null;
  cb?.(text);
}

/** Słucha jednej wypowiedzi; koniec wypowiedzi wykrywa system (cisza). */
export async function listenOnce(onFinal) {
  await stopSpeaking();
  if (state.listening) await stopListening();
  finalCb = onFinal;
  lastPartial = '';
  if (native()) {
    if (!(await ensureMicPermission())) throw new Error('Brak zgody na mikrofon.');
    await hookNative();
    state.listening = true; emit();
    await SpeechRecognition.start({ language: state.lang, maxResults: 1, partialResults: true, popup: false });
    return;
  }
  const Rec = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!Rec) throw new Error('Ta przeglądarka nie obsługuje rozpoznawania mowy.');
  webRec = new Rec();
  webRec.lang = state.lang; webRec.interimResults = true; webRec.continuous = false;
  webRec.onresult = (e) => { lastPartial = Array.from(e.results).map((r) => r[0].transcript).join(' '); emit({ partial: lastPartial }); };
  webRec.onend = () => { if (state.listening) finishListening(); };
  webRec.onerror = () => { if (state.listening) finishListening(); };
  state.listening = true; emit();
  webRec.start();
}

export async function stopListening() {
  if (!state.listening) return;
  finalCb = null;
  state.listening = false;
  try { if (native()) await SpeechRecognition.stop(); else webRec?.stop(); } catch { /* już zatrzymane */ }
  emit({ partial: '' });
}

/** Język zdania: ustawiony w Hubie albo wykryty z tekstu (krótkie zdania dziedziczą poprzedni język). */
export function langFor(text, forced) {
  const fixed = forced || (apihub.hub().lang !== 'auto' ? apihub.hub().lang : null);
  if (fixed && LANGS[fixed]) return fixed;
  const t = String(text || '');
  const l = t.replace(/\s/g, '').length >= 14 ? detectLang(t, state.lastLang) : state.lastLang;
  state.lastLang = l;
  return l;
}

function level(audio) {
  // amplituda dźwięku -> ruch ust (Web Audio). Gdy niedostępne — wizemy bez modulacji.
  try {
    audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
    const src = audioCtx.createMediaElementSource(audio);
    const an = audioCtx.createAnalyser(); an.fftSize = 512;
    src.connect(an); an.connect(audioCtx.destination);
    const buf = new Uint8Array(an.fftSize);
    let raf;
    const tick = () => {
      an.getByteTimeDomainData(buf);
      let sum = 0; for (const v of buf) { const d = (v - 128) / 128; sum += d * d; }
      emit({ level: Math.min(1, Math.sqrt(sum / buf.length) * 4.5) });
      raf = requestAnimationFrame(tick);
    };
    audio.addEventListener('play', () => { audioCtx.resume?.(); tick(); });
    const end = () => { cancelAnimationFrame(raf); emit({ level: null }); };
    audio.addEventListener('ended', end); audio.addEventListener('pause', end);
  } catch { /* brak Web Audio */ }
}

async function speakSystem(t, lang) {
  const bcp = LANGS[lang]?.bcp || state.lang;
  emit({ utterance: { text: t, lang, durationMs: estimateSpeechMs(t, lang, state.rate), engine: 'system-tts' } });
  if (native()) {
    await TextToSpeech.speak({ text: t, lang: bcp, rate: state.rate, pitch: 1.0, volume: 1.0, category: 'playback', queueStrategy: 1 });
  } else if ('speechSynthesis' in window) {
    await new Promise((res) => {
      const u = new SpeechSynthesisUtterance(t);
      u.lang = bcp; u.rate = state.rate;
      u.onboundary = () => emit({ word: true });
      u.onend = res; u.onerror = res;
      speechSynthesis.speak(u);
    });
  }
}

function playBlob(blob, t, lang, token) {
  return new Promise((resolve) => {
    if (token !== speakToken) return resolve();
    const url = URL.createObjectURL(blob);
    const a = new Audio(url);
    a.playbackRate = state.rate;
    currentAudio = a;
    level(a);
    const done = () => { URL.revokeObjectURL(url); if (currentAudio === a) currentAudio = null; resolve(); };
    a.onloadedmetadata = () => emit({ utterance: { text: t, lang, durationMs: (a.duration * 1000) / state.rate, engine: 'alter-voice' } });
    a.onended = done; a.onerror = done; a.onpause = () => { if (a.ended || token !== speakToken) done(); };
    a.play().catch(done);
  });
}

/** Mówi tekst (zdania można dokładać na bieżąco podczas strumieniowania odpowiedzi). */
export async function speak(text, { token = speakToken, lang: forced } = {}) {
  const t = String(text || '').replace(/[*_#>`]/g, '').replace(/\s+/g, ' ').trim();
  if (!t || token !== speakToken) return;
  const lang = langFor(t, forced);
  const useClone = apihub.activeEngine('tts') === 'alter-voice' && apihub.voiceServer();
  state.speaking++; emit({ word: true });
  try {
    if (useClone) {
      // synteza startuje od razu (równolegle z odtwarzaniem poprzedniego zdania), kolejność zachowuje łańcuch
      const ab = new AbortController(); aborters.add(ab);
      const synth = apihub.synthMyVoice(t, LANGS[lang]?.xtts || lang, { signal: ab.signal }).then((r) => ({ ok: true, ...r }), (e) => ({ ok: false, e }));
      const step = playChain.then(async () => {
        const r = await synth; aborters.delete(ab);
        if (token !== speakToken) return;
        if (r.ok) return playBlob(r.blob, t, lang, token);
        if (!state.fallbackNoted) { state.fallbackNoted = true; emit({ voiceFallback: r.e?.message || 'serwer głosu niedostępny' }); }
        return speakSystem(t, lang);
      });
      playChain = step.catch(() => {});
      await step;
    } else {
      await speakSystem(t, lang);
    }
  } catch { /* przerwane */ }
  finally { state.speaking = Math.max(0, state.speaking - 1); emit(); }
}

export function newSpeechToken() { speakToken++; return speakToken; }

export async function stopSpeaking() {
  speakToken++;
  for (const a of aborters) a.abort(); aborters = new Set();
  try { currentAudio?.pause(); } catch { /* brak */ }
  currentAudio = null; playChain = Promise.resolve();
  try { if (native()) await TextToSpeech.stop(); else if ('speechSynthesis' in window) speechSynthesis.cancel(); } catch { /* brak */ }
  state.speaking = 0; state.fallbackNoted = false; emit({ level: null }); emit();
}

export async function stopAll() { await stopListening(); await stopSpeaking(); }
export const isListening = () => state.listening;
export const isSpeaking = () => state.speaking > 0;

/** Dzieli strumień tekstu na zdania do mówienia „w locie”. */
export function sentenceSplitter(onSentence) {
  let buf = '';
  return {
    push(delta) {
      buf += delta;
      const re = /([^.!?…\n]{8,}?[.!?…]+)(\s|$)|([^\n]+)\n/g;
      let m, last = 0;
      while ((m = re.exec(buf))) { onSentence((m[1] || m[3]).trim()); last = re.lastIndex; }
      if (last) buf = buf.slice(last);
    },
    flush() { if (buf.trim()) onSentence(buf.trim()); buf = ''; },
  };
}
