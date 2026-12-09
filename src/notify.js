// ALTER AI — przypomnienia. W aplikacji Android/iOS: systemowe powiadomienia lokalne
// (działają przy zamkniętej aplikacji, bez serwera). W przeglądarce: tylko przy otwartej karcie.
import { Capacitor } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';

const native = () => Capacitor.isNativePlatform();
const webTimers = new Map();
let onFire = () => {};

// Identyfikator powiadomienia musi być liczbą całkowitą (32 bity).
export function notifId(taskId) {
  let h = 0;
  for (const c of String(taskId)) h = (h * 31 + c.charCodeAt(0)) | 0;
  return Math.abs(h) % 2_000_000_000 || 1;
}

export async function init(handler) {
  onFire = handler || onFire;
  if (native()) {
    await LocalNotifications.addListener('localNotificationActionPerformed', (e) => onFire(e.notification?.extra?.taskId, 'tap'));
    await LocalNotifications.addListener('localNotificationReceived', (e) => onFire(e.extra?.taskId, 'received'));
  }
}

export async function permissionState() {
  if (native()) {
    const p = await LocalNotifications.checkPermissions();
    let exact = 'nieznane';
    try { const s = await LocalNotifications.checkExactNotificationSetting(); exact = s.exact_alarm; } catch { /* starszy Android / iOS */ }
    return { display: p.display, exact };
  }
  return { display: typeof Notification !== 'undefined' ? Notification.permission : 'unsupported', exact: 'n/d' };
}

export async function requestPermission() {
  if (native()) {
    const p = await LocalNotifications.requestPermissions();
    try {
      const s = await LocalNotifications.checkExactNotificationSetting();
      if (s.exact_alarm !== 'granted') await LocalNotifications.changeExactNotificationSetting();
    } catch { /* brak na iOS */ }
    return p.display;
  }
  if (typeof Notification === 'undefined') return 'unsupported';
  return Notification.requestPermission();
}

export async function scheduleTask(task) {
  const at = new Date(task.remind_at);
  if (!(at > new Date())) return { scheduled: false, reason: 'termin już minął', channel: null };
  try {
    if (native()) {
      const perm = await LocalNotifications.checkPermissions();
      if (perm.display !== 'granted') {
        const r = await LocalNotifications.requestPermissions();
        if (r.display !== 'granted') return { scheduled: false, reason: 'brak zgody na powiadomienia', channel: null };
      }
      const id = notifId(task.id);
      await LocalNotifications.schedule({
        notifications: [{
          id, title: 'ALTER — przypomnienie', body: task.title, largeBody: task.title,
          schedule: { at, allowWhileIdle: true }, extra: { taskId: task.id }, channelId: 'alter-reminders',
        }],
      });
      const pending = await LocalNotifications.getPending();
      const ok = pending.notifications.some((n) => n.id === id);
      return { scheduled: ok, reason: ok ? '' : 'system nie potwierdził zaplanowania', channel: 'system', id };
    }
    if (typeof Notification !== 'undefined' && Notification.permission === 'default') Notification.requestPermission().catch(() => {}); // bez blokowania
    const ms = at - Date.now();
    if (ms > 2_147_000_000) return { scheduled: false, reason: 'w przeglądarce maks. ~24 dni do przodu', channel: null };
    clearTimeout(webTimers.get(task.id));
    webTimers.set(task.id, setTimeout(() => {
      if (typeof Notification !== 'undefined' && Notification.permission === 'granted') new Notification('ALTER — przypomnienie', { body: task.title });
      onFire(task.id, 'received');
    }, ms));
    return { scheduled: true, reason: '', channel: 'web' };
  } catch (e) {
    return { scheduled: false, reason: String(e.message || e), channel: null };
  }
}

export async function cancelTask(task) {
  if (native()) { try { await LocalNotifications.cancel({ notifications: [{ id: notifId(task.id) }] }); } catch { /* brak */ } }
  clearTimeout(webTimers.get(task.id));
  webTimers.delete(task.id);
}

export async function createChannel() {
  if (native() && Capacitor.getPlatform() === 'android') {
    try { await LocalNotifications.createChannel({ id: 'alter-reminders', name: 'Przypomnienia ALTER', importance: 5, visibility: 1, vibration: true }); } catch { /* istnieje */ }
  }
}

/** Po starcie: ponownie planuje przyszłe przypomnienia (np. w przeglądarce po odświeżeniu). */
export async function rescheduleAll(tasks) {
  const out = [];
  for (const t of tasks) {
    if (t.remind_at && !['wykonane', 'zweryfikowane', 'anulowane'].includes(t.status) && new Date(t.remind_at) > new Date()) {
      if (native()) {
        const pending = await LocalNotifications.getPending();
        if (pending.notifications.some((n) => n.id === notifId(t.id))) continue;
      }
      out.push({ id: t.id, ...(await scheduleTask(t)) });
    }
  }
  return out;
}

/** Codzienny briefing — systemowe powiadomienie o wybranej godzinie, które otwiera aplikację. */
export async function scheduleBriefing(hour) {
  if (!native()) return { scheduled: false, reason: 'tylko w aplikacji na telefonie' };
  await LocalNotifications.cancel({ notifications: [{ id: 777001 }] }).catch(() => {});
  if (hour == null) return { scheduled: false, reason: 'wyłączony' };
  await LocalNotifications.schedule({ notifications: [{ id: 777001, title: 'ALTER — poranny briefing', body: 'Dotknij, a przedstawię Ci dzisiejsze priorytety.', schedule: { on: { hour, minute: 0 }, allowWhileIdle: true }, extra: { taskId: '__briefing__' }, channelId: 'alter-reminders' }] });
  return { scheduled: true };
}
