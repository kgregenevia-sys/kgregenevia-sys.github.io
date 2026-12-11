// Ekrany: Podsumowanie tygodnia (17), Akademia — kursy i quizy (19), Tłumacz rozmowy na żywo (9).
import { h, toast, sec, fmtDate } from './kit.js';
import * as store from '../store.js';
import * as weekly from '../weekly.js';
import * as academy from '../academy.js';
import * as interp from '../interpreter.js';
import { LANGS } from '../lang.js';

export function renderWeekly(app) {
  return (m) => {
    const d = weekly.weekData(); const last = store.get('settings', 'weeklyLast')?.value;
    m.append(h('h2', {}, 'Podsumowanie tygodnia'), h('pre', { class: 'mail-body card', 'data-weekly': '' }, weekly.weekText(d)),
      last ? sec(`Opis ALTER · ${fmtDate(last.at)}`, h('div', { class: 'mail-body' }, last.text)) : null,
      h('button', { class: 'primary', 'data-weekly-ai': '', onclick: async (e) => { e.target.disabled = true; e.target.textContent = 'Piszę…'; try { await weekly.narrative(); } catch (err) { toast(err.message); } app.renderTab(); } }, '🤖 Opisz mój tydzień'),
      h('div', { class: 'muted' }, 'Opis powstaje wyłącznie z liczb powyżej — model nie dostaje treści rozmów ani maili.'));
  };
}

export function renderAcademy(app) {
  return (m) => {
    const ui = (app.ui.acad ||= { open: null, lesson: 0, ans: {}, res: null });
    const list = academy.courses(); const due = academy.dueReviews();
    m.append(h('h2', {}, 'Akademia'), h('div', { class: 'muted' }, 'Krótkie kursy z quizami. Błędne odpowiedzi wracają w powtórkach po 1, 3 i 7 dniach.'));
    const c = ui.open && store.get('courses', ui.open);
    if (c) {
      const l = c.lessons[ui.lesson]; const pr = academy.courseProgress(c);
      m.append(h('button', { class: 'ghost', onclick: () => { ui.open = null; ui.res = null; app.renderTab(); } }, '← Kursy'), h('h3', {}, c.title), h('div', { class: 'muted' }, `Ukończone lekcje: ${pr.passed}/${pr.of}`),
        h('div', { class: 'chips' }, ...c.lessons.map((x, i) => h('button', { class: `chip ${i === ui.lesson ? 'on' : ''}`, onclick: () => { ui.lesson = i; ui.ans = {}; ui.res = null; app.renderTab(); } }, `${(c.progress?.[i] || 0) >= 70 ? '✓ ' : ''}${i + 1}. ${x.title}`))),
        sec(l.title, h('div', { class: 'mail-body', 'data-lesson': '' }, l.content)),
        sec('Quiz', ...l.quiz.map((q, i) => h('div', { class: 'list-item', 'data-q': i }, h('b', {}, `${i + 1}. ${q.q}`), ...q.options.map((o, k) => h('label', { class: `chip ${ui.res ? (k === q.correct ? 'on' : ui.ans[i] === k ? 'bad' : '') : ui.ans[i] === k ? 'on' : ''}`, style: 'display:block;margin:3px 0' }, h('input', { type: 'radio', name: `q${i}`, value: k, checked: ui.ans[i] === k, disabled: !!ui.res, onchange: () => { ui.ans[i] = k; } }), ` ${o}`)),
          ui.res ? h('div', { class: ui.res.results[i].ok ? 'ok-text' : 'bad-text' }, `${ui.res.results[i].ok ? '✓' : '✗'} ${q.why || ''}`) : null)),
          ui.res ? h('div', { 'data-score': ui.res.score }, h('b', {}, `Wynik: ${ui.res.score}% ${ui.res.passed ? '— zaliczone' : '— powtórz lekcję'}`)) : h('button', { class: 'primary', 'data-check': '', onclick: async () => { if (Object.keys(ui.ans).length < l.quiz.length) return toast('Odpowiedz na wszystkie pytania.'); ui.res = await academy.answerQuiz(c.id, ui.lesson, l.quiz.map((_, i) => ui.ans[i])); app.renderTab(); } }, 'Sprawdź')));
      return;
    }
    if (due.length) m.append(sec(`Powtórki na dziś (${due.length})`, ...due.slice(0, 5).map((r) => h('div', { class: 'list-item' }, h('b', {}, r.question?.q || ''), ...r.question.options.map((o, k) => h('button', { class: 'chip', onclick: async () => { const x = await academy.answerReview(r.course, r.lesson, r.q, k); toast(x.ok ? (x.done ? 'Opanowane ✓' : 'Dobrze — wróci za kilka dni') : `Nie — poprawna: ${r.question.options[r.question.correct]}`); app.renderTab(); } }, o))))));
    const topic = h('input', { placeholder: 'Temat, np. „Niemiecki w negocjacjach handlowych”', 'data-topic': '' });
    const lang = h('select', {}, h('option', { value: 'pl' }, 'materiał po polsku'), ...Object.entries(LANGS).filter(([k]) => k !== 'pl').map(([k, l]) => h('option', { value: k }, `materiał: ${l.label}`)));
    const fk = h('input', { type: 'checkbox', style: 'width:auto;margin-right:6px' });
    m.append(sec('Nowy kurs', topic, lang, h('label', { style: 'display:flex;align-items:center;margin:6px 0' }, fk, 'na podstawie mojej zatwierdzonej wiedzy'), h('button', { class: 'primary', 'data-create-course': '', onclick: async (e) => { if (!topic.value.trim()) return toast('Wpisz temat.'); e.target.disabled = true; e.target.textContent = 'Tworzę kurs…'; try { const x = await academy.createCourse(topic.value, { lang: lang.value, fromKnowledge: fk.checked }); app.ui.acad.open = x.id; app.ui.acad.lesson = 0; } catch (err) { toast(err.message); } app.renderTab(); } }, 'Utwórz kurs')),
      ...list.map((x) => { const pr = academy.courseProgress(x); return h('div', { class: 'list-item', 'data-course': x.id, onclick: () => { ui.open = x.id; ui.lesson = 0; ui.ans = {}; ui.res = null; app.renderTab(); } }, h('b', {}, x.title), h('div', { class: 'muted' }, `${x.lessons.length} lekcji · ukończone ${pr.passed}/${pr.of} · ${fmtDate(x.created_at)}`)); }));
  };
}

