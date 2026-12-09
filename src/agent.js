// ALTER AI — Agent Engine: prawdziwe działania przez aplikacje telefonu, w granicach uprawnień.
// Zasada: ALTER przygotowuje gotową akcję (adresat, treść, termin), a wykonanie wymaga kliknięcia właściciela.
// Wiadomość otwiera się w docelowej aplikacji (Gmail, WhatsApp, SMS, Kalendarz…) — wysłanie to jego decyzja.
// Uprawnienia zmienia tylko właściciel (PIN). Agent nie może ich sam rozszerzyć.
import * as store from './store.js';

export const ACTION_TYPES = {
  email: { label: 'E-mail', icon: '✉', fields: ['to', 'subject', 'body'] },
  whatsapp: { label: 'WhatsApp', icon: '🟢', fields: ['phone', 'body'] },
  sms: { label: 'SMS', icon: '💬', fields: ['phone', 'body'] },
  call: { label: 'Połączenie telefoniczne', icon: '📞', fields: ['phone'] },
  calendar: { label: 'Wydarzenie w kalendarzu', icon: '📅', fields: ['title', 'start', 'minutes', 'place', 'body'] },
  maps: { label: 'Nawigacja / mapa', icon: '🧭', fields: ['place'] },
  url: { label: 'Otwarcie strony', icon: '🔗', fields: ['url'] },
  task: { label: 'Zadanie w ALTER', icon: '☑', fields: ['title', 'start'] },
  share: { label: 'Udostępnienie tekstu', icon: '↗', fields: ['body'] },
  note: { label: 'Notatka w pamięci', icon: '❖', fields: ['body'] },
};
const DEFAULT_PERMS = { ...Object.fromEntries(Object.keys(ACTION_TYPES).map((k) => [k, true])), note: false };

export function permissions() { return { ...DEFAULT_PERMS, ...(store.get('settings', 'agentPerms')?.value || {}) }; }

/** Zmiana uprawnień — tylko z PIN-em właściciela (zapis w dzienniku zdarzeń). */
export async function setPermissions(patch, pin) {
  if (!(await store.verifyPin(pin))) throw new Error('Nieprawidłowy PIN — uprawnienia bez zmian.');
  const before = permissions();
  const next = { ...before };
  for (const [k, v] of Object.entries(patch || {})) if (k in ACTION_TYPES) next[k] = !!v;
  await store.setSetting('agentPerms', next);
  await store.logEvent('agent.permissions_changed', { before, after: next });
  return next;
}

const clip = (v, n) => String(v ?? '').replace(/\s+$/g, '').slice(0, n);

/** Walidacja i oczyszczenie akcji zaproponowanej przez model. Zwraca null, gdy akcja jest niepoprawna. */
export function normalize(a) {
  if (!a || typeof a !== 'object' || !ACTION_TYPES[a.type]) return null;
  const o = { type: a.type };
  if (a.to != null) { const to = clip(a.to, 200).trim(); if (/^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/.test(to)) o.to = to; }
  if (a.phone != null) { const d = String(a.phone).replace(/[^\d+]/g, '').replace(/(?!^)\+/g, ''); if (d.replace('+', '').length >= 6) o.phone = d; }
  for (const f of ['subject', 'title', 'place']) if (a[f] != null) o[f] = clip(a[f], 200).trim();
  if (a.body != null) o.body = clip(a.body, 4000);
  if (a.minutes != null) o.minutes = Math.max(5, Math.min(600, Math.round(Number(a.minutes) || 60)));
  if (a.start) { const d = new Date(a.start); if (!Number.isNaN(+d)) o.start = d.toISOString(); }
  if (a.url) { try { const u = new URL(a.url); if (u.protocol === 'https:') o.url = u.toString(); } catch { /* zły adres */ } }
  const need = { email: ['to'], whatsapp: ['phone'], sms: ['phone'], call: ['phone'], calendar: ['title', 'start'], maps: ['place'], url: ['url'], task: ['title'], share: ['body'], note: ['body'] }[o.type];
  o.missing = need.filter((f) => !o[f]);
  return o;
}

const gcalDate = (iso) => new Date(iso).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');

/** Link wykonujący akcję w aplikacji telefonu. */
export function linkFor(a) {
  const e = encodeURIComponent;
  switch (a.type) {
    case 'email': return `mailto:${a.to || ''}?subject=${e(a.subject || '')}&body=${e(a.body || '')}`;
    case 'whatsapp': return `https://wa.me/${(a.phone || '').replace('+', '')}?text=${e(a.body || '')}`;
    case 'sms': return `sms:${a.phone || ''}?body=${e(a.body || '')}`;
    case 'call': return `tel:${a.phone || ''}`;
    case 'calendar': {
      const s = a.start || new Date().toISOString();
      const end = new Date(new Date(s).getTime() + (a.minutes || 60) * 60000).toISOString();
      return `https://calendar.google.com/calendar/render?action=TEMPLATE&text=${e(a.title || '')}&dates=${gcalDate(s)}/${gcalDate(end)}&details=${e(a.body || '')}&location=${e(a.place || '')}`;
    }
    case 'maps': return `https://www.google.com/maps/search/?api=1&query=${e(a.place || '')}`;
    case 'url': return a.url;
    default: return null;
  }
}

