// Settings tab: every calculation constant, units, backups, snapshots, import (replace / merge).
import { DB, S, save, flush, setDB, nav } from '../state.js';
import { $, esc, toast, today } from '../ui.js';
import { n, DEFAULTS } from '../calc.js';
import { validate, normalize, mergeInto } from '../data.js';
import * as store from '../store.js';

// key -> [min, max] accepted range
const RULES = { step: [0.1, 50], e1div: [0.8, 1.5], tmfrac: [0.7, 1.2], rlo: [0.5, 1.2], rhi: [0.8, 1.5], kcal: [100, 10000], trend: [2, 28], mwin: [3, 60], backupDays: [0, 365], snaps: [1, 20] };
const FIELDS = [
  ['step', 'Load rounding step', 'Loads, E1RMs and ranges round to this increment (2.5 kg, or 5 lb).'],
  ['e1div', 'E1RM divisor', 'E1RM = estimated max from the RPE table ÷ this number (default 1.05).'],
  ['tmfrac', 'Training max fraction', 'Training max = best E1RM of the previous block ÷ this number (default 0.95), the 100% estimate used by the Range column and the comp comparison.'],
  ['rlo', 'Range low multiplier', 'Low end of a load range (default 0.97).'],
  ['rhi', 'Range high multiplier', 'High end of a load range (default 1.03).'],
  ['trend', 'Trend window (days)', 'Calories and weight are averaged over this many days (centered), and the rate of change is the slope across the same window (default 7).'],
  ['mwin', 'Maintenance window (days)', 'The maintenance estimate is the average of the daily estimates over this many days (centered). A longer window is smoother but reacts more slowly (default 20).'],
  ['kcal', 'Maintenance: kcal per kg (or lb) of weight change', 'Used with your weight trend to estimate maintenance (default 1100 per kg per weekly rate; use 500 for pounds).']
];

const daysAgo = iso => iso ? Math.floor((Date.now() - Date.parse(iso)) / 864e5) : null;

export function render() {
  const c = DB.cfg, last = daysAgo(DB.meta.lastExport);
  const field = ([k, l, h]) => `<label class="cfg"><span>${l}</span><input data-cfg="${k}" inputmode="decimal" value="${c[k]}"><small>${h}</small></label>`;
  $('#tab-settings').innerHTML = `<div class="panel"><h2>Units and calculations</h2>
  <label class="cfg"><span>Units</span><select data-cfgsel="unit"><option value="kg" ${c.unit === 'kg' ? 'selected' : ''}>Kilograms</option><option value="lb" ${c.unit === 'lb' ? 'selected' : ''}>Pounds</option></select><small>Changing units does not convert numbers you already entered. It relabels them, and adjusts the rounding step and maintenance constant if they are still at the other unit's default.</small></label>
  ${FIELDS.map(field).join('')}
  <p class="hint" id="net"></p></div>
  <div class="panel"><h2>Attempt selection (Comp tab)</h2>
  <div class="row">${['Opener', 'Second', 'Third'].map((l, i) => `<label>${l} (% of max)<input data-att="${i}" inputmode="decimal" size="5" value="${+(c.att[i] * 100).toFixed(1)}"></label>`).join('')}</div>
  <p class="hint">Attempts are your estimated 100% max × these percentages, rounded to the step above.</p></div>
  <div class="panel"><h2>Backup and data</h2>
  <p class="hint" style="margin-top:0">${last == null ? 'No backup exported yet.' : 'Last backup exported ' + (last === 0 ? 'today' : last + ' day' + (last === 1 ? '' : 's') + ' ago') + '.'} Data is stored in this browser only.</p>
  <div class="row" style="margin-top:10px"><button class="go" data-act="exp">Export backup</button>
  <label class="quiet filebtn">Import (replace all)<input type="file" id="imp_r" hidden></label>
  <label class="quiet filebtn">Import (merge)<input type="file" id="imp_m" hidden></label></div>
  <p class="hint">Replace swaps everything for the file. Merge adds days from the file (overwriting matching dates), mesocycles whose names you don't have, and new competition entries; settings are kept. Either way a snapshot of your current data is kept first.</p>
  <div class="row" style="margin-top:10px"><label>Remind me to back up after (days)<input data-cfg="backupDays" inputmode="numeric" size="4" value="${c.backupDays}"></label>
  <label>Automatic snapshots to keep<input data-cfg="snaps" inputmode="numeric" size="4" value="${c.snaps}"></label></div>
  <h3>Snapshots</h3><div id="snapBox" class="hint">Loading…</div></div>
  <div class="panel"><button class="danger" data-act="resetcfg">Reset settings to defaults</button></div>`;
  note(); snaps();
}

