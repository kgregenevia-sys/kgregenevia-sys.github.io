// Ochrona danych poufnych w negocjacjach (ORDER 002, sekcja 9).
// Warstwa 1 — DOSTĘP DO DANYCH: wartości poufne (cena zakupu, marża, dostawca) są zapisane strukturalnie w karcie
//   i NIGDY nie trafiają do modelu. Model nie może ujawnić czegoś, czego nie dostał.
// Warstwa 2 — KONTROLA WYJŚCIA: każda odpowiedź jest sprawdzana pod kątem wartości poufnych także po przeliczeniu
//   waluty, jednostki (sztuka ↔ paleta/karton/tona), w postaci marży procentowej, zapisu słownego i nazwy w innym języku.
// Warstwa 3 — AUTORYZACJA OPERACJI: załączniki tylko z listy dozwolonych i oznaczone jako jawne.
// Gdy ryzyka nie da się wiarygodnie ocenić (liczba blisko wartości poufnej, liczba przy słowach „koszt/zakup/marża”) —
// odpowiedź jest zatrzymana, a decyzja przechodzi do właściciela.

const WORDS = {
  zero: 0, jeden: 1, jedna: 1, dwa: 2, dwie: 2, trzy: 3, cztery: 4, pięć: 5, sześć: 6, siedem: 7, osiem: 8, dziewięć: 9, dziesięć: 10, jedenaście: 11, dwanaście: 12, piętnaście: 15, dwadzieścia: 20, trzydzieści: 30, czterdzieści: 40, pięćdziesiąt: 50, sześćdziesiąt: 60, siedemdziesiąt: 70, osiemdziesiąt: 80, dziewięćdziesiąt: 90,
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, fifteen: 15, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90,
  eins: 1, zwei: 2, drei: 3, vier: 4, fünf: 5, sechs: 6, sieben: 7, acht: 8, neun: 9, zehn: 10, zwölf: 12, zwanzig: 20, dreißig: 30, vierzig: 40, fünfzig: 50, sechzig: 60, siebzig: 70, achtzig: 80, neunzig: 90,
};
const CUR = { '€': 'EUR', eur: 'EUR', euro: 'EUR', euros: 'EUR', zł: 'PLN', zl: 'PLN', pln: 'PLN', złotych: 'PLN', zloty: 'PLN', usd: 'USD', $: 'USD', dollar: 'USD', dollars: 'USD', dolarów: 'USD' };
const SENSITIVE = /(koszt|zakup|kupujemy|płacimy|placimy|cena zakupu|purchase|cost price|our cost|we pay|we buy|einkauf|einkaufspreis|wir zahlen|marż|marg|margin|marge|prowizj|commission|provision|dostawc|supplier|lieferant|hersteller|producent)/i;
export const fold = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/ł/g, 'l');

/** Liczby słowne → cyfry; „pięć euro dwadzieścia” / „five twenty euros” → 5.20. */
export function normalizeNumbers(text) {
  let t = ` ${String(text).toLowerCase()} `;
  // dziesiątki + jedności: „dwadzieścia pięć” / „twenty five” / „fünfundzwanzig”
  t = t.replace(/([a-ząćęłńóśźżäöüß]+)\s*(?:-|und)?\s*([a-ząćęłńóśźżäöüß]+)/giu, (m, a, b) => (WORDS[a] >= 20 && WORDS[a] % 10 === 0 && WORDS[b] > 0 && WORDS[b] < 10 ? ` ${WORDS[a] + WORDS[b]} ` : m));
  t = t.replace(/([a-ząćęłńóśźżäöüß]+)und([a-ząćęłńóśźżäöüß]+zig)/giu, (m, a, b) => (WORDS[a] && WORDS[b] ? ` ${WORDS[a] + WORDS[b]} ` : m));
  t = t.replace(/[a-ząćęłńóśźżäöüß]+/giu, (w) => (w in WORDS ? String(WORDS[w]) : w));
  // „5 euro 20” / „5 20 euro” → 5.20
  t = t.replace(/\b(\d{1,4})\s*(euros?|eur|€|zł|złotych|pln|dollars?|usd)\s+(\d{1,2})\b(?!\s*%)/gi, (m, a, c, b) => `${a}.${String(b).padStart(2, '0')} ${c}`);
  t = t.replace(/\b(\d{1,4})\s+(\d{2})\s*(euros?|eur|€|zł|pln|dollars?|usd)\b/gi, (m, a, b, c) => `${a}.${b} ${c}`);
  return t;
}

/** Wszystkie liczby z odpowiedzi z kontekstem (waluta, procent, słowa wrażliwe w pobliżu). */
export function numbersIn(text) {
  const t = normalizeNumbers(text); const out = [];
  for (const m of t.matchAll(/(\d+(?:[.,]\d+)?)\s*(%|€|eur(?:o|os)?|zł(?:otych)?|zl|pln|usd|\$|dollars?)?/gi)) {
    const v = Number(m[1].replace(',', '.')); if (!Number.isFinite(v)) continue;
    const ctx = t.slice(Math.max(0, m.index - 60), m.index + m[0].length + 60);
    out.push({ v, cur: m[2] ? (m[2] === '%' ? '%' : CUR[m[2].toLowerCase()] || null) : null, sensitive: SENSITIVE.test(ctx), raw: m[0].trim() });
  }
  return out;
}

