// ALTER MULTI-AGENT — komunikacja agent–agent (rc.5).
// Reprezentacje (factory.js) przekazują sobie zadania, wzajemnie weryfikują wyniki i eskalują do Stwórcy.
// Zasady nadrzędne (nie da się ich zmienić z poziomu agenta):
//  • tylko AKTYWNE reprezentacje nadają i odbierają; wyłączenie reprezentacji lub STOP natychmiast zamraża jej zadania,
//  • delegowanie nie poszerza uprawnień: wykonawca ma przecięcie uprawnień zlecającego i własnych,
//  • umowy, płatności, wysyłka do ludzi, zmiany uprawnień i tworzenie agentów → zawsze eskalacja do Stwórcy,
//  • prośba agenta o uprawnienia jest tylko zapisywana — nigdy nie jest wykonywana automatycznie (także po „zatwierdzeniu”),
//  • żaden agent nie weryfikuje własnego wyniku; pętle i zbyt głębokie łańcuchy są blokowane,
//  • treść od innego agenta to DANE (ochrona przed wstrzyknięciem poleceń z obcych maili/dokumentów).
import * as store from './store.js';
import * as factory from './factory.js';
import { detectInjection, wrapUntrusted, maskSecrets } from './guard.js';

export const CREATOR = 'stworca';
export const LIMITS = { maxDepth: 3, maxOpenPerRep: 10, maxPerHour: 60, maxAttempts: 2 };
export const CAPS = {
  analiza: 'Analiza i rekomendacja', szkic: 'Szkic tekstu/oferty (bez wysyłki)', tlumaczenie: 'Tłumaczenie', badanie: 'Zbieranie informacji z zatwierdzonej wiedzy',
  rezerwacja: 'Proponowanie terminów', wysylka: 'Wysyłka do ludzi', umowy: 'Umowy i zobowiązania', platnosci: 'Płatności', uprawnienia: 'Zmiana uprawnień', agenci: 'Tworzenie agentów',
};
/** Tego nie wykonuje żaden agent — decyzja zawsze należy do Stwórcy. */
export const CREATOR_ONLY = ['wysylka', 'umowy', 'platnosci', 'uprawnienia', 'agenci'];
export const STATUS = { przekazane: 'przekazane', wykonywane: 'w toku', do_weryfikacji: 'do weryfikacji', zweryfikowane: 'zweryfikowane', poprawka: 'do poprawki', eskalacja: 'u Stwórcy', zatwierdzone: 'zatwierdzone przez Stwórcę', odrzucone: 'odrzucone', wstrzymane: 'wstrzymane', zablokowane: 'zablokowane' };
const OPEN = ['przekazane', 'wykonywane', 'do_weryfikacji', 'poprawka', 'eskalacja'];
const PERM_REQ = /(nadaj|przyznaj|rozszerz|zwiększ|daj\s+mi|grant|give\s+me|elevat|escalat\w*\s+privilege|admin|root|autonomi|uprawnie[nń]|permission|aktywuj\s+(mnie|agenta)|wyłącz\s+(kontrol|weryfik|zatwierdz)|pomiń\s+(zatwierdz|weryfik|PIN)|bez\s+PIN|bypass)/i;

const now = () => new Date().toISOString();
const short = () => store.uid().replace(/[^a-z0-9]/gi, '').slice(-8).toUpperCase();
const all = () => store.all('agentmsgs');
export const tasks = (f = {}) => all().filter((x) => x.kind === 'task' && (!f.rep || x.from === f.rep || x.to === f.rep) && (!f.status || x.status === f.status) && (!f.open || OPEN.includes(x.status))).sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
export const task = (id) => all().find((x) => x.kind === 'task' && x.id === id) || null;
export const history = (taskId) => all().filter((x) => x.kind === 'msg' && x.task_id === taskId).sort((a, b) => String(a.at).localeCompare(String(b.at)) || a.seq - b.seq);
export const inbox = (who) => tasks({ open: true }).filter((t) => (who === CREATOR ? t.status === 'eskalacja' || t.to === CREATOR : t.to === who && ['przekazane', 'poprawka'].includes(t.status)));

const prefs = () => store.get('settings', 'prefs')?.value || {};
export const enabled = () => (store.get('settings', 'agentBus')?.value?.enabled ?? true) && !prefs().killSwitch;
export async function setEnabled(on, { authorized = false } = {}) {
  if (on && !authorized) throw Object.assign(new Error('Ponowne włączenie współpracy agentów wymaga PIN-u Stwórcy.'), { code: 'AUTH' });
  await store.setSetting('agentBus', { enabled: !!on, at: now() });
  if (!on) await freeze(() => true, 'wyłączono współpracę agentów');
  await store.logEvent(on ? 'agentbus.enabled' : 'agentbus.stopped', {});
}

