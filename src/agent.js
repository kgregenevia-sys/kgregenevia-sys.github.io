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
};
const DEFAULT_PERMS = Object.fromEntries(Object.keys(ACTION_TYPES).map((k) => [k, true]));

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
  const need = { email: ['to'], whatsapp: ['phone'], sms: ['phone'], call: ['phone'], calendar: ['title', 'start'], maps: ['place'], url: ['url'], task: ['title'], share: ['body'] }[o.type];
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
  else if (a.type === 'share') result = await deps.share({ text: a.body });
  else { const url = linkFor(a); await deps.open(url); result = { opened: url.split(':')[0] }; }
  await store.logEvent('agent.action_executed', { type: a.type, to: a.to ? a.to.replace(/^(.).*(@.*)$/, '$1…$2') : undefined, phone: a.phone ? `…${a.phone.slice(-3)}` : undefined });
  return result;
}

/** Instrukcja dla modelu: jakie akcje może proponować (tylko dozwolone). */
export function actionsPrompt() {
  const allowed = Object.entries(permissions()).filter(([, v]) => v).map(([k]) => k);
  if (!allowed.length) return '';
  return `AKCJE: gdy właściciel prosi o napisanie/wysłanie wiadomości, maila, SMS-a, WhatsAppa, telefon, spotkanie w kalendarzu, nawigację, zadanie — przygotuj gotową treść i dodaj na końcu odpowiedzi znacznik [[akcja:{JSON}]] (jeden na akcję). Dozwolone typy: ${allowed.join(', ')}. Pola: type, to (e-mail), phone (+48…), subject, body, title, start (ISO 8601 z datą i godziną), minutes, place, url (https). Przykład: [[akcja:{"type":"email","to":"jan@firma.pl","subject":"Spotkanie","body":"Cześć Jan, …"}]]. Aplikacja pokaże kartę do zatwierdzenia — NIC nie jest wysyłane bez jego kliknięcia, więc nigdy nie pisz, że wysłałeś. Nie wymyślaj adresów ani numerów: jeśli ich nie znasz z pamięci lub rozmowy, zostaw pole puste. W wiadomościach biznesowych zwracaj się po imieniu, bez tytułów.`;
}