export function renderInterpreter(app) {
  return (m) => {
    const ui = (app.ui.interp ||= { lang: 'de', busy: '' });
    const sel = h('select', { 'data-partner-lang': '' }, ...interp.langs().map((l) => h('option', { value: l.code, selected: l.code === ui.lang }, l.label))); sel.onchange = () => { ui.lang = sel.value; };
    const status = h('div', { class: 'muted', 'data-interp-status': '' }, ui.busy);
    const turn = async (who) => {
      const voice = await import('../voice.js'); const src = who === 'ja' ? 'pl' : ui.lang;
      status.textContent = who === 'ja' ? 'Słucham Ciebie (po polsku)…' : `Słucham rozmówcy (${LANGS[ui.lang].label})…`;
      voice.configure({ lang: LANGS[src].bcp });
      try {
        await voice.listenOnce(async (text) => {
          if (!text) { status.textContent = 'Nic nie usłyszałem.'; return; }
          status.textContent = 'Tłumaczę…';
          try { await interp.translateTurn(text, { who, partnerLang: ui.lang, speak: (t, l) => voice.speak(t, { lang: l }) }); status.textContent = ''; } catch (e) { status.textContent = `Nie udało się: ${e.message}`; }
          voice.configure({ lang: 'pl-PL' }); app.renderTab();
        });
      } catch (e) { status.textContent = e.message; voice.configure({ lang: 'pl-PL' }); }
    };
    m.append(h('h2', {}, 'Tłumacz rozmowy na żywo'), h('div', { class: 'muted' }, 'Naciśnij, kto mówi. ALTER rozpoznaje mowę, tłumaczy i wypowiada tłumaczenie. Czasy każdej tury trafiają do pomiarów rozmowy.'),
      h('label', {}, 'Język rozmówcy ', sel),
      h('div', { class: 'row', style: 'gap:8px;margin:10px 0' }, h('button', { class: 'primary', style: 'flex:1;padding:18px', 'data-me': '', onclick: () => turn('ja') }, '🎙 Mówię ja (PL)'), h('button', { style: 'flex:1;padding:18px', 'data-partner': '', onclick: () => turn('rozmowca') }, '🎙 Mówi rozmówca')),
      status,
      sec('Przebieg', ...interp.history().slice(-12).reverse().map((r) => h('div', { class: 'list-item' }, h('div', { class: 'muted' }, `${r.who === 'ja' ? 'Ja' : 'Rozmówca'} · ${r.from}→${r.to} · ${(r.ms / 1000).toFixed(1)} s`), h('div', {}, r.text), h('b', {}, r.translation)))));
  };
}
