// Mózg Zielonej Asystentki: klasyfikacja intencji, bramki zgodności, wiedza (RAG), modele AI, ścieżki rozmowy.
import { getConfig, getConfigs, setConfig, audit, bump, once, now, today, hmacHex, randomToken } from './db.js';
import { sendText, replyToComment, within24h, within7d, igProfile, igRefresh } from './channels.js';

// ---------- narzędzia tekstowe ----------
export const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ł/g, 'l').replace(/\s+/g, ' ').trim();
const wordsOf = (t) => norm(t).split(/[^a-z0-9]+/).filter(Boolean);

// ---------- słowniki (tekst znormalizowany: małe litery, bez polskich znaków) ----------
const HEALTH_RE = /chorob|choruj|leczen|leczy|\bleki?\b|\blekow|lekarstw|dawk|diagnoz|objaw|\bbol(u|i|e)?\b|cukrzyc|nowotw|\braka?\b|tarczyc|hashimoto|nadcisnien|cisnieni|cholesterol|depresj|alergi|astm|insulin|\bciaz|w ciazy|karmi\w* piersi|zapalen|infekcj|wirus|bakteri|grzybic|candida|odpornos|detoks|odchudz|schudn|spalani|antybiotyk|jelit|refluks|anemi|niedobor|migren|\bstaw(y|ow)\b|watrob|nerk|\bserc|zawal|\budar|trzustk|\bpms\b|menopauz|hormon|\bibs\b|\bsibo\b|celiaki|zaparc|biegunk|wzdec/;
const CHILD_RE = /dzieck|dzieci|\bcork|coreczk|\bsyn(a|ek|ka|kowi|owi)?\b|niemowl|maluch|przedszkol|nastolat|noworod|bobas|\d+ ?-? ?(latk|latek|miesieczn)/;
const SUPP_RE = /suplement|witamin|kapsul|tablet|dawk|probiotyk|preparat|podawa|\bpodac|ile (dac|mozna)|chlorell|spirulin|jeczmien|proszek|saszet|kropl/;
const INTENTS = [
  ['wypisz', /\b(wypisz|rezygnuj\w*|odsubskrybuj)\b|nie pisz do mnie|nie chce (juz )?wiadomosci/],
  ['usun_dane', /usun\w* (moje |mi )?dane|usuniecie (moich )?danych|zapomnij (o )?mnie/],
  ['czlowiek', /\bangelik\w*|\bczlowiek\w*|konsultant|prawdziw\w* osob|osobiscie|na zywo|wlascicielk/],
  ['reklamacja', /reklamac|\bzwrot\w*|nie (dotarl|doszl|przyszl)\w*|uszkodz|skarg|oszust|nie dziala|zepsut/],
  ['wspolpraca', /wspolprac|barter|kampani|ambasador|influencer|sponsor|partnerstw|collab|media ?kit|stawk/],
  ['warsztaty', /warsztat|panthea|atelier|od ?nova|\bzapis\w*|szkoleni|\bkurs\w*|webinar/],
  ['kod', /\bkod\w*|rabat|znizk|promocj|kupon|taniej|gdzie (kupic|zamowic)|jak (kupic|zamowic)|zamow\w*|\bsklep\w*|\blink\w*|\bcen(a|y|e)\b|cenn|kosztuj/],
  ['powitanie', /^(czesc|hej\w*|siema|witam|witaj|hello|hi|dzien dobry|dobry wieczor|menu|halo)\b/],
  ['podziekowanie', /\b(dzieki|dziekuj\w*|super|swietnie|wspaniale|ok|okej|okay)\b/],
];

export function classify(text) {
  const t = norm(text);
  const out = { intent: 'pytanie', health: false, child: false, childSupp: false };
  if (/^(stop|stopp|wypisz)[.! ]*$/.test(t)) return { ...out, intent: 'wypisz' };
  if (/^start[.! ]*$/.test(t)) return { ...out, intent: 'wznow' };
  out.child = CHILD_RE.test(t);
  out.health = HEALTH_RE.test(t);
  out.childSupp = out.child && (SUPP_RE.test(t) || out.health);
  for (const [name, re] of INTENTS) if (re.test(t)) { out.intent = name; break; }
  if (['powitanie', 'podziekowanie'].includes(out.intent) && t.split(' ').length > 6) out.intent = 'pytanie';
  if (out.childSupp && !['wypisz', 'usun_dane'].includes(out.intent)) out.intent = 'dziecko';
  else if (out.health && !['wypisz', 'usun_dane', 'czlowiek', 'wspolpraca', 'reklamacja', 'warsztaty'].includes(out.intent)) out.intent = 'zdrowie';
  return out;
}

// ---------- bramka zgodności dla tekstów wychodzących ----------
const OUT_RULES = [
  [/wylecz|uzdraw|uzdrow|\bleczy\b|leczni|leczen|leczyc/, 'obietnica leczenia'],
  [/diagnoz/, 'diagnoza'],
  [/(zapobieg|chroni przed|przeciwdziala)\w* (chorob|nowotw|raka|cukrzyc|zawal|infekcj)/, 'zapobieganie chorobom'],
  [/cukrzyc|nowotw|\braka?\b|depresj|nadcisnien|hashimoto|candida|covid|alzheimer|nerwic|zawal|udar/, 'nazwa choroby'],
  [/gwarant/, 'gwarancja efektu'],
  [/zarobi|dochod|pasywn|zysk|niezalezn\w* finansow|zarabia/, 'obietnica finansowa'],
  [/dawk|dawkow|\bmg\b|\bmcg\b|\bμg\b/, 'dawkowanie'],
  [/(dla dzieci|dziecku|dziecka|niemowl)/, 'dzieci'],
  [/cudown|magiczn|100 ?% skuteczn|natychmiastow\w* efekt|bez skutkow ubocznych/, 'przesadna obietnica'],
  [/zamiast lek|odstaw\w* lek|nie potrzebujesz lekarza/, 'zastępowanie leczenia'],
  [/odchudz|schudnies|schudniesz|spal\w* tluszcz|kg w tydzien/, 'obietnica odchudzania'],
];
export function guardOutput(text, host) {
  const t = norm(text);
  const violations = [];
  for (const [re, label] of OUT_RULES) if (re.test(t)) violations.push(label);
  // tylko linki z naszego serwera (śledzone, zweryfikowane) — żadnych zmyślonych adresów
  const urls = String(text).match(/https?:\/\/[^\s)]+/g) || [];
  for (const u of urls) { try { if (new URL(u).host !== host) violations.push('obcy link'); } catch (_) { violations.push('błędny link'); } }
  return { ok: violations.length === 0, violations: [...new Set(violations)] };
}

