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
  // MP4 (H.264 + AAC) najpierw: odtwarzają go Gmail, Outlook, iPhone i Android bez instalowania czegokolwiek
  const c = ['video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'video/mp4;codecs=avc1,mp4a', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'];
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
// ---------- kodowanie H.264 (WebCodecs) — film odtwarzalny wszędzie (iPhone, Outlook, Gmail) ----------
const avcLevel = (w, h) => (w * h <= 921_600 ? '1f' : w * h <= 2_097_152 ? '28' : '32');
/** Najlepszy dostępny zestaw kodeków: H.264 + AAC (uniwersalny) → H.264 + Opus → null (wtedy MediaRecorder). */
/** rc.6: ramki ADTS (AAC-LC) → surowe ramki + AudioSpecificConfig do kontenera MP4 (bez ponownego kodowania). */
export function parseAdts(u8) {
  const SR = [96000, 88200, 64000, 48000, 44100, 32000, 24000, 22050, 16000, 12000, 11025, 8000, 7350];
  const frames = []; let i = 0, sr = 0, ch = 0, prof = 1;
  while (i + 7 <= u8.length) {
    if (u8[i] !== 0xff || (u8[i + 1] & 0xf0) !== 0xf0) { i++; continue; }
    const hl = (u8[i + 1] & 1) ? 7 : 9; prof = ((u8[i + 2] >> 6) & 3) + 1; const fi = (u8[i + 2] >> 2) & 15; ch = ((u8[i + 2] & 1) << 2) | (u8[i + 3] >> 6);
    const len = ((u8[i + 3] & 3) << 11) | (u8[i + 4] << 3) | (u8[i + 5] >> 5); if (len < hl || i + len > u8.length) break;
    sr = SR[fi]; frames.push(u8.subarray(i + hl, i + len)); i += len;
    if (!frames.fi) frames.fi = fi;
  }
  const fi = frames.fi ?? 3;
  return { frames, sampleRate: sr, channels: ch || 1, asc: new Uint8Array([(prof << 3) | (fi >> 1), ((fi & 1) << 7) | ((ch || 1) << 3)]) };
}
export async function pickCodecs(W, H, sampleRate = 48000, bitrate = 2_500_000, externalAac = null) {
  if (typeof VideoEncoder === 'undefined' || typeof AudioEncoder === 'undefined' || typeof VideoFrame === 'undefined') return null;
  let video = null;
  for (const prof of ['42', '4d', '64']) {
    const codec = `avc1.${prof}00${avcLevel(W, H)}`;
    try { if ((await VideoEncoder.isConfigSupported({ codec, width: W, height: H, bitrate, framerate: 30, avc: { format: 'avc' } })).supported) { video = codec; break; } } catch { /* następny profil */ }
  }
  if (!video) return null;
  for (const [audio, mux] of [['mp4a.40.2', 'aac'], ['opus', 'opus']]) {
    if (audio === 'opus' && externalAac) return { video, audio: 'mp4a.40.2', mux: 'aac', sampleRate: 48000, external: externalAac };   // brak kodera AAC w telefonie → AAC z serwera głosu
    for (const sr of [sampleRate, 48000]) {
      try { if ((await AudioEncoder.isConfigSupported({ codec: audio, sampleRate: sr, numberOfChannels: 1, bitrate: 96_000 })).supported) return { video, audio, mux, sampleRate: sr }; } catch { /* następny */ }
    }
  }
  return { video, audio: null, mux: null, sampleRate: 0 };
}
async function resample(buf, rate) {
  if (buf.sampleRate === rate) return buf.getChannelData(0);
  const oc = new OfflineAudioContext(1, Math.ceil(buf.duration * rate), rate); const s = oc.createBufferSource(); s.buffer = buf; s.connect(oc.destination); s.start();
  return (await oc.startRendering()).getChannelData(0);
}
async function makeMp4Encoder(W, H, codecs, bitrate) {
  const { Muxer, ArrayBufferTarget } = await import('mp4-muxer');
  const target = new ArrayBufferTarget();
  const muxer = new Muxer({ target, video: { codec: 'avc', width: W, height: H, frameRate: 30 }, ...(codecs.mux ? { audio: { codec: codecs.mux, sampleRate: codecs.sampleRate, numberOfChannels: 1 } } : {}), fastStart: 'in-memory', firstTimestampBehavior: 'offset' });
  let err = null;
  const fixMeta = (m) => { const cs = m?.decoderConfig?.colorSpace; if (!cs) return m; return { ...m, decoderConfig: { ...m.decoderConfig, colorSpace: cs.primaries && cs.transfer && cs.matrix ? cs : { primaries: 'bt709', transfer: 'bt709', matrix: 'bt709', fullRange: false } } }; };
  const venc = new VideoEncoder({ output: (c, m) => { try { muxer.addVideoChunk(c, fixMeta(m)); } catch (e) { err = e; } }, error: (e) => { err = e; } });
  venc.configure({ codec: codecs.video, width: W, height: H, bitrate, framerate: 30, latencyMode: 'quality', avc: { format: 'avc' } });
  let last = -1, n = 0;
  return {
    frame(canvas, us) { if (err || venc.state !== 'configured' || us <= last) return; if (venc.encodeQueueSize > 8) return; last = us; const f = new VideoFrame(canvas, { timestamp: us, duration: 33_333 }); venc.encode(f, { keyFrame: n++ % 60 === 0 }); f.close(); },
    async audio(buf) {
      if (!codecs.mux || !buf) return;
      if (codecs.external) {   // gotowe AAC (ADTS) — tylko pakujemy ramki do MP4
        const a = parseAdts(new Uint8Array(await codecs.external())); if (!a.frames.length) throw new Error('Serwer nie zwrócił dźwięku AAC');
        const dur = (1024 / a.sampleRate) * 1e6;
        a.frames.forEach((f, k) => { try { muxer.addAudioChunkRaw(f, 'key', Math.round(k * dur), Math.round(dur), k ? undefined : { decoderConfig: { codec: 'mp4a.40.2', sampleRate: a.sampleRate, numberOfChannels: a.channels, description: a.asc } }); } catch (e) { err = e; } });
        return;
      }
      const pcm = await resample(buf, codecs.sampleRate);
      const aenc = new AudioEncoder({ output: (c, m) => { try { muxer.addAudioChunk(c, m); } catch (e) { err = e; } }, error: (e) => { err = e; } });
      aenc.configure({ codec: codecs.audio, sampleRate: codecs.sampleRate, numberOfChannels: 1, bitrate: 96_000 });
      const step = codecs.sampleRate / 10; // 100 ms
      for (let i = 0; i < pcm.length; i += step) { const part = pcm.subarray(i, Math.min(pcm.length, i + step)); const ad = new AudioData({ format: 'f32-planar', sampleRate: codecs.sampleRate, numberOfFrames: part.length, numberOfChannels: 1, timestamp: Math.round((i / codecs.sampleRate) * 1e6), data: part }); aenc.encode(ad); ad.close(); }
      await aenc.flush(); aenc.close();
    },
    async finish() { await venc.flush(); venc.close(); if (err) throw err; if (!n) throw new Error('Brak klatek filmu'); muxer.finalize(); return new Blob([target.buffer], { type: 'video/mp4' }); },
    frames: () => n,
  };
}

