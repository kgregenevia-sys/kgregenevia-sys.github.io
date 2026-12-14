// Zielona Asystentka AI — backend (Cloudflare Worker). Działa 24/7, niezależnie od jakiejkolwiek sesji.
import { ensureSchema, getConfig, getConfigs, setConfig, hasConfig, audit, bump, now, today, sha256hex, randomToken, timingSafeEqual, DEFAULTS, SCHEMA_VERSION } from './db.js';
import { verifySignature, parseWebhook, igAuthorizeUrl, igExchangeCode, igMe, igSubscribe, sendText } from './channels.js';
import { handleMessage, handleComment, handleStoryMention, handleEcho, approveDraft, ownerSend, learn, deleteContactData, exportContactData, generateInsights, maintenance, verifyContactToken, notifyOwner, classify, guardOutput } from './agent.js';
import { page, homePage, privacyPage, deletionPage, workshopForm, setupPage, esc } from './pages.js';
import { panelHtml, manifest, iconSvg } from './panel.js';

const VERSION = '1.0.0';
const json = (d, status = 200) => new Response(JSON.stringify(d), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });
const bad = (msg, status = 400) => json({ error: msg }, status);

const PUBLIC_SETTINGS = ['brand_name', 'owner_name', 'owner_legal', 'owner_email', 'assistant_name', 'tone', 'categories', 'graph_version', 'llm_order', 'workers_ai_model', 'gemini_model', 'ai_daily_cap', 'wa_monthly_cap', 'per_contact_daily_cap', 'global_hourly_cap', 'retention_days', 'link_max_age_days', 'owner_pause_hours', 'story_mention_thanks', 'ntfy_topic', 'payment_info', 'ig_app_id', 'fb_page_id', 'wa_phone_id'];
const SECRET_SETTINGS = ['ig_app_secret', 'fb_app_secret', 'fb_page_token', 'wa_token', 'gemini_key'];

let lastMaintCheck = 0;

// tylko testy: licznik zapytań D1 na jedno wywołanie (limit planu Free = 50)
function countQueries(env) {
  const q = { n: 0 };
  const wrapStmt = (st) => new Proxy(st, { get(t, p) { if (p === '__real') return t; const v = t[p]; if (p === 'bind') return (...a) => wrapStmt(t.bind(...a)); if (['run', 'first', 'all', 'raw'].includes(p)) return (...a) => { q.n++; return v.apply(t, a); }; return typeof v === 'function' ? v.bind(t) : v; } });
  const db = new Proxy(env.DB, { get(t, p) { const v = t[p]; if (p === 'prepare') return (sql) => wrapStmt(t.prepare(sql)); if (p === 'batch') return (stmts) => { q.n++; return t.batch(stmts.map((x) => x.__real || x)); }; return typeof v === 'function' ? v.bind(t) : v; } });
  return { ...env, DB: db, __q: q };
}

export default {
  async fetch(request, env, ctx) {
    try {
      await ensureSchema(env);
      if (env.TEST_MODE === '1') env = countQueries(env);
      let res = await route(request, env, ctx);
      if (env.__q) { res = new Response(res.body, res); res.headers.set('x-d1-queries', String(env.__q.n)); }
      // konserwacja zastępcza (gdy nie ustawiono crona) — tylko przy otwarciu panelu, nigdy w trakcie obsługi wiadomości
      if (new URL(request.url).pathname === '/api/state' && Date.now() - lastMaintCheck > 5 * 60 * 1000) {
        lastMaintCheck = Date.now();
        ctx.waitUntil((async () => {
          const last = Number((await getConfig(env, 'last_maintenance')) || 0);
          if (now() - last > 3600) await maintenance(env);
        })().catch((e) => audit(env, 'system', 'maintenance_error', e.message)));
      }
      return res;
    } catch (e) {
      return json({ error: 'Błąd serwera', detail: String(e.message || e).slice(0, 300) }, 500);
    }
  },
  async scheduled(event, env, ctx) {
    await ensureSchema(env);
    ctx.waitUntil(maintenance(env));
  },
};

