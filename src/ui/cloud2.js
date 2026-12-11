// ☰ → Infrastruktura (chmura): serwer głosu w Google Cloud Run sterowany z telefonu — bez komputera.
import { h, toast, sec, fmtDate } from './kit.js';
import * as store from '../store.js';
import * as cloud from '../cloud.js';

const usd = (x) => (x == null ? '—' : `${Number(x).toFixed(2)} USD`);
const badge = (state) => h('span', { class: `badge ${state === 'gotowy' ? 'ok' : state === 'zatrzymany' ? '' : 'bad'}` }, state);

export const BIO_POLICY = [
  'Gdzie: Google Cloud Run, region Warszawa (europe-central2). Usługa nie jest publiczna — wpuszcza tylko Twój telefon (token tożsamości Google + token aplikacji).',
  'Transport: wyłącznie HTTPS (TLS). Próbki wysyła telefon, zawsze te same nagrania, na które wyraziłeś zgodę w „Mój głos”.',
  'Przechowywanie: tylko pamięć RAM działającej instancji (katalog tymczasowy w pamięci). Brak dysku, brak bucketa, brak kopii, brak wbudowania w obraz.',
  'Przetwarzanie: z próbek liczony jest wzorzec głosu (także w RAM); synteza zwraca nagranie do telefonu. Treść wypowiedzi i próbki nie są zapisywane w logach.',
  'Usuwanie: przycisk „Usuń próbki z serwera teraz”, automatycznie po 15 min bez pracy, przy STOP i przy każdym wyłączeniu instancji (skala do zera).',
  'Po usunięciu: następna synteza poprosi telefon o ponowne przesłanie próbek — tylko gdy ta zgoda jest włączona.',
  'Wycofanie zgody: wyłącz poniżej — aplikacja przestaje wysyłać próbki do chmury; serwer zachowuje je najwyżej do końca życia instancji (maks. ok. 15 min), a „Usuń teraz” kasuje je natychmiast.',
  'Znak wodny: każde nagranie Chatterbox ma niesłyszalny znak wodny PerTh (oznaczenie treści AI).',
];

