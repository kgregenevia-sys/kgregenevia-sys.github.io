// ALTER CORE 1.0 — stabilny rdzeń, do którego podłączane są moduły.
// • rejestr modułów (wersja, interfejs API, kolekcje, uprawnienia, flaga),
// • szyna zdarzeń (moduły nie wołają się bezpośrednio — publikują zdarzenia),
// • flagi funkcji (każdy moduł można wyłączyć bez usuwania danych),
// • migracje danych z migawką przed migracją i przywróceniem (rollback).
import * as store from './store.js';

export const CORE_API = '1.0';
export const SCHEMA = 4;
export const APP_VERSION = '1.0.0-rc.5';

// ---------- rejestr modułów ----------
const registry = new Map();
export function registerModule(def) {
  const d = { api: CORE_API, collections: [], permissions: [], flag: true, ...def };
  if (!d.id || !d.version) throw new Error('Moduł musi mieć id i wersję.');
  if (d.api.split('.')[0] !== CORE_API.split('.')[0]) throw new Error(`Moduł ${d.id}: niezgodny interfejs ${d.api} (rdzeń ${CORE_API}).`);
  for (const c of d.collections) if (!store.COLLECTIONS.includes(c)) throw new Error(`Moduł ${d.id}: nieznana kolekcja ${c}.`);
  registry.set(d.id, d);
  return d;
}
export const modules = () => [...registry.values()];
export const moduleInfo = (id) => registry.get(id) || null;

// ---------- szyna zdarzeń ----------
const subs = new Map();
export function on(type, fn) { if (!subs.has(type)) subs.set(type, new Set()); subs.get(type).add(fn); return () => subs.get(type).delete(fn); }
export async function emit(type, payload = {}, { persist = false } = {}) {
  for (const fn of [...(subs.get(type) || []), ...(subs.get('*') || [])]) { try { await fn(payload, type); } catch (e) { console.warn('zdarzenie', type, e); } }
  if (persist && store.isUnlocked()) await store.logEvent(type, payload);
}

// ---------- flagi funkcji ----------
export function flags() { return store.get('settings', 'flags')?.value || {}; }
export function isEnabled(id) { const f = flags(); return id in f ? !!f[id] : (registry.get(id)?.flag ?? true); }
export async function setFlag(id, on) { await store.setSetting('flags', { ...flags(), [id]: !!on }); await store.logEvent('core.flag', { id, on: !!on }); }

// ---------- migracje ----------
export function schemaVersion() { return store.get('settings', 'schema')?.value ?? (store.all('messages').length || store.all('memories').length || store.all('brains').length ? 1 : SCHEMA); }

