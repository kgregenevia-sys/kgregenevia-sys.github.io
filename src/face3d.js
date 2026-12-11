// ALTER AI — Digital Human 3D v2.
// • Twarz: siatka 468 punktów MediaPipe z teksturą z Twojego zdjęcia/skanu (oczy i usta wypełnione).
// • Cała głowa: czaszka, uszy, szyja i ramiona dopasowane do wymiarów Twojej twarzy, w kolorach
//   włosów, skóry i ubrania pobranych z Twojego zdjęcia (kształt ogólny — realizm boków/tyłu po zdjęciach z boku).
// • Mimika: jeśli jest profil ze skanera — postać gra TWOJE prawdziwe miny (delty 468 punktów)
//   i Twój zapisany sposób poruszania ustami przy mowie. Bez skanu — ruch zastępczy.
// • Lustro na żywo: postać powtarza Twoją twarz z kamery w czasie rzeczywistym.
import * as THREE from 'three';
import { toPixels, dequantize, FACE_OVAL } from './facegeo.js';
import { weightsAt, opennessAt } from './visemes.js';

let TRIS = null;
async function triangles() {
  if (TRIS) return TRIS;
  const { FaceLandmarker } = await import('@mediapipe/tasks-vision');
  const edges = FaceLandmarker.FACE_LANDMARKS_TESSELATION;
  const adj = new Map();
  const link = (a, b) => { if (!adj.has(a)) adj.set(a, new Set()); adj.get(a).add(b); };
  for (const { start, end } of edges) { link(start, end); link(end, start); }
  const set = new Set();
  for (const { start: a, end: b } of edges) for (const c of adj.get(a)) if (c !== b && adj.get(b).has(c)) set.add([a, b, c].sort((x, y) => x - y).join(','));
  TRIS = [...set].map((s) => s.split(',').map(Number));
  return TRIS;
}

const RING_EYE_L = [33, 246, 161, 160, 159, 158, 157, 173, 133, 155, 154, 153, 145, 144, 163, 7];
const RING_EYE_R = [263, 466, 388, 387, 386, 385, 384, 398, 362, 382, 381, 380, 374, 373, 390, 249];
const RING_MOUTH = [78, 191, 80, 81, 82, 13, 312, 311, 310, 415, 308, 324, 318, 402, 317, 14, 87, 178, 88, 95];
const fan = (ring) => ring.slice(1, -1).map((v, i) => [ring[0], v, ring[i + 2]]);
const EYE_UP_L = [246, 161, 160, 159, 158, 157, 173], EYE_LO_L = [7, 163, 144, 145, 153, 154, 155];
const EYE_UP_R = [466, 388, 387, 386, 385, 384, 398], EYE_LO_R = [249, 390, 373, 374, 380, 381, 382];
const N = 468;

function samplePixels(img, pts) {
  const c = document.createElement('canvas'); c.width = img.naturalWidth || img.width; c.height = img.naturalHeight || img.height;
  const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(img, 0, 0);
  const col = [0, 0, 0]; let n = 0;
  for (const [px, py] of pts) {
    const sx = Math.max(0, Math.min(c.width - 3, Math.round(px))), sy = Math.max(0, Math.min(c.height - 3, Math.round(py)));
    const d = x.getImageData(sx, sy, 3, 3).data;
    for (let i = 0; i < d.length; i += 4) { col[0] += d[i]; col[1] += d[i + 1]; col[2] += d[i + 2]; n++; }
  }
  return new THREE.Color(col[0] / n / 255, col[1] / n / 255, col[2] / n / 255).convertSRGBToLinear();
}

