// Boots main.js with a stubbed DOM: normal start, tab routing, banner, and the recovery screen.
// Run with: node tests/main.smoke.mjs
import assert from 'node:assert/strict';
const els = {}, handlers = {};
const mk = () => ({ innerHTML: '', value: '', textContent: '', hidden: false, style: {}, dataset: {}, clientWidth: 360, className: '', classList: { toggle() { }, add() { }, remove() { } },
  contains: () => false, setAttribute() { }, querySelector: () => null, querySelectorAll: () => [], remove() { }, appendChild() { }, click() { }, onclick: null, onchange: null });
globalThis.document = { querySelector: s => els[s] || (els[s] = mk()), querySelectorAll: () => [], createElement: mk, activeElement: null, visibilityState: 'visible',
  addEventListener(t, f) { handlers[t] = f; } };
const ls = {}; for (const m of ['getItem', 'setItem', 'removeItem']) Object.defineProperty(ls, m, { enumerable: false, writable: true, value: undefined });
ls.getItem = function (k) { return Object.prototype.hasOwnProperty.call(this, k) ? this[k] : null; };
ls.setItem = function (k, v) { this[k] = String(v); }; ls.removeItem = function (k) { delete this[k]; };
globalThis.localStorage = ls; globalThis.confirm = () => true; globalThis.alert = () => { }; globalThis.scrollTo = () => { }; globalThis.addEventListener = () => { };
const out = s => document.querySelector(s);
const corrupt = process.argv[2] === 'corrupt';
if (corrupt) localStorage.setItem('ttkv:db', JSON.stringify({ mesos: 'garbage' }));
else localStorage.setItem('tt.v1', JSON.stringify({ v: 2, nut: { '2026-01-01': { f: 70 } }, mesos: [{ name: 'Block A', weeks: [{ title: 'Week 1', start: '2026-01-05', days: [{ main: [{ m: 'Squat', v: 'Comp', l: 190, r: 3, s: 1, g: '6', rpe: '5.5' }], acc: [] }] }] }] }));
await import('../js/main.js'); await new Promise(r => setTimeout(r, 50));

if (corrupt) {
  assert.equal(out('#recovery').hidden, false); assert.equal(out('#app').hidden, true);
  assert.ok(out('#recovery').innerHTML.includes('Nothing has been overwritten'));
  assert.equal(localStorage.getItem('ttkv:db'), JSON.stringify({ mesos: 'garbage' }));
  console.log('ok   recovery screen shown, data untouched');
} else {
  assert.ok(out('#tab-log').innerHTML.includes('Log a day')); assert.ok(out('#banner').innerHTML.includes('never exported'));
  handlers.click({ target: { closest: () => ({ dataset: { tab: 'train' } }) } });
  assert.equal(out('#tab-train').hidden, false); assert.ok(out('#tab-train').innerHTML.includes('Block A'));
  for (const tab of ['prog', 'progress', 'meets', 'settings', 'log']) { handlers.click({ target: { closest: () => ({ dataset: { tab } }) } }); assert.equal(out('#tab-' + tab).hidden, false, tab); }
  handlers.click({ target: { closest: () => ({ dataset: { act: 'bkx' } }) } }); assert.equal(out('#banner').innerHTML, '');
  console.log('ok   boots, migrates old data, routes all six tabs, banner dismisses');
}
process.exit(0);
