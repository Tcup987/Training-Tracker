// Smoke test with a stubbed DOM: storage (safe loading, snapshots), every view, and the main actions.
// Run with: node tests/app.smoke.mjs
import assert from 'node:assert/strict';

const els = {};
const mk = () => ({ innerHTML: '', value: '', textContent: '', hidden: false, style: {}, dataset: {}, clientWidth: 360, className: '', classList: { toggle() { }, add() { }, remove() { } },
  contains: () => false, setAttribute() { }, querySelector: () => null, querySelectorAll: () => [], remove() { }, appendChild() { }, insertAdjacentHTML() { }, click() { } });
globalThis.document = { querySelector: s => els[s] || (els[s] = mk()), querySelectorAll: () => [], createElement: mk, activeElement: null, addEventListener() { } };
const ls = {}; for (const m of ['getItem', 'setItem', 'removeItem']) Object.defineProperty(ls, m, { enumerable: false, writable: true, value: undefined });
ls.getItem = function (k) { return Object.prototype.hasOwnProperty.call(this, k) ? this[k] : null; };
ls.setItem = function (k, v) { this[k] = String(v); }; ls.removeItem = function (k) { delete this[k]; };
globalThis.localStorage = ls; globalThis.confirm = () => true; globalThis.alert = () => { }; globalThis.scrollTo = () => { };
globalThis.addEventListener = () => { };
const out = s => document.querySelector(s);

let pass = 0;
const t = async (name, fn) => { try { await fn(); pass++; console.log('ok   ' + name); } catch (e) { console.log('FAIL ' + name + '\n     ' + (e.stack || e).split('\n').slice(0, 3).join('\n     ')); process.exitCode = 1; } };

const store = await import('../js/store.js'), data = await import('../js/data.js'), st = await import('../js/state.js');
const { DB, S, setDB } = st;
const train = await import('../js/views/train.js'), prog = await import('../js/views/program.js'), progress = await import('../js/views/progress.js'),
  comp = await import('../js/views/comp.js'), settings = await import('../js/views/settings.js'), log = await import('../js/views/log.js');

/* ---------- storage ---------- */
await t('new install loads blank; save then load round-trips', async () => {
  const r = await store.loadDB(); assert.equal(r.status, 'new');
  const db = r.db; db.nut['2026-11-20'] = { f: 70 }; await store.saveDB(db);
  const r2 = await store.loadDB(); assert.equal(r2.status, 'ok'); assert.equal(r2.db.nut['2026-11-20'].f, 70);
});
await t('unreadable saved data is NOT overwritten: status corrupt, copy kept', async () => {
  localStorage.setItem('ttkv:db', JSON.stringify({ mesos: 'garbage' }));
  const before = localStorage.getItem('ttkv:db'), r = await store.loadDB();
  assert.equal(r.status, 'corrupt'); assert.equal(localStorage.getItem('ttkv:db'), before);
  assert.equal((await store.listCorrupt()).length, 1);
});
await t('old localStorage (tt.v1) data is migrated; unparsable old data is refused', async () => {
  for (const k of Object.keys(localStorage)) delete localStorage[k];
  localStorage.setItem('tt.v1', JSON.stringify({ v: 2, nut: { '2026-01-01': { f: 5 } }, mesos: [{ name: 'A', weeks: [{ title: 'W', days: [{ main: [{ m: 'Squat' }], acc: [] }] }] }] }));
  const r = await store.loadDB(); assert.equal(r.status, 'ok'); assert.ok(r.db.mesos[0].id); assert.equal(r.db.v, 3);
  assert.ok((await store.listSnaps()).some(s => s.label === 'before upgrade'));
  for (const k of Object.keys(localStorage)) delete localStorage[k];
  localStorage.setItem('tt.v1', '{broken');
  assert.equal((await store.loadDB()).status, 'corrupt'); assert.equal(localStorage.getItem('tt.v1'), '{broken');
});
await t('first save of a new day snapshots the previous data; snapshots are pruned', async () => {
  for (const k of Object.keys(localStorage)) delete localStorage[k];
  const db = data.blank(); db.cfg.snaps = 2;
  await store.put('db', { ...db, meta: { lastExport: null, lastSnap: '2000-01-01' } });
  await store.saveDB(db); assert.equal((await store.listSnaps()).length, 1);
  for (let i = 0; i < 4; i++) await store.snapshot(db, 'manual ' + i, 2);
  assert.equal((await store.listSnaps()).length, 2);
});

