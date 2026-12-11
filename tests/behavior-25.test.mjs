// Analiza zachowania na sygnałach syntetycznych o ZNANYCH parametrach (wysokość, intonacja, sylaby, pauzy, kiwnięcia, mrugnięcia, gesty).
import 'fake-indexeddb/auto';
import { test } from 'node:test';
import assert from 'node:assert/strict';
globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} };
const store = await import('../src/store.js');
const bh = await import('../src/behavior.js');
await store.init(); await store.setupPin('2468');

const SR = 16000;
/** „Mowa”: ton harmoniczny f0 (z wahaniem ±depth półtonów), modulowany sylabami (syl/s), z pauzami. */
function speech({ f0 = 120, depth = 0, syl = 5, secs = 8, pauses = [], amp = 0.3, noise = 0.002 } = {}) {
  const n = Math.round(secs * SR); const x = new Float32Array(n); let ph = 0; let seed = 7;
  for (let i = 0; i < n; i++) {
    const t = i / SR; const f = f0 * 2 ** ((depth * Math.sin(2 * Math.PI * 0.4 * t)) / 12); ph += (2 * Math.PI * f) / SR;
    const env = 0.5 - 0.5 * Math.cos(2 * Math.PI * syl * t); const silent = pauses.some(([a, b]) => t >= a && t < b);
    seed = (seed * 1103515245 + 12345) % 2 ** 31;
    x[i] = (silent ? 0 : amp * env * (Math.sin(ph) + 0.5 * Math.sin(2 * ph) + 0.25 * Math.sin(3 * ph))) + noise * (seed / 2 ** 31 - 0.5);
  }
  return x;
}

test('B1 wysokość tonu: 120 Hz i 220 Hz rozpoznane z dokładnością ±3%', () => {
  for (const f0 of [120, 220]) {
    const r = bh.analyzeVoice(speech({ f0 }), SR);
    assert.ok(Math.abs(r.metrics.f0_median_hz - f0) / f0 < 0.03, `${f0} → ${r.metrics.f0_median_hz}`);
    assert.ok(r.metrics.intonation_st < 0.6, `płaska intonacja: ${r.metrics.intonation_st}`);
  }
});

test('B2 intonacja: wahanie ±5 półtonów daje rozpiętość ~10 st i wyższą zmienność niż ±1', () => {
  const lo = bh.analyzeVoice(speech({ depth: 1 }), SR).metrics, hi = bh.analyzeVoice(speech({ depth: 5 }), SR).metrics;
  assert.ok(hi.range_st > 8 && hi.range_st < 11.5, `rozpiętość ${hi.range_st}`); assert.ok(hi.intonation_st > lo.intonation_st * 2.5);
  assert.equal(bh.voiceSettings(hi).style, 'dynamiczny'); assert.equal(bh.voiceSettings(lo).style, 'spokojny');
});

test('B3 tempo: 4 i 6 sylab/s rozróżnione (±15%); pauzy policzone', () => {
  for (const syl of [4, 6]) { const m = bh.analyzeVoice(speech({ syl }), SR).metrics; assert.ok(Math.abs(m.syllables_per_s - syl) / syl < 0.15, `${syl} → ${m.syllables_per_s}`); }
  const m = bh.analyzeVoice(speech({ secs: 12, pauses: [[3, 3.6], [6, 6.5], [9, 9.8]] }), SR, { text: 'raz dwa trzy cztery pięć sześć siedem osiem dziewięć dziesięć jedenaście dwanaście trzynaście czternaście piętnaście szesnaście siedemnaście osiemnaście dziewiętnaście dwadzieścia' }).metrics;
  assert.ok(m.pauses_per_min >= 12 && m.pauses_per_min <= 18, `pauzy/min ${m.pauses_per_min}`); assert.ok(m.pause_ratio > 0.1 && m.pause_ratio < 0.25); assert.ok(m.words_per_min > 80 && m.words_per_min < 130);
  const fast = bh.voiceSettings({ syllables_per_s: 6, intonation_st: 2.5 }), slow = bh.voiceSettings({ syllables_per_s: 3.8, intonation_st: 2.5 });
  assert.ok(fast.speed > 1.1 && slow.speed < 0.9 && fast.wordsPer60s > slow.wordsPer60s);
});

test('B4 kontrola jakości: za cicho, przester, za krótko, szum → kroki do powtórzenia', () => {
  assert.match(bh.analyzeVoice(speech({ amp: 0.01 }), SR).quality.issues.join(' '), /Za cicho/);
  const clip = speech({ amp: 2 }); for (let i = 0; i < clip.length; i++) clip[i] = Math.max(-1, Math.min(1, clip[i]));
  assert.match(bh.analyzeVoice(clip, SR).quality.issues.join(' '), /Przesterowanie/);
  assert.match(bh.analyzeVoice(speech({ secs: 2 }), SR).quality.issues.join(' '), /Za krótkie/);
  assert.match(bh.analyzeVoice(speech({ noise: 0.25 }), SR).quality.issues.join(' '), /szumu/);
  assert.equal(bh.analyzeVoice(speech({}), SR).quality.ok, true);
});

