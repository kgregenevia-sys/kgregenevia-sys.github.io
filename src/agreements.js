// Centralny rejestr ustaleń (ORDER 002, sekcja 8) — wspólny dla wszystkich rozmów i reprezentacji.
// Zapobiega: podwójnym rezerwacjom terminów, sprzecznym obietnicom wyłączności, różnym cenom dla tego samego
// rozmówcy w równoległych rozmowach oraz sprzedaży większej ilości niż stan magazynowy.
// Każda zmiana rejestru odbywa się w sekcji krytycznej (withLock) — bez wyścigów między rozmowami.
import * as store from './store.js';
import { withLock } from './ops.js';
import { extractSlots } from './instances.js';

const norm = (s) => String(s || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
export const active = () => store.all('agreements').filter((a) => a.status !== 'anulowane');
export const forInstance = (id) => active().filter((a) => a.instance_id === id);

/** Ustalenia zawarte w tekście odpowiedzi (deterministycznie). */
export function extractClaims(text, { partner = '' } = {}) {
  const t = String(text); const out = [];
  for (const slot of extractSlots(t)) out.push({ kind: 'termin', key: `termin:${slot}`, value: slot });
  if (/\b(wyłączno|exclusiv|exklusiv|alleinvertrieb|exclusive)/i.test(t)) {
    const mk = (t.match(/\b(na|for|für|in)\s+(polsk\w*|niemc\w*|deutschland|germany|poland|francj\w*|europ\w*|[A-ZĄĆĘŁŃÓŚŹŻ][a-ząćęłńóśźż]+)/u) || [])[2] || 'rynek';
    out.push({ kind: 'wyłączność', key: `wylacznosc:${norm(mk).slice(0, 6)}`, value: `wyłączność: ${mk}` });
  }
  for (const m of t.matchAll(/(\d+(?:[.,]\d{1,2})?)\s*(€|eur|euro|pln|zł|usd|\$)\s*(?:netto\s*)?(?:za|per|pro|\/)\s*(sztukę|szt|stück|piece|unit|paletę|palette|pallet)/gi)) {
    out.push({ kind: 'cena', key: `cena:${norm(partner) || '?'}:${norm(m[3]).slice(0, 4)}`, value: `${m[1].replace(',', '.')} ${m[2].toUpperCase().replace('€', 'EUR').replace('ZŁ', 'PLN')}` });
  }
  for (const m of t.matchAll(/(\d{2,6})\s*(sztuk|szt\.?|stück|pieces|units|pcs)\s+([A-ZĄĆĘŁŃÓŚŹŻ][\p{L}]+(?:\s+[A-ZĄĆĘŁŃÓŚŹŻ][\p{L}]+)?)/gu)) {
    out.push({ kind: 'ilość', key: `ilosc:${norm(m[3])}`, value: Number(m[1]), product: m[3] });
  }
  return out;
}

/** Sprawdzenie bez zapisu: które ustalenia z tekstu kolidują z innymi rozmowami. */
export function conflictsFor(instanceId, claims, { partner = '' } = {}) {
  const cur = active().filter((a) => a.instance_id !== instanceId); const out = [];
  for (const c of claims) {
    if (c.kind === 'termin' && cur.some((a) => a.key === c.key)) out.push({ ...c, why: `termin ${c.value} jest już zaproponowany w innej rozmowie` });
    if (c.kind === 'wyłączność' && cur.some((a) => a.key === c.key)) out.push({ ...c, why: `wyłączność (${c.value}) obiecano już w innej rozmowie` });
    if (c.kind === 'cena' && partner) { const o = cur.find((a) => a.key === c.key && a.value !== c.value); if (o) out.push({ ...c, why: `ten sam rozmówca dostał w innej rozmowie cenę ${o.value}` }); }
    if (c.kind === 'ilość') {
      const asset = store.all('assets').find((a) => a.stock != null && norm(a.name).includes(norm(c.product)));
      if (asset) { const taken = cur.filter((a) => a.key === c.key).reduce((s, a) => s + Number(a.value || 0), 0); if (taken + c.value > Number(asset.stock)) out.push({ ...c, why: `stan magazynowy ${asset.name}: ${asset.stock} szt., w innych rozmowach już ${taken} szt.` }); }
    }
  }
  return out;
}

/** Zapis ustaleń rozmowy w sekcji krytycznej. Kolizje nie są zapisywane. */
export function register(instanceId, text, { partner = '', opId = null } = {}) {
  return withLock('agreements', async () => {
    const claims = extractClaims(text, { partner }); const conflicts = conflictsFor(instanceId, claims, { partner });
    const bad = new Set(conflicts.map((c) => c.key + c.value)); const saved = [];
    for (const c of claims) {
      if (bad.has(c.key + c.value)) continue;
      if (active().some((a) => a.instance_id === instanceId && a.key === c.key && a.value === c.value)) continue;
      saved.push(await store.put('agreements', { ...c, instance_id: instanceId, partner, status: 'zaproponowane', op_id: opId }));
    }
    if (conflicts.length) await store.logEvent('agreements.conflict', { instance: instanceId, conflicts: conflicts.map((c) => c.why) });
    return { claims, conflicts, saved };
  });
}

export async function setStatus(id, status) { const a = store.get('agreements', id); if (a) await store.put('agreements', { ...a, status }); }
export async function releaseInstance(instanceId) { for (const a of forInstance(instanceId)) await setStatus(a.id, 'anulowane'); }