async function route(request, env, ctx) {
  const url = new URL(request.url);
  const host = url.host;
  const p = url.pathname.replace(/\/+$/, '') || '/';
  const m = request.method;

  if (p === '/health') return json({ ok: true, version: VERSION, schema: SCHEMA_VERSION, time: new Date().toISOString(), db: !!env.DB, ai: !!env.AI });
  if (p === '/webhook' && m === 'GET') return webhookVerify(url, env);
  if (p === '/webhook' && m === 'POST') return webhookReceive(request, env, ctx, host);
  if (p === '/') return homePage(await getConfigs(env, ['assistant_name', 'brand_name', 'owner_name']), host);
  if (p === '/prywatnosc') return privacyPage(await getConfigs(env, ['assistant_name', 'brand_name', 'owner_name', 'owner_legal', 'owner_email', 'retention_days']), host);
  if (p === '/usun-dane' && m === 'GET') return deletionPage(await getConfigs(env, ['brand_name', 'owner_email']), url.searchParams.get('kod'));
  if (p === '/meta/data-deletion' && m === 'POST') return metaDataDeletion(request, env, host);
  if (p.startsWith('/l/')) return linkRedirect(env, decodeURIComponent(p.slice(3)), url.searchParams.get('c'));
  if (p.startsWith('/zapisy/')) return workshopRoute(request, env, Number(p.split('/')[2]), url, host);
  if (p === '/setup') return setup(env, url, host);
  if (p === '/panel') return new Response(panelHtml(), { headers: { 'content-type': 'text/html; charset=utf-8', 'x-frame-options': 'DENY', 'referrer-policy': 'no-referrer', 'cache-control': 'no-store' } });
  if (p === '/manifest.json') return new Response(manifest(), { headers: { 'content-type': 'application/manifest+json' } });
  if (p === '/icon.svg') return new Response(iconSvg(), { headers: { 'content-type': 'image/svg+xml', 'cache-control': 'public, max-age=86400' } });
  if (p === '/auth/instagram/callback') return igCallback(env, url, host);
  if (p.startsWith('/api/')) {
    if (!(await isOwner(request, env))) return bad('Brak dostępu — otwórz panel ze swojego prywatnego linku.', 401);
    return api(request, env, ctx, url, p.slice(5), m, host);
  }
  return page('Nie znaleziono', '<div class="card"><h1>Nie znaleziono strony</h1><p><a href="/">Strona główna</a></p></div>');
}

// ---------- właścicielka ----------
async function isOwner(request, env) {
  const h = request.headers.get('authorization') || '';
  const key = h.startsWith('Bearer ') ? h.slice(7).trim() : '';
  if (!key) return false;
  const stored = await getConfig(env, 'owner_key_hash');
  return !!stored && timingSafeEqual(await sha256hex(key), stored);
}

async function setup(env, url, host) {
  const exists = await hasConfig(env, 'owner_key_hash');
  if (exists && env.RESET_OWNER !== '1') return Response.redirect('https://' + host + '/panel', 302);
  if (env.SETUP_CODE && url.searchParams.get('code') !== env.SETUP_CODE) return page('Konfiguracja', '<div class="card"><h1>Podaj kod konfiguracji</h1><form><label>Kod z wdrożenia</label><input name="code"><p><button>Dalej</button></p></form></div>');
  const key = randomToken(24);
  await setConfig(env, 'owner_key_hash', await sha256hex(key));
  if (!(await hasConfig(env, 'verify_token'))) await setConfig(env, 'verify_token', randomToken(12));
  if (!(await hasConfig(env, 'link_secret'))) await setConfig(env, 'link_secret', randomToken(16));
  await audit(env, 'system', 'nowy_klucz_panelu', exists ? 'reset' : 'pierwsze uruchomienie');
  return setupPage(`https://${host}/panel#k=${key}`, `https://${host}/webhook`, await getConfig(env, 'verify_token'));
}

// ---------- webhooki Meta ----------
async function webhookVerify(url, env) {
  const mode = url.searchParams.get('hub.mode');
  const tok = url.searchParams.get('hub.verify_token');
  const challenge = url.searchParams.get('hub.challenge');
  const expected = await getConfig(env, 'verify_token');
  if (mode === 'subscribe' && expected && tok === expected) { await audit(env, 'meta', 'webhook_zweryfikowany', ''); return new Response(challenge || '', { status: 200 }); }
  return new Response('Forbidden', { status: 403 });
}

async function webhookReceive(request, env, ctx, host) {
  const raw = await request.text();
  if (!(await verifySignature(env, raw, request.headers.get('x-hub-signature-256')))) {
    await bump(env, 'webhook_bad_signature');
    return new Response('invalid signature', { status: 401 });
  }
  let body;
  try { body = JSON.parse(raw); } catch (_) { return new Response('bad json', { status: 400 }); }
  const igSelf = await getConfig(env, 'ig_user_id');
  const events = parseWebhook(body, igSelf);
  const work = (async () => {
    const results = [];
    for (const ev of events) {
      try {
        if (ev.kind === 'message') {
          if (igSelf && ev.channel === 'instagram' && String(ev.from) === String(igSelf)) continue;
          results.push(await handleMessage(env, ev, host));
        } else if (ev.kind === 'echo') results.push(await handleEcho(env, ev));
        else if (ev.kind === 'comment') results.push(await handleComment(env, ev, host));
        else if (ev.kind === 'story_mention') results.push(await handleStoryMention(env, ev, host));
      } catch (e) {
        await audit(env, 'system', 'blad_zdarzenia', (e.message || String(e)) + ' | ' + JSON.stringify(ev).slice(0, 300));
        results.push({ error: e.message });
      }
    }
    return results;
  })();
  if (env.TEST_MODE === '1') return json({ ok: true, results: await work });
  ctx.waitUntil(work);
  return new Response('EVENT_RECEIVED', { status: 200 });
}

