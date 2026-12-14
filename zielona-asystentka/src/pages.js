// Strony publiczne: start, polityka prywatności, usuwanie danych, zapisy na warsztaty, konfiguracja startowa.
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export const CSS = `:root{--ink:#17301f;--leaf:#2f6b45;--sage:#9cc3a4;--mint:#e3efe4;--cream:#f7f4ec;--sun:#e0a93b;--line:#d6e2d6;--muted:#5d7464;--red:#b4432f}
*{box-sizing:border-box}html{-webkit-text-size-adjust:100%}body{margin:0;font:16px/1.5 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;color:var(--ink);background:var(--cream)}
a{color:var(--leaf)}h1,h2,h3{line-height:1.2;margin:.2em 0 .5em}h1{font-size:1.6rem}h2{font-size:1.25rem}
.wrap{max-width:720px;margin:0 auto;padding:20px 16px 48px}.card{background:#fff;border:1px solid var(--line);border-radius:16px;padding:18px;margin:14px 0}
.brand{display:flex;align-items:center;gap:10px;font-weight:700;color:var(--leaf)}.brand svg{width:30px;height:30px}
label{display:block;font-weight:600;margin:12px 0 4px}input,textarea,select{width:100%;padding:12px;border:1px solid var(--line);border-radius:10px;font:inherit;background:#fff}
button,.btn{display:inline-block;background:var(--leaf);color:#fff;border:0;border-radius:12px;padding:12px 18px;font:inherit;font-weight:600;text-decoration:none;cursor:pointer}
.muted{color:var(--muted);font-size:.92rem}.ok{color:var(--leaf)}.err{color:var(--red)}code{background:var(--mint);padding:2px 6px;border-radius:6px;word-break:break-all}
.check{display:flex;gap:10px;align-items:flex-start;font-weight:400}.check input{width:auto;margin-top:5px}`;

export const LEAF = `<svg viewBox="0 0 32 32" aria-hidden="true"><circle cx="16" cy="16" r="15" fill="#e3efe4"/><path d="M9 22c0-8 6-13 15-13-1 9-6 14-13 14l-2-1z" fill="#2f6b45"/><path d="M10 22c3-4 6-6 10-8" stroke="#e3efe4" stroke-width="1.4" fill="none"/></svg>`;

export function page(title, body, extraHead = '') {
  return new Response(`<!doctype html><html lang="pl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title><meta name="robots" content="noindex"><style>${CSS}</style>${extraHead}</head><body><div class="wrap"><div class="brand">${LEAF}<span>Zielona Asystentka AI</span></div>${body}</div></body></html>`, { headers: { 'content-type': 'text/html; charset=utf-8', 'x-frame-options': 'DENY', 'referrer-policy': 'no-referrer', 'x-content-type-options': 'nosniff' } });
}

export function homePage(c, host) {
  return page(c.assistant_name, `<div class="card"><h1>${esc(c.assistant_name)}</h1>
<p>To asystentka sztucznej inteligencji (AI) konta <b>@${esc(c.brand_name)}</b> na Instagramie. Odpowiada na wiadomości o produktach, kodach rabatowych, warsztatach i współpracy. <b>Nie jest ${esc(c.owner_name)} osobiście</b> — w każdej chwili możesz poprosić o rozmowę z nią, pisząc „${esc(c.owner_name)}”.</p>
<p>Asystentka nie udziela porad zdrowotnych, nie diagnozuje, nie dobiera suplementacji i nie składa obietnic zdrowotnych ani finansowych.</p>
<p><a href="/prywatnosc">Polityka prywatności</a> · <a href="/usun-dane">Usunięcie danych</a></p></div>`);
}

