// ALTER AI — rozpoznawanie poleceń wykonawczych (deterministycznie, bez modelu AI).
// Polecenia „zapamiętaj”, „przypomnij mi”, „co ustaliliśmy”, „dodaj zadanie” działają
// nawet bez kluczy API i zawsze dają rzeczywisty zapis, a nie deklarację modelu.

const WEEKDAYS = {
  'niedziel': 0, 'poniedział': 1, 'poniedzial': 1, 'wtor': 2, 'wtorek': 2, 'środ': 3, 'srod': 3,
  'czwart': 4, 'piąt': 5, 'piat': 5, 'sobot': 6,
};
const MONTHS = {
  'stycz': 0, 'lut': 1, 'marc': 2, 'mar': 2, 'kwiet': 3, 'kwiecień': 3, 'maj': 4, 'czerw': 5,
  'lip': 6, 'sierp': 7, 'wrze': 8, 'paździer': 9, 'pazdzier': 9, 'listopad': 10, 'grud': 11,
};
const NUM_WORDS = {
  'jedną': 1, 'jedna': 1, 'jeden': 1, 'jednego': 1, 'dwie': 2, 'dwa': 2, 'dwóch': 2, 'trzy': 3, 'cztery': 4,
  'pięć': 5, 'piec': 5, 'sześć': 6, 'dziesięć': 10, 'piętnaście': 15, 'dwadzieścia': 20, 'trzydzieści': 30,
  'czterdzieści': 40, 'pół': 0.5,
};
const PART_OF_DAY = { 'rano': 9, 'rankiem': 9, 'przed południem': 11, 'w południe': 12, 'po południu': 15, 'wieczorem': 19, 'wieczór': 19, 'w nocy': 22 };

function num(tok) {
  if (tok == null) return null;
  const t = String(tok).toLowerCase();
  if (/^\d+([.,]\d+)?$/.test(t)) return Number(t.replace(',', '.'));
  return NUM_WORDS[t] ?? null;
}

function setTime(d, h, m) {
  const x = new Date(d);
  x.setHours(h, m || 0, 0, 0);
  return x;
}

function partOfDay(text) {
  for (const [k, h] of Object.entries(PART_OF_DAY)) if (text.includes(k)) return { h, phrase: k };
  return null;
}

/**
 * Wyciąga termin z polskiego tekstu. Zwraca { date, phrase } albo null.
 * Obsługa: „za 15 minut”, „za pół godziny”, „za 2 godziny”, „za 3 dni”, „dziś o 18”,
 * „jutro o 9:30”, „jutro rano”, „pojutrze”, „w piątek o 10”, „15.12 o 14:00”,
 * „15 grudnia o 9”, samo „o 18:30” (dziś, a jeśli minęło — jutro).
 */
