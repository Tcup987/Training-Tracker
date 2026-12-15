// Shared state. DB keeps its identity forever (setDB swaps the contents), so any module can
// `import { DB }` and always see the current data.
import { blank } from './data.js';
import { today, toast } from './ui.js';
import * as store from './store.js';

export const DB = blank();
export const setDB = d => { Object.keys(DB).forEach(k => delete DB[k]); Object.assign(DB, d); };
export const app = { locked: false };                     // true while unreadable data is being recovered: saving is disabled
export const nav = { go() { } };                          // main.js plugs in the tab switcher
export const U = () => DB.cfg.unit;

// UI selection (by id, not by list position) and view state
export const S = {
  tab: 'log', date: today(),
  mid: null, wid: null, did: null,                       // selected mesocycle / week / day ids (Training tab)
  pm: null, pw: null,                                     // source mesocycle / week in the Program tab
  ref: null,                                              // comp entry compared against
  range: 'all',                                           // Progress date range: '8w' | 'meso' | 'all'
  rc: { reps: '', rpe: '', max: '' },                     // RPE calculator inputs
  hideBk: false, updateReady: false, waiting: null
};

// selected mesocycle / week / day, falling back to sensible defaults when an id is missing
const pickWeek = m => { let w = m.weeks[0]; m.weeks.forEach(x => { if (x.start && x.start <= today()) w = x; }); return w; };
export const curM = () => {
  let m = DB.mesos.find(x => x.id === S.mid);
  if (!m) { m = DB.mesos[DB.mesos.length - 1]; S.mid = m?.id; S.wid = null; S.did = null; }
  return m;
};
export const curW = () => {
  const m = curM(); if (!m) return undefined;
  let w = m.weeks.find(x => x.id === S.wid);
  if (!w) { w = pickWeek(m); S.wid = w?.id; S.did = null; }
  return w;
};
export const curD = () => {
  const w = curW(); if (!w) return undefined;
  let d = w.days.find(x => x.id === S.did);
  if (!d) { d = w.days[0]; S.did = d?.id; }
  return d;
};

// saving: debounced; flushed when the app is hidden
let tm;
export function save() { if (app.locked) return; clearTimeout(tm); tm = setTimeout(flush, 250); }
export async function flush() {
  clearTimeout(tm); if (app.locked) return;
  try { await store.saveDB(DB); }
  catch (e) { toast('Could not save: ' + (e.message || e) + '. Export a backup now.', 1); }
}