/* ---------- views ---------- */
const row = (m, o = {}) => ({ ...data.mrow(), m, v: 'Comp', s: 3, r: 5, g: '6', ...o });
function seed() {
  const A = { id: 'A', name: 'Block A', weeks: [{ id: 'a1', title: 'Week 1', start: '2026-09-01', days: [{ id: 'ad', title: '', main: [row('Squat', { l: 190, rpe: '5.5', e: true, r: 3, s: 1 }), row('Bench', { l: 125, rpe: '5.5', e: true, r: 3, s: 1 }), row('Deadlift', { l: 210, rpe: '5.5', e: true, r: 3, s: 1 })], acc: [] }] }] };
  const B = { id: 'B', name: 'Block B', weeks: [
    { id: 'b1', title: 'Week 1', start: '2026-11-02', days: [
      { id: 'd1', title: 'Heavy', main: [row('Squat', { l: 195, rpe: '6', e: true, r: 3, s: 1, x: '' }), row('Squat', { b: true, i: '0.72', s: 3, r: 5 }), row('Bench', { v: 'Pause', x: '90-95', g: '6' }), row('Row', { v: '' })], acc: [{ ...data.arow(), m: 'Leg press', s: 3, r: '8-12', l: 100 }] },
      { id: 'd2', title: 'Light', main: [row('Deadlift', { l: 200, rpe: '6' })], acc: [] }] },
    { id: 'b2', title: 'Week 2', start: '2026-11-09', days: [{ id: 'd3', title: '', main: [row('Squat')], acc: [] }] }] };
  const db = data.blank(); db.mesos = [A, B]; db.meta.lastExport = null;
  for (let i = 0; i < 20; i++) db.nut['2026-11-' + String(i + 1).padStart(2, '0')] = { f: 80, c: 300, p: 180, am: 91 - i * 0.05, pm: 91.4 - i * 0.05 };
  db.meets = [{ id: 'm1', date: '2026-05-01', name: 'Nats', bw: '93', s: '250', b: '160', d: '280' }];
  db.plan = { date: '2027-03-01', name: 'Provincials', bw: '93' };
  setDB(db); S.mid = 'B'; S.wid = 'b1'; S.did = null; S.ref = null; S.pm = null; S.pw = null; S.range = 'all';
}
seed();
const html = s => out(s).innerHTML;

