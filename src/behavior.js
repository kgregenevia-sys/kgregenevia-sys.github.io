// ALTER — analiza zachowania właściciela: głos (wysokość, intonacja, tempo, pauzy), ruch głowy, spojrzenie,
// mruganie, gesty rąk. Czyste funkcje (bez kamery/mikrofonu) — testowalne na sygnałach syntetycznych.
// Wyniki trafiają do kolekcji 'profiles' i (po Twojej akceptacji) sterują: tempem i stylem Twojego głosu,
// ruchem i mruganiem postaci, długością wypowiedzi wideo i opisem stylu w poleceniach dla modelu.
import * as store from './store.js';

const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const pct = (xs, p) => { const a = xs.filter(Number.isFinite).sort((x, y) => x - y); if (!a.length) return NaN; const i = clamp((a.length - 1) * p, 0, a.length - 1); const lo = Math.floor(i), hi = Math.ceil(i); return a[lo] + (a[hi] - a[lo]) * (i - lo); };
const mean = (xs) => (xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : NaN);
const std = (xs) => { if (xs.length < 2) return 0; const m = mean(xs); return Math.sqrt(mean(xs.map((x) => (x - m) ** 2))); };
const st = (f, ref) => 12 * Math.log2(f / ref);
const r1 = (x, d = 1) => (Number.isFinite(x) ? Math.round(x * 10 ** d) / 10 ** d : null);

// ---------------- GŁOS ----------------
/** Wysokość tonu (YIN uproszczony) dla jednej ramki. Zwraca Hz albo 0 (bezdźwięczne). */
export function pitchYin(frame, sr, { fmin = 70, fmax = 400, thr = 0.15 } = {}) {
  const maxTau = Math.min(Math.floor(sr / fmin), frame.length >> 1), minTau = Math.max(2, Math.floor(sr / fmax));
  const d = new Float32Array(maxTau + 1);
  for (let tau = 1; tau <= maxTau; tau++) { let s = 0; for (let i = 0; i + tau < frame.length; i++) { const x = frame[i] - frame[i + tau]; s += x * x; } d[tau] = s; }
  let run = 0; const c = new Float32Array(maxTau + 1); c[0] = 1;
  for (let tau = 1; tau <= maxTau; tau++) { run += d[tau]; c[tau] = run ? (d[tau] * tau) / run : 1; }
  for (let tau = minTau; tau <= maxTau; tau++) {
    if (c[tau] < thr) { while (tau + 1 <= maxTau && c[tau + 1] < c[tau]) tau++; const a = c[tau - 1], b = c[tau], g = c[tau + 1] ?? b; const den = a + g - 2 * b; const t = den ? tau + (a - g) / (2 * den) : tau; return sr / t; }
  }
  return 0;
}

/**
 * Analiza nagrania mowy. pcm: Float32Array (mono), sr: częstotliwość próbkowania. text: czytany tekst (opcjonalnie → słowa/min).
 * Zwraca metryki + ocenę jakości (problemy do poprawy i powtórzenia kroku).
 */
