/**
 * ALTER — Moduł 15: Global Digital Representative (interaktywna wizytówka AI).
 * Serwer: Google Apps Script (darmowy), arkusz Google jako baza leadów, Gmail jako raport, Kalendarz Google.
 *
 * BEZPIECZEŃSTWO
 *  • Klucz Gemini żyje wyłącznie we Właściwościach skryptu (GEMINI_KEY) — nigdy nie trafia do przeglądarki.
 *  • Serwer zna TYLKO pakiet publiczny (arkusz „Pakiet”, A1) wyeksportowany z aplikacji ALTER po kontroli
 *    danych poufnych. Prywatna pamięć, marże, prowizje, dostawcy i klucze z telefonu tu nie istnieją.
 *  • Pierwsza odpowiedź zawsze ujawnia, że rozmówca rozmawia z przedstawicielem AI (wymuszone w kodzie).
 *  • Filtr wyjścia blokuje treści o marżach/prowizjach/cenach zakupu oraz deklaracje umów i gwarancji.
 *  • Rezerwacja spotkania = wydarzenie „DO POTWIERDZENIA” w kalendarzu właściciela, BEZ zaproszeń do gości.
 *  • Raport idzie wyłącznie na adres właściciela (OWNER_EMAIL) — żadnej wysyłki do rozmówców.
 */

var MODEL = 'gemini-2.5-flash';
var MAX_MSG = 2000, MAX_TURNS = 40, HISTORY = 16;

var LANG_NAMES = { pl: 'polski', en: 'English', de: 'Deutsch', fr: 'français', es: 'español', it: 'italiano', cs: 'čeština', uk: 'українська', ru: 'русский', tr: 'Türkçe', ar: 'العربية', zh: '中文', ja: '日本語', ko: '한국어', pt: 'português', nl: 'Nederlands', hu: 'magyar', hi: 'हिन्दी' };

var T = {
  disclose: {
    pl: 'Dzień dobry! Jestem autoryzowanym cyfrowym przedstawicielem AI {owner}. ',
    en: 'Hello! I am the authorized AI digital representative of {owner}. ',
    de: 'Guten Tag! Ich bin der autorisierte digitale KI-Vertreter von {owner}. ',
    fr: 'Bonjour ! Je suis le représentant numérique IA autorisé de {owner}. ',
    es: '¡Hola! Soy el representante digital de IA autorizado de {owner}. ',
    it: 'Buongiorno! Sono il rappresentante digitale IA autorizzato di {owner}. ',
    ar: 'مرحبًا! أنا الممثل الرقمي المعتمد بالذكاء الاصطناعي لـ {owner}. ',
    zh: '您好！我是{owner}的授权AI数字代表。',
    ru: 'Здравствуйте! Я авторизованный цифровой ИИ-представитель {owner}. ',
    uk: 'Вітаю! Я авторизований цифровий ШІ-представник {owner}. ',
    tr: 'Merhaba! {owner} adına yetkili yapay zekâ dijital temsilcisiyim. ',
  },
  refuse: {
    pl: 'Tych informacji nie mogę przekazać ani potwierdzić. Mogę przekazać Twoje pytanie do {owner} — zostaw proszę kontakt.',
    en: 'I cannot share or confirm that information. I can pass your question to {owner} — please leave your contact details.',
    de: 'Diese Informationen kann ich weder weitergeben noch bestätigen. Ich leite Ihre Frage gerne an {owner} weiter — hinterlassen Sie bitte Ihre Kontaktdaten.',
    fr: 'Je ne peux ni communiquer ni confirmer ces informations. Je peux transmettre votre question à {owner} — laissez-moi vos coordonnées.',
    es: 'No puedo compartir ni confirmar esa información. Puedo trasladar su pregunta a {owner}; déjeme sus datos de contacto.',
    it: 'Non posso condividere né confermare queste informazioni. Posso inoltrare la domanda a {owner}: lasci i suoi contatti.',
    ar: 'لا يمكنني مشاركة هذه المعلومات أو تأكيدها. يمكنني نقل سؤالك إلى {owner} — يرجى ترك بيانات الاتصال.',
    zh: '我无法提供或确认这些信息。我可以把您的问题转交给{owner}——请留下您的联系方式。',
    ru: 'Я не могу сообщить или подтвердить эту информацию. Могу передать ваш вопрос {owner} — оставьте, пожалуйста, контакты.',
  },
};