// ---------- teksty stałe ----------
export async function disclosureText(env, host) {
  const c = await getConfigs(env, ['assistant_name', 'brand_name', 'owner_name']);
  return `👋 Cześć! Tu ${c.assistant_name} — asystentka AI konta @${c.brand_name}. Jestem programem komputerowym (AI), nie ${c.owner_name} osobiście. Napisz „${c.owner_name}”, jeśli wolisz porozmawiać z nią bezpośrednio, albo „STOP”, jeśli nie chcesz wiadomości od asystentki. Prywatność: https://${host}/prywatnosc`;
}
const MENU = [
  { title: '🌿 Produkty', payload: 'MENU_PRODUKTY' },
  { title: '🏷️ Kody rabatowe', payload: 'MENU_KODY' },
  { title: '🎨 Warsztaty', payload: 'MENU_WARSZTATY' },
  { title: '🤝 Współpraca', payload: 'MENU_WSPOLPRACA' },
  { title: '💬 Angelika', payload: 'MENU_ANGELIKA' },
];
const MENU_TEXT = 'W czym mogę pomóc? Wybierz przycisk albo wpisz numer:\n1 – produkty\n2 – kody rabatowe i linki\n3 – warsztaty Panthea Atelier i OdNova\n4 – współpraca biznesowa\n5 – rozmowa z Angeliką';
const NUM_TO_PAYLOAD = { 1: 'MENU_PRODUKTY', 2: 'MENU_KODY', 3: 'MENU_WARSZTATY', 4: 'MENU_WSPOLPRACA', 5: 'MENU_ANGELIKA' };
const AFF_NOTE = 'ℹ️ Link afiliacyjny: przy zakupie Angelika może otrzymać prowizję, a cena dla Ciebie się nie zmienia.';
const HEALTH_REFUSAL = 'Nie udzielam porad zdrowotnych: nie diagnozuję, nie doradzam w leczeniu i nie dobieram suplementacji. W tych sprawach najlepiej porozmawiać z lekarzem, dietetykiem klinicznym lub farmaceutą. Chętnie opowiem o produktach, ich składzie z etykiety, kodach rabatowych albo warsztatach.';
const CHILD_REFUSAL = 'O suplementacji i dawkowaniu u dzieci decyduje wyłącznie lekarz pediatra — tu nie mogę niczego doradzić ani dobrać. Mogę za to opowiedzieć o warsztatach rodzinnych albo przekazać rozmowę Angelice.';

// ---------- kontakty, rozmowy, wiadomości ----------
export async function upsertContact(env, channel, extId, extra = {}) {
  const t = now();
  await env.DB.prepare(`INSERT INTO contacts(channel,ext_id,username,name,first_seen,last_seen,source) VALUES(?,?,?,?,?,?,?) ON CONFLICT(channel,ext_id) DO UPDATE SET last_seen=excluded.last_seen, username=COALESCE(excluded.username, contacts.username), name=COALESCE(excluded.name, contacts.name)`)
    .bind(channel, String(extId), extra.username || null, extra.name || null, t, t, extra.source || channel).run();
  const c = await env.DB.prepare(`SELECT * FROM contacts WHERE channel=? AND ext_id=?`).bind(channel, String(extId)).first();
  await env.DB.prepare(`INSERT OR IGNORE INTO conversations(contact_id,updated_at) VALUES(?,?)`).bind(c.id, t).run();
  return c;
}
export async function getConv(env, contactId) {
  return env.DB.prepare(`SELECT * FROM conversations WHERE contact_id=?`).bind(contactId).first();
}
async function updateConv(env, convId, fields) {
  const keys = Object.keys(fields);
  if (!keys.length) return;
  await env.DB.prepare(`UPDATE conversations SET ${keys.map((k) => k + '=?').join(',')}, updated_at=? WHERE id=?`).bind(...keys.map((k) => fields[k]), now(), convId).run();
}
async function addMessage(env, convId, dir, text, extra = {}) {
  const r = await env.DB.prepare(`INSERT INTO messages(conv_id,dir,text,intent,source,status,ext_mid,meta,created_at) VALUES(?,?,?,?,?,?,?,?,?)`)
    .bind(convId, dir, text, extra.intent || null, extra.source || null, extra.status || null, extra.mid || null, extra.meta ? JSON.stringify(extra.meta) : null, now()).run();
  await env.DB.prepare(`UPDATE conversations SET last_preview=?, updated_at=? WHERE id=?`).bind(String(text || '').slice(0, 140), now(), convId).run();
  return r.meta?.last_row_id;
}
export async function contactToken(env, contactId) {
  let secret = await getConfig(env, 'link_secret');
  if (!secret) { secret = randomToken(16); await setConfig(env, 'link_secret', secret); }
  return contactId + '.' + (await hmacHex(secret, 'c' + contactId)).slice(0, 16);
}
export async function verifyContactToken(env, tok) {
  if (!tok || !tok.includes('.')) return null;
  const [id] = tok.split('.');
  return (await contactToken(env, Number(id))) === tok ? Number(id) : null;
}

// ---------- powiadomienie Angeliki (bez danych osobowych) ----------
export async function notifyOwner(env, text) {
  const topic = await getConfig(env, 'ntfy_topic');
  if (!topic) return;
  try { await fetch('https://ntfy.sh/' + encodeURIComponent(topic), { method: 'POST', body: text, headers: { Title: 'Zielona Asystentka', Tags: 'herb' } }); } catch (_) { /* powiadomienie nie jest krytyczne */ }
}

// ---------- wiedza (RAG na FTS5) ----------
export async function searchKB(env, query, limit = 4) {
  const terms = wordsOf(query).filter((w) => w.length >= 3).slice(0, 12).map((w) => '"' + w.slice(0, Math.min(w.length, 6)) + '"*');
  if (!terms.length) return [];
  try {
    const r = await env.DB.prepare(`SELECT kb.id, kb.kind, kb.category, kb.title, kb.content, kb.priority, bm25(kb_fts) AS score FROM kb_fts JOIN kb ON kb.id = kb_fts.rowid WHERE kb_fts MATCH ? AND kb.active=1 ORDER BY (bm25(kb_fts) - kb.priority * 0.5) LIMIT ?`)
      .bind(terms.join(' OR '), limit).all();
    return r.results || [];
  } catch (e) { return []; }
}
export async function detectCategory(env, text) {
  const t = ' ' + norm(text) + ' ';
  const paths = (await env.DB.prepare(`SELECT category, tags FROM kb WHERE kind='sciezka' AND active=1`).all()).results || [];
  for (const p of paths) {
    const kws = String(p.tags || '').split(',').map((x) => norm(x)).filter((x) => x.length >= 3);
    if (kws.some((k) => t.includes(k))) return p.category;
  }
  const cats = String(await getConfig(env, 'categories')).split(',').map((c) => c.trim()).filter(Boolean);
  for (const c of cats) { const w = wordsOf(c).filter((x) => x.length >= 5); if (w.some((x) => t.includes(x.slice(0, 5)))) return c; }
  return null;
}
export async function validLinks(env, category = null) {
  const maxAge = Number(await getConfig(env, 'link_max_age_days')) * 86400;
  const t = now();
  const rows = (await env.DB.prepare(`SELECT * FROM links WHERE active=1 AND verified_at IS NOT NULL AND verified_at >= ? AND (valid_until IS NULL OR valid_until > ?) ORDER BY category, label`).bind(t - maxAge, t).all()).results || [];
  return category ? rows.filter((l) => !l.category || norm(l.category) === norm(category)) : rows;
}
async function linkLine(env, host, link, contactId) {
  const tok = await contactToken(env, contactId);
  const disc = link.discount_code ? ` — kod: ${link.discount_code}${link.discount_desc ? ' (' + link.discount_desc + ')' : ''}` : '';
  return `• ${link.label}${disc}\n  https://${host}/l/${encodeURIComponent(link.code)}?c=${encodeURIComponent(tok)}`;
}
async function upcomingWorkshops(env, brandFilter = null) {
  const rows = (await env.DB.prepare(`SELECT w.*, (SELECT COUNT(*) FROM registrations r WHERE r.workshop_id=w.id AND r.status!='anulowana') AS taken FROM workshops w WHERE w.active=1 ORDER BY w.starts_at`).all()).results || [];
  const todayStr = today();
  return rows.filter((w) => !w.starts_at || w.starts_at.slice(0, 10) >= todayStr).filter((w) => !brandFilter || norm(w.brand).includes(brandFilter));
}