export function privacyPage(c, host) {
  const contact = c.owner_email ? `<a href="mailto:${esc(c.owner_email)}">${esc(c.owner_email)}</a>` : 'wiadomość prywatna na Instagramie @' + esc(c.brand_name);
  return page('Polityka prywatności', `<div class="card"><h1>Polityka prywatności — ${esc(c.assistant_name)}</h1>
<p class="muted">Dotyczy asystentki AI konta @${esc(c.brand_name)} działającej pod adresem ${esc(host)}.</p>
<h2>1. Administrator danych</h2><p>${esc(c.owner_legal || c.owner_name)} (prowadząca konto @${esc(c.brand_name)}). Kontakt: ${contact}.</p>
<h2>2. Jakie dane przetwarzamy</h2><p>Identyfikator konta w kanale (Instagram, Messenger lub WhatsApp), nazwę użytkownika, treść wiadomości wymienionych z asystentką, a jeśli sam(a) je podasz — imię, adres e-mail, telefon (zapisy na warsztaty, zapytania o współpracę). Rejestrujemy też kliknięcia w linki wysłane przez asystentkę.</p>
<p><b>Nie tworzymy profili zdrowotnych.</b> Asystentka nie zbiera informacji o stanie zdrowia, a na pytania zdrowotne odpowiada odmową i odsyła do specjalisty.</p>
<h2>3. Cel i podstawa prawna</h2><p>Odpowiadanie na Twoje wiadomości i obsługa zapytań (art. 6 ust. 1 lit. b i f RODO), zapisy na warsztaty (art. 6 ust. 1 lit. b RODO), statystyki skuteczności odpowiedzi w formie zbiorczej (art. 6 ust. 1 lit. f RODO). Asystentka nie wysyła wiadomości marketingowych z własnej inicjatywy — odpowiada wyłącznie, gdy to Ty napiszesz.</p>
<h2>4. Sztuczna inteligencja</h2><p>Odpowiedzi tworzy model językowy na podstawie bazy wiedzy przygotowanej przez ${esc(c.owner_name)}. Treść pytania może zostać przekazana do dostawcy modelu (Cloudflare Workers AI lub Google Gemini) wyłącznie w celu wygenerowania odpowiedzi. Każda rozmowa zaczyna się od informacji, że rozmawiasz z AI.</p>
<h2>5. Odbiorcy i przechowywanie</h2><p>Dane są przechowywane w infrastrukturze Cloudflare (baza D1) należącej do administratora; dostawcami usług są Meta Platforms (kanały komunikacji), Cloudflare i — jeśli włączony — Google. Historia rozmów jest automatycznie usuwana po ${esc(c.retention_days)} dniach.</p>
<h2>6. Twoje prawa</h2><p>Masz prawo dostępu do danych, ich sprostowania, usunięcia, ograniczenia przetwarzania, przenoszenia i sprzeciwu oraz skargi do Prezesa UODO. Najszybciej: napisz do asystentki „usuń moje dane” — dane zostaną usunięte od razu. Napisz „STOP”, aby asystentka przestała do Ciebie pisać.</p>
<h2>7. Linki afiliacyjne</h2><p>Część linków to linki afiliacyjne — przy zakupie ${esc(c.owner_name)} może otrzymać prowizję; cena dla Ciebie się nie zmienia. Każdy taki link jest oznaczony.</p></div>`);
}

export function deletionPage(c, code) {
  return page('Usunięcie danych', `<div class="card"><h1>Usunięcie danych</h1>
${code ? `<p class="ok"><b>Dane zostały usunięte.</b> Kod potwierdzenia: <code>${esc(code)}</code></p>` : ''}
<p>Aby usunąć dane przechowywane przez asystentkę, napisz do niej w wiadomości prywatnej: <b>„usuń moje dane”</b>. Usunięcie następuje natychmiast i obejmuje historię rozmowy, zapisy i zgłoszenia.</p>
<p>Możesz też usunąć aplikację w ustawieniach Instagrama/Facebooka (Ustawienia → Aplikacje i witryny) — wtedy Meta automatycznie przekaże nam żądanie usunięcia danych.</p>
<p class="muted">Kontakt z administratorem: ${c.owner_email ? esc(c.owner_email) : 'wiadomość prywatna do @' + esc(c.brand_name)}</p></div>`);
}

export function workshopForm(w, token, free, msg = '') {
  const full = w.seats && free <= 0;
  return page('Zapis: ' + w.title, `<div class="card"><h1>${esc(w.brand ? w.brand + ' — ' : '')}${esc(w.title)}</h1>
<p>📅 ${esc(w.starts_at || 'termin wkrótce')}${w.place ? ' · 📍 ' + esc(w.place) : ''}${w.price ? ' · ' + esc(w.price) : ''}</p>
${w.description ? `<p>${esc(w.description)}</p>` : ''}
${w.seats ? `<p class="muted">${full ? 'Brak wolnych miejsc — zapis na listę rezerwową.' : 'Wolne miejsca: ' + free}</p>` : ''}
${msg ? `<p class="err">${esc(msg)}</p>` : ''}
<form method="post">
<input type="hidden" name="t" value="${esc(token || '')}">
<label for="n">Imię i nazwisko</label><input id="n" name="name" required maxlength="120" autocomplete="name">
<label for="e">E-mail</label><input id="e" name="email" type="email" required maxlength="160" autocomplete="email">
<label for="p">Telefon (opcjonalnie)</label><input id="p" name="phone" maxlength="30" autocomplete="tel">
<label class="check"><input type="checkbox" name="consent" value="1" required> <span>Zgadzam się na przetwarzanie moich danych w celu zapisu i organizacji tego warsztatu. <a href="/prywatnosc" target="_blank">Polityka prywatności</a></span></label>
<p><button type="submit">${full ? 'Zapisz na listę rezerwową' : 'Zapisuję się'}</button></p></form></div>`);
}

export function setupPage(panelUrl, webhookUrl, verifyToken) {
  return page('Pierwsze uruchomienie', `<div class="card"><h1>Gotowe — asystentka działa ✅</h1>
<p><b>To jest Twój prywatny link do panelu.</b> Otwórz go na telefonie i dodaj do ekranu głównego. Link pokazuje się tylko raz — zapisz go (np. w notatkach).</p>
<p><a class="btn" href="${esc(panelUrl)}">Otwórz panel</a></p>
<p><code>${esc(panelUrl)}</code></p>
<p class="muted">Dane do konfiguracji Meta (wpiszesz je w aplikacji Meta, panel też je pokazuje): adres webhooka <code>${esc(webhookUrl)}</code>, token weryfikacji <code>${esc(verifyToken)}</code>.</p></div>`);
}
