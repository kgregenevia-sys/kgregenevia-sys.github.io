// ALTER AI — głos: rozpoznawanie mowy (STT) i synteza (TTS).
// Na telefonie: natywne silniki systemu (Android SpeechRecognizer / iOS Speech, systemowy TTS).
// UWAGA: to standardowy głos systemu, a NIE klon głosu właściciela. Klon wymaga próbek
// i osobnej usługi (decyzja właściciela) — interfejs jest na to przygotowany (setCloneProvider).
import { Capacitor } from '@capacitor/core';
import { SpeechRecognition } from '@capacitor-community/speech-recognition';
import { TextToSpeech } from '@capacitor-community/text-to-speech';

const native = () => Capacitor.isNativePlatform();
const listeners = new Set();
const state = { listening: false, speaking: 0, lang: 'pl-PL', rate: 1.0 };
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

/** Mówi tekst (zdania można dokładać na bieżąco podczas strumieniowania odpowiedzi). */
export async function speak(text, { token = speakToken } = {}) {
  const t = String(text || '').replace(/[*_#>`]/g, '').replace(/\s+/g, ' ').trim();
  if (!t || token !== speakToken) return;
  state.speaking++; emit({ word: true });
  try {
    if (native()) {
      await TextToSpeech.speak({ text: t, lang: state.lang, rate: state.rate, pitch: 1.0, volume: 1.0, category: 'playback', queueStrategy: 1 });
    } else if ('speechSynthesis' in window) {
      await new Promise((res) => {
        const u = new SpeechSynthesisUtterance(t);
        u.lang = state.lang; u.rate = state.rate;
        u.onboundary = () => emit({ word: true });
        u.onend = res; u.onerror = res;
        speechSynthesis.speak(u);
      });
    }
  } catch { /* przerwane */ }
  finally { state.speaking = Math.max(0, state.speaking - 1); emit(); }
}

export function newSpeechToken() { speakToken++; return speakToken; }

export async function stopSpeaking() {
  speakToken++;
  try { if (native()) await TextToSpeech.stop(); else if ('speechSynthesis' in window) speechSynthesis.cancel(); } catch { /* brak */ }
  state.speaking = 0; emit();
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
