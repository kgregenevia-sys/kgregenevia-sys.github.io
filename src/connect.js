// ALTER CONNECT — fundament integracji (ORDER 002, sekcja 12): poczta (Gmail), kalendarz (Google), AUREU, WhatsApp Business.
// Wspólny system: autoryzacja (dane dostępowe tylko w zaszyfrowanym magazynie), minimalne uprawnienia (domyślnie: odczyt
// + szkice, BEZ wysyłania), kontrola dostępu (blokada w Centrum Stwórcy i globalny STOP), synchronizacja/odczyt,
// przygotowanie wiadomości, zatwierdzanie działań (PIN), dziennik operacji (ops), odłączanie z usunięciem danych.
// Status „połączone” nadaje WYŁĄCZNIE udane zapytanie do prawdziwej usługi — nigdy symulacja.
import * as store from './store.js';
import { runOnce } from './ops.js';

export const CONNECTORS = {
  gmail: { label: 'Poczta Gmail', auth: 'Token OAuth Google (dostęp tylko do Twojej skrzynki)', fields: ['token'], scopes: ['gmail.readonly', 'gmail.compose (tylko szkice)'], keyUrl: 'https://developers.google.com/oauthplayground', verifyUrl: 'https://gmail.googleapis.com/gmail/v1/users/me/profile', perms: { read: true, draft: true, send: false } },
  calendar: { label: 'Kalendarz Google', auth: 'Token OAuth Google', fields: ['token'], scopes: ['calendar.readonly', 'calendar.events (tylko po zatwierdzeniu)'], keyUrl: 'https://developers.google.com/oauthplayground', verifyUrl: 'https://www.googleapis.com/calendar/v3/calendars/primary', perms: { read: true, draft: true, send: false } },
  aureu: { label: 'AUREU (oferty i kontakty)', auth: 'Adres API + klucz tylko do odczytu', fields: ['url', 'token', 'table'], scopes: ['odczyt wskazanej tabeli'], keyUrl: '', verifyUrl: null, perms: { read: true, draft: false, send: false }, missing: 'Brak dokumentacji API AUREU (adres, tabele, uprawnienia klucza) — elementy niezależne gotowe, połączenie czeka na dane.' },
  whatsapp: { label: 'WhatsApp Business', auth: 'Token WhatsApp Cloud API + ID numeru', fields: ['token', 'phoneId'], scopes: ['odczyt profilu numeru', 'wysyłanie tylko po zatwierdzeniu'], keyUrl: 'https://developers.facebook.com/apps', verifyUrl: null, perms: { read: true, draft: true, send: false }, missing: 'Wymaga konta WhatsApp Business (Meta) i zatwierdzonego numeru.' },
};
const secrets = () => store.get('settings', 'connectorSecrets')?.value || {};
const states = () => store.get('settings', 'connectorState')?.value || {};
export const state = (id) => ({ status: 'nieskonfigurowane', perms: { ...CONNECTORS[id].perms }, ...(states()[id] || {}) });
async function setState(id, patch) { await store.setSetting('connectorState', { ...states(), [id]: { ...state(id), ...patch } }); }
const blockedNow = (id) => !!(store.get('settings', 'blockedIntegrations')?.value || {})[id] || !!(store.get('settings', 'prefs')?.value || {}).killSwitch;
const guard = (id) => { if (blockedNow(id)) throw Object.assign(new Error(`${CONNECTORS[id].label}: zablokowane (Centrum Stwórcy lub globalny STOP).`), { code: 'BLOCKED' }); };
async function log(id, action, status, detail = {}) { await store.put('ops', { op_id: `${id}:${action}:${store.uid()}`, kind: `connect.${action}`, connector: id, status, external: action === 'send', ...detail }); }

export async function configure(id, creds) {
  const c = CONNECTORS[id]; if (!c) throw new Error('Nieznana integracja.');
  for (const f of c.fields.filter((x) => x !== 'table')) if (!String(creds[f] || '').trim()) throw new Error(`Brak pola: ${f}.`);
  await store.setSetting('connectorSecrets', { ...secrets(), [id]: creds });
  await setState(id, { status: 'skonfigurowane — niezweryfikowane', error: null });
  await log(id, 'configure', 'wykonana');
}

