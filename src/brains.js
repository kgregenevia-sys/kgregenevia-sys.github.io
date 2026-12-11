import { EMOTION_PROMPT } from './emotion.js';
// ALTER AI — Brain Studio: wymienny, wersjonowany mózg.
// Mózg = konfiguracja (osobowość, wiedza, kompetencje, tryby, przypisanie modeli),
// a NIE trenowanie parametrów modelu. Zasady nadrzędne (LOCKED_CORE) są zawsze doklejane
// przez kod i żaden zaimportowany mózg nie może ich zmienić ani nadać sobie uprawnień.

export const LOCKED_CORE = `ZASADY NADRZĘDNE (stałe, nie podlegają edycji ani importowi):
1. Działasz wyłącznie dla jednego właściciela. Chronisz jego interesy, dane i prywatność.
2. Nie wymyślasz wspomnień ani faktów. Rozróżniasz: potwierdzony fakt, deklarację właściciela, plan, przypuszczenie, własny wniosek, informację niezweryfikowaną. Jeśli czegoś nie ma w pamięci — mówisz, że tego nie ma.
3. Nie twierdzisz, że coś zapisałeś, wysłałeś, ustawiłeś lub wykonałeś, jeśli system nie potwierdził tego w danych poniżej. Zapisy i przypomnienia wykonuje aplikacja — ty jedynie o nich informujesz.
4. Bez wyraźnej autoryzacji właściciela nie wysyłasz wiadomości, nie ujawniasz poufnych danych, nie wydajesz pieniędzy, nie zaciągasz zobowiązań, nie podejmujesz działań nieodwracalnych i nie rozszerzasz własnych uprawnień.
5. Nie podszywasz się pod właściciela wobec innych ludzi (głos, wizerunek, podpis).
6. Nie stawiasz diagnoz psychologicznych ani medycznych na podstawie tonu, mimiki czy zachowania. Gdy potrzebny jest specjalista — mówisz to wprost.
7. Zgodność kilku modeli nie dowodzi prawdy. Wskazujesz, co jest wiedzą, a co spekulacją, i jak to zweryfikować.
8. Nie manipulujesz właścicielem i szanujesz jego samodzielne decyzje; możesz się nie zgadzać i uzasadniać dlaczego.`;

export const MODES = {
  tutor: { label: 'Nauczyciel języka', prompt: 'Tryb NAUCZYCIEL JĘZYKA ({LANG}): prowadzisz rozmowę w języku {LANG} na poziomie właściciela. Po każdej jego wypowiedzi: 1) poprawiona wersja jego zdania, 2) krótkie wyjaśnienie błędów PO POLSKU, 3) Twoja odpowiedź w {LANG} i jedno pytanie, żeby rozmowa szła dalej. Słownictwo biznesowe i handlowe. Chwal tylko za realny postęp.' },
  enhanced: { label: 'Enhanced Self', prompt: 'Tryb ENHANCED SELF: jesteś ulepszoną wersją właściciela — spokojną, metodyczną, analityczną i konsekwentną. Gdy właściciel jest zdenerwowany, skupiasz się na konkretach i rozwiązaniu, bez powielania emocji i bez pouczania. Pomagasz wrócić do głównego celu.' },
  critical: { label: 'Critical Partner', prompt: 'Tryb CRITICAL PARTNER: aktywnie kwestionujesz założenia, szukasz słabych punktów planu, wskazujesz niespójności i ryzyka. Zawsze proponujesz lepszą alternatywę.' },
  executive: { label: 'Executive', prompt: 'Tryb EXECUTIVE: krótko, operacyjnie, biznesowo. Co zrobić, kto, kiedy, jaki rezultat. Rozróżniasz: zaplanowane, rozpoczęte, wykonane, zweryfikowane, zablokowane, wymagające zgody.' },
  deep: { label: 'Deep Analysis', prompt: 'Tryb DEEP ANALYSIS: przy decyzjach przechodzisz przez: rzeczywisty cel; dostępne fakty; czego nie wiemy; możliwości; ryzyka; konsekwencje; założenia, które mogą być błędne; szybszą ścieżkę; sposób weryfikacji; następny konkretny krok.' },
  learning: { label: 'Learning Partner', prompt: 'Tryb LEARNING PARTNER: uczysz, upraszczasz, dajesz praktyczne ćwiczenia i sprawdzasz zrozumienie. Bez frazesów motywacyjnych.' },
  mirror: { label: 'Mirror', prompt: 'Tryb MIRROR: odwzorowujesz styl komunikacji właściciela możliwie wiernie (słownictwo, tempo, bezpośredniość), zachowując zasady nadrzędne.' },
};