const MIGRATIONS = [
  {
    to: 2, name: '0.4.0 → 1.0: projekty, zdrowie, instancje, kolejka agenta, poziom autonomii',
    async run() {
      // Aktualizacja NIE rozszerza uprawnień agenta: zapisujemy jawnie dotychczasowe uprawnienia,
      // nowe rodzaje działań startują jako wyłączone, autonomia startuje od poziomu 2 (tylko propozycje).
      const perms = store.get('settings', 'agentPerms')?.value || null;
      const base = { email: true, whatsapp: true, sms: true, call: true, calendar: true, maps: true, url: true, task: true, share: true };
      await store.setSetting('agentPerms', { ...base, ...(perms || {}), note: false, plan: false });
      if (store.get('settings', 'agentAutonomy')?.value == null) await store.setSetting('agentAutonomy', 2);
      // pamięć: każdy wpis ma źródło, datę i projekt (null = prywatne, ogólne)
      for (const m of store.all('memories')) {
        if (!m.source || m.project_id === undefined) await store.put('memories', { ...m, source: m.source || 'import 0.4.0', project_id: m.project_id ?? null });
      }
    },
  },
  {
    to: 3, name: '1.0.0-rc.2 → rc.3: wersje konfiguracji reprezentacji, limity kosztów, rejestr ustaleń',
    async run() {
      // Aktualizacja NIE rozszerza uprawnień: instancje zachowują dotychczasowy zakres; zapisujemy ich konfigurację jako wersję 1.
      for (const i of store.all('instances')) {
        if (!store.all('repversions').some((v) => v.instance_id === i.id)) await store.put('repversions', { instance_id: i.id, v: 1, config: { name: i.name, lang: i.lang, task: i.task, control: i.control || null, areas: i.areas ?? null }, note: 'stan sprzed aktualizacji rc.3' });
      }
      // dotychczasowe ustalenia terminów (settings.commitments) → centralny rejestr ustaleń
      for (const c of store.get('settings', 'commitments')?.value || []) await store.put('agreements', { kind: 'termin', key: `termin:${c.slot}`, value: c.slot, instance_id: c.instance_id, status: 'zaproponowane', source: 'migracja rc.3' });
      // limity kosztów: zachowujemy dotychczasowe wartości
      const b = store.get('settings', 'budget')?.value || {};
      await store.setSetting('budget', { dailyUsd: 2, monthlyUsd: 20, totalUsd: 0, perInstanceUsd: 0, perConversationUsd: 0, warnAt: 0.8, ...b });
    },
  },
  {
    to: 4, name: '1.0.0-rc.4 → rc.5: korespondencja, agent–agent, profile skanerów, akademia, wizytówki',
    async run() {
      // Nowe kolekcje tworzy baza przy otwarciu (wersja 4). Istniejące dane bez zmian; uprawnienia bez zmian.
      // Dotychczasowa pojedyncza wizytówka → pierwsza wizytówka na liście (do wielu wizytówek), nadal NIEOPUBLIKOWANA.
      const c = store.get('settings', 'card')?.value;
      if (c && !store.all('cards').length) await store.put('cards', { ...c, name: c.name || 'Wizytówka główna', published: false, migrated_from: 'settings.card' });
    },
  },
];

/** Migracja z migawką: przed zmianą danych zapisuje zaszyfrowaną kopię całości (do przywrócenia). */
export async function migrate() {
  const from = schemaVersion();
  if (from >= SCHEMA) { if (store.get('settings', 'schema')?.value == null) await store.setSetting('schema', SCHEMA); return { from, to: from, ran: [] }; }
  const snap = await store.exportBackup();
  await store.putMeta('pre-migration', { from, at: new Date().toISOString(), app: APP_VERSION, backup: snap });
  const ran = [];
  for (const m of MIGRATIONS.filter((x) => x.to > from && x.to <= SCHEMA)) { await m.run(); ran.push(m.name); await store.setSetting('schema', m.to); }
  await store.logEvent('core.migrated', { from, to: SCHEMA, ran, app: APP_VERSION });
  await store.setSetting('migrationLog', [...(store.get('settings', 'migrationLog')?.value || []), { from, to: SCHEMA, at: new Date().toISOString(), app: APP_VERSION, ran }]);
  return { from, to: SCHEMA, ran };
}

export async function preMigrationSnapshot() { return store.getMeta('pre-migration'); }

/** Przywrócenie danych sprzed ostatniej migracji (wymaga PIN-u właściciela). */
export async function rollbackMigration(pin) {
  const snap = await store.getMeta('pre-migration');
  if (!snap?.backup) throw new Error('Brak migawki sprzed aktualizacji.');
  await store.importBackup(snap.backup, pin);
  await store.logEvent('core.rollback', { to_schema: snap.from, snapshot_at: snap.at });
  return snap.from;
}

/** Kontrola kompatybilności kopii zapasowej z tą wersją aplikacji. */
export function backupCompatibility(json) {
  if (json?.app !== 'ALTER AI') return { ok: false, reason: 'to nie jest kopia ALTER AI' };
  if (json.format !== 1) return { ok: false, reason: `nieznany format ${json.format}` };
  const unknown = Object.keys(json.data || {}).filter((c) => !store.COLLECTIONS.includes(c));
  return { ok: true, collections: Object.keys(json.data || {}).length, unknown };
}
