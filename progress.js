// Progress tab: charts with a date-range filter, mesocycle boundaries, competition reference
// lines on the E1RM charts, and tap-to-see-value.
import { DB, S, curM } from '../state.js';
import { $, cap, fd, today, addD } from '../ui.js';
import { n, LIFTS, LK, progRows, bio } from '../calc.js';
import { chart, tip } from '../chart.js';

const COL = { squat: '#6AA9E6', bench: '#F0766B', deadlift: '#D9B35A' };
const RANGES = [['8w', 'Last 8 weeks'], ['meso', 'This mesocycle'], ['all', 'All']];

// "Peaking 4-1" -> "4-1": only the trailing x-x number (falls back to the first few characters)
const shortName = s => { const m = String(s).match(/(\d+\s*-\s*\d+)\s*$/); return m ? m[1].replace(/\s+/g, '') : String(s).slice(0, 6); };

// null = everything; otherwise { from, to } ISO dates
function bounds() {
  if (S.range === '8w') return { from: addD(today(), -56), to: today() };
  if (S.range === 'meso') {
    const M = curM(), ds = M ? M.weeks.map(w => w.start).filter(Boolean).sort() : [];
    if (ds.length) return { from: ds[0], to: addD(ds[ds.length - 1], 6) };
  }
  return null;
}
// the competition entry used for reference lines: the one chosen on the Comp tab, else the latest
function refMeet() {
  const M = DB.meets; if (!M.length) return null;
  let r = M[0]; M.forEach(m => { if (String(m.date || '') >= String(r.date || '')) r = m; });
  return M.find(m => m.id === S.ref) || r;
}

export function render() {
  const c = DB.cfg, u = c.unit, P = progRows(DB.mesos, c), B = bio(DB.nut, c), rb = bounds(), el = $('#tab-progress');
  const inR = d => !rb || (d >= rb.from && d <= rb.to), keep = (rows, key) => rows.filter(r => r[key] != null && r[key] !== 0 && inR(r.d));
  const best = l => {
    const v = P.filter(r => r[l]); if (!v.length) return '';
    const b = v.reduce((a, r) => r[l] > a[l] ? r : a), la = v[v.length - 1];
    return `<div class="tile" style="border-color:${COL[l]}"><span>${cap(l)} E1RM</span><b>${la[l]}</b> ${u}<span>Best ${b[l]} ${u}, ${fd(b.d)}</span></div>`;
  };
  const ch = (id, t) => `<h3>${t}</h3><div class="panel"><div id="${id}" class="chartbox"></div></div>`;
  el.innerHTML = `<div class="seg"><span class="muted">Range</span>${RANGES.map(([k, l]) => `<button data-act="rng" data-r="${k}" aria-pressed="${S.range === k}">${l}</button>`).join('')}</div>
  <div class="tiles">${LIFTS.map(best).join('')}</div><h3>Estimated 1RM</h3>
  <div class="three">${LIFTS.map(l => `<div class="panel"><div class="sub" style="margin-top:0">${cap(l)}</div><div id="c_${l}" class="chartbox"></div></div>`).join('')}</div>
  ${ch('c_vol', 'Weekly volume (S+B+D reps)')}${ch('c_it', 'Average intensity')}${ch('c_bw', `Body weight (${u}, ${c.trend}-day avg AM)`)}${ch('c_bwraw', `Body weight (${u}, daily AM / PM, unaveraged)`)}${ch('c_cal', 'Calories and estimated maintenance')}${ch('c_rate', `Rate of change (${u} / week)`)}
  <p class="hint">Tap or click a point to see its date and value. Dashed vertical lines mark the start of each mesocycle. On the E1RM charts the dashed horizontal line is your competition max${DB.basis === 'e1rm' ? '' : ` on the E1RM scale (comp × ${c.tmfrac})`}, from the latest (or selected) entry on the Comp tab.</p>`;

  const base = { x0: rb?.from, x1: rb?.to, marks: DB.mesos.map(m => ({ d: m.weeks.find(w => w.start)?.start, label: shortName(m.name) })).filter(x => x.d) };
  const meet = refMeet(), k = DB.basis === 'e1rm' ? 1 : c.tmfrac;
  LIFTS.forEach(l => {
    const v = meet && n(meet[LK[l]]);
    chart('c_' + l, [{ p: keep(P, l).map(r => [r.d, r[l]]), color: COL[l], dots: true }], { ...base, mult: c.step, refs: v ? [{ v: v * k, label: 'Comp ' + v }] : [] });
  });
  chart('c_vol', [{ p: keep(P, 'vol').map(r => [r.d, r.vol]), color: '#3DDC84', dots: true }], base);
  chart('c_it', [{ p: keep(P, 'it').map(r => [r.d, r.it]), color: '#E6EFEA', dots: true }], base);
  chart('c_bw', [{ p: keep(B, 'avgA').map(r => [r.d, r.avgA]), color: '#3DDC84' }], base);
  chart('c_bwraw', [{ name: 'AM', p: keep(B, 'am').map(r => [r.d, r.am]), color: '#3DDC84', line: false, dots: true },
    { name: 'PM', p: keep(B, 'pm').map(r => [r.d, r.pm]), color: '#6AA9E6', line: false, dots: true }], base);
  chart('c_cal', [{ name: 'Daily', p: keep(B, 'cal').map(r => [r.d, r.cal]), color: '#6B7F75', line: false, dots: true },
    { name: c.trend + '-day avg', p: keep(B, 'avgC').map(r => [r.d, r.avgC]), color: '#E6EFEA' },
    { name: 'Est. maintenance avg', p: keep(B, 'mAvg').map(r => [r.d, r.mAvg]), color: '#F0766B' }], { ...base, min: 2000, max: 5000, step: 500 });
  const rl = u === 'lb' ? 3 : 1.5;
  chart('c_rate', [{ p: B.filter(r => r.rate != null && inR(r.d)).map(r => [r.d, r.rate]), color: '#3DDC84' }], { ...base, min: -rl, max: rl, step: rl / 3, zero: true });
}

// any click inside a chart shows the nearest value
export function raw(e) { const box = e.target.closest('.chartbox'); if (box) tip(box.id, e.clientX, e.clientY); }
export const click = { rng(b, d) { S.range = d.r; render(); } };