await t('Training: cards layout has lift tints, colour order, summary, and training max at the bottom', () => {
  DB.cfg.view = 'cards'; train.render(); const h = html('#tab-train');
  assert.ok(/class="card" data-lift="squat"/.test(h) && /class="card" data-lift="bench"/.test(h) && /class="card" data-lift="deadlift"/.test(h) === false);
  assert.ok(h.indexOf('RPE calculator') < h.indexOf('Training max')); assert.ok(h.indexOf('Edit plan') > 0);
  assert.ok(html('#dsum').includes('main sets') && html('#dsum').includes('volume load'));
});
await t('Training: table layout renders rows by id', () => {
  DB.cfg.view = 'table'; train.render(); const h = html('#tab-train');
  assert.ok(/<tr data-lift="squat">/.test(h) && h.includes('data-rid=')); assert.ok(!h.includes('class="card"'));
});
await t('Training: editing by row id, switching days, deleting a day', () => {
  const D = DB.mesos[1].weeks[0].days[0], r = D.main[0];
  train.input({}, { dataset: { rid: r.id, k: 'l' }, value: '200', tagName: 'INPUT', closest: () => ({ dataset: {} }) }, { rid: r.id, k: 'l' });
  assert.equal(r.l, '200');
  train.click.dy(null, { id: 'd2' }); assert.equal(S.did, 'd2');
  train.click.delday(); assert.equal(DB.mesos[1].weeks[0].days.length, 1); assert.equal(S.did, 'd1');
  train.click.addday(); assert.equal(DB.mesos[1].weeks[0].days.length, 2);
  train.click.addrow(null, { f: 'acc' }); train.click.vw(null, { v: 'cards' }); assert.equal(DB.cfg.view, 'cards');
});
await t('Training max auto = previous block best E1RM / 0.95', () => {
  S.did = 'd1'; train.render(); const m = html('#tab-train').match(/data-tm="squat"[^>]*placeholder="([^"]+)"/)[1];
  assert.equal(+m, +(225 / 0.95).toFixed(1));
});
await t('Program: copy a week from another mesocycle with RPE change, add, delete', () => {
  S.mid = 'B'; S.pm = 'A'; S.pw = 'a1'; prog.render();
  const q = { '#cw_week': 'a1', '#cw_to': 'b2', '#cw_rpe': '+0.5' }; for (const k in q) out(k).value = q[k];
  prog.click.cp(); const tw = DB.mesos[1].weeks[1]; assert.equal(tw.days[0].main[0].g, '6.5'); assert.equal(tw.days[0].main[0].rpe, '');
  out('#cw_week').value = 'a1'; out('#cw_rpe').value = '-1'; prog.click.addweek();
  assert.equal(DB.mesos[1].weeks.length, 3); assert.equal(DB.mesos[1].weeks[2].start, '2026-11-16');
  S.pm = 'B'; out('#cw_week').value = DB.mesos[1].weeks[2].id; prog.click.delweek(); assert.equal(DB.mesos[1].weeks.length, 2);
  S.pm = 'A'; out('#cw_week').value = 'a1'; prog.click.delweek(); assert.equal(DB.mesos[0].weeks.length, 1);   // refused: last week
  out('#m_name').value = 'Block C'; out('#m_start').value = '2027-01-04'; out('#m_tpl').value = 'B'; prog.click.mk();
  const C = DB.mesos[2]; assert.equal(C.name, 'Block C'); assert.equal(C.weeks[0].start, '2027-01-04');
  assert.equal(new Set([...JSON.stringify(C).matchAll(/"id":"([^"]+)"/g)].map(m => m[1])).size, [...JSON.stringify(C).matchAll(/"id":"/g)].length);
  seed();
});
await t('Progress: every range renders all charts', () => {
  for (const r of ['all', '8w', 'meso']) { S.range = r; progress.render(); }
  assert.ok(html('#c_bwraw').includes('<svg') || html('#c_bwraw').includes('No data'));
  S.range = 'all'; progress.render(); assert.ok(html('#c_squat').includes('Comp 250'));       // comp reference line label
  assert.ok(html('#c_squat').includes('stroke-dasharray'));                                    // mesocycle marks / reference lines
});
await t('Comp: entries, comparison, planning with attempts, countdown, classes', () => {
  comp.render(); const h = html('#cmpBox'), p = html('#planBox');
  assert.ok(h.includes('% of comp') && h.includes('GL points')); assert.ok(p.includes('Opener 91%') && p.includes('days') && p.includes('IPF') && p.includes('GL at limit'));
  assert.ok(p.includes('93 kg</td>') && p.includes('← target class'));
  comp.click.addmeet(); assert.equal(DB.meets.length, 2); comp.click.delmeet(null, { id: DB.meets[1].id }); assert.equal(DB.meets.length, 1);
});
await t('Settings: validation, unit switch, reminder banner data, reset', () => {
  settings.render(); const num = (k, v) => { const el = { dataset: { cfg: k }, value: v, classList: { toggle() { } } }; return settings.input({}, el, el.dataset); };
  num('step', '5'); assert.equal(DB.cfg.step, 5); num('rlo', '1.2'); assert.equal(DB.cfg.rlo, 0.97);   // rejected: low >= high
  num('rhi', '1.05'); assert.equal(DB.cfg.rhi, 1.05); num('step', 'abc'); assert.equal(DB.cfg.step, 5);
  settings.input({}, { dataset: { att: '0' }, value: '90', classList: { toggle() { } } }, { att: '0' }); assert.equal(DB.cfg.att[0], 0.9);
  DB.cfg.step = 2.5; settings.change({}, { value: 'lb' }, { cfgsel: 'unit' }); assert.equal(DB.cfg.unit, 'lb'); assert.equal(DB.cfg.step, 5); assert.equal(DB.cfg.kcal, 500);
  settings.change({}, { value: 'kg' }, { cfgsel: 'unit' }); assert.equal(DB.cfg.step, 2.5); assert.equal(DB.cfg.kcal, 1100);
  settings.click.resetcfg(); assert.equal(DB.cfg.rhi, 1.03);
});
await t('Settings: import replace / merge keep a snapshot; bad files are refused', async () => {
  seed(); const good = JSON.parse(JSON.stringify(DB)); good.nut['2030-01-01'] = { f: 1 }; good.mesos.push({ name: 'New block', weeks: [] });
  await settings.importText('{not json', 'replace'); assert.equal(DB.mesos.length, 2);
  await settings.importText(JSON.stringify({ mesos: 'x' }), 'replace'); assert.equal(DB.mesos.length, 2);
  await settings.importText(JSON.stringify(good), 'merge'); assert.equal(DB.mesos.length, 3); assert.ok(DB.nut['2030-01-01']);
  assert.ok((await store.listSnaps()).some(s => s.label === 'before merge'));
  const small = data.blank(); small.nut['2031-01-01'] = { f: 2 };
  await settings.importText(JSON.stringify(small), 'replace'); assert.equal(DB.mesos.length, 0); assert.ok(DB.nut['2031-01-01']);
  const snap = (await store.listSnaps()).find(s => s.label === 'before import'); await settings.click.restore(null, { key: snap.key });
  assert.equal(DB.mesos.length, 3);   // restoring brings the pre-import data back
});
await t('Daily log renders with maintenance data', () => {
  seed(); log.render(); assert.ok(html('#bioTable').includes('<tr') && html('#maintBox').includes('Maintenance'));
});

console.log(`\n${pass} passed${process.exitCode ? ', some FAILED' : ''}`);
