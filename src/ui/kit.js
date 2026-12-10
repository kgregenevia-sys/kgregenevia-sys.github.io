// ALTER AI — wspólne elementy interfejsu (używane przez main.js i moduły ekranów w src/ui/).
// append/replaceChildren przyjmują też tablice i pomijają null/false (cała klasa błędów „[object HTMLDivElement]” / „null”).
{
  const norm = (k) => k.flat(Infinity).filter((x) => x != null && x !== false);
  const ap = Element.prototype.append, rc = Element.prototype.replaceChildren;
  Element.prototype.append = function (...k) { return ap.apply(this, norm(k)); };
  Element.prototype.replaceChildren = function (...k) { return rc.apply(this, norm(k)); };
}
export function h(tag, attrs = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === false || v == null) continue;
    if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === 'class') el.className = v;
    else if (k === 'value') el.value = v;
    else if (k === 'checked') el.checked = !!v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat(Infinity)) if (kid != null && kid !== false) el.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
  return el;
}
export function toast(text, ms = 3200) {
  const t = h('div', { class: 'toast' }, text);
  document.body.append(t);
  setTimeout(() => t.remove(), ms);
}
export const fmtDate = (s) => (s ? new Date(s).toLocaleString('pl-PL', { day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit' }) : '—');

export const sec = (title, ...kids) => h('div', { class: 'card' }, h('b', {}, title), h('div', { style: 'height:6px' }), ...kids);
export const hubItem = (ic, t, d, fn) => h('div', { class: 'card hubitem', onclick: fn }, h('div', { class: 'ic' }, ic), h('div', {}, h('div', { style: 'font-weight:600' }, t), h('div', { class: 'muted' }, d)));
