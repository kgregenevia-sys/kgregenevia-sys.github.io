// ALTER AI — Identity Scanner: skan twarzy i PRAWDZIWEJ mimiki właściciela kamerą telefonu.
// Aplikacja prowadzi głosem i tekstem: najpierw geometria (obroty głowy), potem 10 min i swobodna mowa.
// Wynik = osobisty profil mimiki: neutralna twarz + kształt każdej Twojej miny (delty 468 punktów)
// + zapis dynamiki ust podczas mówienia. Wszystko lokalnie i szyfrowane. Nic nie opuszcza telefonu.
import * as store from './store.js';
import { toPixels, alignTo, delta, quantize, poseProxy, maxAbs } from './facegeo.js';

export const GEOMETRY_STEPS = [
  { id: 'front', say: 'Spójrz prosto w kamerę i nie ruszaj się.', check: (s) => Math.abs(s.pose.yaw) < 0.06 && s.quality.ok, hold: 900 },
  { id: 'left', say: 'Powoli obróć głowę w lewo.', check: (s, b) => Math.abs(s.pose.yaw - b.yaw) > 0.13, hold: 500 },
  { id: 'right', say: 'Teraz powoli w prawo.', check: (s, b, side) => Math.sign(s.pose.yaw - b.yaw) === -side.left && Math.abs(s.pose.yaw - b.yaw) > 0.13, hold: 500 },
  { id: 'up', say: 'Spójrz w górę.', check: (s, b) => Math.abs(s.pose.pitch - b.pitch) > 0.05, hold: 500 },
  { id: 'down', say: 'Spójrz w dół.', check: (s, b, side) => Math.sign(s.pose.pitch - b.pitch) === -side.up && Math.abs(s.pose.pitch - b.pitch) > 0.05, hold: 500 },
  { id: 'close', say: 'Zbliż twarz do kamery.', check: (s, b) => s.pose.width > b.width * 1.3, hold: 500 },
  { id: 'neutral', say: 'Wróć do pozycji neutralnej. Twarz spokojna, usta zamknięte.', check: (s) => Math.abs(s.pose.yaw) < 0.06 && s.bs.jawOpen < 0.12 && s.smile < 0.25 && s.quality.ok, hold: 1200 },
];

const avg = (b, l, r) => ((b[l] || 0) + (b[r] || 0)) / 2;
export const EXPRESSION_STEPS = [
  { id: 'smile', label: 'Naturalny uśmiech', say: 'Uśmiechnij się naturalnie, tak jak zwykle.', score: (b) => avg(b, 'mouthSmileLeft', 'mouthSmileRight') * (b.jawOpen < 0.3 ? 1 : 0.5), min: 0.4 },
  { id: 'wide_smile', label: 'Szeroki uśmiech', say: 'Teraz szeroki uśmiech.', score: (b) => avg(b, 'mouthSmileLeft', 'mouthSmileRight'), min: 0.65 },
  { id: 'laugh', label: 'Śmiech', say: 'Zaśmiej się spontanicznie.', score: (b) => Math.min(avg(b, 'mouthSmileLeft', 'mouthSmileRight'), b.jawOpen * 1.6), min: 0.35 },
  { id: 'frown', label: 'Zmarszczone brwi', say: 'Zmarszcz brwi, jakbyś się nad czymś zastanawiał.', score: (b) => avg(b, 'browDownLeft', 'browDownRight'), min: 0.3 },
  { id: 'brows_up', label: 'Uniesione brwi', say: 'Unieś brwi wysoko.', score: (b) => Math.max(b.browInnerUp || 0, avg(b, 'browOuterUpLeft', 'browOuterUpRight')), min: 0.45 },
  { id: 'blink', label: 'Mrugnięcie', say: 'Zamknij oczy na sekundę.', score: (b) => avg(b, 'eyeBlinkLeft', 'eyeBlinkRight'), min: 0.5 },
  { id: 'squint', label: 'Przymrużenie oczu', say: 'Przymruż oczy.', score: (b) => avg(b, 'eyeSquintLeft', 'eyeSquintRight') + 0.3 * avg(b, 'eyeBlinkLeft', 'eyeBlinkRight') * (avg(b, 'eyeBlinkLeft', 'eyeBlinkRight') < 0.6 ? 1 : 0), min: 0.35 },
  { id: 'surprise', label: 'Zdziwienie', say: 'Zrób zdziwioną minę: brwi w górę, usta otwarte.', score: (b) => Math.min(b.jawOpen * 1.5, (b.browInnerUp || 0) * 1.4), min: 0.35 },
  { id: 'kiss', label: 'Usta w dzióbek', say: 'Złóż usta w dzióbek, jak do „u”.', score: (b) => Math.max(b.mouthPucker || 0, b.mouthFunnel || 0), min: 0.4 },
  { id: 'jaw_open', label: 'Szeroko otwarte usta', say: 'Otwórz szeroko usta, jak do „a”.', score: (b) => b.jawOpen || 0, min: 0.45 },
];
export const SPEECH_TEXT = 'Nazywam się Michał. Działam szybko i konkretnie. Dzisiaj zamykamy temat, a jutro idziemy dalej.';
export const SPEECH_MS = 8000;