async function b64urlDecode(s) {
  s = s.replace(/-/g, '+').replace(/_/g, '/');
  while (s.length % 4) s += '=';
  return Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
}
async function metaDataDeletion(request, env, host) {
  const form = await request.formData();
  const sr = String(form.get('signed_request') || '');
  const [sig, payload] = sr.split('.');
  if (!sig || !payload) return bad('brak signed_request');
  const payloadBytes = await b64urlDecode(payload);
  const sigBytes = await b64urlDecode(sig);
  let valid = false;
  for (const secret of [await getConfig(env, 'ig_app_secret'), await getConfig(env, 'fb_app_secret')].filter(Boolean)) {
    const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['verify']);
    if (await crypto.subtle.verify('HMAC', key, sigBytes, new TextEncoder().encode(payload))) { valid = true; break; }
  }
  if (!valid) return bad('nieprawidłowy podpis', 401);
  const data = JSON.parse(new TextDecoder().decode(payloadBytes));
  const userId = String(data.user_id || '');
  const contacts = (await env.DB.prepare(`SELECT id FROM contacts WHERE ext_id=?`).bind(userId).all()).results || [];
  for (const c of contacts) await deleteContactData(env, c.id, 'meta_data_deletion');
  const code = 'DEL-' + randomToken(6).toUpperCase();
  await audit(env, 'meta', 'zadanie_usuniecia', code + ' kontakty:' + contacts.length);
  return json({ url: `https://${host}/usun-dane?kod=${code}`, confirmation_code: code });
}

// ---------- linki i zapisy ----------
async function linkRedirect(env, code, tok) {
  const l = await env.DB.prepare(`SELECT * FROM links WHERE code=?`).bind(code).first();
  const maxAge = Number(await getConfig(env, 'link_max_age_days')) * 86400;
  const valid = l && l.active && l.verified_at && l.verified_at >= now() - maxAge && (!l.valid_until || l.valid_until > now());
  if (!valid) return page('Link nieaktywny', '<div class="card"><h1>Ten link jest już nieaktywny</h1><p>Kod lub link mógł wygasnąć. Napisz do asystentki „kod”, a dostaniesz aktualny.</p></div>');
  await env.DB.prepare(`UPDATE links SET clicks=clicks+1 WHERE id=?`).bind(l.id).run();
  await bump(env, 'link_click');
  const cid = await verifyContactToken(env, tok);
  if (cid) await env.DB.prepare(`UPDATE contacts SET stage=CASE WHEN stage IN ('nowy','') THEN 'kliknął link' ELSE stage END WHERE id=?`).bind(cid).run();
  return Response.redirect(l.url, 302);
}