/** Opis akcji do karty zatwierdzenia (bez skrótów — właściciel widzi dokładnie, co zatwierdza). */
export function describe(a) {
  const t = ACTION_TYPES[a.type];
  const when = a.start ? new Date(a.start).toLocaleString('pl-PL', { dateStyle: 'medium', timeStyle: 'short' }) : '';
  const lines = [
    a.to && `Do: ${a.to}`, a.phone && `Numer: ${a.phone}`, a.subject && `Temat: ${a.subject}`, a.title && `Tytuł: ${a.title}`,
    when && `Kiedy: ${when}${a.minutes ? ` (${a.minutes} min)` : ''}`, a.place && `Miejsce: ${a.place}`, a.url && `Adres: ${a.url}`, a.body && `Treść:\n${a.body}`,
  ].filter(Boolean);
  return { title: `${t.icon} ${t.label}`, lines, missing: a.missing || [] };
}

/**
 * Wykonanie — wywoływane WYŁĄCZNIE po kliknięciu właściciela.
 * deps: { open(url), share({text}), addTask(title, start) } — wstrzykiwane przez interfejs (testowalność).
 */
export async function execute(a, deps) {
  if (!permissions()[a.type]) throw new Error(`Brak uprawnienia: ${ACTION_TYPES[a.type].label}. Zmień w Agent → Uprawnienia (wymaga PIN).`);
  if (a.missing?.length) throw new Error(`Uzupełnij: ${a.missing.join(', ')}`);
  let result;
  if (a.type === 'task') result = await deps.addTask(a.title, a.start);
  else if (a.type === 'note') result = await store.put('memories', { content: a.body, category: 'ustalenia', kind: 'wniosek', status: 'aktywny', source: 'agent (zatwierdzona notatka)' });
  else if (a.type === 'share') result = await deps.share({ text: a.body });
  else { const url = linkFor(a); await deps.open(url); result = { opened: url.split(':')[0] }; }
  await store.logEvent('agent.action_executed', { type: a.type, to: a.to ? a.to.replace(/^(.).*(@.*)$/, '$1…$2') : undefined, phone: a.phone ? `…${a.phone.slice(-3)}` : undefined });
  return result;
}

/** Instrukcja dla modelu: jakie akcje może proponować (tylko dozwolone). */
export function actionsPrompt() {
  if (autonomy() === 0) return '';
  const allowed = Object.entries(permissions()).filter(([k, v]) => v && ACTION_TYPES[k]).map(([k]) => k);
  if (!allowed.length) return '';
  return `AKCJE: gdy właściciel prosi o napisanie/wysłanie wiadomości, maila, SMS-a, WhatsAppa, telefon, spotkanie w kalendarzu, nawigację, zadanie — przygotuj gotową treść i dodaj na końcu odpowiedzi znacznik [[akcja:{JSON}]] (jeden na akcję). Dozwolone typy: ${allowed.join(', ')}. Pola: type, to (e-mail), phone (+48…), subject, body, title, start (ISO 8601 z datą i godziną), minutes, place, url (https). Przykład: [[akcja:{"type":"email","to":"jan@firma.pl","subject":"Spotkanie","body":"Cześć Jan, …"}]]. Aplikacja pokaże kartę do zatwierdzenia — NIC nie jest wysyłane bez jego kliknięcia, więc nigdy nie pisz, że wysłałeś. Nie wymyślaj adresów ani numerów: jeśli ich nie znasz z pamięci lub rozmowy, zostaw pole puste. W wiadomościach biznesowych zwracaj się po imieniu, bez tytułów.`;
}


// =====================================================================
// AUTONOMIA 0–10, KOLEJKA ZADAŃ, PLANY WIELOETAPOWE
// =====================================================================
// Ryzyko działania decyduje, co może wykonać się samo. Komunikacja z ludźmi (mail, WhatsApp, SMS, telefon,
// kalendarz) ZAWSZE czeka na kliknięcie — żaden poziom autonomii tego nie omija.
export const RISK = { task: 'internal', note: 'internal', share: 'medium', url: 'medium', maps: 'medium', email: 'external', whatsapp: 'external', sms: 'external', call: 'external', calendar: 'external' };
export const AUTONOMY_LEVELS = [
  [0, 'Tylko rozmowa — bez propozycji działań'],
  [1, 'Proponuje działania, wszystko zatwierdzasz'],
  [4, 'Sam dodaje zadania i notatki (wewnętrzne), reszta po Twoim kliknięciu'],
  [8, 'Dodatkowo sam otwiera mapy i strony; wiadomości do ludzi — zawsze Ty'],
];
export function autonomy() { const v = store.get('settings', 'agentAutonomy')?.value; return v == null ? 2 : Math.max(0, Math.min(10, Number(v))); }
export async function setAutonomy(level, pin) {
  const next = Math.max(0, Math.min(10, Math.round(Number(level))));
  if (next > autonomy() && !(await store.verifyPin(pin))) throw new Error('Podniesienie autonomii wymaga PIN-u.');
  await store.setSetting('agentAutonomy', next);
  await store.logEvent('agent.autonomy_changed', { to: next });
  return next;
}
export function canAutoExecute(a, level = autonomy()) {
  if (!permissions()[a.type] || a.missing?.length) return false;
  const r = RISK[a.type];
  return (r === 'internal' && level >= 4) || (r === 'medium' && level >= 8);
}

