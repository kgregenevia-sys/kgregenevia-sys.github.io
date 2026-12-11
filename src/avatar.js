// ALTER AI — Digital Human v0: animowany portret 2.5D ze zdjęcia właściciela.
// ROZWIĄZANIE TYMCZASOWE. To nie jest model 3D ani skalibrowana mimika.
// Punkty twarzy (oczy, usta, broda) wykrywa lokalnie MediaPipe Face Landmarker — zdjęcie nie opuszcza telefonu.
// Animacja: oddech, lekki ruch głowy, mruganie, ruch ust podczas mowy (zsynchronizowany czasowo, nie fonetycznie).

let landmarker = null;

export async function loadLandmarker() {
  if (landmarker) return landmarker;
  const vision = await import('@mediapipe/tasks-vision');
  const fileset = await vision.FilesetResolver.forVisionTasks(new URL('./mediapipe', document.baseURI).href.replace(/\/$/, ''));
  landmarker = await vision.FaceLandmarker.createFromOptions(fileset, {
    baseOptions: { modelAssetPath: new URL('./models/face_landmarker.task', document.baseURI).href, delegate: 'CPU' },
    runningMode: 'IMAGE', numFaces: 1, outputFaceBlendshapes: true, outputFacialTransformationMatrixes: true,
  });
  return landmarker;
}

/** Wykrywa punkty twarzy na zdjęciu. Zwraca null, jeśli nie znaleziono twarzy. */
export async function analyzePhoto(img) {
  const lm = await loadLandmarker();
  const r = lm.detect(img);
  const pts = r.faceLandmarks?.[0];
  if (!pts) return null;
  const P = (i) => ({ x: pts[i].x * img.naturalWidth, y: pts[i].y * img.naturalHeight });
  const xs = pts.map((p) => p.x * img.naturalWidth), ys = pts.map((p) => p.y * img.naturalHeight);
  return {
    landmarks: pts.map((p) => [+p.x.toFixed(5), +p.y.toFixed(5), +p.z.toFixed(5)]),
    box: { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) },
    mouth: { top: P(13), bottom: P(14), left: P(61), right: P(291) },
    chin: P(152),
    leftEye: { top: P(159), bottom: P(145), outer: P(33), inner: P(133), brow: P(105) },
    rightEye: { top: P(386), bottom: P(374), outer: P(263), inner: P(362), brow: P(334) },
  };
}

export class PortraitAvatar {
  constructor(canvas) {
    this.c = canvas;
    this.ctx = canvas.getContext('2d');
    this.img = null; this.face = null;
    this.speaking = false; this.listening = false;
    this.mouth = 0; this.mouthTarget = 0; this.nextBlink = performance.now() + 2500; this.blink = 0;
    this.t0 = performance.now();
    this.raf = null;
    this.resize();
    window.addEventListener('resize', () => this.resize());
  }
  setMotion(m) { this.motion = m || null; }

  resize() {
    const r = this.c.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.c.width = Math.max(1, Math.round(r.width * dpr));
    this.c.height = Math.max(1, Math.round(r.height * dpr));
  }
  setPhoto(img, face) { this.img = img; this.face = face; this.start(); }
  setState({ speaking, listening, word }) {
    if (speaking !== undefined) this.speaking = speaking;
    if (listening !== undefined) this.listening = listening;
    if (word) this.mouthTarget = 0.6 + Math.random() * 0.4;
  }
  start() { if (!this.raf) this.raf = requestAnimationFrame((t) => this.frame(t)); }
  stop() { cancelAnimationFrame(this.raf); this.raf = null; }