export async function record({ text, lang, audioBlob = null, avatar, background = 'gabinet', format = 'pion', framing = 'head', captions = true, ownerName = '', bgImage = null, onFrame = null, bitrate = 2_500_000, encoder = 'auto', aacEncode = null }) {
  const F = FORMATS[format] || FORMATS.pion; const W = F.w, H = F.h;
  const out = document.createElement('canvas'); out.width = W; out.height = H; const g = out.getContext('2d');
  avatar.setFraming?.(framing);
  let ac = null, src = null, analyser = null, dest = null, durationMs, buf = null;
  if (audioBlob) {
    ac = new (window.AudioContext || window.webkitAudioContext)(); await ac.resume();
    buf = await ac.decodeAudioData(await audioBlob.arrayBuffer());
    durationMs = Math.round(buf.duration * 1000);
    src = ac.createBufferSource(); src.buffer = buf; analyser = ac.createAnalyser(); analyser.fftSize = 1024; dest = ac.createMediaStreamDestination();
    src.connect(analyser); analyser.connect(dest);
  } else durationMs = Math.max(2500, Math.min(60000, String(text).length * 70));
  const codecs = encoder === 'mediarecorder' ? null : await pickCodecs(W, H, buf?.sampleRate || 48000, bitrate, aacEncode && audioBlob ? () => aacEncode(audioBlob) : null).catch(() => null);
  const wc = codecs && (!buf || codecs.mux) ? await makeMp4Encoder(W, H, codecs, bitrate).catch(() => null) : null;
  let mime, rec = null; const chunks = [];
  if (wc) mime = `video/mp4;codecs=${codecs.video}${buf ? `,${codecs.audio}` : ''}`;
  else {
    const stream = out.captureStream(30);
    if (dest) for (const t of dest.stream.getAudioTracks()) stream.addTrack(t);
    mime = pickMime(); rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: bitrate, audioBitsPerSecond: 96_000 });
    rec.ondataavailable = (e) => { if (e.data?.size) chunks.push(e.data); };
  }
  const data = new Float32Array(analyser ? analyser.fftSize : 0);
  const av = avatar.canvas || avatar.c; const tl = visemeTimeline(text, lang, durationMs);
  let t0 = 0, raf = 0, frames = 0;
  const draw = (now) => {
    const ms = now - t0;
    (BACKGROUNDS[background] || BACKGROUNDS.gabinet).paint(g, W, H);
    if (background === 'zdjecie' && bgImage) { const s = Math.max(W / bgImage.width, H / bgImage.height); g.drawImage(bgImage, (W - bgImage.width * s) / 2, (H - bgImage.height * s) / 2, bgImage.width * s, bgImage.height * s); }
    if (analyser) { analyser.getFloatTimeDomainData(data); let sum = 0; for (const v of data) sum += v * v; const lvl = Math.min(1, Math.sqrt(sum / data.length) * 6); avatar.setAudioLevel?.(lvl); avatar.setState?.({ speaking: lvl > 0.04 }); } else avatar.setState?.({ speaking: ms < durationMs });
    avatar.renderAt?.(now);
    // rc.6: w poziomie postać wyżej i mniejsza, a napisy w pasie pod nią — napisy nie zasłaniają twarzy ani ust
    const land = W > H; const side = Math.min(W, H * (format === 'pion' ? 0.62 : land ? 0.74 : 0.86)); const ax = (W - side) / 2, ay = format === 'pion' ? H * 0.12 : land ? H * 0.04 : (H - side) / 2;
    try { g.drawImage(av, ax, ay, side, side); } catch { /* płótno postaci jeszcze nie gotowe */ }
    if (captions && ms < durationMs) {
      const base = Math.min(W, H); g.font = `600 ${Math.round(base / 24)}px system-ui, sans-serif`; const lines = wrap(g, captionAt(text, ms, durationMs), W * (land ? 0.72 : 0.86)).slice(0, 3);
      const lh = Math.round(base / 16); const y0 = H - lh * (lines.length + (land ? 0.7 : 1.6));
      g.fillStyle = 'rgba(0,0,0,.55)'; g.fillRect(W * (land ? 0.12 : 0.05), y0 - lh * 0.9, W * (land ? 0.76 : 0.9), lh * lines.length + lh * 0.5);
      g.fillStyle = '#fff'; g.textAlign = 'center'; lines.forEach((l, i) => g.fillText(l, W / 2, y0 + i * lh));
    }
    // trwałe oznaczenie AI (nie da się wyłączyć)
    g.font = `600 ${Math.round(W / 34)}px system-ui, sans-serif`; g.textAlign = 'left'; const label = AI_LABEL(ownerName); const lw = g.measureText(label).width + 24;
    g.fillStyle = 'rgba(0,0,0,.6)'; g.fillRect(14, 14, lw, Math.round(W / 22)); g.fillStyle = '#ffd27a'; g.fillText(label, 26, 14 + Math.round(W / 30));
    frames++; if (wc && ms >= 0 && ms <= durationMs + 300) wc.frame(out, Math.round(ms * 1000)); onFrame?.(frames, ms, out);
  };
  const done = () => { cancelAnimationFrame(raf); ac?.close(); avatar.setState?.({ speaking: false }); avatar.setAudioLevel?.(null); };
  const info = (blob) => ({ blob, mime, durationMs, frames, width: W, height: H, withVoice: !!audioBlob, encoder: wc ? 'webcodecs' : 'mediarecorder', codecs: codecInfo(mime) });
  if (wc) {
    const audioJob = wc.audio(buf);
    t0 = performance.now(); avatar.speakVisemes?.(tl, t0, durationMs);
    if (src) src.start();
    const loop = (now) => { draw(now); raf = requestAnimationFrame(loop); }; raf = requestAnimationFrame(loop);
    await new Promise((r) => setTimeout(r, durationMs + 400));
    done(); await audioJob;
    return info(await wc.finish());
  }
  return new Promise((resolve, reject) => {
    rec.onerror = (e) => reject(e.error || new Error('Błąd nagrywania'));
    rec.onstop = () => { done(); resolve(info(new Blob(chunks, { type: mime.split(';')[0] }))); };
    rec.start(250); t0 = performance.now(); avatar.speakVisemes?.(tl, t0, durationMs);
    if (src) src.start();
    const loop = (now) => { draw(now); raf = requestAnimationFrame(loop); }; raf = requestAnimationFrame(loop);
    setTimeout(() => { try { rec.stop(); } catch (e) { reject(e); } }, durationMs + 400);
  });
}

