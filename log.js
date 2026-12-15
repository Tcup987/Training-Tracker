// Daily log tab: nutrition, bodyweight, maintenance estimate.
import { DB, S, save, U } from '../state.js';
import { $, esc, fd } from '../ui.js';
import { n, bio } from '../calc.js';

const NF = [['f', 'Fat (g)'], ['c', 'Carbs (g)'], ['p', 'Protein (g)'], ['am', 'Weight AM'], ['pm', 'Weight PM'], ['w', 'Water']];

export function render() {
  const d = DB.nut[S.date] || {}, u = U();
  const inp = ([k, l]) => `<label>${l}${k === 'am' || k === 'pm' ? ` (${u})` : ''}<input data-n="${k}" inputmode="decimal" size="6" value="${d[k] ?? ''}"></label>`;
  $('#tab-log').innerHTML = `<div class="cols"><div class="panel"><h2>Log a day</h2>
  <div class="row" style="margin-bottom:12px"><label>Date<input type="date" id="f_date" value="${S.date}"></label><span class="hint">${DB.nut[S.date] ? 'Editing an entry' : 'New entry'} · saves as you type</span></div>
  <div class="row">${NF.slice(0, 3).map(inp).join('')}<label>Calories<div class="big" id="cal">–</div></label></div>
  <div class="row" style="margin-top:12px">${NF.slice(3).map(inp).join('')}</div>
  <p class="hint">Calories = fat×9 + carbs×4 + protein×4.</p></div>
  <div class="panel" id="maintBox"></div></div>
  <h3>Last 14 days</h3><div class="panel scroll"><table id="bioTable"></table></div>
  <p class="hint">Tap a row to edit that day.</p>`;
  updCal(); rBio();
}

function updCal() {
  const d = DB.nut[S.date] || {}, v = (n(d.f) || 0) * 9 + (n(d.c) || 0) * 4 + (n(d.p) || 0) * 4;
  $('#cal').textContent = v ? Math.round(v) : '–';
}

function rBio() {
  const b = bio(DB.nut, DB.cfg), u = U(), tw = DB.cfg.trend;
  let m = null; for (let i = b.length - 1; i >= 0; i--) if (b[i].mAvg) { m = b[i]; break; }
  const lastA = [...b].reverse().find(r => r.avgA), mb = $('#maintBox');
  if (!mb.contains(document.activeElement)) mb.innerHTML = `<h2>Maintenance</h2><div><span class="big">${m ? Math.round(m.mAvg) : '–'}</span><span class="unit">kcal / day</span></div>
  <p class="hint">${m ? 'Average of recent estimates, as of ' + fd(m.d) + '.' : 'Not enough weight and calorie data yet.'}</p>
  <div class="row" style="margin-top:12px"><label>Comp weight (${u})<input data-n="comp" inputmode="decimal" size="6" value="${DB.comp ?? ''}"></label></div>
  <p class="hint">${lastA && DB.comp ? 'Latest average AM weight is ' + (lastA.avgA - DB.comp >= 0 ? '+' : '') + (lastA.avgA - DB.comp).toFixed(1) + ' ' + u + ' from comp.' : ''}</p>`;
  const f1 = v => v == null ? '–' : Math.round(v * 10) / 10;
  $('#bioTable').innerHTML = `<tr><th>Date</th><th class="n">Calories</th><th class="n">${tw}-day avg</th><th class="n">AM</th><th class="n">Avg AM</th><th class="n">${u}/wk</th><th class="n">Maint.</th></tr>` +
    b.slice(-14).reverse().map(r => `<tr class="link" data-act="pick" data-day="${r.d}"><td>${fd(r.d)}</td><td class="n">${r.cal ? Math.round(r.cal) : '–'}</td><td class="n">${r.avgC ? Math.round(r.avgC) : '–'}</td><td class="n">${f1(r.am)}</td><td class="n">${f1(r.avgA)}</td><td class="n">${r.rate == null ? '–' : r.rate.toFixed(2)}</td><td class="n">${r.mAvg ? Math.round(r.mAvg) : '–'}</td></tr>`).join('');
}
let bt; const rBioSoon = () => { clearTimeout(bt); bt = setTimeout(() => { if (S.tab === 'log') rBio(); }, 500); };

export function input(e, t, d) {
  if (!d.n) return false;
  if (d.n === 'comp') { DB.comp = n(t.value); save(); rBioSoon(); return true; }
  const o = DB.nut[S.date] || (DB.nut[S.date] = {}), v = t.value.trim();
  if (v === '') delete o[d.n]; else if (isFinite(+v)) o[d.n] = +v;
  if (!Object.keys(o).length) delete DB.nut[S.date];
  save(); updCal(); rBioSoon(); return true;
}
export function change(e, t) {
  if (t.id === 'f_date') { if (t.value) { S.date = t.value; render(); } return true; }
  return false;
}
export const click = { pick(b, d) { S.date = d.day; render(); scrollTo(0, 0); } };