export function renderInfra(app) {
  return async (m) => {
    const c = cloud.config(); const ki = cloud.keyInfo(); const last = store.get('settings', 'cloudStatus')?.value;
    const out = h('pre', { class: 'muted', style: 'white-space:pre-wrap;margin-top:6px' });
    const run = async (label, fn, rerender = true) => { out.textContent = label; try { const r = await fn(); if (rerender) app.renderTab(); else out.textContent = typeof r === 'string' ? r : '✓ Gotowe'; } catch (e) { out.textContent = `✗ ${e.message}`; } };
    const pinned = (title, fn) => async () => { const pin = await app.pinGate(title); if (pin) run('Wykonuję…', () => fn(pin)); };

    m.append(h('h2', {}, 'Infrastruktura (chmura)'),
      h('div', { class: 'muted', style: 'margin-bottom:8px' }, 'Serwer głosu działa w chmurze, a Ty sterujesz nim z telefonu: stan, koszty, start, stop, diagnostyka. Żadna podstawowa funkcja nie wymaga komputera.'),
      cloud.frozen() ? h('div', { class: 'card err' }, '🛑 STOP awaryjny jest włączony — aplikacja nie wywołuje chmury.', h('button', { class: 'shrink', style: 'margin-left:8px', onclick: pinned('Zdjęcie STOP awaryjnego — PIN', (p) => cloud.unfreeze(p)) }, 'Zdejmij (PIN)')) : null,

      wizardCard(app, run, pinned),
      sec('☁ Dostawca i usługa',
        h('div', { class: 'seg' }, Object.entries(cloud.PROVIDERS).map(([k, p]) => h('button', { class: c.provider === k ? 'on' : '', onclick: async () => { await cloud.setConfig({ provider: k }); app.renderTab(); } }, p.label))),
        h('div', { class: 'muted', style: 'margin:6px 0' }, cloud.PROVIDERS[c.provider]?.note),
        c.provider === 'gcp-cloudrun'
          ? h('div', { class: 'muted' }, `Projekt: ${c.project || '— (z klucza)'} · region: ${c.region} · usługa: ${c.service} · ${c.vcpu} vCPU / ${c.memGib} GiB · 0–1 instancja`)
          : h('div', {}, h('input', { placeholder: 'https://adres-serwera-glosu', value: c.url || '', onchange: async (e) => { await cloud.setConfig({ url: e.target.value.trim() }); } })),
        h('label', { class: 'row', style: 'margin-top:8px' }, h('input', { type: 'checkbox', checked: !!c.useForVoice, onchange: async (e) => { await cloud.setConfig({ useForVoice: e.target.checked }); toast(e.target.checked ? 'Mój głos korzysta teraz z serwera w chmurze.' : 'Mój głos korzysta z serwera ustawionego w „Głos ALTER”.'); app.renderTab(); } }), h('span', {}, 'Używaj tego serwera dla „Mój głos”'))),

      sec('Stan serwera',
        h('div', { class: 'row' }, h('span', { class: 'grow' }, last ? h('span', {}, badge(last.state), ` ${last.revision || ''}`) : 'Nie sprawdzono'), h('span', { class: 'muted' }, last ? fmtDate(last.at) : '')),
        last?.url ? h('div', { class: 'muted', style: 'word-break:break-all' }, last.url) : null,
        last?.message && last.state === 'błąd' ? h('div', { class: 'warn-box' }, last.message) : null,
        h('div', { class: 'row', style: 'margin-top:8px;flex-wrap:wrap;gap:6px' },
          h('button', { onclick: () => run('Sprawdzam…', async () => { const s = await cloud.status(); return `${s.state}${s.stoppedBy ? ` (${s.stoppedBy})` : ''}\n${s.url || ''}\nobraz: ${s.image || '—'}`; }) }, 'Odśwież'),
          h('button', { class: 'primary', onclick: pinned('Uruchomienie serwera w chmurze — PIN', (p) => cloud.start(p)) }, '▶ Start (PIN)'),
          h('button', { onclick: pinned('Zatrzymanie serwera w chmurze — PIN', (p) => cloud.stop(p)) }, '⏸ Stop (PIN)'),
          h('button', { class: 'danger', onclick: () => run('STOP awaryjny…', async () => { const r = await cloud.emergencyStop(); toast(`🛑 Aplikacja: ${r.local}. Serwer: ${r.remote || 'brak połączenia — zatrzyma go wyłącznik budżetu'}.`, 6000); }) }, '🛑 STOP awaryjny')),
        out),

      sec('Koszty i twardy limit', h('div', { id: 'cl-costs', class: 'muted' }, 'Ładuję…'),
        h('div', { class: 'muted', style: 'margin-top:6px' }, `Trzy zabezpieczenia: (1) maks. 1 instancja i 1 żądanie naraz; (2) licznik w serwerze odmawia pracy po ${c.limitUsd} USD mocy obliczeniowej w miesiącu — zanim cokolwiek policzy; (3) budżet ${c.budgetUsd} USD: przy 100% funkcja w chmurze wyłącza serwer (skala 0). Dane Google o kosztach spływają z opóźnieniem — dlatego decyduje licznik (1)–(2), a budżet (3) jest siatką bezpieczeństwa.`)),

      sec('Diagnostyka',
        h('div', { class: 'row', style: 'gap:6px;flex-wrap:wrap' },
          h('button', { onclick: () => run('Diagnozuję…', async () => (await cloud.diagnostics()).map((s) => `${s.ok ? '✓' : '✗'} ${s.name}: ${s.detail} (${s.ms} ms)`).join('\n'), false) }, 'Sprawdź (bez budzenia serwera)'),
          h('button', { onclick: () => run('Budzę serwer i sprawdzam (ok. 1–2 min, ok. 0,02 USD)…', async () => (await cloud.diagnostics({ wake: true })).map((s) => `${s.ok ? '✓' : '✗'} ${s.name}: ${s.detail} (${s.ms} ms)`).join('\n'), false) }, 'Pełny test (budzi serwer)'))),

      sec('Wersje serwera — aktualizacja i powrót', h('div', { id: 'cl-revs', class: 'muted' }, 'Lista wersji: „Pokaż”.'),
        h('div', { class: 'row', style: 'gap:6px;margin-top:6px;flex-wrap:wrap' },
          h('button', { onclick: async () => { const box = m.querySelector('#cl-revs'); box.textContent = 'Ładuję…'; try { const rv = await cloud.revisions(); box.replaceChildren(...rv.slice(0, 6).map((v) => h('div', { class: 'row list-item' }, h('div', { class: 'grow' }, `${v.name} · ${v.image.split(':').pop()} · ${fmtDate(v.created)}${v.ready ? '' : ' · nieaktywna'}`), h('button', { class: 'shrink', onclick: pinned(`Powrót do wersji ${v.name} — PIN`, (p) => cloud.rollback(v.name, p)) }, 'Przywróć')))); } catch (e) { box.textContent = `✗ ${e.message}`; } } }, 'Pokaż'),
          h('button', { onclick: async () => { const img = prompt('Adres nowego obrazu (REGION-docker.pkg.dev/PROJEKT/alter/voice:WERSJA):'); if (!img) return; const pin = await app.pinGate('Aktualizacja serwera głosu — PIN'); if (pin) run('Aktualizuję…', () => cloud.updateImage(img.trim(), pin)); } }, 'Aktualizuj do obrazu…'))),

      h('details', { class: 'card' }, h('summary', {}, '🔐 Awaryjnie: klucz konta usługi (niezalecane)'),
        h('div', { class: 'muted', style: 'margin:6px 0' }, 'Domyślnie ALTER łączy się z chmurą Twoim kontem Google — bez stałych kluczy w telefonie. Klucz konta usługi tylko wtedy, gdy logowanie Google jest niemożliwe.'),
        ki ? h('div', {}, `Konto: ${ki.email} · projekt ${ki.project} · klucz ${ki.id}…`) : null,
        h('div', { class: 'row', style: 'gap:6px;margin-top:6px;flex-wrap:wrap' },
          h('label', { class: 'button' }, 'Importuj plik klucza', h('input', { type: 'file', accept: 'application/json,.json', style: 'display:none', onchange: async (e) => { const f = e.target.files?.[0]; if (!f) return; run('Importuję…', async () => { const i = await cloud.importKey(await f.text()); return `✓ Klucz konta ${i.email} zapisany w zaszyfrowanej bazie telefonu.`; }); } })),
          ki ? h('button', { class: 'danger', onclick: pinned('Usunięcie klucza chmury z telefonu — PIN', (p) => cloud.removeKey(p)) }, 'Usuń klucz (PIN)') : null)),

      sec('🧬 Dane biometryczne w chmurze (Twój głos)',
        h('ul', { class: 'muted', style: 'margin:0 0 8px 18px;padding:0' }, BIO_POLICY.map((t) => h('li', {}, t))),
        cloud.consent() ? h('div', {}, `✓ Zgoda udzielona ${fmtDate(cloud.consent().at)} (zasady ${cloud.consent().policy}).`) : h('div', { class: 'warn-box' }, 'Zgoda NIE została udzielona — aplikacja nie wyśle próbek Twojego głosu do chmury.'),
        h('div', { class: 'row', style: 'gap:6px;margin-top:6px;flex-wrap:wrap' },
          cloud.consent()
            ? h('button', { onclick: pinned('Wycofanie zgody na próbki głosu w chmurze — PIN', (p) => cloud.setConsent(false, p)) }, 'Wycofaj zgodę (PIN)')
            : h('button', { class: 'primary', onclick: pinned('Zgoda na przetwarzanie próbek głosu w chmurze (zasady powyżej) — PIN', (p) => cloud.setConsent(true, p)) }, 'Wyrażam zgodę (PIN)'),
          h('button', { onclick: () => run('Usuwam próbki z serwera…', async () => `✓ Usunięto plików: ${(await cloud.purgeRemote()).deleted}`, false) }, 'Usuń próbki z serwera teraz'))),

      sec('Kopia i odtworzenie konfiguracji',
        h('div', { class: 'muted' }, 'Kopia zawiera ustawienia chmury bez sekretów. Klucz telefonu jest w zaszyfrowanej kopii sekretów.'),
        h('div', { class: 'row', style: 'gap:6px;margin-top:6px;flex-wrap:wrap' },
          h('button', { onclick: () => { const b = new Blob([JSON.stringify(cloud.exportConfig(), null, 1)], { type: 'application/json' }); const a = h('a', { href: URL.createObjectURL(b), download: 'alter-chmura-konfiguracja.json' }); a.click(); } }, 'Zapisz kopię'),
          h('label', { class: 'button' }, 'Odtwórz z kopii', h('input', { type: 'file', accept: '.json', style: 'display:none', onchange: async (e) => { const f = e.target.files?.[0]; if (f) run('Odtwarzam…', async () => { await cloud.importConfig(await f.text()); return '✓ Konfiguracja odtworzona.'; }); } })))));

    if (c.provider === 'gcp-cloudrun' && (cloud.signedIn() || ki)) {
      cloud.costs().then((k) => {
        const box = m.querySelector('#cl-costs'); if (!box) return;
        box.replaceChildren(
          h('div', { class: 'row' }, h('span', { class: 'grow' }, `Miesiąc ${k.month}: ${usd(k.total)} z ${usd(k.budgetUsd)} (${k.pct}%)`)),
          h('div', { class: 'bar' }, h('div', { style: `width:${Math.min(100, k.pct)}%` })),
          h('div', {}, `Moc obliczeniowa: ${usd(k.compute)} · koszty stałe (rejestr obrazów): ${usd(k.fixed)} · minuta pracy ≈ ${k.perMinute} USD`),
          h('div', {}, `Licznik serwera: ${k.meter.ok ? `${usd(k.meter.usd_est)} / limit ${usd(k.limitUsd)} · żądań ${k.meter.requests || 0}, odmów ${k.meter.rejected || 0}` : `niedostępny (${k.meter.error})`}`),
          h('div', {}, `Pomiar Google: ${k.usage.ok ? `${k.usage.seconds} s pracy · ${k.usage.requests} żądań · ≈ ${usd(k.usage.usd)}` : `niedostępny (${k.usage.error})`}`));
      }).catch((e) => { const box = m.querySelector('#cl-costs'); if (box) box.textContent = `✗ ${e.message}`; });
    } else { const box = m.querySelector('#cl-costs'); if (box) box.textContent = 'Po zaimportowaniu klucza zobaczysz tu koszty i zużycie.'; }
  };
}

