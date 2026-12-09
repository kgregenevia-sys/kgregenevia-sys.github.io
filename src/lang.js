// ALTER AI — wykrywanie języka tekstu (bez sieci) i kody języków dla silników mowy.

export const LANGS = {
  pl: { label: 'Polski', flag: '🇵🇱', bcp: 'pl-PL', xtts: 'pl' },
  en: { label: 'English', flag: '🇬🇧', bcp: 'en-GB', xtts: 'en' },
  de: { label: 'Deutsch', flag: '🇩🇪', bcp: 'de-DE', xtts: 'de' },
  fr: { label: 'Français', flag: '🇫🇷', bcp: 'fr-FR', xtts: 'fr' },
  es: { label: 'Español', flag: '🇪🇸', bcp: 'es-ES', xtts: 'es' },
  it: { label: 'Italiano', flag: '🇮🇹', bcp: 'it-IT', xtts: 'it' },
  pt: { label: 'Português', flag: '🇵🇹', bcp: 'pt-PT', xtts: 'pt' },
  nl: { label: 'Nederlands', flag: '🇳🇱', bcp: 'nl-NL', xtts: 'nl' },
  cs: { label: 'Čeština', flag: '🇨🇿', bcp: 'cs-CZ', xtts: 'cs' },
  tr: { label: 'Türkçe', flag: '🇹🇷', bcp: 'tr-TR', xtts: 'tr' },
  ru: { label: 'Русский', flag: '🇷🇺', bcp: 'ru-RU', xtts: 'ru' },
  ar: { label: 'العربية', flag: '🇸🇦', bcp: 'ar-SA', xtts: 'ar' },
  zh: { label: '中文', flag: '🇨🇳', bcp: 'zh-CN', xtts: 'zh-cn' },
  ja: { label: '日本語', flag: '🇯🇵', bcp: 'ja-JP', xtts: 'ja' },
  ko: { label: '한국어', flag: '🇰🇷', bcp: 'ko-KR', xtts: 'ko' },
  hu: { label: 'Magyar', flag: '🇭🇺', bcp: 'hu-HU', xtts: 'hu' },
  hi: { label: 'हिन्दी', flag: '🇮🇳', bcp: 'hi-IN', xtts: 'hi' },
};

const WORDS = {
  pl: ['się', 'nie', 'jest', 'że', 'jak', 'czy', 'dla', 'jestem', 'proszę', 'dzień', 'dobry', 'mam', 'oraz', 'który', 'też', 'tak'],
  en: ['the', 'and', 'is', 'are', 'you', 'what', 'with', 'for', 'this', 'that', 'have', 'can', 'please', 'hello', 'how', 'we'],
  de: ['und', 'ist', 'der', 'die', 'das', 'nicht', 'ich', 'sie', 'wir', 'mit', 'für', 'ein', 'eine', 'guten', 'bitte', 'wie'],
  fr: ['le', 'la', 'les', 'est', 'et', 'vous', 'nous', 'je', 'pour', 'avec', 'une', 'bonjour', 'des', 'pas', 'que', 'comment'],
  es: ['el', 'la', 'los', 'es', 'y', 'usted', 'para', 'con', 'una', 'hola', 'qué', 'por', 'que', 'muy', 'cómo', 'está'],
  it: ['il', 'la', 'è', 'e', 'per', 'con', 'una', 'buongiorno', 'che', 'non', 'sono', 'come', 'della', 'grazie', 'questo'],
  pt: ['o', 'a', 'é', 'e', 'para', 'com', 'uma', 'olá', 'não', 'você', 'obrigado', 'como', 'está', 'muito'],
  nl: ['de', 'het', 'is', 'en', 'een', 'niet', 'ik', 'u', 'met', 'voor', 'hallo', 'goedendag', 'wij'],
  cs: ['je', 'se', 'na', 'jsem', 'dobrý', 'den', 'prosím', 'jak', 'není', 'také', 'které', 'můžete'],
  tr: ['bir', 've', 'bu', 'için', 'merhaba', 'nasıl', 'değil', 'ben', 'siz', 'ile', 'evet', 'teşekkür'],
  hu: ['és', 'a', 'az', 'nem', 'hogy', 'van', 'jó', 'napot', 'köszönöm', 'kérem'],
};

/** Zwraca kod języka (pl, en, de, fr, ar, zh, ja, ru, …). Domyślnie fallback. */
export function detectLang(text, fallback = 'pl') {
  const t = String(text || '');
  if (!t.trim()) return fallback;
  const count = (re) => (t.match(re) || []).length;
  if (count(/[؀-ۿ]/g) > 2) return 'ar';
  if (count(/[぀-ヿ]/g) > 1) return 'ja';
  if (count(/[가-힯]/g) > 1) return 'ko';
  if (count(/[一-鿿]/g) > 1) return 'zh';
  if (count(/[ऀ-ॿ]/g) > 2) return 'hi';
  if (count(/[Ѐ-ӿ]/g) > 2) return 'ru';
  const lower = t.toLowerCase();
  if (/[ąęłńśźżć]/.test(lower)) return 'pl';
  if (/[ěřůťď]/.test(lower)) return 'cs';
  if (/[ğış]/.test(lower)) return 'tr';
  if (/[őű]/.test(lower)) return 'hu';
  const toks = lower.split(/[^\p{L}]+/u).filter(Boolean);
  let best = fallback, bestScore = 0;
  for (const [lang, words] of Object.entries(WORDS)) {
    const set = new Set(words);
    let s = toks.reduce((acc, w) => acc + (set.has(w) ? 1 : 0), 0);
    if (lang === 'de' && /[äöüß]/.test(lower)) s += 2;
    if (lang === 'fr' && /[àâçèêëîôûœ]/.test(lower)) s += 2;
    if (lang === 'es' && /[ñ¿¡]/.test(lower)) s += 3;
    if (lang === 'pt' && /[ãõ]/.test(lower)) s += 3;
    if (s > bestScore) { bestScore = s; best = lang; }
  }
  return bestScore > 0 ? best : fallback;
}
