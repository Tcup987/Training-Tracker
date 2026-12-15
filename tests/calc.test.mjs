// Run with: node tests/calc.test.mjs   (or: npm test)
import assert from 'node:assert/strict';
import * as C from '../js/calc.js';
import * as D from '../js/data.js';

let pass = 0;
const t = (name, fn) => { try { fn(); pass++; console.log('ok   ' + name); } catch (e) { console.log('FAIL ' + name + '\n     ' + e.message); process.exitCode = 1; } };
const c = { ...C.DEFAULTS };
const row = (m, o = {}) => ({ id: D.uid(), m, v: 'Comp', s: 1, r: 3, g: '5-6', x: '', l: '', rpe: '', i: '', e: false, b: false, ...o });
const week = rows => ({ id: 'w', title: 'Week 1', start: '2026-11-01', days: [{ id: 'd', title: '', main: rows, acc: [] }] });

t('RPE table lookups', () => {
  assert.equal(C.pct(8, 5), 0.811); assert.equal(C.pct(10, 1), 1); assert.equal(C.pct(6, 4), 0.786);
  assert.equal(C.pct(8, 10), 0.68); assert.equal(C.pct(7.25, 5), null); assert.equal(C.pct(9, 11), null);
});
t('E1RM, intensity and back-off load (190 x3 @ RPE 5.5, back-off 0.72)', () => {
  const top = row('Squat', { l: 190, rpe: 5.5, e: true }), back = row('Squat', { b: true, i: '0.72', s: 3, r: 5 });
  const w = C.calcWeek(week([top, back]), c);
  assert.equal(w.e.squat, 225); assert.equal(w.byId[top.id].it, 0.8); assert.equal(w.byId[back.id].load, 170);
});
t('only ticked rows count toward E1RM; best ticked row wins', () => {
  const a = row('Bench', { l: 120, rpe: 6, e: false }), b = row('Bench', { l: 125, rpe: 6, e: true }), d = row('Bench', { l: 130, rpe: 6, e: true });
  const w = C.calcWeek(week([a, b, d]), c);
  assert.equal(w.e.bench, C.mr(C.est(130, 6, 3, c) / 1.05, 2.5));
});
t('settings change the maths (step, e1div)', () => {
  const top = row('Squat', { l: 190, rpe: 5.5, e: true });
  assert.equal(C.calcWeek(week([top]), { ...c, step: 5 }).e.squat, 230);   // 240 / 1.05 = 228.6 -> 230 on a 5 step
  assert.notEqual(C.calcWeek(week([top]), { ...c, e1div: 1.0 }).e.squat, 225);
});
t('training max = previous block best E1RM / 0.95; typed max wins', () => {
  const a = { weeks: [week([row('Squat', { l: 190, rpe: 5.5, e: true })])] }, b = { weeks: [week([])] };
  assert.ok(Math.abs(C.tmax([a, b], 1, 'squat', c) - 225 / 0.95) < 1e-9);
  b.tm = { squat: '240' }; assert.equal(C.tmax([a, b], 1, 'squat', c), 240);
  assert.equal(C.tmax([a, b], 0, 'squat', c), null);
});
t('range: max x RPE% x rel x (0.97, 1.03)', () => {
  const r = row('Squat', { g: '5-6', r: 3 });
  assert.deepEqual(C.estRange({ squat: 200 }, r, c), [C.mr(200 * 0.799 * 0.97, 2.5), C.mr(200 * 0.799 * 1.03, 2.5)]);
  const p = row('Squat', { g: '6', r: 4, x: '90-95' });
  assert.deepEqual(C.estRange({ squat: 200 }, p, c), [C.mr(200 * 0.786 * 0.9 * 0.97, 2.5), C.mr(200 * 0.786 * 0.95 * 1.03, 2.5)]);
  assert.equal(C.estRange({ squat: 200 }, row('Squat', { b: true }), c), null);
  assert.equal(C.estRange({}, r, c), null);
});
t('per-day volume summary', () => {
  const top = row('Squat', { s: 1, r: 3, l: 190, rpe: 5.5 }), back = row('Squat', { b: true, i: '0.72', s: 3, r: 5 }), rowx = row('Row', { s: 3, r: 10, l: 60 });
  const day = { main: [top, back, rowx], acc: [{ s: 4 }, { s: 2 }] };
  const w = C.calcWeek({ days: [day] }, c), s = C.daySummary(day, w.byId);
  assert.equal(s.sets, 7); assert.equal(s.reps, 3 + 15 + 30); assert.equal(s.tops, 2); assert.equal(s.acc, 6);
  assert.equal(s.ton, 3 * 190 + 15 * 170 + 30 * 60); assert.equal(s.byLift.squat, 18);
});
t('shift RPE ranges', () => {
  assert.equal(C.shiftRpe('5-6', 0.5), '5.5-6.5'); assert.equal(C.shiftRpe('9.5', 1), '10'); assert.equal(C.shiftRpe('4', -5), '0');
});
t('maintenance uses the kcal setting', () => {
  const nut = {}; for (let i = 0; i < 30; i++) nut[C.addD('2026-01-01', i)] = { f: 80, c: 300, p: 180, am: 90 - i * 0.05 };
  const a = C.bio(nut, c).at(-8), b = C.bio(nut, { ...c, kcal: 500 }).at(-8);
  assert.ok(a.rate < 0 && a.mAvg > b.mAvg);
});
t('maintenance windows are settings: trend and maintenance window change the estimate', () => {
  const nut = {}; for (let i = 0; i < 60; i++) nut[C.addD('2026-01-01', i)] = { f: 80, c: 300 + (i % 9) * 15, p: 180, am: 90 - i * 0.03 + (i % 5) * 0.2 };
  const base = C.bio(nut, c), a = C.bio(nut, { ...c, mwin: 10 }), b = C.bio(nut, { ...c, trend: 14 });
  assert.equal(base.length, 60); assert.notEqual(base[30].mAvg, a[30].mAvg); assert.notEqual(base[30].avgC, b[30].avgC);
  assert.equal(C.bio(nut, { ...c, trend: undefined, mwin: undefined })[30].mAvg, base[30].mAvg);   // old data without the new keys behaves as before (7 / 20)
});
t('GL points (IPF 2020 classic): men 90 kg / 700 = 93.06, uses kg internally for lb', () => {
  assert.equal(C.glPts(700, 90, 'm', 'classic').toFixed(2), '93.06');
  assert.equal(C.glPts(700 / 0.45359237, 90 / 0.45359237, 'm', 'classic', 'lb').toFixed(2), '93.06');
  assert.ok(C.glPts(400, 60, 'f', 'classic') > 0);
});
t('weight classes and attempts', () => {
  assert.deepEqual(C.weightClass(93, 'm'), { i: 4, limit: 93, label: '93' }); assert.equal(C.weightClass(93.1, 'm').limit, 105);
  assert.equal(C.weightClass(150, 'm').label, '120+'); assert.equal(C.weightClass(60, 'f').limit, 63);
  assert.deepEqual(C.attempts(250, c), [227.5, 240, 250]);
});

