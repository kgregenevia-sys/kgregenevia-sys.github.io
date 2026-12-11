// ALTER AI — Moduł 15: Global Digital Representative (interaktywna wizytówka AI).
// DWA ODDZIELNE MÓZGI:
//   • PRYWATNY (telefon): pamięć, zadania, styl, klucze — nigdy nie opuszcza urządzenia.
//   • BIZNESOWY (wizytówka): widzi WYŁĄCZNIE pakiet zatwierdzony przez właściciela (ta funkcja go buduje
//     z białej listy pól i blokuje eksport, jeśli wykryje dane poufne).
// Wizytówka działa na osobnym serwerze (Google Apps Script) z własnym kluczem po stronie serwera.
import * as store from './store.js';

export const CARD_LANGS = ['pl', 'en', 'de', 'fr', 'es', 'it', 'cs', 'uk', 'ru', 'tr', 'ar', 'zh', 'ja', 'ko', 'pt', 'nl', 'hu', 'hi'];

export const DEFAULT_CARD = {
  owner: { name: 'Michał Gajda', company: 'MATANGEL sp. z o.o.', role: '', email: '', phone: '', website: '' },
  intro: '',
  offers: [], // { id, title, description, public_price?: '', approved: true }
  faq: [], // { q, a, approved: true }
  docs: [], // { title, url (https), approved: true }
  languages: ['pl', 'en', 'de', 'fr', 'ar', 'zh'],
  booking: { enabled: true, minutes: 30, hours: 'pn–pt 9:00–17:00 (czas polski)', calendarId: '' },
  likeness: { photo: false, voice: false }, // zgody na wizerunek i głos w PUBLICZNEJ wizytówce (domyślnie NIE)
  takeover: true,
  links: [], // { id, label, expires_at|null, revoked } — dostęp do wizytówki tylko przez ważny link
};

// Słowa i wzorce, których nie może być w publicznym pakiecie (pl/en/de).
const FORBIDDEN = [
  [/marż|marg[ei]n|marge\b|aufschlag/i, 'marża'],
  [/prowizj|commission|provision\b/i, 'prowizja'],
  [/cen[aęy] zakupu|purchase price|einkaufspreis|cena netto zakupu|koszt zakupu/i, 'cena zakupu'],
  [/dostawc|supplier|lieferant/i, 'dostawca'],
  [/AIza[0-9A-Za-z_-]{20,}|AQ\.[A-Za-z0-9_-]{20,}|sk-[A-Za-z0-9_-]{20,}|sk-ant-[A-Za-z0-9_-]{20,}|re_[A-Za-z0-9]{20,}|ghp_[A-Za-z0-9]{20,}/, 'klucz API'],
  [/api[ _-]?key|klucz api|token dostępu|hasło|password/i, 'klucz/hasło'],
  [/poufn|confidential|vertraulich|nda\b/i, 'dokument poufny'],
  [/\bPESEL\b|\bIBAN\b|numer konta|nr konta/i, 'dane identyfikacyjne / konto'],
];