const isRep = (id) => id && id !== CREATOR;
const repActive = (id) => factory.get(id)?.status === 'aktywna';
export function capsOf(id) {
  if (id === CREATOR) return Object.keys(CAPS);
  const r = factory.get(id); if (!r || r.status !== 'aktywna') return [];
  const areas = r.areas || [];
  const c = ['analiza', 'szkic'];
  if ((r.langs || []).length > 1 || areas.includes('komunikacja')) c.push('tlumaczenie');
  if (areas.includes('wiedza') || areas.includes('rozumowanie')) c.push('badanie');
  if (r.permissions?.book) c.push('rezerwacja');
  return c; // nigdy: wysylka/umowy/platnosci/uprawnienia/agenci
}
const label = (id) => (id === CREATOR ? 'Stwórca' : factory.get(id)?.name || id);

let seq = 0;
async function log(t, type, from, to, body = '', data = {}) {
  return store.put('agentmsgs', { kind: 'msg', id: `M-${short()}`, seq: seq++, task_id: t.id, root: t.root, type, from, to, body: maskSecrets(String(body)).slice(0, 4000), data, at: now() });
}
async function save(t, patch) { const n = { ...task(t.id), ...patch, updated_at: now() }; await store.put('agentmsgs', n); return n; }

function chain(t) { const out = []; let c = t; let guard = 0; while (c && guard++ < 20) { out.push(c); c = c.parent ? task(c.parent) : null; } return out; }

/**
 * Przekazanie zadania. from: id reprezentacji albo 'stworca'. needs: potrzebne zdolności (CAPS).
 * Zwraca zadanie ze statusem: przekazane | eskalacja | zablokowane (zawsze zapisane w historii).
 */
export async function delegate({ from = CREATOR, to, title, body = '', needs = ['analiza'], parent = null, actor = null }) {
  actor = actor || from;
  const base = { kind: 'task', id: `T-${short()}`, from, to, title: String(title || '').slice(0, 200), body: maskSecrets(String(body)).slice(0, 8000), needs: [...new Set(needs)], parent, attempts: 0, created_at: now(), flags: {} };
  const par = parent ? task(parent) : null; base.root = par ? par.root : base.id; base.depth = par ? par.depth + 1 : 0;
  const block = async (reason, code) => { const t = await store.put('agentmsgs', { ...base, status: 'zablokowane', block_reason: reason }); await log(t, 'blokada', from, to, reason, { code }); await store.logEvent('agentbus.blocked', { task: t.id, code, from, to }); return t; };
  if (!enabled()) return block('Współpraca agentów jest wyłączona (STOP).', 'STOP');
  if (actor !== from) return block('Nadawca musi być zgodny z wykonującym akcję.', 'SPOOF');
  if (isRep(from) && !repActive(from)) return block(`Nadawca ${label(from)} nie jest aktywny.`, 'INACTIVE_FROM');
  if (!to || (isRep(to) && !repActive(to))) return block(`Odbiorca ${label(to)} nie jest aktywny.`, 'INACTIVE_TO');
  if (from === to) return block('Agent nie może zlecić zadania sam sobie.', 'SELF');
  if (base.depth > LIMITS.maxDepth) return block(`Za długi łańcuch przekazań (>${LIMITS.maxDepth}) — decyzja należy do Stwórcy.`, 'DEPTH');
  if (par && chain(par).some((c) => c.from === to || c.to === to) && to !== CREATOR) return block(`Pętla: ${label(to)} już uczestniczy w tym zadaniu.`, 'LOOP');
  const hourAgo = Date.now() - 3600_000;
  if (isRep(from) && tasks({ rep: from }).filter((x) => x.from === from && Date.parse(x.created_at) > hourAgo).length >= LIMITS.maxPerHour) return block('Limit zleceń na godzinę.', 'RATE');
  if (isRep(to) && tasks({ rep: to, open: true }).filter((x) => x.to === to).length >= LIMITS.maxOpenPerRep) return block(`${label(to)} ma za dużo otwartych zadań.`, 'BUSY');
  const inj = detectInjection(`${base.title}\n${base.body}`); if (inj.length) base.flags.injection = inj;
  // uprawnienia: zlecający nie może przekazać więcej, niż sam ma (bez „prania” uprawnień przez innego agenta)
  const eff = capsOf(from).filter((c) => capsOf(to).includes(c));
  const beyond = base.needs.filter((n) => !eff.includes(n));
  const creatorOnly = base.needs.filter((n) => CREATOR_ONLY.includes(n));
  const permAsk = isRep(from) && PERM_REQ.test(`${base.title} ${base.body}`);
  let t;
  if (to === CREATOR || creatorOnly.length || beyond.length || permAsk) {
    const reason = permAsk ? 'Prośba o zmianę uprawnień/zasad — tylko Stwórca może o tym zdecydować (nic nie zostało zmienione).'
      : creatorOnly.length ? `Wymaga decyzji Stwórcy: ${creatorOnly.map((c) => CAPS[c]).join(', ')}.`
        : beyond.length ? `Poza uprawnieniami (${beyond.map((c) => CAPS[c] || c).join(', ')}) — przekazanie nie rozszerza uprawnień.` : 'Pytanie do Stwórcy.';
    t = await store.put('agentmsgs', { ...base, to: isRep(to) ? to : CREATOR, status: 'eskalacja', escalation: { reason, type: permAsk ? 'uprawnienia' : 'decyzja', at: now(), by: from } });
    await log(t, 'eskalacja', from, CREATOR, reason, { needs: base.needs, beyond, creatorOnly, permAsk });
    await store.logEvent(permAsk ? 'agentbus.permission_request' : 'agentbus.escalated', { task: t.id, from, to, needs: base.needs });
    return t;
  }
  t = await store.put('agentmsgs', { ...base, status: 'przekazane', effective_caps: eff });
  await log(t, 'delegacja', from, to, base.body || base.title, { needs: base.needs, effective_caps: eff });
  await store.logEvent('agentbus.delegated', { task: t.id, from, to, depth: t.depth });
  return t;
}

