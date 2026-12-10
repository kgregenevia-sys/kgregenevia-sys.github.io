// ALTER MIRROR — „Co ALTER już o mnie rozumie?” (ORDER 002, sekcja 6).
// Tylko dane: zatwierdzone elementy mózgu, policzalne cechy wypowiedzi, historia zmian.
// Hipotezy (wnioski AI czekające na decyzję) są pokazywane osobno. Bez diagnoz i bez typologii psychologicznych.
import * as store from './store.js';
import * as brainmap from './brainmap.js';
import { tokenize } from './memory.js';

const words = (s) => String(s || '').split(/\s+/).filter(Boolean).length;
const avg = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0);

/** Policzalne cechy wypowiedzi (bez interpretacji psychologicznej). */
export function messageStats(msgs) {
  if (!msgs.length) return null;
  const freq = new Map();
  for (const m of msgs) for (const t of new Set(tokenize(m.content))) freq.set(t, (freq.get(t) || 0) + 1);
  return {
    count: msgs.length,
    avgWords: Math.round(avg(msgs.map((m) => words(m.content))) * 10) / 10,
    questionShare: Math.round((msgs.filter((m) => /\?/.test(m.content)).length / msgs.length) * 100),
    firstNameGreeting: msgs.filter((m) => /^(?:[Cc]ześć|[Hh]ej|[Hh]i|[Hh]ello|[Hh]allo|[Dd]zień dobry)\s+\p{Lu}\p{Ll}+/u.test(String(m.content).trim())).length,
    topWords: [...freq.entries()].filter(([, n]) => n >= 2).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([w, n]) => `${w} (${n})`),
  };
}

export function understanding() {
  const act = store.all('memories').filter((m) => m.status === 'aktywny' && brainmap.scopeOf(m) !== 'zdrowotna');
  const inAreas = (ids) => act.filter((m) => ids.includes(brainmap.areaOf(m)));
  const fmt = (m) => ({ id: m.id, content: m.content, area: brainmap.area(brainmap.areaOf(m))?.label, source: m.source || '—', at: String(m.approved_at || m.created_at).slice(0, 10) });
  const sections = [
    { id: 'rozmowy', title: 'Jak prowadzisz rozmowy', items: inAreas(['komunikacja', 'negocjacje']) },
    { id: 'argumenty', title: 'Jakie argumenty stosujesz', items: act.filter((m) => m.teach === 'argumentacja' || /argument|zarzut|bo |ponieważ|dlatego/i.test(m.content)) },
    { id: 'decyzje', title: 'Jak podejmujesz decyzje', items: inAreas(['decyzje', 'rozumowanie']) },
    { id: 'priorytety', title: 'Twoje priorytety', items: inAreas(['planowanie', 'wartosci']) },
    { id: 'strategie', title: 'Strategie, które przynoszą rezultaty', items: act.filter((m) => m.category === 'sukcesy' || brainmap.areaOf(m) === 'doswiadczenie') },
  ].map((x) => ({ ...x, items: x.items.map(fmt) }));
  const own = store.all('messages').filter((m) => m.role === 'user');
  const ai = store.all('messages').filter((m) => m.role === 'assistant');
  const ownS = messageStats(own), aiS = messageStats(ai);
  const repeated = ownS ? ownS.topWords : [];
  const diff = ownS && aiS ? [
    `Twoje wiadomości: średnio ${ownS.avgWords} słów; odpowiedzi modelu: ${aiS.avgWords} słów.`,
    `Pytania: ${ownS.questionShare}% Twoich wiadomości, ${aiS.questionShare}% odpowiedzi modelu.`,
  ] : [];
  const byMonth = {};
  for (const m of act) { const k = String(m.approved_at || m.created_at).slice(0, 7); byMonth[k] = (byMonth[k] || 0) + 1; }
  const timeline = Object.entries(byMonth).sort().map(([month, n]) => ({ month, approved: n }));
  const hypotheses = store.all('memories').filter((m) => (m.status === 'oczekuje' && brainmap.originOf(m) === 'AI') || m.status === 'do weryfikacji').map(fmt);
  return { sections, behavior: { own: ownS, repeated }, diff, timeline, hypotheses, approvedTotal: act.length,
    note: 'To zestawienie zatwierdzonej wiedzy i policzalnych cech Twoich wiadomości — nie jest to diagnoza ani ocena psychologiczna.' };
}