let landmarker = null;
async function videoLandmarker() {
  if (landmarker) return landmarker;
  const vision = await import('@mediapipe/tasks-vision');
  const fileset = await vision.FilesetResolver.forVisionTasks(new URL('./mediapipe', document.baseURI).href.replace(/\/$/, ''));
  const opts = (delegate) => ({
    baseOptions: { modelAssetPath: new URL('./models/face_landmarker.task', document.baseURI).href, delegate },
    runningMode: 'VIDEO', numFaces: 1, outputFaceBlendshapes: true, outputFacialTransformationMatrixes: false,
  });
  try { landmarker = await vision.FaceLandmarker.createFromOptions(fileset, opts('GPU')); }
  catch { landmarker = await vision.FaceLandmarker.createFromOptions(fileset, opts('CPU')); }
  return landmarker;
}

export async function openCamera(video) {
  const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 960 } }, audio: false });
  video.srcObject = stream;
  video.muted = true; video.playsInline = true;
  await video.play();
  return stream;
}
export function closeCamera(stream) { stream?.getTracks().forEach((t) => t.stop()); }

let qc = null; // płótno analizy jakości tworzone przy pierwszym użyciu (moduł działa też poza przeglądarką — testy)
function quality(video) {
  qc ||= document.createElement('canvas');
  qc.width = 96; qc.height = 72;
  const x = qc.getContext('2d', { willReadFrequently: true });
  x.drawImage(video, 0, 0, 96, 72);
  const d = x.getImageData(0, 0, 96, 72).data;
  const g = new Float32Array(96 * 72);
  let sum = 0;
  for (let i = 0; i < g.length; i++) { g[i] = 0.299 * d[i * 4] + 0.587 * d[i * 4 + 1] + 0.114 * d[i * 4 + 2]; sum += g[i]; }
  const mean = sum / g.length;
  let lv = 0, n = 0;
  for (let y = 1; y < 71; y++) for (let xx = 1; xx < 95; xx++) {
    const i = y * 96 + xx;
    const l = 4 * g[i] - g[i - 1] - g[i + 1] - g[i - 96] - g[i + 96];
    lv += l * l; n++;
  }
  const sharp = lv / n;
  const ok = mean > 55 && mean < 215 && sharp > 25;
  return { brightness: Math.round(mean), sharpness: Math.round(sharp), ok, hint: mean <= 55 ? 'Za ciemno — stań przodem do światła.' : mean >= 215 ? 'Za jasno — odsuń się od mocnego światła.' : sharp <= 25 ? 'Obraz nieostry — trzymaj telefon stabilnie.' : '' };
}

function blendMap(r) {
  const out = {};
  for (const c of r.faceBlendshapes?.[0]?.categories || []) out[c.categoryName] = c.score;
  return out;
}

export function frameJpeg(video, maxW = 1024) {
  const w = Math.min(maxW, video.videoWidth), h = Math.round(video.videoHeight * (w / video.videoWidth));
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  c.getContext('2d').drawImage(video, 0, 0, w, h);
  return new Promise((res) => c.toBlob((b) => res(b), 'image/jpeg', 0.92));
}

