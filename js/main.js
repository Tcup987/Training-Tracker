// Entry point: loads data safely, routes events to the active view, shows banners,
// handles recovery when saved data is unreadable, and prompts when a new version is ready.
import { DB, S, app, setDB, nav, flush } from './state.js';
import { $, $$, esc } from './ui.js';
import { normalize, validate } from './data.js';
import * as store from './store.js';
import * as log from './views/log.js';
import * as train from './views/train.js';
import * as program from './views/program.js';
import * as progress from './views/progress.js';
import * as comp from './views/comp.js';
import * as settings from './views/settings.js';

const VIEWS = { log, train, prog: program, progress, meets: comp, settings };
const TABS = Object.keys(VIEWS);

function showTab(t) {
  S.tab = t;
  $$('nav button').forEach(b => b.setAttribute('aria-selected', b.dataset.tab === t));
  TABS.forEach(x => { $('#tab-' + x).hidden = x !== t; });
  VIEWS[t].render();
  renderBanner();
}
nav.go = showTab;

/* ---------- banners: backup reminder, new version ---------- */
function renderBanner() {
  const el = $('#banner'); if (!el) return;
  const parts = [];
  if (S.updateReady) parts.push('<div class="bn">A new version is ready. <button data-act="reload">Reload now</button></div>');
  const last = DB.meta.lastExport, age = last ? Math.floor((Date.now() - Date.parse(last)) / 864e5) : null;
  const has = DB.mesos.length || Object.keys(DB.nut).length;
  if (has && !S.hideBk && DB.cfg.backupDays > 0 && (age == null || age >= DB.cfg.backupDays))
    parts.push(`<div class="bn">${age == null ? 'You have never exported a backup.' : 'Last backup: ' + age + ' days ago.'} <button data-act="bk">Export now</button><button data-act="bkx">Dismiss</button></div>`);
  el.innerHTML = parts.join('');
}
const GLOBAL = {
  bk() { settings.exportBackup(); renderBanner(); },
  bkx() { S.hideBk = true; renderBanner(); },
  reload() { flush().then(() => S.waiting?.postMessage('SKIP')); }
};

/* ---------- event routing: one listener per type, dispatched to the active view ---------- */
function listen() {
  document.addEventListener('input', e => { const t = e.target; if (t.type === 'checkbox') return; VIEWS[S.tab].input?.(e, t, t.dataset); });
  document.addEventListener('change', e => { VIEWS[S.tab].change?.(e, e.target, e.target.dataset); });
  document.addEventListener('click', e => {
    const b = e.target.closest('[data-act],[data-tab]');
    if (b?.dataset.tab) return showTab(b.dataset.tab);
    VIEWS[S.tab].raw?.(e);
    if (!b) return;
    (GLOBAL[b.dataset.act] || VIEWS[S.tab].click?.[b.dataset.act])?.(b, b.dataset, e);
  });
  document.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.tagName === 'TEXTAREA') { e.preventDefault(); e.target.blur(); } });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flush(); });
  addEventListener('pagehide', flush);
  addEventListener('resize', () => { if (S.tab === 'progress') progress.render(); });
}

/* ---------- service worker + "new version" prompt ---------- */
function registerSW() {
  if (!('serviceWorker' in navigator)) return;
  navigator.serviceWorker.register('sw.js').then(reg => {
    const ready = w => { S.waiting = w; S.updateReady = true; renderBanner(); };
    if (reg.waiting && navigator.serviceWorker.controller) ready(reg.waiting);
    reg.addEventListener('updatefound', () => {
      const w = reg.installing; if (!w) return;
      w.addEventListener('statechange', () => { if (w.state === 'installed' && navigator.serviceWorker.controller) ready(w); });
    });
  }).catch(() => { });
  let reloaded = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (reloaded) return; reloaded = true; location.reload(); });
}

/* ---------- recovery: saved data could not be read, nothing has been overwritten ---------- */
async function recovery(r) {
  app.locked = true;
  $('#app').hidden = true; const el = $('#recovery'); el.hidden = false;
  const snaps = await store.listSnaps();
  el.innerHTML = `<h1>Saved data could not be read</h1>
  <div class="panel"><p>${esc(r.msg)} <b>Nothing has been overwritten</b>: the unreadable data is kept on this device, and saving is switched off until you choose how to continue.</p>
  ${snaps.length ? `<h3>Restore a snapshot</h3>${snaps.map(s => `<div class="row" style="margin:6px 0;align-items:center"><span>${new Date(s.at).toLocaleString()} · ${esc(s.label)}</span><button class="quiet" data-rec="snap" data-key="${esc(s.key)}">Restore</button></div>`).join('')}` : '<p class="hint">No snapshots were found.</p>'}
  <h3>Import a backup file</h3><label class="quiet filebtn">Choose file<input type="file" id="rec_imp" hidden></label>
  <h3>Keep the unreadable data</h3><button class="quiet" data-rec="dl">Download it</button>
  <h3>Start again</h3><p class="hint">Starts with empty data. The unreadable copy stays on this device.</p><button class="danger" data-rec="fresh">Start with empty data</button></div>`;
  const done = async db => { setDB(db); app.locked = false; await flush(); el.hidden = true; $('#app').hidden = false; start(); };
  el.onclick = async e => {
    const b = e.target.closest('[data-rec]'); if (!b) return;
    if (b.dataset.rec === 'snap') { const s = await store.getSnap(b.dataset.key); if (s && validate(s.db).ok && confirm('Restore this snapshot?')) done(normalize(s.db)); }
    if (b.dataset.rec === 'dl') {
      const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([typeof r.raw === 'string' ? r.raw : JSON.stringify(r.raw)], { type: 'application/json' }));
      a.download = 'unreadable-data.json'; a.click();
    }
    if (b.dataset.rec === 'fresh' && confirm('Start with empty data?')) { const { blank } = await import('./data.js'); done(blank()); }
  };
  $('#rec_imp').onchange = ev => {
    const f = ev.target.files[0]; if (!f) return;
    const fr = new FileReader();
    fr.onload = () => { try { const j = JSON.parse(String(fr.result).replace(/^\uFEFF/, '')); if (!validate(j).ok) throw 0; done(normalize(j)); } catch (x) { alert('That file is not a valid backup.'); } };
    fr.readAsText(f);
  };
}

let started = false;
function start() {
  if (!started) { started = true; listen(); registerSW(); navigator.storage?.persist?.(); }
  showTab(S.tab);
}

(async function boot() {
  try {
    const r = await store.loadDB();
    if (r.status === 'corrupt') return recovery(r);
    setDB(r.db);
    start();
  } catch (e) {
    app.locked = true;
    $('#app').hidden = true; const el = $('#recovery'); el.hidden = false;
    el.innerHTML = `<h1>Storage is not available</h1><div class="panel"><p>${esc(e.message || e)}</p><p class="hint">Saving is switched off so nothing is overwritten. Close other tabs of this app and reload, or check that the browser is allowed to store site data.</p></div>`;
  }
})();
