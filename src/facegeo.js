// ALTER AI — geometria twarzy: wyrównanie pozy (metoda Horna), delty mimiki, kwantyzacja.
// Dzięki wyrównaniu mimika (uśmiech, brwi, usta) jest oddzielona od ruchu całej głowy.

export const N_FACE = 468;
// Punkty sztywne (czoło, grzbiet nosa, skronie, kąciki oczu) — nie ruszają się przy mimice
export const STABLE = [10, 151, 9, 8, 168, 6, 197, 195, 5, 4, 127, 356, 234, 454, 33, 263, 133, 362, 109, 338, 67, 297];
export const FACE_OVAL = [10, 338, 297, 332, 284, 251, 389, 356, 454, 323, 361, 288, 397, 365, 379, 378, 400, 377, 152, 148, 176, 149, 150, 136, 172, 58, 132, 93, 234, 127, 162, 21, 54, 103, 67, 109];

/** landmarki MediaPipe (znormalizowane) -> Float32Array [x,y,z]*468 w pikselach obrazu */
export function toPixels(lms, W, H) {
  const out = new Float32Array(N_FACE * 3);
  for (let i = 0; i < N_FACE; i++) {
    const p = lms[i];
    const x = Array.isArray(p) ? p[0] : p.x, y = Array.isArray(p) ? p[1] : p.y, z = Array.isArray(p) ? p[2] : p.z;
    out[i * 3] = x * W; out[i * 3 + 1] = y * H; out[i * 3 + 2] = z * W;
  }
  return out;
}

function centroid(P, idx) {
  let x = 0, y = 0, z = 0;
  for (const i of idx) { x += P[i * 3]; y += P[i * 3 + 1]; z += P[i * 3 + 2]; }
  const n = idx.length;
  return [x / n, y / n, z / n];
}

function jacobiEigen4(A) {
  const a = A.map((r) => r.slice());
  const V = [[1, 0, 0, 0], [0, 1, 0, 0], [0, 0, 1, 0], [0, 0, 0, 1]];
  for (let sweep = 0; sweep < 60; sweep++) {
    let off = 0;
    for (let p = 0; p < 4; p++) for (let q = p + 1; q < 4; q++) off += a[p][q] * a[p][q];
    if (off < 1e-18) break;
    for (let p = 0; p < 4; p++) for (let q = p + 1; q < 4; q++) {
      if (Math.abs(a[p][q]) < 1e-15) continue;
      const theta = (a[q][q] - a[p][p]) / (2 * a[p][q]);
      const t = Math.sign(theta || 1) / (Math.abs(theta) + Math.sqrt(theta * theta + 1));
      const c = 1 / Math.sqrt(t * t + 1), s = t * c;
      for (let k = 0; k < 4; k++) { const akp = a[k][p], akq = a[k][q]; a[k][p] = c * akp - s * akq; a[k][q] = s * akp + c * akq; }
      for (let k = 0; k < 4; k++) { const apk = a[p][k], aqk = a[q][k]; a[p][k] = c * apk - s * aqk; a[q][k] = s * apk + c * aqk; }
      for (let k = 0; k < 4; k++) { const vkp = V[k][p], vkq = V[k][q]; V[k][p] = c * vkp - s * vkq; V[k][q] = s * vkp + c * vkq; }
    }
  }
  let best = 0;
  for (let i = 1; i < 4; i++) if (a[i][i] > a[best][best]) best = i;
  return [V[0][best], V[1][best], V[2][best], V[3][best]];
}