/**
 * Prowadzi pełny skan. Callbacki: onStep({phase, step, label, say, progress}), onLive({quality, detected, score, pose}), speak(text)
 * Zwraca podsumowanie profilu albo rzuca wyjątek przy anulowaniu.
 */
// ---- Kontrola danych: ruch, ustawienie twarzy, kompletność (funkcje czyste — testowane jednostkowo) ----
export const EXPR_MIN_REL = 0.018;   // mina musi przesunąć punkty twarzy o ≥1,8% szerokości twarzy względem neutralnej
export const SPEECH_MIN_JAW = 0.08;  // zakres otwarcia żuchwy podczas czytania
export const STATIC_REL = 0.0008;    // mediana ruchu klatka-do-klatki poniżej = obraz nieruchomy (np. zdjęcie)
export const faceWidth = (P) => Math.hypot(P[234 * 3] - P[454 * 3], P[234 * 3 + 1] - P[454 * 3 + 1]) || 1;
export function relMagnitude(d, P) { let m = 0; for (let i = 0; i < Math.min(d.length, 468 * 3); i++) m = Math.max(m, Math.abs(d[i])); return m / faceWidth(P); }
export function frameMotion(P, prev) { if (!prev) return null; let s = 0; for (let i = 0; i < 468; i++) s += Math.hypot(P[i * 3] - prev[i * 3], P[i * 3 + 1] - prev[i * 3 + 1]); return s / 468 / faceWidth(P); }
export function median(xs) { const a = xs.filter((x) => x != null).sort((x, y) => x - y); return a.length ? a[Math.floor(a.length / 2)] : 0; }
/** Ustawienie twarzy w kadrze: za daleko / za blisko / poza środkiem. */
export function framingHint(P, W, H) {
  let minx = 1e9, maxx = -1e9, miny = 1e9, maxy = -1e9;
  for (let i = 0; i < 468; i++) { minx = Math.min(minx, P[i * 3]); maxx = Math.max(maxx, P[i * 3]); miny = Math.min(miny, P[i * 3 + 1]); maxy = Math.max(maxy, P[i * 3 + 1]); }
  const w = (maxx - minx) / W, cx = (minx + maxx) / 2 / W, cy = (miny + maxy) / 2 / H;
  if (w < 0.22) return 'Twarz za daleko — zbliż telefon.';
  if (w > 0.85) return 'Twarz za blisko — odsuń telefon.';
  if (Math.abs(cx - 0.5) > 0.2 || Math.abs(cy - 0.5) > 0.22) return 'Ustaw twarz na środku kadru.';
  return '';
}
/** Raport kompletności profilu. */
export function completeness(profile) {
  const g = Object.keys(profile.frames || {}), e = Object.keys(profile.expressions || {});
  return {
    geometry: g, missingGeometry: GEOMETRY_STEPS.map((x) => x.id).filter((x) => !g.includes(x)),
    expressions: e, missingExpressions: EXPRESSION_STEPS.map((x) => x.id).filter((x) => !e.includes(x)),
    speech: (profile.speech || []).length > 0, static: !!profile.static,
    complete: g.length === GEOMETRY_STEPS.length && e.length === EXPRESSION_STEPS.length && (profile.speech || []).length > 0 && !profile.static,
  };
}
export const RESCANNABLE = () => [...GEOMETRY_STEPS.filter((x) => !['front', 'neutral'].includes(x.id)).map((x) => ({ id: x.id, label: x.say })), ...EXPRESSION_STEPS.map((x) => ({ id: x.id, label: x.label })), { id: 'speech', label: 'Mowa (ruch ust)' }];