/** Mobilny kreator: każdy krok sprawdzany prawdziwym zapytaniem do Google; instalacja przez wklejenie polecenia w Cloud Shell. */
function wizardCard(app, run, pinned) {
  const w = store.get('settings', 'cloudWizard')?.value; const box = h('div', { 'data-wizard': '' }, w ? h('div', { class: 'muted' }, `Ostatnie sprawdzenie: ${w.done}/${w.total} kroków gotowych`) : h('div', { class: 'muted' }, 'Dotknij „Sprawdź kroki”.'));
  const draw = (steps) => box.replaceChildren(...steps.map((s) => h('div', { class: 'row list-item', 'data-step': s.id }, h('span', { class: s.ok ? 'ok-text' : 'muted' }, s.ok ? '✓' : '○'), h('div', { class: 'grow' }, h('div', {}, s.label), h('div', { class: 'muted' }, s.detail || '')),
    !s.ok && s.action === 'signIn' ? h('button', { class: 'shrink primary', onclick: () => run('Logowanie Google…', async () => { await cloud.signIn(); draw(await cloud.wizard()); }, false) }, 'Zaloguj Google') : null,
    !s.ok && s.action === 'billing' ? h('a', { class: 'button shrink', href: cloud.LINKS.billing(cloud.config().project), target: '_blank', rel: 'noopener' }, 'Włącz rozliczenia') : null,
    !s.ok && s.action === 'consent' ? h('button', { class: 'shrink', onclick: pinned('Zgoda na próbki głosu w chmurze (tylko RAM) — PIN', (p) => cloud.setConsent(true, p)) }, 'Zgoda (PIN)') : null,
    !s.ok && s.action === 'useForVoice' ? h('button', { class: 'shrink', onclick: async () => { await cloud.setConfig({ useForVoice: true }); draw(await cloud.wizard()); } }, 'Włącz') : null)));
  const copy = async (preview) => { const cmd = await cloud.installCommand({ preview }); try { await navigator.clipboard.writeText(cmd); toast(preview ? 'Skopiowano polecenie PODGLĄDU — wklej w Cloud Shell.' : 'Skopiowano polecenie INSTALACJI — wklej w Cloud Shell.', 5000); } catch { toast('Nie udało się skopiować — spróbuj ponownie.'); } };
  return sec('🧭 Kreator chmury (z telefonu)',
    h('div', { class: 'muted', style: 'margin-bottom:6px' }, '1) Zaloguj Google → 2) projekt → 3) rozliczenia → 4) wklej polecenie w Cloud Shell → 5) budżet sprawdzi się sam → 6) zgoda na głos. Płatne zasoby powstają dopiero po wklejeniu polecenia INSTALACJI.'),
    box,
    h('div', { class: 'row', style: 'gap:6px;flex-wrap:wrap;margin-top:8px' },
      h('button', { class: 'primary', onclick: () => run('Sprawdzam kroki w Google…', async () => draw(await cloud.wizard()), false) }, 'Sprawdź kroki'),
      h('button', { onclick: () => copy(true) }, '📋 Polecenie podglądu (bez kosztów)'),
      h('button', { onclick: pinned('Instalacja płatnych zasobów w Google Cloud (limit 8 USD / budżet 10 USD) — PIN', async () => copy(false)) }, '📋 Polecenie instalacji (PIN)'),
      h('a', { class: 'button', href: cloud.LINKS.shell(), target: '_blank', rel: 'noopener' }, 'Otwórz Cloud Shell')));
}
