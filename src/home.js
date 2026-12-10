// ALTER HOME (moduł 01) — pulpit: Co się dzieje? Co wymaga mojej decyzji? Jakie możliwości mogę wykorzystać?
// Wszystkie pozycje liczone z rzeczywistych danych; każda prowadzi do ekranu, na którym można działać.
import * as store from './store.js';
import * as brainmap from './brainmap.js';
import { matches, STAGE_LABEL } from './sales.js';

export function dashboard(now = new Date()) {
  const day = now.toLocaleDateString('sv-SE');
  const in7 = now.getTime() + 7 * 86400000;
  const tasks = store.all('tasks').filter((t) => !['wykonane', 'anulowane'].includes(t.status));
  const todayTasks = tasks.filter((t) => t.remind_at && new Date(t.remind_at).toLocaleDateString('sv-SE') === day);
  const weekTasks = tasks.filter((t) => t.remind_at && new Date(t.remind_at).getTime() <= in7);
  const inst = store.all('instances');
  const activeInst = inst.filter((i) => i.status === 'aktywna');
  const projects = store.all('projects').filter((p) => p.status !== 'archiwum');
  const exams = store.all('health').filter((h) => h.kind === 'exam' && new Date(`${h.next_date}T09:00:00`).getTime() <= in7 + 23 * 86400000);
  const queueWaiting = store.all('queue').filter((q) => q.status === 'waiting_approval');
  const pending = brainmap.pendingAll();
  const verify = store.all('memories').filter((m) => m.status === 'do weryfikacji');
  const escal = inst.filter((i) => i.escalation);
  const style = store.get('settings', 'styleProposal')?.value;

  const now7 = now.getTime() - 7 * 86400000;
  const lastTouch = (c) => Math.max(new Date(c.updated_at || c.created_at).getTime(), ...store.all('sessions').filter((s) => s.partner_id === c.id).map((s) => new Date(s.created_at).getTime()), 0);
  const stale = store.all('clients').filter((c) => ['oferta', 'negocjacje', 'rozmowa'].includes(c.stage) && lastTouch(c) < now7);
  const cov = brainmap.coverage().filter((a) => !a.locked && a.active === 0);
  const goals = (store.get('settings', 'growthGoals')?.value || []).filter((g) => (g.progress || 0) < 100);

  const happening = [
    activeInst.length && { t: `Aktywne rozmowy: ${activeInst.length}`, d: activeInst.map((i) => i.name).slice(0, 4).join(', '), go: 'instances' },
    projects.length && { t: `Aktywne projekty: ${projects.length}`, d: projects.map((p) => p.name).slice(0, 4).join(', '), go: 'business' },
    { t: `Zadania na dziś: ${todayTasks.length}`, d: todayTasks.slice(0, 3).map((t) => t.title).join(' · ') || 'brak na dziś', go: 'tasks' },
    weekTasks.length && { t: `W ciągu 7 dni: ${weekTasks.length} terminów`, d: weekTasks.slice(0, 3).map((t) => t.title).join(' · '), go: 'tasks' },
    exams.length && { t: `Badania w ciągu 30 dni: ${exams.length}`, d: exams.map((e) => `${e.name} ${e.next_date}`).join(' · '), go: 'health' },
  ].filter(Boolean);
  const decide = [
    escal.length && { t: `Rozmowy do przejęcia: ${escal.length}`, d: escal.map((i) => `${i.name}: ${(i.escalation.reasons || []).join(', ')}`).join(' · '), go: 'instances', urgent: true },
    queueWaiting.length && { t: `Działania agenta czekają na Ciebie: ${queueWaiting.length}`, d: queueWaiting.slice(0, 3).map((q) => q.action?.title || q.action?.subject || q.action?.type).join(' · '), go: 'agent', urgent: true },
    pending.length && { t: `Nowa wiedza do zatwierdzenia: ${pending.length}`, d: pending.slice(0, 3).map((m) => m.content).join(' · '), go: 'brainmap' },
    verify.length && { t: `Sprzeczne wpisy do sprawdzenia: ${verify.length}`, d: verify.slice(0, 2).map((m) => m.content).join(' · '), go: 'memory' },
    style && { t: 'Propozycja Twojego stylu do akceptacji', d: 'Lustro osobowości', go: 'style' },
  ].filter(Boolean);
  const chances = [
    stale.length && { t: `Kontakty bez ruchu od 7 dni: ${stale.length}`, d: stale.slice(0, 4).map((c) => `${c.name}${c.company ? ` (${c.company})` : ''} — ${c.stage}`).join(' · '), go: 'business' },
    goals.length && { t: `Cele rozwoju w toku: ${goals.length}`, d: goals.slice(0, 3).map((g) => `${g.title} ${g.progress || 0}%`).join(' · '), go: 'learnhub' },
    cov.length && { t: `Obszary mózgu bez wiedzy: ${cov.length}`, d: `Naucz mnie: ${cov.slice(0, 4).map((a) => a.label).join(', ')}`, go: 'brainmap' },
  ].filter(Boolean);
  // ORDER 002: reprezentacje, ostatnia nauka, terminy płatności, okazje z dopasowań, stan usług
  const reps = store.all('reps').filter((r) => r.status === 'aktywna');
  if (reps.length) happening.push({ t: `Działające reprezentacje: ${reps.length}`, d: reps.map((r) => r.name).join(', '), go: 'factory' });
  const mats = store.all('materials').sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
  const teach = store.all('events').filter((e) => e.type === 'brain.teach').sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)))[0];
  if (mats[0] || teach) happening.push({ t: 'Ostatnia nauka', d: [mats[0] && `materiał „${mats[0].name}” (${mats[0].report?.proposed?.length || 0} propozycji)`, teach && `kreator: ${teach.detail?.type || 'nauka'}`].filter(Boolean).join(' · '), go: mats[0] ? 'ingest' : 'teach' });
  const due = store.all('deals').filter((d) => d.payment_due && d.stage !== 'płatność' && new Date(d.payment_due).getTime() <= in7);
  if (due.length) decide.push({ t: `Terminy płatności w ciągu 7 dni: ${due.length}`, d: due.map((d) => `${d.title} ${String(d.payment_due).slice(0, 10)}`).join(' · '), go: 'sales', urgent: due.some((d) => new Date(d.payment_due) < now) });
  const opp = projects.flatMap((p) => matches(p.id).filter((m) => m.score >= 80).map((m) => ({ ...m, project: p.name })));
  if (opp.length) chances.unshift({ t: `Dopasowania handlowe (≥80%): ${opp.length}`, d: opp.slice(0, 3).map((m) => `${m.buyer} ↔ ${m.product} (${m.project})`).join(' · '), go: 'sales' });
  const keys = store.get('settings', 'keys')?.value || {}; const bl = store.get('settings', 'blockedIntegrations')?.value || {};
  const hubCfg = store.get('settings', 'hub')?.value?.config?.['alter-voice'] || {}; const cst = store.get('settings', 'connectorState')?.value || {};
  const services = [
    { t: 'Modele AI', d: Object.keys(keys).filter((k) => keys[k] && !bl[k]).join(', ') || 'brak klucza — tylko funkcje lokalne', ok: Object.keys(keys).some((k) => keys[k] && !bl[k]), go: 'brain' },
    { t: 'Serwer głosu', d: bl.voice ? 'zablokowany' : hubCfg.url ? 'skonfigurowany (stan: Mój głos)' : 'nieskonfigurowany — głos systemu', ok: !!hubCfg.url && !bl.voice, go: 'voicepanel' },
    { t: 'Integracje', d: Object.entries(cst).filter(([, v]) => v.status === 'połączone').map(([k]) => k).join(', ') || 'brak połączonych', ok: Object.values(cst).some((v) => v.status === 'połączone'), go: 'connect' },
  ];
  return { happening, decide, chances, services, stages: STAGE_LABEL };
}
