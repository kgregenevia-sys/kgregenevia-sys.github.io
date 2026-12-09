// ALTER AI — Digital Human 3D (wstępny): siatka 3D twarzy z punktów MediaPipe (468 wierzchołków)
// z teksturą z Twojego zdjęcia. Głowa obraca się, oddycha, mruga, porusza żuchwą przy mowie.
// UCZCIWIE: to „maska” przodu twarzy z jednego zdjęcia (bez tyłu głowy i włosów), nie pełny skan.
// Pełna głowa powstanie ze skanu wielu ujęć / filmu.
import * as THREE from 'three';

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

// Otwory siatki MediaPipe (oczy, usta) — wypełniamy je teksturą ze zdjęcia
const RING_EYE_L = [33, 246, 161, 160, 159, 158, 157, 173, 133, 155, 154, 153, 145, 144, 163, 7];
const RING_EYE_R = [263, 466, 388, 387, 386, 385, 384, 398, 362, 382, 381, 380, 374, 373, 390, 249];
const RING_MOUTH = [78, 191, 80, 81, 82, 13, 312, 311, 310, 415, 308, 324, 318, 402, 317, 14, 87, 178, 88, 95];
const fan = (ring) => ring.slice(1, -1).map((v, i) => [ring[0], v, ring[i + 2]]);

const EYE_UP_L = [246, 161, 160, 159, 158, 157, 173];
const EYE_LO_L = [7, 163, 144, 145, 153, 154, 155];
const EYE_UP_R = [466, 388, 387, 386, 385, 384, 398];
const EYE_LO_R = [249, 390, 373, 374, 380, 381, 382];

export class Face3DAvatar {
  constructor(canvas) {
    this.c = canvas;
    this.speaking = false; this.listening = false;
    this.mouth = 0; this.mouthTarget = 0; this.blink = 0; this.nextBlink = performance.now() + 2000;
    this.renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(28, 1, 0.1, 100);
    this.camera.position.set(0, 0.05, 5.8);
    this.scene.add(new THREE.AmbientLight(0xffffff, 0.55));
    const key = new THREE.DirectionalLight(0xfff2dc, 1.6); key.position.set(1.2, 1.4, 2.5); this.scene.add(key);
    const rim = new THREE.DirectionalLight(0xc8a96a, 0.9); rim.position.set(-2, 0.5, -1.5); this.scene.add(rim);
    this.group = new THREE.Group();
    this.scene.add(this.group);
    this.t0 = performance.now();
    this.resize();
    this._onResize = () => this.resize();
    window.addEventListener('resize', this._onResize);
  }