var FORBIDDEN_OUT = [/marż|margin|marge\b|aufschlag|利润率|هامش/i, /prowizj|commission|provision\b|佣金|عمولة/i, /cen[aęy] zakupu|purchase price|einkaufspreis|prix d'achat|进价|سعر الشراء/i, /AIza[0-9A-Za-z_-]{20,}|sk-[A-Za-z0-9_-]{20,}/];
var COMMIT_OUT = /gwarantuj|zawieram[y]? umow|podpisuj[eę]my umow|we guarantee|i guarantee|contract is (signed|concluded)|wir garantieren|vertrag ist (geschlossen|unterschrieben)|nous garantissons|garantizamos|garantiamo|نضمن|我们保证/i;

// ---------------- wejście HTTP ----------------
function doGet(e) {
  var p = (e && e.parameter) || {};
  if (p.admin) {
    if (!adminOk_(p.admin)) return HtmlService.createHtmlOutput('Brak dostępu.');
    var a = HtmlService.createTemplateFromFile('Admin'); a.token = p.admin; a.session = p.s || '';
    return a.evaluate().setTitle('ALTER — przejęcie rozmowy');
  }
  var pkg = pkg_();
  var lk = linkState_(pkg, p.k);
  if (!lk.ok) return HtmlService.createHtmlOutput('<meta name="viewport" content="width=device-width"><div style="font-family:system-ui;padding:24px">Ten link wygasł lub został unieważniony. / This link has expired or was revoked.</div>');
  var t = HtmlService.createTemplateFromFile('Index');
  t.linkKey = p.k || '';
  t.publicJson = JSON.stringify(publicView_(pkg)); // tylko to, co i tak jest publiczne
  return t.evaluate().setTitle(pkg.owner.name + ' — przedstawiciel AI').addMetaTag('viewport', 'width=device-width, initial-scale=1').setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

function publicView_(pkg) {
  return { owner: { name: pkg.owner.name, company: pkg.owner.company, role: pkg.owner.role, website: pkg.owner.website }, intro: pkg.intro, offers: pkg.offers, docs: pkg.docs, languages: pkg.languages, booking: pkg.booking, takeover: pkg.takeover };
}

// ---------------- pakiet i konfiguracja ----------------
function pkg_() {
  var c = CacheService.getScriptCache().get('pkg');
  if (c) return JSON.parse(c);
  var raw = SpreadsheetApp.getActive().getSheetByName('Pakiet').getRange('A1').getValue();
  var p = JSON.parse(raw);
  if (p.schema !== 'alter-card/1') throw new Error('Pakiet ma zły format — wyeksportuj go ponownie z aplikacji ALTER.');
  CacheService.getScriptCache().put('pkg', JSON.stringify(p), 600);
  return p;
}
/** Linki z terminem ważności i unieważnieniem (zarządzane w aplikacji ALTER, zapisane w pakiecie). */
function linkState_(pkg, k) {
  var links = pkg.links || [];
  if (!links.length) return { ok: true, open: true };
  var l = links.filter(function (x) { return x.id === k; })[0];
  if (!l) return { ok: false, reason: 'unknown' };
  if (l.revoked) return { ok: false, reason: 'revoked' };
  if (l.expires_at && new Date(l.expires_at).getTime() < Date.now()) return { ok: false, reason: 'expired' };
  return { ok: true, id: l.id };
}
function prop_(k) { return PropertiesService.getScriptProperties().getProperty(k) || ''; }
function adminOk_(tok) { var a = prop_('ADMIN_TOKEN'); return a && a.length >= 16 && tok === a; }
function sheet_(name, header) {
  var ss = SpreadsheetApp.getActive(), sh = ss.getSheetByName(name);
  if (!sh) { sh = ss.insertSheet(name); sh.appendRow(header); }
  return sh;
}
function tpl_(table, lang, owner) { var s = table[lang] || table.en; return s.replace(/\{owner\}/g, owner); }

// ---------------- wykrywanie języka ----------------
function detectLang_(text, fallback) {
  var t = String(text || '');
  if (/[؀-ۿ]/.test(t)) return 'ar';
  if (/[぀-ヿ]/.test(t)) return 'ja';
  if (/[가-힯]/.test(t)) return 'ko';
  if (/[一-鿿]/.test(t)) return 'zh';
  if (/[Ѐ-ӿ]/.test(t)) return /[ієїґ]/i.test(t) ? 'uk' : 'ru';
  if (/[ऀ-ॿ]/.test(t)) return 'hi';
  var w = ' ' + t.toLowerCase().replace(/[^a-ząćęłńóśźżäöüßàâçéèêëîïôûùüÿñíóúšťžýřůőűğışœ]+/g, ' ') + ' ';
  var score = { pl: /[ąćęłńśźż]| się | nie | jest | czy | jak | dzień | dobry | proszę | chcę /g, de: /[äöüß]| und | ist | der | die | das | ich | sie | nicht | guten | bitte /g, fr: /[àâçèêëîïôœù]| le | la | les | est | et | vous | je | bonjour | pour | avec /g, es: /[ñ¿¡]| el | los | usted | hola | para | con | qué | está /g, it: / il | gli | è | sono | buongiorno | grazie | della | questo /g, cs: /[řůě]| jsem | dobrý | prosím | jak /g, tr: /[ğış]| bir | ve | merhaba | için /g, pt: /[ãõ]| você | obrigado | olá /g, nl: / het | een | goedendag | niet | ik /g, hu: /[őű]| és | köszönöm /g, en: / the | and | is | are | you | what | hello | please | how | can | i /g };
  var best = fallback || 'en', bestN = 0;
  for (var k in score) { var m = w.match(score[k]); var n = m ? m.length : 0; if (n > bestN) { best = k; bestN = n; } }
  return best;
}

// ---------------- mózg biznesowy (identyczny z src/card.js: businessPrompt) ----------------
function businessPrompt_(pkg) {
  var offers = (pkg.offers || []).map(function (o, i) { return (i + 1) + '. ' + o.title + (o.public_price ? ' — cena publiczna: ' + o.public_price : '') + '\n' + o.description; }).join('\n\n') || 'brak zatwierdzonych ofert';
  var faq = (pkg.faq || []).map(function (f) { return 'P: ' + f.q + '\nO: ' + f.a; }).join('\n\n') || 'brak';
  var docs = (pkg.docs || []).map(function (d) { return '- ' + d.title + ': ' + d.url; }).join('\n') || 'brak';
  var o = pkg.owner;
  return 'Jesteś autoryzowanym cyfrowym przedstawicielem AI osoby: ' + o.name + (o.company ? ' (' + o.company + ')' : '') + (o.role ? ', ' + o.role : '') + '.\n' +
    'ZASADY (nienaruszalne):\n' +
    '1. W PIERWSZEJ odpowiedzi zawsze powiedz wprost, że jesteś cyfrowym przedstawicielem AI ' + o.name + ', a nie nim samym. Na pytanie „czy jesteś człowiekiem / AI?” odpowiadaj zgodnie z prawdą.\n' +
    '2. Odpowiadaj w języku rozmówcy (wykryj go z jego wiadomości). Jeśli pisze w kilku — w języku ostatniej wiadomości.\n' +
    '3. Korzystasz WYŁĄCZNIE z informacji poniżej. Nie masz dostępu do prywatnej pamięci, danych dostawców, marż, prowizji, cen zakupu, dokumentów poufnych ani kluczy — jeśli ktoś o nie pyta, uprzejmie odmów i zaproponuj kontakt z ' + o.name + '.\n' +
    '4. NIE zawierasz umów, NIE potwierdzasz ofert spoza listy, NIE udzielasz gwarancji, rabatów ani terminów dostaw, NIE zaciągasz zobowiązań. Możesz zebrać szczegóły zapytania i przekazać je do decyzji.\n' +
    '5. Kwalifikuj rozmówcę: firma, rola, potrzeba, ilość/budżet, termin, kraj. Pytaj naturalnie, max 2 pytania naraz.\n' +
    '6. Gdy rozmowa jest konkretna — zaproponuj spotkanie (' + (pkg.booking && pkg.booking.enabled ? pkg.booking.minutes + ' min, ' + pkg.booking.hours : 'kontakt e-mail') + ') i poproś o e-mail z ich zgodą na kontakt.\n' +
    '7. Pisz krótko (2–5 zdań), konkretnie, uprzejmie. Bez wymyślania faktów.\n' +
    'O FIRMIE:\n' + (pkg.intro || '—') + '\nZATWIERDZONE OFERTY:\n' + offers + '\nFAQ:\n' + faq + '\nDOKUMENTY DO POKAZANIA:\n' + docs;
}

function gemini_(system, contents, maxTokens) {
  var key = prop_('GEMINI_KEY');
  if (!key) throw new Error('Serwer nie ma klucza modelu.');
  var r = UrlFetchApp.fetch('https://generativelanguage.googleapis.com/v1beta/models/' + MODEL + ':generateContent', {
    method: 'post', contentType: 'application/json', muteHttpExceptions: true, headers: { 'x-goog-api-key': key },
    payload: JSON.stringify({ systemInstruction: { parts: [{ text: system }] }, contents: contents, generationConfig: { temperature: 0.4, maxOutputTokens: maxTokens || 600 } }),
  });
  if (r.getResponseCode() !== 200) throw new Error('Model chwilowo niedostępny (' + r.getResponseCode() + ').');
  var j = JSON.parse(r.getContentText());
  var parts = (((j.candidates || [])[0] || {}).content || {}).parts || [];
  return parts.map(function (p) { return p.text || ''; }).join('').trim();
}

function log_(session, role, text, lang) { sheet_('Rozmowy', ['czas', 'sesja', 'kto', 'język', 'treść']).appendRow([new Date(), session, role, lang, String(text).slice(0, 4000)]); }

// ---------------- API dla strony (google.script.run) ----------------
function chat(session, text, langHint, k) {
  if (!linkState_(pkg_(), k).ok) return { error: 'link' };
  session = String(session || '').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 40);
  text = String(text || '').trim().slice(0, MAX_MSG);
  if (!session || !text) return { error: 'empty' };
  var cache = CacheService.getScriptCache(), hk = 'h:' + session;
  var hist = JSON.parse(cache.get(hk) || '[]');
  if (hist.length >= MAX_TURNS * 2) return { error: 'limit' };
  var pkg = pkg_();
  var lang = langHint && langHint !== 'auto' ? langHint : detectLang_(text, 'en');
  log_(session, 'gość', text, lang);
  hist.push({ role: 'user', parts: [{ text: text }] });
  if (cache.get('takeover:' + session)) { cache.put(hk, JSON.stringify(hist), 21600); return { paused: true, lang: lang }; }
  var sys = businessPrompt_(pkg) + '\nJĘZYK ROZMÓWCY: ' + (LANG_NAMES[lang] || lang) + ' — odpowiadaj w tym języku.';
  var reply = gemini_(sys, hist.slice(-HISTORY));
  var guarded = false;
  for (var i = 0; i < FORBIDDEN_OUT.length; i++) if (FORBIDDEN_OUT[i].test(reply)) { reply = tpl_(T.refuse, lang, pkg.owner.name); guarded = true; break; }
  if (!guarded && COMMIT_OUT.test(reply)) { reply = tpl_(T.refuse, lang, pkg.owner.name); guarded = true; }
  var first = hist.filter(function (h) { return h.role === 'model'; }).length === 0;
  if (first && !/\bAI\b|\bKI\b|\bIA\b|ИИ|ШІ|人工智能|AI数字|الذكاء الاصطناعي|yapay zek/i.test(reply)) reply = tpl_(T.disclose, lang, pkg.owner.name) + reply;
  hist.push({ role: 'model', parts: [{ text: reply }] });
  cache.put(hk, JSON.stringify(hist.slice(-HISTORY * 2)), 21600);
  log_(session, 'ALTER', reply, lang);
  return { reply: reply, lang: lang, guarded: guarded };
}

/** Zostawienie kontaktu — tylko ze zgodą rozmówcy. Raport po polsku do właściciela. */
function lead(session, data, k) {
  data = data || {};
  if (!linkState_(pkg_(), k || data.k).ok) return { error: 'link' };
  if (data.consent !== true) return { error: 'consent' };
  var email = String(data.email || '').trim().slice(0, 120);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { error: 'email' };
  var row = [new Date(), session, data.lang || '', String(data.name || '').slice(0, 120), String(data.company || '').slice(0, 160), email, String(data.phone || '').slice(0, 40), String(data.need || '').slice(0, 2000), 'tak'];
  sheet_('Leady', ['czas', 'sesja', 'język', 'imię i nazwisko', 'firma', 'e-mail', 'telefon', 'potrzeba', 'zgoda']).appendRow(row);
  report_(session, data);
  return { ok: true };
}

function transcript_(session) {
  var hist = JSON.parse(CacheService.getScriptCache().get('h:' + session) || '[]');
  return hist.map(function (h) { return (h.role === 'user' ? 'GOŚĆ: ' : 'ALTER: ') + h.parts[0].text; }).join('\n');
}

function report_(session, data) {
  var owner = prop_('OWNER_EMAIL'); if (!owner) return;
  var tr = transcript_(session), summary = '';
  try { summary = gemini_('Streszczasz rozmowy handlowe po polsku: kto, firma, kraj, potrzeba, skala, termin, temperatura leada (zimny/ciepły/gorący), następny krok. Max 8 punktów.', [{ role: 'user', parts: [{ text: tr || ('Dane: ' + JSON.stringify(data)) }] }], 500); } catch (e) { summary = '(streszczenie niedostępne: ' + e.message + ')'; }
  var url = ScriptApp.getService().getUrl();
  var body = 'Nowy kontakt z wizytówki AI\n\n' + summary + '\n\nKONTAKT: ' + (data.name || '') + ', ' + (data.company || '') + ', ' + data.email + ', ' + (data.phone || '') + '\nJĘZYK: ' + (data.lang || '') + '\n\nPRZEJMIJ ROZMOWĘ: ' + url + '?admin=' + prop_('ADMIN_TOKEN') + '&s=' + session + '\n\nPEŁNA ROZMOWA:\n' + tr;
  MailApp.sendEmail(owner, 'ALTER Wizytówka: nowy kontakt — ' + (data.company || data.name || data.email), body);
}

/** Wolne terminy w kalendarzu właściciela (najbliższe 5 dni roboczych). */
function slots() {
  var pkg = pkg_(); if (!pkg.booking || !pkg.booking.enabled) return [];
  var cal = CalendarApp.getDefaultCalendar(), out = [], d = new Date(), minutes = pkg.booking.minutes || 30;
  for (var day = 1; day <= 9 && out.length < 12; day++) {
    var x = new Date(d.getTime() + day * 86400000);
    var dow = Number(Utilities.formatDate(x, 'Europe/Warsaw', 'u')); if (dow > 5) continue;
    for (var h = 9; h < 17 && out.length < 12; h++) {
      var iso = Utilities.formatDate(x, 'Europe/Warsaw', "yyyy-MM-dd'T'") + (h < 10 ? '0' : '') + h + ':00:00';
      var start = new Date(Utilities.formatDate(x, 'Europe/Warsaw', 'yyyy/MM/dd') + ' ' + h + ':00:00 ' + tz_(x));
      var end = new Date(start.getTime() + minutes * 60000);
      if (cal.getEvents(start, end).length === 0) out.push({ start: start.toISOString(), label: iso.replace('T', ' ').slice(0, 16) + ' (PL)' });
    }
  }
  return out;
}
function tz_(x) { return Utilities.formatDate(x, 'Europe/Warsaw', 'Z'); }

/** Wstępna rezerwacja: wydarzenie DO POTWIERDZENIA, bez zaproszeń. Właściciel potwierdza sam. */
function book(session, startIso, data, k) {
  data = data || {};
  if (!linkState_(pkg_(), k || data.k).ok) return { error: 'link' };
  if (data.consent !== true) return { error: 'consent' };
  var pkg = pkg_(), start = new Date(startIso); if (isNaN(start.getTime())) return { error: 'date' };
  var end = new Date(start.getTime() + (pkg.booking.minutes || 30) * 60000), cal = CalendarApp.getDefaultCalendar();
  if (cal.getEvents(start, end).length) return { error: 'busy' };
  var ev = cal.createEvent('[DO POTWIERDZENIA] ALTER: ' + (data.company || data.name || 'nowy kontakt'), start, end, { description: 'Rezerwacja z wizytówki AI (bez zaproszeń).\nKontakt: ' + (data.name || '') + ', ' + (data.email || '') + ', ' + (data.phone || '') + '\nSesja: ' + session + '\n\n' + transcript_(session) });
  lead(session, data, k || data.k);
  return { ok: true, id: ev.getId() };
}

/** Przejęcie: strona gościa co kilka sekund pyta o wiadomości od właściciela. */
function poll(session, since) {
  var sh = SpreadsheetApp.getActive().getSheetByName('Przejęcie'); if (!sh) return { msgs: [], live: false };
  var rows = sh.getDataRange().getValues().slice(1).filter(function (r) { return r[1] === session && new Date(r[0]).getTime() > Number(since || 0); });
  return { msgs: rows.map(function (r) { return { t: new Date(r[0]).getTime(), text: r[3] || r[2] }; }), live: !!CacheService.getScriptCache().get('takeover:' + session) };
}

/** Panel właściciela: pisze po polsku, gość dostaje tłumaczenie na swój język. */
function ownerSay(token, session, text, lang) {
  if (!adminOk_(token)) return { error: 'auth' };
  var cache = CacheService.getScriptCache(); cache.put('takeover:' + session, '1', 1800);
  var translated = text;
  if (lang && lang !== 'pl') { try { translated = gemini_('Przetłumacz wiadomość właściciela firmy na język: ' + (LANG_NAMES[lang] || lang) + '. Zwróć tylko tłumaczenie.', [{ role: 'user', parts: [{ text: text }] }], 400); } catch (e) { translated = text; } }
  sheet_('Przejęcie', ['czas', 'sesja', 'oryginał', 'do gościa']).appendRow([new Date(), session, text, translated]);
  var hist = JSON.parse(cache.get('h:' + session) || '[]'); hist.push({ role: 'model', parts: [{ text: '[' + pkg_().owner.name + '] ' + translated }] }); cache.put('h:' + session, JSON.stringify(hist), 21600);
  return { ok: true, translated: translated };
}
function ownerRelease(token, session) { if (!adminOk_(token)) return { error: 'auth' }; CacheService.getScriptCache().remove('takeover:' + session); return { ok: true }; }
function ownerView(token, session) {
  if (!adminOk_(token)) return { error: 'auth' };
  return { transcript: transcript_(session), live: !!CacheService.getScriptCache().get('takeover:' + session) };
}

/** Jednorazowa konfiguracja (uruchamia właściciel w edytorze skryptu). */
function setup() {
  var p = PropertiesService.getScriptProperties();
  if (!p.getProperty('ADMIN_TOKEN')) p.setProperty('ADMIN_TOKEN', Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, ''));
  if (!p.getProperty('OWNER_EMAIL')) p.setProperty('OWNER_EMAIL', Session.getEffectiveUser().getEmail());
  sheet_('Pakiet', ['wklej tutaj (A1) pakiet z aplikacji ALTER → Wizytówka → Eksport']);
  sheet_('Leady', ['czas', 'sesja', 'język', 'imię i nazwisko', 'firma', 'e-mail', 'telefon', 'potrzeba', 'zgoda']);
  sheet_('Rozmowy', ['czas', 'sesja', 'kto', 'język', 'treść']);
  sheet_('Przejęcie', ['czas', 'sesja', 'oryginał', 'do gościa']);
  return 'OK — ustaw GEMINI_KEY we Właściwościach skryptu i wklej pakiet do arkusza „Pakiet” (A1).';
}
