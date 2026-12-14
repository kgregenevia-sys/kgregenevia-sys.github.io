// Kanały: Instagram (Business Login for Instagram), Facebook Messenger, WhatsApp Cloud API.
// Tylko oficjalne API Meta. Żadnych nieoficjalnych botów.
import { getConfig, hmacHex, timingSafeEqual, bump, now } from './db.js';

const IG_LIMIT = 1000; // limit znaków jednej wiadomości IG/Messenger
const WA_LIMIT = 4000;

function base(env, host) {
  // TEST_MODE pozwala skierować wywołania na lokalny serwer testowy (tylko lokalnie)
  if (env.TEST_MODE === '1' && env.TEST_GRAPH_BASE) return env.TEST_GRAPH_BASE + '/' + host;
  return 'https://' + host;
}

// ---------- weryfikacja podpisu webhooka ----------
export async function verifySignature(env, rawBody, header) {
  if (!header || !header.startsWith('sha256=')) return false;
  const given = header.slice(7);
  const secrets = [await getConfig(env, 'ig_app_secret'), await getConfig(env, 'fb_app_secret')].filter(Boolean);
  for (const s of secrets) {
    const calc = await hmacHex(s, rawBody);
    if (timingSafeEqual(calc, given)) return true;
  }
  return false;
}

// ---------- normalizacja zdarzeń z webhooka ----------
// Zwraca listę zdarzeń: {kind:'message'|'echo'|'comment'|'story_mention'|'read', channel, ...}
export function parseWebhook(body, igSelfId) {
  const out = [];
  const obj = body?.object;
  for (const entry of body?.entry || []) {
    if (obj === 'instagram' || obj === 'page') {
      const channel = obj === 'instagram' ? 'instagram' : 'messenger';
      for (const m of entry.messaging || []) {
        const msg = m.message;
        if (!msg && m.postback) {
          out.push({ kind: 'message', channel, from: m.sender?.id, to: m.recipient?.id, mid: 'pb:' + (m.postback.mid || m.timestamp + ':' + m.sender?.id), text: m.postback.title || '', payload: m.postback.payload, ts: m.timestamp });
          continue;
        }
        if (!msg) continue;
        if (msg.is_deleted) continue;
        if (msg.is_echo) {
          out.push({ kind: 'echo', channel, from: m.sender?.id, to: m.recipient?.id, mid: msg.mid, text: msg.text || '', ts: m.timestamp });
          continue;
        }
        const atts = msg.attachments || [];
        const mention = atts.find((a) => a.type === 'story_mention');
        if (mention) {
          out.push({ kind: 'story_mention', channel, from: m.sender?.id, mid: msg.mid, text: '', ts: m.timestamp });
          continue;
        }
        const storyReply = msg.reply_to?.story;
        out.push({
          kind: 'message', channel, from: m.sender?.id, to: m.recipient?.id, mid: msg.mid,
          text: msg.text || (atts.length ? '[załącznik: ' + atts.map((a) => a.type).join(', ') + ']' : ''),
          payload: msg.quick_reply?.payload || null,
          story_reply: storyReply ? { id: storyReply.id || null } : null,
          ts: m.timestamp,
        });
      }
      for (const ch of entry.changes || []) {
        if (ch.field === 'comments' || ch.field === 'live_comments') {
          const v = ch.value || {};
          if (igSelfId && v.from?.id && String(v.from.id) === String(igSelfId)) continue; // własne komentarze
          out.push({ kind: 'comment', channel: 'instagram', comment_id: v.id, from: v.from?.id, username: v.from?.username, text: v.text || '', media_id: v.media?.id, ts: Date.now() });
        }
      }
    } else if (obj === 'whatsapp_business_account') {
      for (const ch of entry.changes || []) {
        const v = ch.value || {};
        const phoneId = v.metadata?.phone_number_id;
        const names = Object.fromEntries((v.contacts || []).map((c) => [c.wa_id, c.profile?.name]));
        for (const msg of v.messages || []) {
          let text = '';
          if (msg.type === 'text') text = msg.text?.body || '';
          else if (msg.type === 'interactive') text = msg.interactive?.button_reply?.title || msg.interactive?.list_reply?.title || '';
          else if (msg.type === 'button') text = msg.button?.text || '';
          else text = '[załącznik: ' + msg.type + ']';
          out.push({ kind: 'message', channel: 'whatsapp', from: msg.from, name: names[msg.from], mid: msg.id, text, phone_id: phoneId, ts: Number(msg.timestamp) * 1000 });
        }
      }
    }
  }
  return out;
}