export function parseWhen(input, now = new Date()) {
  const text = ' ' + String(input).toLowerCase().replace(/\s+/g, ' ') + ' ';
  let m;

  // za X minut/godzin/dni
  m = text.match(/ za (\d+(?:[.,]\d+)?|pół|jedną|jedna|jeden|dwie|dwa|trzy|cztery|pięć|dziesięć|piętnaście|dwadzieścia|trzydzieści|czterdzieści)? ?(minut[aęy]?|min|godzin[aęy]?|godz|h|dni|dzień|tydzień|tygodni[ea]?)\b/);
  if (m) {
    const n = m[1] ? num(m[1]) : 1;
    const unit = m[2];
    let ms = 0;
    if (/^min/.test(unit)) ms = n * 60_000;
    else if (/^(godz|h)/.test(unit)) ms = n * 3_600_000;
    else if (/^(dni|dzie)/.test(unit)) ms = n * 86_400_000;
    else if (/^tydz|^tygod/.test(unit)) ms = n * 7 * 86_400_000;
    if (ms > 0) return { date: new Date(now.getTime() + ms), phrase: m[0].trim() };
  }

  const timeRe = /(?:o|na) (?:godz(?:inie|\.)? )?(\d{1,2})(?:[:.](\d{2}))?/;
  const tm = text.match(timeRe);
  const pod = partOfDay(text);
  const hour = tm ? Number(tm[1]) : pod ? pod.h : null;
  const minute = tm && tm[2] ? Number(tm[2]) : 0;
  const timePhrase = tm ? tm[0].trim() : pod ? pod.phrase : '';
  if (hour != null && (hour > 23 || minute > 59)) return null;

  // dziś / jutro / pojutrze
  m = text.match(/ (dzisiaj|dziś|dzis|jutro|pojutrze) /);
  if (m) {
    const add = m[1] === 'jutro' ? 1 : m[1] === 'pojutrze' ? 2 : 0;
    const base = new Date(now); base.setDate(base.getDate() + add);
    const d = setTime(base, hour ?? (add ? 9 : Math.min(now.getHours() + 1, 23)), hour != null ? minute : 0);
    return { date: d, phrase: [m[1], timePhrase].filter(Boolean).join(' ') };
  }

  // dzień tygodnia
  m = text.match(/ (?:w |we )?(poniedziałek|poniedzialek|wtorek|środę|srode|środa|czwartek|piątek|piatek|sobotę|sobote|sobota|niedzielę|niedziele|niedziela) /);
  if (m) {
    const key = Object.keys(WEEKDAYS).find((k) => m[1].startsWith(k));
    const target = WEEKDAYS[key];
    const base = new Date(now);
    let diff = (target - base.getDay() + 7) % 7;
    const candidate = setTime(base, hour ?? 9, minute);
    if (diff === 0 && candidate <= now) diff = 7;
    base.setDate(base.getDate() + diff);
    return { date: setTime(base, hour ?? 9, minute), phrase: [m[0].trim(), timePhrase].filter(Boolean).join(' ') };
  }

  // 15.12(.2026) / 15/12
  m = text.match(/ (\d{1,2})[./](\d{1,2})(?:[./](\d{2,4}))? /);
  if (m) {
    const day = Number(m[1]); const mon = Number(m[2]) - 1;
    let year = m[3] ? Number(m[3].length === 2 ? '20' + m[3] : m[3]) : now.getFullYear();
    let d = new Date(year, mon, day, hour ?? 9, minute, 0, 0);
    if (!m[3] && d < now) d = new Date(year + 1, mon, day, hour ?? 9, minute, 0, 0);
    if (d.getMonth() !== mon) return null;
    return { date: d, phrase: [m[0].trim(), timePhrase].filter(Boolean).join(' ') };
  }

  // 15 grudnia
  m = text.match(/ (\d{1,2}) (stycznia|lutego|marca|kwietnia|maja|czerwca|lipca|sierpnia|września|wrzesnia|października|pazdziernika|listopada|grudnia) /);
  if (m) {
    const key = Object.keys(MONTHS).find((k) => m[2].startsWith(k));
    const mon = MONTHS[key];
    let d = new Date(now.getFullYear(), mon, Number(m[1]), hour ?? 9, minute, 0, 0);
    if (d < now) d = new Date(now.getFullYear() + 1, mon, Number(m[1]), hour ?? 9, minute, 0, 0);
    return { date: d, phrase: [m[0].trim(), timePhrase].filter(Boolean).join(' ') };
  }

  // samo „o 18:30” / „wieczorem”
  if (hour != null) {
    let d = setTime(now, hour, minute);
    if (d <= now) d = new Date(d.getTime() + 86_400_000);
    return { date: d, phrase: timePhrase };
  }
  return null;
}

const CATEGORY_HINTS = [
  ['decyzje', /\b(decyzj|zdecydowa|postanowi)/],
  ['ustalenia', /\b(ustali|umówi|umowi|uzgodni|ustalenie)/],
  ['cele', /\b(cel|chcę osiągnąć|chce osiagnac|mój cel|moim celem)/],
  ['pomysły', /\b(pomysł|pomysl|idea|wymyśli)/],
  ['kontakty', /\b(telefon|numer|mail|e-mail|kontakt)\b/],
  ['terminy', /\b(termin|deadline|do dnia|spotkanie)/],
  ['zobowiązania', /\b(obiecał|obiecal|zobowiąza|muszę oddać|musze oddac)/],
  ['preferencje', /\b(wolę|wole|lubię|lubie|nie lubię|preferuj)/],
  ['procedury', /\b(procedur|krok po kroku|zawsze gdy|instrukcj)/],
  ['błędy', /\b(błąd|blad|pomyłk|nie działa)/],
  ['sukcesy', /\b(udało|udalo|sukces|wygra)/],
  ['projekty', /\b(projekt|wdrożeni|wdrozeni)/],
];

export function guessCategory(text) {
  const t = String(text).toLowerCase();
  for (const [cat, re] of CATEGORY_HINTS) if (re.test(t)) return cat;
  return 'ustalenia';
}

function clean(s) {
  return String(s).replace(/\s+/g, ' ').replace(/^[\s,:;–-]+|[\s,;–-]+$/g, '').trim();
}

/**
 * Rozpoznaje polecenie wykonawcze. Zwraca obiekt intencji albo { type: 'chat' }.
 */
