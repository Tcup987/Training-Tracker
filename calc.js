// Pure calculations. No DOM, no storage: every function takes the settings object `c` explicitly,
// so everything here can be unit-tested with `node tests/calc.test.mjs`.

export const LIFTS = ['squat', 'bench', 'deadlift'];
export const LK = { squat: 's', bench: 'b', deadlift: 'd' };      // lift -> key in a competition entry

export const DEFAULTS = {
  unit: 'kg',        // display unit for loads and bodyweight ('kg' | 'lb')
  step: 2.5,         // loads and estimates round to this increment
  e1div: 1.05,       // E1RM = table max / e1div
  tmfrac: 0.95,      // training max = previous block E1RM / tmfrac (the 100% estimate)
  rlo: 0.97,         // range low multiplier
  rhi: 1.03,         // range high multiplier
  kcal: 1100,        // maintenance: kcal per unit of weight change per week (1100 per kg)
  trend: 7,          // days averaged for the calorie and weight trends (and the rate of change)
  mwin: 20,          // days averaged for the maintenance estimate
  backupDays: 7,     // remind to back up after this many days
  snaps: 3,          // automatic snapshots to keep
  att: [0.91, 0.96, 1],   // opener / second / third attempt as a fraction of estimated max
  view: 'cards'      // training layout: 'cards' | 'table'
};

// RPE table: Q[k], k = 2*(reps-1 + 10-RPE); reps 1-10, RPE in 0.5 steps
export const Q = [1, .978, .955, .939, .922, .907, .892, .878, .863, .85, .837, .824, .811, .799, .786, .774, .762, .751, .739, .723, .707, .694, .68, .667, .653, .64];

export const n = v => { const x = parseFloat(v); return isFinite(x) ? x : null; };
export const mr = (x, step = 2.5) => Math.round(x / step) * step;
export const toKg = (v, u) => u === 'lb' ? v * 0.45359237 : v;
export const fromKg = (v, u) => u === 'lb' ? v / 0.45359237 : v;

export function pct(rpe, reps) {
  rpe = n(rpe); reps = n(reps);
  if (rpe == null || reps == null || reps < 1 || reps > 10) return null;
  const k = 2 * (reps - 1 + 10 - rpe);
  return Number.isInteger(k) && k >= 0 ? (Q[k] ?? null) : null;
}
export const est = (load, rpe, reps, c) => { const p = pct(rpe, reps); return p && load ? mr(load / p, c.step) : null; };

// "5-6" -> [5,6]; "90-95" -> [90,95]; "7" -> [7]
export const nums = t => String(t ?? '').replace(/[^0-9.\-]/g, '').split('-').map(parseFloat).filter(isFinite);
export const avgN = t => { const a = nums(t); return a.length ? a.reduce((x, y) => x + y, 0) / a.length : null; };
export const liftOf = m => {
  m = String(m || '').toLowerCase();
  return m.includes('squat') ? 'squat' : m.includes('bench') ? 'bench' : m.includes('deadlift') ? 'deadlift' : null;
};

// shift every number in a goal-RPE text ("6", "5-6") by dl, kept within 0-10
export const shiftRpe = (g, dl) => String(g).replace(/\d+(\.\d+)?/g, m => String(Math.min(10, Math.max(0, +(parseFloat(m) + dl).toFixed(2)))));
export const shiftRpeWeek = (w, dl) => w.days.forEach(d => d.main.forEach(r => { if (r.g !== '' && r.g != null) r.g = shiftRpe(r.g, dl); }));

/**
 * Per-week results. Rows are looked up by id: out.byId[rowId] = { load, it }.
 * E1RM per lift = best estimated max among ticked (r.e) top sets / e1div.
 */