// ---------- wysyłka ----------
export function splitText(text, limit) {
  const parts = [];
  let t = String(text || '').trim();
  while (t.length > limit) {
    let cut = t.lastIndexOf('\n', limit);
    if (cut < limit * 0.5) cut = t.lastIndexOf('. ', limit);
    if (cut < limit * 0.5) cut = limit;
    parts.push(t.slice(0, cut + 1).trim());
    t = t.slice(cut + 1).trim();
  }
  if (t) parts.push(t);
  return parts;
}

async function postJSON(url, body, headers = {}) {
  const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) });
  const txt = await r.text();
  let data; try { data = JSON.parse(txt); } catch (_) { data = { raw: txt }; }
  return { ok: r.ok, status: r.status, data };
}

// options: {quickReplies:[{title,payload}], commentId, humanAgent}
export async function sendText(env, channel, recipientId, text, options = {}) {
  const ver = await getConfig(env, 'graph_version');
  const results = [];
  if (channel === 'test') return [{ ok: true, status: 200, data: { message_id: 'test-' + Date.now() } }];
  if (channel === 'instagram') {
    const token = await getConfig(env, 'ig_token');
    const igId = await getConfig(env, 'ig_user_id');
    if (!token || !igId) return [{ ok: false, status: 0, data: { error: 'Instagram nie jest połączony' } }];
    const parts = splitText(text, IG_LIMIT);
    for (let i = 0; i < parts.length; i++) {
      const recipient = options.commentId && i === 0 ? { comment_id: options.commentId } : { id: recipientId };
      const message = { text: parts[i] };
      if (i === parts.length - 1 && options.quickReplies?.length && !options.commentId) {
        message.quick_replies = options.quickReplies.slice(0, 13).map((q) => ({ content_type: 'text', title: q.title.slice(0, 20), payload: q.payload }));
      }
      const body = { recipient, message };
      if (options.humanAgent) body.tag = 'HUMAN_AGENT';
      results.push(await postJSON(`${base(env, 'graph.instagram.com')}/${ver}/${igId}/messages`, body, { authorization: 'Bearer ' + token }));
      if (options.commentId && i === 0 && parts.length > 1) break; // prywatna odpowiedź = 1 wiadomość
    }
  } else if (channel === 'messenger') {
    const token = await getConfig(env, 'fb_page_token');
    if (!token) return [{ ok: false, status: 0, data: { error: 'Messenger nie jest połączony' } }];
    for (const [i, part] of splitText(text, IG_LIMIT).entries()) {
      const body = { recipient: { id: recipientId }, messaging_type: options.humanAgent ? 'MESSAGE_TAG' : 'RESPONSE', message: { text: part } };
      if (options.humanAgent) body.tag = 'HUMAN_AGENT';
      if (i === 0 && options.quickReplies?.length) body.message.quick_replies = options.quickReplies.slice(0, 13).map((q) => ({ content_type: 'text', title: q.title.slice(0, 20), payload: q.payload }));
      results.push(await postJSON(`${base(env, 'graph.facebook.com')}/${ver}/me/messages?access_token=${encodeURIComponent(token)}`, body));
    }
  } else if (channel === 'whatsapp') {
    const token = await getConfig(env, 'wa_token');
    const phoneId = await getConfig(env, 'wa_phone_id');
    if (!token || !phoneId) return [{ ok: false, status: 0, data: { error: 'WhatsApp nie jest połączony' } }];
    for (const part of splitText(text, WA_LIMIT)) {
      results.push(await postJSON(`${base(env, 'graph.facebook.com')}/${ver}/${phoneId}/messages`, { messaging_product: 'whatsapp', recipient_type: 'individual', to: recipientId, type: 'text', text: { preview_url: true, body: part } }, { authorization: 'Bearer ' + token }));
    }
    if (results.some((r) => r.ok)) await bump(env, 'wa_out_' + new Date().toISOString().slice(0, 7), results.filter((r) => r.ok).length);
  } else {
    return [{ ok: false, status: 0, data: { error: 'nieznany kanał ' + channel } }];
  }
  return results;
}