/** Weryfikacja prawdziwym zapytaniem do usługi. Tylko sukces nadaje status „połączone”. */
export async function verify(id) {
  guard(id); const c = CONNECTORS[id]; const s = secrets()[id];
  if (!s) throw new Error('Najpierw podaj dane dostępowe.');
  let url = c.verifyUrl, headers = { authorization: `Bearer ${s.token}` };
  if (id === 'aureu') { if (!s.url) throw new Error(c.missing); url = `${String(s.url).replace(/\/$/, '')}/rest/v1/${encodeURIComponent(s.table || '')}?limit=1`; headers = { apikey: s.token, authorization: `Bearer ${s.token}` }; }
  if (id === 'whatsapp') url = `https://graph.facebook.com/v20.0/${encodeURIComponent(s.phoneId)}`;
  try {
    const r = await fetch(url, { headers });
    if (!r.ok) { await setState(id, { status: 'błąd', error: `HTTP ${r.status}`, checked_at: new Date().toISOString() }); await log(id, 'verify', 'błąd', { http: r.status }); return { ok: false, status: r.status }; }
    const j = await r.json().catch(() => ({}));
    await setState(id, { status: 'połączone', error: null, checked_at: new Date().toISOString(), account: j.emailAddress || j.id || j.summary || null });
    await log(id, 'verify', 'wykonana'); return { ok: true, account: j.emailAddress || j.id || j.summary || null };
  } catch (e) { await setState(id, { status: 'błąd', error: e.message }); await log(id, 'verify', 'błąd', { error: e.message }); return { ok: false, error: e.message }; }
}

/** Odczyt (synchronizacja) — wyłącznie przy statusie „połączone” i uprawnieniu read. Wynik zostaje na telefonie. */
export async function sync(id) {
  guard(id); const st = state(id); if (st.status !== 'połączone') throw new Error('Integracja nie jest połączona (zweryfikowana).');
  if (!st.perms.read) throw new Error('Brak uprawnienia do odczytu.');
  const s = secrets()[id]; let items = [];
  if (id === 'gmail') {
    const r = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages?maxResults=20&q=newer_than:7d', { headers: { authorization: `Bearer ${s.token}` } });
    if (!r.ok) throw new Error(`Gmail: HTTP ${r.status}`);
    const ids = ((await r.json()).messages || []).slice(0, 20);
    for (const m of ids) { const d = await (await fetch(`https://gmail.googleapis.com/gmail/v1/users/me/messages/${m.id}?format=metadata&metadataHeaders=From&metadataHeaders=Subject&metadataHeaders=Date`, { headers: { authorization: `Bearer ${s.token}` } })).json(); const hd = Object.fromEntries((d.payload?.headers || []).map((x) => [x.name.toLowerCase(), x.value])); items.push({ id: m.id, from: hd.from, subject: hd.subject, date: hd.date, snippet: d.snippet }); }
  } else if (id === 'calendar') {
    const now = new Date(); const r = await fetch(`https://www.googleapis.com/calendar/v3/calendars/primary/events?singleEvents=true&orderBy=startTime&timeMin=${now.toISOString()}&timeMax=${new Date(now.getTime() + 7 * 864e5).toISOString()}`, { headers: { authorization: `Bearer ${s.token}` } });
    if (!r.ok) throw new Error(`Kalendarz: HTTP ${r.status}`); items = ((await r.json()).items || []).map((e) => ({ id: e.id, title: e.summary, start: e.start?.dateTime || e.start?.date, end: e.end?.dateTime || e.end?.date }));
  } else if (id === 'aureu') {
    const r = await fetch(`${String(s.url).replace(/\/$/, '')}/rest/v1/${encodeURIComponent(s.table)}?limit=50`, { headers: { apikey: s.token, authorization: `Bearer ${s.token}` } });
    if (!r.ok) throw new Error(`AUREU: HTTP ${r.status}`); items = await r.json();
  } else throw new Error('Odczyt tej integracji nie jest jeszcze dostępny.');
  const prev = store.all('connectors').find((x) => x.connector === id);
  await store.put('connectors', { ...(prev || {}), connector: id, items, synced_at: new Date().toISOString() });
  await setState(id, { last_sync: new Date().toISOString(), count: items.length }); await log(id, 'sync', 'wykonana', { count: items.length });
  return items;
}
export const snapshot = (id) => store.all('connectors').find((x) => x.connector === id) || null;