/** Szuka koloru włosów idąc w górę od szczytu czoła (pierwszy wyraźnie ciemniejszy od skóry odcinek). */
function findHair(img, x0, y0, faceH, skin) {
  const c = document.createElement('canvas'); c.width = img.naturalWidth || img.width; c.height = img.naturalHeight || img.height;
  const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0);
  const skinLum = 0.3 * skin.r + 0.59 * skin.g + 0.11 * skin.b;
  const acc = [0, 0, 0]; let n = 0, started = false;
  for (let dy = 0; dy < faceH * 0.6; dy += 2) {
    const y = Math.round(y0 - dy); if (y < 1) break;
    const d = g.getImageData(Math.max(1, Math.round(x0) - 6), y, 12, 1).data;
    let r = 0, gg = 0, b = 0; for (let i = 0; i < d.length; i += 4) { r += d[i]; gg += d[i + 1]; b += d[i + 2]; }
    const col = new THREE.Color(r / 12 / 255, gg / 12 / 255, b / 12 / 255).convertSRGBToLinear();
    const lum = 0.3 * col.r + 0.59 * col.g + 0.11 * col.b;
    if (lum < skinLum * 0.55) { started = true; acc[0] += col.r; acc[1] += col.g; acc[2] += col.b; n++; }
    else if (started && n > 3) break;
  }
  return n ? new THREE.Color(acc[0] / n, acc[1] / n, acc[2] / n) : new THREE.Color(0x14110f);
}