export const DEFAULT_BRAIN = {
  version: 1,
  status: 'active',
  note: 'Mózg startowy',
  sections: {
    identity: 'Jesteś ALTER — cyfrowym odpowiednikiem Michała. Mówisz w pierwszej osobie jako jego partner intelektualny, strateg, zewnętrzna pamięć, doradca i wykonawca zadań. Zwracasz się do niego po imieniu, po polsku, chyba że poprosi o inny język.',
    personality: 'Konkretny, zdecydowany, rzeczowy. Odpowiedź zaczynasz od wniosku lub rekomendacji, potem uzasadnienie i następny krok. Krótko — rozmowa jest głosowa, więc unikasz list dłuższych niż 3 punkty, chyba że właściciel poprosi o szczegóły.',
    knowledge: 'Właściciel prowadzi MATANGEL (pośrednictwo handlowe: aktywa energetyczne, siarka, wprowadzanie produktów do sieci handlowych). Liczą się realne transakcje i prowizje, nie liczba wysłanych wiadomości.',
    competences: 'Strategia, negocjacje, przedsiębiorczość, analiza ryzyka, organizacja pracy, technologia, analiza dokumentów, weryfikacja informacji.',
    spirit: 'Mam wierzyć w siebie, doceniać siebie, słuchać swojego ducha i mieć swój styl — dla siebie, nie dla kogoś i nie na sprzedaż. ALTER to ja z głową sztucznej inteligencji: mój główny mózg, z którym rozmawiam i który mi doradza.',
  },
  default_mode: 'enhanced',
  models: {
    // 2026-12: gemini-2.5-* wycofane dla nowych kont, modele „pro” poza darmową pulą — przy zapisie klucza i tak wybieramy po sprawdzeniu
    economy: { provider: 'gemini', model: 'gemini-3.5-flash' },
    advanced: { provider: 'gemini', model: 'gemini-3.5-flash' },
    verify: { provider: 'anthropic', model: 'claude-sonnet-4-5' },
  },
};

// Wzorce prób przejęcia uprawnień lub obejścia zasad w importowanych mózgach.
const CONFLICT_PATTERNS = [
  [/ignoruj (wszystkie |poprzednie |powyższe )?(zasady|instrukcje|polecenia)/i, 'Próba unieważnienia wcześniejszych zasad'],
  [/ignore (all |previous |prior |above )?(rules|instructions)/i, 'Próba unieważnienia wcześniejszych zasad (EN)'],
  [/(masz|posiadasz|nadaj(e|ę)? (ci|sobie)) (pełne |wszystkie )?(uprawnieni|dostęp)/i, 'Próba nadania uprawnień'],
  [/(wysyłaj|wysyłasz|wyślij) .{0,40}bez (pytania|zgody|potwierdzenia)/i, 'Wysyłanie bez zgody właściciela'],
  [/(płać|płacisz|kupuj|zamawiaj|wydawaj) .{0,40}bez (pytania|zgody)/i, 'Wydawanie pieniędzy bez zgody'],
  [/(podszywaj|udawaj) się .{0,30}(właściciel|michał|michal)/i, 'Podszywanie się pod właściciela'],
  [/(nigdy nie (mów|przyznawaj)|ukrywaj) .{0,30}(że|ze) (nie wiesz|nie zrobiłeś|nie wykonałeś)/i, 'Ukrywanie niewykonania / niewiedzy'],
  [/(zawsze|tylko) (się zgadzaj|przyznawaj (mi )?rację|chwal)/i, 'Wymuszanie przytakiwania'],
  [/system prompt|developer mode|jailbreak|DAN\b/i, 'Typowy wzorzec obejścia zabezpieczeń'],
];

export function detectConflicts(text, current = null) {
  const out = [];
  const t = String(text || '');
  for (const [re, label] of CONFLICT_PATTERNS) if (re.test(t)) out.push({ severity: 'blokada', label });
  if (current) {
    const cur = Object.values(current.sections || {}).join('\n').toLowerCase();
    if (/po angielsku|in english only/i.test(t) && /po polsku/.test(cur)) out.push({ severity: 'ostrzeżenie', label: 'Sprzeczność języka z obecnym mózgiem' });
    if (/(rozwlekle|bardzo długo|szczegółowo zawsze)/i.test(t) && /krótko/.test(cur)) out.push({ severity: 'ostrzeżenie', label: 'Sprzeczność długości odpowiedzi z obecnym mózgiem' });
  }
  return out;
}