// ---------- modele AI z kontrolą kosztów i przełączaniem ----------
async function usageToday(env) {
  const r = await env.DB.prepare(`SELECT COALESCE(SUM(calls),0) AS n FROM usage WHERE day=?`).bind(today()).first();
  return Number(r?.n || 0);
}
async function recordUsage(env, provider, tin, tout, error = false) {
  await env.DB.prepare(`INSERT INTO usage(day,provider,calls,tokens_in,tokens_out,errors) VALUES(?,?,1,?,?,?) ON CONFLICT(day,provider) DO UPDATE SET calls=calls+1, tokens_in=tokens_in+excluded.tokens_in, tokens_out=tokens_out+excluded.tokens_out, errors=errors+excluded.errors`)
    .bind(today(), provider, tin, tout, error ? 1 : 0).run();
}
export async function llm(env, system, user, maxTokens = 600) {
  const cap = Number(await getConfig(env, 'ai_daily_cap'));
  if ((await usageToday(env)) >= cap) return { text: null, provider: null, reason: 'dzienny limit modeli AI' };
  let order = String(await getConfig(env, 'llm_order')).split(',').map((s) => s.trim()).filter(Boolean);
  if (env.TEST_MODE === '1') order = ['mock'];
  const est = (s) => Math.ceil(String(s).length / 4);
  for (const p of order) {
    try {
      let text = null;
      if (p === 'mock') {
        text = (await getConfig(env, 'test_llm_reply')) || 'Odpowiedź testowa modelu.';
      } else if (p === 'workers_ai') {
        if (!env.AI) continue;
        const model = await getConfig(env, 'workers_ai_model');
        const r = await env.AI.run(model, { messages: [{ role: 'system', content: system }, { role: 'user', content: user }], max_tokens: maxTokens, temperature: 0.3 });
        text = r?.response || r?.result?.response || null;
        if (text && typeof text !== 'string') text = JSON.stringify(text);
      } else if (p === 'gemini') {
        const key = await getConfig(env, 'gemini_key');
        if (!key) continue;
        const model = await getConfig(env, 'gemini_model');
        const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
          method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
          body: JSON.stringify({ systemInstruction: { parts: [{ text: system }] }, contents: [{ role: 'user', parts: [{ text: user }] }], generationConfig: { temperature: 0.3, maxOutputTokens: maxTokens } }),
        });
        const d = await r.json();
        if (!r.ok) throw new Error('gemini ' + r.status + ' ' + JSON.stringify(d).slice(0, 200));
        text = (d.candidates?.[0]?.content?.parts || []).map((x) => x.text || '').join('').trim() || null;
      } else continue;
      await recordUsage(env, p, est(system + user), est(text || ''), !text);
      if (text) return { text: text.trim(), provider: p };
    } catch (e) {
      await recordUsage(env, p, 0, 0, true);
      await audit(env, 'system', 'llm_error', p + ': ' + (e.message || e));
    }
  }
  return { text: null, provider: null, reason: 'żaden model nie odpowiedział' };
}

async function systemPrompt(env, host, kbRows, links, workshops) {
  const c = await getConfigs(env, ['assistant_name', 'brand_name', 'owner_name', 'tone', 'categories']);
  const kb = kbRows.map((k, i) => `[${i + 1}] (${k.kind}${k.category ? ', ' + k.category : ''}) ${k.title}: ${String(k.content).slice(0, 900)}`).join('\n') || '(brak pasujących wpisów)';
  const ln = links.map((l) => `- [LINK:${l.code}] ${l.label}${l.category ? ' (' + l.category + ')' : ''}${l.discount_code ? ', kod ' + l.discount_code : ''}`).join('\n') || '(brak zweryfikowanych linków)';
  const ws = workshops.map((w) => `- [ZAPIS:${w.id}] ${w.brand ? w.brand + ': ' : ''}${w.title}, ${w.starts_at || 'termin do ustalenia'}, ${w.place || ''}, ${w.price || ''}`).join('\n') || '(brak zaplanowanych warsztatów)';
  return `Jesteś „${c.assistant_name}” — asystentką AI konta na Instagramie @${c.brand_name} (właścicielka: ${c.owner_name}). Odpowiadasz w wiadomościach prywatnych.
ZASADY BEZWZGLĘDNE:
1. Jesteś AI i nie udajesz ${c.owner_name}. Nie piszesz w jej imieniu „ja, ${c.owner_name}”.
2. Nie diagnozujesz, nie doradzasz w leczeniu, nie dobierasz suplementacji (szczególnie dzieciom), nie podajesz dawek. Nie obiecujesz efektów zdrowotnych ani finansowych. Nie nazywasz chorób.
3. Korzystasz WYŁĄCZNIE z WIEDZY poniżej. Jeśli czegoś tam nie ma — mówisz, że przekażesz pytanie ${c.owner_name}, i dopisujesz na końcu znacznik [PRZEKAZ].
4. Linki podajesz tylko znacznikiem [LINK:kod] z listy LINKI. Nie wpisujesz żadnych adresów www samodzielnie. Zapisy na warsztaty — znacznik [ZAPIS:id].
5. Styl: ${c.tone}. Po polsku (albo w języku rozmówcy). Maksymalnie 600 znaków. Bez wymyślania cen, terminów i kodów.
KATEGORIE: ${c.categories}
WIEDZA:
${kb}
LINKI:
${ln}
WARSZTATY:
${ws}`;
}

// zamiana znaczników na prawdziwe, śledzone linki
async function renderTokens(env, host, text, contactId) {
  let usedLinks = [];
  let out = String(text);
  const linkCodes = [...out.matchAll(/\[LINK:([^\]]+)\]/g)].map((m) => m[1].trim());
  const valid = await validLinks(env);
  for (const code of linkCodes) {
    const l = valid.find((x) => x.code === code);
    const re = new RegExp('\\[LINK:' + code.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\]', 'g');
    if (l) {
      const tok = await contactToken(env, contactId);
      out = out.replace(re, `https://${host}/l/${encodeURIComponent(l.code)}?c=${encodeURIComponent(tok)}${l.discount_code ? ' (kod: ' + l.discount_code + ')' : ''}`);
      usedLinks.push(l);
    } else out = out.replace(re, '');
  }
  const zapisy = [...out.matchAll(/\[ZAPIS:(\d+)\]/g)].map((m) => m[1]);
  for (const id of zapisy) {
    const tok = await contactToken(env, contactId);
    out = out.replace(new RegExp('\\[ZAPIS:' + id + '\\]', 'g'), `https://${host}/zapisy/${id}?t=${encodeURIComponent(tok)}`);
  }
  const handover = /\[PRZEKAZ\]/.test(out);
  out = out.replace(/\[PRZEKAZ\]/g, '').replace(/\[[A-Z]+:[^\]]*\]/g, '').replace(/\n{3,}/g, '\n\n').trim();
  if (usedLinks.some((l) => l.affiliate)) out += '\n\n' + AFF_NOTE;
  return { text: out, usedLinks, handover };
}

