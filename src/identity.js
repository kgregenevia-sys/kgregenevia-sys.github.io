// ALTER AI — Digital Identity: zdjęcia i próbki głosu właściciela.
// Wszystko zapisywane lokalnie i szyfrowane (store.putMedia). Nic nie jest wysyłane.
import * as store from './store.js';

export const VOICE_SCRIPT = [
  { cat: 'naturalna', text: 'Cześć, tu Michał. Opowiem ci krótko, czym się dzisiaj zajmuję i co jest dla mnie najważniejsze.' },
  { cat: 'naturalna', text: 'Najlepsze decyzje podejmuję wtedy, kiedy mam przed sobą konkretne liczby, a nie same obietnice.' },
  { cat: 'pytanie', text: 'Ile to będzie kosztować i kiedy dokładnie możemy zacząć?' },
  { cat: 'pytanie', text: 'Czy na pewno sprawdziłeś wszystkie dokumenty, zanim wyślemy ofertę?' },
  { cat: 'spokojna', text: 'Spokojnie. Najpierw ustalimy fakty, potem podejmiemy decyzję. Nie ma potrzeby się spieszyć.' },
  { cat: 'dynamiczna', text: 'Dobra, działamy! Wysyłamy to dzisiaj, dzwonimy jutro rano i zamykamy temat do piątku!' },
  { cat: 'intonacja', text: 'Naprawdę? To zmienia wszystko. Ale jeśli to prawda… to mamy świetną okazję.' },
  { cat: 'liczby', text: 'Dwadzieścia dolarów na tonie, pięćdziesiąt tysięcy ton miesięcznie, termin piętnasty grudnia.' },
  { cat: 'śmiech', text: '(Zaśmiej się naturalnie, a potem powiedz:) No dobra, tego się nie spodziewałem.' },
  { cat: 'swobodna', text: '(Mów swobodnie przez 30–60 sekund o czymkolwiek — o swoim dniu, planach, firmie.)' },
];

export const MIN_VOICE_SECONDS = 60;
export const GOOD_VOICE_SECONDS = 180;

export function voiceSamples() { return store.all('media').filter((m) => m.kind === 'voice'); }
export function photos() { return store.all('media').filter((m) => m.kind === 'photo'); }

export function voiceReport() {
  const samples = voiceSamples();
  const total = samples.reduce((s, m) => s + (m.duration || 0), 0);
  const cats = new Set(samples.map((m) => m.cat).filter(Boolean));
  const missingCats = [...new Set(VOICE_SCRIPT.map((v) => v.cat))].filter((c) => !cats.has(c));
  const clipped = samples.filter((m) => m.quality?.clipping).length;
  const quiet = samples.filter((m) => m.quality?.tooQuiet).length;
  const todo = [];
  if (total < MIN_VOICE_SECONDS) todo.push(`nagraj jeszcze co najmniej ${Math.ceil(MIN_VOICE_SECONDS - total)} s czystej mowy (minimum do klonu: ${MIN_VOICE_SECONDS} s)`);
  else if (total < GOOD_VOICE_SECONDS) todo.push(`dla dobrej jakości dograj jeszcze ok. ${Math.ceil(GOOD_VOICE_SECONDS - total)} s (zalecane ${GOOD_VOICE_SECONDS} s)`);
  if (missingCats.length) todo.push(`brakuje rodzajów wypowiedzi: ${missingCats.join(', ')}`);
  if (clipped) todo.push(`${clipped} nagr. jest przesterowanych — mów dalej od mikrofonu`);
  if (quiet) todo.push(`${quiet} nagr. jest za cichych — mów bliżej telefonu`);
  return { count: samples.length, seconds: Math.round(total), ready: total >= MIN_VOICE_SECONDS && !missingCats.length, todo };
}

async function analyzeAudio(arrayBuffer) {
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    const ctx = new AC();
    const buf = await ctx.decodeAudioData(arrayBuffer.slice(0));
    const data = buf.getChannelData(0);
    let peak = 0, sum = 0, clip = 0;
    for (let i = 0; i < data.length; i++) { const v = Math.abs(data[i]); peak = Math.max(peak, v); sum += v * v; if (v > 0.985) clip++; }
    const rms = Math.sqrt(sum / data.length);
    ctx.close?.();
    return { duration: buf.duration, quality: { peak: +peak.toFixed(3), rms: +rms.toFixed(4), clipping: clip > data.length * 0.001, tooQuiet: rms < 0.01 } };
  } catch {
    return { duration: 0, quality: { undecodable: true } };
  }
}

export async function addVoiceFile(file, cat = 'import') {
  const ab = await file.arrayBuffer();
  const a = await analyzeAudio(ab);
  return store.putMedia({ kind: 'voice', cat, name: file.name, mime: file.type || guessMime(file.name), duration: a.duration, quality: a.quality, source: 'import' }, ab);
}

function guessMime(name) {
  const ext = String(name).split('.').pop().toLowerCase();
  return { wav: 'audio/wav', mp3: 'audio/mpeg', m4a: 'audio/mp4', ogg: 'audio/ogg', opus: 'audio/ogg', mp4: 'video/mp4', webm: 'audio/webm', aac: 'audio/aac' }[ext] || 'application/octet-stream';
}

let rec = null;
let chunks = [];
export async function startRecording() {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
  const mime = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/webm'].find((m) => window.MediaRecorder?.isTypeSupported?.(m)) || '';
  rec = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
  chunks = [];
  rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
  rec.start();
  return mime;
}
export async function stopRecording(cat, text) {
  if (!rec) return null;
  const r = rec; rec = null;
  const done = new Promise((res) => { r.onstop = res; });
  r.stop();
  await done;
  r.stream.getTracks().forEach((t) => t.stop());
  const blob = new Blob(chunks, { type: r.mimeType || 'audio/webm' });
  const ab = await blob.arrayBuffer();
  const a = await analyzeAudio(ab);
  return store.putMedia({ kind: 'voice', cat, text, mime: blob.type, duration: a.duration, quality: a.quality, source: 'nagranie w aplikacji' }, ab);
}
export const isRecording = () => !!rec;

export async function addPhoto(file, face) {
  const ab = await file.arrayBuffer();
  return store.putMedia({ kind: 'photo', name: file.name, mime: file.type || 'image/jpeg', face, primary: !photos().some((p) => p.primary) }, ab);
}

export async function setPrimaryPhoto(id) {
  for (const p of photos()) {
    if (!!p.primary !== (p.id === id)) {
      const bytes = await store.readMedia(p.id);
      await store.putMedia({ ...p, _blob: undefined, primary: p.id === id }, bytes.buffer);
    }
  }
}

export async function loadImage(id) {
  const m = store.get('media', id);
  const bytes = await store.readMedia(id);
  if (!bytes) return null;
  const url = URL.createObjectURL(new Blob([bytes], { type: m.mime || 'image/jpeg' }));
  const img = new Image();
  img.src = url;
  await img.decode();
  return { img, meta: m, url };
}
