// Panel „Mój głos” (ORDER 002, sekcja 10): stan serwera, model, próbki, jakość, języki przetestowane i nie,
// głos zastępczy, czas generowania, przyczyna błędu, infrastruktura i autostart, usuwanie próbek (PIN).
import { h, toast, sec, fmtDate } from './kit.js';
import * as apihub from '../apihub.js';
import { LANGS } from '../lang.js';

const name = (l) => `${LANGS[l]?.flag || ''} ${LANGS[l]?.label || l}`;

import * as latency from '../latency.js';
import * as store from '../store.js';
function latencyBox() {
  const st = latency.stats(); const mx = latency.matrix().filter((r) => r.reply || r.spoken || r.clone);
  const ms = (x) => (x == null ? '—' : x >= 1000 ? `${(x / 1000).toFixed(1)} s` : `${x} ms`);
  return h('div', { class: 'card', 'data-latency': '' }, h('b', {}, '⏱ Rozmowa na żywo — pomiary i języki'),
    h('div', { class: 'muted' }, 'Liczone z Twoich prawdziwych rozmów: czas do pierwszych słów modelu, do startu mowy i całej odpowiedzi. Język oznaczam jako działający dopiero, gdy udało się w nim odpowiedzieć i mówić.'),
    st.length ? h('table', { class: 'tbl' }, h('tr', {}, ...['Język', 'Tury', 'Pierwsze słowa', 'Start mowy', 'Całość', 'Klon głosu'].map((x) => h('th', {}, x))),
      ...st.map((s) => h('tr', {}, h('td', {}, s.label), h('td', {}, `${s.ok}/${s.turns}`), h('td', {}, ms(s.first_token_ms)), h('td', {}, ms(s.first_speech_ms)), h('td', {}, ms(s.total_ms)), h('td', {}, s.clone ? `${s.cloneOk}/${s.clone} · ${ms(s.clone_ms)}` : '—'))))
      : h('div', { class: 'muted' }, 'Brak pomiarów — porozmawiaj z ALTER głosem.'),
    mx.length ? h('div', { 'data-langs': '' }, h('div', { style: 'height:6px' }), ...mx.map((r) => h('div', {}, `${r.verified ? '✓' : '◐'} ${r.label}: odpowiedź ${r.reply ? '✓' : '—'} · mowa ${r.spoken ? '✓' : '—'} · rozpoznanie głosu ${r.voiceIn ? '✓' : '—'} · Twój klon ${r.clone ? '✓' : '—'}`)),
      h('div', { class: 'muted' }, 'Pozostałe języki: nie sprawdzono — nie deklaruję ich działania.')) : null);
}
export function renderVoicePanel(app) {
  return (m) => {
    const box = h('div', {}, h('div', { class: 'muted' }, 'Sprawdzam serwer głosu…'));
    const vs = apihub.voiceServer();
    const vh = store.get('settings', 'voiceHealth')?.value;
    if (vh) m.append(h('div', { class: vh.commercial_use ? 'card' : 'warn-box', 'data-voice-license': vh.commercial_use ? 'ok' : 'noncommercial' }, vh.commercial_use
      ? `Silnik głosu: ${vh.engine} · licencja ${vh.license} — użycie komercyjne dozwolone.`
      : `Silnik głosu: ${vh.engine} · licencja ${vh.license} — WYŁĄCZNIE użycie niekomercyjne. Do wiadomości handlowych Twoim głosem przełącz serwer na Chatterbox (MIT): start-voice-windows.ps1 -Engine chatterbox.`));
    m.append(latencyBox());
    m.append(h('h2', {}, 'Mój głos'),
      h('div', { class: 'card', style: 'border-color:var(--gold)' }, h('b', {}, 'Infrastruktura'), h('div', { class: 'muted' }, 'Klon Twojego głosu działa na OSOBNYM komputerze z serwerem głosu (XTTS-v2, ok. 4 GB RAM, najlepiej z kartą graficzną). Telefon sam go nie uruchomi. Serwer startuje automatycznie (systemd / Docker / Harmonogram zadań Windows — pliki w server/voice) — nie musisz niczego uruchamiać ręcznie przy każdym użyciu.'),
        h('div', { class: 'muted' }, `Głos zastępczy, gdy serwer jest niedostępny: głos systemu telefonu (NIE Twój głos).`),
        h('div', { class: 'muted' }, `Licencja modelu XTTS-v2: niekomercyjna (CPML).`)),
      box, h('button', { style: 'width:100%;margin-top:8px', onclick: () => app.go('apihub') }, 'Ustawienia silników i adres serwera →'));
    if (!vs) { box.replaceChildren(h('div', { class: 'card err' }, 'Serwer głosu: NIESKONFIGUROWANY — podaj adres i token w ustawieniach silników. Do tego czasu ALTER mówi głosem systemu.')); return; }
    (async () => {
      const [hl, dg] = await Promise.all([apihub.voiceServerHealth(), apihub.voiceDiag()]);
      const ls = apihub.languageStatus(hl.languages || []); const tests = apihub.langTests();
      const row = (k, v, bad) => h('div', { class: 'row' }, h('div', { class: 'grow muted' }, k), h('b', { style: bad ? 'color:var(--danger-text)' : '' }, v));
      const langRow = (l) => { const t = tests[l] || {}; return h('div', { class: 'row voice-lang', style: 'align-items:center' }, h('div', { class: 'grow' }, name(l), h('div', { class: 'muted' }, t.at ? `${t.generated ? `wygenerowano ${fmtDate(t.at)} · ${t.ms} ms · ${t.quality?.seconds?.toFixed?.(1) ?? '?'} s · ${t.technicalOk ? 'sygnał poprawny' : 'sygnał podejrzany'}` : `błąd: ${t.error}`}${t.approved === true ? ' · ZAAKCEPTOWANY przez Ciebie' : t.approved === false ? ' · odrzucony przez Ciebie' : ''}` : 'nieprzetestowany')),
        h('button', { class: 'shrink', onclick: async (e) => { e.target.disabled = true; try { const r = await apihub.testLanguage(l); const a = new Audio(URL.createObjectURL(r.blob)); a.play().catch(() => {}); app.ui.voiceListen = l; app.renderTab(); } catch (err) { toast(err.message); app.renderTab(); } } }, 'Testuj'),
        t.generated && t.approved == null ? [h('button', { class: 'shrink primary', onclick: async () => { await apihub.approveLanguage(l, true); app.renderTab(); } }, 'Brzmi dobrze'), h('button', { class: 'shrink danger', onclick: async () => { await apihub.approveLanguage(l, false); app.renderTab(); } }, 'Źle')] : null); };
      box.replaceChildren(
        sec('Stan', row('Serwer', hl.ok || hl.model_loaded != null ? 'dostępny' : `niedostępny (${hl.reason || '?'})`, !(hl.ok || hl.model_loaded != null)),
          row('Model głosu', hl.model_loaded ? 'załadowany' : hl.model_loaded === false ? `nie załadowany: ${hl.model_error || '?'}` : '—', hl.model_loaded === false),
          row('Moje próbki', hl.samples != null ? `${hl.samples} (${hl.seconds} s)` : '—', !hl.samples),
          row('Brakujące próbki po restarcie', hl.missing_samples?.length ? hl.missing_samples.length : 0, hl.missing_samples?.length > 0),
          row('Klon gotowy', hl.ok ? 'tak' : 'nie', !hl.ok),
          hl.last_error ? row('Ostatni błąd', `${hl.last_error.error} (${fmtDate(hl.last_error.at)})`, true) : null,
          (hl.warnings || []).map((w) => h('div', { class: 'muted', style: 'color:var(--warn)' }, `⚠ ${w}`))),
        sec('Czas generowania', Object.keys(hl.stats || {}).length ? Object.entries(hl.stats).map(([l, s]) => row(name(l === 'zh-cn' ? 'zh' : l), `śr. ${s.avg_ms} ms · ostatnio ${s.last_ms} ms · ${s.count}×`)) : h('div', { class: 'muted' }, 'Brak generowań od startu serwera.')),
        sec('Tryb głosu', h('select', { onchange: async (e) => { await apihub.setHub({ voiceStyle: e.target.value }); toast('Tryb głosu zapisany.'); } }, Object.entries(apihub.VOICE_STYLES).map(([k, v]) => h('option', { value: k, ...((apihub.hub().voiceStyle || 'naturalny') === k ? { selected: true } : {}) }, v)))),
        sec(`Języki — zaakceptowane: ${ls.approved.length} · do odsłuchu: ${ls.generated.length} · nieprzetestowane: ${ls.untested.length}`,
          h('div', { class: 'muted', style: 'margin-bottom:4px' }, 'Język uznajemy za obsługiwany dopiero po rzeczywistym wygenerowaniu i Twoim odsłuchu („Brzmi dobrze”).'),
          ['approved', 'generated', 'rejected', 'failed', 'untested'].flatMap((k) => ls[k]).map(langRow)),
        dg.ok ? sec('Diagnostyka serwera', row('Katalog próbek', `${dg.voice_dir} ${dg.voice_dir_writable ? '(zapis OK)' : '(TYLKO ODCZYT)'}`, !dg.voice_dir_writable), row('Wolne miejsce', `${dg.disk_free_gb} GB`), row('Urządzenie', `${dg.device} · wątki ${dg.threads}`), row('Manifest próbek', `${dg.manifest?.length || 0} wpisów`)) : null,
        sec('Usuwanie próbek', h('div', { class: 'muted' }, 'Usuwa wszystkie nagrania Twojego głosu z serwera (nieodwracalne). Klon przestanie działać.'),
          h('button', { class: 'danger', style: 'margin-top:6px', onclick: async () => { if (!(await app.pinGate('Usunięcie wszystkich próbek głosu — PIN'))) return; try { const r = await apihub.deleteVoiceSamples(); toast(`Usunięto próbek: ${r.deleted}.`); app.renderTab(); } catch (e) { toast(e.message); } } }, 'Usuń wszystkie próbki głosu (PIN)')));
    })();
  };
}