function note() {
  const el = $('#net'); if (!el) return; const c = DB.cfg;
  el.textContent = `With these values the training max is ${(1 / (c.e1div * c.tmfrac)).toFixed(4)} × the table-based estimated max (the ÷ ${c.e1div} and ÷ ${c.tmfrac} nearly cancel).`;
}

async function snaps() {
  const el = $('#snapBox'); if (!el) return;
  const list = await store.listSnaps();
  el.innerHTML = list.length ? list.map(s => `<div class="row" style="margin:6px 0;align-items:center"><span>${new Date(s.at).toLocaleString()} · ${esc(s.label)}</span><button class="quiet" data-act="restore" data-key="${esc(s.key)}">Restore</button></div>`).join('') : 'No snapshots yet. One is kept automatically the first time you save each day.';
}

/* ---------- backup helpers (also used by main.js) ---------- */
export function exportBackup() {
  DB.meta.lastExport = new Date().toISOString(); save();
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify(DB)], { type: 'application/json' }));
  a.download = 'training-backup-' + today() + '.json'; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

export async function importText(txt, mode) {
  let j; try { j = JSON.parse(String(txt).replace(/^\uFEFF/, '').trim()); } catch (e) { toast('That file is not valid JSON.', 1); return; }
  const v = validate(j); if (!v.ok) { toast('Not a valid backup: ' + v.msg + '.', 1); return; }
  const inc = normalize(j);
  if (mode === 'replace') {
    if (!confirm('Replace ALL data on this device with this backup? A snapshot of the current data is kept.')) return;
    await store.snapshot(DB, 'before import', DB.cfg.snaps + 1); setDB(inc); toast('Backup imported');
  } else {
    await store.snapshot(DB, 'before merge', DB.cfg.snaps + 1);
    const r = mergeInto(DB, inc);
    toast(`Merged: ${r.nut} days, ${r.mesos} mesocycles added, ${r.skipped} skipped (same name), ${r.meets} comp entries.`);
  }
  S.mid = S.wid = S.did = S.pm = S.pw = S.ref = null;
  await flush(); nav.go('settings');
}

/* ---------- events ---------- */
export function input(e, t, d) {
  const c = DB.cfg;
  if (d.cfg) {
    const k = d.cfg, [lo, hi] = RULES[k], v = n(t.value);
    const ok = v != null && v >= lo && v <= hi && !(k === 'rlo' && v >= c.rhi) && !(k === 'rhi' && v <= c.rlo);
    t.classList.toggle('bad', !ok); if (!ok) return true;
    c[k] = ['snaps', 'backupDays', 'trend', 'mwin'].includes(k) ? Math.round(v) : v; save(); note(); return true;
  }
  if (d.att != null) {
    const v = n(t.value), ok = v != null && v >= 50 && v <= 120; t.classList.toggle('bad', !ok); if (!ok) return true;
    c.att[+d.att] = v / 100; save(); return true;
  }
  return false;
}
export function change(e, t, d) {
  const c = DB.cfg;
  if (d.cfgsel === 'unit') {
    const from = c.unit, to = t.value; c.unit = to;
    if (to === 'lb' && c.step === DEFAULTS.step) c.step = 5; if (to === 'kg' && c.step === 5) c.step = DEFAULTS.step;
    if (to === 'lb' && c.kcal === DEFAULTS.kcal) c.kcal = 500; if (to === 'kg' && c.kcal === 500) c.kcal = DEFAULTS.kcal;
    save(); render(); toast(`Units set to ${to}. Existing numbers were not converted.`); return true;
  }
  if (t.id === 'imp_r' || t.id === 'imp_m') {
    const f = t.files[0]; if (!f) return true;
    const fr = new FileReader(); fr.onload = () => importText(fr.result, t.id === 'imp_r' ? 'replace' : 'merge'); fr.readAsText(f); t.value = ''; return true;
  }
  return false;
}
export const click = {
  exp() { exportBackup(); render(); },
  resetcfg() { if (!confirm('Reset all settings to their defaults? Your training and nutrition data is not affected.')) return; DB.cfg = { ...DEFAULTS, att: [...DEFAULTS.att] }; save(); render(); },
  async restore(b, d) {
    if (!confirm('Restore this snapshot? Your current data is snapshotted first, so this can be undone.')) return;
    const s = await store.getSnap(d.key); if (!s) return toast('Snapshot not found.', 1);
    const v = validate(s.db); if (!v.ok) return toast('That snapshot is unreadable: ' + v.msg + '.', 1);
    await store.snapshot(DB, 'before restore', DB.cfg.snaps + 1); setDB(normalize(s.db));
    S.mid = S.wid = S.did = S.pm = S.pw = S.ref = null; await flush(); toast('Snapshot restored'); render();
  }
};