export function analyzeVoice(pcm, sr, { text = '' } = {}) {
  const hop = Math.round(sr * 0.01), win = Math.round(sr * 0.04); const frames = [];
  let peak = 0; for (let i = 0; i < pcm.length; i++) peak = Math.max(peak, Math.abs(pcm[i]));
  let clip = 0; for (let i = 0; i < pcm.length; i++) if (Math.abs(pcm[i]) > 0.985) clip++;
  for (let i = 0; i + win <= pcm.length; i += hop) {
    const f = pcm.subarray(i, i + win); let e = 0; for (const v of f) e += v * v; frames.push({ t: i / sr, rms: Math.sqrt(e / win), f0: 0 });
  }
  const rmsAll = frames.map((f) => f.rms); const noise = pct(rmsAll, 0.1) || 1e-6; const speechThr = Math.max(noise * 3.2, 0.008);
  for (const f of frames) if (f.rms > speechThr) f.f0 = pitchYin(pcm.subarray(Math.round(f.t * sr), Math.round(f.t * sr) + win), sr);
  const voiced = frames.filter((f) => f.f0 > 0); const f0s = voiced.map((f) => f.f0);
  const f0Med = pct(f0s, 0.5);
  const semis = f0s.map((f) => st(f, f0Med || 100));
  // pauzy: ≥ 250 ms ciszy między fragmentami mowy
  const speech = frames.map((f) => f.rms > speechThr); let pauses = 0, pauseMs = 0, run = 0, started = false, lastSpeech = 0, firstSpeech = null;
  speech.forEach((s, i) => { if (s) { if (firstSpeech == null) firstSpeech = i; if (started && run * 10 >= 250) { pauses++; pauseMs += run * 10; } run = 0; started = true; lastSpeech = i; } else if (started) run++; });
  const spanS = firstSpeech == null ? 0 : (lastSpeech - firstSpeech + 1) * 0.01;
  // sylaby: maksima wygładzonej energii w odcinkach mowy (≥ 2 dB ponad sąsiednie minima, odstęp ≥ 90 ms)
  const db = frames.map((f) => 20 * Math.log10(f.rms + 1e-9)); const sm = db.map((_, i) => mean(db.slice(Math.max(0, i - 2), i + 3)));
  const peaks = []; for (let i = 2; i < sm.length - 2; i++) {
    if (!speech[i] || !(sm[i] >= sm[i - 1] && sm[i] > sm[i + 1])) continue;
    let l = i, r = i; while (l > 0 && sm[l - 1] <= sm[l] && i - l < 25) l--; while (r < sm.length - 1 && sm[r + 1] <= sm[r] && r - i < 25) r++;
    if (sm[i] - Math.max(sm[l], sm[r]) >= 2 && (!peaks.length || i - peaks.at(-1) >= 9)) peaks.push(i);
  }
  const speakS = Math.max(0.001, spanS - pauseMs / 1000);
  const words = String(text).trim() ? String(text).trim().split(/\s+/).length : 0;
  const m = {
    duration_s: r1(pcm.length / sr, 2), speech_s: r1(speakS, 2), f0_median_hz: r1(f0Med), f0_p10_hz: r1(pct(f0s, 0.1)), f0_p90_hz: r1(pct(f0s, 0.9)),
    range_st: r1(pct(semis, 0.9) - pct(semis, 0.1)), intonation_st: r1(std(semis), 2), syllables_per_s: r1(peaks.length / speakS, 2),
    words_per_min: words && spanS ? Math.round(words / (spanS / 60)) : null, pauses_per_min: r1(spanS ? pauses / (spanS / 60) : 0), pause_ratio: r1(spanS ? pauseMs / 1000 / spanS : 0, 2),
    loudness_dbfs: r1(20 * Math.log10(mean(frames.filter((f, i) => speech[i]).map((f) => f.rms)) || 1e-9)), snr_db: r1(20 * Math.log10((pct(rmsAll, 0.9) || 1e-6) / noise)),
    voiced_ratio: r1(voiced.length / Math.max(1, speech.filter(Boolean).length), 2), clipping: r1(clip / pcm.length, 4),
  };
  const issues = [];
  if (m.speech_s < 4) issues.push('Za krótkie nagranie mowy — mów co najmniej 5 sekund.');
  if (peak < 0.05 || m.loudness_dbfs < -42) issues.push('Za cicho — mów bliżej telefonu.');
  if (m.clipping > 0.001) issues.push('Przesterowanie — odsuń telefon albo mów ciszej.');
  if (m.snr_db < 12) issues.push('Za dużo szumu w tle — przejdź w cichsze miejsce.');
  if (f0s.length < 50) issues.push('Za mało dźwięcznej mowy — przeczytaj tekst pełnym głosem.');
  return { metrics: m, quality: { ok: !issues.length, score: Math.max(0, 100 - issues.length * 30), issues } };
}