export function calcWeek(w, c) {
  const out = { byId: {}, e: {}, vol: 0, it: null }, best = {}, its = [];
  w.days.forEach(d => {
    let top = null;
    d.main.forEach(r => {
      const lift = liftOf(r.m), reps = n(r.r), rpe = n(r.rpe) ?? avgN(r.g);
      let load = n(r.l), it = n(r.i), M = null;
      if (r.b) { M = top ? est(top.load, top.rpe, top.reps, c) : null; load = M && it != null ? mr(M * it, c.step) : null; }
      else {
        M = est(load, rpe, reps, c); it = M ? load / M : null; top = { load, rpe, reps };
        if (lift && r.e && M) { if (!best[lift] || M > best[lift]) best[lift] = M; its.push(it); }
      }
      if (lift) out.vol += (n(r.s) || 0) * (reps || 0);
      out.byId[r.id] = { load, it };
    });
  });
  LIFTS.forEach(l => { if (best[l]) out.e[l] = mr(best[l] / c.e1div, c.step); });
  out.it = its.length ? its.reduce((a, b) => a + b, 0) / its.length : null;
  return out;
}

// Training max: typed value for the mesocycle, else best E1RM of the previous mesocycle / tmfrac
export function prevMax(mesos, mi, l, c) {
  const P = mesos[mi - 1]; if (!P) return null;
  let b = null;
  P.weeks.forEach(w => { const v = calcWeek(w, c).e[l]; if (v && (b == null || v > b)) b = v; });
  return b;
}
export const prevTM = (mesos, mi, l, c) => { const v = prevMax(mesos, mi, l, c); return v == null ? null : v / c.tmfrac; };
export const tmax = (mesos, mi, l, c) => n(mesos[mi]?.tm?.[l]) ?? prevTM(mesos, mi, l, c);

// Load range for a top set: max x RPE% x relative intensity x (rlo, rhi), rounded to step
export function estRange(TM, r, c) {
  if (!r || r.b) return null;
  const lift = liftOf(r.m), tm = lift && TM[lift]; if (!tm) return null;
  const rpe = avgN(r.g); if (rpe == null) return null;
  const p = pct(Math.round(rpe * 2) / 2, r.r); if (!p) return null;
  const rel = nums(r.x), lo = (rel.length ? Math.min(...rel) : 100) / 100, hi = (rel.length ? Math.max(...rel) : 100) / 100, base = tm * p;
  return [mr(base * lo * c.rlo, c.step), mr(base * hi * c.rhi, c.step)];
}

// Per-day volume summary (needs calcWeek's byId so computed back-off loads are included)
export function daySummary(D, byId) {
  const o = { sets: 0, reps: 0, ton: 0, tops: 0, acc: 0, byLift: { squat: 0, bench: 0, deadlift: 0 } };
  D.main.forEach(r => {
    const s = n(r.s) || 0, rp = n(r.r) || 0, ld = byId[r.id]?.load || 0, l = liftOf(r.m);
    o.sets += s; o.reps += s * rp; o.ton += s * rp * ld;
    if (!r.b) o.tops++;
    if (l) o.byLift[l] += s * rp;
  });
  D.acc.forEach(r => { o.acc += n(r.s) || 0; });
  return o;
}

