// Storage: IndexedDB (falls back to localStorage). Holds the main database, automatic snapshots,
// and any unreadable data it refuses to overwrite.
import { validate, normalize, blank } from './data.js';

let h = null, ls = false;
let seq = 0;
const stamp = () => new Date().toISOString();
const skey = () => stamp() + '.' + String(seq++ % 1000).padStart(3, '0');   // unique even within one millisecond

async function init() {
  if (h || ls) return;
  if (typeof indexedDB === 'undefined') { ls = true; return; }
  await new Promise(ok => {
    const r = indexedDB.open('tt', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('kv');
    r.onsuccess = () => { h = r.result; ok(); };
    r.onerror = () => { ls = true; ok(); };
  });
}
const req = (mode, fn) => new Promise((ok, no) => {
  const q = fn(h.transaction('kv', mode).objectStore('kv'));
  q.onsuccess = () => ok(q.result); q.onerror = () => no(q.error);
});
export const get = async k => { await init(); return ls ? JSON.parse(localStorage.getItem('ttkv:' + k) || 'null') : req('readonly', s => s.get(k)); };
export const put = async (k, v) => { await init(); if (ls) localStorage.setItem('ttkv:' + k, JSON.stringify(v)); else await req('readwrite', s => s.put(v, k)); };
export const del = async k => { await init(); if (ls) localStorage.removeItem('ttkv:' + k); else await req('readwrite', s => s.delete(k)); };
export const keys = async () => { await init(); return ls ? Object.keys(localStorage).filter(x => x.startsWith('ttkv:')).map(x => x.slice(5)) : req('readonly', s => s.getAllKeys()); };

/**
 * Load the database. Never overwrites anything it cannot read:
 *  - { status:'new', db }      nothing saved yet
 *  - { status:'ok', db }       loaded (older shapes are upgraded after a snapshot of the original)
 *  - { status:'corrupt', msg, raw }  unreadable data; a copy is kept under "corrupt:<time>" and saving stays locked
 */
export async function loadDB() {
  await init();
  let raw = await get('db'), fromLS = false;
  if (raw == null) {                                  // first run on this storage: pick up data from the old localStorage version
    const old = typeof localStorage !== 'undefined' && localStorage.getItem('tt.v1');
    if (old) {
      fromLS = true;
      try { raw = JSON.parse(old); }
      catch (e) { await put('corrupt:' + skey(), { raw: old }); return { status: 'corrupt', msg: 'The saved data could not be parsed.', raw: old }; }
    }
  }
  if (raw == null) return { status: 'new', db: blank() };
  const v = validate(raw);
  if (!v.ok) { await put('corrupt:' + skey(), { raw }); return { status: 'corrupt', msg: 'The saved data is unreadable (' + v.msg + ').', raw }; }
  if (fromLS || raw.v !== 3) await snapshot(raw, 'before upgrade', 20);
  return { status: 'ok', db: normalize(raw) };
}

// Save. The first save of each day also keeps a snapshot of the previous day's final data.
export async function saveDB(db) {
  const day = new Date().toISOString().slice(0, 10), prev = await get('db');
  if (prev && validate(prev).ok && prev.meta?.lastSnap !== day) {
    await snapshot(prev, 'start of ' + day, db.cfg.snaps);
    db.meta.lastSnap = day;
  }
  await put('db', db);
}

export async function snapshot(db, label, max = 3) {
  const at = stamp();
  await put('snap:' + skey(), { at, label, db: JSON.parse(JSON.stringify(db)) });
  await prune(max);
}
async function prune(max) {
  const all = (await keys()).filter(k => k.startsWith('snap:')).sort();
  for (const k of all.slice(0, Math.max(0, all.length - Math.max(1, max)))) await del(k);
}
export async function listSnaps() {
  const out = [];
  for (const k of (await keys()).filter(k => k.startsWith('snap:')).sort().reverse()) {
    const s = await get(k); if (s) out.push({ key: k, at: s.at, label: s.label });
  }
  return out;
}
export const getSnap = k => get(k);
export async function listCorrupt() { return (await keys()).filter(k => k.startsWith('corrupt:')).sort().reverse(); }
