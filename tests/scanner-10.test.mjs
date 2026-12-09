// Skaner 1.0 — kontrola danych (funkcje czyste): brak ruchu, ustawienie twarzy, kompletność, ponowny skan.
import 'fake-indexeddb/auto';
import { test } from 'node:test';
import assert from 'node:assert/strict';
const sc = await import('../src/scanner.js');

const face = (scale = 200, cx = 320, cy = 240) => { const P = new Float32Array(478 * 3); for (let i = 0; i < 468; i++) { const a = (i / 468) * Math.PI * 2; P[i * 3] = cx + Math.cos(a) * scale / 2; P[i * 3 + 1] = cy + Math.sin(a) * scale / 2 * 1.3; } P[234 * 3] = cx - scale / 2; P[454 * 3] = cx + scale / 2; P[234 * 3 + 1] = P[454 * 3 + 1] = cy; return P; };

test('ustawienie twarzy: za daleko, za blisko, poza środkiem, dobrze', () => {
  assert.match(sc.framingHint(face(90), 640, 480), /za daleko/);
  assert.match(sc.framingHint(face(600), 640, 480), /za blisko/);
  assert.match(sc.framingHint(face(200, 80, 240), 640, 480), /na środku/);
  assert.equal(sc.framingHint(face(220), 640, 480), '');
});

test('brak ruchu: zdjęcie (identyczne klatki) → mediana ruchu 0; mina musi przekroczyć próg', () => {
  const P = face(200);
  const ms = Array.from({ length: 30 }, () => sc.frameMotion(P, P));
  assert.ok(sc.median(ms) < sc.STATIC_REL);
  const small = new Float32Array(478 * 3); small[13 * 3 + 1] = 1.5; // 1,5 px przy twarzy 200 px = 0,75%
  const big = new Float32Array(478 * 3); big[13 * 3 + 1] = 9; // 4,5%
  assert.ok(sc.relMagnitude(small, P) < sc.EXPR_MIN_REL);
  assert.ok(sc.relMagnitude(big, P) > sc.EXPR_MIN_REL);
});

test('kompletność profilu i lista elementów do ponownego skanu', () => {
  const c = sc.completeness({ frames: { front: 1, neutral: 2 }, expressions: { smile: {} }, speech: [] });
  assert.equal(c.complete, false);
  assert.deepEqual(c.missingGeometry, ['left', 'right', 'up', 'down', 'close']);
  assert.equal(c.missingExpressions.length, 9);
  assert.equal(c.speech, false);
  const ids = sc.RESCANNABLE().map((x) => x.id);
  assert.ok(!ids.includes('front') && !ids.includes('neutral') && ids.includes('jaw_open') && ids.includes('speech'));
  assert.equal(sc.completeness({ frames: {}, expressions: {}, speech: [1], static: true }).static, true);
});
