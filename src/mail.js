// CENTRUM KORESPONDENCJI — wiele kont Gmail + poczta domenowa (Resend: wysyłka i odbiór dla zweryfikowanej domeny).
// Zasady: konto = jedna tożsamość i jedna przestrzeń firmy (bez mieszania); każda wiadomość do człowieka wymaga akceptacji
// właściciela (PIN); ochrona przed duplikatami (ID operacji + Idempotency-Key + sprawdzenie Message-ID); status „wysłana”
// tylko po potwierdzeniu dostawcy; treść cudzych maili to dane, nigdy polecenia; ochrona poufności MATANGEL.
import * as store from './store.js';
import { request } from './net.js';
import { buildMime, parseGmail, parseAddresses, isEmail, htmlToText, b64url, b64, unb64, newMessageId } from './mime.js';
import { runOnce } from './ops.js';
import { wrapUntrusted, detectInjection } from './guard.js';

export const GMAIL_SCOPES = ['https://www.googleapis.com/auth/gmail.modify', 'https://www.googleapis.com/auth/drive.file'];
const GM = 'https://gmail.googleapis.com/gmail/v1/users/me';
const RS = 'https://api.resend.com';
export const LIMITS = {
  // Poczta domenowa: wyłącznie korespondencja 1:1 — żadnej masowej wysyłki (ochrona reputacji mvautoai.site).
  resend: { maxRecipients: 10, maxPerDay: 40 },
  gmail: { maxRecipients: 20, maxPerDay: 100 },
  maxAttachmentBytes: 24 * 1024 * 1024, // bezpiecznie poniżej limitów Gmaila (25 MB) i serwerów odbiorców
};
export const STATUS = { draft: 'szkic', approval: 'czeka na akceptację', sending: 'wysyłanie', sent: 'wysłana', delivered: 'doręczona', delayed: 'opóźniona', bounced: 'odrzucona', failed: 'błąd', unknown: 'stan nieznany — sprawdź przed ponowieniem' };
const RESEND_EVENT = { sent: 'sent', queued: 'sent', scheduled: 'sent', delivered: 'delivered', opened: 'delivered', clicked: 'delivered', delivery_delayed: 'delayed', bounced: 'bounced', complained: 'delivered', failed: 'failed', suppressed: 'bounced', canceled: 'failed' };

const secrets = () => store.get('settings', 'mailSecrets')?.value || {};
async function setSecret(accId, patch) { await store.setSetting('mailSecrets', { ...secrets(), [accId]: { ...(secrets()[accId] || {}), ...patch } }); }
const blocked = (kind) => { const b = store.get('settings', 'blockedIntegrations')?.value || {}; const p = store.get('settings', 'prefs')?.value || {}; return !!b[kind === 'gmail' ? 'gmail' : 'resend'] || !!b.mail || !!p.killSwitch; };
const guardBlocked = (acc) => { if (blocked(acc.kind)) throw Object.assign(new Error(`${acc.address}: poczta zablokowana (Centrum Stwórcy lub globalny STOP).`), { code: 'BLOCKED' }); };
const now = () => new Date().toISOString();