/** Jak profil głosu steruje syntezą: tempo dla serwera głosu (speed) i styl. */
export function voiceSettings(metrics) {
  if (!metrics) return null;
  const sps = metrics.syllables_per_s || 4.5; // typowo 4–6 sylab/s
  const speed = r1(clamp(sps / 4.8, 0.85, 1.2), 2);
  const style = metrics.intonation_st >= 3 ? 'dynamiczny' : metrics.intonation_st <= 1.6 ? 'spokojny' : 'naturalny';
  const wordsPer60s = Math.round(clamp((metrics.words_per_min || sps * 60 / 1.9), 100, 190));
  return { speed, style, wordsPer60s, rate: r1(clamp(speed, 0.8, 1.25), 2) };
}

// ---------------- RUCH GŁOWY, SPOJRZENIE, MRUGANIE ----------------
const P = (L, i) => [L[i * 3], L[i * 3 + 1]];
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
/** Spojrzenie z 478 punktów (tęczówki 468/473): przesunięcie środka tęczówki względem środka oka, w szerokościach oka. */
export function gazeFrom(L) {
  if (!L || L.length < 478 * 3) return null;
  const eye = (iris, a, b, top, bot) => { const c = P(L, iris), A = P(L, a), B = P(L, b), w = dist(A, B) || 1, T = P(L, top), D = P(L, bot); return [((c[0] - (A[0] + B[0]) / 2) / w), ((c[1] - (T[1] + D[1]) / 2) / w)]; };
  const r = eye(468, 33, 133, 159, 145), l = eye(473, 362, 263, 386, 374);
  return { x: (r[0] + l[0]) / 2, y: (r[1] + l[1]) / 2 };
}
/** Otwarcie oczu (EAR) — do liczenia mrugnięć. */
export function eyeOpenness(L) {
  if (!L || L.length < 468 * 3) return null;
  const e = (a, b, t, d) => dist(P(L, t), P(L, d)) / (dist(P(L, a), P(L, b)) || 1);
  return (e(33, 133, 159, 145) + e(362, 263, 386, 374)) / 2;
}
/**
 * frames: [{t (ms), yaw, pitch, roll (rad), gaze:{x,y}|null, ear|null}] z ~15–30 kl./s podczas swobodnej mowy.
 */
