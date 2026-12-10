// Kontrola współbieżności i ochrona przed powtórnym wykonaniem (ORDER 002, sekcja 8).
// Każda czynność z efektem ma identyfikator operacji. Ta sama operacja wykona się najwyżej raz:
// ponowienie (podwójne kliknięcie, retry po utracie połączenia) zwraca zapisany wynik zamiast powtórzyć działanie.
import * as store from './store.js';

const running = new Map();   // opId -> Promise (operacje w toku w tej sesji)
const locks = new Map();     // nazwa -> ogon kolejki (prosty mutex na promisach)

/** Sekcja krytyczna: kolejne wywołania z tą samą nazwą wykonują się jedno po drugim (sprawdź-i-zapisz bez wyścigu). */
export function withLock(name, fn) {
  const prev = locks.get(name) || Promise.resolve();
  const run = prev.then(fn, fn);
  locks.set(name, run.then(() => {}, () => {}));
  return run;
}

export const opRecord = (opId) => store.all('ops').find((o) => o.op_id === opId) || null;

/** Wykonaj operację co najwyżej raz. Zwraca { result, replayed }. */
export async function runOnce(opId, kind, fn) {
  if (!opId) throw new Error('Brak identyfikatora operacji.');
  if (running.has(opId)) return { result: await running.get(opId), replayed: true };
  const done = opRecord(opId);
  if (done?.status === 'wykonana') { await store.logEvent('ops.replay_blocked', { op: opId, kind }); return { result: done.result, replayed: true }; }
  if (done?.status === 'anulowana') throw Object.assign(new Error('Operacja została anulowana (globalny STOP).'), { code: 'CANCELLED' });
  const p = (async () => {
    const rec = done || await store.put('ops', { op_id: opId, kind, status: 'w toku', started_at: new Date().toISOString() });
    try {
      const result = await fn();
      await store.put('ops', { ...store.get('ops', rec.id), status: 'wykonana', finished_at: new Date().toISOString(), result: result ?? null });
      return result;
    } catch (e) {
      await store.put('ops', { ...store.get('ops', rec.id), status: 'błąd', error: String(e.message || e).slice(0, 300) });
      throw e;
    }
  })();
  running.set(opId, p);
  try { return { result: await p, replayed: false }; } finally { running.delete(opId); }
}

/** Globalny STOP: oczekujące operacje → anulowane; wykonane działania zewnętrzne zostają oznaczone jako nieodwracalne. */
export async function cancelPending(reason = 'globalny STOP') {
  let cancelled = 0, irreversible = 0;
  for (const o of store.all('ops')) {
    if (['w toku', 'oczekuje'].includes(o.status)) { await store.put('ops', { ...o, status: 'anulowana', cancelled_at: new Date().toISOString(), reason }); cancelled++; }
    else if (o.status === 'wykonana' && o.external && !o.irreversible) { await store.put('ops', { ...o, irreversible: true }); irreversible++; }
  }
  await store.logEvent('ops.global_stop', { cancelled, irreversible, reason });
  return { cancelled, irreversible };
}

/** Po restarcie aplikacji: operacje „w toku” nie mogły się dokończyć — oznaczamy je jako przerwane (do świadomego ponowienia). */
export async function recoverAfterRestart() {
  let n = 0; for (const o of store.all('ops')) if (o.status === 'w toku') { await store.put('ops', { ...o, status: 'przerwana (restart)', interrupted_at: new Date().toISOString() }); n++; }
  if (n) await store.logEvent('ops.recovered', { interrupted: n });
  return n;
}
