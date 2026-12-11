// ALTER — tłumacz rozmowy głosowej na żywo (moduł 9). Ty mówisz po polsku → ALTER mówi w języku rozmówcy; rozmówca mówi → ALTER mówi po polsku.
// Każda tura: rozpoznanie → tłumaczenie (model) → mowa; czasy zapisane w pomiarach. Brak modelu = brak tłumaczenia (bez udawania).
import * as store from './store.js';
import { LANGS } from './lang.js';

/** Jedna tura tłumaczenia (bez mikrofonu — testowalna). who: 'ja' | 'rozmowca'. */
export async function translateTurn(text, { who, partnerLang, translate = null, speak = null }) {
  const lat = await import('./latency.js');
  const target = who === 'ja' ? partnerLang : 'pl'; const t0 = performance.now();
  const tr = translate ? await translate(text, target) : await (await import('./engine.js')).translateTo(text, target);
  const tMs = Math.round(performance.now() - t0);
  if (speak) await speak(tr.text, target);
  const sMs = Math.round(performance.now() - t0);
  await lat.record({ kind: 'turn', source: 'tłumacz', lang: target, in_lang: who === 'ja' ? 'pl' : partnerLang, ok: true, spoken: !!speak, model: tr.model || null, first_token_ms: tMs, first_speech_ms: speak ? tMs : null, total_ms: sMs });
  const rec = { who, from: who === 'ja' ? 'pl' : partnerLang, to: target, text, translation: tr.text, ms: sMs, at: new Date().toISOString() };
  const s = store.get('settings', 'interpreterLog')?.value || [];
  await store.setSetting('interpreterLog', [...s, rec].slice(-200));
  return rec;
}
export const history = () => store.get('settings', 'interpreterLog')?.value || [];
export const langs = () => Object.entries(LANGS).filter(([k]) => k !== 'pl').map(([k, l]) => ({ code: k, label: l.label, bcp: l.bcp }));
