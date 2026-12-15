// Comp tab: competition maxes + GL, current performance vs a chosen entry, and meet planning
// (attempt suggestions, projected total and GL, countdown, weight classes).
import { DB, S, save, U } from '../state.js';
import { $, $$, esc, cap, fd, today, daysB } from '../ui.js';
import { n, LIFTS, LK, mr, toKg, glPts, glKg, currentPerf, CLASSES, weightClass } from '../calc.js';
import { uid } from '../data.js';

const meetTotal = m => { const v = [m.s, m.b, m.d].map(n); return v.every(x => x != null) ? v[0] + v[1] + v[2] : null; };
const f2 = v => v == null ? '–' : v.toFixed(2);

export function render() {
  const u = U();
  const rows = DB.meets.map(m => `<tr><td><input type="date" data-meet="${m.id}" data-k="date" data-w="dt" value="${esc(m.date)}"></td>
  <td><input data-meet="${m.id}" data-k="name" data-w="nm" placeholder="Meet" value="${esc(m.name)}"></td>
  ${['bw', 's', 'b', 'd'].map(k => `<td><input data-meet="${m.id}" data-k="${k}" data-w="${k === 'bw' ? 'bw' : 'lf'}" inputmode="decimal" value="${esc(m[k])}"></td>`).join('')}
  <td class="n" data-mc="${m.id}|t"></td><td class="n" data-mc="${m.id}|g"></td><td><button class="x" data-act="delmeet" data-id="${m.id}">×</button></td></tr>`).join('');
  $('#tab-meets').innerHTML = `<div class="panel"><h2>Competition maxes</h2>
  <div class="row"><label>Sex<select data-set="sex"><option value="m" ${DB.sex === 'm' ? 'selected' : ''}>Men</option><option value="f" ${DB.sex === 'f' ? 'selected' : ''}>Women</option></select></label>
  <label>Equipment<select data-set="equip"><option value="classic" ${DB.equip === 'classic' ? 'selected' : ''}>Classic</option><option value="equipped" ${DB.equip === 'equipped' ? 'selected' : ''}>Equipped</option></select></label></div>
  <div class="scroll" style="margin-top:12px"><table><tr><th>Date</th><th>Meet</th><th>BW</th><th>Squat</th><th>Bench</th><th>Dead</th><th class="n">Total</th><th class="n">GL</th><th></th></tr>${rows}</table></div>
  <div style="margin-top:10px"><button class="go" data-act="addmeet">+ Add competition</button></div>
  <p class="hint">Enter bodyweight and best squat, bench and deadlift for each meet (${u}). GL = IPF GL points: total × 100 ÷ (A − B·e^(−C·BW)), 2020 IPF coefficients for the sex and equipment selected${u === 'lb' ? '; pounds are converted to kg for GL' : ''}.</p></div>
  <div class="panel"><h2>Current vs competition</h2><div id="cmpBox"></div></div>
  <div class="panel"><h2>Meet planning</h2>${planForm()}<div id="planBox"></div></div>`;
  meetCells(); rCmp(); rPlan();
}

function meetCells() {
  $$('[data-mc]').forEach(td => {
    const [id, k] = td.dataset.mc.split('|'), m = DB.meets.find(x => x.id === id); if (!m) return;
    const t = meetTotal(m);
    if (k === 't') td.textContent = t == null ? '–' : +t.toFixed(1);
    else { const g = glPts(t, n(m.bw), DB.sex, DB.equip, U()); td.textContent = g == null ? '–' : g.toFixed(2); }
  });
}