const hash = (s) => { let h = 2166136261; for (const c of String(s)) { h ^= c.codePointAt(0); h = Math.imul(h, 16777619); } return (h >>> 0).toString(36); };
export const dedupeKey = (a) => hash([a.type, a.to, a.phone, a.subject, a.title, a.body, a.start, a.place, a.url].map((x) => x ?? '').join('|'));

/** Dodanie do kolejki z ochroną przed powielaniem (to samo działanie w ciągu 24 h = ten sam wpis). */
export async function enqueue(action, { plan_id = null, step = null } = {}) {
  const a = normalize(action); if (!a) throw new Error('Niepoprawne działanie.');
  const key = dedupeKey(a);
  const dup = store.all('queue').find((q) => q.key === key && q.status !== 'failed' && Date.now() - new Date(q.created_at).getTime() < 86400000);
  if (dup) return { ...dup, duplicate: true };
  const q = await store.put('queue', { key, action: a, status: 'queued', attempts: 0, plan_id, step, last_error: null });
  await store.logEvent('agent.queued', { id: q.id, type: a.type, plan_id });
  return q;
}

/** Wykonanie kolejki: wyłącznik bezpieczeństwa zatrzymuje wszystko; ponowienia z limitem (3) i odstępem. */
export async function runQueue(deps, { killSwitch = false, maxAttempts = 3, sleep = (ms) => new Promise((r) => setTimeout(r, ms)) } = {}) {
  const out = { done: 0, waiting: 0, failed: 0, skipped: 0 };
  if (killSwitch) { await store.logEvent('agent.queue_blocked', { reason: 'wyłącznik' }); return { ...out, blocked: true }; }
  for (const q of store.all('queue').filter((x) => x.status === 'queued' || x.status === 'retry').sort((a, b) => a.created_at.localeCompare(b.created_at))) {
    if (!canAutoExecute(q.action)) { await store.put('queue', { ...q, status: 'waiting_approval' }); out.waiting++; continue; }
    let item = { ...q, status: 'running' }; await store.put('queue', item);
    for (;;) {
      try {
        await execute(q.action, deps);
        item = await store.put('queue', { ...item, status: 'done', attempts: item.attempts + 1, finished_at: new Date().toISOString() }); out.done++; break;
      } catch (e) {
        const attempts = item.attempts + 1;
        if (attempts >= maxAttempts) { item = await store.put('queue', { ...item, status: 'failed', attempts, last_error: String(e.message).slice(0, 300) }); out.failed++; await store.logEvent('agent.failed', { id: q.id, error: String(e.message).slice(0, 200) }); break; }
        item = await store.put('queue', { ...item, status: 'retry', attempts, last_error: String(e.message).slice(0, 300) });
        await sleep(400 * 2 ** attempts);
      }
    }
  }
  return out;
}

/** Zatwierdzenie pozycji czekającej na właściciela (kliknięcie) — wykonanie natychmiast. */
export async function approve(id, deps) {
  const q = store.get('queue', id); if (!q) throw new Error('Brak pozycji.');
  try { await execute(q.action, deps); await store.put('queue', { ...q, status: 'done', approved: true, finished_at: new Date().toISOString() }); return true; }
  catch (e) { await store.put('queue', { ...q, status: 'failed', last_error: e.message }); throw e; }
}
export async function cancel(id) { const q = store.get('queue', id); if (q) await store.put('queue', { ...q, status: 'cancelled' }); }

export async function createPlan(goal, steps) {
  const plan = await store.put('queue', { kind: 'plan', goal, steps: steps.length, status: 'plan', key: `plan:${hash(goal + Date.now())}` });
  let i = 0;
  for (const st of steps) { i++; const a = normalize(st.action || st); if (a) await enqueue({ ...a, title: a.title || st.title }, { plan_id: plan.id, step: i }); }
  await store.logEvent('agent.plan_created', { id: plan.id, steps: steps.length });
  return plan;
}
export function plans() {
  const items = store.all('queue');
  return items.filter((x) => x.kind === 'plan').sort((a, b) => b.created_at.localeCompare(a.created_at)).map((p) => ({ ...p, items: items.filter((x) => x.plan_id === p.id).sort((a, b) => a.step - b.step) }));
}
