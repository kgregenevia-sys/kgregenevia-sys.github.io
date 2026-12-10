// ALTER AI — dostawcy modeli: Google Gemini, OpenAI, Anthropic Claude.
// Wywołania idą bezpośrednio z telefonu do dostawcy (bez pośredniego serwera).
// Klucze leżą zaszyfrowane w pamięci aplikacji i nigdy nie trafiają do kodu ani repozytorium.

export const PROVIDERS = {
  gemini: { label: 'Google Gemini', keyUrl: 'https://aistudio.google.com/apikey', base: 'https://generativelanguage.googleapis.com' },
  openai: { label: 'OpenAI', keyUrl: 'https://platform.openai.com/api-keys', base: 'https://api.openai.com' },
  anthropic: { label: 'Anthropic Claude', keyUrl: 'https://console.anthropic.com/settings/keys', base: 'https://api.anthropic.com' },
  local: { label: 'Model lokalny (Ollama / LM Studio)', keyUrl: 'https://ollama.com/download', base: 'http://127.0.0.1:11434', local: true },
};

// Bazowe adresy można nadpisać (testy z serwerem atrapą).
const baseOverride = {};
export function setBaseUrl(provider, url) { baseOverride[provider] = url; }
const base = (p) => baseOverride[p] || PROVIDERS[p].base;

/**
 * Rodzaj limitu przy 429 (Gemini podaje go w treści błędu):
 * 'plan' = limit 0 w darmowej puli (model niedostępny na tym koncie), 'day' = dzienny limit wyczerpany (wraca po północy czasu pacyficznego),
 * 'minute' = chwilowy limit minutowy.
 */
export function quotaKind(status, detail) {
  if (status !== 429) return null;
  const d = String(detail || '');
  if (/limit:\s*0\b/.test(d)) return 'plan';
  if (/PerDay|per day|requests_per_day/i.test(d)) return 'day';
  return 'minute';
}
class ProviderError extends Error {
  constructor(provider, status, detail) {
    super(`${PROVIDERS[provider]?.label || provider}: ${status} ${String(detail).slice(0, 220)}`);
    this.provider = provider; this.status = status; this.retryable = status === 429 || status >= 500 || status === 0;
    this.quota = quotaKind(status, detail);
  }
}

async function* sseLines(response) {
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buf = '';
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += decoder.decode(value, { stream: true });
    let idx;
    while ((idx = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, idx).replace(/\r$/, '');
      buf = buf.slice(idx + 1);
      if (line.startsWith('data:')) yield line.slice(5).trim();
    }
  }
  if (buf.startsWith('data:')) yield buf.slice(5).trim();
}

/**
 * Strumieniowe wywołanie modelu.
 * @returns {Promise<{text:string, usage:{input:number, output:number}, model:string}>}
 */
export async function streamChat({ provider, model, key, system, messages, maxTokens = 1200, temperature = 0.6, signal, onDelta = () => {} }) {
  if (!key) throw new ProviderError(provider, 401, 'brak klucza API');
  let res;
  const usage = { input: 0, output: 0 };
  let text = '';
  try {
    if (provider === 'gemini') {
      res = await fetch(`${base('gemini')}/v1beta/models/${encodeURIComponent(model)}:streamGenerateContent?alt=sse`, {
        method: 'POST', signal,
        headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: system }] },
          contents: messages.map((m) => ({ role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: m.content }] })),
          generationConfig: { maxOutputTokens: maxTokens, temperature },
        }),
      });
    } else if (provider === 'openai' || provider === 'local') {
      res = await fetch(`${base(provider)}/v1/chat/completions`, {
        method: 'POST', signal,
        headers: { 'content-type': 'application/json', ...(key && key !== 'none' ? { authorization: `Bearer ${key}` } : {}) },
        body: JSON.stringify({ model, stream: true, stream_options: { include_usage: true }, max_completion_tokens: maxTokens, messages: [{ role: 'system', content: system }, ...messages] }),
      });
    } else if (provider === 'anthropic') {
      res = await fetch(`${base('anthropic')}/v1/messages`, {
        method: 'POST', signal,
        headers: { 'content-type': 'application/json', 'x-api-key': key, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' },
        body: JSON.stringify({ model, system, max_tokens: maxTokens, temperature, stream: true, messages }),
      });
    } else throw new ProviderError(provider, 400, 'nieznany dostawca');
  } catch (e) {
    if (e.name === 'AbortError') throw e;
    if (e instanceof ProviderError) throw e;
    throw new ProviderError(provider, 0, `brak połączenia (${e.message})`);
  }
  if (!res.ok) throw new ProviderError(provider, res.status, await res.text().catch(() => ''));

  for await (const data of sseLines(res)) {
    if (!data || data === '[DONE]') continue;
    let j; try { j = JSON.parse(data); } catch { continue; }
    let delta = '';
    if (provider === 'gemini') {
      delta = (j.candidates?.[0]?.content?.parts || []).map((p) => p.text || '').join('');
      if (j.usageMetadata) { usage.input = j.usageMetadata.promptTokenCount || usage.input; usage.output = j.usageMetadata.candidatesTokenCount || usage.output; }
      if (j.error) throw new ProviderError(provider, j.error.code || 500, j.error.message);
    } else if (provider === 'openai' || provider === 'local') {
      delta = j.choices?.[0]?.delta?.content || '';
      if (j.usage) { usage.input = j.usage.prompt_tokens || 0; usage.output = j.usage.completion_tokens || 0; }
    } else if (provider === 'anthropic') {
      if (j.type === 'content_block_delta') delta = j.delta?.text || '';
      if (j.type === 'message_start') usage.input = j.message?.usage?.input_tokens || 0;
      if (j.type === 'message_delta') usage.output = j.usage?.output_tokens || usage.output;
      if (j.type === 'error') throw new ProviderError(provider, 500, j.error?.message);
    }
    if (delta) { text += delta; onDelta(delta, text); }
  }
  return { text, usage, model };
}