// ---------- wiele wizytówek (rc.5): każda prywatna, dopóki Stwórca świadomie jej nie opublikuje ----------
export const cards = () => store.all('cards').sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)));
export const activeId = () => { const id = store.get('settings', 'activeCard')?.value; return cards().some((c) => c.id === id) ? id : cards()[0]?.id || null; };
export function card(id = activeId()) {
  const rec = id ? store.get('cards', id) : null;
  return { ...DEFAULT_CARD, ...(rec || store.get('settings', 'card')?.value || {}), ...(rec ? {} : { name: 'Wizytówka główna' }) };
}
export async function saveCard(c) {
  const { published, published_at, consent, ...rest } = c; // publikacji nie da się zmienić zwykłym zapisem
  const prev = c.id ? store.get('cards', c.id) : null;
  const saved = await store.put('cards', { ...rest, name: rest.name || 'Wizytówka', published: prev?.published || false, published_at: prev?.published_at || null, consent: prev?.consent || null });
  if (!store.get('settings', 'activeCard')?.value) await store.setSetting('activeCard', saved.id);
  if (saved.id === activeId()) await store.setSetting('card', saved); // zgodność z dotychczasowymi modułami
  await store.logEvent('card.updated', { card: saved.id, offers: c.offers?.length || 0 });
  return saved;
}
export async function newCard(name = 'Nowa wizytówka', { from = null } = {}) {
  if (!cards().length) await saveCard({ ...card(), name: card().name || 'Wizytówka główna' }); // dotychczasowa staje się „główną”
  const base = from ? structuredClone(card(from)) : structuredClone(DEFAULT_CARD);
  delete base.id; delete base.created_at; delete base.links;
  const c = await saveCard({ ...base, name, links: [] }); await store.logEvent('card.created', { card: c.id, from }); return c;
}
export async function setActive(id) { if (!store.get('cards', id)) throw new Error('Brak wizytówki.'); await store.setSetting('activeCard', id); await store.setSetting('card', store.get('cards', id)); }
export async function removeCard(id, { authorized = false } = {}) {
  if (!authorized) throw Object.assign(new Error('Usunięcie wizytówki wymaga PIN-u.'), { code: 'AUTH' });
  if (cards().length <= 1) throw new Error('Zostaw co najmniej jedną wizytówkę.');
  await store.del('cards', id); if (store.get('settings', 'activeCard')?.value === id) await setActive(cards()[0].id);
  await store.logEvent('card.deleted', { card: id });
}
/** Publikacja wyłącznie za wyraźną zgodą Stwórcy (PIN + potwierdzenie treści zgody). Wycofanie zawsze możliwe. */
export async function setPublished(id, on, { authorized = false, consent = '' } = {}) {
  const c = store.get('cards', id); if (!c) throw new Error('Brak wizytówki.');
  if (on) {
    if (!authorized || !/publikuj|zgadzam/i.test(consent)) throw Object.assign(new Error('Publikacja wymaga PIN-u i Twojej wyraźnej zgody.'), { code: 'CONSENT' });
    buildPublicPackage({ ...DEFAULT_CARD, ...c }); // rzuca, jeśli w treści są dane poufne
  }
  const saved = await store.put('cards', { ...c, published: !!on, published_at: on ? new Date().toISOString() : null, consent: on ? { text: consent, at: new Date().toISOString() } : null, links: on ? c.links : (c.links || []).map((l) => ({ ...l, revoked: true })) });
  await store.logEvent(on ? 'card.published' : 'card.unpublished', { card: id });
  return saved;
}

/** Szuka danych poufnych w tekście. */
export function findForbidden(text) {
  const hits = [];
  for (const [re, label] of FORBIDDEN) if (re.test(String(text || ''))) hits.push(label);
  return [...new Set(hits)];
}

/**
 * Pakiet publiczny: tylko pola z białej listy i tylko pozycje oznaczone „zatwierdzone”.
 * Rzuca błąd z listą problemów, jeśli cokolwiek wygląda na dane poufne — wtedy nic nie jest eksportowane.
 */
export function buildPublicPackage(c = card()) {
  const s = (v, n = 600) => String(v ?? '').trim().slice(0, n);
  const https = (u) => { try { const x = new URL(u); return x.protocol === 'https:' ? x.toString() : ''; } catch { return ''; } };
  const pkg = {
    schema: 'alter-card/1',
    generated_at: new Date().toISOString(),
    owner: { name: s(c.owner?.name, 80), company: s(c.owner?.company, 120), role: s(c.owner?.role, 120), email: s(c.owner?.email, 120), website: https(c.owner?.website) },
    intro: s(c.intro, 1500),
    offers: (c.offers || []).filter((o) => o.approved).map((o) => ({ title: s(o.title, 140), description: s(o.description, 1200), public_price: s(o.public_price, 80) })),
    faq: (c.faq || []).filter((f) => f.approved).map((f) => ({ q: s(f.q, 300), a: s(f.a, 1200) })),
    docs: (c.docs || []).filter((d) => d.approved && https(d.url)).map((d) => ({ title: s(d.title, 140), url: https(d.url) })),
    languages: (c.languages || []).filter((l) => CARD_LANGS.includes(l)),
    booking: { enabled: !!c.booking?.enabled, minutes: Math.max(15, Math.min(120, Number(c.booking?.minutes) || 30)), hours: s(c.booking?.hours, 120) },
    likeness: { photo: !!c.likeness?.photo, voice: !!c.likeness?.voice },
    takeover: !!c.takeover,
    links: (c.links || []).map((l) => ({ id: String(l.id).replace(/[^A-Za-z0-9]/g, '').slice(0, 40), expires_at: l.expires_at || null, revoked: !!l.revoked })),
  };
  const problems = [];
  const walk = (v, path) => {
    if (typeof v === 'string') { const f = findForbidden(v); if (f.length) problems.push(`${path}: ${f.join(', ')}`); }
    else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) walk(x, `${path}.${k}`);
  };
  walk(pkg, 'pakiet');
  if (!pkg.owner.name) problems.push('pakiet.owner.name: brak imienia i nazwiska');
  if (problems.length) { const e = new Error(`Eksport zablokowany — wykryto możliwe dane poufne:\n${problems.join('\n')}`); e.problems = problems; throw e; }
  return pkg;
}

