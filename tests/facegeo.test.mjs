import test from 'node:test';
import assert from 'node:assert/strict';
import { similarity, applySim, alignTo, delta, quantize, dequantize, maxAbs, N_FACE } from '../src/facegeo.js';

function rotY(a) { return [[Math.cos(a), 0, Math.sin(a)], [0, 1, 0], [-Math.sin(a), 0, Math.cos(a)]]; }
function mul(A, B) { return A.map((r, i) => B[0].map((_, j) => r.reduce((s, _v, k) => s + A[i][k] * B[k][j], 0))); }
function transform(P, R, s, t) { const o = new Float32Array(P.length); for (let i = 0; i < P.length / 3; i++) for (let r = 0; r < 3; r++) o[i * 3 + r] = s * (R[r][0] * P[i * 3] + R[r][1] * P[i * 3 + 1] + R[r][2] * P[i * 3 + 2]) + t[r]; return o; }

test('wyrównanie pozy usuwa obrót, skalę i przesunięcie głowy', () => {
  const neutral = new Float32Array(N_FACE * 3);
  for (let i = 0; i < neutral.length; i++) neutral[i] = Math.sin(i * 12.9898) * 200;
  const R = mul(rotY(0.35), [[1, 0, 0], [0, Math.cos(0.2), -Math.sin(0.2)], [0, Math.sin(0.2), Math.cos(0.2)]]);
  const moved = transform(neutral, R, 1.3, [40, -25, 10]);
  const { aligned, yaw } = alignTo(neutral, moved);
  assert.ok(maxAbs(delta(aligned, neutral)) < 0.05, `residual ${maxAbs(delta(aligned, neutral))}`);
  assert.ok(Math.abs(Math.abs(yaw) - 0.35) < 0.08, `yaw ${yaw}`);
});

test('mimika zachowana po wyrównaniu (uśmiech przy obróconej głowie)', () => {
  const neutral = new Float32Array(N_FACE * 3);
  for (let i = 0; i < neutral.length; i++) neutral[i] = Math.cos(i * 7.233) * 180;
  const smile = neutral.slice();
  smile[61 * 3] -= 9; smile[61 * 3 + 1] -= 6; smile[291 * 3] += 9; smile[291 * 3 + 1] -= 6; // kąciki ust
  const moved = transform(smile, rotY(-0.3), 0.9, [5, 5, 5]);
  const { aligned } = alignTo(neutral, moved);
  const d = delta(aligned, neutral);
  assert.ok(Math.abs(d[61 * 3] + 9) < 0.6 && Math.abs(d[291 * 3 + 1] + 6) < 0.6, `${d[61 * 3]} ${d[291 * 3 + 1]}`);
  const q = dequantize(quantize(d));
  assert.ok(maxAbs(delta(q, d)) < 0.01);
});