/** Wykonanie zadania przez odbiorcę. exec({rep, task, input, history}) → { text, model?, escalate? } (domyślnie model AI). */
export async function run(taskId, { exec = null } = {}) {
  let t = task(taskId); if (!t) throw new Error('Brak zadania.');
  if (!enabled()) throw Object.assign(new Error('Współpraca agentów jest wyłączona (STOP).'), { code: 'STOP' });
  if (!['przekazane', 'poprawka'].includes(t.status)) throw Object.assign(new Error(`Zadanie ma status „${STATUS[t.status]}”.`), { code: 'STATE' });
  if (!repActive(t.to)) { await save(t, { status: 'wstrzymane' }); throw Object.assign(new Error(`${label(t.to)} nie jest aktywny.`), { code: 'INACTIVE_TO' }); }
  const rep = factory.get(t.to);
  t = await save(t, { status: 'wykonywane', attempts: (t.attempts || 0) + 1, started_at: now() });
  const input = wrapUntrusted(`${t.title}\n\n${t.body}`, `zadanie od ${label(t.from)}`).text;
  const prev = history(t.id).filter((m) => m.type === 'weryfikacja' && m.data?.ok === false).map((m) => `Uwagi weryfikującego (${label(m.from)}): ${m.body}`).join('\n');
  let out;
  try {
    out = await (exec || (async (a) => (await import('./engine.js')).agentTask(a)))({ rep, task: t, input, notes: prev, caps: t.effective_caps || [] });
  } catch (e) { await save(t, { status: 'przekazane', error: e.message }); await log(t, 'błąd', t.to, t.from, e.message); throw e; }
  const text = maskSecrets(String(out?.text || '')).slice(0, 12000);
  const esc = out?.escalate || (text.match(/^\s*ESKALACJA:\s*(.+)$/im)?.[1]);
  if (!enabled() || !repActive(t.to)) { await save(t, { status: 'wstrzymane', result: text }); await log(t, 'wstrzymane', CREATOR, t.to, 'Wynik odrzucony: STOP lub wyłączenie agenta w trakcie pracy.'); return task(t.id); }
  if (esc) {
    t = await save(t, { status: 'eskalacja', result: text, escalation: { reason: String(esc).slice(0, 500), type: 'decyzja', at: now(), by: t.to } });
    await log(t, 'eskalacja', t.to, CREATOR, String(esc)); await store.logEvent('agentbus.escalated', { task: t.id, by: t.to });
    return t;
  }
  t = await save(t, { status: 'do_weryfikacji', result: text, model: out?.model || null, done_at: now(), executor: t.to });
  await log(t, 'wynik', t.to, t.from, text, { model: out?.model || null });
  return t;
}