function rCmp() {
  const box = $('#cmpBox'); if (!box) return;
  const M = DB.meets, c = DB.cfg, u = c.unit;
  if (!M.length) { box.innerHTML = '<p class="empty">Add a competition entry above to compare against.</p>'; return; }
  let ref = M[0]; M.forEach(m => { if (String(m.date || '') >= String(ref.date || '')) ref = m; });
  ref = M.find(m => m.id === S.ref) || ref;
  const cp = currentPerf(DB.mesos, DB.nut, c, today()), k = DB.basis === 'e1rm' ? 1 : 1 / c.tmfrac, rbw = n(ref.bw);
  const cur = {}; LIFTS.forEach(l => { if (cp.e[l]) cur[l] = Math.round(cp.e[l].v * k * 10) / 10; });
  const dc = (cv, r, dp) => {
    if (cv == null || r == null) return '<td class="n">–</td><td class="n">–</td>';
    const d = cv - r; return `<td class="n" style="color:${d >= 0 ? '#3DDC84' : '#F0766B'}">${d >= 0 ? '+' : '−'}${Math.abs(d).toFixed(dp)}</td><td class="n">${(cv / r * 100).toFixed(1)}%</td>`;
  };
  const row = (label, r, cv, dp) => `<tr><td>${label}</td><td class="n">${r == null ? '–' : r.toFixed(dp)}</td><td class="n">${cv == null ? '–' : cv.toFixed(dp)}</td>${dc(cv, r, dp)}</tr>`;
  const rt = meetTotal(ref), ct = LIFTS.every(l => cur[l] != null) ? LIFTS.reduce((s, l) => s + cur[l], 0) : null;
  const src = LIFTS.filter(l => cp.e[l]).map(l => `${cap(l)} ${fd(cp.e[l].d)}`).join(', ');
  box.innerHTML = `<div class="row"><label>Compare against<select data-ref="1">${M.map(m => `<option value="${m.id}" ${m.id === ref.id ? 'selected' : ''}>${esc(m.date)} ${esc(m.name)}</option>`).join('')}</select></label>
  <label>Current performance basis<select data-set="basis"><option value="full" ${DB.basis !== 'e1rm' ? 'selected' : ''}>100% max (E1RM ÷ ${c.tmfrac})</option><option value="e1rm" ${DB.basis === 'e1rm' ? 'selected' : ''}>E1RM as calculated</option></select></label></div>
  <div class="scroll" style="margin-top:10px"><table><tr><th></th><th class="n">Comp</th><th class="n">Current</th><th class="n">Diff</th><th class="n">% of comp</th></tr>
  ${LIFTS.map(l => row(cap(l), n(ref[LK[l]]), cur[l] ?? null, 1)).join('')}${row('Total', rt, ct, 1)}${row('GL points (current BW)', glPts(rt, rbw, DB.sex, DB.equip, u), glPts(ct, cp.bw, DB.sex, DB.equip, u), 2)}${rbw ? row('GL points (at comp BW)', glPts(rt, rbw, DB.sex, DB.equip, u), glPts(ct, rbw, DB.sex, DB.equip, u), 2) : ''}</table></div>
  <p class="hint">Current BW: ${cp.bw ? cp.bw.toFixed(1) + ' ' + u + ' (latest ' + c.trend + '-day average AM weight, ' + fd(cp.bwd) + ')' : 'none logged yet'}. Current lifts use your latest E1RM per lift${src ? ' (' + src + ')' : ''}.</p>`;
}