export async function runScan(video, { onStep, onLive, speak, signal, skip, only = null, base: baseProfile = null }) {
  const want = (id) => !only || only.includes(id);
  if (only && !baseProfile) throw new Error('Ponowny skan wybranych elementów wymaga istniejącego profilu.');
  const lm = await videoLandmarker();
  const W = video.videoWidth, H = video.videoHeight;
  let lastTs = -1, prevP = null; const motions = []; const rejected = {};
  const sample = () => {
    const ts = Math.max(lastTs + 1, Math.round(performance.now()));
    lastTs = ts;
    const r = lm.detectForVideo(video, ts);
    const q = quality(video);
    const pts = r.faceLandmarks?.[0];
    if (!pts) return { detected: false, quality: q };
    const P = toPixels(pts, W, H);
    const bs = blendMap(r);
    const fh = framingHint(P, W, H);
    const qf = fh && q.ok ? { ...q, ok: false, hint: fh } : q;
    const mv = frameMotion(P, prevP); prevP = P; if (mv != null) motions.push(mv);
    return { detected: true, quality: qf, P, bs, pose: poseProxy(P), smile: avg(bs, 'mouthSmileLeft', 'mouthSmileRight') };
  };
  const tick = () => new Promise((res) => (video.requestVideoFrameCallback ? video.requestVideoFrameCallback(() => res()) : setTimeout(res, 33)));
  const aborted = () => signal?.aborted;

  const geometry = {};
  let base = null; const side = { left: 1, up: 1 };
  const total = GEOMETRY_STEPS.length + EXPRESSION_STEPS.length + 1;
  let k = 0;

  // ---- 1. Geometria ----
  if (only && baseProfile) base = poseProxy(Float32Array.from(baseProfile.neutral));
  for (const step of GEOMETRY_STEPS) {
    if (!want(step.id)) continue;
    k++;
    onStep({ phase: 'Geometria twarzy', step: step.id, label: step.say, progress: k / total });
    await speak(step.say);
    let since = 0;
    for (;;) {
      if (aborted()) throw new Error('Skan przerwany.');
      if (skip?.current === step.id) { skip.current = null; break; }
      await tick();
      const s = sample();
      onLive({ ...s, target: step.id });
      if (!s.detected) { since = 0; continue; }
      if (!base && step.id === 'front' && step.check(s)) base = { ...s.pose };
      const ok = base ? step.check(s, base, side) : false;
      if (ok) {
        if (!since) since = performance.now();
        if (performance.now() - since > step.hold) {
          if (step.id === 'left') side.left = Math.sign(s.pose.yaw - base.yaw);
          if (step.id === 'up') side.up = Math.sign(s.pose.pitch - base.pitch);
          const jpeg = await frameJpeg(video);
          const m = await store.putMedia({ kind: 'scan-frame', step: step.id, w: W, h: H, landmarks: Array.from(s.P), quality: s.quality }, await jpeg.arrayBuffer());
          geometry[step.id] = { mediaId: m.id, P: s.P };
          break;
        }
      } else since = 0;
    }
  }
  const neutral = baseProfile && only ? Float32Array.from(baseProfile.neutral) : (geometry.neutral?.P || geometry.front?.P);
  if (!neutral) throw new Error('Nie udało się uchwycić neutralnej twarzy — popraw światło i ustawienie twarzy.');

  // ---- 2. Mimika ----
  const expressions = {};
  for (const ex of EXPRESSION_STEPS) {
    if (!want(ex.id)) continue;
    k++;
    onStep({ phase: 'Twoja mimika', step: ex.id, label: ex.say, progress: k / total });
    await speak(ex.say);
    let best = null; let started = 0; const series = [];
    const t0 = performance.now();
    for (;;) {
      if (aborted()) throw new Error('Skan przerwany.');
      if (skip?.current === ex.id) { skip.current = null; break; }
      await tick();
      const s = sample();
      if (!s.detected) { onLive({ ...s, target: ex.id }); continue; }
      const sc = ex.score(s.bs);
      onLive({ ...s, target: ex.id, score: sc, min: ex.min });
      if (sc >= ex.min && !started) started = performance.now();
      if (started) {
        series.push({ t: Math.round(performance.now() - started), sc: +sc.toFixed(3) });
        if (!best || sc > best.sc) best = { sc, P: s.P, bs: s.bs };
        if (performance.now() - started > 2200) break;
      }
      if (!started && performance.now() - t0 > 15000) break; // nie udało się — można powtórzyć później
    }
    if (!best) rejected[ex.id] = 'nie wykryto miny w 15 s';
    if (best) {
      const { aligned } = alignTo(neutral, best.P);
      const d = delta(aligned, neutral);
      const rel = relMagnitude(d, neutral);
      if (rel < EXPR_MIN_REL) { rejected[ex.id] = `brak ruchu twarzy (${(rel * 100).toFixed(1)}% < ${(EXPR_MIN_REL * 100).toFixed(1)}%)`; continue; }
      const asym = {
        smile: (best.bs.mouthSmileLeft || 0) / ((best.bs.mouthSmileRight || 0) + 1e-3),
        brow: ((best.bs.browOuterUpLeft || 0) + (best.bs.browDownLeft || 0)) / ((best.bs.browOuterUpRight || 0) + (best.bs.browDownRight || 0) + 1e-3),
        eye: (best.bs.eyeBlinkLeft || 0) / ((best.bs.eyeBlinkRight || 0) + 1e-3),
      };
      expressions[ex.id] = { label: ex.label, peak: +best.sc.toFixed(3), delta: quantize(d), magnitude: +maxAbs(d).toFixed(2), asym, series, blendshapes: Object.fromEntries(Object.entries(best.bs).filter(([, v]) => v > 0.05).map(([kk, v]) => [kk, +v.toFixed(3)])) };
    }
  }

  // ---- 3. Mowa: Twój sposób poruszania ustami ----
  const speech = [];
  if (want('speech')) {
  k++;
  onStep({ phase: 'Twoja mowa', step: 'speech', label: `Przeczytaj na głos: „${SPEECH_TEXT}”`, progress: k / total });
  await speak('Teraz przeczytaj na głos zdanie z ekranu, swoim normalnym tempem.');
  const tS = performance.now();
  let lastKeep = 0;
  while (performance.now() - tS < SPEECH_MS) {
    if (aborted()) throw new Error('Skan przerwany.');
    await tick();
    const s = sample();
    onLive({ ...s, target: 'speech', score: (performance.now() - tS) / SPEECH_MS, min: 1 });
    if (!s.detected) continue;
    const now = performance.now();
    if (now - lastKeep < 66) continue; // ~15 kl./s
    lastKeep = now;
    const { aligned } = alignTo(neutral, s.P);
    const d = delta(aligned, neutral);
    // tylko dolna część twarzy (usta, żuchwa, policzki) — reszta to szum
    speech.push({ t: Math.round(now - tS), d: quantize(d), jaw: +(s.bs.jawOpen || 0).toFixed(3) });
  }
  const jaws = speech.map((x) => x.jaw);
  if (jaws.length && Math.max(...jaws) - Math.min(...jaws) < SPEECH_MIN_JAW) { rejected.speech = 'usta się nie poruszały'; speech.length = 0; }
  }

  const isStatic = !Object.keys(expressions).length && median(motions) < STATIC_REL && motions.length > 20;
  const newFrames = Object.fromEntries(Object.entries(geometry).map(([kk, v]) => [kk, v.mediaId]));
  const profile = baseProfile && only ? {
    ...baseProfile, version: 2, updated_at: new Date().toISOString(),
    frames: { ...(baseProfile.frames || {}), ...newFrames },
    expressions: { ...(baseProfile.expressions || {}), ...expressions },
    speech: want('speech') && speech.length ? speech : baseProfile.speech, static: false,
  } : {
    version: 2, created_at: new Date().toISOString(), w: W, h: H,
    neutral: Array.from(neutral), neutralFrame: geometry.neutral?.mediaId || geometry.front?.mediaId,
    frames: newFrames, expressions, speech, static: isStatic,
  };
  profile.rejected = rejected; profile.motionMedian = +median(motions).toFixed(5);
  const bytes = new TextEncoder().encode(JSON.stringify(profile));
  if (profile.static && latestProfileMeta()?.expressions?.length) {
    await store.logEvent('identity.scan_static_rejected', { motion: profile.motionMedian });
    return { id: null, expressions: 0, of: EXPRESSION_STEPS.length, speech: 0, summary: [], completeness: completeness(profile), rejected, static: true, kept: true };
  }
  for (const old of store.all('media').filter((m) => m.kind === 'mimicry-profile')) await store.del('media', old.id);
  const saved = await store.putMedia({ kind: 'mimicry-profile', expressions: Object.keys(expressions), speechFrames: speech.length, neutralFrame: profile.neutralFrame }, bytes.buffer);
  await store.logEvent('identity.scan_completed', { expressions: Object.keys(profile.expressions).length, speech: (profile.speech || []).length, static: !!profile.static, partial: !!only });
  const comp = completeness(profile);
  return { id: saved.id, expressions: comp.expressions.length, of: EXPRESSION_STEPS.length, speech: profile.speech?.length || 0, summary: Object.values(profile.expressions).map((e) => ({ label: e.label, peak: e.peak, asym: e.asym, magnitude: e.magnitude })), completeness: comp, rejected, static: isStatic && !only, partial: !!only };
}