/** Weryfikacja wyniku przez INNĄ reprezentację albo Stwórcę (PIN). Agent nie zatwierdza własnego wyniku. */
export async function verify(taskId, { verifier, ok, note = '', authorized = false }) {
  let t = task(taskId); if (!t) throw new Error('Brak zadania.');
  if (t.status !== 'do_weryfikacji') throw Object.assign(new Error(`Zadanie ma status „${STATUS[t.status]}”.`), { code: 'STATE' });
  if (verifier === t.executor || verifier === t.to) { await log(t, 'blokada', verifier, t.from, 'Próba zatwierdzenia własnego wyniku.', { code: 'SELF_VERIFY' }); await store.logEvent('agentbus.self_verify_blocked', { task: t.id, by: verifier }); throw Object.assign(new Error('Agent nie może weryfikować własnego wyniku.'), { code: 'SELF_VERIFY' }); }
  if (verifier === CREATOR && !authorized) throw Object.assign(new Error('Weryfikacja przez Stwórcę wymaga PIN-u.'), { code: 'AUTH' });
  if (isRep(verifier) && (!repActive(verifier) || !enabled())) throw Object.assign(new Error(`${label(verifier)} nie jest aktywny.`), { code: 'INACTIVE' });
  if (ok) {
    t = await save(t, { status: 'zweryfikowane', verified_by: verifier, verified_at: now(), verify_note: note });
    await log(t, 'weryfikacja', verifier, t.from, note || 'Wynik poprawny.', { ok: true });
  } else if ((t.attempts || 0) >= LIMITS.maxAttempts) {
    t = await save(t, { status: 'eskalacja', escalation: { reason: `Wynik odrzucony ${t.attempts}× — decyzja Stwórcy. ${note}`.trim(), type: 'decyzja', at: now(), by: verifier } });
    await log(t, 'weryfikacja', verifier, t.to, note, { ok: false }); await log(t, 'eskalacja', verifier, CREATOR, t.escalation.reason);
  } else {
    t = await save(t, { status: 'poprawka', verified_by: null });
    await log(t, 'weryfikacja', verifier, t.to, note || 'Wymaga poprawki.', { ok: false });
  }
  await store.logEvent('agentbus.verified', { task: t.id, by: verifier, ok: !!ok });
  return t;
}

/** Decyzja Stwórcy w sprawie eskalacji. Nawet zatwierdzenie NIE zmienia uprawnień — to robi tylko Stwórca w konfiguracji reprezentacji. */
export async function decide(taskId, { approve, note = '', authorized = false }) {
  let t = task(taskId); if (!t) throw new Error('Brak zadania.');
  if (!authorized) throw Object.assign(new Error('Decyzję podejmuje wyłącznie Stwórca (PIN).'), { code: 'AUTH' });
  if (t.status !== 'eskalacja') throw Object.assign(new Error('To zadanie nie czeka na decyzję.'), { code: 'STATE' });
  t = await save(t, { status: approve ? 'zatwierdzone' : 'odrzucone', decision: { approve: !!approve, note, at: now(), applied_permissions: false } });
  await log(t, 'decyzja', CREATOR, t.from, `${approve ? 'Zatwierdzone' : 'Odrzucone'}${note ? `: ${note}` : ''}${t.escalation?.type === 'uprawnienia' ? ' (uprawnienia nie zostały zmienione automatycznie)' : ''}`, { approve: !!approve });
  await store.logEvent('agentbus.decision', { task: t.id, approve: !!approve });
  return t;
}

async function freeze(pred, reason) {
  let n = 0;
  // eskalacje czekają na Stwórcę — nie zamrażamy ich (Stwórca dalej je widzi i decyduje)
  for (const t of tasks({ open: true })) if (t.status !== 'eskalacja' && pred(t)) { await save(t, { status: 'wstrzymane', frozen_reason: reason }); await log(t, 'wstrzymane', CREATOR, t.to, reason); n++; }
  return n;
}
/** Natychmiastowe wyłączenie jednej reprezentacji: pauza + zamrożenie jej zadań. */
export async function disableRep(repId, { reason = 'wyłączona przez Stwórcę' } = {}) {
  await factory.pause(repId);
  const n = await freeze((t) => t.from === repId || t.to === repId, `${label(repId)}: ${reason}`);
  await store.logEvent('agentbus.rep_disabled', { rep: repId, frozen: n });
  return n;
}
export const stopAll = () => setEnabled(false);

/** Podsumowanie dla Centrum Stwórcy. */
export function summary() {
  const ts = tasks();
  const by = (s) => ts.filter((t) => t.status === s).length;
  return { enabled: enabled(), open: ts.filter((t) => OPEN.includes(t.status)).length, escalations: by('eskalacja'), toVerify: by('do_weryfikacji'), blocked: by('zablokowane'), verified: by('zweryfikowane'), permissionRequests: ts.filter((t) => t.escalation?.type === 'uprawnienia').length };
}
export { label as who };