/** Mózg biznesowy — ten sam tekst buduje serwer wizytówki (server/card/Code.gs: businessPrompt). */
export function businessPrompt(pkg) {
  const offers = pkg.offers.map((o, i) => `${i + 1}. ${o.title}${o.public_price ? ` — cena publiczna: ${o.public_price}` : ''}\n${o.description}`).join('\n\n') || 'brak zatwierdzonych ofert';
  const faq = pkg.faq.map((f) => `P: ${f.q}\nO: ${f.a}`).join('\n\n') || 'brak';
  const docs = pkg.docs.map((d) => `- ${d.title}: ${d.url}`).join('\n') || 'brak';
  return `Jesteś autoryzowanym cyfrowym przedstawicielem AI osoby: ${pkg.owner.name}${pkg.owner.company ? ` (${pkg.owner.company})` : ''}${pkg.owner.role ? `, ${pkg.owner.role}` : ''}.
ZASADY (nienaruszalne):
1. W PIERWSZEJ odpowiedzi zawsze powiedz wprost, że jesteś cyfrowym przedstawicielem AI ${pkg.owner.name}, a nie nim samym. Na pytanie „czy jesteś człowiekiem / AI?” odpowiadaj zgodnie z prawdą.
2. Odpowiadaj w języku rozmówcy (wykryj go z jego wiadomości). Jeśli pisze w kilku — w języku ostatniej wiadomości.
3. Korzystasz WYŁĄCZNIE z informacji poniżej. Nie masz dostępu do prywatnej pamięci, danych dostawców, marż, prowizji, cen zakupu, dokumentów poufnych ani kluczy — jeśli ktoś o nie pyta, uprzejmie odmów i zaproponuj kontakt z ${pkg.owner.name}.
4. NIE zawierasz umów, NIE potwierdzasz ofert spoza listy, NIE udzielasz gwarancji, rabatów ani terminów dostaw, NIE zaciągasz zobowiązań. Możesz zebrać szczegóły zapytania i przekazać je do decyzji.
5. Kwalifikuj rozmówcę: firma, rola, potrzeba, ilość/budżet, termin, kraj. Pytaj naturalnie, max 2 pytania naraz.
6. Gdy rozmowa jest konkretna — zaproponuj spotkanie (${pkg.booking.enabled ? `${pkg.booking.minutes} min, ${pkg.booking.hours}` : 'kontakt e-mail'}) i poproś o e-mail z ich zgodą na kontakt.
7. Pisz krótko (2–5 zdań), konkretnie, uprzejmie. Bez wymyślania faktów.
O FIRMIE:\n${pkg.intro || '—'}
ZATWIERDZONE OFERTY:\n${offers}
FAQ:\n${faq}
DOKUMENTY DO POKAZANIA:\n${docs}`;
}

/** Nowy link z terminem ważności (dni; 0 = bezterminowo). Identyfikator losowy, 128 bitów. */
export function newLink(label, days = 7, c = card()) {
  if (!c.published) throw Object.assign(new Error('Wizytówka jest prywatna — link publiczny wymaga wcześniejszej publikacji (PIN + zgoda).'), { code: 'PRIVATE' });
  const id = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('');
  return { id, label: String(label || 'link').slice(0, 60), created_at: new Date().toISOString(), expires_at: days > 0 ? new Date(Date.now() + days * 86400000).toISOString() : null, revoked: false };
}
export function linkStatus(l, now = Date.now()) { return l.revoked ? 'unieważniony' : l.expires_at && new Date(l.expires_at).getTime() < now ? 'wygasł' : 'aktywny'; }