// ---------- konta ----------
export const accounts = () => store.all('mailaccounts').sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)));
export const account = (id) => store.get('mailaccounts', id);
/** kind: 'gmail' | 'resend'. Konto przypięte do jednej przestrzeni firmy (space_id) i jednej tożsamości nadawcy. */
export async function addAccount({ kind, address, displayName = '', spaceId = null, signatureText = '', signatureHtml = '', replyTo = '' }) {
  if (!['gmail', 'resend'].includes(kind)) throw new Error('Nieznany rodzaj konta.');
  address = String(address || '').trim().toLowerCase();
  if (!isEmail(address)) throw new Error('Nieprawidłowy adres e-mail.');
  if (accounts().some((a) => a.address === address)) throw new Error('To konto już jest dodane.');
  const acc = await store.put('mailaccounts', { kind, address, display_name: displayName, space_id: spaceId, signature_text: signatureText, signature_html: signatureHtml, reply_to: replyTo, status: 'niepołączone', sent_today: {}, created_at: now() });
  await store.logEvent('mail.account_added', { kind, address });
  return acc;
}
export async function updateAccount(id, patch) {
  const a = account(id); if (!a) throw new Error('Brak konta.');
  const allowed = ['display_name', 'space_id', 'signature_text', 'signature_html', 'reply_to'];
  return store.put('mailaccounts', { ...a, ...Object.fromEntries(Object.entries(patch).filter(([k]) => allowed.includes(k))) });
}
export async function removeAccount(id) {
  const a = account(id); if (!a) return;
  const s = { ...secrets() }; delete s[id]; await store.setSetting('mailSecrets', s);
  const n = await store.delWhere('mail', (m) => m.account_id === id);
  await store.del('mailaccounts', id); await store.logEvent('mail.account_removed', { address: a.address, deleted_messages: n });
}
/** Dane dostępowe: Gmail — token z autoryzacji Google; domena — klucz API Resend. Przechowywane wyłącznie w zaszyfrowanym magazynie. */
export async function setCredentials(id, { token, expiresInSec = 3300, apiKey }) {
  const a = account(id); if (!a) throw new Error('Brak konta.');
  if (a.kind === 'gmail') await setSecret(id, { token: String(token || '').trim(), expires_at: Date.now() + expiresInSec * 1000 });
  else await setSecret(id, { apiKey: String(apiKey || '').trim() });
  await store.put('mailaccounts', { ...a, status: 'skonfigurowane — niezweryfikowane' });
}
/** Autoryzacja Gmaila na telefonie (systemowe okno Google). Bez wtyczki: token wklejony ręcznie (setCredentials). */
export async function authorizeGoogle(id, { interactive = true } = {}) {
  const a = account(id); const C = globalThis.Capacitor;
  const p = globalThis.AlterGoogleAuthz || (C?.isNativePlatform?.() && C.registerPlugin ? C.registerPlugin('GoogleAuthz') : null);
  if (!p) throw Object.assign(new Error('Autoryzacja Google działa w aplikacji na telefonie. W przeglądarce wklej token dostępu.'), { code: 'NO_NATIVE' });
  if (!interactive && !secrets()[id]?.granted) throw Object.assign(new Error('Wymagana zgoda Google.'), { code: 'NEED_CONSENT' });
  const r = await p.authorize({ scopes: GMAIL_SCOPES, account: a.address });
  await setSecret(id, { token: r.accessToken, expires_at: Date.now() + (r.expiresInSec || 3300) * 1000, granted: true, scopes: r.grantedScopes });
  return r;
}
async function authHeader(a) {
  const s = secrets()[a.id] || {};
  if (a.kind === 'resend') { if (!s.apiKey) throw Object.assign(new Error('Brak klucza API Resend dla domeny.'), { code: 'NO_KEY' }); return { authorization: `Bearer ${s.apiKey}` }; }
  if (!s.token || (s.expires_at && s.expires_at < Date.now() + 30000)) {
    try { await authorizeGoogle(a.id, { interactive: false }); } catch (e) { if (!s.token) throw Object.assign(new Error('Brak autoryzacji Gmaila — połącz konto.'), { code: 'NO_TOKEN' }); }
  }
  return { authorization: `Bearer ${(secrets()[a.id] || s).token}` };
}
/** Weryfikacja prawdziwym zapytaniem; tylko sukces nadaje status „połączone”. */
export async function verify(id) {
  const a = account(id); guardBlocked(a);
  try {
    if (a.kind === 'gmail') {
      const r = await request(`${GM}/profile`, { headers: await authHeader(a) });
      if (String(r.data.emailAddress).toLowerCase() !== a.address) throw new Error(`Token należy do ${r.data.emailAddress}, nie do ${a.address} — konta nie mogą się mieszać.`);
    } else await request(`${RS}/domains`, { headers: await authHeader(a) });
    await store.put('mailaccounts', { ...account(id), status: 'połączone', checked_at: now(), error: null });
    return { ok: true };
  } catch (e) {
    await store.put('mailaccounts', { ...account(id), status: 'błąd', error: e.message, checked_at: now() });
    return { ok: false, error: e.message };
  }
}