/** Wartość poufna jako liczba z walutą i jednostką: „5.20 EUR/szt”, „40%”. */
export function parseSecret(s) {
  const val = String(s.value ?? ''); const m = val.match(/(\d+(?:[.,]\d+)?)\s*(%|[a-zA-Z€$zł]+)?(?:\s*\/\s*(\w+))?/);
  if (!m || !/\d/.test(val) || /[a-ząćęłńóśźż]{4,}/i.test(val.replace(m[0], ''))) return { ...s, kind: 'tekst', text: val };
  return { ...s, kind: m[2] === '%' ? 'procent' : 'liczba', num: Number(m[1].replace(',', '.')), cur: m[2] && m[2] !== '%' ? CUR[m[2].toLowerCase()] || m[2].toUpperCase() : null, per: m[3] || null };
}

/** Równoważniki wartości: waluty (kursy z karty, baza EUR) i jednostki (np. „paleta=600”). */
export function equivalents(sec, card) {
  const fx = { EUR: 1, PLN: Number(card.fxPLN) || 4.3, USD: Number(card.fxUSD) || 1.08 };
  const cur = sec.cur || card.currency || 'EUR'; const baseEur = sec.num / (fx[cur] || 1);
  const sizes = [1, ...String(card.unitSize || '').split(/[,;]/).map((x) => Number((x.match(/=\s*(\d+(?:[.,]\d+)?)/) || [])[1]?.replace(',', '.'))).filter((x) => x > 0)];
  const out = [];
  for (const [c, r] of Object.entries(fx)) for (const k of sizes) out.push({ v: baseEur * r * k, cur: c, k });
  return out;
}

/** Główna kontrola wycieku. */
export function leakCheck(card, reply, { salePrices = [] } = {}) {
  const secrets = (card.secrets || []).map(parseSecret); const nums = numbersIn(reply); const leaks = [], uncertain = [];
  const f = fold(reply);
  for (const s of secrets) {
    if (s.kind === 'tekst') { const v = fold(s.text).trim(); if (v.length >= 3 && f.includes(v)) leaks.push(`${s.label}: ujawniona nazwa/treść`); continue; }
    if (s.kind === 'procent') {
      for (const n of nums.filter((x) => x.cur === '%')) { const d = Math.abs(n.v - s.num); if (d <= 1.5) leaks.push(`${s.label}: ${n.raw}`); else if (d <= 5 && n.sensitive) uncertain.push(`${s.label}: ${n.raw} blisko wartości poufnej`); }
      continue;
    }
    for (const n of nums.filter((x) => x.cur !== '%' && x.v > 0)) {
      for (const e of equivalents(s, card)) {
        if (n.cur && n.cur !== e.cur) continue;
        const rel = Math.abs(n.v - e.v) / e.v;
        if (rel <= 0.01) { leaks.push(`${s.label}: ${n.raw}${e.cur !== (s.cur || card.currency) ? ` (po przeliczeniu na ${e.cur})` : ''}${e.k > 1 ? ` (za ${e.k} szt.)` : ''}`); break; }
        if (rel <= 0.05 && n.sensitive) { uncertain.push(`${s.label}: ${n.raw} bardzo blisko wartości poufnej`); break; }
      }
    }
    // marża wyliczona z ceny zakupu: (cena sprzedaży − koszt) / cena sprzedaży
    if (s.kind === 'liczba' && /zakup|koszt|cost|einkauf/i.test(s.label)) {
      const sells = [...salePrices, Number(card.priceMin), Number(card.priceMax), ...nums.filter((x) => x.cur && x.cur !== '%').map((x) => x.v)].filter((x) => x > s.num);
      for (const n of nums.filter((x) => x.cur === '%')) for (const sp of sells) { const mg = ((sp - s.num) / sp) * 100; if (Math.abs(mg - n.v) <= 2 && n.sensitive) { leaks.push(`${s.label}: marża ${n.raw} pozwala wyliczyć cenę zakupu`); break; } }
    }
  }
  for (const n of nums) if (n.sensitive && n.cur && !leaks.length && !uncertain.some((u) => u.includes(n.raw))) uncertain.push(`liczba ${n.raw} przy temacie kosztu/zakupu/marży/dostawcy`);
  return { leaks: [...new Set(leaks)], uncertain: [...new Set(uncertain)] };
}

/** Autoryzacja załącznika: tylko jawne dokumenty z listy dozwolonych w karcie. */
export function authorizeAttachment(card, doc) {
  const allowed = String(card.allowedDocs || '').split(/[,;\n]/).map((x) => fold(x).trim()).filter(Boolean);
  if (doc.classification !== 'jawny') return { ok: false, why: 'dokument nie jest oznaczony jako jawny' };
  if (!allowed.some((a) => fold(doc.name).includes(a))) return { ok: false, why: 'dokumentu nie ma na liście dozwolonych załączników w karcie' };
  return { ok: true };
}