/** Przygotowanie wiadomości (szkic lokalny) — nic nie wychodzi bez zatwierdzenia. */
export async function prepare(id, { to, subject = '', body }) {
  guard(id); if (!state(id).perms.draft) throw new Error('Ta integracja nie ma uprawnienia do przygotowywania wiadomości.');
  const op = await store.put('ops', { op_id: `${id}:draft:${store.uid()}`, kind: 'connect.draft', connector: id, status: 'oczekuje', to, subject, body, created_by: 'ALTER' });
  return op;
}

/**
 * Zatwierdzenie szkicu przez właściciela (PIN = authorized). Gmail: tworzy SZKIC w skrzynce (nie wysyła), chyba że
 * właściciel włączył uprawnienie „wysyłanie” (też PIN). Każde wykonanie jest jednorazowe (identyfikator operacji).
 */
export async function approve(opRecordId, { authorized = false } = {}) {
  const op = store.get('ops', opRecordId); if (!op) throw new Error('Brak szkicu.');
  if (!authorized) throw Object.assign(new Error('Zatwierdzenie wymaga Twojej autoryzacji (PIN).'), { code: 'AUTH' });
  const id = op.connector; guard(id); if (state(id).status !== 'połączone') throw new Error('Integracja nie jest połączona.');
  const s = secrets()[id]; const send = state(id).perms.send;
  const { result } = await runOnce(`approve:${op.op_id}`, `connect.${send ? 'send' : 'gmail-draft'}`, async () => {
    if (id !== 'gmail') throw new Error('Wysyłka przez tę integrację nie jest jeszcze dostępna.');
    const raw = btoa(unescape(encodeURIComponent(`To: ${op.to}\r\nSubject: =?UTF-8?B?${btoa(unescape(encodeURIComponent(op.subject)))}?=\r\nContent-Type: text/plain; charset=UTF-8\r\n\r\n${op.body}`))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    const r = await fetch(`https://gmail.googleapis.com/gmail/v1/users/me/${send ? 'messages/send' : 'drafts'}`, { method: 'POST', headers: { authorization: `Bearer ${s.token}`, 'content-type': 'application/json' }, body: JSON.stringify(send ? { raw } : { message: { raw } }) });
    if (!r.ok) throw new Error(`Gmail: HTTP ${r.status}`);
    return { done: send ? 'wysłano' : 'szkic utworzony w Gmailu', id: (await r.json()).id };
  });
  await store.put('ops', { ...store.get('ops', opRecordId), status: 'wykonana', external: !!send, result });
  return result;
}

/** Zmiana uprawnień integracji — rozszerzenie (np. wysyłanie) tylko z autoryzacją Stwórcy. */
export async function setPerm(id, perm, on, { authorized = false } = {}) {
  if (on && !authorized) throw Object.assign(new Error('Rozszerzenie uprawnień integracji wymaga PIN-u.'), { code: 'AUTH' });
  await setState(id, { perms: { ...state(id).perms, [perm]: !!on } }); await log(id, `perm-${perm}`, 'wykonana', { on: !!on });
}

/** Odłączenie: usuwa dane dostępowe i pobrane dane; dziennik zostaje. */
export async function disconnect(id) {
  const s = secrets(); delete s[id]; await store.setSetting('connectorSecrets', s);
  for (const x of store.all('connectors').filter((y) => y.connector === id)) await store.del('connectors', x.id);
  await setState(id, { status: 'odłączone', account: null, last_sync: null, count: 0, perms: { ...CONNECTORS[id].perms } });
  await log(id, 'disconnect', 'wykonana');
}
export const opsLog = (id) => store.all('ops').filter((o) => o.connector === id).sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