// ---------- wiadomości i wątki ----------
const byAcc = (accId) => store.all('mail').filter((m) => m.account_id === accId);
export const message = (id) => store.get('mail', id);
export function folder(accId, name) {
  const list = byAcc(accId).filter((m) => (name === 'drafts' ? m.folder === 'draft' : m.folder === name));
  return list.sort((a, b) => String(b.date).localeCompare(String(a.date)));
}
export const thread = (accId, threadKey) => byAcc(accId).filter((m) => m.thread_key === threadKey && m.folder !== 'draft').sort((a, b) => String(a.date).localeCompare(String(b.date)));
export function threads(accId, { folderName = 'inbox' } = {}) {
  const map = new Map();
  for (const m of byAcc(accId).filter((x) => x.folder !== 'draft')) { const t = map.get(m.thread_key) || { key: m.thread_key, messages: [] }; t.messages.push(m); map.set(m.thread_key, t); }
  return [...map.values()].filter((t) => t.messages.some((m) => m.folder === folderName)).map((t) => {
    t.messages.sort((a, b) => String(a.date).localeCompare(String(b.date))); const last = t.messages.at(-1);
    return { key: t.key, subject: t.messages[0].subject, last, count: t.messages.length, unread: t.messages.some((m) => m.folder === 'inbox' && !m.read), participants: [...new Set(t.messages.flatMap((m) => [m.from, ...(m.to || [])]).map((x) => parseAddresses(x)[0]?.address).filter(Boolean))] };
  }).sort((a, b) => String(b.last.date).localeCompare(String(a.last.date)));
}
/** Wyszukiwanie w obrębie konta (lub wszystkich kont, pogrupowane — nigdy wspólny wątek). */
export function search(q, { accountId = null } = {}) {
  const terms = String(q || '').toLowerCase().split(/\s+/).filter(Boolean); if (!terms.length) return [];
  return store.all('mail').filter((m) => (!accountId || m.account_id === accountId) && m.folder !== 'draft')
    .filter((m) => { const hay = `${m.subject} ${m.from} ${(m.to || []).join(' ')} ${(m.cc || []).join(' ')} ${m.text} ${(m.attachments || []).map((a) => a.filename).join(' ')}`.toLowerCase(); return terms.every((t) => hay.includes(t)); })
    .sort((a, b) => String(b.date).localeCompare(String(a.date))).slice(0, 100);
}
function threadKeyFor(accId, { gmailThread, messageId, inReplyTo, references }) {
  if (gmailThread) return `g:${gmailThread}`;
  const refs = [...String(references || '').match(/<[^>]+>/g) || [], ...(inReplyTo ? [inReplyTo] : [])];
  for (const r of refs) { const hit = byAcc(accId).find((m) => m.message_id === r); if (hit) return hit.thread_key; }
  return `r:${refs[0] || messageId || store.uid()}`;
}
async function upsert(accId, providerId, rec) {
  const ex = byAcc(accId).find((m) => m.provider_id === providerId || (rec.message_id && m.message_id === rec.message_id && m.folder === rec.folder));
  if (ex) { const keep = { read: ex.read, status: ex.status, op_id: ex.op_id, video_id: ex.video_id }; return store.put('mail', { ...ex, ...rec, ...Object.fromEntries(Object.entries(keep).filter(([, v]) => v != null)) }); }
  const injection = detectInjection(`${rec.subject}\n${rec.text}`);
  return store.put('mail', { account_id: accId, provider_id: providerId, read: rec.folder !== 'inbox', ...rec, injection: injection.length ? injection : null });
}