export function analyzeMotion(frames) {
  const fr = frames.filter((f) => Number.isFinite(f.yaw) && Number.isFinite(f.pitch)); const dur = frames.length > 1 ? (frames.at(-1).t - frames[0].t) / 1000 : 0;
  const fps = dur ? frames.length / dur : 0; const faceRatio = frames.length ? fr.length / frames.length : 0;
  const yaw = fr.map((f) => f.yaw), pitch = fr.map((f) => f.pitch), roll = fr.map((f) => f.roll || 0);
  // kiwnięcia: wahnięcia pitch (wygładzone) o amplitudzie ≥ 0,035 rad (~2°)
  // zygzak z histerezą: kiwnięcie = potwierdzone minimum (ruch w dół i z powrotem w górę o ≥ 0,035 rad)
  const sp = pitch.map((_, i) => mean(pitch.slice(Math.max(0, i - 2), i + 3))); let nods = 0, trend = 0, ext = sp[0];
  for (const v of sp) {
    if (trend >= 0) { if (v > ext) ext = v; else if (ext - v >= 0.035) { trend = -1; ext = v; } }
    else if (v < ext) ext = v; else if (v - ext >= 0.035) { trend = 1; ext = v; nods++; }
  }
  const g = fr.filter((f) => f.gaze); const onCam = g.filter((f) => Math.abs(f.gaze.x) < 0.09 && Math.abs(f.gaze.y) < 0.12).length;
  let shifts = 0; for (let i = 1; i < g.length; i++) if (Math.hypot(g[i].gaze.x - g[i - 1].gaze.x, g[i].gaze.y - g[i - 1].gaze.y) > 0.06) shifts++;
  const ears = fr.filter((f) => Number.isFinite(f.ear)).map((f) => f.ear); const open = pct(ears, 0.7); let blinks = 0, closed = false;
  for (const e of ears) { if (!closed && e < open * 0.55) { blinks++; closed = true; } else if (closed && e > open * 0.8) closed = false; }
  const m = {
    duration_s: r1(dur), frames: fr.length, yaw_std_deg: r1(std(yaw) * 57.3), pitch_std_deg: r1(std(pitch) * 57.3), roll_std_deg: r1(std(roll) * 57.3),
    nods_per_min: r1(dur ? nods / (dur / 60) : 0), gaze_at_camera: g.length ? r1(onCam / g.length, 2) : null, gaze_shifts_per_min: g.length && dur ? r1(shifts / (dur / 60)) : null,
    // mrugnięcie trwa 100–150 ms — wiarygodny pomiar dopiero od ~10 kl./s
    blinks_per_min: ears.length > 30 && dur && fps >= 10 ? r1(blinks / (dur / 60)) : null,
    fps: r1(fps), face_ratio: r1(faceRatio, 2),
  };
  const issues = []; const notes = [];
  if (dur < 10) issues.push('Za krótko — mów swobodnie przez co najmniej 15 sekund.');
  if (fps < 5) issues.push(`Za mało klatek (${r1(fps)} kl./s) — urządzenie nie nadąża; zamknij inne aplikacje i powtórz.`);
  else if (fps < 10) notes.push(`Pomiar mrugania pominięty: ${r1(fps)} kl./s (potrzeba ≥10).`);
  if (faceRatio < 0.7) issues.push('Twarz często znikała z kadru — ustaw telefon stabilnie, twarz w owalu.');
  if (!g.length) issues.push('Nie widać tęczówek — więcej światła z przodu, zdejmij okulary przeciwsłoneczne.');
  return { metrics: m, quality: { ok: !issues.length, score: Math.max(0, 100 - issues.length * 30 - notes.length * 10), issues, notes } };
}
/** Jak profil ruchu steruje postacią (amplitudy w radianach, okresy w sekundach). */
export function motionSettings(m) {
  if (!m) return null;
  return {
    nodAmp: r1(clamp((m.pitch_std_deg || 2) / 57.3 * 0.9, 0.01, 0.06), 3), nodPeriod: r1(clamp(m.nods_per_min ? 60 / m.nods_per_min / 2 : 1.7, 0.8, 3), 2),
    yawAmp: r1(clamp((m.yaw_std_deg || 6) / 57.3 * 1.6, 0.05, 0.3), 3), pitchAmp: r1(clamp((m.pitch_std_deg || 2) / 57.3 * 1.2, 0.02, 0.08), 3),
    blinkEveryMs: Math.round(clamp(m.blinks_per_min ? 60000 / m.blinks_per_min : 3600, 1500, 8000)), gazeAway: m.gaze_at_camera != null ? r1(clamp(1 - m.gaze_at_camera, 0.05, 0.6), 2) : 0.25,
  };
}

// ---------------- GESTY ----------------
/** frames: [{t (ms), hands: [ [21×{x,y}] ], faceW: szerokość twarzy w tych samych jednostkach }] */
export function analyzeHands(frames) {
  const dur = frames.length > 1 ? (frames.at(-1).t - frames[0].t) / 1000 : 0;
  const vis = frames.filter((f) => f.hands?.length); let travel = 0, events = 0, moving = false, prev = null; const sides = { l: 0, r: 0 };
  for (const f of frames) {
    const w = f.hands?.[0]?.[0]; const fw = f.faceW || 0.25;
    if (w && prev) { const d = Math.hypot(w.x - prev.x, w.y - prev.y) / fw; travel += d; if (!moving && d > 0.06) { events++; moving = true; } else if (moving && d < 0.02) moving = false; }
    prev = w || null; for (const h of f.hands || []) sides[(h[0]?.x ?? 0.5) < 0.5 ? 'r' : 'l']++;
  }
  const m = { duration_s: r1(dur), hands_visible: r1(frames.length ? vis.length / frames.length : 0, 2), gestures_per_min: r1(dur ? events / (dur / 60) : 0), activity: r1(dur ? travel / dur : 0, 2), dominant: sides.l > sides.r * 1.5 ? 'lewa' : sides.r > sides.l * 1.5 ? 'prawa' : 'obie' };
  const issues = [];
  if (dur < 10) issues.push('Za krótko — mów i gestykuluj naturalnie przez co najmniej 15 sekund.');
  if (m.hands_visible < 0.15) issues.push('Dłonie rzadko w kadrze — odsuń telefon, żeby było widać dłonie przy twarzy.');
  return { metrics: m, quality: { ok: !issues.length, score: Math.max(0, 100 - issues.length * 30), issues } };
}