const motion = ({ secs = 20, fps = 20, nodHz = 0.5, nodAmp = 0.06, yawAmp = 0.15, blinkEvery = 3, gazeAway = 0 } = {}) => Array.from({ length: secs * fps }, (_, i) => {
  const t = i / fps; const blink = (t % blinkEvery) < 0.12;
  return { t: t * 1000, yaw: yawAmp * Math.sin(2 * Math.PI * 0.1 * t), pitch: nodAmp * Math.sin(2 * Math.PI * nodHz * t), roll: 0, gaze: { x: (i % 10) < gazeAway * 10 ? 0.2 : 0.01, y: 0 }, ear: blink ? 0.08 : 0.3 };
});
test('B5 ruch głowy: kiwnięcia/min, obroty, spojrzenie w kamerę, mrugnięcia/min', () => {
  const m = bh.analyzeMotion(motion({ nodHz: 0.5, blinkEvery: 3, gazeAway: 0.3 })).metrics;
  assert.ok(Math.abs(m.nods_per_min - 30) <= 4, `kiwnięcia ${m.nods_per_min}`); assert.ok(Math.abs(m.blinks_per_min - 20) <= 3, `mrugnięcia ${m.blinks_per_min}`);
  assert.ok(Math.abs(m.gaze_at_camera - 0.7) < 0.06, `spojrzenie ${m.gaze_at_camera}`); assert.ok(m.yaw_std_deg > 5 && m.yaw_std_deg < 7);
  const s = bh.motionSettings(m); assert.ok(s.blinkEveryMs > 2500 && s.blinkEveryMs < 3500); assert.ok(s.gazeAway > 0.25 && s.gazeAway < 0.35);
  const still = bh.analyzeMotion(motion({ nodAmp: 0.005, nodHz: 0.5 })).metrics; assert.equal(still.nods_per_min, 0);
  assert.match(bh.analyzeMotion(motion({ secs: 5 })).quality.issues.join(' '), /Za krótko/);
});

test('B6 spojrzenie i oczy z 478 punktów twarzy', () => {
  const L = new Float32Array(478 * 3); const set = (i, x, y) => { L[i * 3] = x; L[i * 3 + 1] = y; };
  set(33, 0.30, 0.40); set(133, 0.40, 0.40); set(159, 0.35, 0.38); set(145, 0.35, 0.42); set(468, 0.37, 0.40);
  set(362, 0.60, 0.40); set(263, 0.70, 0.40); set(386, 0.65, 0.38); set(374, 0.65, 0.42); set(473, 0.67, 0.40);
  const g = bh.gazeFrom(L); assert.ok(Math.abs(g.x - 0.2) < 1e-6 && Math.abs(g.y) < 1e-6); assert.ok(Math.abs(bh.eyeOpenness(L) - 0.4) < 1e-6);
  assert.equal(bh.gazeFrom(new Float32Array(468 * 3)), null);
});

test('B7 gesty: liczba gestów, widoczność dłoni, dominująca ręka', () => {
  const fr = Array.from({ length: 400 }, (_, i) => { const t = i / 20; const active = Math.floor(t) % 3 === 0; return { t: t * 1000, faceW: 0.25, hands: active || i % 2 ? [[{ x: 0.3 + (active ? 0.05 * Math.sin(t * 12) : 0), y: 0.7 }]] : [] }; });
  const m = bh.analyzeHands(fr).metrics; assert.ok(m.gestures_per_min > 5, `gesty ${m.gestures_per_min}`); assert.ok(m.hands_visible > 0.4); assert.equal(m.dominant, 'prawa');
  assert.match(bh.analyzeHands(fr.map((f) => ({ ...f, hands: [] }))).quality.issues.join(' '), /Dłonie/);
});

test('B8 profile: wersje, zatwierdzenie tylko dobrej jakości, tylko zatwierdzone sterują głosem/postacią/poleceniami', async () => {
  const bad = await bh.saveScan('glos', bh.analyzeVoice(speech({ amp: 0.01 }), SR));
  await assert.rejects(bh.approve(bad.id), /jakości/);
  assert.equal(bh.liveSettings().voice, null); assert.equal(bh.promptProfile(), '');
  const good = await bh.saveScan('glos', bh.analyzeVoice(speech({ syl: 6, depth: 5 }), SR)); assert.equal(good.v, 2);
  await bh.approve(good.id); const ls = bh.liveSettings(); assert.ok(ls.voice.speed > 1.1); assert.equal(ls.voice.style, 'dynamiczny');
  assert.match(bh.promptProfile(), /Głos: .*sylab\/s/);
  const mv = await bh.saveScan('ruch', bh.analyzeMotion(motion({}))); await bh.approve(mv.id); assert.ok(bh.liveSettings().motion.nodAmp > 0);
  const again = await bh.saveScan('ruch', bh.analyzeMotion(motion({ blinkEvery: 2 }))); await bh.approve(again.id);
  assert.deepEqual(bh.profiles('ruch').map((p) => p.status), ['zatwierdzony', 'archiwalny']);
});

test('B9 wierność głosu: klon wolniejszy o 15% → ocena, korekta tempa zapisana w historii i stosowana dopiero po zgodzie', async () => {
  const owner = { f0_median_hz: 126.2, syllables_per_s: 5.46, intonation_st: 2.34, pauses_per_min: 10.8 };
  const clone = { f0_median_hz: 122.5, syllables_per_s: 4.63, intonation_st: 2.09, pauses_per_min: 20.4 };
  const c = bh.compareVoice(owner, clone);
  assert.ok(c.score > 50 && c.score < 90, `ocena ${c.score}`); assert.equal(c.diffs.tempo_ratio, 0.85);
  const fx = c.fixes.find((f) => f.area === 'tempo'); assert.ok(fx && fx.speedFactor > 1.15 && fx.speedFactor < 1.2);
  assert.ok(!c.fixes.some((f) => f.area === 'wysokosc'), 'wysokość w normie (3%)');
  await bh.saveFidelity('glos', c); assert.equal(bh.voiceCorrection(), null, 'bez zgody nic się nie zmienia');
  await bh.saveFidelity('glos', c, { apply: true }); assert.ok(bh.voiceCorrection() > 1.15);
  assert.equal(bh.fidelityHistory('glos').length, 2);
});
