// MIME (RFC 5322 / 2045 / 2047 / 2231): budowa wiadomości z wersją tekstową, HTML, obrazami w treści (cid:) i załącznikami
// oraz odczyt wiadomości Gmaila. Wszystkie części kodowane base64, nagłówki spoza ASCII — encoded-words (UTF-8).
const enc = new TextEncoder();

export function b64(bytes) {
  const u = bytes instanceof Uint8Array ? bytes : enc.encode(String(bytes));
  let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000));
  return btoa(s);
}
export const b64url = (x) => b64(x).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export function unb64(s) {
  const t = String(s || '').replace(/-/g, '+').replace(/_/g, '/').replace(/\s/g, ''); const p = t + '='.repeat((4 - (t.length % 4)) % 4);
  const bin = atob(p); const u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return u;
}
const wrap = (s) => s.replace(/.{1,76}/g, '$&\r\n');
const ascii = (s) => /^[\x20-\x7e]*$/.test(s);

/** Nagłówek: ASCII bez zmian, inaczej =?UTF-8?B?…?= w kawałkach ≤ 45 bajtów (linia ≤ 76 znaków). */
export function encodeWord(s) {
  s = String(s ?? '');
  if (ascii(s)) return s;
  const out = []; let chunk = '';
  for (const ch of s) { if (enc.encode(chunk + ch).length > 45) { out.push(chunk); chunk = ''; } chunk += ch; }
  if (chunk) out.push(chunk);
  return out.map((c) => `=?UTF-8?B?${b64(c)}?=`).join('\r\n ');
}
const EMAIL = /^[^\s@<>()",;:]+@[^\s@<>()",;:]+\.[^\s@<>()",;:]{2,}$/;
export const isEmail = (a) => EMAIL.test(String(a || '').trim());
/** „Imię Nazwisko <a@b.pl>”, „a@b.pl”, listy po przecinku/średniku → [{ name, address }]. */
export function parseAddresses(input) {
  if (Array.isArray(input)) return input.flatMap(parseAddresses);
  const out = [];
  for (const part of String(input || '').split(/[,;\n]+/)) {
    const p = part.trim(); if (!p) continue;
    const m = p.match(/^\s*"?([^"<]*?)"?\s*<([^>]+)>\s*$/);
    const address = (m ? m[2] : p).trim().toLowerCase(); const name = m ? m[1].trim() : '';
    out.push({ name, address, valid: isEmail(address) });
  }
  return out;
}
export const fmtAddress = ({ name, address }) => (name ? `${ascii(name) ? `"${name.replace(/"/g, '')}"` : encodeWord(name)} <${address}>` : address);
const fmtList = (l) => parseAddresses(l).map(fmtAddress).join(', ');
const rand = () => Math.random().toString(36).slice(2, 12) + Date.now().toString(36);
export const newMessageId = (domain = 'alter.local') => `<${rand()}.${rand()}@${domain}>`;
const rfcDate = (d = new Date()) => d.toUTCString().replace('GMT', '+0000');
function fileHeaders(f, disposition) {
  const name = f.filename || 'plik';
  const nameParam = ascii(name) ? `"${name.replace(/"/g, '')}"` : `"${encodeWord(name).replace(/\r\n /g, ' ')}"`;
  // RFC 2231: długa nazwa w kontynuacjach filename*0*=…, filename*1*=… (linie ≤ 78 znaków)
  let star = '';
  if (!ascii(name)) { const e = encodeURIComponent(name).replace(/'/g, '%27'); const parts = e.match(/(%[0-9A-F]{2}|[^%]){1,20}/g).reduce((a, x) => { if (!a.length || (a[a.length - 1] + x).length > 60) a.push(x); else a[a.length - 1] += x; return a; }, []); star = '; ' + parts.map((c, i) => `filename*${i}*=${i === 0 ? "UTF-8''" : ''}${c}`).join(';\r\n '); }
  return [`Content-Type: ${f.type || 'application/octet-stream'};\r\n name=${nameParam}`, 'Content-Transfer-Encoding: base64',
    `Content-Disposition: ${disposition};\r\n filename=${nameParam}${star ? `;\r\n${star.slice(1)}` : ''}`, ...(f.cid ? [`Content-ID: <${f.cid}>`, `X-Attachment-Id: ${f.cid}`] : [])].join('\r\n');
}
const part = (headers, body) => `${headers}\r\n\r\n${body}`;
const multipart = (type, parts) => { const b = `=_alter_${rand()}`; return { header: `Content-Type: multipart/${type}; boundary="${b}"`, body: parts.map((p) => `--${b}\r\n${p}\r\n`).join('') + `--${b}--` }; };

/**
 * buildMime({ from, to, cc, bcc, replyTo, subject, text, html, inline:[{cid,filename,type,bytes|b64}], attachments:[…],
 *   messageId, inReplyTo, references, headers, includeBcc }) → { raw, messageId }
 * Bcc trafia do nagłówków tylko dla Gmaila (includeBcc) — Gmail sam go usuwa przed doręczeniem.
 */
export function buildMime(m) {
  const messageId = m.messageId || newMessageId(String(parseAddresses(m.from)[0]?.address || 'a@alter.local').split('@')[1]);
  const textPart = part('Content-Type: text/plain; charset=UTF-8\r\nContent-Transfer-Encoding: base64', wrap(b64(m.text || '')).trimEnd());
  let body;
  if (m.html) {
    const alt = multipart('alternative', [textPart, part('Content-Type: text/html; charset=UTF-8\r\nContent-Transfer-Encoding: base64', wrap(b64(m.html)).trimEnd())]);
    body = alt;
    if (m.inline?.length) body = multipart('related; type="multipart/alternative"', [part(alt.header, alt.body), ...m.inline.map((f) => part(fileHeaders(f, 'inline'), wrap(f.b64 || b64(f.bytes)).trimEnd()))]);
  } else body = { header: 'Content-Type: text/plain; charset=UTF-8\r\nContent-Transfer-Encoding: base64', body: wrap(b64(m.text || '')).trimEnd() };
  if (m.attachments?.length) body = multipart('mixed', [part(body.header, body.body), ...m.attachments.map((f) => part(fileHeaders(f, 'attachment'), wrap(f.b64 || b64(f.bytes)).trimEnd()))]);
  const h = [`From: ${fmtList(m.from)}`, `To: ${fmtList(m.to)}`];
  if (parseAddresses(m.cc).length) h.push(`Cc: ${fmtList(m.cc)}`);
  if (m.includeBcc && parseAddresses(m.bcc).length) h.push(`Bcc: ${fmtList(m.bcc)}`);
  if (parseAddresses(m.replyTo).length) h.push(`Reply-To: ${fmtList(m.replyTo)}`);
  h.push(`Subject: ${encodeWord(m.subject || '')}`, `Date: ${rfcDate(m.date)}`, `Message-ID: ${messageId}`);
  if (m.inReplyTo) h.push(`In-Reply-To: ${m.inReplyTo}`);
  if (m.references) h.push(`References: ${m.references}`);
  for (const [k, v] of Object.entries(m.headers || {})) h.push(`${k}: ${encodeWord(v)}`);
  h.push('MIME-Version: 1.0', body.header);
  return { raw: `${h.join('\r\n')}\r\n\r\n${body.body}\r\n`, messageId };
}

/** Odczyt wiadomości Gmail (format=full): nagłówki, tekst, HTML, lista załączników. */
export function parseGmail(msg) {
  const H = {}; for (const x of msg.payload?.headers || []) H[x.name.toLowerCase()] = x.value;
  let text = '', html = ''; const attachments = [];
  const dec = new TextDecoder();
  const walk = (p) => {
    if (!p) return;
    const fn = p.filename || '';
    if (fn && (p.body?.attachmentId || p.body?.data)) attachments.push({ filename: fn, type: p.mimeType, size: p.body.size || 0, provider_ref: p.body.attachmentId || null, inline_data: p.body.attachmentId ? null : p.body.data, cid: (p.headers || []).find((x) => /content-id/i.test(x.name))?.value?.replace(/[<>]/g, '') || null });
    else if (p.mimeType === 'text/plain' && p.body?.data && !text) text = dec.decode(unb64(p.body.data));
    else if (p.mimeType === 'text/html' && p.body?.data && !html) html = dec.decode(unb64(p.body.data));
    (p.parts || []).forEach(walk);
  };
  walk(msg.payload);
  return { headers: H, text, html, attachments, labels: msg.labelIds || [], threadId: msg.threadId, id: msg.id, snippet: msg.snippet || '', internalDate: Number(msg.internalDate || 0) };
}

/** Tekst z HTML (wersja tekstowa / podgląd / analiza). */
export function htmlToText(html) {
  return String(html || '').replace(/<(script|style)[\s\S]*?<\/\1>/gi, '').replace(/<br\s*\/?>/gi, '\n').replace(/<\/(p|div|tr|li|h\d)>/gi, '\n')
    .replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'")
    .replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}
export const escapeHtml = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
