// Data model helpers. Pure (no DOM, no storage). Every week, day, row and competition entry
// has a permanent id, so the UI refers to things by id instead of list position.
import { DEFAULTS, liftOf } from './calc.js';

export const DATA_VERSION = 3;
export const uid = () => Math.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-4);
export const mrow = () => ({ id: uid(), m: '', v: '', s: '', r: '', g: '', x: '', l: '', rpe: '', i: '', e: false, b: false });
export const arow = () => ({ id: uid(), m: '', s: '', r: '', l: '', g: '', n: '' });
export const newDay = () => ({ id: uid(), title: '', main: [mrow()], acc: [arow()] });
export const newWeek = (title = 'Week 1', start = '') => ({ id: uid(), title, start, days: [newDay()] });

export const blank = () => ({
  v: DATA_VERSION,
  cfg: { ...DEFAULTS, att: [...DEFAULTS.att] },
  meta: { lastExport: null, lastSnap: null },
  comp: null, nut: {}, mesos: [], meets: [],
  sex: 'm', equip: 'classic', basis: 'full',
  plan: { date: '', name: '', bw: '' }
});

// give a cloned meso / week / day fresh ids all the way down
export function reId(o) {
  o.id = uid();
  (o.weeks || o.days || []).forEach(reId);
  ['main', 'acc'].forEach(k => (o[k] || []).forEach(r => { r.id = uid(); }));
  return o;
}

// clear logged data in a week (RPE, notes, typed loads)
export const clearWeek = (w, o = {}) => w.days.forEach(d => {
  d.main.forEach(r => { if (o.rpe) r.rpe = ''; if (o.loads && !r.b) r.l = ''; });
  if (o.notes) d.acc.forEach(r => { r.n = ''; });
});

const isO = x => x && typeof x === 'object' && !Array.isArray(x);

// Is this a usable backup / saved database? Returns { ok, msg }.
export function validate(db) {
  const bad = msg => ({ ok: false, msg });
  if (!isO(db)) return bad('not a data object');
  if (!('mesos' in db) && !('nut' in db)) return bad('does not look like Training Log data');
  if (db.nut != null && !isO(db.nut)) return bad('nutrition data is malformed');
  if (db.nut) for (const [k, v] of Object.entries(db.nut)) if (!isO(v)) return bad('nutrition entry ' + k + ' is malformed');
  if (db.mesos != null && !Array.isArray(db.mesos)) return bad('mesocycles are malformed');
  for (const m of db.mesos || []) {
    if (!isO(m) || !Array.isArray(m.weeks || [])) return bad('a mesocycle is malformed');
    for (const w of m.weeks || []) {
      if (!isO(w) || !Array.isArray(w.days || [])) return bad('a week is malformed');
      for (const d of w.days || []) {
        if (!isO(d) || !Array.isArray(d.main || []) || !Array.isArray(d.acc || [])) return bad('a day is malformed');
        for (const r of [...(d.main || []), ...(d.acc || [])]) if (!isO(r)) return bad('an exercise row is malformed');
      }
    }
  }
  if (db.meets != null && !Array.isArray(db.meets)) return bad('competition entries are malformed');
  return { ok: true };
}

// Upgrade any older shape to the current one (returns a new object; input is untouched).
export function normalize(src) {
  const d = JSON.parse(JSON.stringify(src)), legacy = !(d.v >= 2);
  d.cfg = { ...DEFAULTS, ...(isO(d.cfg) ? d.cfg : {}) };
  if (!Array.isArray(d.cfg.att) || d.cfg.att.length !== 3 || d.cfg.att.some(x => !(x > 0))) d.cfg.att = [...DEFAULTS.att];
  delete d.estF;
  d.meta = { lastExport: null, lastSnap: null, ...(isO(d.meta) ? d.meta : {}) };
  d.plan = { date: '', name: '', bw: '', ...(isO(d.plan) ? d.plan : {}) };
  d.nut = isO(d.nut) ? d.nut : {};
  d.mesos = Array.isArray(d.mesos) ? d.mesos : [];
  d.meets = Array.isArray(d.meets) ? d.meets : [];
  d.sex = d.sex === 'f' ? 'f' : 'm';
  d.equip = d.equip === 'equipped' ? 'equipped' : 'classic';
  d.basis = d.basis === 'e1rm' ? 'e1rm' : 'full';
  d.comp = d.comp ?? null;
  d.mesos.forEach(m => {
    m.id ||= uid(); m.name = String(m.name ?? '');
    m.weeks = Array.isArray(m.weeks) ? m.weeks : [];
    if (!m.weeks.length) m.weeks.push(newWeek());
    m.weeks.forEach(w => {
      w.id ||= uid(); w.title = w.title ?? ''; w.start = w.start ?? '';
      w.days = Array.isArray(w.days) ? w.days : [];
      const last = {};
      w.days.forEach(day => {
        day.id ||= uid(); day.title = day.title ?? '';
        day.main = (day.main || []).map(r => ({ ...mrow(), ...r, id: r.id || uid() }));
        day.acc = (day.acc || []).map(r => ({ ...arow(), ...r, id: r.id || uid() }));
        day.main.forEach(r => {
          delete r.a;
          if (legacy) {   // data from before the E1RM ticks: tick the last "Comp" top set per lift
            r.e = false;
            const l = liftOf(r.m);
            if (l && !r.b && String(r.v || '').trim().toLowerCase() === 'comp') last[l] = r;
          }
        });
      });
      if (legacy) Object.values(last).forEach(r => { r.e = true; });
    });
  });
  d.meets.forEach(x => { x.id ||= uid(); });
  d.v = DATA_VERSION;
  return d;
}

// Merge a (normalized) backup into db. Days merge by date, mesocycles and meets are added if new.
export function mergeInto(db, inc) {
  const r = { nut: 0, mesos: 0, skipped: 0, meets: 0 };
  Object.entries(inc.nut).forEach(([date, v]) => { db.nut[date] = { ...(db.nut[date] || {}), ...v }; r.nut++; });
  inc.mesos.forEach(m => { if (db.mesos.some(x => x.name === m.name)) r.skipped++; else { db.mesos.push(m); r.mesos++; } });
  inc.meets.forEach(m => { if (!db.meets.some(x => x.date === m.date && x.name === m.name)) { db.meets.push(m); r.meets++; } });
  return r;
}