/** Synchronizacja: odebrane + wysłane (+ szkice Gmaila). Zwraca liczbę nowych/zmienionych. */
export async function sync(id, { max = 30 } = {}) {
  const a = account(id); guardBlocked(a);
  const h = await authHeader(a); let n = 0;
  if (a.kind === 'gmail') {
    for (const [label, fold] of [['INBOX', 'inbox'], ['SENT', 'sent']]) {
      const list = (await request(`${GM}/messages?labelIds=${label}&maxResults=${max}`, { headers: h })).data.messages || [];
      for (const { id: mid } of list) {
        if (byAcc(id).some((m) => m.provider_id === mid && m.synced_full)) continue;
        const g = parseGmail((await request(`${GM}/messages/${mid}?format=full`, { headers: h })).data);
        await upsert(id, mid, { folder: fold, synced_full: true, thread_key: threadKeyFor(id, { gmailThread: g.threadId }), gmail_thread: g.threadId, message_id: g.headers['message-id'] || null, in_reply_to: g.headers['in-reply-to'] || null, references: g.headers.references || null, from: g.headers.from || '', to: parseAddresses(g.headers.to).map((x) => x.address), cc: parseAddresses(g.headers.cc).map((x) => x.address), reply_to: g.headers['reply-to'] || null, subject: g.headers.subject || '(bez tematu)', text: g.text || htmlToText(g.html), html: g.html || null, date: new Date(g.internalDate || Date.parse(g.headers.date) || Date.now()).toISOString(), attachments: g.attachments.map((x) => ({ filename: x.filename, type: x.type, size: x.size, provider_ref: x.provider_ref, cid: x.cid })), status: fold === 'sent' ? 'sent' : undefined });
        n++;
      }
    }
  } else {
    const list = (await request(`${RS}/emails/receiving?limit=${max}&to=${encodeURIComponent(a.address)}`, { headers: h })).data?.data || [];
    for (const it of list) {
      if (byAcc(id).some((m) => m.provider_id === it.id && m.synced_full)) continue;
      const f = (await request(`${RS}/emails/receiving/${it.id}`, { headers: h })).data;
      const H = Object.fromEntries(Object.entries(f.headers || {}).map(([k, v]) => [k.toLowerCase(), Array.isArray(v) ? v.join(' ') : v]));
      const mid = f.message_id || H['message-id'] || null;
      await upsert(id, it.id, { folder: 'inbox', synced_full: true, thread_key: threadKeyFor(id, { messageId: mid, inReplyTo: H['in-reply-to'], references: H.references }), message_id: mid, in_reply_to: H['in-reply-to'] || null, references: H.references || null, from: [].concat(f.from || '')[0], to: [].concat(f.to || []), cc: [].concat(f.cc || []), reply_to: [].concat(f.reply_to || [])[0] || null, subject: f.subject || '(bez tematu)', text: f.text || htmlToText(f.html), html: f.html || null, date: f.created_at || now(), attachments: (f.attachments || []).map((x) => ({ filename: x.filename, type: x.content_type, size: x.size, provider_ref: x.id, cid: x.content_id || null })), auth: f.authentication || null });
      n++;
    }
    // wysłane z domeny: zapisujemy lokalnie przy wysyłce; tu odświeżamy statusy doręczenia
    for (const m of byAcc(id).filter((x) => x.folder === 'sent' && x.provider_id && ['sent', 'delayed', 'unknown'].includes(x.status))) { try { await refreshStatus(m.id); } catch {} }
  }
  // zwroty (mailer-daemon) z odwołaniem do naszego Message-ID → status „odrzucona”
  for (const b of byAcc(id).filter((m) => m.folder === 'inbox' && /mailer-daemon|postmaster|mail delivery/i.test(m.from) && !m.bounce_checked)) {
    const hit = byAcc(id).find((m) => m.folder === 'sent' && m.message_id && b.text?.includes(m.message_id.replace(/[<>]/g, '')));
    if (hit) await store.put('mail', { ...hit, status: 'bounced', status_detail: 'zwrot od serwera odbiorcy', status_at: now() });
    await store.put('mail', { ...b, bounce_checked: true });
  }
  await store.put('mailaccounts', { ...account(id), synced_at: now(), status: 'połączone', error: null });
  return n;
}
export async function markRead(id) { const m = message(id); if (m && !m.read) await store.put('mail', { ...m, read: true }); }

/** Pobranie załącznika odebranej wiadomości (Gmail: API; domena: tymczasowy adres z CDN Resend). */
export async function fetchAttachment(msgId, idx) {
  const m = message(msgId); const a = account(m.account_id); const att = m.attachments[idx]; guardBlocked(a);
  if (att.media_id) return { bytes: new Uint8Array(await store.readMedia(att.media_id)), ...att };
  const h = await authHeader(a);
  let bytes;
  if (a.kind === 'gmail') bytes = unb64((await request(`${GM}/messages/${m.provider_id}/attachments/${att.provider_ref}`, { headers: h })).data.data);
  else { const d = (await request(`${RS}/emails/receiving/${m.provider_id}/attachments/${att.provider_ref}`, { headers: h })).data; bytes = (await request(d.download_url, { raw: true })).data; }
  return { bytes, ...att };
}

