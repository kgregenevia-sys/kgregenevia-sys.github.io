// ALTER AI — Floating Human: pływająca głowa nad innymi aplikacjami (Android).
// Prawdziwe okno systemowe (TYPE_APPLICATION_OVERLAY) + usługa pierwszoplanowa z widocznym powiadomieniem.
// iOS nie pozwala na okna nad innymi aplikacjami — tam docelowo Picture-in-Picture / Live Activity.
import { Capacitor, registerPlugin } from '@capacitor/core';

const FloatingHuman = registerPlugin('FloatingHuman');
export const supported = () => Capacitor.getPlatform() === 'android';

export async function hasPermission() {
  if (!supported()) return false;
  return (await FloatingHuman.canDrawOverlays()).granted;
}
export async function requestPermission() { if (supported()) await FloatingHuman.requestPermission(); }
export async function show(imageBase64, size = 150) {
  if (!supported()) throw new Error('Pływające okno działa tylko w aplikacji Android.');
  if (!(await hasPermission())) throw new Error('Brak zgody „Wyświetlanie nad innymi aplikacjami”.');
  return FloatingHuman.show({ imageBase64: imageBase64 || '', size });
}
export async function hide() { if (supported()) await FloatingHuman.hide(); }
export async function isShowing() { return supported() ? (await FloatingHuman.isShowing()).showing : false; }
export async function setState(state) { if (supported()) { try { await FloatingHuman.setState({ state }); } catch { /* okno zamknięte */ } } }
export async function onEvent(fn) {
  if (!supported()) return;
  await FloatingHuman.addListener('bubbleTap', () => fn('tap'));
  await FloatingHuman.addListener('bubbleMute', (d) => fn('mute', d));
  await FloatingHuman.addListener('bubbleClosed', () => fn('closed'));
}

// ---------- ALTER widzi ekran (Android, usługa dostępności) ----------
export async function screenStatus() { return supported() ? FloatingHuman.screenStatus() : { enabled: false, connected: false, unsupported: true }; }
export async function openAccessibilitySettings() { if (supported()) await FloatingHuman.openAccessibilitySettings(); }
export async function openAppDetails() { if (supported()) await FloatingHuman.openAppDetails(); }
export async function getScreen() { return supported() ? FloatingHuman.getScreen() : null; }
