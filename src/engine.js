// ALTER AI — silnik agenta: polecenia wykonawcze, pamięć, router modeli, koszty, log zdarzeń.
import * as store from './store.js';
import { detectIntent, parseWhen, formatDatePL } from './intents.js';
import { searchMemories, memoriesForPrompt } from './memory.js';
import { DEFAULT_BRAIN, composeSystemPrompt } from './brains.js';
import { streamChat, estimateCost, DEFAULT_PRICES, PROVIDERS } from './providers.js';
import * as notify from './notify.js';

const PROVIDER_ORDER = ['gemini', 'anthropic', 'openai'];
let pendingReminder = null;

export async function ensureDefaults() {
  if (!store.all('brains').some((b) => b.status === 'active')) {
    await store.put('brains', { ...structuredClone(DEFAULT_BRAIN), status: 'active' });
    await store.logEvent('brain.created', { version: 1 });
  }
  if (!store.get('settings', 'prefs')) await store.setSetting('prefs', { mode: 'enhanced', autoSpeak: true, voiceRate: 1.0, briefingHour: null, quietFrom: 22, quietTo: 7, killSwitch: false });
  if (!store.get('settings', 'keys')) await store.setSetting('keys', {});
  if (!store.get('settings', 'models')) await store.setSetting('models', {});
  if (!store.get('settings', 'prices')) await store.setSetting('prices', DEFAULT_PRICES);
}

export const activeBrain = () => store.all('brains').find((b) => b.status === 'active') || DEFAULT_BRAIN;
export const prefs = () => store.get('settings', 'prefs')?.value || {};
export const keys = () => store.get('settings', 'keys')?.value || {};
export const modelsCfg = () => store.get('settings', 'models')?.value || {};
export const keyedProviders = () => PROVIDER_ORDER.filter((p) => keys()[p]);

function modelFor(provider, tier) {
  const brain = activeBrain();
  const fromBrain = brain.models?.[tier];
  const cfg = modelsCfg()[provider] || {};
  if (cfg[tier]) return cfg[tier];
  if (fromBrain?.provider === provider && fromBrain.model) return fromBrain.model;
  return cfg.economy || DEFAULT_BRAIN.models[tier]?.model;
}

/** Router: kiedy wystarczy model ekonomiczny, a kiedy potrzebny zaawansowany lub kilka modeli. */
export function chooseTier(text, mode) {
  if (mode === 'deep') return 'multi';
  const t = String(text).toLowerCase();
  if (t.length > 350 || /(strategi|analiz|decyzj|umow|ryzyk|porówn|porown|biznesplan|negocjac|prawn|finans|inwestyc|kod |program|architektur|wycen)/.test(t)) return 'advanced';
  return 'economy';
}

function providerChain(tier) {
  const keyed = keyedProviders();
  const t = tier === 'multi' ? 'advanced' : tier;
  const preferred = modelsCfg().routing?.[t] || activeBrain().models?.[t]?.provider;
  return [...new Set([preferred, ...keyed].filter((p) => p && keys()[p]))];
}

function openTasksText() {
  const open = store.all('tasks').filter((t) => !['wykonane', 'zweryfikowane', 'anulowane'].includes(t.status));
  if (!open.length) return '';
  return open.slice(0, 12).map((t) => `- ${t.title}${t.remind_at ? ` (przypomnienie: ${formatDatePL(t.remind_at)})` : ''}${t.due_at ? ` (termin: ${formatDatePL(t.due_at)})` : ''} [${t.status}]`).join('\n');
}

function correctionsText() {
  return store.all('memories').filter((m) => m.kind === 'korekta').sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, 5).map((m) => `- ${m.content}`).join('\n');
}

function history(limit = 12) {
  return store.all('messages')
    .filter((m) => m.role === 'user' || m.role === 'assistant')
    .sort((a, b) => a.created_at.localeCompare(b.created_at))
    .slice(-limit)
    .map((m) => ({ role: m.role, content: m.content }));
}

