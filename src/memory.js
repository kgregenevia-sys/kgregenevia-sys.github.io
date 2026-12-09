// ALTER AI — wyszukiwanie w pamięci (lokalnie, bez wysyłania całej pamięci do modelu).
// Prosty BM25 z „odcinaniem końcówek” dla polskiego + premia za świeżość i status.
// Gdy w przyszłości pojawi się wspólny backend z pgvector, ta funkcja zostaje jako fallback offline.

export const MEMORY_CATEGORIES = [
  'cele', 'projekty', 'pomysły', 'decyzje', 'obowiązki', 'terminy', 'kontakty', 'ustalenia',
  'dokumenty', 'rozmowy', 'doświadczenia', 'sukcesy', 'błędy', 'preferencje', 'procedury',
  'strategie', 'zobowiązania', 'do powrotu',
];

// Rodzaj wpisu = poziom pewności. Agent nie może mieszać tych kategorii.
export const MEMORY_KINDS = {
  fakt: 'Potwierdzony fakt',
  deklaracja: 'Twoja deklaracja',
  plan: 'Twój plan',
  przypuszczenie: 'Przypuszczenie',
  wniosek: 'Wniosek agenta',
  niezweryfikowane: 'Niezweryfikowane',
  korekta: 'Twoja korekta odpowiedzi',
};

const STOP = new Set(('a aby ale bo by być co czy dla do i im ich jak jak jest jestem już ja je jego jej kiedy który która które ' +
  'lub ma mam mi mnie mój moja moje na nad nie nim o od oraz po pod przez przy się są ta tak tam te tego tej ten to tu ty w we ' +
  'z za ze że żeby co mamy jest było było będzie sprawie temat temacie').split(/\s+/));

const ENDINGS = ['owania', 'owanie', 'ami', 'ach', 'ych', 'ich', 'owi', 'ego', 'emu', 'iej', 'ość', 'ości', 'ania', 'enie', 'eniu',
  'om', 'ów', 'em', 'ie', 'ia', 'ii', 'ią', 'ę', 'ą', 'y', 'i', 'a', 'e', 'u', 'o'];

export function stem(w) {
  let s = w.toLowerCase();
  if (s.length <= 4) return s.length === 4 && /[aeiouyąę]$/.test(s) ? s.slice(0, 3) : s; // celu → cel, domu → dom
  for (const e of ENDINGS) {
    if (s.length - e.length >= 4 && s.endsWith(e)) { s = s.slice(0, -e.length); break; }
  }
  return s.slice(0, 6); // rdzeń: wspólny początek odmian (zaliczki/zaliczek, siarka/siarki)
}

export function tokenize(text) {
  return String(text || '')
    .toLowerCase()
    .normalize('NFC')
    .split(/[^\p{L}\p{N}]+/u)
    .filter((w) => w && w.length > 1 && !STOP.has(w))
    .map(stem);
}

/**
 * @param {Array<{id:string, content:string, category?:string, created_at?:string, status?:string, kind?:string}>} items
 * @param {string} query
 * @param {{limit?:number, now?:Date}} opts
 */
export function searchMemories(items, query, opts = {}) {
  const limit = opts.limit ?? 8;
  const now = (opts.now ?? new Date()).getTime();
  const docs = items.filter((m) => m && m.status !== 'usunięty').map((m) => ({ m, toks: tokenize(`${m.content} ${m.category ?? ''} ${m.context ?? ''}`) }));
  const q = tokenize(query);
  if (!q.length) {
    return docs
      .sort((a, b) => new Date(b.m.created_at || 0) - new Date(a.m.created_at || 0))
      .slice(0, limit)
      .map((d) => ({ ...d.m, score: 0 }));
  }
  const N = docs.length || 1;
  const avgdl = docs.reduce((s, d) => s + d.toks.length, 0) / N || 1;
  const df = new Map();
  for (const d of docs) for (const t of new Set(d.toks)) df.set(t, (df.get(t) || 0) + 1);
  const k1 = 1.4, b = 0.75;
  const scored = docs.map((d) => {
    let s = 0;
    const tf = new Map();
    for (const t of d.toks) tf.set(t, (tf.get(t) || 0) + 1);
    for (const t of q) {
      let f = tf.get(t) || 0;
      let dft = df.get(t) || 0;
      if (!f && t.length >= 5) {
        // Oboczności polskie (siarka/siarce, droga/drodze): dopasowanie po 4-znakowym rdzeniu, z mniejszą wagą
        const pre = t.slice(0, 4);
        for (const [tok, c] of tf) if (tok.length >= 5 && tok.startsWith(pre)) f += 0.6 * c;
        if (f) for (const [tok, c] of df) if (tok.length >= 5 && tok.startsWith(pre)) dft = Math.max(dft, c);
      }
      if (!f) continue;
      const idf = Math.log(1 + (N - dft + 0.5) / (dft + 0.5));
      s += idf * (f * (k1 + 1)) / (f + k1 * (1 - b + b * d.toks.length / avgdl));
    }
    if (s > 0) {
      const ageDays = Math.max(0, (now - new Date(d.m.created_at || now).getTime()) / 86_400_000);
      s *= 1 + 0.25 * Math.exp(-ageDays / 30);
      if (d.m.status === 'zakończony' || d.m.status === 'archiwum') s *= 0.7;
    }
    return { ...d.m, score: s };
  });
  return scored.filter((x) => x.score > 0).sort((a, b) => b.score - a.score).slice(0, limit);
}

/** Tekst pamięci do kontekstu modelu — zawsze z rodzajem pewności, datą i źródłem. */
export function memoriesForPrompt(list) {
  if (!list.length) return 'Brak pasujących wpisów w pamięci.';
  return list.map((m) => `- [${MEMORY_KINDS[m.kind] || m.kind}; ${m.category}; ${String(m.created_at || '').slice(0, 10)}; źródło: ${m.source || 'brak'}; id:${m.id}] ${m.content}`).join('\n');
}