// publiczna odpowiedź pod komentarzem (np. „Wysłałam Ci wiadomość 💚”)
export async function replyToComment(env, commentId, text) {
  const ver = await getConfig(env, 'graph_version');
  const token = await getConfig(env, 'ig_token');
  if (!token) return { ok: false, data: { error: 'Instagram nie jest połączony' } };
  return postJSON(`${base(env, 'graph.instagram.com')}/${ver}/${commentId}/replies`, { message: text }, { authorization: 'Bearer ' + token });
}

// ---------- Instagram: logowanie biznesowe (OAuth) i subskrypcja webhooków ----------
export function igAuthorizeUrl(appId, redirectUri, state) {
  const scope = 'instagram_business_basic,instagram_business_manage_messages,instagram_business_manage_comments';
  return `https://www.instagram.com/oauth/authorize?enable_fb_login=0&force_authentication=1&client_id=${encodeURIComponent(appId)}&redirect_uri=${encodeURIComponent(redirectUri)}&response_type=code&scope=${scope}&state=${encodeURIComponent(state)}`;
}

export async function igExchangeCode(env, code, redirectUri) {
  const appId = await getConfig(env, 'ig_app_id');
  const secret = await getConfig(env, 'ig_app_secret');
  const form = new URLSearchParams({ client_id: appId, client_secret: secret, grant_type: 'authorization_code', redirect_uri: redirectUri, code: code.replace(/#_$/, '') });
  const r1 = await fetch(base(env, 'api.instagram.com') + '/oauth/access_token', { method: 'POST', body: form });
  const short = await r1.json();
  if (!r1.ok || !short.access_token) throw new Error('Wymiana kodu nieudana: ' + JSON.stringify(short).slice(0, 300));
  const r2 = await fetch(`${base(env, 'graph.instagram.com')}/access_token?grant_type=ig_exchange_token&client_secret=${encodeURIComponent(secret)}&access_token=${encodeURIComponent(short.access_token)}`);
  const long = await r2.json();
  if (!r2.ok || !long.access_token) throw new Error('Token długoterminowy nieudany: ' + JSON.stringify(long).slice(0, 300));
  return { token: long.access_token, expires_in: long.expires_in, user_id: String(short.user_id || '') };
}

export async function igMe(env, token) {
  const ver = await getConfig(env, 'graph_version');
  const r = await fetch(`${base(env, 'graph.instagram.com')}/${ver}/me?fields=user_id,username,account_type,name&access_token=${encodeURIComponent(token)}`);
  return { ok: r.ok, data: await r.json() };
}

export async function igSubscribe(env, token) {
  const ver = await getConfig(env, 'graph_version');
  const r = await fetch(`${base(env, 'graph.instagram.com')}/${ver}/me/subscribed_apps?subscribed_fields=messages,messaging_postbacks,comments&access_token=${encodeURIComponent(token)}`, { method: 'POST' });
  return { ok: r.ok, data: await r.json() };
}

export async function igRefresh(env) {
  const token = await getConfig(env, 'ig_token');
  if (!token) return null;
  const r = await fetch(`${base(env, 'graph.instagram.com')}/refresh_access_token?grant_type=ig_refresh_token&access_token=${encodeURIComponent(token)}`);
  const d = await r.json();
  return r.ok && d.access_token ? d : { error: d };
}

export async function igProfile(env, igsid) {
  // nazwa użytkownika nadawcy (do CRM) — tylko podstawowe pola
  const ver = await getConfig(env, 'graph_version');
  const token = await getConfig(env, 'ig_token');
  if (!token) return null;
  try {
    const r = await fetch(`${base(env, 'graph.instagram.com')}/${ver}/${igsid}?fields=username,name&access_token=${encodeURIComponent(token)}`);
    if (!r.ok) return null;
    return await r.json();
  } catch (_) { return null; }
}

export const within24h = (lastInbound) => lastInbound && now() - lastInbound < 24 * 3600;
export const within7d = (lastInbound) => lastInbound && now() - lastInbound < 7 * 24 * 3600;