async function logCost(provider, model, usage, purpose, correlation_id) {
  const prices = store.get('settings', 'prices')?.value || DEFAULT_PRICES;
  const usd = estimateCost(provider, usage, prices);
  await store.put('costs', { provider, model, input: usage.input, output: usage.output, usd, purpose, correlation_id, ts: new Date().toISOString() });
}

async function callWithFallback({ tier, system, messages, onDelta, signal, purpose, cid, maxTokens }) {
  const chain = providerChain(tier);
  if (!chain.length) {
    const err = new Error('NO_KEYS');
    err.code = 'NO_KEYS';
    throw err;
  }
  let lastErr;
  for (const provider of chain) {
    const model = modelFor(provider, tier === 'economy' ? 'economy' : 'advanced');
    try {
      const r = await streamChat({ provider, model, key: keys()[provider], system, messages, onDelta, signal, maxTokens });
      await logCost(provider, model, r.usage, purpose, cid);
      await store.logEvent('model.ok', { provider, model, tier, usage: r.usage }, cid);
      return { ...r, provider };
    } catch (e) {
      if (e.name === 'AbortError') throw e;
      lastErr = e;
      await store.logEvent('model.error', { provider, model, status: e.status, message: String(e.message).slice(0, 300) }, cid);
      if (!e.retryable && e.status !== 404 && e.status !== 400) break;
      onDelta?.('', '', { switching: provider });
    }
  }
  throw lastErr;
}

/**
 * Główne wejście: tekst właściciela -> odpowiedź.
 * onDelta(delta, fullText) pozwala strumieniować tekst do UI i do syntezy mowy.
 */
