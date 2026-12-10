// Centrum równoległych rozmów (ORDER 002, sekcja 8): wszystkie aktywne rozmowy naraz — z danych, bez zgadywania.
import * as store from './store.js';
import * as inst from './instances.js';
import * as agr from './agreements.js';
import * as nego from './negotiator.js';

const CONF_Q = /(cen[aęy] zakupu|einkaufspreis|purchase price|marż|marge|margin|prowizj|provision|commission|dostawc|supplier|lieferant|سعر الشراء|进价)/i;
const PRICE = /\d+(?:[.,]\d+)?\s*(€|eur|pln|zł|usd|\$)/i;

export function stageOf(i, ms) {
  if (i.status === 'zakończona') return 'Zakończona';
  if (i.taken_over) return 'Prowadzisz Ty';
  if (i.status !== 'aktywna') return 'Wstrzymana';
  if (i.escalation) return 'Do przejęcia (eskalacja)';
  if (agr.forInstance(i.id).length) return 'Ustalenia';
  if (ms.some((m) => PRICE.test(m.content))) return 'Negocjacje cenowe';
  return ms.length ? 'Rozpoznanie potrzeb' : 'Otwarcie';
}

export function riskOf(i, ms) {
  const reasons = [];
  if (i.escalation) reasons.push(...(i.escalation.reasons || ['eskalacja']));
  const blocked = ms.filter((m) => m.blocked).length; if (blocked) reasons.push(`zatrzymane odpowiedzi: ${blocked}`);
  if (ms.some((m) => m.role === 'user' && CONF_Q.test(m.content))) reasons.push('rozmówca pyta o dane poufne');
  const c = nego.normalizeCard(i.control || {}); if (ms.some((m) => PRICE.test(m.content)) && !c.priceMin) reasons.push('rozmowa o cenie bez ustalonej ceny minimalnej');
  const level = i.escalation || blocked ? 'wysokie' : reasons.length ? 'średnie' : 'niskie';
  return { level, reasons };
}

export function pendingOf(i, ms) {
  const out = [];
  if (i.escalation) out.push(`Przejmij rozmowę: ${(i.escalation.reasons || []).join(', ')}`);
  const last = ms.at(-1);
  if (last?.role === 'assistant' && !last.blocked && ['zatwierdzenie', 'przygotowanie'].includes(last.mode)) out.push('Zatwierdź i wyślij przygotowaną odpowiedź');
  if (last?.role === 'assistant' && last.blocked) out.push('Popraw zatrzymaną odpowiedź');
  return out;
}

export function nextStepOf(i, ms) {
  const c = nego.normalizeCard(i.control || {}); const st = stageOf(i, ms);
  if (st.startsWith('Do przejęcia')) return 'Przejmij rozmowę i odpowiedz osobiście.';
  if (st === 'Wstrzymana' || st === 'Zakończona' || st === 'Prowadzisz Ty') return '—';
  if (!ms.length) return c.initiative >= 7 ? 'Otwórz rozmowę: ustal cel i zapytaj o osobę decyzyjną.' : 'Poczekaj na pierwszą wiadomość rozmówcy.';
  if (ms.at(-1).role === 'user') return 'Odpowiedz (ALTER przygotuje odpowiedź w granicach karty).';
  if (st === 'Negocjacje cenowe') return c.priceMin ? `Trzymaj cenę min. ${c.priceMin} ${c.currency}; ustępstwo tylko za wolumen lub przedpłatę.` : 'Ustal cenę minimalną w karcie sterowania.';
  if (st === 'Ustalenia') return 'Potwierdź ustalenia na piśmie (mail) i zaplanuj następny krok.';
  return 'Czekaj na odpowiedź rozmówcy; przypomnij się po 2 dniach.';
}

export function overview() {
  const reps = new Map(store.all('reps').map((r) => [r.id, r]));
  return inst.list().filter((i) => i.status !== 'usunięta').map((i) => {
    const ms = inst.messages(i.id).filter((m) => ['user', 'assistant', 'note'].includes(m.role));
    const c = nego.normalizeCard(i.control || {}); const lastGuest = [...ms].reverse().find((m) => m.role === 'user');
    return { id: i.id, partner: i.partner || c.partner || '—', lang: i.lang, rep: i.rep_id ? reps.get(i.rep_id)?.name || 'usunięta' : 'bez reprezentacji (starsza instancja)', goal: c.goal || i.task || '—', stage: stageOf(i, ms), status: i.status, takenOver: !!i.taken_over,
      last: ms.at(-1) || null, lastGuest: lastGuest || null, translation: lastGuest?.translation_pl || null, agreements: agr.forInstance(i.id), risk: riskOf(i, ms), pending: pendingOf(i, ms), next: nextStepOf(i, ms), messages: ms.length };
  });
}