// Daily nutrition and bodyweight series (continuous days from first to last entry)
export const addD = (s, k) => { const [p, q, r] = s.split('-').map(Number); return new Date(Date.UTC(p, q - 1, r + k)).toISOString().slice(0, 10); };
export function bio(nut, c) {
  const ds = Object.keys(nut).sort(); if (!ds.length) return [];
  const days = []; for (let d = ds[0]; d <= ds[ds.length - 1]; d = addD(d, 1)) days.push(d);
  const cal = days.map(d => { const x = nut[d] || {}; return (n(x.f) || 0) * 9 + (n(x.c) || 0) * 4 + (n(x.p) || 0) * 4 || null; });
  const am = days.map(d => n((nut[d] || {}).am) || null), pm = days.map(d => n((nut[d] || {}).pm) || null);
  const avg = (a, i, lo, hi) => { const v = a.slice(Math.max(0, i + lo), i + hi + 1).filter(x => x != null); return v.length ? v.reduce((s, x) => s + x, 0) / v.length : null; };
  const slope = y => { const m = y.length, xm = (m + 1) / 2, ym = y.reduce((a, b) => a + b, 0) / m; let a = 0, b = 0; y.forEach((v, i) => { a += (i + 1 - xm) * (v - ym); b += (i + 1 - xm) ** 2; }); return a / b; };
  // centered windows: N days = floor((N-1)/2) before, the rest after (7 -> -3..+3, 20 -> -9..+10)
  const win = N => { N = Math.max(1, Math.round(N)); const lo = -Math.floor((N - 1) / 2); return [lo, N - 1 + lo]; };
  const [tl, th] = win(c.trend || 7), [ml, mh] = win(c.mwin || 20);
  const avgC = cal.map((v, i) => v != null ? avg(cal, i, tl, th) : null);
  const avgA = am.map((v, i) => v != null ? avg(am, i, tl, th) : null);
  const rate = days.map((_, i) => { if (am[i] == null) return null; const y = avgA.slice(Math.max(0, i + tl), i + th + 1).filter(x => x != null); return y.length > 1 ? slope(y) * 7 : null; });
  const maint = days.map((_, i) => avgA[i] != null && cal[i] != null && rate[i] != null ? avgC[i] - rate[i] * c.kcal : null);
  const mAvg = days.map((_, i) => maint[i] != null ? avg(maint, i, ml, mh) : null);
  return days.map((d, i) => ({ d, cal: cal[i], avgC: avgC[i], am: am[i], pm: pm[i], avgA: avgA[i], rate: rate[i], maint: maint[i], mAvg: mAvg[i] }));
}

// One row per dated week that has an E1RM (the "Strength Summary")
export function progRows(mesos, c) {
  const r = [];
  mesos.forEach(m => m.weeks.forEach(w => {
    if (!w.start) return;
    const x = calcWeek(w, c);
    if (x.e.squat || x.e.bench || x.e.deadlift) r.push({ d: w.start, ...x.e, vol: x.vol || null, it: x.it });
  }));
  return r.sort((a, b) => a.d < b.d ? -1 : 1);
}

// Latest E1RM per lift (weeks starting up to t) and latest bodyweight
export function currentPerf(mesos, nut, c, t) {
  const rows = progRows(mesos, c), upto = rows.filter(r => r.d <= t), pool = upto.length ? upto : rows, e = {};
  LIFTS.forEach(l => { const r = [...pool].reverse().find(x => x[l]); if (r) e[l] = { v: r[l], d: r.d }; });
  const b = bio(nut, c); let bw = null, bwd = null;
  for (let i = b.length - 1; i >= 0; i--) { const v = b[i].avgA ?? b[i].am; if (v) { bw = v; bwd = b[i].d; break; } }
  return { e, bw, bwd };
}

// IPF GL (Goodlift) points, powerlifting total: total*100 / (A - B*e^(-C*bw)), kg
const GLC = {
  m: { classic: [1199.72839, 1025.18162, 0.00921], equipped: [1236.25115, 1449.21864, 0.01644] },
  f: { classic: [610.32796, 1045.59282, 0.03048], equipped: [758.63878, 949.31382, 0.02435] }
};
export function glKg(totalKg, bwKg, sex, equip) {
  const k = GLC[sex]?.[equip];
  if (!k || !totalKg || !bwKg) return null;
  return totalKg * 100 / (k[0] - k[1] * Math.exp(-k[2] * bwKg));
}
export const glPts = (total, bw, sex, equip, unit = 'kg') => (total && bw) ? glKg(toKg(total, unit), toKg(bw, unit), sex, equip) : null;

// IPF weight classes (kg upper limits; the open class is the last limit + "+")
export const CLASSES = { m: [59, 66, 74, 83, 93, 105, 120], f: [47, 52, 57, 63, 69, 76, 84] };
export function weightClass(bwKg, sex) {
  const L = CLASSES[sex] || CLASSES.m, i = L.findIndex(x => bwKg <= x);
  return i < 0 ? { i: L.length, limit: null, label: L[L.length - 1] + '+' } : { i, limit: L[i], label: String(L[i]) };
}

// Attempts from a 100% max estimate
export const attempts = (max100, c) => c.att.map(a => mr(max100 * a, c.step));
