// ALTER — podsumowanie tygodnia (moduł 17). Liczby wyłącznie z Twoich danych; opis modelu opcjonalny i oparty tylko na tych liczbach.
import * as store from './store.js';

const inWeek = (d, from, to) => { const t = Date.parse(d || ''); return t >= from && t < to; };
export function weekData(now = new Date(), { days = 7 } = {}) {
  const to = now.getTime(), from = to - days * 86400000; const w = (x) => inWeek(x.created_at || x.ts || x.at || x.date, from, to);
  const all = (c) => store.all(c).filter(w);
  const msgs = all('messages'); const mail = all('mail'); const tasks = store.all('tasks');
  const costs = all('costs'); const usd = costs.reduce((s, c) => s + (c.usd || 0), 0);
  const agent = store.all('agentmsgs').filter((x) => x.kind === 'task' && w(x));
  const sales = all('events').filter((e) => /^sales\./.test(e.type || ''));
  return {
    from: new Date(from).toISOString(), to: new Date(to).toISOString(),
    conversations: { mine: msgs.filter((m) => m.role === 'user').length, replies: msgs.filter((m) => m.role === 'assistant').length },
    memory: { added: all('memories').length, approved: all('memories').filter((m) => m.status === 'aktywny').length },
    tasks: { done: tasks.filter((t) => t.done && inWeek(t.done_at || t.updated_at, from, to)).length, open: tasks.filter((t) => !t.done).length, overdue: tasks.filter((t) => !t.done && t.due && Date.parse(t.due) < to).length },
    mail: { received: mail.filter((m) => m.folder === 'inbox').length, sent: mail.filter((m) => m.folder === 'sent').length, drafts: store.all('mail').filter((m) => m.folder === 'draft').length, bounced: mail.filter((m) => m.status === 'bounced').length },
    videos: all('videos').length,
    agents: { tasks: agent.length, verified: agent.filter((t) => t.status === 'zweryfikowane').length, escalations: agent.filter((t) => t.status === 'eskalacja').length },
    sales: { events: sales.length },
    profiles: { approved: store.all('profiles').filter((p) => p.approved_at && inWeek(p.approved_at, from, to)).length },
    costs: { usd: Math.round(usd * 100) / 100, calls: costs.length },
  };
}
export function weekText(d) {
  return [`Tydzień ${d.from.slice(0, 10)} – ${d.to.slice(0, 10)}`,
    `• Rozmowy: ${d.conversations.mine} Twoich wiadomości, ${d.conversations.replies} odpowiedzi ALTER`,
    `• Pamięć: +${d.memory.added} wpisów (${d.memory.approved} zatwierdzonych)`,
    `• Zadania: ${d.tasks.done} wykonanych, ${d.tasks.open} otwartych${d.tasks.overdue ? `, ${d.tasks.overdue} po terminie` : ''}`,
    `• Poczta: ${d.mail.received} odebranych, ${d.mail.sent} wysłanych, ${d.mail.drafts} szkiców${d.mail.bounced ? `, ${d.mail.bounced} odrzuconych` : ''}`,
    `• Wiadomości wideo: ${d.videos}`, `• Agenci: ${d.agents.tasks} zadań, ${d.agents.verified} zweryfikowanych, ${d.agents.escalations} czeka na Ciebie`,
    `• Koszt AI: ${d.costs.usd} USD (${d.costs.calls} wywołań)`].join('\n');
}
/** Opis tygodnia przez model — dostaje WYŁĄCZNIE liczby powyżej (bez treści rozmów i maili). */
export async function narrative({ signal } = {}) {
  const d = weekData(); const { callModel } = await import('./engine.js');
  const r = await callModel({ tier: 'economy', system: 'Na podstawie liczb napisz PO POLSKU krótkie podsumowanie tygodnia właściciela (max 6 zdań): co poszło, co zaległe, jeden konkretny następny krok. Nie dopisuj faktów spoza liczb.', user: weekText(d), purpose: 'weekly', signal, maxTokens: 400 });
  await store.setSetting('weeklyLast', { text: r.text, data: d, model: r.model, at: new Date().toISOString() });
  return { text: r.text, data: d, model: r.model };
}