export async function handleInput(text, { onDelta = () => {}, signal, source = 'tekst' } = {}) {
  const cid = store.uid();
  const p = prefs();
  const userMsg = await store.put('messages', { role: 'user', content: text, source });
  await store.logEvent('input', { source, length: text.length }, cid);

  if (p.killSwitch) return reply('Agent jest wyłączony wyłącznikiem bezpieczeństwa. Włączysz go w Ustawieniach → Bezpieczeństwo.', { cid, kind: 'system' });

  // Dokończenie przypomnienia bez terminu
  if (pendingReminder) {
    const when = parseWhen(text);
    const pr = pendingReminder; pendingReminder = null;
    if (when) return createReminder(pr.content, when.date, cid, userMsg.id);
  }

  const intent = detectIntent(text);
  if (intent.type === 'stop') return reply('', { cid, kind: 'stop' });
  if (intent.type === 'remember_missing') return reply('Co mam zapamiętać? Powiedz na przykład: „zapamiętaj, że spotkanie z Adrianem jest w piątek”.', { cid, kind: 'system' });

  if (intent.type === 'remember') {
    const mem = await store.put('memories', { content: intent.content, category: intent.category, kind: 'deklaracja', status: 'aktywny', source: `rozmowa ${new Date().toLocaleString('pl-PL')}`, message_id: userMsg.id, confidence: 1 });
    await store.logEvent('memory.saved', { id: mem.id, category: mem.category }, cid);
    return reply(`Zapisane w pamięci (${mem.category}, jako Twoja deklaracja): „${mem.content}”.`, { cid, kind: 'action', action: { type: 'memory', id: mem.id } });
  }

  if (intent.type === 'remind') {
    if (!intent.when) {
      pendingReminder = { content: intent.content };
      return reply(`Na kiedy ustawić przypomnienie „${intent.content}”? Powiedz np. „jutro o 9” albo „za 2 godziny”.`, { cid, kind: 'system' });
    }
    return createReminder(intent.content, intent.when, cid, userMsg.id);
  }

  if (intent.type === 'task') {
    const t = await store.put('tasks', { title: intent.content, due_at: intent.due ? intent.due.toISOString() : null, status: 'zaplanowane', importance: 2, expected_result: '', next_step: '', depends_on: [], source_message: userMsg.id });
    await store.logEvent('task.created', { id: t.id }, cid);
    return reply(`Dodane zadanie: „${t.title}”${t.due_at ? `, termin ${formatDatePL(t.due_at)}` : ', bez terminu'}.`, { cid, kind: 'action', action: { type: 'task', id: t.id } });
  }

  const brain = activeBrain();
  const mode = p.mode || brain.default_mode || 'enhanced';
  const query = intent.type === 'recall' ? (intent.query || text) : text;
  const mems = searchMemories(store.all('memories').filter((m) => m.kind !== 'korekta'), query, { limit: intent.type === 'recall' ? 12 : 6 });
  const system = composeSystemPrompt({ brain, mode, memoryText: memoriesForPrompt(mems), tasksText: openTasksText(), corrections: correctionsText() });

  if (intent.type === 'recall' && !keyedProviders().length) {
    if (!mems.length) return reply(`W pamięci nie ma wpisów pasujących do: „${query || text}”.`, { cid, kind: 'recall', sources: [] });
    const list = mems.map((m) => `• ${String(m.created_at).slice(0, 10)} — ${m.content} (${m.category})`).join('\n');
    return reply(`Z pamięci (${mems.length}):\n${list}`, { cid, kind: 'recall', sources: mems.map((m) => m.id) });
  }

  const msgs = history();
  if (intent.type === 'recall') {
    msgs[msgs.length - 1] = { role: 'user', content: `${text}\n\n[Odpowiedz WYŁĄCZNIE na podstawie wpisów z sekcji PAMIĘĆ. Przy każdym ustaleniu podaj datę. Jeśli wpisów brak — powiedz to wprost.]` };
  }

  const tier = chooseTier(text, mode);
  try {
    if (tier === 'multi') return await deepAnalysis({ system, msgs, onDelta, signal, cid, mems });
    const r = await callWithFallback({ tier, system, messages: msgs, onDelta, signal, purpose: intent.type === 'recall' ? 'recall' : 'chat', cid });
    return reply(r.text, { cid, kind: intent.type === 'recall' ? 'recall' : 'chat', provider: r.provider, model: r.model, tier, sources: mems.map((m) => m.id) });
  } catch (e) {
    if (e.name === 'AbortError') return reply('', { cid, kind: 'aborted' });
    if (e.code === 'NO_KEYS') return reply('Nie mam jeszcze podłączonego żadnego modelu AI. Wejdź w Mózg → Modele i wklej klucz Gemini (darmowy). Polecenia „zapamiętaj”, „przypomnij mi”, „dodaj zadanie” i „co ustaliliśmy” działają już teraz.', { cid, kind: 'system' });
    return reply(`Nie udało się uzyskać odpowiedzi od modeli: ${e.message}`, { cid, kind: 'error' });
  }
}

async function createReminder(content, date, cid, messageId) {
  const t = await store.put('tasks', { title: content, remind_at: date.toISOString(), status: 'zaplanowane', importance: 2, kind: 'przypomnienie', source_message: messageId });
  const sch = await notify.scheduleTask(t);
  await store.put('tasks', { ...t, notification: sch });
  await store.logEvent('reminder.created', { id: t.id, at: t.remind_at, scheduled: sch.scheduled, channel: sch.channel }, cid);
  const how = sch.scheduled
    ? (sch.channel === 'system' ? 'Powiadomienie systemowe jest ustawione w telefonie.' : 'Uwaga: w przeglądarce powiadomienie zadziała tylko przy otwartej aplikacji.')
    : `Uwaga: powiadomienie NIE zostało ustawione (${sch.reason}). Przypomnienie jest zapisane na liście zadań.`;
  return reply(`Przypomnę Ci: „${content}” — ${formatDatePL(date)}. ${how}`, { cid, kind: 'action', action: { type: 'reminder', id: t.id } });
}