// ---------------- PROFILE ----------------
export const KINDS = {
  glos: { label: 'Głos: wysokość, intonacja, tempo, pauzy', icon: '🎙️' }, ruch: { label: 'Ruch głowy, spojrzenie, mruganie', icon: '🙂' }, gesty: { label: 'Gesty rąk', icon: '👋' },
  osobowosc: { label: 'Osobowość', icon: '🧭' }, komunikacja: { label: 'Styl komunikacji', icon: '💬' }, decyzje: { label: 'Podejmowanie decyzji', icon: '⚖️' }, negocjacje: { label: 'Styl negocjacji', icon: '🤝' }, wartosci: { label: 'Wartości', icon: '💎' },
};
export const profiles = (kind) => store.all('profiles').filter((p) => !kind || p.kind === kind).sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
export const current = (kind) => profiles(kind).find((p) => p.status === 'zatwierdzony') || null;
/** Zapis wyniku skanera — wersja z historią; do użycia dopiero po Twojej akceptacji. */
export async function saveScan(kind, result, extra = {}) {
  const prev = profiles(kind)[0];
  const p = await store.put('profiles', { kind, v: (prev?.v || 0) + 1, status: 'do_zatwierdzenia', metrics: result.metrics, quality: result.quality, summary: describe(kind, result.metrics), ...extra });
  await store.logEvent('profile.scanned', { kind, v: p.v, ok: result.quality.ok });
  return p;
}
export async function approve(id) {
  const p = store.get('profiles', id); if (!p) throw new Error('Brak profilu.');
  if (p.quality && p.quality.ok === false) throw Object.assign(new Error('Ten pomiar ma problemy z jakością — powtórz krok, zanim go zatwierdzisz.'), { code: 'QUALITY' });
  for (const o of profiles(p.kind)) if (o.status === 'zatwierdzony' && o.id !== id) await store.put('profiles', { ...o, status: 'archiwalny' });
  const a = await store.put('profiles', { ...p, status: 'zatwierdzony', approved_at: new Date().toISOString() });
  await store.logEvent('profile.approved', { kind: p.kind, v: p.v }); return a;
}
export async function reject(id) { const p = store.get('profiles', id); if (p) await store.put('profiles', { ...p, status: 'odrzucony' }); }
export function describe(kind, m) {
  if (!m) return '';
  if (kind === 'glos') { const s = voiceSettings(m); return `Głos: średnio ${Math.round(m.f0_median_hz || 0)} Hz, rozpiętość ${m.range_st} półtonów, intonacja ${m.intonation_st >= 3 ? 'żywa' : m.intonation_st <= 1.6 ? 'spokojna' : 'umiarkowana'}, tempo ${m.syllables_per_s} sylab/s${m.words_per_min ? ` (~${m.words_per_min} słów/min)` : ''}, ${m.pauses_per_min} pauz/min. Synteza: tempo ×${s.speed}, styl „${s.style}”.`; }
  if (kind === 'ruch') return `Głowa: kiwnięcia ${m.nods_per_min}/min, obroty ±${m.yaw_std_deg}°, pochylenia ±${m.pitch_std_deg}°; spojrzenie w kamerę ${m.gaze_at_camera != null ? `${Math.round(m.gaze_at_camera * 100)}%` : '—'}; mrugnięcia ${m.blinks_per_min != null ? `${m.blinks_per_min}/min` : 'nie zmierzono'}${m.fps ? ` · ${m.fps} kl./s` : ''}.`;
  if (kind === 'gesty') return `Gesty: ${m.gestures_per_min}/min, dłonie w kadrze ${Math.round(m.hands_visible * 100)}%, aktywność ${m.activity}, dominująca: ${m.dominant}.`;
  return '';
}
/** Profil do poleceń dla modelu: tylko ZATWIERDZONE pozycje (styl, wartości, decyzje, negocjacje, tempo mowy). */
export function promptProfile(kinds = ['osobowosc', 'komunikacja', 'decyzje', 'negocjacje', 'wartosci', 'glos']) {
  return kinds.map((k) => current(k)).filter(Boolean).map((p) => `- ${KINDS[p.kind]?.label}: ${p.summary}`).join('\n');
}
/** Ustawienia dla postaci i głosu z zatwierdzonych profili (null = domyślne). */
export const liveSettings = () => ({ voice: voiceSettings(current('glos')?.metrics), motion: motionSettings(current('ruch')?.metrics) });

