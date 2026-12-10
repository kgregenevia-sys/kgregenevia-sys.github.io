// ALTER VIDEO — wiadomości wideo (ORDER 002, sekcja 11).
// Przepływ: treść → język → głos (Twój klon z serwera głosu albo wersja bez głosu z napisami) → animacja postaci
// → synchronizacja ust z dźwiękiem → podgląd → zapis pliku (WebM: VP8/VP9 + Opus).
// Postać to animowany model (3D ze skanu/zdjęcia albo portret) — NIE fotorealistyczne wideo twarzy.
// Każdy kadr ma trwałe oznaczenie „Cyfrowa reprezentacja AI”. Udostępnienie osobom trzecim wymaga PIN-u.
import * as store from './store.js';
import { visemeTimeline } from './visemes.js';

export const BACKGROUNDS = {
  gabinet: { label: 'Gabinet (ciemny, złoty akcent)', paint: (g, W, H) => { const gr = g.createLinearGradient(0, 0, 0, H); gr.addColorStop(0, '#141a2b'); gr.addColorStop(1, '#2b2416'); g.fillStyle = gr; g.fillRect(0, 0, W, H); } },
  jasne: { label: 'Jasne, neutralne', paint: (g, W, H) => { const gr = g.createLinearGradient(0, 0, W, H); gr.addColorStop(0, '#f4f5f9'); gr.addColorStop(1, '#dfe3ee'); g.fillStyle = gr; g.fillRect(0, 0, W, H); } },
  firma: { label: 'Firmowe (granat)', paint: (g, W, H) => { g.fillStyle = '#16244a'; g.fillRect(0, 0, W, H); g.fillStyle = '#3f63e6'; g.fillRect(0, H - 14, W, 14); } },
  zielone: { label: 'Zielone tło (do montażu)', paint: (g, W, H) => { g.fillStyle = '#00b140'; g.fillRect(0, 0, W, H); } },
};
export const FORMATS = { pion: { label: 'Pion 9:16 (telefon, WhatsApp)', w: 720, h: 1280 }, kwadrat: { label: 'Kwadrat 1:1', w: 720, h: 720 }, poziom: { label: 'Poziom 16:9 (mail, prezentacja)', w: 1280, h: 720 } };
export const FRAMING = { head: 'Głowa', bust: 'Głowa z tułowiem' };
export const AI_LABEL = (name) => `Cyfrowa reprezentacja AI · ${name || 'właściciel'}`;

export function pickMime() {
  const c = ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'];
  return c.find((m) => typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(m)) || 'video/webm';
}

function wrap(g, text, maxW) {
  const words = String(text).split(/\s+/); const lines = []; let cur = '';
  for (const w of words) { const t = cur ? `${cur} ${w}` : w; if (g.measureText(t).width > maxW && cur) { lines.push(cur); cur = w; } else cur = t; }
  if (cur) lines.push(cur); return lines;
}

/** Napis aktualnie wypowiadanego fragmentu (z osi czasu wizemów: proporcjonalnie do długości tekstu). */
export function captionAt(text, ms, durationMs) {
  const chunks = String(text).match(/[^.!?;,]+[.!?;,]?/g)?.map((x) => x.trim()).filter(Boolean) || [String(text)];
  const total = chunks.reduce((s, c) => s + c.length, 0) || 1; let acc = 0;
  for (const c of chunks) { acc += c.length; if (ms <= (acc / total) * durationMs) return c; }
  return chunks.at(-1);
}

/**
 * Nagrywanie: rysuje tło, postać, napisy i znak AI na płótnie wyjściowym i nagrywa je razem z dźwiękiem.
 * avatar: { canvas, renderAt?, setAudioLevel?, setState?, speakVisemes?, setFraming? } (Face3DAvatar albo PortraitAvatar).
 */
