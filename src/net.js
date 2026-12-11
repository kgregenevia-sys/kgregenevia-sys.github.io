// Transport HTTP: w aplikacji na telefonie zapytania idą natywnie (CapacitorHttp — bez ograniczeń CORS przeglądarki,
// wymagane np. przez API Resend), w przeglądarce i testach przez fetch. Jeden punkt kontroli: blokady, limit czasu, błędy.
let override = null;
export function _setTransport(fn) { override = fn; }
const native = () => { const C = globalThis.Capacitor; return C?.isNativePlatform?.() && C.Plugins?.CapacitorHttp ? C.Plugins.CapacitorHttp : null; };

export class HttpError extends Error {
  constructor(status, body, url) { super(`HTTP ${status}${body ? `: ${String(typeof body === 'string' ? body : JSON.stringify(body)).slice(0, 300)}` : ''}`); this.status = status; this.body = body; this.url = url; }
}

/** request(url, { method, headers, json, body, timeoutMs, raw }) → { status, data, headers } (data: JSON albo tekst). */
export async function request(url, { method = 'GET', headers = {}, json, body, timeoutMs = 60000, raw = false } = {}) {
  const h = { ...headers }; let payload = body;
  if (json !== undefined) { h['content-type'] = 'application/json'; payload = JSON.stringify(json); }
  if (override) return check(await override(url, { method, headers: h, body: payload }), url);
  const n = native();
  if (n) {
    const r = await n.request({ url, method, headers: h, data: payload, connectTimeout: timeoutMs, readTimeout: timeoutMs, responseType: raw ? 'arraybuffer' : 'text' });
    let data = r.data; if (!raw && typeof data === 'string') { try { data = JSON.parse(data); } catch {} }
    if (raw && typeof data === 'string') { const bin = atob(data); data = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) data[i] = bin.charCodeAt(i); }
    return check({ status: r.status, data, headers: r.headers || {} }, url);
  }
  const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const r = await fetch(url, { method, headers: h, body: payload, signal: ctl.signal });
    let data;
    if (raw) data = new Uint8Array(await r.arrayBuffer());
    else { const txt = await r.text(); try { data = txt ? JSON.parse(txt) : null; } catch { data = txt; } }
    return check({ status: r.status, data, headers: Object.fromEntries(r.headers.entries()) }, url);
  } catch (e) {
    if (e instanceof HttpError) throw e;
    throw Object.assign(new Error(e.name === 'AbortError' ? 'Przekroczono czas połączenia.' : `Brak połączenia (${e.message}).`), { status: 0, network: true });
  } finally { clearTimeout(t); }
}
function check(r, url) { if (r.status < 200 || r.status >= 300) { const e = new HttpError(r.status, r.data, url); e.headers = r.headers || {}; throw e; } return r; }