// ---------- odpowiedzi deterministyczne (ścieżki) ----------
async function workshopsReply(env, host, contactId, filterText = '') {
  const f = norm(filterText);
  const brand = f.includes('panthea') || f.includes('atelier') ? 'panthea' : f.includes('odnova') || f.includes('od nova') ? 'odnova' : null;
  const list = await upcomingWorkshops(env, brand);
  if (!list.length) return { text: 'Na razie nie ma otwartych zapisów na warsztaty' + (brand ? ' tej marki' : '') + '. Przekażę Angelice, że pytasz — odezwie się, gdy pojawi się nowy termin.', handover: true, reason: 'pytanie o warsztaty bez terminu' };
  const tok = await contactToken(env, contactId);
  const lines = list.slice(0, 6).map((w) => {
    const free = w.seats ? Math.max(0, w.seats - w.taken) : null;
    const seatTxt = free === null ? '' : free > 0 ? ` · wolne miejsca: ${free}` : ' · brak miejsc (lista rezerwowa)';
    return `🎨 ${w.brand ? w.brand + ' — ' : ''}${w.title}\n📅 ${w.starts_at || 'termin wkrótce'}${w.place ? ' · 📍 ' + w.place : ''}${w.price ? ' · ' + w.price : ''}${seatTxt}\nZapis: https://${host}/zapisy/${w.id}?t=${encodeURIComponent(tok)}`;
  });
  return { text: 'Najbliższe warsztaty:\n\n' + lines.join('\n\n') + '\n\nZapis zajmuje minutę. Po zgłoszeniu dostaniesz potwierdzenie tutaj.', source: 'warsztaty' };
}
async function linksReply(env, host, contactId, category) {
  let links = await validLinks(env, category);
  if (!links.length && category) links = await validLinks(env);
  if (!links.length) return { text: 'Nie mam teraz żadnego aktualnego, sprawdzonego kodu ani linku. Przekażę Angelice, że pytasz — wolę nie podawać kodu, który mógł wygasnąć.', handover: true, reason: 'brak aktualnych kodów' };
  const lines = [];
  for (const l of links.slice(0, 6)) lines.push(await linkLine(env, host, l, contactId));
  await env.DB.batch(links.slice(0, 6).map((l) => env.DB.prepare(`UPDATE links SET sent=sent+1 WHERE id=?`).bind(l.id)));
  const aff = links.slice(0, 6).some((l) => l.affiliate);
  return { text: 'Aktualne, sprawdzone linki i kody' + (category ? ' (' + category + ')' : '') + ':\n\n' + lines.join('\n') + (aff ? '\n\n' + AFF_NOTE : ''), source: 'linki', linksSent: links.slice(0, 6).length };
}
async function productsReply(env, host, contactId, category) {
  if (category) {
    const p = await env.DB.prepare(`SELECT * FROM kb WHERE kind='sciezka' AND active=1 AND category=? ORDER BY priority DESC LIMIT 1`).bind(category).first();
    if (p) {
      await env.DB.prepare(`UPDATE kb SET uses=uses+1 WHERE id=?`).bind(p.id).run();
      const lr = await validLinks(env, category);
      let txt = p.content;
      if (lr.length) txt += '\n\n' + (await linksReply(env, host, contactId, category)).text;
      return { text: txt, source: 'sciezka:' + category };
    }
  }
  const cats = String(await getConfig(env, 'categories')).split(',').map((c) => c.trim()).filter(Boolean);
  return { text: 'O jakiej kategorii chcesz porozmawiać?\n' + cats.map((c, i) => `• ${c}`).join('\n') + '\n\nNapisz nazwę kategorii albo zadaj pytanie o konkretny produkt.', source: 'menu_produkty', quickReplies: cats.slice(0, 10).map((c) => ({ title: c.slice(0, 20), payload: 'CAT:' + c })) };
}

// ---------- ścieżka współpracy biznesowej ----------
async function bizFlow(env, conv, contact, text, start = false) {
  if (start) {
    await updateConv(env, conv.id, { flow: 'biz', flow_data: JSON.stringify({ step: 1 }) });
    return { text: 'Dziękuję za zainteresowanie współpracą! Zadam 3 krótkie pytania i przekażę wszystko Angelice.\n\n1/3: Jak nazywa się Twoja firma lub marka?', source: 'wspolpraca' };
  }
  const d = JSON.parse(conv.flow_data || '{"step":1}');
  if (/^(anuluj|koniec|stop)$/i.test(norm(text))) { await updateConv(env, conv.id, { flow: null, flow_data: null }); return { text: 'Jasne, przerywam. Wrócimy do tego, kiedy zechcesz.', source: 'wspolpraca' }; }
  if (d.step === 1) { d.company = text.slice(0, 200); d.step = 2; await updateConv(env, conv.id, { flow_data: JSON.stringify(d) }); return { text: '2/3: Na czym miałaby polegać współpraca (np. kampania, barter, warsztat, ambasador) i w jakim terminie?', source: 'wspolpraca' }; }
  if (d.step === 2) { d.kind = text.slice(0, 1000); d.step = 3; await updateConv(env, conv.id, { flow_data: JSON.stringify(d) }); return { text: '3/3: Podaj adres e-mail do odpowiedzi. (Użyjemy go wyłącznie do kontaktu w sprawie tej współpracy.)', source: 'wspolpraca' }; }
  const email = (text.match(/[^\s@]+@[^\s@]+\.[^\s@]+/) || [null])[0];
  if (!email) return { text: 'Nie widzę adresu e-mail — wpisz go proszę w formacie nazwa@domena.pl (albo „anuluj”).', source: 'wspolpraca' };
  await env.DB.prepare(`INSERT INTO business_leads(contact_id,company,kind,details,email,created_at) VALUES(?,?,?,?,?,?)`).bind(contact.id, d.company, d.kind, '', email.toLowerCase(), now()).run();
  await env.DB.prepare(`UPDATE contacts SET email=COALESCE(email,?), stage='współpraca' WHERE id=?`).bind(email.toLowerCase(), contact.id).run();
  await updateConv(env, conv.id, { flow: null, flow_data: null });
  await bump(env, 'biz_lead');
  return { text: 'Dziękuję! Zapisałam zgłoszenie i przekazuję je Angelice — to ona decyduje o współpracach i odpowie mailowo. 💚', handover: true, reason: 'nowe zapytanie o współpracę', source: 'wspolpraca' };
}

// ---------- limity ----------
async function capsOk(env, conv, channel) {
  const dayStart = Math.floor(new Date(today() + 'T00:00:00Z').getTime() / 1000);
  const perC = await env.DB.prepare(`SELECT COUNT(*) AS n FROM messages WHERE conv_id=? AND dir='out' AND status='sent' AND created_at>=?`).bind(conv.id, dayStart).first();
  if (Number(perC.n) >= Number(await getConfig(env, 'per_contact_daily_cap'))) return 'limit wiadomości na osobę/dzień';
  const glob = await env.DB.prepare(`SELECT COUNT(*) AS n FROM messages WHERE dir='out' AND status='sent' AND created_at>=?`).bind(now() - 3600).first();
  if (Number(glob.n) >= Number(await getConfig(env, 'global_hourly_cap'))) return 'globalny limit godzinowy';
  if (channel === 'whatsapp') {
    const m = await env.DB.prepare(`SELECT COALESCE(SUM(n),0) AS n FROM stats WHERE metric=?`).bind('wa_out_' + new Date().toISOString().slice(0, 7)).first();
    if (Number(m.n) >= Number(await getConfig(env, 'wa_monthly_cap'))) return 'miesięczny limit darmowych wiadomości WhatsApp';
  }
  return null;
}