export async function record({ text, lang, audioBlob = null, avatar, background = 'gabinet', format = 'pion', framing = 'head', captions = true, ownerName = '', bgImage = null, onFrame = null }) {
  const F = FORMATS[format] || FORMATS.pion; const W = F.w, H = F.h;
  const out = document.createElement('canvas'); out.width = W; out.height = H; const g = out.getContext('2d');
  avatar.setFraming?.(framing);
  let ac = null, src = null, analyser = null, dest = null, durationMs;
  if (audioBlob) {
    ac = new (window.AudioContext || window.webkitAudioContext)(); await ac.resume();
    const buf = await ac.decodeAudioData(await audioBlob.arrayBuffer());
    durationMs = Math.round(buf.duration * 1000);
    src = ac.createBufferSource(); src.buffer = buf; analyser = ac.createAnalyser(); analyser.fftSize = 1024; dest = ac.createMediaStreamDestination();
    src.connect(analyser); analyser.connect(dest);
  } else durationMs = Math.max(2500, Math.min(60000, String(text).length * 70));
  const stream = out.captureStream(30);
  if (dest) for (const t of dest.stream.getAudioTracks()) stream.addTrack(t);
  const mime = pickMime(); const chunks = []; const rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 2_500_000 });
  rec.ondataavailable = (e) => { if (e.data?.size) chunks.push(e.data); };
  const data = new Float32Array(analyser ? analyser.fftSize : 0);
  const av = avatar.canvas || avatar.c; const tl = visemeTimeline(text, lang, durationMs);
  let t0 = 0, raf = 0, frames = 0;
  const draw = (now) => {
    const ms = now - t0;
    (BACKGROUNDS[background] || BACKGROUNDS.gabinet).paint(g, W, H);
    if (background === 'zdjecie' && bgImage) { const s = Math.max(W / bgImage.width, H / bgImage.height); g.drawImage(bgImage, (W - bgImage.width * s) / 2, (H - bgImage.height * s) / 2, bgImage.width * s, bgImage.height * s); }
    if (analyser) { analyser.getFloatTimeDomainData(data); let sum = 0; for (const v of data) sum += v * v; const lvl = Math.min(1, Math.sqrt(sum / data.length) * 6); avatar.setAudioLevel?.(lvl); avatar.setState?.({ speaking: lvl > 0.04 }); } else avatar.setState?.({ speaking: ms < durationMs });
    avatar.renderAt?.(now);
    const side = Math.min(W, H * (format === 'pion' ? 0.62 : 0.86)); const ax = (W - side) / 2, ay = format === 'pion' ? H * 0.12 : (H - side) / 2;
    try { g.drawImage(av, ax, ay, side, side); } catch { /* płótno postaci jeszcze nie gotowe */ }
    if (captions && ms < durationMs) {
      g.font = `600 ${Math.round(W / 24)}px system-ui, sans-serif`; const lines = wrap(g, captionAt(text, ms, durationMs), W * 0.86);
      const lh = Math.round(W / 18); const y0 = H - lh * (lines.length + 1.6);
      g.fillStyle = 'rgba(0,0,0,.55)'; g.fillRect(W * 0.05, y0 - lh * 0.9, W * 0.9, lh * lines.length + lh * 0.5);
      g.fillStyle = '#fff'; g.textAlign = 'center'; lines.forEach((l, i) => g.fillText(l, W / 2, y0 + i * lh));
    }
    // trwałe oznaczenie AI (nie da się wyłączyć)
    g.font = `600 ${Math.round(W / 34)}px system-ui, sans-serif`; g.textAlign = 'left'; const label = AI_LABEL(ownerName); const lw = g.measureText(label).width + 24;
    g.fillStyle = 'rgba(0,0,0,.6)'; g.fillRect(14, 14, lw, Math.round(W / 22)); g.fillStyle = '#ffd27a'; g.fillText(label, 26, 14 + Math.round(W / 30));
    frames++; onFrame?.(frames, ms);
  };
  return new Promise((resolve, reject) => {
    rec.onerror = (e) => reject(e.error || new Error('Błąd nagrywania'));
    rec.onstop = () => { cancelAnimationFrame(raf); ac?.close(); avatar.setState?.({ speaking: false }); avatar.setAudioLevel?.(null); resolve({ blob: new Blob(chunks, { type: mime.split(';')[0] }), mime, durationMs, frames, width: W, height: H, withVoice: !!audioBlob }); };
    rec.start(250); t0 = performance.now(); avatar.speakVisemes?.(tl, t0, durationMs);
    if (src) src.start();
    const loop = (now) => { draw(now); raf = requestAnimationFrame(loop); }; raf = requestAnimationFrame(loop);
    setTimeout(() => { try { rec.stop(); } catch (e) { reject(e); } }, durationMs + 400);
  });
}

// ---------- biblioteka i historia ----------
export const library = () => store.all('videos').sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
export async function saveVideo(meta, blob) {
  const media = await store.putMedia({ kind: 'video', mime: blob.type, name: `alter-${Date.now()}.webm`, private: true }, await blob.arrayBuffer());
  const v = await store.put('videos', { ...meta, media_id: media.id, size: blob.size, mime: blob.type, status: 'gotowe', history: [...(meta.history || []), { at: new Date().toISOString(), action: 'wygenerowano', durationMs: meta.durationMs }] });
  await store.logEvent('video.generated', { id: v.id, withVoice: meta.withVoice, durationMs: meta.durationMs, size: blob.size });
  return v;
}
export async function logAttempt(meta, error) { await store.logEvent('video.failed', { error: String(error).slice(0, 200), lang: meta.lang }); }
export async function videoBlob(v) { const m = await store.readMedia(v.media_id); return new Blob([m.bytes || m], { type: v.mime || 'video/webm' }); }
export async function markShared(v, to) { await store.put('videos', { ...v, history: [...(v.history || []), { at: new Date().toISOString(), action: 'udostępniono', to }] }); await store.logEvent('video.shared', { id: v.id, to }); }
export async function remove(v) { await store.del('videos', v.id); try { await store.del('media', v.media_id); } catch { /* brak */ } await store.logEvent('video.deleted', { id: v.id }); }
