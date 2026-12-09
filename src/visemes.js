// ALTER AI — fonemy -> wizemy (kształty ust) dla wielu języków.
// Wizemy są odgrywane Twoimi prawdziwymi kształtami ust ze skanu:
//   A = szeroko otwarte usta (jaw_open), O/U = dzióbek (kiss), E/I = uśmiech (wide_smile),
//   M/B/P = usta zamknięte, F/V = lekko otwarte, S = zęby razem w uśmiechu, L/T/D/N, K/G, R = średnie otwarcie.

const LATIN = [
  [/sz|cz|rz|ż|ź|ś|ć|dź|dż|ch(?=[eéiy])|sch|ch|sh|zh|s|z|c|x|ç|ß/g, 'S'],
  [/[aąàáâäã]/g, 'A'],
  [/[oóòôöõœuúùûüů]|w(?=[aeiouy])/g, 'O'],
  [/[eęéèêëiíìîïyý]/g, 'E'],
  [/[mbp]/g, 'M'],
  [/[fv]|w/g, 'F'],
  [/[ltdnñń]/g, 'L'],
  [/[kgqh]|ğ/g, 'K'],
  [/r|ř/g, 'R'],
];
const CYR = { а: 'a', е: 'e', ё: 'o', и: 'i', о: 'o', у: 'u', ы: 'y', э: 'e', ю: 'u', я: 'a', б: 'b', в: 'v', г: 'g', д: 'd', ж: 'zh', з: 'z', й: 'i', к: 'k', л: 'l', м: 'm', н: 'n', п: 'p', р: 'r', с: 's', т: 't', ф: 'f', х: 'h', ц: 'c', ч: 'cz', ш: 'sz', щ: 'sz', ь: '', ъ: '' };
const ARAB = { 'ا': 'a', 'أ': 'a', 'إ': 'e', 'آ': 'a', 'و': 'o', 'ي': 'e', 'ى': 'a', 'ب': 'b', 'م': 'm', 'ف': 'f', 'ل': 'l', 'ن': 'n', 'ت': 't', 'د': 'd', 'س': 's', 'ش': 'sz', 'ص': 's', 'ز': 'z', 'ك': 'k', 'ق': 'k', 'غ': 'g', 'خ': 'h', 'ه': 'h', 'ح': 'h', 'ع': 'a', 'ر': 'r', 'ج': 'dz', 'ة': 'a', 'ث': 's', 'ذ': 'z', 'ض': 'd', 'ط': 't', 'ظ': 'z' };

function romanize(text, lang) {
  let t = String(text).toLowerCase();
  if (lang === 'ru') t = [...t].map((c) => CYR[c] ?? c).join('');
  if (lang === 'ar') t = [...t].map((c) => ARAB[c] ?? c).join('');
  if (lang === 'zh' || lang === 'ja' || lang === 'ko') {
    // sylaby: każdy znak CJK/kana = sylaba „spółgłoska + samogłoska” (przybliżenie rytmu, nie fonetyka)
    const vow = ['a', 'o', 'e', 'a', 'i', 'u'];
    t = [...t].map((c, i) => (/[぀-ヿ一-鿿가-힯]/.test(c) ? ['n', 'd', 'k', 's', 'm', 'h'][i % 6] + vow[(i * 7) % 6] : c)).join('');
  }
  return t;
}

/** Tekst -> lista wizemów z wagą czasu (samogłoski dłuższe). */
export function textToVisemes(text, lang = 'pl') {
  const t = romanize(text, lang);
  const out = [];
  let i = 0;
  while (i < t.length) {
    const ch = t[i];
    if (/[\s,.;:!?—–-]/.test(ch)) {
      const pause = /[.!?]/.test(ch) ? 3 : /[,;:—–]/.test(ch) ? 2 : 0.6;
      if (out.length && out[out.length - 1].v === '_') out[out.length - 1].w += pause; else out.push({ v: '_', w: pause });
      i++; continue;
    }
    let matched = null;
    for (const [re, v] of LATIN) {
      re.lastIndex = 0;
      const m = re.exec(t.slice(i, i + 3));
      if (m && m.index === 0) { matched = { v, len: m[0].length || 1 }; break; }
    }
    if (!matched) { i++; continue; }
    const vowel = 'AOE'.includes(matched.v);
    const prev = out[out.length - 1];
    if (prev && prev.v === matched.v) prev.w += vowel ? 1.4 : 0.8;
    else out.push({ v: matched.v, w: vowel ? 1.6 : 0.9 });
    i += matched.len;
  }
  return out;
}

/** Oś czasu wizemów dopasowana do długości mowy (ms). */
export function visemeTimeline(text, lang, durationMs) {
  const seq = textToVisemes(text, lang);
  const total = seq.reduce((s, x) => s + x.w, 0) || 1;
  let t = 0;
  return seq.map((x) => { const d = (x.w / total) * durationMs; const e = { v: x.v, t0: t, t1: t + d }; t += d; return e; });
}

/** Szacowana długość mowy (gdy silnik nie podaje czasu). */
export function estimateSpeechMs(text, lang = 'pl', rate = 1) {
  const cps = { zh: 4.5, ja: 7, ko: 6, ar: 11, ru: 12 }[lang] || 13.5;
  return Math.max(500, (String(text).length / cps) * 1000 / rate);
}

/** Wizem -> wagi Twoich kształtów ust (morph targets ze skanu). */
export const VISEME_WEIGHTS = {
  A: { jaw_open: 0.75 },
  O: { kiss: 0.75, jaw_open: 0.25 },
  E: { wide_smile: 0.35, jaw_open: 0.25 },
  M: {},
  F: { jaw_open: 0.12, smile: 0.1 },
  S: { wide_smile: 0.25, jaw_open: 0.08 },
  L: { jaw_open: 0.32 },
  K: { jaw_open: 0.3 },
  R: { jaw_open: 0.28, kiss: 0.1 },
  _: {},
};

/** Wagi w chwili t z płynnym przejściem między wizemami (koartykulacja). */
export function weightsAt(timeline, t, blendMs = 55) {
  if (!timeline?.length) return null;
  const out = {};
  for (const e of timeline) {
    if (t < e.t0 - blendMs || t > e.t1 + blendMs) continue;
    const fadeIn = Math.min(1, (t - (e.t0 - blendMs)) / (2 * blendMs));
    const fadeOut = Math.min(1, ((e.t1 + blendMs) - t) / (2 * blendMs));
    const k = Math.max(0, Math.min(fadeIn, fadeOut));
    for (const [m, w] of Object.entries(VISEME_WEIGHTS[e.v] || {})) out[m] = Math.max(out[m] || 0, w * k);
  }
  return out;
}

/** Ile „otwarcia ust” daje wizem — dla postaci bez skanu (zastępcza żuchwa). */
export function opennessAt(timeline, t) {
  const w = weightsAt(timeline, t);
  if (!w) return 0;
  return Math.min(1, (w.jaw_open || 0) * 1.2 + (w.kiss || 0) * 0.4 + (w.wide_smile || 0) * 0.5);
}