  frame(now) {
    this.raf = requestAnimationFrame((t) => this.frame(t));
    const { ctx, c } = this;
    const t = (now - this.t0) / 1000;
    ctx.clearRect(0, 0, c.width, c.height);

    // Ruch ust: podczas mowy pseudo-sylabowy rytm ~4–6 Hz z akcentami słów
    if (this.speaking) {
      const syl = 0.5 + 0.5 * Math.sin(t * 2 * Math.PI * 4.7) * Math.sin(t * 2 * Math.PI * 1.3 + 1);
      this.mouthTarget = Math.max(this.mouthTarget * 0.92, syl);
    } else this.mouthTarget *= 0.85;
    this.mouth += (this.mouthTarget - this.mouth) * 0.35;

    if (now > this.nextBlink) { this.blink = 1; this.nextBlink = now + 2200 + Math.random() * 3800; }
    this.blink = Math.max(0, this.blink - 0.12);

    if (!this.img) return this.drawPlaceholder(t);

    const breathe = 1 + 0.006 * Math.sin(t * 2 * Math.PI / 4.2);
    const sway = 0.006 * Math.sin(t * 2 * Math.PI / 7.3) + (this.listening ? 0.01 * Math.sin(t * 1.7) : 0);
    const M = this.motion || {}; const nod = (this.speaking ? 3 * ((M.nodAmp ?? 0.025) / 0.025) : 1.2) * Math.sin(t * 2 * Math.PI / (this.speaking ? (M.nodPeriod ?? 1.7) * 1.8 : 3.1));

    // Kadr: twarz z marginesem, wypełnia płótno (tryb „cover”)
    const f = this.face?.box || { x: 0, y: 0, w: this.img.naturalWidth, h: this.img.naturalHeight };
    const cx = f.x + f.w / 2, cy = f.y + f.h * 0.55;
    const viewH = Math.min(this.img.naturalHeight, f.h * 2.1);
    const scale = Math.max(c.height / viewH, c.width / (viewH * c.width / c.height)) * breathe;

    ctx.save();
    ctx.translate(c.width / 2, c.height / 2 + nod * (c.height / 600));
    ctx.rotate(sway);
    ctx.scale(scale, scale);
    ctx.translate(-cx, -cy);
    ctx.drawImage(this.img, 0, 0);
    if (this.face) { this.drawMouth(); this.drawBlink(); }
    ctx.restore();

    // Pierścień stanu
    const ring = this.speaking ? 'rgba(200,169,106,' : this.listening ? 'rgba(220,70,70,' : null;
    if (ring) {
      ctx.lineWidth = 6 * (c.width / 400);
      ctx.strokeStyle = `${ring}${0.35 + 0.35 * Math.abs(Math.sin(t * 3))})`;
      ctx.strokeRect(3, 3, c.width - 6, c.height - 6);
    }
  }

  drawMouth() {
    const { ctx, img } = this;
    const m = this.face.mouth, chin = this.face.chin;
    const open = this.mouth * (m.right.x - m.left.x) * 0.22;
    if (open < 0.5) return;
    const lipY = (m.top.y + m.bottom.y) / 2;
    const w = (m.right.x - m.left.x);
    // Wnętrze ust
    ctx.fillStyle = 'rgba(40,12,14,0.92)';
    ctx.beginPath();
    ctx.ellipse((m.left.x + m.right.x) / 2, lipY + open / 2, w * 0.40, open / 1.6, 0, 0, Math.PI * 2);
    ctx.fill();
    // Dolna część twarzy (od linii warg do brody) przesunięta w dół — „opadająca żuchwa”
    const sx = m.left.x - w * 0.55, sw = w * 2.1;
    const sy = lipY + 1, sh = Math.max(4, chin.y - lipY + w * 0.25);
    ctx.drawImage(img, sx, sy, sw, sh, sx, sy + open, sw, sh);
  }

  drawBlink() {
    if (this.blink <= 0) return;
    const { ctx, img } = this;
    for (const e of [this.face.leftEye, this.face.rightEye]) {
      const w = Math.abs(e.outer.x - e.inner.x) * 1.25;
      const x = Math.min(e.outer.x, e.inner.x) - w * 0.1;
      const lidH = Math.abs(e.bottom.y - e.top.y) + w * 0.18;
      const srcY = e.brow.y + (e.top.y - e.brow.y) * 0.35; // skóra powieki nad okiem
      const h = lidH * Math.min(1, this.blink * 1.4);
      ctx.drawImage(img, x, srcY, w, Math.max(2, (e.top.y - srcY)), x, e.top.y - lidH * 0.35, w, h);
    }
  }

  drawPlaceholder(t) {
    const { ctx, c } = this;
    const r = Math.min(c.width, c.height) * (0.28 + (this.speaking ? 0.04 * this.mouth : 0.01 * Math.sin(t * 1.5)));
    const g = ctx.createRadialGradient(c.width / 2, c.height / 2, r * 0.2, c.width / 2, c.height / 2, r * 1.6);
    g.addColorStop(0, this.listening ? 'rgba(220,80,80,0.9)' : 'rgba(200,169,106,0.9)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(c.width / 2, c.height / 2, r * 1.6, 0, Math.PI * 2); ctx.fill();
  }
}

/** Mały okrągły portret (dla pływającego okna) jako base64 JPEG. */
export function bubbleImage(img, face, size = 256) {
  const cv = document.createElement('canvas');
  cv.width = cv.height = size;
  const x = cv.getContext('2d');
  const f = face?.box || { x: 0, y: 0, w: img.naturalWidth, h: img.naturalHeight };
  const side = Math.max(f.w, f.h) * 1.45;
  x.drawImage(img, f.x + f.w / 2 - side / 2, f.y + f.h / 2 - side / 2, side, side, 0, 0, size, size);
  return cv.toDataURL('image/jpeg', 0.9).split(',')[1];
}