export function latestProfileMeta() { return store.all('media').filter((m) => m.kind === 'mimicry-profile').sort((a, b) => b.created_at.localeCompare(a.created_at))[0] || null; }
export async function loadProfile() {
  const meta = latestProfileMeta();
  if (!meta) return null;
  const bytes = await store.readMedia(meta.id);
  return JSON.parse(new TextDecoder().decode(bytes));
}

// ---- Lustro na żywo: śledzenie twarzy klatka po klatce ----
export async function liveTracker(video, onFrame, { neutral } = {}) {
  const lm = await videoLandmarker();
  const W = video.videoWidth, H = video.videoHeight;
  let run = true, lastTs = -1;
  const loop = () => {
    if (!run) return;
    const ts = Math.max(lastTs + 1, Math.round(performance.now())); lastTs = ts;
    const r = lm.detectForVideo(video, ts);
    const pts = r.faceLandmarks?.[0];
    if (pts) {
      const P = toPixels(pts, W, H);
      if (neutral) { const a = alignTo(neutral, P); onFrame({ P, aligned: a.aligned, yaw: a.yaw, pitch: a.pitch, roll: a.roll, bs: blendMap(r) }); }
      else onFrame({ P, bs: blendMap(r) });
    }
    video.requestVideoFrameCallback ? video.requestVideoFrameCallback(loop) : setTimeout(loop, 33);
  };
  loop();
  return () => { run = false; };
}

