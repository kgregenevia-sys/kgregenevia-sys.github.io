// rc.6 — fragmenty wypowiedzi (poprawka jednego fragmentu bez ponownej syntezy całości), sklejanie WAV, AAC (ADTS → MP4).
import 'fake-indexeddb/auto';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} };
const store = await import('../src/store.js');
const net = await import('../src/net.js');
const mail = await import('../src/mail.js');
const vm = await import('../src/videomail.js');
const apihub = await import('../src/apihub.js');
await store.init(); await store.setupPin('2468');
const wav = (ms, sr = 24000) => { const n = Math.round(sr * ms / 1000); const b = new ArrayBuffer(44 + n * 2); const v = new DataView(b); const s = (o, t) => [...t].forEach((c, k) => v.setUint8(o + k, c.charCodeAt(0)));
  s(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); s(8, 'WAVE'); s(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, sr, true); v.setUint32(28, sr * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); s(36, 'data'); v.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) v.setInt16(44 + i * 2, Math.round(Math.sin(i / 7) * 8000), true); return new Uint8Array(b); };
const TTS = [];
net._setTransport(async (url, o) => { if (url.endsWith('/tts')) { const j = JSON.parse(o.body); TTS.push({ text: j.text, idem: o.headers['idempotency-key'] }); return { status: 200, data: wav(500 + j.text.length * 10), headers: { 'X-Audio-Seconds': String((500 + j.text.length * 10) / 1000), 'X-Audio-Rms': '0.1' } }; } return { status: 404, data: {} }; });
await apihub.setEngineConfig('alter-voice', { url: 'http://voice.example', token: 'SYNTHETIC-T' });

test('F1 podział wypowiedzi na fragmenty (zdania), sklejanie WAV z pauzą 140 ms', () => {
  assert.deepEqual(vm.splitScript('Cześć Klaus. Cena to 1,2 mln EUR! Dzwonię jutro?'), ['Cześć Klaus.', 'Cena to 1,2 mln EUR!', 'Dzwonię jutro?']);
  const m = vm.concatWav([wav(1000).buffer, wav(500).buffer]); const v = new DataView(m);
  assert.equal(v.getUint32(40, true), (24000 + 12000 + Math.round(24000 * 0.14)) * 2); assert.equal(v.getUint32(24, true), 24000);
  assert.throws(() => vm.concatWav([wav(100, 24000).buffer, wav(100, 16000).buffer]), /różne parametry/);
});

test('F2 nagranie: każdy fragment osobno; poprawka JEDNEGO fragmentu = jedna nowa synteza, reszta zachowana', async () => {
  const acc = await mail.addAccount({ kind: 'resend', address: 'biuro@firma.example', displayName: 'Test' });
  const d = await mail.createDraft(acc.id, { kind: 'wideo', to: 'klaus@handel.example', lang: 'de' });
  await store.put('mail', { ...mail.message(d.id), lang: 'de', script: 'Hallo Klaus. Der Preis beträgt 1,2 Mio. EUR. Ich rufe dich morgen an.' });
  await vm.renderVoice(d.id);
  assert.equal(TTS.length, 3, 'trzy fragmenty = trzy syntezy'); assert.ok(TTS.every((t) => t.idem), 'każda z kluczem zadania (ochrona przed podwójnym liczeniem)');
  const v1 = mail.message(d.id); assert.ok(v1.voice_media); assert.equal(vm.segments(d.id).filter((x) => x.media_id).length, 3);
  await vm.updateSegment(d.id, 1, 'Der Preis beträgt 1,1 Mio. EUR.');
  assert.equal(mail.message(d.id).voice_media, null, 'stary głos całości unieważniony'); assert.match(mail.message(d.id).script, /1,1 Mio/);
  await vm.renderVoice(d.id);
  assert.equal(TTS.length, 4, 'tylko zmieniony fragment policzony ponownie'); assert.equal(TTS.at(-1).text, 'Der Preis beträgt 1,1 Mio. EUR.');
  await vm.renderSegment(d.id, 2, { force: true }); assert.equal(TTS.length, 5); assert.notEqual(TTS.at(-1).idem, TTS[2].idem, 'świadome ponowienie = nowy klucz zadania');
  await vm.renderVoice(d.id); assert.equal(TTS.length, 5, 'złożenie całości bez nowej syntezy');
});

test('F3 AAC: ramki ADTS z ffmpeg → surowe ramki + AudioSpecificConfig (AAC-LC 48 kHz mono)', async () => {
  const { parseAdts } = await import('../src/video.js');
  const adts = execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'sine=f=440:d=1', '-ac', '1', '-ar', '48000', '-c:a', 'aac', '-b:a', '96k', '-f', 'adts', 'pipe:1']);
  const a = parseAdts(new Uint8Array(adts)); assert.equal(a.sampleRate, 48000); assert.equal(a.channels, 1);
  assert.deepEqual([...a.asc], [0x11, 0x88]); assert.ok(a.frames.length >= 46 && a.frames.length <= 50, `${a.frames.length} ramek ≈ 1 s`);
  assert.ok(a.frames.every((f) => f[0] !== 0xff || (f[1] & 0xf0) !== 0xf0 || f.length < 50), 'ramki bez nagłówków ADTS');
});