// the meet inputs are drawn once (not re-drawn while typing, so focus is kept); rPlan() redraws only the results below them
function planForm() {
  const pl = DB.plan, u = U(), cp = currentPerf(DB.mesos, DB.nut, DB.cfg, today());
  return `<div class="row"><label>Meet<input data-pl="name" size="14" placeholder="Name" value="${esc(pl.name)}"></label><label>Date<input type="date" data-pl="date" value="${esc(pl.date)}"></label>
  <label>Target BW (${u})<input data-pl="bw" inputmode="decimal" size="6" placeholder="${cp.bw ? cp.bw.toFixed(1) : ''}" value="${esc(pl.bw)}"></label></div>`;
}
// Meet planning: attempts from current estimated maxes, projected total and GL, countdown, weight classes
function rPlan() {
  const box = $('#planBox'); if (!box) return;
  const c = DB.cfg, u = c.unit, pl = DB.plan, cp = currentPerf(DB.mesos, DB.nut, c, today()), k = 1 / c.tmfrac;
  const est = {}; LIFTS.forEach(l => { if (cp.e[l]) est[l] = cp.e[l].v * k; });
  const att = l => est[l] ? c.att.map(a => mr(est[l] * a, c.step)) : null;
  const tot = [0, 1, 2].map(j => LIFTS.every(l => est[l]) ? LIFTS.reduce((s, l) => s + att(l)[j], 0) : null);
  const planBw = n(pl.bw), bw = planBw || cp.bw, bwKg = bw ? toKg(bw, u) : null;
  const days = pl.date ? daysB(today(), pl.date) : null;
  const count = pl.date ? (days > 0 ? `${days} days (${(days / 7).toFixed(1)} weeks) to go` : days === 0 ? 'Meet day!' : `The meet date passed ${-days} days ago`) : 'Set a meet date to see the countdown.';
  const cls = bwKg ? weightClass(bwKg, DB.sex) : null, L = CLASSES[DB.sex];
  const crow = L.map((lim, i) => {
    const g = tot[2] ? glKg(toKg(tot[2], u), lim, DB.sex, DB.equip) : null, here = cls && cls.i === i;
    return `<tr${here ? ' class="hl"' : ''}><td>${lim} kg</td><td class="n">${f2(g)}</td><td>${here ? '← ' + (planBw ? 'target' : 'current') + ' class' : ''}</td></tr>`;
  }).join('') + `<tr${cls && cls.limit == null ? ' class="hl"' : ''}><td>${L[L.length - 1]}+ kg</td><td class="n">–</td><td>${cls && cls.limit == null ? '← ' + (planBw ? 'target' : 'current') + ' class' : ''}</td></tr>`;
  const pc = c.att.map(a => Math.round(a * 100) + '%');
  box.innerHTML = `<p class="hint"><b>${esc(pl.name || 'Meet')}</b>: ${count}</p>
  <div class="scroll" style="margin-top:10px"><table><tr><th></th><th class="n">Est. max (100%)</th><th class="n">Opener ${pc[0]}</th><th class="n">2nd ${pc[1]}</th><th class="n">3rd ${pc[2]}</th></tr>
  ${LIFTS.map(l => `<tr><td>${cap(l)}</td><td class="n">${est[l] ? +est[l].toFixed(1) : '–'}</td>${att(l) ? att(l).map(v => `<td class="n">${v}</td>`).join('') : '<td class="n">–</td>'.repeat(3)}</tr>`).join('')}
  <tr><td><b>Total</b></td><td class="n">${LIFTS.every(l => est[l]) ? +LIFTS.reduce((s, l) => s + est[l], 0).toFixed(1) : '–'}</td>${tot.map(v => `<td class="n"><b>${v ?? '–'}</b></td>`).join('')}</tr></table></div>
  <p class="hint">Estimated max = latest E1RM ÷ ${c.tmfrac}. Attempt percentages and rounding are in Settings. Projected total (all three third attempts): <b>${tot[2] ?? '–'} ${u}</b>${tot[2] && bw ? ` · GL <b>${f2(glPts(tot[2], bw, DB.sex, DB.equip, u))}</b> at ${(+bw).toFixed(1)} ${u}` : ''}${tot[0] && bw ? ` · opener total ${tot[0]} ${u} (GL ${f2(glPts(tot[0], bw, DB.sex, DB.equip, u))})` : ''}.</p>
  <h3>Weight classes (IPF, ${DB.sex === 'f' ? 'women' : 'men'})</h3>
  <p class="hint" style="margin-top:0">${cls ? `${planBw ? 'Target' : 'Current'} bodyweight ${(+bw).toFixed(1)} ${u}${u === 'lb' ? ` (${bwKg.toFixed(1)} kg)` : ''} falls in the <b>${cls.label} kg</b> class${cls.limit ? ` (${(cls.limit - bwKg).toFixed(1)} kg under the limit)` : ''}.` : 'Log a bodyweight or enter a target BW to see your class.'} The GL column scores your projected total at each class's upper limit. Check your federation's class limits.</p>
  <div class="scroll"><table><tr><th>Class</th><th class="n">GL at limit</th><th></th></tr>${crow}</table></div>`;
}

export function input(e, t, d) {
  if (d.meet) { const m = DB.meets.find(x => x.id === d.meet); if (!m) return true; m[d.k] = t.value; save(); meetCells(); rCmp(); rPlan(); return true; }
  if (d.pl) { DB.plan[d.pl] = t.value; save(); rPlan(); return true; }
  return false;
}
export function change(e, t, d) {
  if (d.set) { DB[d.set] = t.value; save(); render(); return true; }
  if (d.ref != null) { S.ref = t.value; rCmp(); return true; }
  return false;
}
export const click = {
  addmeet() { const m = { id: uid(), date: today(), name: '', bw: '', s: '', b: '', d: '' }; DB.meets.push(m); S.ref = null; save(); render(); },
  delmeet(b, d) { if (!confirm('Delete this competition entry?')) return; DB.meets.splice(DB.meets.findIndex(m => m.id === d.id), 1); S.ref = null; save(); render(); }
};
