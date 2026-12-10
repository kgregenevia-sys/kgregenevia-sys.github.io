// „Przygotuj mnie do rozmowy” (ORDER 002, sekcja 9) — zestawienie z danych: co wiadomo o rozmówcy, historia kontaktu,
// cel, możliwe pytania, ryzyka, argumenty, alternatywy. Bez wymyślania: każdy punkt ma źródło w danych lub w karcie.
import * as store from './store.js';
import * as brainmap from './brainmap.js';
import * as nego from './negotiator.js';
import { forInstance } from './agreements.js';
import { riskOf } from './convcenter.js';

const fold = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
const QUESTIONS = {
  price: 'Jaka jest Państwa cena / jaki rabat przy większym wolumenie?', delivery: 'Jaki jest najwcześniejszy termin dostawy?', payment: 'Jakie są warunki płatności?',
  exclusive: 'Czy możemy dostać wyłączność na rynek?', samples: 'Czy możliwe są próbki?', decision: 'Kto podejmuje decyzję i jaki jest jej termin?',
};

export function prepBrief(instanceId) {
  const i = store.get('instances', instanceId); if (!i) throw new Error('Brak rozmowy.');
  const c = nego.normalizeCard(i.control || {}); const partner = i.partner || c.partner || '';
  const keys = fold(partner).split(/[\s,—-]+/).filter((w) => w.length >= 3);
  const mentions = (txt) => keys.some((k) => fold(txt).includes(k));
  const known = [
    ...store.all('memories').filter((m) => m.status === 'aktywny' && brainmap.scopeOf(m) !== 'zdrowotna' && mentions(m.content)).map((m) => ({ text: m.content, source: m.source || 'pamięć' })),
    ...store.all('clients').filter((x) => mentions(`${x.name} ${x.company || ''}`)).map((x) => ({ text: `Klient w rejestrze: ${x.name}${x.company ? ` (${x.company})` : ''}${x.notes ? ` — ${x.notes}` : ''}`, source: 'rejestr klientów' })),
  ];
  const sameP = store.all('instances').filter((x) => x.id !== i.id && keys.length && mentions(`${x.partner || ''} ${x.name}`));
  const ms = store.all('sessions').filter((m) => m.instance_id === i.id || sameP.some((x) => x.id === m.instance_id)).sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)));
  const history = { conversations: 1 + sameP.length, messages: ms.length, first: ms[0]?.created_at || null, last: ms.at(-1)?.created_at || null, recent: ms.slice(-4).map((m) => `${m.role === 'user' ? 'Rozmówca' : m.role === 'note' ? 'Notatka' : 'ALTER'}: ${String(m.content).slice(0, 160)}`) };
  const guest = ms.filter((m) => m.role === 'user').map((m) => fold(m.content)).join(' ');
  const qs = [];
  if (/rabat|discount|rabatt|cen|price|preis/.test(guest) || c.priceMin) qs.push(QUESTIONS.price);
  if (/dostaw|deliver|liefer/.test(guest) || /dostaw/.test(fold(c.goal))) qs.push(QUESTIONS.delivery);
  if (!c.paymentTerms || /płat|payment|zahlung/.test(guest)) qs.push(QUESTIONS.payment);
  if (/wyłącz|exclusiv/.test(guest)) qs.push(QUESTIONS.exclusive);
  qs.push(QUESTIONS.decision); if (/prob|sample|muster/.test(guest)) qs.push(QUESTIONS.samples);
  const r = riskOf(i, store.all('sessions').filter((m) => m.instance_id === i.id));
  const risks = [...r.reasons];
  if (!c.priceMin) risks.push('Brak ceny minimalnej w karcie — ALTER nie ma dolnej granicy.');
  if (!c.secrets.length) risks.push('Nie wpisano wartości poufnych (cena zakupu, marża, dostawca) — kontrola wycieku działa tylko na słowa kluczowe.');
  if (forInstance(i.id).length) risks.push(`Ustalenia w rejestrze: ${forInstance(i.id).map((a) => `${a.kind} ${a.value}`).join(', ')} — pilnuj spójności.`);
  const args = store.all('memories').filter((m) => m.status === 'aktywny' && ['negocjacje', 'komunikacja'].includes(brainmap.areaOf(m)) && brainmap.scopeOf(m) !== 'poufna').slice(-6).map((m) => ({ text: m.content, source: m.source || 'mózg' }));
  if (c.strategy) args.unshift({ text: `Strategia z karty: ${c.strategy}`, source: 'karta' });
  if (c.concessions) args.push({ text: `Możliwe ustępstwo (tylko za coś w zamian): ${c.concessions}`, source: 'karta' });
  const alternatives = [c.alternatives ? `Twoja alternatywa: ${c.alternatives}` : null, c.endConditions ? `Kiedy kończysz: ${c.endConditions}` : null,
    ...store.all('demands').filter((d) => d.status !== 'zamknięte' && keys.every((k) => !fold(d.buyer || '').includes(k))).slice(0, 3).map((d) => `Inny zainteresowany: ${d.buyer || 'kupujący'} — ${d.need || d.product || ''}`)].filter(Boolean);
  return { partner, goal: c.goal || i.task || '—', expected: c.expected || '—', known, history, questions: qs, risks, arguments: args, alternatives: alternatives.length ? alternatives : ['Brak zapisanej alternatywy — dopisz ją w karcie (pole „Alternatywy”), żeby wiedzieć, kiedy odejść od stołu.'] };
}