async function deepAnalysis({ system, msgs, onDelta, signal, cid, mems }) {
  const keyed = keyedProviders();
  if (keyed.length < 2) {
    const r = await callWithFallback({ tier: 'advanced', system, messages: msgs, onDelta, signal, purpose: 'deep-single', cid, maxTokens: 1800 });
    return reply(`${r.text}\n\n(Druga niezależna opinia niedostępna — podłączony jest tylko jeden dostawca modeli.)`, { cid, kind: 'chat', provider: r.provider, model: r.model, tier: 'advanced', sources: mems.map((m) => m.id) });
  }
  const [pa, pb] = keyed;
  const run = (provider) => streamChat({ provider, model: modelFor(provider, 'advanced'), key: keys()[provider], system, messages: msgs, signal, maxTokens: 1500 })
    .then(async (r) => { await logCost(provider, r.model, r.usage, 'deep-opinion', cid); return { ...r, provider }; });
  onDelta('', '', { status: `Analizują: ${PROVIDERS[pa].label} i ${PROVIDERS[pb].label}…` });
  const results = await Promise.allSettled([run(pa), run(pb)]);
  const ok = results.filter((r) => r.status === 'fulfilled').map((r) => r.value);
  if (!ok.length) throw results[0].reason;
  const synthSys = `${system}\n\nMASZ NIEZALEŻNE ANALIZY OD RÓŻNYCH MODELI. Porównaj je: co jest zgodne, co sprzeczne, czego brakuje. Pamiętaj: zgodność modeli nie dowodzi prawdy. Podaj końcowy wniosek, ryzyka, jak to zweryfikować i następny konkretny krok.`;
  const opinions = ok.map((r, i) => `ANALIZA ${i + 1} (${PROVIDERS[r.provider].label} / ${r.model}):\n${r.text}`).join('\n\n');
  const last = msgs[msgs.length - 1]?.content || '';
  const final = await callWithFallback({ tier: 'advanced', system: synthSys, messages: [{ role: 'user', content: `${last}\n\n${opinions}` }], onDelta, signal, purpose: 'deep-synthesis', cid, maxTokens: 1800 });
  return reply(final.text, { cid, kind: 'chat', provider: final.provider, model: final.model, tier: 'multi', opinions: ok.map((r) => ({ provider: r.provider, model: r.model })), sources: mems.map((m) => m.id) });
}

async function reply(content, meta) {
  if (!content) return { content: '', ...meta };
  const msg = await store.put('messages', { role: 'assistant', content, meta });
  return { id: msg.id, content, ...meta };
}

/** Korekta odpowiedzi — zapisywana jako osobny rodzaj pamięci i doklejana do mózgu. */
export async function saveCorrection(messageId, correction) {
  const m = store.get('messages', messageId);
  const mem = await store.put('memories', { content: correction, category: 'błędy', kind: 'korekta', status: 'aktywny', source: `korekta odpowiedzi ${messageId}`, context: m?.content?.slice(0, 200) || '' });
  await store.logEvent('correction.saved', { message: messageId, memory: mem.id });
  return mem;
}

/** Poranny briefing / wieczorne podsumowanie z rzeczywistych danych. */
export function briefingData(now = new Date()) {
  const tasks = store.all('tasks');
  const startOfDay = new Date(now); startOfDay.setHours(0, 0, 0, 0);
  const endOfDay = new Date(startOfDay.getTime() + 86_400_000);
  const open = tasks.filter((t) => !['wykonane', 'zweryfikowane', 'anulowane'].includes(t.status));
  const today = open.filter((t) => { const d = new Date(t.remind_at || t.due_at || 0); return d >= startOfDay && d < endOfDay; });
  const overdue = open.filter((t) => { const d = t.remind_at || t.due_at; return d && new Date(d) < now; });
  const blocked = open.filter((t) => t.status === 'zablokowane' || t.status === 'wymaga_zgody');
  const doneToday = tasks.filter((t) => ['wykonane', 'zweryfikowane'].includes(t.status) && new Date(t.updated_at) >= startOfDay);
  return { open, today, overdue, blocked, doneToday };
}