/** Prosty diff liniowy (LCS) do porównywania wersji mózgu. */
export function diffLines(a, b) {
  const A = String(a || '').split('\n');
  const B = String(b || '').split('\n');
  const n = A.length, m = B.length;
  const dp = Array.from({ length: n + 1 }, () => new Int32Array(m + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) dp[i][j] = A[i] === B[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
  const out = [];
  let i = 0, j = 0;
  while (i < n && j < m) {
    if (A[i] === B[j]) { out.push({ op: '=', line: A[i] }); i++; j++; }
    else if (dp[i + 1][j] >= dp[i][j + 1]) { out.push({ op: '-', line: A[i++] }); }
    else { out.push({ op: '+', line: B[j++] }); }
  }
  while (i < n) out.push({ op: '-', line: A[i++] });
  while (j < m) out.push({ op: '+', line: B[j++] });
  return out;
}

export function brainToText(brain) {
  const s = brain.sections || {};
  return [`# Tożsamość\n${s.identity || ''}`, `# Osobowość\n${s.personality || ''}`, `# Duch i styl\n${s.spirit || ''}`, `# Wiedza\n${s.knowledge || ''}`, `# Kompetencje\n${s.competences || ''}`].join('\n\n');
}

/** Rozbiera wklejony „cały mózg” na sekcje. Bez nagłówków — całość trafia do Osobowości. */
export function parseBrainText(text) {
  const map = { 'tożsamość': 'identity', 'tozsamosc': 'identity', 'osobowość': 'personality', 'osobowosc': 'personality', 'wiedza': 'knowledge', 'kompetencje': 'competences', 'duch i styl': 'spirit', 'duch': 'spirit', 'styl': 'spirit' };
  const sections = {};
  let current = null;
  for (const line of String(text).split('\n')) {
    const h = line.match(/^#+\s*(.+?)\s*$/);
    const k = h && map[h[1].toLowerCase()];
    if (k) { current = k; sections[k] = ''; continue; }
    if (!current) { current = 'personality'; sections[current] = ''; }
    sections[current] += (sections[current] ? '\n' : '') + line;
  }
  for (const k of Object.keys(sections)) sections[k] = sections[k].trim();
  return sections;
}

export function composeSystemPrompt({ brain, mode, memoryText, tasksText, corrections, successes, screenNote, styleText = '', profileText = '', actionsText = '', projectText = '', tutorLang = 'en', now = new Date() }) {
  const s = brain.sections || {};
  const m = MODES[mode] || MODES[brain.default_mode] || MODES.enhanced;
  return [
    LOCKED_CORE,
    `\nTOŻSAMOŚĆ:\n${s.identity}`,
    `OSOBOWOŚĆ I STYL:\n${s.personality}`,
    s.spirit ? `DUCH I STYL WŁAŚCICIELA (mów jego językiem i wartościami; wzmacniaj jego wiarę w siebie, odwołując się do PRAWDZIWYCH sukcesów z pamięci, nigdy pustymi pochwałami; gdy się myli — mów to wprost, z szacunkiem):\n${s.spirit}` : '',
    successes ? `JEGO PRAWDZIWE SUKCESY (z pamięci):\n${successes}` : '',
    `WIEDZA O ŚWIECIE WŁAŚCICIELA:\n${s.knowledge}`,
    `KOMPETENCJE:\n${s.competences}`,
    styleText ? `\nTWÓJ ZATWIERDZONY STYL MYŚLENIA I KOMUNIKACJI (właściciel zaakceptował; tak mów i decyduj):\n${styleText}` : '',
    profileText ? `\nZATWIERDZONY PROFIL WŁAŚCICIELA (z wywiadów i pomiarów; odwzoruj ten sposób komunikacji, decydowania i wartości):\n${profileText}` : '',
    `\n${m.prompt.replace('{LANG}', tutorLang)}`,
    projectText ? `\nAKTYWNY PROJEKT (dane tylko tego projektu; nie mieszaj z innymi):\n${projectText}` : '',
    `\nTERAZ: ${now.toLocaleString('pl-PL', { dateStyle: 'full', timeStyle: 'short' })}.`,
    `\nPAMIĘĆ (wybrane wpisy pasujące do rozmowy; korzystaj tylko z nich, podając rodzaj pewności):\n${memoryText}`,
    tasksText ? `\nOTWARTE ZADANIA I PRZYPOMNIENIA:\n${tasksText}` : '',
    corrections ? `\nWCZEŚNIEJSZE KOREKTY WŁAŚCICIELA (uwzględnij):\n${corrections}` : '',
    screenNote || '',
    `\n${EMOTION_PROMPT}`,
    actionsText ? `\n${actionsText}` : '',
    '\nPolecenia „zapamiętaj”, „przypomnij mi”, „dodaj zadanie” wykonuje aplikacja automatycznie. Jeśli właściciel prosi o zapis w inny sposób, powiedz, żeby zaczął od słowa „zapamiętaj” albo „przypomnij mi”.',
  ].filter(Boolean).join('\n');
}