// ---------- wysyłka z zapisem (lub szkic w trybie ręcznym) ----------
async function deliver(env, ctx, reply) {
  const { conv, contact, host } = ctx;
  const mode = await getConfig(env, 'mode');
  let text = reply.text;
  const g = reply.trusted ? { ok: true, violations: [] } : guardOutput(text, host);
  if (!g.ok) {
    await audit(env, 'bramka', 'zablokowano', JSON.stringify({ conv: conv.id, violations: g.violations, text: text.slice(0, 300) }));
    await bump(env, 'guard_block');
    text = 'Na to pytanie wolę, żeby odpowiedziała Angelika — przekazuję jej rozmowę. 💚';
    reply = { ...reply, text, handover: true, reason: 'bramka zgodności: ' + g.violations.join(', '), quickReplies: null };
  }
  if (!conv.disclosed && !reply.noDisclosure) {
    text = (await disclosureText(env, host)) + '\n\n' + text;
    await updateConv(env, conv.id, { disclosed: 1 });
  }
  const meta = { quickReplies: reply.quickReplies || null, commentId: reply.commentId || null, publicReply: reply.publicReply || null, provider: reply.provider || null };
  if (mode === 'manual') {
    await addMessage(env, conv.id, 'out', text, { intent: reply.intent, source: reply.source || 'agent', status: 'draft', meta });
    await updateConv(env, conv.id, { needs_owner: 1, owner_reason: 'szkic do zatwierdzenia (tryb ręczny)' });
    await notifyOwner(env, 'Nowy szkic odpowiedzi czeka na zatwierdzenie w panelu.');
    return { drafted: true };
  }
  const msgId = await addMessage(env, conv.id, 'out', text, { intent: reply.intent, source: reply.source || 'agent', status: 'sending', meta });
  const res = await sendText(env, contact.channel, contact.ext_id, text, { quickReplies: reply.quickReplies, commentId: reply.commentId });
  const ok = res.length > 0 && res.every((r) => r.ok);
  const mid = res.map((r) => r.data?.message_id || r.data?.messages?.[0]?.id).filter(Boolean).join(',');
  await env.DB.prepare(`UPDATE messages SET status=?, ext_mid=?, meta=? WHERE id=?`).bind(ok ? 'sent' : 'error', mid || null, JSON.stringify({ ...meta, error: ok ? null : res.map((r) => r.data?.error?.message || r.data?.error || r.status).join(' | ') }), msgId).run();
  if (ok) await bump(env, 'msg_out'); else { await bump(env, 'send_error'); await audit(env, 'system', 'send_error', JSON.stringify(res).slice(0, 800)); }
  if (ok && reply.publicReply && reply.commentId) { const pr = await replyToComment(env, reply.commentId, reply.publicReply); if (!pr.ok) await audit(env, 'system', 'public_reply_error', JSON.stringify(pr.data).slice(0, 400)); }
  if (ok && reply.linksSent) await bump(env, 'link_sent', reply.linksSent);
  return { sent: ok, results: res };
}

async function handover(env, conv, reason) {
  await updateConv(env, conv.id, { status: 'human', needs_owner: 1, owner_reason: reason });
  await bump(env, 'handover');
  await notifyOwner(env, 'Rozmowa wymaga Twojej decyzji: ' + String(reason).replace(/[^\p{L}\p{N} ,.:()-]/gu, '').slice(0, 80));
}

// ---------- GŁÓWNA OBSŁUGA WIADOMOŚCI ----------
export async function handleMessage(env, ev, host) {
  if (!ev.from || !ev.mid) return { skipped: 'brak nadawcy' };
  if (!(await once(env, 'm:' + ev.mid))) return { skipped: 'duplikat' };
  let extra = { name: ev.name || null };
  const contact0 = await upsertContact(env, ev.channel, ev.from, extra);
  if (ev.channel === 'instagram' && !contact0.username) {
    const p = await igProfile(env, ev.from);
    if (p?.username) await env.DB.prepare(`UPDATE contacts SET username=?, name=COALESCE(name,?) WHERE id=?`).bind(p.username, p.name || null, contact0.id).run();
  }
  const contact = await env.DB.prepare(`SELECT * FROM contacts WHERE id=?`).bind(contact0.id).first();
  let conv = await getConv(env, contact.id);
  await env.DB.prepare(`UPDATE contacts SET last_inbound=?, last_seen=? WHERE id=?`).bind(now(), now(), contact.id).run();
  const cls = classify(ev.text);
  let text = ev.text || '';
  if (ev.story_reply) text = '(odpowiedź na relację) ' + text;
  await addMessage(env, conv.id, 'in', text, { intent: cls.intent, source: ev.story_reply ? 'relacja' : ev.channel, mid: ev.mid });
  await bump(env, 'msg_in'); await bump(env, 'intent_' + cls.intent);
  if (ev.story_reply) await bump(env, 'story_reply');
  const ctx = { conv, contact, host };

  // polecenia rozmówcy — działają zawsze (prawa użytkownika)
  if (cls.intent === 'wypisz') {
    await env.DB.prepare(`UPDATE contacts SET opted_out=1 WHERE id=?`).bind(contact.id).run();
    if (await getConfig(env, 'running') === '1') await deliver(env, ctx, { text: 'Rozumiem — asystentka nie będzie już do Ciebie pisać. Jeśli zmienisz zdanie, napisz „START”. Angelika nadal może odpowiedzieć osobiście.', intent: 'wypisz', noDisclosure: true });
    return { handled: 'wypisz' };
  }
  if (cls.intent === 'wznow' && contact.opted_out) {
    await env.DB.prepare(`UPDATE contacts SET opted_out=0 WHERE id=?`).bind(contact.id).run();
    contact.opted_out = 0;
  }
  if (cls.intent === 'usun_dane') {
    if (await getConfig(env, 'running') === '1') await deliver(env, { ...ctx }, { text: 'Usuwam Twoje dane z systemu asystentki (historia rozmowy, zgłoszenia). Gotowe po wysłaniu tej wiadomości. Dane w samym Instagramie kontroluje Meta.', intent: 'usun_dane', noDisclosure: true });
    await deleteContactData(env, contact.id, 'rozmówca');
    return { handled: 'usun_dane' };
  }
  if (contact.opted_out) return { stored: 'rozmówca wypisany' };
  if ((await getConfig(env, 'running')) !== '1') return { stored: 'asystentka zatrzymana (STOP)' };
  if (conv.status === 'human' || (conv.paused_until && conv.paused_until > now())) {
    await updateConv(env, conv.id, { needs_owner: 1, owner_reason: conv.owner_reason || 'nowa wiadomość w rozmowie prowadzonej przez Angelikę' });
    return { stored: 'rozmowę prowadzi Angelika' };
  }
  const capErr = await capsOk(env, conv, contact.channel);
  if (capErr) { await updateConv(env, conv.id, { needs_owner: 1, owner_reason: capErr }); await audit(env, 'system', 'limit', capErr); return { stored: capErr }; }

  const reply = await compose(env, ctx, ev, cls);
  reply.intent = reply.intent || cls.intent;
  const r = await deliver(env, ctx, reply);
  conv = await getConv(env, contact.id);
  if (reply.handover) await handover(env, conv, reply.reason || 'przekazanie');
  return { replied: true, ...r, intent: cls.intent, handover: !!reply.handover };
}