/** Co naprawdę jest w pliku: kontener + kodeki i czy film odtworzy się u każdego odbiorcy. */
export function codecInfo(mime) {
  const m = String(mime || ''); const container = m.includes('mp4') ? 'mp4' : m.includes('webm') ? 'webm' : '?';
  const video = /avc1|h264/i.test(m) ? 'h264' : /vp9/i.test(m) ? 'vp9' : /vp8/i.test(m) ? 'vp8' : container === 'webm' ? 'vp8/vp9' : 'nieznany';
  const audio = /mp4a|aac/i.test(m) ? 'aac' : /opus/i.test(m) ? 'opus' : 'nieznany';
  const universal = container === 'mp4' && video === 'h264' && audio === 'aac';
  const label = `${container.toUpperCase()} · ${video.toUpperCase()}${audio !== 'nieznany' ? ` + ${audio.toUpperCase()}` : ''}`;
  const note = universal ? 'odtwarzany na każdym urządzeniu' : video === 'h264' ? 'obraz H.264 odtwarzany wszędzie; dźwięk Opus — starsze iPhone’y i Outlook mogą go nie odtworzyć (odnośnik do odtwarzacza działa zawsze)' : 'ten format może nie odtworzyć się na iPhonie i w Outlooku — dołącz odnośnik do odtwarzacza';
  return { container, video, audio, universal, label, note };
}