/** Lista modeli dostępnych dla klucza — wybór w Brain Studio bez zgadywania nazw. */
export async function listModels(provider, key) {
  if (provider === 'gemini') {
    const r = await fetch(`${base('gemini')}/v1beta/models?pageSize=200`, { headers: { 'x-goog-api-key': key } });
    if (!r.ok) throw new ProviderError(provider, r.status, await r.text());
    const j = await r.json();
    return (j.models || []).filter((m) => (m.supportedGenerationMethods || []).includes('generateContent')).map((m) => m.name.replace(/^models\//, ''));
  }
  if (provider === 'local') {
    const b = /^https?:\/\//.test(key || '') ? key.replace(/\/$/, '') : base('local');
    const r = await fetch(`${b}/v1/models`);
    if (!r.ok) throw new ProviderError(provider, r.status, await r.text());
    return ((await r.json()).data || []).map((m) => m.id);
  }
  if (provider === 'openai') {
    const r = await fetch(`${base('openai')}/v1/models`, { headers: { authorization: `Bearer ${key}` } });
    if (!r.ok) throw new ProviderError(provider, r.status, await r.text());
    const j = await r.json();
    return (j.data || []).map((m) => m.id).filter((id) => /^(gpt|o\d|chatgpt)/.test(id)).sort();
  }
  if (provider === 'anthropic') {
    const r = await fetch(`${base('anthropic')}/v1/models?limit=100`, { headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' } });
    if (!r.ok) throw new ProviderError(provider, r.status, await r.text());
    const j = await r.json();
    return (j.data || []).map((m) => m.id);
  }
  return [];
}

/** Dobiera model ekonomiczny i zaawansowany z listy faktycznie dostępnych modeli. */
export function pickModels(provider, ids) {
  const clean = ids.filter((id) => !/(embed|vision|tts|audio|image|realtime|transcribe|search|instruct|aqa|learnlm|gemma|live|robotics|computer)/i.test(id));
  const ver = (id) => { const m = id.match(/(\d+(?:\.\d+)?)/); return m ? parseFloat(m[1]) : 0; };
  const pref = (re) => clean.filter((id) => re.test(id) && !/(preview|exp|latest)/i.test(id)).sort((a, b) => ver(b) - ver(a))[0]
    || clean.filter((id) => re.test(id)).sort((a, b) => ver(b) - ver(a))[0];
  if (provider === 'gemini') return { economy: pref(/flash(?!-lite)/) || pref(/flash/), advanced: pref(/pro/) || pref(/flash/) };
  if (provider === 'openai') return { economy: pref(/mini/) || clean[0], advanced: pref(/^gpt-\d(\.\d)?$/) || pref(/^gpt/) || clean[0] };
  if (provider === 'anthropic') return { economy: pref(/haiku/) || pref(/sonnet/), advanced: pref(/sonnet/) || pref(/opus/) };
  if (provider === 'local') return { economy: ids[0], advanced: ids[0] };
  return { economy: clean[0], advanced: clean[0] };
}

/** Dzień rozliczeniowy limitów darmowej puli Google (reset o północy czasu pacyficznego). */
export const pacificDay = (d = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles' }).format(d);

/**
 * Gemini: nazwy z listy modeli nie gwarantują dostępu (np. gemini-2.5-pro → 404 „niedostępny dla nowych użytkowników”,
 * modele „pro” → limit 0 w darmowej puli). Sprawdzamy kandydatów krótkim wywołaniem i wybieramy tylko działające.
 * Zwraca: { economy, advanced, fallback:[działające], unavailable:[404/403], probes:[{model,status,ms}] }.
 */
export async function probeModels(provider, key, ids, { fetchImpl = (...a) => fetch(...a), max = 8, clock = () => Date.now(), slowMs = 10000 } = {}) {
  if (provider !== 'gemini') return { ...pickModels(provider, ids), fallback: [], unavailable: [], probes: [] };
  const clean = ids.filter((id) => /flash|pro/.test(id) && !/(embed|vision|tts|audio|image|realtime|transcribe|search|instruct|aqa|learnlm|gemma|live|robotics|computer|customtools|banana|lyria|omni)/i.test(id));
  const ver = (id) => { const m = id.match(/(\d+(?:\.\d+)?)/); return m ? parseFloat(m[1]) : 0; };
  const rank = (id) => (/latest/.test(id) ? 50 : 0) + (/preview|exp/.test(id) ? 30 : 0) - ver(id);
  const pros = clean.filter((id) => /pro/.test(id)).sort((a, b) => rank(a) - rank(b)).slice(0, 2);
  const flash = clean.filter((id) => /flash(?!-lite)/.test(id)).sort((a, b) => rank(a) - rank(b)).slice(0, 4);
  const lite = clean.filter((id) => /flash-lite/.test(id)).sort((a, b) => rank(a) - rank(b)).slice(0, 2);
  // równolegle (8 krótkich wywołań mieści się w limicie minutowym darmowej puli; zapis klucza nie trwa minuty)
  const probes = await Promise.all([...flash, ...lite, ...pros].slice(0, max).map(async (model) => {
    const t0 = clock(); let status = 0; let quota = null;
    try {
      const r = await fetchImpl(`${base('gemini')}/v1beta/models/${encodeURIComponent(model)}:generateContent`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': key }, body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: 'Odpowiedz: ok' }] }], generationConfig: { maxOutputTokens: 16 } }) });
      status = r.status;
      if (status === 429) quota = quotaKind(429, await r.text().catch(() => ''));
    } catch { status = 0; }
    return { model, status, ms: clock() - t0, ...(quota ? { quota } : {}) };
  }));
  const ok = probes.filter((p) => p.status === 200);
  const order = (a, b) => rank(a.model) - rank(b.model);
  const okFlash = ok.filter((p) => /flash(?!-lite)/.test(p.model)).sort(order);
  const fast = okFlash.filter((p) => p.ms < slowMs);
  const economy = (fast[0] || [...okFlash].sort((a, b) => a.ms - b.ms)[0] || ok.find((p) => /lite/.test(p.model)) || ok[0])?.model || null;
  const advanced = (ok.find((p) => /pro/.test(p.model)) || okFlash[0] || ok[0])?.model || null;
  // modele chwilowo poza limitem (dziennym/minutowym) zostają w zapasie — wracają po resecie limitu
  const later = probes.filter((p) => p.status === 429 && p.quota !== 'plan' && !/pro/.test(p.model)).sort(order).map((p) => p.model);
  const fallback = [...new Set([economy, advanced, ...okFlash.map((p) => p.model), ...ok.map((p) => p.model), ...later].filter(Boolean))];
  const unavailable = probes.filter((p) => [403, 404].includes(p.status) || p.quota === 'plan').map((p) => p.model);
  const exhausted = Object.fromEntries(probes.filter((p) => p.quota === 'day').map((p) => [p.model, pacificDay()]));
  return { economy, advanced, fallback, unavailable, exhausted, probes };
}

// Cennik szacunkowy w USD za 1 mln tokenów (wejście/wyjście). Edytowalny w ustawieniach.
// Darmowa pula Gemini = 0 zł, dopóki właściciel nie oznaczy klucza jako płatny.
export const DEFAULT_PRICES = {
  gemini: { input: 0, output: 0, note: 'darmowa pula Google AI Studio (limity dzienne)' },
  openai: { input: 0.15, output: 0.6, note: 'szacunek dla modeli „mini” — sprawdź cennik OpenAI' },
  anthropic: { input: 1, output: 5, note: 'szacunek dla Haiku — sprawdź cennik Anthropic' },
  local: { input: 0, output: 0, note: 'model na Twoim komputerze — bez opłat za tokeny' },
};

export function estimateCost(provider, usage, prices = DEFAULT_PRICES) {
  const p = prices[provider] || { input: 0, output: 0 };
  return (usage.input * p.input + usage.output * p.output) / 1_000_000;
}