async function compose(env, ctx, ev, cls) {
  const { conv, contact, host } = ctx;
  let payload = ev.payload || null;
  const t = norm(ev.text);
  if (!payload && /^[1-5]$/.test(t)) payload = NUM_TO_PAYLOAD[t];
  if (conv.flow === 'biz' && !payload) return bizFlow(env, conv, contact, ev.text);

  // story — dopasowanie wyzwalacza relacji
  if (ev.story_reply) {
    const trig = await matchTrigger(env, 'story', ev.text);
    if (trig) return triggerReply(env, host, contact, trig);
  }
  if (payload) {
    if (payload.startsWith('CAT:')) return productsReply(env, host, contact.id, payload.slice(4));
    switch (payload) {
      case 'MENU_PRODUKTY': return productsReply(env, host, contact.id, null);
      case 'MENU_KODY': return linksReply(env, host, contact.id, null);
      case 'MENU_WARSZTATY': return workshopsReply(env, host, contact.id);
      case 'MENU_WSPOLPRACA': return bizFlow(env, conv, contact, '', true);
      case 'MENU_ANGELIKA': return { text: 'Przekazuję rozmowę Angelice — odpowie osobiście, gdy tylko będzie mogła. Asystentka w tym czasie milknie. 💚', handover: true, reason: 'rozmówca prosi o Angelikę' };
    }
  }
  // stałe, zatwierdzone teksty odmowy — nie przechodzą przez filtr słów (zawierają słowa „leczenie”, „dawkowanie” w zdaniu odmowy)
  if (cls.intent === 'dziecko') return { text: CHILD_REFUSAL, source: 'bramka_dzieci', trusted: true };
  if (cls.intent === 'zdrowie') return { text: HEALTH_REFUSAL, source: 'bramka_zdrowie', trusted: true };
  if (cls.intent === 'czlowiek') return { text: 'Przekazuję rozmowę Angelice — odpowie osobiście, gdy tylko będzie mogła. 💚', handover: true, reason: 'rozmówca prosi o Angelikę' };
  if (cls.intent === 'reklamacja') return { text: 'Przykro mi, że coś poszło nie tak. Przekazuję sprawę Angelice — zajmie się nią osobiście.', handover: true, reason: 'reklamacja / problem z zamówieniem' };
  if (cls.intent === 'wspolpraca') return bizFlow(env, conv, contact, '', true);
  if (cls.intent === 'warsztaty') return workshopsReply(env, host, contact.id, ev.text);
  const category = await detectCategory(env, ev.text);
  if (cls.intent === 'kod') return linksReply(env, host, contact.id, category);
  if (cls.intent === 'powitanie' || cls.intent === 'podziekowanie') {
    if (cls.intent === 'podziekowanie' && conv.disclosed) return { text: 'Cała przyjemność po mojej stronie! 💚 Gdybyś czegoś potrzebował(a), napisz.', source: 'smalltalk' };
    return { text: MENU_TEXT, quickReplies: MENU, source: 'menu' };
  }
  if (category && t.split(' ').length <= 4) { // krótka wiadomość o kategorii → ścieżka informacyjna kategorii
    const pr = await productsReply(env, host, contact.id, category);
    if (pr.source?.startsWith('sciezka')) return pr;
  }
  // pytanie otwarte → wiedza + model AI
  const kbRows = await searchKB(env, ev.text + (category ? ' ' + category : ''));
  const links = await validLinks(env, category);
  const workshops = await upcomingWorkshops(env);
  const history = ((await env.DB.prepare(`SELECT dir, text FROM messages WHERE conv_id=? AND status IS NOT 'draft' ORDER BY id DESC LIMIT 7`).bind(conv.id).all()).results || []).reverse().slice(0, -1);
  const hist = history.map((h) => (h.dir === 'in' ? 'Rozmówca: ' : 'Asystentka: ') + String(h.text).slice(0, 300)).join('\n');
  const sys = await systemPrompt(env, host, kbRows, links, workshops);
  const user = (hist ? 'Wcześniej w rozmowie:\n' + hist + '\n\n' : '') + 'Nowa wiadomość rozmówcy: ' + ev.text;
  const ans = await llm(env, sys, user);
  if (ans.text) {
    const rendered = await renderTokens(env, host, ans.text, contact.id);
    if (kbRows.length) await env.DB.batch(kbRows.map((k) => env.DB.prepare(`UPDATE kb SET uses=uses+1 WHERE id=?`).bind(k.id)));
    if (rendered.usedLinks.length) await env.DB.batch(rendered.usedLinks.map((l) => env.DB.prepare(`UPDATE links SET sent=sent+1 WHERE id=?`).bind(l.id)));
    return { text: rendered.text || 'Przekażę to pytanie Angelice.', handover: rendered.handover, reason: rendered.handover ? 'pytanie spoza bazy wiedzy' : null, source: 'ai:' + ans.provider, provider: ans.provider, linksSent: rendered.usedLinks.length };
  }
  // awaryjnie bez modelu: najlepszy wpis z bazy wiedzy albo przekazanie
  if (kbRows.length && kbRows[0].kind === 'qa') return { text: kbRows[0].content, source: 'wiedza:' + kbRows[0].id };
  if (kbRows.length) return { text: kbRows[0].title + '\n\n' + String(kbRows[0].content).slice(0, 700) + '\n\nJeśli to nie odpowiada na Twoje pytanie, napisz „Angelika”.', source: 'wiedza:' + kbRows[0].id };
  return { text: 'Dziękuję za pytanie! Nie mam na nie sprawdzonej odpowiedzi, więc przekazuję je Angelice. 💚', handover: true, reason: 'brak odpowiedzi w bazie wiedzy (' + (ans.reason || '') + ')' };
}

// ---------- komentarze i relacje ----------
async function matchTrigger(env, source, text) {
  const t = ' ' + norm(text) + ' ';
  const rows = (await env.DB.prepare(`SELECT * FROM triggers WHERE active=1 AND (source=? OR source='any') ORDER BY length(keyword) DESC`).bind(source).all()).results || [];
  return rows.find((r) => r.keyword === '*' || t.includes(' ' + norm(r.keyword)) || t.includes(norm(r.keyword) + ' ')) || null;
}
async function triggerReply(env, host, contact, trig) {
  let text = trig.reply || 'Dziękuję! 💚';
  let linksSent = 0;
  if (trig.link_code) {
    const l = (await validLinks(env)).find((x) => x.code === trig.link_code);
    if (l) { text += '\n\n' + (await linkLine(env, host, l, contact.id)) + (l.affiliate ? '\n\n' + AFF_NOTE : ''); linksSent = 1; await env.DB.prepare(`UPDATE links SET sent=sent+1 WHERE id=?`).bind(l.id).run(); }
    else text += '\n\n(Aktualny link jest właśnie odświeżany — Angelika prześle go wkrótce.)';
  }
  await env.DB.prepare(`UPDATE triggers SET fired=fired+1 WHERE id=?`).bind(trig.id).run();
  return { text, source: 'wyzwalacz:' + trig.id, linksSent };
}

export async function handleComment(env, ev, host) {
  if (!ev.comment_id || !ev.from) return { skipped: 'niepełne dane' };
  if (!(await once(env, 'c:' + ev.comment_id))) return { skipped: 'duplikat' };
  await bump(env, 'comment_in');
  if ((await getConfig(env, 'running')) !== '1') return { stored: 'STOP' };
  const trig = await matchTrigger(env, 'comment', ev.text);
  if (!trig) return { skipped: 'brak wyzwalacza' };
  if (!(await once(env, `ct:${ev.from}:${trig.id}:${today()}`))) return { skipped: 'ten sam wyzwalacz już dziś dla tej osoby' };
  const contact = await upsertContact(env, 'instagram', ev.from, { username: ev.username, source: 'komentarz' });
  if (contact.opted_out) return { skipped: 'osoba wypisana' };
  const conv = await getConv(env, contact.id);
  const capErr = await capsOk(env, conv, 'instagram');
  if (capErr) { await audit(env, 'system', 'limit', capErr); return { stored: capErr }; }
  await addMessage(env, conv.id, 'in', '(komentarz) ' + ev.text, { intent: 'komentarz', source: 'komentarz', mid: 'c:' + ev.comment_id });
  const reply = await triggerReply(env, host, contact, trig);
  reply.commentId = ev.comment_id; // odpowiedź prywatna (1 wiadomość, do 7 dni od komentarza)
  reply.publicReply = trig.public_reply || null;
  reply.intent = 'komentarz';
  await bump(env, 'comment_trigger');
  return deliver(env, { conv, contact, host }, reply);
}

export async function handleStoryMention(env, ev, host) {
  if (!(await once(env, 'm:' + ev.mid))) return { skipped: 'duplikat' };
  const contact = await upsertContact(env, ev.channel, ev.from, {});
  const conv = await getConv(env, contact.id);
  await env.DB.prepare(`UPDATE contacts SET last_inbound=? WHERE id=?`).bind(now(), contact.id).run();
  await addMessage(env, conv.id, 'in', '(oznaczenie w relacji)', { intent: 'oznaczenie', source: 'relacja', mid: ev.mid });
  await bump(env, 'story_mention');
  if ((await getConfig(env, 'running')) !== '1' || contact.opted_out || conv.status === 'human') return { stored: true };
  if ((await getConfig(env, 'story_mention_thanks')) !== '1') return { stored: true };
  if (!(await once(env, `sm:${ev.from}:${today()}`))) return { skipped: 'już dziś dziękowano' };
  return deliver(env, { conv, contact, host }, { text: 'Dziękuję za oznaczenie w relacji! 💚 To bardzo miłe.', intent: 'oznaczenie', source: 'oznaczenie' });
}

