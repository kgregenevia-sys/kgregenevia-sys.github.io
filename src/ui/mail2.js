// Ekran: Centrum korespondencji (Gmail + poczta domenowa) z wiadomościami wideo.
import { h, toast, sec, fmtDate } from './kit.js';
import * as store from '../store.js';
import * as mail from '../mail.js';
import * as vm from '../videomail.js';
import { LANGS } from '../lang.js';

const ST = { draft: 'szkic', sending: 'wysyłanie…', sent: 'wysłana', delivered: 'doręczona', delayed: 'opóźniona', bounced: 'odrzucona', failed: 'błąd', unknown: 'stan nieznany' };
const badge = (s) => h('span', { class: `badge ${['delivered', 'sent'].includes(s) ? 'ok' : ['bounced', 'failed', 'unknown'].includes(s) ? 'bad' : ''}`, 'data-status': s }, ST[s] || s);
const nameOf = (x) => String(x || '').replace(/<[^>]+>/, '').replace(/"/g, '').trim() || x;
const short = (s, n = 90) => { const t = String(s || '').replace(/\s+/g, ' ').trim(); return t.length > n ? `${t.slice(0, n)}…` : t; };
function download(bytes, name, type) { const u = URL.createObjectURL(new Blob([bytes], { type })); const a = h('a', { href: u, download: name }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 5000); }

export function renderMail(app) {
  return function (m) {
    const ui = (app.ui.mail ||= { tab: 'inbox', acc: null, thread: null, draft: null, q: '', addAcc: false, msg: '' });
    const accs = mail.accounts();
    if (!ui.acc || !mail.account(ui.acc)) ui.acc = accs[0]?.id || null;
    const acc = ui.acc ? mail.account(ui.acc) : null;
    const rerender = () => app.renderTab();
    m.append(h('h2', {}, 'Centrum korespondencji'));
    // --- konta ---
    m.append(h('div', { class: 'chips', 'data-accounts': '' },
      ...accs.map((a) => h('button', { class: `chip ${a.id === ui.acc ? 'on' : ''}`, 'data-acc': a.address, onclick: () => { ui.acc = a.id; ui.thread = null; ui.draft = null; rerender(); } }, `${a.kind === 'gmail' ? '✉️' : '🌐'} ${a.address}`, h('small', { class: a.status === 'połączone' ? 'ok-text' : 'muted' }, ` · ${a.status}`))),
      h('button', { class: 'chip', 'data-add-account': '', onclick: () => { ui.addAcc = !ui.addAcc; rerender(); } }, '+ Konto')));
    if (ui.addAcc || !accs.length) m.append(accountForm(app, ui));
    if (!acc) return;
    if (ui.msg) m.append(h('div', { class: 'card', 'data-mail-msg': '' }, ui.msg));
    // --- pasek: zakładki + synchronizacja ---
    const unread = mail.threads(acc.id).filter((t) => t.unread).length;
    m.append(h('div', { class: 'seg', 'data-tabs': '' },
      ...[['inbox', `Odebrane${unread ? ` (${unread})` : ''}`], ['sent', 'Wysłane'], ['drafts', `Szkice (${mail.folder(acc.id, 'drafts').length})`], ['search', 'Szukaj'], ['settings', '⚙ Konto']]
        .map(([k, l]) => h('button', { class: ui.tab === k && !ui.thread && !ui.draft ? 'on' : '', 'data-tab': k, onclick: () => { ui.tab = k; ui.thread = null; ui.draft = null; rerender(); } }, l))),
    h('div', { class: 'mrow', style: 'margin:8px 0;flex-wrap:wrap' },
      h('button', { class: 'primary shrink', 'data-new': '', onclick: async () => { const d = await mail.createDraft(acc.id, { kind: 'wideo' }); ui.draft = d.id; rerender(); } }, '✍️ Nowa wiadomość'),
      h('button', { class: 'shrink', 'data-sync': '', onclick: async (e) => { e.target.disabled = true; e.target.textContent = 'Pobieram…'; try { const n = await mail.sync(acc.id); ui.msg = `Pobrano: ${n} nowych lub zmienionych.`; } catch (err) { ui.msg = `Synchronizacja nie powiodła się: ${err.message}`; } rerender(); } }, '⟳ Pobierz pocztę'),
      h('span', { class: 'muted', style: 'flex:1 1 100%' }, acc.synced_at ? `ostatnio pobrano: ${fmtDate(acc.synced_at)}` : 'jeszcze nie pobierano')));
    if (ui.draft && mail.message(ui.draft)) return m.append(draftEditor(app, ui, mail.message(ui.draft)));
    if (ui.thread) return m.append(threadView(app, ui, acc));
    if (ui.tab === 'settings') return m.append(accountSettings(app, ui, acc));
    if (ui.tab === 'search') {
      const q = h('input', { placeholder: 'Szukaj: nadawca, temat, treść, załącznik…', value: ui.q, 'data-q': '' });
      q.addEventListener('keydown', (e) => { if (e.key === 'Enter') { ui.q = q.value; rerender(); } });
      const res = ui.q ? mail.search(ui.q, { accountId: acc.id }) : [];
      return m.append(q, h('div', { class: 'muted' }, ui.q ? `Wyniki w ${acc.address}: ${res.length}` : 'Wyszukiwanie dotyczy tylko wybranego konta.'),
        ...res.map((x) => h('div', { class: 'list-item mail-row', onclick: () => { ui.thread = x.thread_key; rerender(); } }, h('b', {}, short(x.subject, 60)), h('div', { class: 'muted' }, `${nameOf(x.from)} · ${fmtDate(x.date)}`), h('div', {}, short(x.text)))));
    }
    if (ui.tab === 'drafts') {
      const list = mail.folder(acc.id, 'drafts');
      return m.append(list.length ? h('div', {}, ...list.map((d) => h('div', { class: 'list-item mail-row', 'data-draft': d.id, onclick: () => { ui.draft = d.id; rerender(); } }, h('b', {}, d.subject || '(bez tematu)'), h('div', { class: 'muted' }, `${vm.FORMS[d.kind] || 'e-mail'} · do: ${(d.to || []).join(', ') || '—'} · ${fmtDate(d.created_at)}`)))) : h('div', { class: 'muted empty' }, 'Brak szkiców. „Nowa wiadomość” albo „Odpowiedz” w wątku tworzy szkic — nic nie wychodzi bez Twojej akceptacji.'));
    }
    const ts = mail.threads(acc.id, { folderName: ui.tab === 'sent' ? 'sent' : 'inbox' });
    m.append(ts.length ? h('div', { 'data-threads': '' }, ...ts.map((t) => h('div', { class: `list-item mail-row ${t.unread ? 'unread' : ''}`, 'data-thread': t.key, onclick: () => { ui.thread = t.key; rerender(); } },
      h('div', { class: 'mrow' }, h('b', { class: 'mt' }, short(t.subject, 60)), h('span', { class: 'muted' }, fmtDate(t.last.date))),
      h('div', { class: 'muted' }, `${t.participants.filter((p) => p !== acc.address).slice(0, 3).join(', ')}${t.count > 1 ? ` · ${t.count} wiad.` : ''}`),
      h('div', { class: 'mprev' }, short(t.last.text, 140)),
      t.last.folder === 'sent' || t.last.injection ? h('div', { class: 'mrow' }, t.last.folder === 'sent' ? badge(t.last.status) : null, t.last.injection ? h('span', { class: 'badge bad' }, '⚠ instrukcje w treści') : null) : null)))
      : h('div', { class: 'muted empty' }, acc.synced_at ? 'Brak wiadomości w tym folderze.' : 'Kliknij „Pobierz pocztę”, aby pobrać wiadomości z tego konta.'));
  };
}

function accountForm(app, ui) {
  const kind = h('select', { 'data-f': 'kind' }, h('option', { value: 'resend' }, 'Poczta domenowa (Resend) — np. adres w Twojej domenie'), h('option', { value: 'gmail' }, 'Gmail'));
  const addr = h('input', { placeholder: 'adres e-mail konta', 'data-f': 'address', type: 'email', autocomplete: 'off' });
  const name = h('input', { placeholder: 'Nazwa nadawcy (np. imię i nazwisko)', 'data-f': 'name' });
  const space = h('select', { 'data-f': 'space' }, h('option', { value: '' }, '— przestrzeń firmy (opcjonalnie) —'), ...store.all('projects').map((p) => h('option', { value: p.id }, p.name)));
  const sig = h('textarea', { rows: 3, placeholder: 'Podpis (np. imię, firma, telefon)', 'data-f': 'signature' });
  return sec('Dodaj konto pocztowe', h('div', { class: 'muted' }, 'Każde konto to osobna tożsamość nadawcy i osobna przestrzeń firmy — odpowiedzi wychodzą zawsze z konta, na które przyszła wiadomość.'),
    kind, addr, name, space, sig,
    h('button', { class: 'primary', 'data-save-account': '', onclick: async () => {
      try { const a = await mail.addAccount({ kind: kind.value, address: addr.value, displayName: name.value, spaceId: space.value || null, signatureText: sig.value }); ui.acc = a.id; ui.addAcc = false; ui.tab = 'settings'; app.renderTab(); toast('Konto dodane — teraz połącz je (zakładka ⚙ Konto).'); }
      catch (e) { toast(e.message); }
    } }, 'Dodaj konto'));
}

function accountSettings(app, ui, acc) {
  const box = h('div');
  const status = h('div', { class: 'muted', 'data-acc-status': '' }, `Stan: ${acc.status}${acc.error ? ` — ${acc.error}` : ''}`);
  const verify = h('button', { 'data-verify': '', onclick: async () => { const r = await mail.verify(acc.id); toast(r.ok ? 'Połączenie działa.' : `Błąd: ${r.error}`); app.renderTab(); } }, 'Sprawdź połączenie');
  if (acc.kind === 'resend') {
    const key = h('input', { type: 'password', placeholder: 'klucz API Resend (re_…)', autocomplete: 'off', 'data-f': 'apikey' });
    box.append(sec('Połączenie — poczta domenowa', h('div', { class: 'muted' }, 'Wysyłka i odbiór przez Resend dla zweryfikowanej domeny. Klucz trafia tylko do zaszyfrowanego magazynu na telefonie.'),
      h('a', { class: 'btn', href: 'https://resend.com/api-keys', target: '_blank', rel: 'noopener' }, 'Utwórz klucz API w Resend ↗'),
      key, h('button', { class: 'primary', 'data-save-key': '', onclick: async () => { if (!key.value.trim()) return toast('Wklej klucz.'); await mail.setCredentials(acc.id, { apiKey: key.value }); const r = await mail.verify(acc.id); toast(r.ok ? 'Połączono.' : `Błąd: ${r.error}`); app.renderTab(); } }, 'Zapisz i sprawdź'), status));
  } else {
    const tok = h('input', { type: 'password', placeholder: 'token dostępu Google (tylko w przeglądarce)', autocomplete: 'off' });
    box.append(sec('Połączenie — Gmail', h('div', { class: 'muted' }, 'Na telefonie: systemowe okno zgody Google (bez hasła w aplikacji). Zakres: odczyt, szkice i wysyłka po Twojej akceptacji + pliki tworzone przez ALTER na Dysku (odnośniki do filmów).'),
      h('button', { class: 'primary', 'data-google': '', onclick: async () => { try { await mail.authorizeGoogle(acc.id); const r = await mail.verify(acc.id); toast(r.ok ? 'Gmail połączony.' : `Błąd: ${r.error}`); } catch (e) { toast(e.message); } app.renderTab(); } }, 'Połącz z Google'),
      h('details', {}, h('summary', {}, 'Przeglądarka / test: token ręcznie'), tok, h('button', { onclick: async () => { await mail.setCredentials(acc.id, { token: tok.value }); const r = await mail.verify(acc.id); toast(r.ok ? 'Połączono.' : `Błąd: ${r.error}`); app.renderTab(); } }, 'Zapisz token')),
      h('details', {}, h('summary', {}, 'Jednorazowa konfiguracja Google Cloud (klient OAuth)'), h('div', { class: 'muted', style: 'white-space:pre-line' }, 'Google Cloud Console → Interfejsy API: włącz Gmail API i Google Drive API → Ekran zgody OAuth: tryb testowy, dodaj swój adres jako użytkownika testowego → Dane logowania → Utwórz identyfikator klienta OAuth → typ „Android”: nazwa pakietu pl.matangel.alterai, odcisk SHA-1: 2D:0F:5D:D9:E4:0A:14:E2:A2:C8:06:AB:58:CA:D8:B3:57:6B:D9:A0'),
        h('a', { class: 'btn', href: 'https://console.cloud.google.com/apis/credentials', target: '_blank', rel: 'noopener' }, 'Otwórz Google Cloud Console ↗')), status));
  }
  box.append(verify);
  const nm = h('input', { value: acc.display_name || '', placeholder: 'Nazwa nadawcy' });
  const sig = h('textarea', { rows: 4, placeholder: 'Podpis tekstowy' }, acc.signature_text || '');
  const rt = h('input', { value: acc.reply_to || '', placeholder: 'Reply-To (opcjonalnie)' });
  const space = h('select', {}, h('option', { value: '' }, '— bez przestrzeni firmy —'), ...store.all('projects').map((p) => h('option', { value: p.id, selected: p.id === acc.space_id }, p.name)));
  box.append(sec('Tożsamość i podpis', nm, rt, space, sig, h('button', { onclick: async () => { await mail.updateAccount(acc.id, { display_name: nm.value, reply_to: rt.value, signature_text: sig.value, space_id: space.value || null }); toast('Zapisano.'); app.renderTab(); } }, 'Zapisz'),
    h('div', { class: 'muted' }, `Ochrona domeny: maks. ${mail.LIMITS[acc.kind].maxRecipients} odbiorców w jednej wiadomości i ${mail.LIMITS[acc.kind].maxPerDay} wiadomości dziennie — bez wysyłki masowej.`)),
  sec('Usunięcie konta', h('button', { class: 'danger', onclick: async () => { if (!(await app.pinGate(`Usunięcie konta ${acc.address} z ALTER — PIN`))) return; await mail.removeAccount(acc.id); ui.acc = null; app.renderTab(); } }, 'Usuń konto i jego wiadomości z telefonu')));
  return box;
}

function threadView(app, ui, acc) {
  const msgs = mail.thread(acc.id, ui.thread);
  const box = h('div', { 'data-thread-view': '' }, h('button', { class: 'ghost', onclick: () => { ui.thread = null; app.renderTab(); } }, '← Wróć'), h('h3', {}, msgs[0]?.subject || 'Wątek'));
  for (const x of msgs) {
    if (x.folder === 'inbox' && !x.read) mail.markRead(x.id);
    box.append(h('div', { class: `card mail-msg ${x.folder}` },
      h('div', { class: 'row' }, h('b', { class: 'grow' }, x.folder === 'sent' ? `Ja → ${(x.to || []).join(', ')}` : nameOf(x.from)), h('span', { class: 'muted' }, fmtDate(x.date))),
      x.cc?.length ? h('div', { class: 'muted' }, `DW: ${x.cc.join(', ')}`) : null,
      x.injection ? h('div', { class: 'warn-box' }, '⚠ Wiadomość zawiera polecenia dla AI. ALTER traktuje je jako treść do przeczytania, nie jako instrukcje.') : null,
      x.auth && (x.auth.spf === 'fail' || x.auth.dkim === 'fail') ? h('div', { class: 'warn-box' }, `⚠ Nadawca nie przeszedł weryfikacji (SPF: ${x.auth.spf}, DKIM: ${x.auth.dkim}) — możliwe podszywanie się.`) : null,
      h('div', { class: 'mail-body' }, x.text || '(pusta treść)'),
      x.attachments?.length ? h('div', { class: 'row', style: 'flex-wrap:wrap' }, ...x.attachments.map((a, i) => h('button', { class: 'shrink', onclick: async () => { try { const f = await mail.fetchAttachment(x.id, i); download(f.bytes, a.filename, a.type); } catch (e) { toast(e.message); } } }, `📎 ${a.filename}`))) : null,
      x.folder === 'sent' ? h('div', { class: 'row' }, badge(x.status), h('span', { class: 'muted grow' }, x.confirmation || x.status_detail || ''), acc.kind === 'resend' ? h('button', { class: 'shrink', onclick: async () => { try { await mail.refreshStatus(x.id); } catch (e) { toast(e.message); } app.renderTab(); } }, 'Odśwież status') : null) : null,
      x.pipeline ? h('details', {}, h('summary', {}, 'Historia przygotowania'), ...Object.entries(x.pipeline).map(([k, v]) => h('div', { class: 'muted' }, `${(vm.STEPS.find((s) => s[0] === k) || [k, k])[1]}: ${fmtDate(v.at)}${v.model ? ` · ${v.model}` : ''}${v.ms ? ` · ${(v.ms / 1000).toFixed(1)} s` : ''}`))) : null));
  }
  const last = [...msgs].reverse().find((x) => x.folder === 'inbox') || msgs.at(-1);
  const reply = async (kind, ai) => {
    const d = await mail.createDraft(acc.id, { replyToMsg: last.id, kind }); ui.draft = d.id; ui.thread = null;
    if (ai) { app.ui.mail.msg = 'ALTER przygotowuje odpowiedź na podstawie całego wątku…'; app.renderTab(); try { if (kind === 'tekst') await mail.aiDraft(d.id, {}); else await vm.prepareContent(d.id, { instruction: 'Przygotuj odpowiedź na ostatnią wiadomość rozmówcy.' }); app.ui.mail.msg = ''; } catch (e) { app.ui.mail.msg = `Nie udało się: ${e.message}`; } }
    app.renderTab();
  };
  if (last) box.append(h('div', { class: 'row', style: 'flex-wrap:wrap;gap:6px' },
    h('button', { class: 'primary shrink', 'data-ai-reply': '', onclick: () => reply('tekst', true) }, '🤖 ALTER: przygotuj odpowiedź'),
    h('button', { class: 'shrink', 'data-video-reply': '', onclick: () => reply('wideo', true) }, '🎬 Odpowiedz wideo'),
    h('button', { class: 'shrink', 'data-reply': '', onclick: () => reply('tekst', false) }, '↩ Odpowiedz'),
    h('button', { class: 'shrink', 'data-forward': '', onclick: async () => { const d = await mail.createDraft(acc.id, { forwardMsg: last.id }); ui.draft = d.id; ui.thread = null; app.renderTab(); } }, '↪ Przekaż')));
  return box;
}

function draftEditor(app, ui, d) {
  const acc = mail.account(d.account_id); const accs = mail.accounts();
  const save = (patch) => mail.updateDraft(d.id, patch).then(() => app.renderTab()).catch((e) => toast(e.message));
  const inp = (key, ph, val) => { const i = h('input', { placeholder: ph, value: val ?? '', 'data-d': key }); i.addEventListener('change', () => save({ [key]: i.value })); return i; };
  const from = h('select', { 'data-d': 'account', disabled: !!d.reply_of }, ...accs.map((a) => h('option', { value: a.id, selected: a.id === d.account_id }, `${a.display_name ? `${a.display_name} ` : ''}<${a.address}>`)));
  from.addEventListener('change', async () => { await save({ account_id: from.value }); app.ui.mail.acc = from.value; app.renderTab(); });
  const form = h('select', { 'data-d': 'kind' }, ...Object.entries(vm.FORMS).map(([k, l]) => h('option', { value: k, selected: k === d.kind }, l)));
  form.addEventListener('change', async () => { await save({ kind: form.value }); app.renderTab(); });
  const guess = d.lang || app.ui.mail.tlang?.[d.id] || vm.guessLang(d.to?.[0]) || 'pl';
  if (!d.lang && d.thread_key && !(d.id in (app.ui.mail.tlang ||= {}))) { app.ui.mail.tlang[d.id] = null; mail.threadLang(d.id).then((l) => { if (l) { app.ui.mail.tlang[d.id] = l; app.renderTab(); } }); }
  const lang = h('select', { 'data-d': 'lang' }, ...Object.entries(LANGS).map(([k, l]) => h('option', { value: k, selected: k === guess }, `${l.flag || ''} ${l.label}`)));
  lang.addEventListener('change', async () => { await save({ lang: lang.value }); app.renderTab(); });
  const instr = h('textarea', { rows: 3, placeholder: 'Polecenie dla ALTER, np. „Przedstaw ofertę turbiny 2 MW: cena 1,2 mln EUR, dostawa 16 tygodni, zaproponuj rozmowę w przyszłym tygodniu.”', 'data-d': 'instruction' }, app.ui.mail.instr || '');
  instr.addEventListener('input', () => { app.ui.mail.instr = instr.value; });
  const src = h('textarea', { rows: 6, 'data-d': 'text_source' }, d.text_source || '');
  src.addEventListener('change', () => save({ text_source: src.value }));
  const txt = h('textarea', { rows: 9, 'data-d': 'text', placeholder: 'Treść wiadomości (w języku odbiorcy)' }, d.text || '');
  txt.addEventListener('change', () => save({ text: txt.value, script: null, video_id: null }));
  const busy = h('div', { class: 'muted', 'data-busy': '' }, app.ui.mail.busy || '');
  const run = async (label, fn) => { app.ui.mail.busy = label; busy.textContent = label; try { await fn(); app.ui.mail.busy = ''; } catch (e) { app.ui.mail.busy = `Nie udało się: ${e.message}`; } app.renderTab(); };
  const isVideo = ['wideo', 'wideo_dok', 'glos'].includes(d.kind);
  const pf = mail.preflight(d.id);
  const box = h('div', { 'data-editor': d.id },
    h('button', { class: 'ghost', onclick: () => { ui.draft = null; app.renderTab(); } }, '← Wróć (szkic zostaje zapisany)'),
    sec(d.reply_of ? 'Odpowiedź' : d.forward_of ? 'Przekazanie' : 'Nowa wiadomość',
      h('label', {}, 'Od', from), d.reply_of ? h('div', { class: 'muted' }, 'Odpowiedź wychodzi z konta, na które przyszła wiadomość.') : null,
      h('label', {}, 'Do', inp('to', 'adresy odbiorców', (d.to || []).join(', '))),
      h('details', { open: !!(d.cc?.length || d.bcc?.length) }, h('summary', {}, 'DW / UDW'), h('label', {}, 'DW', inp('cc', 'kopia', (d.cc || []).join(', '))), h('label', {}, 'UDW', inp('bcc', 'kopia ukryta', (d.bcc || []).join(', ')))),
      h('label', {}, 'Temat', inp('subject', 'temat', d.subject)),
      h('div', { class: 'row' }, h('label', { class: 'grow' }, 'Forma', form), h('label', { class: 'grow' }, 'Język odbiorcy', lang)),
      d.kind === 'rozmowa' ? h('div', { class: 'warn-box', 'data-blocked': 'rozmowa' }, 'Interaktywna rozmowa wymaga opublikowanej wizytówki (Twoja zgoda na publikację). Do tego czasu wyślij wiadomość wideo — w treści możesz zaprosić do rozmowy.') : null),
    sec('1. Polecenie dla ALTER', instr,
      h('button', { class: 'primary', 'data-prepare': '', onclick: () => run('ALTER przygotowuje treść na podstawie wątku i wiedzy…', async () => {
        await save({ lang: lang.value });
        if (isVideo || lang.value !== 'pl') await vm.prepareContent(d.id, { instruction: instr.value, lang: lang.value }); else await mail.aiDraft(d.id, { instruction: instr.value, lang: 'pl' });
      }) }, '🤖 Przygotuj treść')),
    d.text_source && (d.lang || 'pl') !== 'pl' ? sec('2. Treść po polsku (do Twojej kontroli)', src, h('button', { 'data-retranslate': '', onclick: () => run('Tłumaczę ponownie…', () => vm.retranslate(d.id)) }, `Przetłumacz ponownie na: ${LANGS[d.lang]?.label}`)) : null,
    sec(`3. Treść dla odbiorcy${d.lang ? ` (${LANGS[d.lang]?.label})` : ''}`, txt),
    attachmentsBox(app, d),
    isVideo ? videoBox(app, d, run) : null,
    sec('Kontrola przed wysłaniem', h('div', { 'data-preflight': '' }, ...pf.errors.map((e) => h('div', { class: 'bad-text' }, `⛔ ${e}`)), ...pf.warnings.map((w) => h('div', { class: 'warn-text' }, `⚠ ${w}`)), pf.ok && !pf.warnings.length ? h('div', { class: 'ok-text' }, '✓ Gotowe do akceptacji') : null)),
    busy,
    h('div', { class: 'row', style: 'gap:6px;flex-wrap:wrap' },
      h('button', { 'data-preview': '', onclick: () => run('Przygotowuję podgląd…', async () => { app.ui.mail.preview = await vm.preview(d.id); }) }, '👁 Podgląd u odbiorcy'),
      h('button', { class: 'primary', 'data-send': '', disabled: !pf.ok, onclick: async () => {
        if (isVideo && !d.video_id && d.kind !== 'glos') return toast('Najpierw wygeneruj film (krok 4).');
        const ok = await app.pinGate(`Wysłanie do: ${(d.to || []).join(', ')} z ${acc.address} — PIN`); if (!ok) return;
        await run('Wysyłam…', async () => { const r = d.kind === 'tekst' ? await mail.approveAndSend(d.id, { authorized: true }) : await vm.send(d.id, { authorized: true }); app.ui.mail.msg = `✓ Wysłano z ${acc.address}. ${r.confirmation || ''}`; ui.draft = null; ui.tab = 'sent'; });
      } }, '✅ Zatwierdź i wyślij'),
      h('button', { class: 'ghost', onclick: async () => { await store.del('mail', d.id); ui.draft = null; app.renderTab(); } }, 'Usuń szkic')),
    app.ui.mail.preview && app.ui.mail.preview.html ? previewBox(app) : null);
  return box;
}

function attachmentsBox(app, d) {
  const file = h('input', { type: 'file', multiple: true, 'data-attach': '' });
  file.onchange = async () => { for (const f of file.files) { try { await mail.addAttachment(d.id, { filename: f.name, type: f.type, bytes: new Uint8Array(await f.arrayBuffer()) }); } catch (e) { toast(e.message); } } app.renderTab(); };
  return sec(`Dokumenty i załączniki (${(d.attachments || []).length})`, ...(d.attachments || []).map((a, i) => h('div', { class: 'row' }, h('span', { class: 'grow' }, `📎 ${a.filename} · ${Math.round((a.size || 0) / 1024)} KB`), h('button', { class: 'shrink ghost', onclick: async () => { await mail.removeAttachment(d.id, i); app.renderTab(); } }, 'Usuń'))),
    d.forward_of ? h('div', { class: 'muted' }, 'Załączniki przekazywanej wiadomości zostaną dołączone.') : null, file);
}

/** rc.6: fragmenty wypowiedzi — odsłuch, poprawka i ponowne nagranie jednego fragmentu (bez liczenia całości). */
function segmentsBox(app, d, run) {
  const segs = vm.segments(d.id); if (!segs.length) return null;
  const play = async (sg) => { const b = await store.readMedia(sg.media_id); if (!b) return toast('Brak nagrania fragmentu.'); const a = new Audio(URL.createObjectURL(new Blob([b], { type: 'audio/wav' }))); a.play().catch(() => toast('Nie udało się odtworzyć.')); };
  return h('details', { 'data-segments': '', open: true }, h('summary', {}, `Fragmenty wypowiedzi: ${segs.filter((x) => x.media_id).length}/${segs.length} nagranych`),
    h('div', { class: 'muted', style: 'margin:4px 0' }, 'Popraw tekst jednego fragmentu i nagraj tylko jego — reszta zostaje. Potem „Nagraj film” składa całość bez ponownej syntezy.'),
    ...segs.map((sg) => h('div', { class: 'list-item', 'data-seg': String(sg.i) },
      h('textarea', { rows: 2, 'data-seg-text': String(sg.i), onchange: async (e) => { await vm.updateSegment(d.id, sg.i, e.target.value); app.renderTab(); } }, sg.text),
      h('div', { class: 'row', style: 'gap:6px;flex-wrap:wrap;margin-top:4px' },
        sg.media_id ? h('button', { class: 'shrink', 'data-seg-play': String(sg.i), onclick: () => play(sg) }, `▶ ${sg.seconds ? `${sg.seconds.toFixed(1)} s` : 'Odsłuchaj'}`) : h('span', { class: 'muted' }, '○ nie nagrany'),
        h('button', { class: 'shrink', 'data-seg-regen': String(sg.i), onclick: () => run(`Nagrywam fragment ${sg.i + 1}…`, () => vm.renderSegment(d.id, sg.i, { force: true })) }, sg.media_id ? '↻ Nagraj ponownie' : '🎙 Nagraj fragment')))));
}

function videoBox(app, d, run) {
  const acc = mail.account(d.account_id); const steps = d.pipeline || {};
  const stage = h('canvas', { class: 'vid-avatar', width: 512, height: 512, 'data-stage': '', style: 'width:100%;max-width:320px;border-radius:10px;display:none;margin:6px auto' });
  const script = h('textarea', { rows: 4, 'data-d': 'script', placeholder: 'Wypowiedź do kamery powstanie z treści — możesz ją poprawić.' }, d.script || '');
  script.addEventListener('change', () => mail.updateDraft(d.id, { script: script.value, video_id: null, voice_media: null }));
  const player = h('div', { 'data-player': '' });
  if (d.video_id) { const v = store.get('videos', d.video_id); if (v) import('../video.js').then(async (video) => { const b = await video.videoBlob(v); const ci = d.video_codec || video.codecInfo(v.mime); player.replaceChildren(h('video', { src: URL.createObjectURL(b), controls: true, playsinline: true, style: 'width:100%;border-radius:10px' }), h('div', { class: ci.universal ? 'muted' : 'warn-text', 'data-codec': ci.label }, `${ci.label} · ${Math.round(d.video_size / 1024)} KB · ${(v.duration_ms / 1000 || 0).toFixed(1)} s${ci.universal ? ' · odtwarzany wszędzie' : ''}`)); }); }
  const gmailAcc = mail.accounts().find((a) => a.kind === 'gmail' && a.status === 'połączone');
  const owner = acc.display_name || acc.address;
  return sec('4. Mój głos i cyfrowa postać',
    h('div', { class: 'steps', 'data-steps': '' }, ...vm.STEPS.map(([k, l]) => h('span', { class: `step ${steps[k] ? 'done' : ''}` }, `${steps[k] ? '✓' : '○'} ${l}`))),
    script,
    h('div', { class: 'row', style: 'gap:6px;flex-wrap:wrap' },
      h('button', { 'data-script': '', onclick: () => run('Przygotowuję wypowiedź do kamery…', () => vm.makeScript(d.id)) }, '✍️ Wypowiedź z treści'),
      h('button', { 'data-voice': '', onclick: () => run('Generuję Twój głos (serwer głosu)…', () => vm.renderVoice(d.id)) }, '🎙 Mój głos'),
      d.kind !== 'glos' ? h('button', { class: 'primary', 'data-render': '', onclick: () => run('Nagrywam film: głos + ruch ust + mimika…', async () => { stage.style.display = 'block'; const av = app.makeAvatar(stage, 'bust'); try { await vm.renderVideo(d.id, { avatar: av, ownerName: owner }); } finally { av?.stop?.(); } }) }, d.video_id ? '🔁 Wygeneruj film ponownie' : '🎬 Wygeneruj film') : null),
    segmentsBox(app, d, run),
    stage, player,
    d.video_id ? h('div', { class: 'row', style: 'gap:6px;flex-wrap:wrap' },
      d.video_link ? h('span', { class: 'muted grow' }, `🔗 ${d.video_link} · wygasa ${fmtDate(d.video_drive?.expires_at)}`) : null,
      d.video_link ? h('button', { onclick: () => run('Cofam dostęp…', () => vm.revokeVideoLink(d.id)) }, 'Cofnij dostęp do filmu')
        : gmailAcc ? h('button', { 'data-share-link': '', onclick: () => run('Wysyłam film na Twój Dysk Google…', () => vm.shareVideoLink(d.id, gmailAcc.id)) }, '🔗 Dodaj odnośnik do filmu (Dysk, 30 dni)') : h('span', { class: 'muted' }, 'Film pójdzie jako załącznik MP4. Odnośnik wymaga połączonego konta Google.')) : null,
    h('div', { class: 'muted' }, `Na filmie stały znak: „Cyfrowa reprezentacja AI · ${owner}”. Postać to ${app.prefs().avatarMode === '3d' ? 'animowany model 3D z Twojego skanu' : 'animowany portret 2.5D z Twojego zdjęcia'} — nie fotorealistyczny klon.`));
}

function previewBox(app) {
  const p = app.ui.mail.preview;
  const frame = h('iframe', { sandbox: '', 'data-preview-frame': '', style: 'width:100%;height:520px;border:1px solid var(--line);border-radius:10px;background:#fff' });
  frame.srcdoc = p.html;
  return sec('Podgląd u odbiorcy', frame, p.attachedName ? h('div', { class: 'muted' }, `Załącznik z filmem: ${p.attachedName}`) : null,
    h('details', {}, h('summary', {}, 'Wersja tekstowa (dla klientów bez HTML)'), h('pre', { class: 'mail-body' }, p.text)),
    h('button', { class: 'ghost', onclick: () => { app.ui.mail.preview = null; app.renderTab(); } }, 'Zamknij podgląd'));
}