function insidePoly(x, y, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

export class Face3DAvatar {
  constructor(canvas, { framing = 'head' } = {}) {
    this.c = canvas;
    this.framing = framing;
    this.speaking = false; this.listening = false; this.audioLevel = null;
    this.mouth = 0; this.mouthTarget = 0; this.blink = 0; this.nextBlink = performance.now() + 2000;
    this.expr = new Map(); // id -> {w, target, until}
    this.live = null;
    this.renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, preserveDrawingBuffer: false });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(28, 1, 0.1, 100);
    this.scene.add(new THREE.HemisphereLight(0xfff6ea, 0x202020, 0.75));
    const key = new THREE.DirectionalLight(0xfff2dc, 1.5); key.position.set(1.4, 1.6, 3); this.scene.add(key);
    const fill = new THREE.DirectionalLight(0xdfe8ff, 0.35); fill.position.set(-2, 0.3, 2); this.scene.add(fill);
    const rim = new THREE.DirectionalLight(0xc8a96a, 0.9); rim.position.set(-2, 1, -2.5); this.scene.add(rim);
    this.group = new THREE.Group();
    this.scene.add(this.group);
    this.t0 = performance.now();
    this.setFraming(framing);
    this.resize();
    this._onResize = () => this.resize();
    window.addEventListener('resize', this._onResize);
  }

  /** Profil ruchu właściciela: { nodAmp, nodPeriod, yawAmp, pitchAmp, blinkEveryMs } (null = domyślny). */
  setMotion(m) { this.motion = m || null; }
  setFraming(f) {
    this.framing = f;
    if (f === 'bust') { this.camera.position.set(0, -0.75, 9.2); this.camera.lookAt(0, -0.75, 0); }
    else { this.camera.position.set(0, 0.05, 7.4); this.camera.lookAt(0, -0.05, 0); }
  }

  resize() {
    const r = this.c.getBoundingClientRect();
    const w = Math.max(1, r.width), h = Math.max(1, r.height);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  /** Ze zdjęcia: landmarki znormalizowane [[x,y,z]...] */
  async setFace(img, landmarks, profile = null) {
    const W = img.naturalWidth || img.width, H = img.naturalHeight || img.height;
    return this.setFaceFromPixels(img, toPixels(landmarks, W, H), W, H, profile);
  }

  /** Z punktów w pikselach obrazu (skaner) + opcjonalny profil mimiki. */
  async setFaceFromPixels(img, P, W, H, profile = null) {
    const tris = await triangles();
    let minx = 1e9, maxx = -1e9, miny = 1e9, maxy = -1e9, minz = 1e9, maxz = -1e9;
    for (let i = 0; i < N; i++) {
      minx = Math.min(minx, P[i * 3]); maxx = Math.max(maxx, P[i * 3]);
      miny = Math.min(miny, P[i * 3 + 1]); maxy = Math.max(maxy, P[i * 3 + 1]);
      minz = Math.min(minz, P[i * 3 + 2]); maxz = Math.max(maxz, P[i * 3 + 2]);
    }
    this.map = { cx: (minx + maxx) / 2, cy: (miny + maxy) / 2, cz: (minz + maxz) / 2, s: 1.6 / (maxx - minx) };
    const pos = this.toMesh(P);
    const uv = new Float32Array(N * 2);
    for (let i = 0; i < N; i++) { uv[i * 2] = P[i * 3] / W; uv[i * 2 + 1] = 1 - P[i * 3 + 1] / H; }
    const idx = [];
    const v = (i) => new THREE.Vector3(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]);
    for (const [a, b, c] of [...tris, ...fan(RING_EYE_L), ...fan(RING_EYE_R), ...fan(RING_MOUTH)]) {
      const nrm = new THREE.Vector3().crossVectors(v(b).sub(v(a)), v(c).sub(v(a)));
      if (nrm.z >= 0) idx.push(a, b, c); else idx.push(a, c, b);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    this.base = pos.slice();
    this.geo = geo;
    const tex = new THREE.Texture(img); tex.colorSpace = THREE.SRGBColorSpace; tex.needsUpdate = true;
    this.group.clear();
    // skóra: lekki połysk + rozproszenie czerwieni pod powierzchnią (sheen) zamiast plastikowego wyglądu
    this.mesh = new THREE.Mesh(geo, new THREE.MeshPhysicalMaterial({ map: tex, roughness: 0.62, metalness: 0, sheen: 0.35, sheenRoughness: 0.8, sheenColor: new THREE.Color(0xd9876a), clearcoat: 0.04, clearcoatRoughness: 0.6 }));
    this.mesh.renderOrder = 2;
    this.group.add(this.mesh);
    this.buildHead(img, P);
    this.frontP = P; this.frontWH = [W, H]; this.sides = [];
    this.buildEyes();
    // parametry zastępczej żuchwy
    const y = (i) => pos[i * 3 + 1], x = (i) => pos[i * 3];
    this.lipY = (y(13) + y(14)) / 2; this.chinY = y(152); this.mouthX = (x(61) + x(291)) / 2;
    this.jawHalf = Math.abs(x(172) - x(397)) / 2 || 0.6; this.mouthW = Math.abs(x(291) - x(61));
    this.loadProfile(profile);
    this.start();
  }


  /** Odblaski w oczach — żywe spojrzenie zamiast matowych oczodołów. */
  buildEyes() {
    this.glints = [RING_EYE_L, RING_EYE_R].map((ring) => {
      const m = new THREE.Mesh(new THREE.SphereGeometry(0.011, 10, 8), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.55, depthTest: false }));
      m.renderOrder = 6; m.userData.ring = ring; this.group.add(m); return m;
    });
  }
  updateEyes(pos) {
    for (const g of this.glints || []) {
      const r = g.userData.ring; let x = 0, y = 0, z = 0, top = -1e9, bot = 1e9;
      for (const i of r) { x += pos[i * 3]; y += pos[i * 3 + 1]; z = Math.max(z, pos[i * 3 + 2]); }
      for (const i of r) { top = Math.max(top, pos[i * 3 + 1]); bot = Math.min(bot, pos[i * 3 + 1]); }
      g.position.set(x / r.length + 0.012, y / r.length + 0.01, z + 0.004);
      g.visible = top - bot > 0.018; // zamknięte powieki = bez odblasku
    }
  }

  /**
   * Boki twarzy z Twoich zdjęć z boku (skan: lewo/prawo). Każde zdjęcie nakładane tylko tam, gdzie widzi
   * powierzchnię lepiej niż zdjęcie z przodu (porównanie skrótu perspektywicznego trójkątów) — bez szwów.
   */
  addSideViews(views = []) {
    if (!this.geo || !this.frontP) return 0;
    for (const s of this.sides) { this.group.remove(s); s.geometry.dispose(); s.material.map?.dispose(); s.material.dispose(); }
    this.sides = [];
    const F = this.frontP, idx = this.geo.index.array;
    const area = (P, a, b, c) => ((P[b * 3] - P[a * 3]) * (P[c * 3 + 1] - P[a * 3 + 1]) - (P[c * 3] - P[a * 3]) * (P[b * 3 + 1] - P[a * 3 + 1])) / 2;
    const hgt = (P) => Math.hypot(P[10 * 3] - P[152 * 3], P[10 * 3 + 1] - P[152 * 3 + 1]);
    for (const v of views) {
      const S = v.P; if (!S || S.length < N * 3) continue;
      const k = (hgt(F) / hgt(S)) ** 2; // skala obrazu (wysokość twarzy nie zależy od obrotu)
      const acc = new Float32Array(N), cnt = new Float32Array(N);
      for (let t = 0; t < idx.length; t += 3) {
        const [a, b, c] = [idx[t], idx[t + 1], idx[t + 2]];
        const af = area(F, a, b, c), as = area(S, a, b, c) * k;
        // ten sam kierunek obiegu = trójkąt widoczny; stosunek > 1 = bok widzi go lepiej
        const ratio = Math.sign(af) === Math.sign(as) && Math.abs(af) > 1e-6 ? Math.abs(as) / Math.abs(af) : 0;
        const w = Math.max(0, Math.min(1, (ratio - 1.15) / 0.6));
        for (const i of [a, b, c]) { acc[i] += w; cnt[i]++; }
      }
      const col = new Float32Array(N * 4), uv = new Float32Array(N * 2);
      let used = 0, sx = 0;
      for (let i = 0; i < N; i++) {
        const w = cnt[i] ? acc[i] / cnt[i] : 0; if (w > 0.05) { used++; sx += this.base[i * 3]; }
        col.set([1, 1, 1, w], i * 4);
        uv[i * 2] = S[i * 3] / v.W; uv[i * 2 + 1] = 1 - S[i * 3 + 1] / v.H;
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', this.geo.attributes.position); // wspólne wierzchołki = mimika działa też na bokach
      g.setAttribute('normal', this.geo.attributes.normal);
      g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
      g.setAttribute('color', new THREE.BufferAttribute(col, 4));
      g.setIndex(this.geo.index);
      const tex = new THREE.Texture(v.img); tex.colorSpace = THREE.SRGBColorSpace; tex.needsUpdate = true;
      const m = new THREE.Mesh(g, new THREE.MeshPhysicalMaterial({ map: tex, vertexColors: true, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1, roughness: 0.62, sheen: 0.35, sheenRoughness: 0.8, sheenColor: new THREE.Color(0xd9876a) }));
      m.renderOrder = 3; this.group.add(m); this.sides.push(m);
      v.used = used; v.meanX = used ? sx / used : 0;
    }
    return this.sides.length;
  }

  /** Mowa z wizemami: oś czasu kształtów ust zsynchronizowana z dźwiękiem (Twoje kształty ze skanu). */
  speakVisemes(timeline, t0 = performance.now(), durationMs = null) {
    if (!timeline?.length) { this.vis = null; return; }
    this.vis = { tl: timeline, t0, end: t0 + (durationMs ?? timeline[timeline.length - 1].t1) };
  }

  toMesh(P) {
    const { cx, cy, cz, s } = this.map;
    const out = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) { out[i * 3] = (P[i * 3] - cx) * s; out[i * 3 + 1] = -(P[i * 3 + 1] - cy) * s; out[i * 3 + 2] = -(P[i * 3 + 2] - cz) * s; }
    return out;
  }
  deltaToMesh(d) {
    const s = this.map.s; const out = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) { out[i * 3] = d[i * 3] * s; out[i * 3 + 1] = -d[i * 3 + 1] * s; out[i * 3 + 2] = -d[i * 3 + 2] * s; }
    return out;
  }

  loadProfile(profile) {
    this.morphs = {}; this.speech = null;
    if (!profile) return;
    for (const [id, e] of Object.entries(profile.expressions || {})) this.morphs[id] = this.deltaToMesh(dequantize(e.delta));
    if (profile.speech?.length) this.speech = profile.speech.map((f) => ({ t: f.t, q: f.d, jaw: f.jaw, m: null }));
    this.hasProfile = true;
  }

  /** Cała głowa: „spódnica” z siatki twarzy owinięta wokół czaszki (bez szwu), uszy, szyja, ramiona — w Twoich kolorach. */
  buildHead(img, P) {
    const pos = this.base;
    const W = img.naturalWidth || img.width, Himg = img.naturalHeight || img.height;
    const faceHpx = Math.abs(P[152 * 3 + 1] - P[10 * 3 + 1]);
    const px = (i) => [P[i * 3], P[i * 3 + 1]];
    const skin = samplePixels(img, [px(234), px(454), px(132), px(361), px(50), px(280)]);
    const hair = findHair(img, P[10 * 3], P[10 * 3 + 1], faceHpx, skin);
    const cand = [[-0.5, 0.45], [0.5, 0.45], [-0.65, 0.6], [0.65, 0.6], [-0.4, 0.7], [0.4, 0.7]].map(([dx, dy]) => [P[152 * 3] + dx * faceHpx, Math.min(Himg - 4, P[152 * 3 + 1] + dy * faceHpx)]).filter(([x]) => x > 2 && x < W - 4);
    const cols = cand.map((c) => samplePixels(img, [c]));
    const lum = (c) => 0.3 * c.r + 0.59 * c.g + 0.11 * c.b;
    const cloth = cols.length ? cols.reduce((a, b) => (lum(a) < lum(b) ? a : b)) : new THREE.Color(0x101828);
    const shirt = samplePixels(img, [[P[152 * 3], Math.min(Himg - 4, P[152 * 3 + 1] + faceHpx * 0.32)]]);
    this.colors = { hair, skin, cloth, shirt };

    const oval = FACE_OVAL.map((i) => new THREE.Vector3(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]));
    const minX = Math.min(...oval.map((o) => o.x)), maxX = Math.max(...oval.map((o) => o.x));
    const minY = Math.min(...oval.map((o) => o.y)), maxY = Math.max(...oval.map((o) => o.y));
    const rx = ((maxX - minX) / 2) * 1.08, ry = ((maxY - minY) / 2) * 1.16, rz = rx * 1.25;
    const cy = (maxY + minY) / 2 + (maxY - minY) * 0.08;
    let acc = 0;
    for (const o of oval) acc += o.z - rz * Math.sqrt(Math.max(0.05, 1 - (o.x / rx) ** 2 - ((o.y - cy) / ry) ** 2));
    const cz = acc / oval.length;
    const C = new THREE.Vector3(0, cy, cz), R = new THREE.Vector3(rx, ry, rz);
    const browY = (pos[105 * 3 + 1] + pos[334 * 3 + 1]) / 2;
    const earY = (pos[234 * 3 + 1] + pos[454 * 3 + 1]) / 2;
    const K = 16, n = oval.length;
    const back = new THREE.Vector3(0, 0.12, -1).normalize();
    const verts = [], colors = [];
    const tmp = new THREE.Color();
    const colorAt = (v) => {
      const top = THREE.MathUtils.smoothstep(v.y, browY + 0.12, browY + 0.42);
      const bk = THREE.MathUtils.smoothstep(-(v.z - cz), rz * 0.05, rz * 0.45) * THREE.MathUtils.smoothstep(v.y, earY - 0.32, earY + 0.05);
      tmp.copy(skin).lerp(hair, Math.min(1, Math.max(top, bk)));
      return [tmp.r, tmp.g, tmp.b];
    };
    for (let k = 0; k <= K; k++) {
      for (let i = 0; i < n; i++) {
        const o = oval[i];
        const d = o.clone().sub(C).divide(R).normalize();
        const t = k / K;
        const ang = d.angleTo(back);
        const axis = new THREE.Vector3().crossVectors(d, back);
        if (axis.lengthSq() < 1e-8) axis.set(0, 1, 0);
        axis.normalize();
        const dir = d.clone().applyAxisAngle(axis, ang * t);
        let v = dir.multiply(R).add(C);
        if (v.y > browY) { const inflate = 1 + 0.05 * THREE.MathUtils.smoothstep(v.y, browY, browY + 0.6); v = v.sub(C).multiplyScalar(inflate).add(C); }
        if (k === 0) v = o.clone();
        else if (k === 1) v = o.clone().lerp(v, 0.6);
        verts.push(v.x, v.y, v.z);
        colors.push(...(k === 0 ? [skin.r, skin.g, skin.b] : colorAt(v)));
      }
    }
    const pole = back.clone().multiply(R).add(C);
    verts.push(pole.x, pole.y, pole.z); colors.push(hair.r, hair.g, hair.b);
    const idx = [];
    const vv = (a) => new THREE.Vector3(verts[a * 3], verts[a * 3 + 1], verts[a * 3 + 2]);
    const tri = (a, b, c) => {
      const nrm = new THREE.Vector3().crossVectors(vv(b).sub(vv(a)), vv(c).sub(vv(a)));
      const out = vv(a).add(vv(b)).add(vv(c)).multiplyScalar(1 / 3).sub(C);
      if (nrm.dot(out) >= 0) idx.push(a, b, c); else idx.push(a, c, b);
    };
    for (let k = 0; k < K; k++) for (let i = 0; i < n; i++) {
      const a = k * n + i, b = k * n + ((i + 1) % n), c = (k + 1) * n + i, d = (k + 1) * n + ((i + 1) % n);
      tri(a, b, c); tri(b, d, c);
    }
    const P0 = (K + 1) * n;
    for (let i = 0; i < n; i++) tri(K * n + i, K * n + ((i + 1) % n), P0);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    this.skull = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 }));
    this.skullOval = FACE_OVAL;
    this.group.add(this.skull);

    const earMat = new THREE.MeshStandardMaterial({ color: skin.clone().multiplyScalar(0.9), roughness: 0.8 });
    for (const [side, li] of [[-1, 234], [1, 454]]) {
      const ear = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 18), earMat);
      ear.scale.set(0.06, 0.2, 0.12);
      ear.position.set(pos[li * 3] + side * 0.03, earY + 0.0, pos[li * 3 + 2] - 0.22);
      ear.rotation.y = side * 0.3;
      this.group.add(ear);
    }
    const chinY = pos[152 * 3 + 1];
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(rx * 0.52, rx * 0.62, 1.15, 40), new THREE.MeshStandardMaterial({ color: skin.clone().multiplyScalar(0.95), roughness: 0.8 }));
    neck.position.set(0, chinY - 0.3, cz - rz * 0.18);
    this.group.add(neck);
    const torsoGeo = new THREE.SphereGeometry(1, 64, 40);
    const tp = torsoGeo.attributes.position;
    const tcol = new Float32Array(tp.count * 3);
    for (let i = 0; i < tp.count; i++) {
      const x = tp.getX(i), y = tp.getY(i), z = tp.getZ(i);
      const v = z > 0.3 && y > 0.1 && Math.abs(x) < (y - 0.1) * 0.55; // dekolt koszuli
      const c = v ? shirt : cloth;
      tcol[i * 3] = c.r; tcol[i * 3 + 1] = c.g; tcol[i * 3 + 2] = c.b;
    }
    torsoGeo.setAttribute('color', new THREE.BufferAttribute(tcol, 3));
    const torso = new THREE.Mesh(torsoGeo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 }));
    torso.scale.set(rx * 2.25, 1.05, rx * 0.95);
    torso.position.set(0, chinY - 1.55, cz - rz * 0.2);
    this.group.add(torso);
  }

  /** Brzeg czaszki podąża za brzegiem twarzy (np. przy opadaniu żuchwy). */
  syncSkull(pos) {
    if (!this.skull) return;
    const sp = this.skull.geometry.attributes.position;
    this.skullOval.forEach((li, i) => sp.setXYZ(i, pos[li * 3], pos[li * 3 + 1], pos[li * 3 + 2]));
    sp.needsUpdate = true;
  }

  setAudioLevel(v) { this.audioLevel = v; }
  setState({ speaking, listening, word }) {
    if (speaking !== undefined) { if (speaking && !this.speaking) this.speechT0 = performance.now(); this.speaking = speaking; }
    if (listening !== undefined) this.listening = listening;
    if (word) this.mouthTarget = 0.6 + Math.random() * 0.4;
  }
  /** Odegraj Twoją minę (z profilu): id = smile | wide_smile | laugh | frown | brows_up | surprise | … */
  playExpression(id, weight = 0.8, ms = 1800) {
    if (!this.morphs?.[id]) return false;
    this.expr.set(id, { w: this.expr.get(id)?.w || 0, target: weight, until: performance.now() + ms });
    return true;
  }
  /** Tryb lustra: punkty z kamery wyrównane do neutralnej twarzy + obrót głowy. */
  setLive(aligned, yaw = 0, pitch = 0, roll = 0) { this.live = { pos: this.toMesh(aligned), yaw, pitch, roll }; }
  clearLive() { this.live = null; }

  start() { if (!this.raf) this.raf = requestAnimationFrame((t) => this.frame(t)); }
  stop() { cancelAnimationFrame(this.raf); this.raf = null; window.removeEventListener('resize', this._onResize); this.renderer.dispose(); }
  frame(now) { this.raf = requestAnimationFrame((t) => this.frame(t)); this.renderAt(now); }

  speechFrame(now) {
    if (!this.speech) return null;
    const dur = this.speech[this.speech.length - 1].t + 66;
    const t = (now - (this.speechT0 || now)) % dur;
    let f = this.speech[0];
    for (const s of this.speech) { if (s.t <= t) f = s; else break; }
    if (!f.m) f.m = this.deltaToMesh(dequantize(f.q));
    return f.m;
  }

  renderAt(now) {
    const t = (now - this.t0) / 1000;
    if (this.geo) {
      const pos = this.geo.attributes.position.array;
      if (this.live) {
        pos.set(this.live.pos);
        this.group.rotation.set(-this.live.pitch, -this.live.yaw, -this.live.roll);
      } else {
        pos.set(this.base);
        // mowa
        if (this.audioLevel != null) this.mouthTarget = this.audioLevel;
        else if (this.speaking) {
          const syl = 0.5 + 0.5 * Math.sin(t * 2 * Math.PI * 4.7) * Math.sin(t * 2 * Math.PI * 1.3 + 1);
          this.mouthTarget = Math.max(this.mouthTarget * 0.92, syl);
        } else this.mouthTarget *= 0.85;
        this.mouth += (this.mouthTarget - this.mouth) * 0.35;
        const vt = this.vis && now >= this.vis.t0 - 60 && now <= this.vis.end + 120 ? now - this.vis.t0 : null;
        const vw = vt != null ? weightsAt(this.vis.tl, vt) : null;
        const sf = !vw && (this.speaking || this.audioLevel != null) ? this.speechFrame(now) : null;
        if (vw) {
          // głośność dźwięku moduluje siłę kształtu (ciche sylaby = mniejsze otwarcie)
          const amp = this.audioLevel != null ? Math.min(1.25, 0.45 + this.audioLevel * 1.1) : 1;
          let usedMorph = false;
          for (const [id, w] of Object.entries(vw)) { const m = this.morphs?.[id]; if (!m || !w) continue; usedMorph = true; const k = w * amp; for (let i = 0; i < pos.length; i++) pos[i] += m[i] * k; }
          if (!usedMorph) { this.mouth = opennessAt(this.vis.tl, vt) * amp; if (this.mouth > 0.02) this.fallbackJaw(pos); }
        } else if (sf) {
          const k = this.audioLevel != null ? Math.min(1.3, this.audioLevel * 1.3) : 1;
          for (let i = 0; i < pos.length; i++) pos[i] += sf[i] * k;
        } else if (this.mouth > 0.02 && !this.morphs?.jaw_open) {
          this.fallbackJaw(pos);
        } else if (this.mouth > 0.02) {
          const m = this.morphs.jaw_open; const k = this.mouth * 0.7;
          for (let i = 0; i < pos.length; i++) pos[i] += m[i] * k;
        }
        // mruganie: Twoje prawdziwe mrugnięcie z profilu albo zastępcze
        if (now > this.nextBlink) { this.blink = 1; const be = this.motion?.blinkEveryMs; this.nextBlink = now + (be ? be * (0.6 + Math.random() * 0.8) : 2400 + Math.random() * 3600); }
        this.blink = Math.max(0, this.blink - 0.11);
        if (this.blink > 0) {
          if (this.morphs?.blink) { const m = this.morphs.blink, b = Math.min(1, this.blink * 1.5); for (let i = 0; i < pos.length; i++) pos[i] += m[i] * b; }
          else this.fallbackBlink(pos);
        }
        // Twoje miny (krótkie reakcje) + subtelny naturalny uśmiech w spoczynku
        if (this.morphs?.smile && !this.speaking && !this.expr.size && Math.sin(t * 0.21) > 0.93) this.playExpression('smile', 0.25, 2500);
        for (const [id, e] of this.expr) {
          e.w += ((now < e.until ? e.target : 0) - e.w) * 0.08;
          if (now >= e.until && e.w < 0.01) { this.expr.delete(id); continue; }
          const m = this.morphs[id];
          for (let i = 0; i < pos.length; i++) pos[i] += m[i] * e.w;
        }
        const M = this.motion || {}; // profil ruchu właściciela (zatwierdzony pomiar) albo wartości domyślne
        this.group.rotation.set((M.pitchAmp ?? 0.05) * Math.sin(t * 2 * Math.PI / 6.5) + (this.speaking ? (M.nodAmp ?? 0.025) * Math.sin(t * 2 * Math.PI / (M.nodPeriod ?? 1.7)) : 0),
          (M.yawAmp ?? 0.2) * Math.sin(t * 2 * Math.PI / 9) + (this.listening ? 0.05 * Math.sin(t * 1.7) : 0), 0.02 * Math.sin(t * 0.7));
      }
      this.geo.attributes.position.needsUpdate = true;
      this.geo.computeVertexNormals();
      this.syncSkull(pos);
      this.updateEyes(pos);
      const s = 1 + 0.006 * Math.sin(t * 2 * Math.PI / 4.2);
      this.group.scale.set(s, s, s);
    }
    this.renderer.render(this.scene, this.camera);
  }

  fallbackJaw(pos) {
    const base = this.base, open = this.mouth * this.mouthW * 0.2, span = Math.max(0.05, this.lipY - this.chinY);
    for (let i = 0; i < N; i++) {
      const yy = base[i * 3 + 1], xx = base[i * 3];
      if (yy < this.lipY - 0.002) {
        const fy = Math.min(1, (this.lipY - yy) / span), fx = Math.max(0, 1 - Math.abs(xx - this.mouthX) / this.jawHalf);
        pos[i * 3 + 1] = yy - open * Math.sqrt(fy) * Math.min(1, fx * 1.6);
      }
    }
  }
  fallbackBlink(pos) {
    const b = Math.min(1, this.blink * 1.4), base = this.base;
    for (const [up, lo] of [[EYE_UP_L, EYE_LO_L], [EYE_UP_R, EYE_LO_R]]) up.forEach((u, k) => { const l = lo[Math.min(k, lo.length - 1)]; pos[u * 3 + 1] = base[u * 3 + 1] + (base[l * 3 + 1] - base[u * 3 + 1]) * b * 0.9; });
  }
}

export const faceTriangleCount = async () => (await triangles()).length;

export async function exportGLB(avatar) {
  const { GLTFExporter } = await import('three/examples/jsm/exporters/GLTFExporter.js');
  return new Promise((res, rej) => new GLTFExporter().parse(avatar.group, (glb) => res(glb), rej, { binary: true }));
}
