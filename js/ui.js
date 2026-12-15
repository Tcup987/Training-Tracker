// Small DOM and date helpers shared by the views.
export const $ = s => document.querySelector(s);
export const $$ = s => [...document.querySelectorAll(s)];
export const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
export const clone = o => JSON.parse(JSON.stringify(o));
export const cap = s => s[0].toUpperCase() + s.slice(1);

export const today = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
export { addD } from './calc.js';
export const daysB = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);
export const fdm = ms => new Date(ms).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
export const fd = s => s ? fdm(Date.parse(s + 'T00:00')) : '';

let tt;
export function toast(m, err) {
  const t = $('#toast'); if (!t) return;
  t.textContent = m; t.className = err ? 'err' : ''; t.style.display = 'block';
  clearTimeout(tt); tt = setTimeout(() => { t.style.display = 'none'; }, err ? 6000 : 2500);
}

// grow a one-line textarea to at most two lines
export const fit = t => { t.style.height = 'auto'; t.style.height = Math.min(Math.max(t.scrollHeight + 2, 30), 48) + 'px'; };