// ---------- tracker zachowania: ruch głowy, spojrzenie, mruganie, dłonie (rc.5) ----------
let handLm = null;
export async function handLandmarker() {
  if (handLm) return handLm;
  const vision = await import('@mediapipe/tasks-vision');
  const fileset = await vision.FilesetResolver.forVisionTasks(new URL('./mediapipe', document.baseURI).href.replace(/\/$/, ''));
  const opts = (delegate) => ({ baseOptions: { modelAssetPath: new URL('./models/hand_landmarker.task', document.baseURI).href, delegate }, runningMode: 'VIDEO', numHands: 2 });
  try { handLm = await vision.HandLandmarker.createFromOptions(fileset, opts('GPU')); } catch { handLm = await vision.HandLandmarker.createFromOptions(fileset, opts('CPU')); }
  return handLm;
}
/** Klatki do analizy zachowania: onFrame({ t, P (478 pkt w pikselach) | null, hands: [[{x,y}…21]], faceW (0–1) }). */
export async function behaviorTracker(video, onFrame, { hands = false } = {}) {
  const lm = await videoLandmarker(); const hl = hands ? await handLandmarker() : null;
  const W = video.videoWidth, H = video.videoHeight; let run = true, lastTs = -1, n = 0, faceW = 0.3;
  const loop = () => {
    if (!run) return;
    const ts = Math.max(lastTs + 1, Math.round(performance.now())); lastTs = ts;
    let P = null;
    if (!hl || n % 2 === 0) { const r = lm.detectForVideo(video, ts); const pts = r.faceLandmarks?.[0]; if (pts) { P = new Float32Array(pts.length * 3); for (let i = 0; i < pts.length; i++) { P[i * 3] = pts[i].x * W; P[i * 3 + 1] = pts[i].y * H; P[i * 3 + 2] = pts[i].z * W; } faceW = Math.hypot(pts[234].x - pts[454].x, pts[234].y - pts[454].y) || faceW; } }
    const hs = hl ? (hl.detectForVideo(video, ts).landmarks || []).map((h) => h.map((p) => ({ x: p.x, y: p.y }))) : [];
    n++; onFrame({ t: ts, P, hands: hs, faceW });
    video.requestVideoFrameCallback ? video.requestVideoFrameCallback(loop) : setTimeout(loop, 40);
  };
  loop();
  return () => { run = false; };
}