async function workshopRoute(request, env, id, url, host) {
  const w = await env.DB.prepare(`SELECT w.*, (SELECT COUNT(*) FROM registrations r WHERE r.workshop_id=w.id AND r.status!='anulowana') AS taken FROM workshops w WHERE w.id=? AND w.active=1`).bind(id).first();
  if (!w) return page('Warsztat', '<div class="card"><h1>Zapisy na ten warsztat są zamknięte</h1></div>');
  const free = w.seats ? w.seats - w.taken : 999;
  if (request.method === 'GET') return workshopForm(w, url.searchParams.get('t'), free);
  const f = await request.formData();
  const name = String(f.get('name') || '').trim().slice(0, 120);
  const email = String(f.get('email') || '').trim().toLowerCase().slice(0, 160);
  const phone = String(f.get('phone') || '').trim().slice(0, 30);
  if (!name || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return workshopForm(w, f.get('t'), free, 'Podaj imię i poprawny adres e-mail.');
  if (f.get('consent') !== '1') return workshopForm(w, f.get('t'), free, 'Zapis wymaga zgody na przetwarzanie danych.');
  const contactId = await verifyContactToken(env, String(f.get('t') || ''));
  const dup = await env.DB.prepare(`SELECT id FROM registrations WHERE workshop_id=? AND email=? AND status!='anulowana'`).bind(id, email).first();
  if (dup) return page('Zapis', '<div class="card"><h1>Już jesteś zapisana/zapisany ✅</h1><p>Ten adres e-mail jest już na liście tego warsztatu.</p></div>');
  const status = w.seats && free <= 0 ? 'rezerwowa' : 'zgloszona';
  await env.DB.prepare(`INSERT INTO registrations(workshop_id,contact_id,name,email,phone,consent,status,created_at) VALUES(?,?,?,?,?,1,?,?)`).bind(id, contactId, name, email, phone || null, status, now()).run();
  await bump(env, 'registration');
  if (contactId) {
    await env.DB.prepare(`UPDATE contacts SET email=COALESCE(email,?), stage='zapisany na warsztat' WHERE id=?`).bind(email, contactId).run();
    const c = await env.DB.prepare(`SELECT * FROM contacts WHERE id=?`).bind(contactId).first();
    if (c && !c.opted_out && c.last_inbound && now() - c.last_inbound < 86400 && (await getConfig(env, 'running')) === '1') {
      const pay = w.payment_info || (await getConfig(env, 'payment_info'));
      const txt = `✅ Mamy Twoje zgłoszenie na: ${w.brand ? w.brand + ' — ' : ''}${w.title} (${w.starts_at || 'termin wkrótce'})${status === 'rezerwowa' ? ' — na liście rezerwowej' : ''}. ${pay}`;
      const res = await sendText(env, c.channel, c.ext_id, txt);
      const conv = await env.DB.prepare(`SELECT id FROM conversations WHERE contact_id=?`).bind(contactId).first();
      if (conv) await env.DB.prepare(`INSERT INTO messages(conv_id,dir,text,source,status,created_at) VALUES(?,?,?,?,?,?)`).bind(conv.id, 'out', txt, 'zapis', res.every((r) => r.ok) ? 'sent' : 'error', now()).run();
    }
  }
  await notifyOwner(env, 'Nowy zapis na warsztat: ' + w.title.slice(0, 60));
  return page('Zapis przyjęty', `<div class="card"><h1>Dziękujemy! ✅</h1><p>Zgłoszenie na <b>${esc(w.title)}</b> zostało przyjęte${status === 'rezerwowa' ? ' na listę rezerwową' : ''}.</p><p>${esc(w.payment_info || (await getConfig(env, 'payment_info')))}</p></div>`);
}

// ---------- Instagram: autoryzacja ----------
async function igCallback(env, url, host) {
  const state = url.searchParams.get('state');
  const expected = await getConfig(env, 'ig_oauth_state');
  if (!state || !expected || state !== expected) return page('Instagram', '<div class="card"><h1 class="err">Nieprawidłowe lub wygasłe żądanie</h1><p>Wróć do panelu i kliknij „Połącz Instagram” jeszcze raz.</p></div>');
  await setConfig(env, 'ig_oauth_state', null);
  if (url.searchParams.get('error')) return page('Instagram', `<div class="card"><h1 class="err">Autoryzacja przerwana</h1><p>${esc(url.searchParams.get('error_description') || url.searchParams.get('error'))}</p></div>`);
  try {
    const redirect = `https://${host}/auth/instagram/callback`;
    const t = await igExchangeCode(env, url.searchParams.get('code') || '', redirect);
    await setConfig(env, 'ig_token', t.token);
    await setConfig(env, 'ig_token_set_at', now());
    const me = await igMe(env, t.token);
    if (!me.ok) throw new Error('Odczyt profilu: ' + JSON.stringify(me.data).slice(0, 200));
    await setConfig(env, 'ig_user_id', String(me.data.user_id || me.data.id));
    await setConfig(env, 'ig_username', me.data.username || '');
    await setConfig(env, 'ig_account_type', me.data.account_type || '');
    const sub = await igSubscribe(env, t.token);
    await setConfig(env, 'ig_subscribed', sub.ok && sub.data?.success ? '1' : '0');
    await audit(env, 'właścicielka', 'instagram_polaczony', `@${me.data.username} sub=${JSON.stringify(sub.data).slice(0, 120)}`);
    return page('Instagram połączony', `<div class="card"><h1 class="ok">Instagram @${esc(me.data.username)} połączony ✅</h1><p>Subskrypcja wiadomości i komentarzy: ${sub.ok ? 'aktywna' : 'błąd — sprawdź w panelu'}.</p><p><a class="btn" href="/panel#autoryzacje">Wróć do panelu</a></p></div>`);
  } catch (e) {
    await audit(env, 'system', 'instagram_blad', e.message);
    return page('Instagram', `<div class="card"><h1 class="err">Nie udało się połączyć</h1><p>${esc(e.message)}</p><p><a class="btn" href="/panel#autoryzacje">Wróć do panelu</a></p></div>`);
  }
}

// ---------- API panelu ----------
async function body(request) { try { return await request.json(); } catch (_) { return {}; } }
const int = (v, d = 0) => (Number.isFinite(Number(v)) ? Number(v) : d);

async function api(request, env, ctx, url, path, m, host) {
  const parts = path.split('/');
  const id = int(parts[1]);
  const DB = env.DB;

  if (path === 'state') {
    const c = await getConfigs(env, ['running', 'mode', 'ig_username', 'ig_user_id', 'ig_subscribed', 'ig_token_set_at', 'ig_app_id', 'fb_page_id', 'wa_phone_id', 'assistant_name', 'brand_name', 'last_maintenance', 'verify_token', 'ntfy_topic']);
    const needs = await DB.prepare(`SELECT COUNT(*) AS n FROM conversations cv JOIN contacts c ON c.id=cv.contact_id WHERE cv.needs_owner=1 AND c.channel!='test'`).first();
    const drafts = await DB.prepare(`SELECT COUNT(*) AS n FROM messages WHERE status='draft'`).first();
    const st = (await DB.prepare(`SELECT metric, n FROM stats WHERE day=?`).bind(today()).all()).results;
    const use = (await DB.prepare(`SELECT provider, calls, errors FROM usage WHERE day=?`).bind(today()).all()).results;
    const kbN = await DB.prepare(`SELECT COUNT(*) AS n FROM kb WHERE active=1`).first();
    const linksN = await DB.prepare(`SELECT COUNT(*) AS n FROM links WHERE active=1`).first();
    return json({
      version: VERSION, running: c.running === '1', mode: c.mode, needs: needs.n, drafts: drafts.n,
      channels: {
        instagram: { connected: !!c.ig_user_id && (await hasConfig(env, 'ig_token')), username: c.ig_username, subscribed: c.ig_subscribed === '1', token_age_days: c.ig_token_set_at ? Math.floor((now() - Number(c.ig_token_set_at)) / 86400) : null, app_configured: !!c.ig_app_id && (await hasConfig(env, 'ig_app_secret')) },
        messenger: { connected: !!c.fb_page_id && (await hasConfig(env, 'fb_page_token')) && (await hasConfig(env, 'fb_app_secret')) },
        whatsapp: { connected: !!c.wa_phone_id && (await hasConfig(env, 'wa_token')) },
      },
      ai: { workers_ai: !!env.AI, gemini: await hasConfig(env, 'gemini_key') },
      notifications: !!c.ntfy_topic,
      webhook_url: `https://${host}/webhook`, verify_token: c.verify_token, redirect_uri: `https://${host}/auth/instagram/callback`,
      privacy_url: `https://${host}/prywatnosc`, deletion_url: `https://${host}/meta/data-deletion`,
      today: Object.fromEntries(st.map((s) => [s.metric, s.n])), usage: use, kb: kbN.n, links: linksN.n,
      last_maintenance: c.last_maintenance ? Number(c.last_maintenance) : null, encrypted: !!env.MASTER_KEY,
    });
  }
  if (path === 'control' && m === 'POST') {
    const b = await body(request);
    if (b.running !== undefined) { await setConfig(env, 'running', b.running ? '1' : '0'); await audit(env, 'właścicielka', b.running ? 'START' : 'STOP', ''); }
    if (b.mode && ['auto', 'manual'].includes(b.mode)) { await setConfig(env, 'mode', b.mode); await audit(env, 'właścicielka', 'tryb', b.mode); }
    return json({ ok: true, running: (await getConfig(env, 'running')) === '1', mode: await getConfig(env, 'mode') });
  }
  if (path === 'conversations') {
    const f = url.searchParams.get('f') || 'all';
    const where = "WHERE c.channel!='test'" + (f === 'needs' ? ' AND cv.needs_owner=1' : f === 'human' ? " AND cv.status='human'" : '');
    const r = await DB.prepare(`SELECT cv.*, c.channel, c.username, c.name, c.ext_id, c.stage, c.opted_out, c.last_inbound, (SELECT COUNT(*) FROM messages mm WHERE mm.conv_id=cv.id AND mm.status='draft') AS drafts FROM conversations cv JOIN contacts c ON c.id=cv.contact_id ${where} ORDER BY cv.updated_at DESC LIMIT 100`).all();
    return json(r.results);
  }
  if (parts[0] === 'conversation' && id) {
    const cv = await DB.prepare(`SELECT cv.*, c.channel, c.username, c.name, c.ext_id, c.stage, c.tags, c.email, c.opted_out, c.last_inbound, c.id AS cid FROM conversations cv JOIN contacts c ON c.id=cv.contact_id WHERE cv.id=?`).bind(id).first();
    if (!cv) return bad('Brak rozmowy', 404);
    if (parts[2] === 'send' && m === 'POST') { try { return json(await ownerSend(env, id, String((await body(request)).text || '').slice(0, 4000), host)); } catch (e) { return bad(e.message); } }
    if (parts[2] === 'status' && m === 'POST') {
      const b = await body(request);
      const status = b.status === 'human' ? 'human' : 'bot';
      await DB.prepare(`UPDATE conversations SET status=?, paused_until=0, needs_owner=?, owner_reason=? , updated_at=? WHERE id=?`).bind(status, status === 'human' ? 1 : 0, status === 'human' ? 'przejęta przez Angelikę' : null, now(), id).run();
      await audit(env, 'właścicielka', 'status_rozmowy', id + ' → ' + status);
      return json({ ok: true, status });
    }
    if (parts[2] === 'done' && m === 'POST') { await DB.prepare(`UPDATE conversations SET needs_owner=0, owner_reason=NULL WHERE id=?`).bind(id).run(); return json({ ok: true }); }
    const msgs = (await DB.prepare(`SELECT * FROM messages WHERE conv_id=? ORDER BY id DESC LIMIT 200`).bind(id).all()).results.reverse();
    return json({ conversation: cv, messages: msgs });
  }
  if (parts[0] === 'draft' && id) {
    if (parts[2] === 'approve' && m === 'POST') { const b = await body(request); try { return json(await approveDraft(env, id, b.text, host, b.learn !== false)); } catch (e) { return bad(e.message); } }
    if (parts[2] === 'reject' && m === 'POST') { await DB.prepare(`UPDATE messages SET status='odrzucony' WHERE id=? AND status='draft'`).bind(id).run(); await audit(env, 'właścicielka', 'odrzucono_szkic', String(id)); return json({ ok: true }); }
  }
  if (path === 'contacts') {
    const q = '%' + (url.searchParams.get('q') || '') + '%';
    const r = await DB.prepare(`SELECT c.*, (SELECT COUNT(*) FROM registrations r WHERE r.contact_id=c.id) AS regs FROM contacts c WHERE c.channel!='test' AND (COALESCE(c.username,'') LIKE ? OR COALESCE(c.name,'') LIKE ? OR COALESCE(c.email,'') LIKE ? OR c.stage LIKE ?) ORDER BY c.last_seen DESC LIMIT 200`).bind(q, q, q, q).all();
    return json(r.results);
  }
  if (path === 'contacts.csv') {
    const r = (await DB.prepare(`SELECT id, channel, username, name, email, stage, tags, opted_out, datetime(first_seen,'unixepoch') AS pierwszy_kontakt, datetime(last_seen,'unixepoch') AS ostatni_kontakt FROM contacts WHERE channel!='test' ORDER BY id`).all()).results;
    const cols = ['id', 'channel', 'username', 'name', 'email', 'stage', 'tags', 'opted_out', 'pierwszy_kontakt', 'ostatni_kontakt'];
    const csv = [cols.join(';'), ...r.map((x) => cols.map((c) => '"' + String(x[c] ?? '').replace(/"/g, '""') + '"').join(';'))].join('\n');
    return new Response('﻿' + csv, { headers: { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': 'attachment; filename="klienci.csv"' } });
  }
  if (parts[0] === 'contact' && id) {
    if (parts[2] === 'export') return json(await exportContactData(env, id));
    if (m === 'DELETE') { await deleteContactData(env, id, 'właścicielka'); return json({ ok: true }); }
    if (m === 'POST') { const b = await body(request); await DB.prepare(`UPDATE contacts SET stage=COALESCE(?,stage), tags=COALESCE(?,tags), notes=COALESCE(?,notes) WHERE id=?`).bind(b.stage ?? null, b.tags ?? null, b.notes ?? null, id).run(); return json({ ok: true }); }
  }
  // --- wiedza, linki, wyzwalacze, warsztaty (CRUD) ---
  if (parts[0] === 'links' && parts[2] === 'verify' && m === 'POST') { await DB.prepare(`UPDATE links SET verified_at=? WHERE id=?`).bind(now(), id).run(); return json({ ok: true }); }
  const crud = {
    kb: { table: 'kb', fields: ['kind', 'category', 'title', 'content', 'tags', 'priority', 'active'], order: 'priority DESC, id DESC', stamp: 'updated_at' },
    links: { table: 'links', fields: ['code', 'label', 'category', 'url', 'discount_code', 'discount_desc', 'affiliate', 'verified_at', 'valid_until', 'active'], order: 'active DESC, id DESC' },
    triggers: { table: 'triggers', fields: ['source', 'keyword', 'reply', 'link_code', 'public_reply', 'active'], order: 'id DESC' },
    workshops: { table: 'workshops', fields: ['brand', 'title', 'starts_at', 'place', 'price', 'seats', 'description', 'payment_info', 'active'], order: 'starts_at' },
  };
  if (crud[parts[0]]) {
    const c = crud[parts[0]];
    if (m === 'GET') {
      const extra = parts[0] === 'workshops' ? `, (SELECT COUNT(*) FROM registrations r WHERE r.workshop_id=workshops.id AND r.status!='anulowana') AS taken` : '';
      return json((await DB.prepare(`SELECT *${extra} FROM ${c.table} ORDER BY ${c.order} LIMIT 500`).all()).results);
    }
    if (m === 'DELETE' && id) { await DB.prepare(`DELETE FROM ${c.table} WHERE id=?`).bind(id).run(); await audit(env, 'właścicielka', 'usunieto_' + c.table, String(id)); return json({ ok: true }); }
    if (m === 'POST') {
      const b = await body(request);
      if (parts[0] === 'links') {
        if (b.url && !/^https:\/\//.test(b.url)) return bad('Link musi zaczynać się od https://');
        if (b.verify) b.verified_at = now();
        if (b.code) b.code = String(b.code).trim().toLowerCase().replace(/[^a-z0-9-]/g, '-');
        if (b.valid_until && typeof b.valid_until === 'string') b.valid_until = Math.floor(new Date(b.valid_until + 'T23:59:59Z').getTime() / 1000) || null;
      }
      if (parts[0] === 'kb' && b.content) { const g = guardOutput(b.content, host); if (!g.ok && !b.force) return bad('Bramka zgodności: ' + g.violations.join(', ') + '. Popraw treść (bez obietnic zdrowotnych, nazw chorób, dawkowania i obcych linków — linki dodaj w zakładce Linki).'); }
      if (parts[0] === 'triggers' && b.reply) { const g = guardOutput(b.reply, host); if (!g.ok) return bad('Bramka zgodności: ' + g.violations.join(', ')); }
      const fields = c.fields.filter((f) => b[f] !== undefined);
      if (id) {
        if (!fields.length) return bad('Brak zmian');
        await DB.prepare(`UPDATE ${c.table} SET ${fields.map((f) => f + '=?').join(',')}${c.stamp ? ', ' + c.stamp + '=' + now() : ''} WHERE id=?`).bind(...fields.map((f) => b[f]), id).run();
        await audit(env, 'właścicielka', 'zmieniono_' + c.table, String(id));
        return json({ ok: true, id });
      }
      if (!fields.length) return bad('Brak danych');
      const r = await DB.prepare(`INSERT INTO ${c.table}(${fields.join(',')}${c.stamp ? ',' + c.stamp : ''}) VALUES(${fields.map(() => '?').join(',')}${c.stamp ? ',' + now() : ''})`).bind(...fields.map((f) => b[f])).run();
      await audit(env, 'właścicielka', 'dodano_' + c.table, String(r.meta?.last_row_id));
      return json({ ok: true, id: r.meta?.last_row_id });
    }
  }
  if (path === 'registrations') return json((await DB.prepare(`SELECT r.*, w.title, w.brand, w.starts_at FROM registrations r JOIN workshops w ON w.id=r.workshop_id ORDER BY r.id DESC LIMIT 500`).all()).results);
  if (parts[0] === 'registration' && id && m === 'POST') { const b = await body(request); await DB.prepare(`UPDATE registrations SET status=? WHERE id=?`).bind(String(b.status || 'zgloszona'), id).run(); return json({ ok: true }); }
  if (path === 'business') return json((await DB.prepare(`SELECT b.*, c.username, c.channel FROM business_leads b LEFT JOIN contacts c ON c.id=b.contact_id ORDER BY b.id DESC LIMIT 300`).all()).results);
  if (parts[0] === 'business' && id && m === 'POST') { const b = await body(request); await DB.prepare(`UPDATE business_leads SET status=? WHERE id=?`).bind(String(b.status || 'nowe'), id).run(); return json({ ok: true }); }
  if (path === 'stats') {
    const days = Math.min(90, int(url.searchParams.get('days'), 30));
    const from = today(Date.now() - days * 86400000);
    const rows = (await DB.prepare(`SELECT day, metric, n FROM stats WHERE day>=? ORDER BY day`).bind(from).all()).results;
    const totals = (await DB.prepare(`SELECT metric, SUM(n) AS n FROM stats WHERE day>=? GROUP BY metric`).bind(from).all()).results;
    const usage = (await DB.prepare(`SELECT provider, SUM(calls) AS calls, SUM(tokens_in) AS tin, SUM(tokens_out) AS tout, SUM(errors) AS errors FROM usage WHERE day>=? GROUP BY provider`).bind(from).all()).results;
    const links = (await DB.prepare(`SELECT label, code, sent, clicks FROM links ORDER BY clicks DESC LIMIT 20`).all()).results;
    const contacts = await DB.prepare(`SELECT COUNT(*) AS n FROM contacts WHERE channel!='test'`).first();
    return json({ days, rows, totals: Object.fromEntries(totals.map((t) => [t.metric, t.n])), usage, links, contacts: contacts.n });
  }
  if (path === 'insights') return json((await DB.prepare(`SELECT * FROM insights ORDER BY id DESC LIMIT 60`).all()).results);
  if (path === 'insights/run' && m === 'POST') return json(await generateInsights(env));
  if (parts[0] === 'insight' && id && m === 'POST') { const b = await body(request); await DB.prepare(`UPDATE insights SET status=? WHERE id=?`).bind(String(b.status), id).run(); return json({ ok: true }); }
  if (path === 'settings') {
    if (m === 'POST') {
      const b = await body(request);
      for (const k of PUBLIC_SETTINGS) if (b[k] !== undefined) await setConfig(env, k, String(b[k]).trim());
      for (const k of SECRET_SETTINGS) if (b[k]) await setConfig(env, k, String(b[k]).trim());
      if (env.TEST_MODE === '1' && b.test_llm_reply !== undefined) await setConfig(env, 'test_llm_reply', b.test_llm_reply);
      await audit(env, 'właścicielka', 'ustawienia', Object.keys(b).filter((k) => !SECRET_SETTINGS.includes(k)).join(',') + (SECRET_SETTINGS.some((k) => b[k]) ? ' +sekrety' : ''));
      return json({ ok: true });
    }
    const out = {};
    for (const k of PUBLIC_SETTINGS) out[k] = await getConfig(env, k);
    for (const k of SECRET_SETTINGS) out[k + '_set'] = await hasConfig(env, k);
    return json(out);
  }
  if (path === 'ig/connect' && m === 'POST') {
    const appId = await getConfig(env, 'ig_app_id');
    if (!appId || !(await hasConfig(env, 'ig_app_secret'))) return bad('Najpierw wpisz „Instagram App ID” i „Instagram App Secret” (krok 2 w Autoryzacjach).');
    const state = randomToken(12);
    await setConfig(env, 'ig_oauth_state', state);
    return json({ url: igAuthorizeUrl(appId, `https://${host}/auth/instagram/callback`, state) });
  }
  if (path === 'ig/check' && m === 'POST') {
    const token = await getConfig(env, 'ig_token');
    if (!token) return bad('Instagram nie jest połączony');
    const me = await igMe(env, token);
    const sub = me.ok ? await igSubscribe(env, token) : null;
    if (sub) await setConfig(env, 'ig_subscribed', sub.ok && sub.data?.success ? '1' : '0');
    return json({ me: me.data, subscribe: sub?.data });
  }
  if (path === 'ig/manual-token' && m === 'POST') {
    // alternatywa: token wygenerowany w panelu Meta (Instagram → Generate token)
    const b = await body(request);
    const token = String(b.token || '').trim();
    if (!token) return bad('Brak tokenu');
    const me = await igMe(env, token);
    if (!me.ok) return bad('Token nie działa: ' + JSON.stringify(me.data).slice(0, 200));
    await setConfig(env, 'ig_token', token); await setConfig(env, 'ig_token_set_at', now());
    await setConfig(env, 'ig_user_id', String(me.data.user_id || me.data.id)); await setConfig(env, 'ig_username', me.data.username || '');
    const sub = await igSubscribe(env, token);
    await setConfig(env, 'ig_subscribed', sub.ok && sub.data?.success ? '1' : '0');
    await audit(env, 'właścicielka', 'instagram_token_reczny', '@' + me.data.username);
    return json({ ok: true, username: me.data.username, subscribed: sub.ok });
  }
  if (path === 'test' && m === 'POST') {
    // podgląd: pełny potok agenta (klasyfikacja, wiedza, modele, bramki) — wysyłka do kanału testowego, nie do klienta
    const b = await body(request);
    const text = String(b.text || '').slice(0, 1000);
    if (b.reset) {
      const c = await DB.prepare(`SELECT id FROM contacts WHERE channel='test'`).first();
      if (c) await deleteContactData(env, c.id, 'test');
      return json({ ok: true });
    }
    const ev = { kind: 'message', channel: 'test', from: 'panel', mid: 'test-' + randomToken(6), text, payload: b.payload || null };
    const mode = await getConfig(env, 'mode');
    const running = await getConfig(env, 'running');
    await setConfig(env, 'mode', 'auto'); await setConfig(env, 'running', '1');
    let r;
    try { r = await handleMessage(env, ev, host); } finally { await setConfig(env, 'mode', mode); await setConfig(env, 'running', running); }
    const c = await DB.prepare(`SELECT id FROM contacts WHERE channel='test' AND ext_id='panel'`).first();
    const conv = await DB.prepare(`SELECT id FROM conversations WHERE contact_id=?`).bind(c.id).first();
    await DB.prepare(`UPDATE conversations SET status='bot', paused_until=0, needs_owner=0 WHERE id=?`).bind(conv.id).run();
    const last = (await DB.prepare(`SELECT text, source, intent, meta FROM messages WHERE conv_id=? AND dir='out' ORDER BY id DESC LIMIT 1`).bind(conv.id).first());
    return json({ result: r, reply: last, classify: classify(text) });
  }
  if (path === 'learn' && m === 'POST') { const b = await body(request); if (!b.question || !b.answer) return bad('Podaj pytanie i odpowiedź'); const g = guardOutput(b.answer, host); if (!g.ok) return bad('Bramka zgodności: ' + g.violations.join(', ')); await learn(env, b.question, b.answer, b.intent || ''); return json({ ok: true }); }
  if (path === 'audit') return json((await DB.prepare(`SELECT * FROM audit ORDER BY id DESC LIMIT 200`).all()).results);
  if (path === 'backup') {
    const cfg = {};
    for (const k of PUBLIC_SETTINGS) cfg[k] = await getConfig(env, k);
    const dump = async (t) => (await DB.prepare(`SELECT * FROM ${t}`).all()).results;
    return json({ format: 'zielona-asystentka-backup', version: VERSION, created: new Date().toISOString(), settings: cfg, kb: await dump('kb'), links: await dump('links'), triggers: await dump('triggers'), workshops: await dump('workshops') });
  }
  if (path === 'restore' && m === 'POST') {
    const b = await body(request);
    if (b.format !== 'zielona-asystentka-backup') return bad('To nie jest kopia Zielonej Asystentki');
    for (const k of PUBLIC_SETTINGS) if (b.settings?.[k] !== undefined && b.settings[k] !== null && !['ig_app_id', 'fb_page_id', 'wa_phone_id'].includes(k)) await setConfig(env, k, b.settings[k]);
    const ins = (t, f, rows) => rows.map((r) => DB.prepare(`INSERT OR IGNORE INTO ${t}(${f.join(',')}) VALUES(${f.map(() => '?').join(',')})`).bind(...f.map((x) => r[x] ?? null)));
    const stmts = [
      ...ins('kb', ['kind', 'category', 'title', 'content', 'tags', 'priority', 'active', 'updated_at'], b.kb || []),
      ...ins('links', ['code', 'label', 'category', 'url', 'discount_code', 'discount_desc', 'affiliate', 'verified_at', 'valid_until', 'active'], (b.links || []).map((l) => ({ ...l, code: l.code }))),
      ...ins('triggers', ['source', 'keyword', 'reply', 'link_code', 'public_reply', 'active'], b.triggers || []),
      ...ins('workshops', ['brand', 'title', 'starts_at', 'place', 'price', 'seats', 'description', 'payment_info', 'active'], b.workshops || []),
    ];
    for (let i = 0; i < stmts.length; i += 50) await DB.batch(stmts.slice(i, i + 50));
    await audit(env, 'właścicielka', 'przywrocono_kopie', `kb:${(b.kb || []).length} links:${(b.links || []).length}`);
    return json({ ok: true, kb: (b.kb || []).length, links: (b.links || []).length, triggers: (b.triggers || []).length, workshops: (b.workshops || []).length });
  }
  if (path === 'maintenance' && m === 'POST') return json(await maintenance(env));
  if (path === 'notify-test' && m === 'POST') { await notifyOwner(env, 'Test powiadomienia — działa ✅'); return json({ ok: true }); }
  return bad('Nieznane polecenie', 404);
}