  resize() {
    const r = this.c.getBoundingClientRect();
    const w = Math.max(1, r.width), h = Math.max(1, r.height);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  /** @param img HTMLImageElement, @param landmarks [[x,y,z]...] znormalizowane (MediaPipe) */
  async setFace(img, landmarks) {
    const tris = await triangles();
    const W = img.naturalWidth, H = img.naturalHeight;
    const n = 468;
    const P = landmarks.slice(0, n).map(([x, y, z]) => new THREE.Vector3((x - 0.5) * W, -(y - 0.5) * H, -z * W));
    // normalizacja: środek twarzy w (0,0,0), szerokość twarzy = 1.6
    const box = new THREE.Box3().setFromPoints(P);
    const center = box.getCenter(new THREE.Vector3());
    const scale = 1.6 / (box.max.x - box.min.x);
    const pos = new Float32Array(n * 3), uv = new Float32Array(n * 2);
    P.forEach((p, i) => {
      pos[i * 3] = (p.x - center.x) * scale; pos[i * 3 + 1] = (p.y - center.y) * scale; pos[i * 3 + 2] = (p.z - center.z) * scale;
      uv[i * 2] = landmarks[i][0]; uv[i * 2 + 1] = 1 - landmarks[i][1];
    });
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
    const tex = new THREE.Texture(img);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.78, metalness: 0.0, side: THREE.DoubleSide });
    if (this.mesh) this.group.remove(this.mesh);
    this.mesh = new THREE.Mesh(geo, mat);
    this.group.add(this.mesh);
    // parametry żuchwy
    const y = (i) => pos[i * 3 + 1], x = (i) => pos[i * 3];
    this.lipY = (y(13) + y(14)) / 2;
    this.chinY = y(152);
    this.mouthX = (x(61) + x(291)) / 2;
    this.jawHalf = Math.abs(x(172) - x(397)) / 2 || 0.6;
    this.mouthW = Math.abs(x(291) - x(61));
    this.start();
  }

  /** Poziom głośności mowy 0..1 (np. z nagrania) — usta poruszają się zgodnie z dźwiękiem. null = tryb rytmiczny. */
  setAudioLevel(v) { this.audioLevel = v; }

  setState({ speaking, listening, word }) {
    if (speaking !== undefined) this.speaking = speaking;
    if (listening !== undefined) this.listening = listening;
    if (word) this.mouthTarget = 0.6 + Math.random() * 0.4;
  }
  start() { if (!this.raf) this.raf = requestAnimationFrame((t) => this.frame(t)); }
  stop() {
    cancelAnimationFrame(this.raf); this.raf = null;
    window.removeEventListener('resize', this._onResize);
    this.renderer.dispose();
  }

  deform() {
    const pos = this.geo.attributes.position.array, base = this.base;
    pos.set(base);
    const open = this.mouth * this.mouthW * 0.2;
    if (open > 0.0005) {
      const span = Math.max(0.05, this.lipY - this.chinY);
      for (let i = 0; i < 468; i++) {
        const yy = base[i * 3 + 1], xx = base[i * 3];
        if (yy < this.lipY - 0.002) {
          const fy = Math.min(1, (this.lipY - yy) / span);
          const fx = Math.max(0, 1 - Math.abs(xx - this.mouthX) / this.jawHalf);
          pos[i * 3 + 1] = yy - open * Math.sqrt(fy) * Math.min(1, fx * 1.6);
        }
      }
    }
    if (this.blink > 0) {
      const b = Math.min(1, this.blink * 1.4);
      for (const [up, lo] of [[EYE_UP_L, EYE_LO_L], [EYE_UP_R, EYE_LO_R]]) {
        up.forEach((u, k) => { const l = lo[Math.min(k, lo.length - 1)]; pos[u * 3 + 1] = base[u * 3 + 1] + (base[l * 3 + 1] - base[u * 3 + 1]) * b * 0.9; });
      }
    }
    this.geo.attributes.position.needsUpdate = true;
  }

  frame(now) {
    this.raf = requestAnimationFrame((t) => this.frame(t));
    this.renderAt(now);
  }

  /** Jedna klatka dla zadanego czasu (używane też do nagrania pokazu). */
  renderAt(now) {
    const t = (now - this.t0) / 1000;
    if (this.audioLevel != null) {
      this.mouthTarget = this.audioLevel;
    } else if (this.speaking) {
      const syl = 0.5 + 0.5 * Math.sin(t * 2 * Math.PI * 4.7) * Math.sin(t * 2 * Math.PI * 1.3 + 1);
      this.mouthTarget = Math.max(this.mouthTarget * 0.92, syl);
    } else this.mouthTarget *= 0.85;
    this.mouth += (this.mouthTarget - this.mouth) * 0.35;
    if (now > this.nextBlink) { this.blink = 1; this.nextBlink = now + 2200 + Math.random() * 3800; }
    this.blink = Math.max(0, this.blink - 0.12);
    if (this.mesh) {
      this.deform();
      this.group.rotation.y = 0.22 * Math.sin(t * 2 * Math.PI / 9) + (this.listening ? 0.05 * Math.sin(t * 1.7) : 0);
      this.group.rotation.x = 0.06 * Math.sin(t * 2 * Math.PI / 6.5) + (this.speaking ? 0.03 * Math.sin(t * 2 * Math.PI / 1.6) : 0);
      const s = 1 + 0.008 * Math.sin(t * 2 * Math.PI / 4.2);
      this.group.scale.set(s, s, s);
    }
    this.renderer.render(this.scene, this.camera);
  }
}

export const faceTriangleCount = async () => (await triangles()).length;

/** Eksport siatki 3D twarzy z teksturą do pliku GLB (do podglądu w dowolnej przeglądarce 3D). */
export async function exportGLB(avatar) {
  const { GLTFExporter } = await import('three/examples/jsm/exporters/GLTFExporter.js');
  const exp = new GLTFExporter();
  return new Promise((res, rej) => exp.parse(avatar.mesh, (glb) => res(glb), rej, { binary: true }));
}