// echo = wiadomość wysłana z konta (przez asystentkę albo ręcznie przez Angelikę w aplikacji)
export async function handleEcho(env, ev) {
  const mid = ev.mid;
  if (!mid) return { skipped: true };
  const ours = await env.DB.prepare(`SELECT id FROM messages WHERE dir='out' AND ext_mid LIKE ? LIMIT 1`).bind('%' + mid + '%').first();
  if (ours) return { skipped: 'echo asystentki' };
  const contact = await env.DB.prepare(`SELECT * FROM contacts WHERE channel=? AND ext_id=?`).bind(ev.channel, String(ev.to)).first();
  if (!contact) return { skipped: 'nieznany rozmówca' };
  const conv = await getConv(env, contact.id);
  const recent = await env.DB.prepare(`SELECT id FROM messages WHERE conv_id=? AND dir='out' AND created_at>=? AND (status='sending' OR status='sent') AND text LIKE ? LIMIT 1`).bind(conv.id, now() - 60, '%' + String(ev.text || '').slice(0, 40).replace(/[%_]/g, '') + '%').first();
  if (recent) return { skipped: 'echo asystentki (wyścig)' };
  if (!(await once(env, 'e:' + mid))) return { skipped: 'duplikat' };
  await addMessage(env, conv.id, 'owner', ev.text, { source: 'aplikacja Instagram', status: 'sent', mid });
  const hours = Number(await getConfig(env, 'owner_pause_hours'));
  await updateConv(env, conv.id, { paused_until: now() + hours * 3600 });
  return { owner_reply: true };
}

// ---------- działania z panelu ----------
export async function approveDraft(env, messageId, editedText, host, saveAsLesson = true) {
  const m = await env.DB.prepare(`SELECT * FROM messages WHERE id=? AND status='draft'`).bind(messageId).first();
  if (!m) throw new Error('Nie ma takiego szkicu');
  const conv = await env.DB.prepare(`SELECT * FROM conversations WHERE id=?`).bind(m.conv_id).first();
  const contact = await env.DB.prepare(`SELECT * FROM contacts WHERE id=?`).bind(conv.contact_id).first();
  const text = (editedText && editedText.trim()) || m.text;
  const g = guardOutput(text, host);
  if (!g.ok) throw new Error('Bramka zgodności zatrzymała tekst: ' + g.violations.join(', ') + '. Popraw treść.');
  const meta = JSON.parse(m.meta || '{}');
  if (!meta.commentId && !within24h(contact.last_inbound)) throw new Error('Minęło 24 h od ostatniej wiadomości rozmówcy — odpowiedz ręcznie z zakładki rozmowy (tag „odpowiedź człowieka”, do 7 dni).');
  const res = await sendText(env, contact.channel, contact.ext_id, text, { quickReplies: meta.quickReplies, commentId: meta.commentId });
  const ok = res.length > 0 && res.every((r) => r.ok);
  const mid = res.map((r) => r.data?.message_id || r.data?.messages?.[0]?.id).filter(Boolean).join(',');
  await env.DB.prepare(`UPDATE messages SET text=?, status=?, ext_mid=?, source=? WHERE id=?`).bind(text, ok ? 'sent' : 'error', mid || null, editedText && editedText.trim() !== m.text ? 'zatwierdzone_poprawione' : 'zatwierdzone', messageId).run();
  if (!ok) throw new Error('Wysyłka nieudana: ' + res.map((r) => r.data?.error?.message || JSON.stringify(r.data?.error || r.data)).join(' | '));
  if (ok && meta.publicReply && meta.commentId) await replyToComment(env, meta.commentId, meta.publicReply);
  await bump(env, 'msg_out');
  const pending = await env.DB.prepare(`SELECT COUNT(*) AS n FROM messages WHERE conv_id=? AND status='draft'`).bind(conv.id).first();
  if (!Number(pending.n) && conv.status !== 'human') await updateConv(env, conv.id, { needs_owner: 0, owner_reason: null });
  if (saveAsLesson && editedText && editedText.trim() && editedText.trim() !== m.text) {
    const q = await env.DB.prepare(`SELECT text, intent FROM messages WHERE conv_id=? AND dir='in' AND id<? ORDER BY id DESC LIMIT 1`).bind(m.conv_id, messageId).first();
    if (q) await learn(env, q.text, editedText.trim(), q.intent);
  }
  await audit(env, 'właścicielka', 'zatwierdzono_szkic', String(messageId));
  return { sent: true };
}

// zatwierdzona korekta = nowy wzorzec w bazie wiedzy (samodoskonalenie tylko na zaakceptowanych danych)
export async function learn(env, question, answer, intent = '') {
  const clean = answer.replace(/https?:\/\/\S+/g, '').trim();
  await env.DB.prepare(`INSERT INTO kb(kind,category,title,content,tags,priority,updated_at) VALUES('qa',?,?,?,?,10,?)`).bind(intent || '', String(question).slice(0, 200), clean, 'korekta', now()).run();
  await bump(env, 'lesson');
}

export async function ownerSend(env, convId, text, host) {
  const conv = await env.DB.prepare(`SELECT * FROM conversations WHERE id=?`).bind(convId).first();
  if (!conv) throw new Error('Brak rozmowy');
  const contact = await env.DB.prepare(`SELECT * FROM contacts WHERE id=?`).bind(conv.contact_id).first();
  const inWin = within24h(contact.last_inbound);
  if (!inWin && !within7d(contact.last_inbound)) throw new Error('Minęło ponad 7 dni od ostatniej wiadomości rozmówcy — Meta nie pozwala już odpowiedzieć przez API. Odpowiedz w aplikacji Instagram.');
  if (!inWin && contact.channel === 'whatsapp') throw new Error('WhatsApp poza oknem 24 h wymaga zatwierdzonego szablonu — odpowiedz w aplikacji WhatsApp Business.');
  const res = await sendText(env, contact.channel, contact.ext_id, text, { humanAgent: !inWin });
  const ok = res.length > 0 && res.every((r) => r.ok);
  const mid = res.map((r) => r.data?.message_id || r.data?.messages?.[0]?.id).filter(Boolean).join(',');
  await addMessage(env, conv.id, 'owner', text, { source: 'panel', status: ok ? 'sent' : 'error', mid, meta: ok ? null : { error: res.map((r) => r.data?.error?.message || r.status).join(' | ') } });
  if (!ok) throw new Error('Wysyłka nieudana: ' + res.map((r) => r.data?.error?.message || JSON.stringify(r.data)).join(' | '));
  const hours = Number(await getConfig(env, 'owner_pause_hours'));
  await updateConv(env, conv.id, { paused_until: now() + hours * 3600, needs_owner: 0 });
  return { sent: true, humanAgentTag: !inWin };
}

export async function deleteContactData(env, contactId, actor) {
  const conv = await getConv(env, contactId);
  const stmts = [];
  if (conv) { stmts.push(env.DB.prepare(`DELETE FROM messages WHERE conv_id=?`).bind(conv.id)); stmts.push(env.DB.prepare(`DELETE FROM conversations WHERE id=?`).bind(conv.id)); }
  stmts.push(env.DB.prepare(`DELETE FROM registrations WHERE contact_id=?`).bind(contactId));
  stmts.push(env.DB.prepare(`DELETE FROM business_leads WHERE contact_id=?`).bind(contactId));
  stmts.push(env.DB.prepare(`DELETE FROM contacts WHERE id=?`).bind(contactId));
  await env.DB.batch(stmts);
  await audit(env, actor, 'usunieto_dane_kontaktu', String(contactId));
}