/* ---------- data helpers ---------- */
t('normalize adds ids, defaults and upgrades legacy ticks', () => {
  const legacy = { mesos: [{ name: 'A', weeks: [{ title: 'W', start: '2026-01-01', days: [{ title: '', main: [
    { m: 'Squat', v: 'Comp', l: 190 }, { m: 'Squat', v: 'Comp', l: 200 }, { m: 'Bench', v: 'Pause', l: 100 }], acc: [] }] }] }], nut: {} };
  const n = D.normalize(legacy), rows = n.mesos[0].weeks[0].days[0].main;
  assert.equal(n.v, 3); assert.ok(n.mesos[0].id && n.mesos[0].weeks[0].id && rows.every(r => r.id));
  assert.deepEqual(rows.map(r => r.e), [false, true, false]); assert.equal(n.cfg.step, 2.5); assert.equal(n.cfg.att.length, 3);
  assert.equal(new Set(rows.map(r => r.id)).size, 3);
});
t('normalize keeps ticks on current data and leaves input untouched', () => {
  const db = D.blank(); db.mesos.push({ name: 'A', weeks: [{ title: 'W', start: '', days: [{ title: '', main: [{ m: 'Squat', v: 'Comp', e: false }], acc: [] }] }] });
  const n = D.normalize(db); assert.equal(n.mesos[0].weeks[0].days[0].main[0].e, false); assert.equal(db.mesos[0].id, undefined);
});
t('validate rejects malformed data', () => {
  assert.equal(D.validate(null).ok, false); assert.equal(D.validate({ foo: 1 }).ok, false);
  assert.equal(D.validate({ mesos: [{ weeks: 'x' }] }).ok, false); assert.equal(D.validate({ nut: { a: 5 } }).ok, false);
  assert.equal(D.validate({ mesos: [{ weeks: [{ days: [{ main: [1] }] }] }] }).ok, false);
  assert.equal(D.validate(D.blank()).ok, true);
});
t('merge adds new days / mesocycles / meets and skips duplicates', () => {
  const a = D.blank(); a.nut['2026-01-01'] = { f: 1 }; a.mesos.push({ id: '1', name: 'A', weeks: [] }); a.meets.push({ id: 'm', date: '2026-05-01', name: 'N' });
  const b = D.blank(); b.nut['2026-01-01'] = { c: 2 }; b.nut['2026-01-02'] = { f: 3 };
  b.mesos.push({ id: '2', name: 'A', weeks: [] }, { id: '3', name: 'B', weeks: [] }); b.meets.push({ id: 'x', date: '2026-05-01', name: 'N' }, { id: 'y', date: '2026-06-01', name: 'M' });
  const r = D.mergeInto(a, b);
  assert.deepEqual(r, { nut: 2, mesos: 1, skipped: 1, meets: 1 }); assert.deepEqual(a.nut['2026-01-01'], { f: 1, c: 2 }); assert.equal(a.mesos.length, 2);
});
t('reId gives a cloned meso entirely new ids', () => {
  const m = D.normalize({ mesos: [{ name: 'A', weeks: [{ days: [{ main: [{ m: 'Squat' }], acc: [{ m: 'Row' }] }] }] }], nut: {} }).mesos[0];
  const ids = o => JSON.stringify(o).match(/"id":"[^"]+"/g), before = ids(m), cl = D.reId(JSON.parse(JSON.stringify(m)));
  assert.equal(ids(cl).length, before.length); assert.equal(ids(cl).filter(x => before.includes(x)).length, 0);
});

console.log(`\n${pass} passed${process.exitCode ? ', some FAILED' : ''}`);