export function detectIntent(input, now = new Date()) {
  const raw = String(input || '').trim();
  const t = raw.toLowerCase();
  if (!raw) return { type: 'empty' };

  if (/^(stop|zatrzymaj( się| sie)?|cisza|przestań|przestan|wycisz się|wycisz sie)[.!]?$/.test(t)) return { type: 'stop' };

  let m = raw.match(/^(?:proszę |prosze )?(zapamiętaj|zapamietaj|zanotuj|zapisz sobie|zapisz)(?:[:,]?\s*(?:to|sobie|że|ze|proszę|prosze)(?=[\s:,]))*[:,]?\s+(.+)$/i);
  if (m) {
    const content = clean(m[2]);
    if (content.length < 2) return { type: 'remember_missing' };
    return { type: 'remember', content, category: guessCategory(content) };
  }

  m = raw.match(/^(?:proszę |prosze )?przypomnij(?: mi)?(?: (?:o tym|proszę|prosze))?[:,]?\s+(.+)$/i);
  if (m && !/^(mi )?co (ustalil|ustalaliśmy|ustalalismy)/i.test(m[1])) {
    const rest = m[1];
    const when = parseWhen(rest, now);
    let content = rest;
    if (when?.phrase) content = content.replace(new RegExp(when.phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i'), ' ');
    content = clean(content.replace(/^(że|ze|żeby|zeby|o tym, ?że|o tym ?że|o|aby|by)\s+/i, ''));
    content = clean(content.replace(/^(że|ze|żeby|zeby|o)\s+/i, ''));
    return { type: 'remind', content: content || rest, when: when?.date ?? null, phrase: when?.phrase ?? null };
  }

  m = raw.match(/^(?:proszę |prosze )?(?:usuń|usun|zapomnij|skasuj)(?: (?:tę|te|tą|ta|ten|tę informację|te informacje|informację|informacje|wpis|o tym|o))*(?:[:,]?\s+|\s*$)(.*)$/i);
  if (m && /^(usuń|usun|zapomnij|skasuj)/i.test(raw) && !/^(usuń|usun|skasuj) zadanie/i.test(raw)) return { type: 'forget', query: clean(m[1] || '') };

  m = raw.match(/^(?:zmień|zmien|popraw|aktualizuj)(?: moje| mój| moją| moja)?(?: wcześniejsze| wczesniejsze| poprzednie| stare)?(?: polecenie| ustalenie| instrukcję| instrukcje| zdanie| wpis)?[:,]?\s+(?:na\s+|że\s+|ze\s+)?(.+)$/i);
  if (m && /^(zmień|zmien|popraw|aktualizuj) (moje|mój|moją|moja|wcześniejsze|wczesniejsze|poprzednie|stare|polecenie|ustalenie|instrukcj)/i.test(raw)) return { type: 'change', content: clean(m[1]), category: guessCategory(m[1]) };

  m = t.match(/^dlaczego (?:podjęliśmy|podjelismy|zdecydowaliśmy|zdecydowalismy|wybraliśmy|wybralismy|ustaliliśmy|ustalilismy|postanowiliśmy|postanowilismy)(?: (?:tę|te|tą|ta) decyzję| decyzję| decyzje)?(?: (?:w sprawie|o|odnośnie|odnosnie|na temat|że|ze))?\s*(.*?)\??$/);
  if (m) return { type: 'why', query: clean(m[1] || '') };

  m = raw.match(/^(?:naucz się|naucz sie)(?: tego| tej rzeczy| ode mnie)?[:,]?\s+(.+)$/is);
  if (m) return { type: 'learn', content: clean(m[1]), category: guessCategory(m[1]) };

  m = raw.match(/^(?:dodaj zadanie|nowe zadanie|zadanie)[:,]?\s+(.+)$/i);
  if (m) {
    const when = parseWhen(m[1], now);
    let content = m[1];
    if (when?.phrase) content = content.replace(new RegExp(when.phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i'), ' ');
    return { type: 'task', content: clean(content.replace(/\b(na|do)\s*$/i, '')), due: when?.date ?? null };
  }

  if (/(co (widzisz|masz|jest) na (moim )?ekranie|co (tu|teraz) (jest|widzisz)|spójrz na (mój )?ekran|przeczytaj (mi )?(ekran|to co widzisz)|pomóż mi (z tym|tutaj|w tym)\b|co mam (tu |tutaj )?(zrobić|odpisać|kliknąć|napisać))/.test(t)) return { type: 'screen' };

  m = t.match(/(co (?:ustaliliśmy|ustalilismy|postanowiliśmy|postanowilismy|zdecydowaliśmy|zdecydowalismy|pamiętasz|pamietasz|wiesz|mamy zapisane)(?: (?:w sprawie|na temat|odnośnie|odnosnie|o|w|na))?\s*(.*?)\??)$/);
  if (m) return { type: 'recall', query: clean(m[2] || '') };

  return { type: 'chat' };
}

export function formatDatePL(d) {
  if (!d) return '';
  const date = new Date(d);
  return date.toLocaleString('pl-PL', { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
}