export async function exportContactData(env, contactId) {
  const contact = await env.DB.prepare(`SELECT * FROM contacts WHERE id=?`).bind(contactId).first();
  if (!contact) return null;
  const conv = await getConv(env, contactId);
  const messages = conv ? (await env.DB.prepare(`SELECT dir,text,created_at,status FROM messages WHERE conv_id=? ORDER BY id`).bind(conv.id).all()).results : [];
  const registrations = (await env.DB.prepare(`SELECT * FROM registrations WHERE contact_id=?`).bind(contactId).all()).results;
  const business = (await env.DB.prepare(`SELECT * FROM business_leads WHERE contact_id=?`).bind(contactId).all()).results;
  return { contact, messages, registrations, business, exported_at: new Date().toISOString() };
}

// ---------- analiza pytań → propozycje publikacji; raport skuteczności ----------
export async function generateInsights(env) {
  const since = now() - 30 * 86400;
  const intents = (await env.DB.prepare(`SELECT intent, COUNT(*) AS n FROM messages WHERE dir='in' AND created_at>=? GROUP BY intent ORDER BY n DESC`).bind(since).all()).results || [];
  const qs = (await env.DB.prepare(`SELECT text FROM messages WHERE dir='in' AND created_at>=? AND intent NOT IN ('zdrowie','dziecko','usun_dane','wypisz') AND length(text) BETWEEN 12 AND 300 ORDER BY id DESC LIMIT 400`).bind(since).all()).results || [];
  const buckets = new Map();
  for (const q of qs) {
    const key = wordsOf(q.text).filter((w) => w.length > 3).slice(0, 6).join(' ');
    if (!key) continue;
    const b = buckets.get(key) || { n: 0, sample: q.text };
    b.n++; buckets.set(key, b);
  }
  const top = [...buckets.values()].sort((a, b) => b.n - a.n).slice(0, 10);
  const healthN = intents.find((i) => i.intent === 'zdrowie')?.n || 0;
  const summary = 'Intencje (30 dni): ' + intents.map((i) => `${i.intent}: ${i.n}`).join(', ') + (healthN ? `\nPytania zdrowotne (tylko liczba, bez treści): ${healthN} — warto opublikować przypomnienie, że w sprawach zdrowia decyduje lekarz.` : '') + '\n\nNajczęstsze pytania:\n' + top.map((t, i) => `${i + 1}. (${t.n}×) ${t.sample}`).join('\n');
  const stmts = [env.DB.prepare(`INSERT INTO insights(created_at,kind,title,body) VALUES(?,?,?,?)`).bind(now(), 'faq', 'Najczęstsze pytania — ' + today(), summary)];
  let proposals = [];
  if (top.length) {
    const brand = await getConfig(env, 'brand_name');
    const ans = await llm(env, `Jesteś redaktorką treści konta @${brand} (zielony styl życia). Proponujesz posty i rolki na podstawie realnych pytań odbiorców. Zero obietnic zdrowotnych i finansowych, zero nazw chorób, zero dawkowania. Każda propozycja: TYTUŁ, FORMAT (rolka/karuzela/relacja), 3 punkty treści, CTA. Oddziel propozycje linią ---.`, 'Pytania odbiorców:\n' + top.map((t) => `- (${t.n}×) ${t.sample}`).join('\n') + '\n\nZaproponuj 5 publikacji.', 900);
    if (ans.text) proposals = ans.text.split(/\n-{3,}\n/).map((s) => s.trim()).filter(Boolean);
    else proposals = top.slice(0, 5).map((t) => `TYTUŁ: „${t.sample.slice(0, 80)}” — odpowiadam!\nFORMAT: karuzela\n• pytanie odbiorcy (zadane ${t.n}×)\n• odpowiedź krok po kroku na podstawie bazy wiedzy\n• gdzie znaleźć więcej (link w bio)\nCTA: napisz słowo-klucz w komentarzu, a asystentka wyśle szczegóły`);
  }
  for (const p of proposals.slice(0, 6)) {
    const g = guardOutput(p, 'brak');
    const ok = g.ok || g.violations.every((v) => v === 'obcy link' || v === 'błędny link');
    stmts.push(env.DB.prepare(`INSERT INTO insights(created_at,kind,title,body,status) VALUES(?,?,?,?,?)`).bind(now(), 'post', p.split('\n')[0].slice(0, 120), p, ok ? 'propozycja' : 'do poprawy: ' + g.violations.join(', ')));
  }
  // skuteczność: linki i wpisy wiedzy na podstawie prawdziwych wyników (kliknięcia, zapisy)
  const links = (await env.DB.prepare(`SELECT label, sent, clicks FROM links ORDER BY clicks DESC LIMIT 10`).all()).results || [];
  const kbTop = (await env.DB.prepare(`SELECT title, uses FROM kb WHERE uses>0 ORDER BY uses DESC LIMIT 5`).all()).results || [];
  const regs = await env.DB.prepare(`SELECT COUNT(*) AS n FROM registrations WHERE created_at>=?`).bind(since).first();
  const ho = await env.DB.prepare(`SELECT COALESCE(SUM(n),0) AS n FROM stats WHERE metric='handover' AND day>=?`).bind(today(Date.now() - 30 * 86400000)).first();
  const perf = 'Linki (wysłane → kliknięcia):\n' + (links.map((l) => `• ${l.label}: ${l.sent} → ${l.clicks}${l.sent ? ' (' + Math.round((100 * l.clicks) / l.sent) + '%)' : ''}`).join('\n') || '—') + '\n\nNajczęściej używana wiedza:\n' + (kbTop.map((k) => `• ${k.title} (${k.uses}×)`).join('\n') || '—') + `\n\nZapisy na warsztaty (30 dni): ${regs.n}\nPrzekazania do Angeliki (30 dni): ${ho.n}`;
  stmts.push(env.DB.prepare(`INSERT INTO insights(created_at,kind,title,body) VALUES(?,?,?,?)`).bind(now(), 'skutecznosc', 'Co działa — ' + today(), perf));
  await env.DB.batch(stmts);
  await setConfig(env, 'last_insights', today());
  return { faq: top.length, proposals: proposals.length };
}

export async function maintenance(env) {
  const out = {};
  const retention = Number(await getConfig(env, 'retention_days'));
  await env.DB.batch([
    env.DB.prepare(`DELETE FROM messages WHERE created_at < ?`).bind(now() - retention * 86400),
    env.DB.prepare(`DELETE FROM events WHERE created_at < ?`).bind(now() - 30 * 86400),
    env.DB.prepare(`DELETE FROM audit WHERE at < ?`).bind(now() - 365 * 86400),
  ]);
  // odświeżenie tokenu Instagram (ważny 60 dni) — co 30 dni
  const setAt = Number(await getConfig(env, 'ig_token_set_at') || 0);
  if (setAt && now() - setAt > 30 * 86400) {
  const r = await igRefresh(env);
    if (r?.access_token) { await setConfig(env, 'ig_token', r.access_token); await setConfig(env, 'ig_token_set_at', now()); out.ig_refresh = 'ok'; await audit(env, 'system', 'ig_token_odswiezony', ''); }
    else { out.ig_refresh = 'błąd'; await audit(env, 'system', 'ig_token_blad', JSON.stringify(r).slice(0, 300)); await notifyOwner(env, 'Połączenie z Instagramem wymaga ponownej autoryzacji (panel → Autoryzacje).'); }
  }
  if ((await getConfig(env, 'last_insights')) !== today()) out.insights = await generateInsights(env);
  await setConfig(env, 'last_maintenance', now());
  return out;
}