// ---------- szkice, odpowiedzi, przekazywanie ----------
/** Nowy szkic. Odpowiedź tylko z tego samego konta, z którego przyszła wiadomość (konta się nie mieszają). */
export async function createDraft(accId, { to = '', cc = '', bcc = '', subject = '', text = '', replyToMsg = null, forwardMsg = null, lang = null, attachments = [], kind = 'tekst' } = {}) {
  const a = account(accId); if (!a) throw new Error('Wybierz konto nadawcy.');
  const d = { account_id: accId, folder: 'draft', status: 'draft', kind, op_id: `mail:${store.uid()}`, to: parseAddresses(to).map((x) => x.address), cc: parseAddresses(cc).map((x) => x.address), bcc: parseAddresses(bcc).map((x) => x.address), subject, text, lang, attachments: [...attachments], date: now(), created_at: now() };
  if (replyToMsg) {
    const o = message(replyToMsg); if (!o) throw new Error('Brak wiadomości.');
    if (o.account_id !== accId) throw Object.assign(new Error('Odpowiedź musi wyjść z konta, na które przyszła wiadomość. Użyj „Przekaż”, jeśli chcesz przenieść sprawę na inne konto.'), { code: 'ACCOUNT_MIX' });
    const own = a.address; const from = parseAddresses(o.reply_to || o.from)[0]?.address;
    d.to = d.to.length ? d.to : o.folder === 'sent' ? o.to : [from];
    if (!cc) d.cc = [...new Set([...(o.to || []), ...(o.cc || [])].filter((x) => x && x !== own && !d.to.includes(x)))];
    d.subject = subject || (/^re:/i.test(o.subject) ? o.subject : `Re: ${o.subject}`);
    d.in_reply_to = o.message_id; d.references = [o.references, o.message_id].filter(Boolean).join(' ');
    d.thread_key = o.thread_key; d.gmail_thread = o.gmail_thread || null; d.reply_of = o.id;
  }
  if (forwardMsg) {
    const o = message(forwardMsg); if (!o) throw new Error('Brak wiadomości.');
    d.subject = subject || `Fwd: ${o.subject}`;
    d.text = `${text}\n\n---------- Przekazana wiadomość ----------\nOd: ${o.from}\nData: ${o.date}\nTemat: ${o.subject}\nDo: ${(o.to || []).join(', ')}\n\n${o.text || ''}`;
    d.forward_of = o.id; d.forward_attachments = (o.attachments || []).map((_, i) => i);
  }
  return store.put('mail', d);
}
export async function updateDraft(id, patch) {
  const d = message(id); if (!d || d.folder !== 'draft') throw new Error('To nie jest szkic.');
  if (patch.account_id && patch.account_id !== d.account_id && (d.reply_of || d.thread_key)) throw Object.assign(new Error('Odpowiedź w wątku nie może zmienić konta nadawcy.'), { code: 'ACCOUNT_MIX' });
  const p = { ...patch }; for (const k of ['to', 'cc', 'bcc']) if (k in p) p[k] = parseAddresses(p[k]).map((x) => x.address);
  return store.put('mail', { ...d, ...p, status: 'draft', approved_at: null });
}
export async function addAttachment(draftId, { filename, type, bytes }) {
  const d = message(draftId);
  const media = await store.putMedia({ kind: 'mail-attachment', name: filename, mime: type || 'application/octet-stream', size: bytes.byteLength ?? bytes.length }, bytes.buffer ? bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) : bytes);
  return store.put('mail', { ...d, attachments: [...(d.attachments || []), { filename, type, size: bytes.byteLength ?? bytes.length, media_id: media.id }] });
}
export async function removeAttachment(draftId, idx) { const d = message(draftId); return store.put('mail', { ...d, attachments: d.attachments.filter((_, i) => i !== idx) }); }

// ---------- kontrola przed wysłaniem ----------
/** Sekrety przestrzeni firmy: ceny zakupu, prowizje, marże, nazwy dostawców (MATANGEL) — nie mogą wyjść do kontrahenta. */
export function spaceSecrets(spaceId, recipients = []) {
  if (!spaceId) return [];
  const out = []; const recDomains = new Set(recipients.map((r) => r.split('@')[1]));
  for (const d of store.all('deals').filter((x) => x.project_id === spaceId)) {
    if (d.cost) out.push({ kind: 'cena zakupu', value: String(d.cost) });
    if (d.commission) out.push({ kind: 'prowizja', value: String(d.commission) });
  }
  for (const p of store.all('partners').filter((x) => x.project_id === spaceId && x.kind === 'dostawca' && x.name)) {
    const dom = String(p.email || '').split('@')[1];
    if (!dom || !recDomains.has(dom)) out.push({ kind: 'dostawca', value: p.name });
  }
  for (const a of store.all('assets').filter((x) => x.project_id === spaceId && x.cost)) out.push({ kind: 'koszt zakupu', value: String(a.cost) });
  return out;
}
const numVariants = (v) => { const n = Number(String(v).replace(',', '.')); if (!Number.isFinite(n) || n === 0) return [String(v)]; const f2 = n.toFixed(2); return [...new Set([String(v), f2, f2.replace('.', ','), String(n), String(n).replace('.', ',')])]; };
function sentToday(a) { const day = now().slice(0, 10); return (a.sent_today || {})[day] || 0; }