// ---------- biblioteka i historia ----------
export const library = () => store.all('videos').sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
export async function saveVideo(meta, blob) {
  const media = await store.putMedia({ kind: 'video', mime: blob.type, name: `alter-${Date.now()}.${String(blob.type).includes('mp4') ? 'mp4' : 'webm'}`, private: true }, await blob.arrayBuffer());
  const v = await store.put('videos', { ...meta, media_id: media.id, size: blob.size, mime: blob.type, status: 'gotowe', history: [...(meta.history || []), { at: new Date().toISOString(), action: 'wygenerowano', durationMs: meta.durationMs }] });
  await store.logEvent('video.generated', { id: v.id, withVoice: meta.withVoice, durationMs: meta.durationMs, size: blob.size });
  return v;
}
export async function logAttempt(meta, error) { await store.logEvent('video.failed', { error: String(error).slice(0, 200), lang: meta.lang }); }
export async function videoBlob(v) { const m = await store.readMedia(v.media_id); return new Blob([m.bytes || m], { type: v.mime || 'video/webm' }); }
export async function markShared(v, to) { await store.put('videos', { ...v, history: [...(v.history || []), { at: new Date().toISOString(), action: 'udostępniono', to }] }); await store.logEvent('video.shared', { id: v.id, to }); }
export async function remove(v) { await store.del('videos', v.id); try { await store.del('media', v.media_id); } catch { /* brak */ } await store.logEvent('video.deleted', { id: v.id }); }
