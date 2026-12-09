// ALTER AI — emocje w wypowiedzi → Twoje miny ze skanu.
// Model może poprzedzić zdanie znacznikiem [[emocja:radość]]. Znacznik jest usuwany z tekstu
// (nie trafia na ekran ani do mowy), a postać gra odpowiadającą minę. Bez znacznika działa
// rozpoznawanie po słowach kluczowych (PL + EN + DE), więc mimika pasuje do treści także bez współpracy modelu.

export const EMOTIONS = {
  'radość': { expr: 'smile', w: 0.6, ms: 2200 },
  'uśmiech': { expr: 'smile', w: 0.45, ms: 1800 },
  'śmiech': { expr: 'laugh', w: 0.55, ms: 1800 },
  'entuzjazm': { expr: 'wide_smile', w: 0.5, ms: 2000 },
  'troska': { expr: 'frown', w: 0.4, ms: 2200 },
  'powaga': { expr: 'frown', w: 0.25, ms: 2500 },
  'zdziwienie': { expr: 'surprise', w: 0.5, ms: 1500 },
  'pytanie': { expr: 'brows_up', w: 0.35, ms: 1500 },
  'skupienie': { expr: 'squint', w: 0.3, ms: 2000 },
};
const ALIAS = { radosc: 'radość', usmiech: 'uśmiech', smiech: 'śmiech', joy: 'radość', smile: 'uśmiech', laugh: 'śmiech', concern: 'troska', serious: 'powaga', surprise: 'zdziwienie', question: 'pytanie', focus: 'skupienie' };

export const EMOTION_PROMPT = 'Mimika: na początku zdania, które wyraźnie niesie emocję, możesz wstawić jeden znacznik [[emocja:NAZWA]] (radość, uśmiech, śmiech, entuzjazm, troska, powaga, zdziwienie, pytanie, skupienie). Maksymalnie 2 na odpowiedź. Znacznik nie jest czytany ani pokazywany.';

export function resolve(name) {
  const n = String(name || '').trim().toLowerCase();
  return EMOTIONS[n] || EMOTIONS[ALIAS[n]] || null;
}

/** Usuwa znaczniki z gotowego tekstu. */
const TAG_RE = /\[\[\s*(emocja|akcja)\s*:\s*([\s\S]{1,900}?)\]\]\s*/gi;
export function stripTags(text) {
  const tags = [], actions = [];
  const clean = String(text || '').replace(TAG_RE, (_, kind, v) => {
    if (kind.toLowerCase() === 'emocja') tags.push(v.trim().toLowerCase());
    else { try { actions.push(JSON.parse(v)); } catch { /* niepoprawna akcja — pomijana */ } }
    return '';
  });
  return { text: clean, tags, actions };
}

/** Filtr strumienia: przepuszcza tekst bez znaczników, wywołuje onTag(nazwa, rodzaj) w chwili pojawienia się znacznika. */
export function streamFilter(onTag) {
  let hold = '';
  return {
    push(delta) {
      hold += delta;
      let out = '';
      for (;;) {
        const i = hold.indexOf('[[');
        if (i < 0) {
          // pojedynczy '[' na końcu może być początkiem znacznika
          if (hold.endsWith('[')) { out += hold.slice(0, -1); hold = '['; } else { out += hold; hold = ''; }
          break;
        }
        out += hold.slice(0, i);
        const j = hold.indexOf(']]', i);
        if (j < 0) { hold = hold.slice(i); if (hold.length > 900) { out += hold; hold = ''; } break; }
        const m = /^\[\[\s*(emocja|akcja)\s*:\s*([\s\S]{1,900}?)\]\]\s*/i.exec(hold.slice(i));
        if (m) { const kind = m[1].toLowerCase(); onTag?.(kind === 'emocja' ? m[2].trim().toLowerCase() : m[2].trim(), kind); hold = hold.slice(i + m[0].length); } else { out += hold.slice(i, j + 2); hold = hold.slice(j + 2); }
      }
      return out;
    },
    flush() { const o = hold; hold = ''; return o; },
  };
}

/** Emocja wywnioskowana z treści, gdy model nie dał znacznika. */
export function guessEmotion(text) {
  const c = String(text || '').toLowerCase();
  if (/(gratul|brawo|świetn|dobra robota|super|udało|sukces|congrat|great job|glückwunsch|ausgezeichnet)/.test(c)) return 'radość';
  if (/(haha|śmieszn|żart|funny|lustig)/.test(c)) return 'śmiech';
  if (/(ryzyk|uwaga|ostrzeg|nie rób|problem|błąd|niestety|risk|warning|unfortunately|leider|achtung)/.test(c)) return 'troska';
  if (/(naprawdę\?|serio\?|wow|really\?|wirklich\?)/.test(c)) return 'zdziwienie';
  if (/\?\s*$/.test(c.trim())) return 'pytanie';
  return null;
}