/** Transformacja podobieństwa (s, R, t) dopasowująca P do Q na punktach sztywnych. */
export function similarity(P, Q, idx = STABLE) {
  const cp = centroid(P, idx), cq = centroid(Q, idx);
  const S = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
  let np = 0, nq = 0;
  for (const i of idx) {
    const p = [P[i * 3] - cp[0], P[i * 3 + 1] - cp[1], P[i * 3 + 2] - cp[2]];
    const q = [Q[i * 3] - cq[0], Q[i * 3 + 1] - cq[1], Q[i * 3 + 2] - cq[2]];
    for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) S[r][c] += p[r] * q[c];
    np += p[0] ** 2 + p[1] ** 2 + p[2] ** 2; nq += q[0] ** 2 + q[1] ** 2 + q[2] ** 2;
  }
  const [[Sxx, Sxy, Sxz], [Syx, Syy, Syz], [Szx, Szy, Szz]] = S;
  const N = [
    [Sxx + Syy + Szz, Syz - Szy, Szx - Sxz, Sxy - Syx],
    [Syz - Szy, Sxx - Syy - Szz, Sxy + Syx, Szx + Sxz],
    [Szx - Sxz, Sxy + Syx, -Sxx + Syy - Szz, Syz + Szy],
    [Sxy - Syx, Szx + Sxz, Syz + Szy, -Sxx - Syy + Szz],
  ];
  const [w, x, y, z] = jacobiEigen4(N);
  const R = [
    [w * w + x * x - y * y - z * z, 2 * (x * y - w * z), 2 * (x * z + w * y)],
    [2 * (x * y + w * z), w * w - x * x + y * y - z * z, 2 * (y * z - w * x)],
    [2 * (x * z - w * y), 2 * (y * z + w * x), w * w - x * x - y * y + z * z],
  ];
  const s = Math.sqrt(nq / (np || 1));
  return { s, R, cp, cq };
}

export function applySim(P, { s, R, cp, cq }) {
  const out = new Float32Array(P.length);
  for (let i = 0; i < P.length / 3; i++) {
    const x = P[i * 3] - cp[0], y = P[i * 3 + 1] - cp[1], z = P[i * 3 + 2] - cp[2];
    out[i * 3] = s * (R[0][0] * x + R[0][1] * y + R[0][2] * z) + cq[0];
    out[i * 3 + 1] = s * (R[1][0] * x + R[1][1] * y + R[1][2] * z) + cq[1];
    out[i * 3 + 2] = s * (R[2][0] * x + R[2][1] * y + R[2][2] * z) + cq[2];
  }
  return out;
}

/** Wyrównuje bieżącą twarz do neutralnej; zwraca punkty wyrównane i obrót głowy (yaw/pitch/roll w rad). */
export function alignTo(neutral, current) {
  const sim = similarity(current, neutral);
  const aligned = applySim(current, sim);
  const R = sim.R; // obrót current -> neutral; głowa jest obrócona odwrotnie
  const yaw = Math.atan2(-R[2][0], Math.hypot(R[2][1], R[2][2]));
  const pitch = Math.atan2(R[2][1], R[2][2]);
  const roll = Math.atan2(R[1][0], R[0][0]);
  return { aligned, yaw: -yaw, pitch: -pitch, roll: -roll, scale: 1 / sim.s };
}

export function delta(a, b) { const d = new Float32Array(a.length); for (let i = 0; i < a.length; i++) d[i] = a[i] - b[i]; return d; }
export function maxAbs(d) { let m = 0; for (const v of d) m = Math.max(m, Math.abs(v)); return m; }

/** Kwantyzacja delt do Int16 (rozmiar profilu mimiki ~3 KB na minę). */
export function quantize(d) {
  const m = maxAbs(d) || 1;
  const q = new Int16Array(d.length);
  for (let i = 0; i < d.length; i++) q[i] = Math.round((d[i] / m) * 32767);
  return { scale: m, data: Array.from(q) };
}
export function dequantize(q) {
  const out = new Float32Array(q.data.length);
  for (let i = 0; i < out.length; i++) out[i] = (q.data[i] / 32767) * q.scale;
  return out;
}

/** Proste wskaźniki pozy z punktów (odporne na lustrzane odbicie kamery). */
export function poseProxy(P) {
  const x = (i) => P[i * 3], y = (i) => P[i * 3 + 1];
  const w = Math.abs(x(454) - x(234)) || 1;
  const h = Math.abs(y(152) - y(10)) || 1;
  return {
    yaw: (x(1) - (x(234) + x(454)) / 2) / w,
    pitch: (y(1) - (y(10) + y(152)) / 2) / h,
    width: w,
  };
}
