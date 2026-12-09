// v0.4.0 — testy silników: emocje/akcje w strumieniu, wizemy, język, Agent Engine, Learning Engine, pakiet wizytówki.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { streamFilter, stripTags, guessEmotion, resolve } from '../src/emotion.js';
import { textToVisemes, visemeTimeline, weightsAt, estimateSpeechMs } from '../src/visemes.js';
import { detectLang } from '../src/lang.js';
import { normalize, linkFor, describe } from '../src/agent.js';
import { observedStats, statsSummary } from '../src/learning.js';
import { buildPublicPackage, findForbidden, DEFAULT_CARD } from '../src/card.js';
import { composeSystemPrompt, DEFAULT_BRAIN } from '../src/brains.js';

test('emocje: znacznik pocięty między fragmentami strumienia jest usuwany i zgłaszany', () => {
  const tags = []; const f = streamFilter((v, k) => tags.push([k, v]));
  let out = '';
  for (const d of ['[[emo', 'cja:radość]] Świetna', ' wiadomość! [', '[akcja:{"type":"call","phone":"+48 600 100 200"}]] Koniec.']) out += f.push(d);
  out += f.flush();
  assert.equal(out, 'Świetna wiadomość! Koniec.');
  assert.deepEqual(tags[0], ['emocja', 'radość']);
  assert.equal(tags[1][0], 'akcja');
  assert.equal(JSON.parse(tags[1][1]).type, 'call');
});

test('emocje: zwykły nawias kwadratowy nie znika; stripTags zwraca akcje', () => {
  const f = streamFilter(() => {});
  assert.equal(f.push('Tablica [1, 2] i [[x]] zostaje.') + f.flush(), 'Tablica [1, 2] i [[x]] zostaje.');
  const s = stripTags('[[emocja:troska]]Uwaga. [[akcja:{"type":"email","to":"a@b.pl"}]]');
  assert.equal(s.text, 'Uwaga. ');
  assert.deepEqual(s.tags, ['troska']);
  assert.equal(s.actions[0].to, 'a@b.pl');
  assert.equal(resolve('smile').expr, 'smile');
  assert.equal(guessEmotion('Niestety jest ryzyko.'), 'troska');
});

test('wizemy: PL, DE, AR, ZH dają oś czasu, wagi mapują na kształty ust ze skanu', () => {
  for (const [t, l] of [['Mama ma kota', 'pl'], ['Guten Tag', 'de'], ['مرحبا', 'ar'], ['你好吗', 'zh']]) {
    const tl = visemeTimeline(t, l, estimateSpeechMs(t, l));
    assert.ok(tl.length >= 2, `${l}: ${tl.length}`);
    assert.ok(tl[tl.length - 1].t1 > 400);
  }
  const tl = visemeTimeline('Ma', 'pl', 1000);
  const mid = (tl[1].t0 + tl[1].t1) / 2;
  assert.ok(weightsAt(tl, mid).jaw_open > 0.5); // „a” = otwarte usta
  assert.deepEqual(textToVisemes('mmm', 'pl').map((x) => x.v), ['M']);
});

test('język: wykrywanie 6 języków testów akceptacyjnych', () => {
  assert.equal(detectLang('Dzień dobry, czy jest dostępna linia?'), 'pl');
  assert.equal(detectLang('Hello, how can we work together?'), 'en');
  assert.equal(detectLang('Guten Tag, ich bin interessiert und bitte um Info.'), 'de');
  assert.equal(detectLang('Bonjour, je suis intéressé pour la ligne.'), 'fr');
  assert.equal(detectLang('مرحبا كيف حالك'), 'ar');
  assert.equal(detectLang('你好，我们有兴趣'), 'zh');
});

test('Agent: walidacja akcji — brak wymyślonych pól, tylko https, telefon oczyszczony', () => {
  const a = normalize({ type: 'email', to: 'jan@firma.pl', subject: 'Spotkanie', body: 'Cześć Jan' });
  assert.deepEqual(a.missing, []);
  assert.match(linkFor(a), /^mailto:jan@firma\.pl\?subject=Spotkanie&body=Cze%C5%9B%C4%87%20Jan$/);
  const w = normalize({ type: 'whatsapp', phone: '+48 600-100-200', body: 'Hej' });
  assert.equal(linkFor(w), 'https://wa.me/48600100200?text=Hej');
  assert.deepEqual(normalize({ type: 'email', to: 'nie-mail' }).missing, ['to']);
  assert.equal(normalize({ type: 'url', url: 'javascript:alert(1)' }).url, undefined);
  assert.equal(normalize({ type: 'rm -rf' }), null);
  const c = normalize({ type: 'calendar', title: 'Call z Lotharem', start: '2027-01-12T10:00:00+01:00', minutes: 45 });
  assert.match(linkFor(c), /dates=20270112T090000Z\/20270112T094500Z/);
  assert.match(describe(c).lines.join('\n'), /45 min/);
});

test('Learning: obserwacje stylu liczone lokalnie z wiadomości właściciela (nie z odpowiedzi ALTER)', () => {
  const msgs = [
    { role: 'user', content: 'Zrób ofertę dla Netto, krótko.', source: 'głos' },
    { role: 'user', content: 'Ile to kosztuje? 3 sztuki.', source: 'tekst' },
    { role: 'user', content: 'Napisz do Lothara po imieniu!', source: 'głos' },
    { role: 'assistant', content: 'Długa odpowiedź ALTER, której nie wolno liczyć jako stylu właściciela.' },
  ];
  const s = observedStats(msgs);
  assert.equal(s.count, 3);
  assert.equal(s.commandsPct, 67);
  assert.equal(s.questionsPct, 33);
  assert.equal(s.voicePct, 67);
  assert.match(statsSummary(s), /krótko i konkretnie/);
});

test('Wizytówka: eksport tylko zatwierdzonych pozycji; dane poufne blokują eksport', () => {
  const ok = buildPublicPackage({ ...DEFAULT_CARD, intro: 'Handel maszynami.', offers: [{ title: 'Linia', description: 'Sprawna', approved: true }, { title: 'Szkic', description: 'x', approved: false }] });
  assert.equal(ok.offers.length, 1);
  assert.equal(ok.schema, 'alter-card/1');
  assert.ok(!('phone' in ok.owner));
  assert.throws(() => buildPublicPackage({ ...DEFAULT_CARD, offers: [{ title: 'Linia', description: 'Nasza marża 20%', approved: true }] }), /marża/);
  assert.throws(() => buildPublicPackage({ ...DEFAULT_CARD, intro: 'klucz AIzaSyABCDEFGHIJKLMNOPQRSTUVWX' }), /klucz API/);
  assert.deepEqual(findForbidden('Purchase price 100k, commission 5%'), ['prowizja', 'cena zakupu']);
});

test('Mózg prywatny: zasady emocji, stylu i akcji trafiają do promptu', () => {
  const p = composeSystemPrompt({ brain: DEFAULT_BRAIN, mode: 'enhanced', memoryText: '', styleText: 'Jak negocjuję: krótko', actionsText: 'AKCJE: test' });
  assert.match(p, /\[\[emocja:NAZWA\]\]/);
  assert.match(p, /ZATWIERDZONY STYL/);
  assert.match(p, /AKCJE: test/);
});
