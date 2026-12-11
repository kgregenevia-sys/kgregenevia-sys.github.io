// Odblokowanie biometrią (Android Keystore + BiometricPrompt, wtyczka natywna SecureUnlock).
// Dane nadal szyfruje klucz z PIN-u — biometria tylko bezpiecznie przechowuje PIN w sprzętowym magazynie kluczy,
// więc włączenie/wyłączenie nie zmienia zaszyfrowanych danych (bezpieczna migracja z poprzednich wersji).
// PIN zawsze działa jako odblokowanie awaryjne.
import * as store from './store.js';

let injected = null; // testy / inne platformy
export function _setPlugin(p) { injected = p; }
function plugin() {
  if (injected) return injected;
  if (globalThis.AlterSecureUnlock) return globalThis.AlterSecureUnlock;
  const C = globalThis.Capacitor;
  if (C?.isNativePlatform?.() && C.registerPlugin) return (injected = C.registerPlugin('SecureUnlock'));
  return null;
}

const REASONS = {
  web: 'Ta wersja działa w przeglądarce — biometria jest dostępna tylko w aplikacji na telefonie.',
  android_too_old: 'Biometria z kluczem sprzętowym wymaga Androida 9 lub nowszego.',
  not_enrolled: 'W telefonie nie ma zapisanego odcisku palca ani twarzy (Ustawienia Androida → Bezpieczeństwo).',
  no_hardware: 'Ten telefon nie ma czytnika biometrycznego klasy „silna”.',
};
export const reasonText = (r) => REASONS[r] || (r ? `Biometria niedostępna (${r}).` : '');

/** Stan bez odblokowania (ekran PIN-u): dostępność sprzętu + czy włączono. */
export async function status() {
  const p = plugin();
  const enabled = !!(await store.getMeta('biometric_enabled'));
  if (!p) return { available: false, reason: 'web', enabled, enrolled: false };
  try { const s = await p.isAvailable(); return { available: !!s.available, reason: s.reason, enrolled: !!s.enrolled, enabled: enabled && !!s.enrolled }; }
  catch (e) { return { available: false, reason: e.code || e.message, enabled: false, enrolled: false }; }
}

/** Włączenie: tylko po poprawnym PIN-ie; PIN trafia do Keystore (zaszyfrowany, wymaga biometrii). */
export async function enable(pin) {
  if (!(await store.verifyPin(pin))) throw Object.assign(new Error('Nieprawidłowy PIN.'), { code: 'BAD_PIN' });
  const p = plugin(); if (!p) throw Object.assign(new Error(reasonText('web')), { code: 'web' });
  const s = await p.isAvailable(); if (!s.available) throw Object.assign(new Error(reasonText(s.reason)), { code: s.reason });
  await p.enroll({ secret: pin });
  await store.putMeta('biometric_enabled', true);
  await store.logEvent('security.biometric_enabled', { keystore: 'AndroidKeyStore', key: 'AES-256-GCM', invalidatedByNewEnrollment: true });
  return true;
}

export async function disable() {
  const p = plugin(); if (p) { try { await p.disable(); } catch {} }
  await store.putMeta('biometric_enabled', false);
  if (store.isUnlocked?.()) await store.logEvent('security.biometric_disabled');
}

/**
 * Odblokowanie biometrią. Zwraca { ok } albo { fallback: 'pin', reason, message } — wtedy ekran zostaje przy PIN-ie.
 * Unieważniony klucz (nowy odcisk w systemie) wyłącza biometrię na stałe, aż do ponownego włączenia PIN-em.
 */
export async function unlock() {
  const p = plugin(); if (!p) return { fallback: 'pin', reason: 'web', message: reasonText('web') };
  try {
    const r = await p.unlock();
    await store.unlock(r.secret);
    await store.logEvent('security.unlock', { method: 'biometria' });
    return { ok: true };
  } catch (e) {
    const code = e.code || '';
    if (code === 'invalidated' || code === 'not_enrolled') await store.putMeta('biometric_enabled', false);
    if (/nieprawidłowy pin|wrong pin|decrypt/i.test(e.message || '')) { await disable(); return { fallback: 'pin', reason: 'stale', message: 'Zapisany PIN nie pasuje — biometria wyłączona. Odblokuj PIN-em i włącz ją ponownie.' }; }
    return { fallback: 'pin', reason: code || 'error', message: code === 'pin_fallback' ? '' : (e.message || 'Biometria nie powiodła się — użyj PIN-u.') };
  }
}
