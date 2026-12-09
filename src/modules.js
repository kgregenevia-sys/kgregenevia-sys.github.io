// Rejestr modułów ALTER 1.0 — każdy moduł deklaruje wersję, interfejs rdzenia, kolekcje i uprawnienia.
// Ekran „Aktualizacje” pokazuje ten rejestr i pozwala wyłączyć moduł flagą (dane zostają).
import { registerModule } from './core.js';

export const MODULE_DEFS = [
  { id: 'security', name: 'Guardian — bezpieczeństwo', version: '1.0.0', section: 'guardian', collections: ['settings', 'events'], flag: true, core: true },
  { id: 'brain', name: 'Mózg (modele, routing, koszty)', version: '1.0.0', section: 'brain', collections: ['brains', 'costs', 'settings'], core: true },
  { id: 'memory', name: 'Pamięć', version: '1.0.0', section: 'memory', collections: ['memories', 'messages'], core: true },
  { id: 'identity', name: 'Tożsamość: skaner, postać 3D, lustro', version: '1.0.0', section: 'scan', collections: ['media'] },
  { id: 'voice', name: 'Głos (klon, 17 języków)', version: '1.0.0', section: 'apihub', collections: ['media', 'settings'] },
  { id: 'growth', name: 'Uczmy się razem', version: '1.0.0', section: 'learnhub', collections: ['memories', 'settings'] },
  { id: 'agent', name: 'Agent (autonomia, kolejka, plany)', version: '1.0.0', section: 'agent', collections: ['queue', 'tasks'], permissions: ['email', 'whatsapp', 'sms', 'call', 'calendar', 'maps', 'url', 'task', 'share', 'note'] },
  { id: 'card', name: 'Wizytówka AI', version: '1.0.0', section: 'card', collections: ['settings'] },
  { id: 'instances', name: 'Instancje (ALTER Global)', version: '1.0.0', section: 'instances', collections: ['instances', 'sessions'] },
  { id: 'business', name: 'Biznes', version: '1.0.0', section: 'business', collections: ['projects', 'clients', 'tasks'] },
  { id: 'finance', name: 'Finanse', version: '1.0.0', section: 'finance', collections: ['finance'] },
  { id: 'health', name: 'Longevity 200 — zdrowie', version: '1.0.0', section: 'health', collections: ['health'] },
  { id: 'world', name: 'Mój świat (duch, ekran, briefing)', version: '1.0.0', section: 'world', collections: ['memories'] },
];
let done = false;
export function registerAll() { if (done) return; for (const d of MODULE_DEFS) registerModule(d); done = true; }
export const moduleForSection = (sec) => MODULE_DEFS.find((d) => d.section === sec) || null;