/** Kontrola szkicu: odbiorcy, limity domeny, poufność, rozmiar, brakujące załączniki. → { ok, errors, warnings } */
/** Miejsca, w których model zostawił lukę zamiast zmyślać (np. „[UZUPEŁNIJ: cena]”). */
export function placeholders(text) { return [...String(text || '').matchAll(/\[(?:UZUPEŁNIJ|UZUPELNIJ|TODO|FILL|XXX)[^\]]*\]/gi)].map((m) => m[0]); }
export function preflight(id) {
  const d = message(id); const a = account(d.account_id); const errors = []; const warnings = [];
  const rec = [...d.to, ...(d.cc || []), ...(d.bcc || [])];
  if (!d.to.length) errors.push('Brak odbiorcy.');
  const holes = placeholders(`${d.subject || ''}\n${d.text || ''}\n${d.script || ''}`);
  if (holes.length) errors.push(`Treść zawiera miejsca do uzupełnienia (${holes.slice(0, 3).join('; ')}) — ALTER nie zgaduje cen, terminów ani zobowiązań. Uzupełnij je przed wysyłką.`);
  if (d.video_id && d.video_codec && !d.video_codec.universal && !d.video_link) warnings.push(`Film: ${d.video_codec.label} — ${d.video_codec.note}.`);
  const vh = store.get('settings', 'voiceHealth')?.value;
  // korespondencja handlowa = użycie komercyjne: silnik o licencji niekomercyjnej jest zablokowany (Twój głos), nie tylko ostrzegany
  if ((d.voice_media || d.video_id) && vh && vh.commercial_use === false) errors.push(`Licencja głosu: silnik ${vh.engine} (${vh.license}) pozwala tylko na użycie niekomercyjne — korespondencja handlowa jest zablokowana. Przełącz serwer głosu na Chatterbox (MIT) albo wyślij wiadomość bez Twojego głosu.`);
  if ((d.voice_media || d.video_id) && !vh) warnings.push('Nie sprawdzono licencji silnika głosu — sprawdź serwer w „Mój głos” przed wysyłką.');
  for (const r of rec) if (!isEmail(r)) errors.push(`Nieprawidłowy adres: ${r}`);
  const L = LIMITS[a.kind];
  if (rec.length > L.maxRecipients) errors.push(`Za dużo odbiorców (${rec.length}) — konto ${a.address} służy do korespondencji 1:1 (limit ${L.maxRecipients}). Masowa wysyłka jest wyłączona.`);
  if (sentToday(a) >= L.maxPerDay) errors.push(`Dzienny limit wysyłki z ${a.address} (${L.maxPerDay}) osiągnięty — ochrona reputacji domeny.`);
  if (!String(d.subject || '').trim()) warnings.push('Brak tematu.');
  if (!String(d.text || '').trim() && !d.video_id) errors.push('Pusta treść.');
  const size = (d.attachments || []).reduce((s, x) => s + (x.size || 0), 0) + (d.video_size || 0);
  if (size > LIMITS.maxAttachmentBytes) errors.push(`Załączniki ${Math.round(size / 1048576)} MB — limit ${LIMITS.maxAttachmentBytes / 1048576} MB (użyj odnośnika do filmu zamiast załącznika).`);
  const body = `${d.subject}\n${d.text}\n${d.transcript || ''}`;
  for (const s of spaceSecrets(a.space_id, rec)) {
    const hit = s.kind === 'dostawca' ? new RegExp(`\\b${s.value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(body) : numVariants(s.value).some((v) => new RegExp(`(^|[^\\d.,])${v.replace(/[.]/g, '\\.')}([^\\d]|$)`).test(body));
    if (hit) errors.push(`Poufne (${s.kind}) w treści: „${s.value}” — zasady MATANGEL nie pozwalają tego wysłać.`);
  }
  if (/w załączniku|załączam|in der anlage|anbei|attached|please find/i.test(body) && !(d.attachments || []).length && !d.video_id) warnings.push('Treść wspomina o załączniku, ale nic nie dołączono.');
  if (d.lang && d.lang !== 'pl' && /\b(sztuk|szt\.|dziękuję|pozdrawiam|w załączniku)\b/i.test(d.text)) warnings.push('W tekście obcojęzycznym są polskie słowa.');
  return { ok: !errors.length, errors, warnings };
}

// ---------- wysyłka ----------
async function attachmentsFor(d) {
  const out = [];
  for (const x of d.attachments || []) { if (!x.media_id) continue; const buf = await store.readMedia(x.media_id); out.push({ filename: x.filename, type: x.type, bytes: new Uint8Array(buf) }); }
  if (d.forward_of) for (const i of d.forward_attachments || []) { const f = await fetchAttachment(d.forward_of, i); out.push({ filename: f.filename, type: f.type, bytes: f.bytes }); }
  return out;
}
function signature(a, html) { return html ? (a.signature_html || (a.signature_text ? `<p style="white-space:pre-line">${a.signature_text.replace(/</g, '&lt;')}</p>` : '')) : a.signature_text || ''; }

/**
 * Akceptacja + wysyłka. Wymaga autoryzacji właściciela (PIN zweryfikowany w interfejsie → authorized: true).
 * Jedna operacja = jedna wysyłka: ponowienie zwraca zapisany wynik; przy niejasnym błędzie sieci — sprawdzenie u dostawcy
 * (Gmail: Message-ID w wysłanych; Resend: Idempotency-Key), zanim cokolwiek zostanie wysłane ponownie.
 */
export async function approveAndSend(id, { authorized = false, html = null, inline = [], extraAttachments = [] } = {}) {
  if (authorized !== true) throw Object.assign(new Error('Wysyłka wymaga Twojej akceptacji (PIN).'), { code: 'AUTH' });
  const d0 = message(id); const a = account(d0.account_id); guardBlocked(a);
  const pf = preflight(id); if (!pf.ok) throw Object.assign(new Error(pf.errors.join(' ')), { code: 'PREFLIGHT', errors: pf.errors });
  const out = await runOnce(d0.op_id, 'mail.send', async () => {
    const d = message(id);
    const domain = a.address.split('@')[1];
    const messageId = d.message_id || newMessageId(domain);
    await store.put('mail', { ...d, status: 'sending', message_id: messageId, approved_at: now() });
    const text = `${d.text}${signature(a, false) ? `\n\n--\n${signature(a, false)}` : ''}`;
    const htmlBody = html ? html.replace('<!--SIGNATURE-->', signature(a, true)) : null;
    const files = [...(await attachmentsFor(d)), ...extraAttachments];
    const from = { name: a.display_name, address: a.address };
    let result;
    try {
      if (a.kind === 'gmail') result = await sendGmail(a, d, { from, text, html: htmlBody, inline, files, messageId });
      else result = await sendResend(a, d, { from, text, html: htmlBody, inline, files, messageId });
    } catch (e) {
      // niejasny wynik (brak połączenia w trakcie) → sprawdzamy u dostawcy, zanim pozwolimy ponowić
      if (e.network && a.kind === 'gmail') { const found = await findSentByMessageId(a, messageId).catch(() => null); if (found) result = { provider_id: found.id, gmail_thread: found.threadId, confirmed: 'Gmail: wiadomość jest w wysłanych' }; }
      if (!result) { await store.put('mail', { ...message(id), status: e.network ? 'unknown' : 'failed', status_detail: e.message, status_at: now() }); throw e; }
    }
    const day = now().slice(0, 10); const acc = account(a.id);
    await store.put('mailaccounts', { ...acc, sent_today: { [day]: (acc.sent_today?.[day] || 0) + 1 } });
    const sent = await store.put('mail', { ...message(id), folder: 'sent', status: 'sent', provider_id: result.provider_id, gmail_thread: result.gmail_thread || d.gmail_thread || null, thread_key: d.thread_key || (result.gmail_thread ? `g:${result.gmail_thread}` : `r:${messageId}`), message_id: messageId, date: now(), sent_text: text, sent_html: !!htmlBody, confirmation: result.confirmed, status_at: now() });
    await store.logEvent('mail.sent', { account: a.address, to: d.to.length + (d.cc || []).length + (d.bcc || []).length, provider: a.kind, provider_id: result.provider_id, attachments: files.length, video: !!d.video_id });
    return { id: sent.id, provider_id: result.provider_id, confirmation: result.confirmed };
  });
  return { ...(out.result || {}), replayed: !!out.replayed };
}
async function sendGmail(a, d, { from, text, html, inline, files, messageId }) {
  const { raw } = buildMime({ from: [from], to: d.to, cc: d.cc, bcc: d.bcc, includeBcc: true, replyTo: a.reply_to || '', subject: d.subject, text, html, inline, attachments: files, messageId, inReplyTo: d.in_reply_to, references: d.references, headers: { 'X-Alter-Op': d.op_id } });
  const b = `=_alter_upload_${store.uid()}`;
  const meta = d.gmail_thread ? { threadId: d.gmail_thread } : {};
  const body = `--${b}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(meta)}\r\n--${b}\r\nContent-Type: message/rfc822\r\n\r\n${raw}\r\n--${b}--`;
  const r = (await request('https://gmail.googleapis.com/upload/gmail/v1/users/me/messages/send?uploadType=multipart', { method: 'POST', headers: { ...(await authHeader(a)), 'content-type': `multipart/related; boundary=${b}` }, body, timeoutMs: 180000 })).data;
  if (!(r.labelIds || []).includes('SENT')) throw new Error('Gmail nie potwierdził wysłania (brak etykiety SENT).');
  return { provider_id: r.id, gmail_thread: r.threadId, confirmed: 'Gmail: SENT' };
}
async function findSentByMessageId(a, messageId) {
  const r = (await request(`${GM}/messages?q=${encodeURIComponent(`in:sent rfc822msgid:${messageId.replace(/[<>]/g, '')}`)}&maxResults=1`, { headers: await authHeader(a) })).data;
  return r.messages?.[0] ? (await request(`${GM}/messages/${r.messages[0].id}?format=minimal`, { headers: await authHeader(a) })).data : null;
}
async function sendResend(a, d, { from, text, html, inline, files, messageId }) {
  const fmt = (x) => (x.name ? `${x.name} <${x.address}>` : x.address);
  const headers = { 'Message-ID': messageId, 'X-Alter-Op': d.op_id }; if (d.in_reply_to) headers['In-Reply-To'] = d.in_reply_to; if (d.references) headers.References = d.references;
  const body = { from: fmt(from), to: d.to, subject: d.subject, text, headers,
    ...(d.cc?.length ? { cc: d.cc } : {}), ...(d.bcc?.length ? { bcc: d.bcc } : {}), ...(a.reply_to ? { reply_to: a.reply_to } : {}), ...(html ? { html } : {}),
    attachments: [...inline.map((f) => ({ filename: f.filename, content: f.b64 || b64(f.bytes), content_type: f.type, content_id: f.cid })), ...files.map((f) => ({ filename: f.filename, content: f.b64 || b64(f.bytes), content_type: f.type }))] };
  if (!body.attachments.length) delete body.attachments;
  const r = (await request(`${RS}/emails`, { method: 'POST', headers: { ...(await authHeader(a)), 'Idempotency-Key': d.op_id }, json: body, timeoutMs: 180000 })).data;
  if (!r?.id) throw new Error('Resend nie zwrócił identyfikatora wysyłki.');
  return { provider_id: r.id, confirmed: 'Resend: przyjęta do wysyłki' };
}
/** Status doręczenia (Resend: ostatnie zdarzenie; Gmail: tylko „wysłana” + zwroty wykryte przy synchronizacji). */
export async function refreshStatus(id) {
  const m = message(id); const a = account(m.account_id);
  if (a.kind !== 'resend' || !m.provider_id) return m.status;
  const r = (await request(`${RS}/emails/${m.provider_id}`, { headers: await authHeader(a) })).data;
  const st = RESEND_EVENT[r.last_event] || 'sent';
  await store.put('mail', { ...m, status: st, status_detail: `Resend: ${r.last_event}`, status_at: now() });
  return st;
}

// ---------- ALTER przygotowuje odpowiedź ----------
/** Kontekst dla modelu: wyłącznie ten wątek tego konta (treść cudzych maili jako dane) + wiedza przestrzeni konta. */
export function replyContext(draftId) {
  const d = message(draftId); const a = account(d.account_id);
  const msgs = d.thread_key ? thread(a.id, d.thread_key) : [];
  const history = msgs.map((m) => `[${m.folder === 'sent' ? 'JA' : 'ROZMÓWCA'} · ${m.date?.slice(0, 16)} · od: ${m.from}]\n${wrapUntrusted((m.text || '').slice(0, 4000), 'e-mail').text || ''}`).join('\n\n');
  return { account: a, history, lastIncoming: [...msgs].reverse().find((m) => m.folder === 'inbox') || null };
}
/** ALTER przygotowuje treść szkicu: polecenie właściciela + historia wątku; język z ostatniej wiadomości rozmówcy lub wybrany. */
/** Język rozmowy: większość wiadomości rozmówcy w wątku, przy remisie — język pierwszej
 *  (pojedyncza wiadomość w innym języku nie przestawia rozmowy). null, gdy brak wiadomości przychodzących. */
export async function threadLang(draftId) {
  const { detectLang } = await import('./lang.js');
  const d = message(draftId); if (!d?.thread_key) return null;
  const incoming = thread(d.account_id, d.thread_key).filter((m) => m.folder === 'inbox' && m.text);
  const ls = incoming.map((m) => detectLang(m.text, 'en')); const votes = {}; for (const l of ls) votes[l] = (votes[l] || 0) + 1;
  return Object.entries(votes).sort((x, y) => y[1] - x[1] || ls.indexOf(x[0]) - ls.indexOf(y[0]))[0]?.[0] || null;
}
export async function aiDraft(draftId, { instruction = '', lang = null } = {}) {
  const { draftEmail } = await import('./engine.js');
  const ctx = replyContext(draftId); const d = message(draftId);
  const target = lang || d.lang || (await threadLang(draftId)) || 'pl';
  const prof = (await import('./behavior.js')).promptProfile(['komunikacja', 'negocjacje', 'decyzje', 'wartosci']);
  const r = await draftEmail({ history: ctx.history, lastIncoming: ctx.lastIncoming, instruction, lang: target, subject: d.subject, ownerName: ctx.account.display_name, profile: prof });
  await store.put('mail', { ...message(draftId), subject: d.reply_of ? d.subject : (r.subject || d.subject), text: r.text, lang: target, ai: { model: r.model, at: new Date().toISOString(), instruction } });
  return { ...r, lang: target };
}