// ---------------- WIERNOŚĆ GŁOSU (klon vs Ty) ----------------
/** Porównanie pomiaru klonu z Twoim profilem: różnice per cecha, ocena 0–100 i korekta tempa. */
export function compareVoice(owner, clone) {
  if (!owner || !clone) return null;
  const f0 = Math.abs(clone.f0_median_hz - owner.f0_median_hz) / owner.f0_median_hz;
  const tempo = clone.syllables_per_s / owner.syllables_per_s;
  const inton = Math.abs(clone.intonation_st - owner.intonation_st);
  const pause = Math.abs((clone.pauses_per_min || 0) - (owner.pauses_per_min || 0));
  const parts = { wysokosc: Math.max(0, 100 - f0 * 400), tempo: Math.max(0, 100 - Math.abs(1 - tempo) * 250), intonacja: Math.max(0, 100 - inton * 25), pauzy: Math.max(0, 100 - pause * 3) };
  const score = Math.round(parts.wysokosc * 0.35 + parts.tempo * 0.3 + parts.intonacja * 0.25 + parts.pauzy * 0.1);
  const fixes = [];
  if (Math.abs(1 - tempo) > 0.06) fixes.push({ area: 'tempo', text: `Klon mówi ${tempo < 1 ? 'wolniej' : 'szybciej'} o ${Math.round(Math.abs(1 - tempo) * 100)}% — korekta tempa ×${(1 / tempo).toFixed(2)}.`, speedFactor: Math.round((1 / tempo) * 100) / 100 });
  if (f0 > 0.06) fixes.push({ area: 'wysokosc', text: `Wysokość głosu różni się o ${Math.round(f0 * 100)}% — dodaj dłuższe, czyste próbki głosu (korekty wysokości nie robimy sztucznie).` });
  if (inton > 1) fixes.push({ area: 'intonacja', text: `Intonacja klonu ${clone.intonation_st < owner.intonation_st ? 'bardziej płaska' : 'żywsza'} niż Twoja — styl „${clone.intonation_st < owner.intonation_st ? 'dynamiczny' : 'spokojny'}”.`, style: clone.intonation_st < owner.intonation_st ? 'dynamiczny' : 'spokojny' });
  return { score, parts: Object.fromEntries(Object.entries(parts).map(([k, v]) => [k, Math.round(v)])), diffs: { f0_pct: Math.round(f0 * 1000) / 10, tempo_ratio: Math.round(tempo * 100) / 100, intonation_st: Math.round(inton * 100) / 100, pauses_per_min: Math.round(pause * 10) / 10 }, fixes };
}
/** Zapis pomiaru wierności (historia) i — za Twoją zgodą — korekty tempa. */
export async function saveFidelity(area, cmp, { apply = false } = {}) {
  const rec = await store.put('profiles', { kind: `wiernosc_${area}`, status: 'pomiar', score: cmp.score, parts: cmp.parts, diffs: cmp.diffs, fixes: cmp.fixes, applied: apply });
  if (apply && area === 'glos') { const f = cmp.fixes.find((x) => x.speedFactor); if (f) await store.setSetting('voiceCorrection', { speedFactor: Math.round((voiceCorrection() || 1) * f.speedFactor * 100) / 100, at: new Date().toISOString(), from: rec.id }); }
  await store.logEvent('fidelity.measured', { area, score: cmp.score, applied: apply });
  return rec;
}
export const voiceCorrection = () => store.get('settings', 'voiceCorrection')?.value?.speedFactor || null;
export const fidelityHistory = (area) => profiles(`wiernosc_${area}`);
