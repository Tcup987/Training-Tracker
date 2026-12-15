// Training tab: week and day selection, card or table layout, per-day volume summary,
// RPE calculator, training maxes. Rows are found by id (data-rid), never by list position.
import { DB, S, save, curM, curW, curD, U } from '../state.js';
import { $, $$, esc, cap, fit, fd } from '../ui.js';
import { n, LIFTS, liftOf, pct, mr, calcWeek, tmax, prevTM, estRange, daySummary } from '../calc.js';
import { mrow, arow, newDay } from '../data.js';

const COL = { squat: '#6AA9E6', bench: '#F0766B', deadlift: '#D9B35A' };
// [key, short header, full name]
const MC = [['m', 'Movement'], ['v', 'Variation'], ['s', 'Sets'], ['r', 'Reps'], ['g', 'Goal', 'Goal RPE'], ['x', 'Rel %', 'Relative intensity vs comp (comp = 100)'], ['est', 'Range', 'Estimated load range'], ['l', 'Load', 'Load (drives back-offs, intensity, E1RM)'], ['rpe', 'RPE', 'Logged RPE'], ['i', 'Int.', 'Intensity'], ['e', 'E1RM', 'Counts toward the week E1RM'], ['b', 'Back', 'Back-off set']];
const AC = [['m', 'Exercise'], ['s', 'Sets'], ['r', 'Reps'], ['l', 'Load'], ['g', 'RIR', 'Goal RIR'], ['n', 'Notes']];
const LAB = { m: 'Movement', v: 'Variation', s: 'Sets', r: 'Reps', g: 'Goal RPE', x: 'Rel %' };

const rowOf = (D, id) => D && (D.main.find(r => r.id === id) || D.acc.find(r => r.id === id));
const liftAttr = r => { const l = liftOf(r.m); return l ? ` data-lift="${l}"` : ''; };

// one input control; computed cells are disabled and filled by refreshCalc()
function field(f, r, k) {
  const at = `data-rid="${r.id}" data-k="${k}"`;
  if (k === 'b') return `<input type="checkbox" ${at} ${r.b ? 'checked' : ''}>`;
  if (k === 'e') return `<input type="checkbox" ${at} ${r.e ? 'checked' : ''} ${r.b ? 'disabled' : ''}>`;
  if (k === 'est') return `<input class="auto" disabled ${r.b ? '' : `data-est="${r.id}"`} data-w="est">`;
  if (k === 'x' && r.b) return '<input class="auto" disabled data-w="x">';
  if (f === 'main' && k === 'l' && r.b) return `<input class="auto" disabled data-calc="${r.id}|load" data-w="l">`;
  if (f === 'main' && k === 'i' && !r.b) return `<input class="auto" disabled data-calc="${r.id}|it" data-w="i">`;
  if (['m', 'v', 'n'].includes(k)) return `<textarea rows="1" ${at} data-w="${k}">${esc(r[k])}</textarea>`;
  const dec = (f === 'main' ? ['s', 'r', 'l', 'rpe', 'i'] : ['s', 'l']).includes(k);
  return `<input ${at} data-w="${k}" ${dec ? 'inputmode="decimal"' : ''} value="${esc(r[k])}">`;
}

/* ---------- table layout ---------- */
function tableHtml(D) {
  const head = c => '<tr>' + c.map(x => `<th title="${x[2] || x[1]}">${x[1]}</th>`).join('') + '<th></th></tr>';
  const rows = (f, C, list) => list.map(r => `<tr${liftAttr(r)}>` + C.map(([k]) => `<td>${field(f, r, k)}</td>`).join('') + `<td><button class="x" data-act="del" data-rid="${r.id}">×</button></td></tr>`).join('');
  return `<div class="sub">Main lifts</div><div class="panel scroll"><table>${head(MC)}${rows('main', MC, D.main)}</table></div><button class="quiet" data-act="addrow" data-f="main">+ Main lift</button>
  <div class="sub">Accessories</div><div class="panel scroll"><table>${head(AC)}${rows('acc', AC, D.acc)}</table></div><button class="quiet" data-act="addrow" data-f="acc">+ Accessory</button>`;
}

/* ---------- compact card layout: logging fields up front, plan fields folded away ---------- */
function cardMain(r) {
  return `<div class="card"${liftAttr(r)}>
  <div class="chead"><div><b data-name>${esc(r.m || 'Movement')}</b> <span class="muted" data-var>${r.v ? '· ' + esc(r.v) : ''}</span></div><button class="x" data-act="del" data-rid="${r.id}">×</button></div>
  <div class="cplan" data-plan="${r.id}"></div>
  <div class="cfields"><label>Load${field('main', r, 'l')}</label><label>RPE${field('main', r, 'rpe')}</label><label>Int.${field('main', r, 'i')}</label>
  <label class="check">${field('main', r, 'e')}E1RM</label><label class="check">${field('main', r, 'b')}Back-off</label></div>
  <details><summary>Edit plan</summary><div class="cfields">${['m', 'v', 's', 'r', 'g', 'x'].map(k => `<label>${LAB[k]}${field('main', r, k)}</label>`).join('')}</div></details></div>`;
}
function cardAcc(r) {
  return `<div class="card"${liftAttr(r)}><div class="chead">${field('acc', r, 'm')}<button class="x" data-act="del" data-rid="${r.id}">×</button></div>
  <div class="cfields"><label>Sets${field('acc', r, 's')}</label><label>Reps${field('acc', r, 'r')}</label><label>Load${field('acc', r, 'l')}</label><label>RIR${field('acc', r, 'g')}</label><label class="wide">Notes${field('acc', r, 'n')}</label></div></div>`;
}
const cardsHtml = D => `<div class="sub">Main lifts</div>${D.main.map(cardMain).join('')}<button class="quiet" data-act="addrow" data-f="main">+ Main lift</button>
  <div class="sub">Accessories</div>${D.acc.map(cardAcc).join('')}<button class="quiet" data-act="addrow" data-f="acc">+ Accessory</button>`;

/* ---------- per-day volume summary ---------- */
const sumHtml = (s, u) => `<span><b>${s.sets}</b> main sets</span><span><b>${s.reps}</b> reps</span><span><b>${Math.round(s.ton).toLocaleString()}</b> ${u} volume load</span><span><b>${s.tops}</b> top sets</span><span><b>${s.acc}</b> accessory sets</span>` +
  LIFTS.filter(l => s.byLift[l]).map(l => `<span><i class="lk" style="background:${COL[l]}"></i>${cap(l)} <b>${s.byLift[l]}</b> reps</span>`).join('');

/* ---------- RPE calculator ---------- */
// "5" -> [5]; "3x5" -> [5,5,5] (sets x reps); "5,4,3" -> [5,4,3]
export function parseScheme(s) {
  const out = [];
  String(s || '').toLowerCase().replace(/×/g, 'x').split(/[,;\s\/]+/).filter(Boolean).forEach(tok => {
    const m = tok.match(/^(\d+)x(\d+)$/);
    if (m) { for (let i = 0; i < Math.min(+m[1], 20); i++) out.push(+m[2]); } else { const v = parseInt(tok, 10); if (isFinite(v)) out.push(v); }
  });
  return out;
}
const rcHtml = () => `<div class="panel" style="margin-top:18px"><h2>RPE calculator</h2>
  <div class="row"><label>Rep scheme<input id="rc_reps" placeholder="5, 3x5 or 5,4,3" size="12" value="${esc(S.rc.reps)}"></label>
  <label>RPE<input id="rc_rpe" inputmode="decimal" placeholder="e.g. 8" size="5" value="${esc(S.rc.rpe)}"></label>
  <label>Max (${U()}, optional)<input id="rc_max" inputmode="decimal" placeholder="optional" size="7" value="${esc(S.rc.max)}"></label></div>
  <div id="rc_out" class="scroll" style="margin-top:10px"></div>
  <p class="hint">Intensity is the fraction of 1RM from your RPE table (reps 1-10, RPE in 0.5 steps). "3x5" means 3 sets of 5. With a max entered, loads are rounded to ${DB.cfg.step}.</p></div>`;
function rcUpdate() {
  const out = $('#rc_out'); if (!out) return;
  S.rc = { reps: $('#rc_reps').value, rpe: $('#rc_rpe').value, max: $('#rc_max').value };
  const sch = parseScheme(S.rc.reps), rpe = n(S.rc.rpe), mx = n(S.rc.max);
  if (!sch.length || rpe == null) { out.innerHTML = ''; return; }
  const seen = new Map(); sch.forEach(r => seen.set(r, (seen.get(r) || 0) + 1));
  out.innerHTML = '<table><tr><th>Reps</th><th>Sets</th><th class="n">Intensity</th><th class="n">%</th>' + (mx ? '<th class="n">Load</th>' : '') + '</tr>' +
    [...seen].map(([r, c]) => { const p = pct(rpe, r); return `<tr><td>${r}</td><td>${c}</td><td class="n">${p ? p.toFixed(3) : '–'}</td><td class="n">${p ? (p * 100).toFixed(1) + '%' : 'not in table'}</td>${mx ? `<td class="n">${p ? mr(mx * p, DB.cfg.step) : '–'}</td>` : ''}</tr>`; }).join('') + '</table>';
}

/* ---------- training max panel (bottom of the tab) ---------- */
const tmPanel = M => {
  const mi = DB.mesos.indexOf(M);
  return `<div class="panel" style="margin-top:18px"><div class="row"><b>Training max (${U()})</b>
  ${LIFTS.map(l => { const v = prevTM(DB.mesos, mi, l, DB.cfg); return `<label>${cap(l)}<input data-tm="${l}" inputmode="decimal" size="6" placeholder="${v == null ? '–' : +v.toFixed(1)}" value="${esc(M.tm?.[l] ?? '')}"></label>`; }).join('')}</div>
  <p class="hint">Leave a max blank to use the best E1RM from the previous mesocycle ÷ ${DB.cfg.tmfrac}, i.e. the 100% estimate (shown greyed). A max you type is used as entered.</p></div>`;
};

/* ---------- render ---------- */
export function render() {
  const el = $('#tab-train'), M = curM();
  if (!M) { el.innerHTML = '<p class="empty">No mesocycle yet. Open Program to start one, or import a backup in Settings.</p>' + rcHtml(); rcUpdate(); return; }
  const W = curW(), D = curD(), v = DB.cfg.view, c = DB.cfg;
  el.innerHTML = `<div class="row"><label>Mesocycle<select data-act="meso">${[...DB.mesos].reverse().map(m => `<option value="${m.id}" ${m.id === M.id ? 'selected' : ''}>${esc(m.name)}</option>`).join('')}</select></label></div>
  <div class="seg" id="weekSeg"></div>
  <div class="week"><label class="title"><input data-f="wk" data-k="title" value="${esc(W.title)}"></label>
  <label>Week starts<input type="date" data-f="wk" data-k="start" value="${W.start || ''}"></label><div class="e1" id="e1box"></div></div>
  <div class="seg">${W.days.map((d, i) => `<button data-act="dy" data-id="${d.id}" aria-pressed="${d.id === D?.id}">Day ${i + 1}</button>`).join('')}<button data-act="addday">+ Day</button>${D ? '<button data-act="delday" style="border-color:#8E2C25;color:#F0766B">Delete day</button>' : ''}</div>
  ${D ? `<div class="day-title"><input data-f="day" value="${esc(D.title)}" placeholder="Day title"></div>
  <div class="dsum" id="dsum"></div>
  <div class="seg"><span class="muted">Layout</span><button data-act="vw" data-v="cards" aria-pressed="${v !== 'table'}">Cards</button><button data-act="vw" data-v="table" aria-pressed="${v === 'table'}">Table</button></div>
  ${v === 'table' ? tableHtml(D) : cardsHtml(D)}` : '<p class="empty">No days in this week. Add one.</p>'}
  <p class="hint"><span class="lk" style="background:var(--squat)"></span>Squat <span class="lk" style="background:var(--bench)"></span>Bench <span class="lk" style="background:var(--dead)"></span>Deadlift: rows and cards are colour-coded from the movement name.<br><b>Load</b> is the one weight you enter: it drives back-offs, intensity and E1RM. <b>Range</b> = training max × RPE % × Rel % (comp = 100, pause squat 90-95), shown as low–high (× ${c.rlo} to × ${c.rhi}). Tick <b>E1RM</b> on the top sets that count toward the week's E1RM. Tick <b>Back-off</b> for sets calculated from the top set above (type their intensity, e.g. 0.72).</p>
  ${rcHtml()}${tmPanel(M)}`;
  rWeekSeg(); refreshCalc(); $$('#tab-train textarea').forEach(fit); rcUpdate();
}
function rWeekSeg() {
  const M = curM(), W = curW(); if (!M || !$('#weekSeg')) return;
  $('#weekSeg').innerHTML = M.weeks.map((w, i) => `<button data-act="wk" data-id="${w.id}" aria-pressed="${w.id === W.id}">Week ${i + 1}${w.start ? `<small>${fd(w.start)}</small>` : ''}</button>`).join('');
}

// fill every computed cell, the day summary and the week header (no re-render, so focus is kept)
export function refreshCalc() {
  const W = curW(), D = curD(); if (!W || !$('#e1box')) return;
  const c = DB.cfg, cw = calcWeek(W, c), mi = DB.mesos.indexOf(curM()), TM = {};
  LIFTS.forEach(l => { TM[l] = tmax(DB.mesos, mi, l, c); });
  $$('[data-calc]').forEach(i => { const [id, k] = i.dataset.calc.split('|'), v = cw.byId[id]?.[k]; i.value = v == null ? '' : +v.toFixed(3); });
  const rng = {};
  if (D) D.main.forEach(r => { const e = estRange(TM, r, c); rng[r.id] = e ? (e[0] === e[1] ? e[0] : e[0] + '–' + e[1]) : ''; });
  $$('[data-est]').forEach(i => { i.value = rng[i.dataset.est] || ''; });
  $$('[data-plan]').forEach(sp => {
    const r = D && D.main.find(x => x.id === sp.dataset.plan); if (!r) return;
    sp.textContent = `${r.s || '–'} × ${r.r || '–'}${r.g ? ' @ RPE ' + r.g : ''}${!r.b && rng[r.id] ? ' · Range ' + rng[r.id] + ' ' + c.unit : ''}`;
  });
  if (D && $('#dsum')) $('#dsum').innerHTML = sumHtml(daySummary(D, cw.byId), c.unit);
  $('#e1box').innerHTML = LIFTS.map(l => `<div style="border-color:${COL[l]}"><b>${cw.e[l] ?? '–'}</b><span>${cap(l)} E1RM</span></div>`).join('') +
    `<div><b>${cw.vol || '–'}</b><span>Reps (S/B/D)</span></div><div><b>${cw.it ? cw.it.toFixed(2) : '–'}</b><span>Avg intensity</span></div>`;
}

/* ---------- events ---------- */
export function input(e, t, d) {
  if (t.id && t.id.startsWith('rc_')) { rcUpdate(); return true; }
  if (d.tm) { const M = curM(); (M.tm = M.tm || {})[d.tm] = t.value; save(); refreshCalc(); return true; }
  if (d.f === 'wk') { const W = curW(); W[d.k] = t.value; if (d.k === 'start') rWeekSeg(); save(); refreshCalc(); return true; }
  if (d.f === 'day') { curD().title = t.value; save(); return true; }
  if (d.rid) {
    const r = rowOf(curD(), d.rid); if (!r) return true;
    if (t.tagName === 'TEXTAREA') { if (/\n/.test(t.value)) t.value = t.value.replace(/\n/g, ' '); fit(t); }
    r[d.k] = t.value;
    if (d.k === 'm' || d.k === 'v') {                                   // keep colour and card heading in step with the name
      const box = t.closest('tr,.card'), l = liftOf(r.m);
      if (box) {
        if (l) box.dataset.lift = l; else delete box.dataset.lift;
        const nm = box.querySelector('[data-name]'), vr = box.querySelector('[data-var]');
        if (nm) nm.textContent = r.m || 'Movement'; if (vr) vr.textContent = r.v ? '· ' + r.v : '';
      }
    }
    save(); refreshCalc(); return true;
  }
  return false;
}
export function change(e, t, d) {
  if (t.type === 'checkbox' && d.rid) { const r = rowOf(curD(), d.rid); if (r) { r[d.k] = t.checked; save(); if (d.k === 'b') render(); else refreshCalc(); } return true; }
  if (d.act === 'meso') { S.mid = t.value; S.wid = null; S.did = null; render(); return true; }
  return false;
}
export const click = {
  wk(b, d) { S.wid = d.id; S.did = null; render(); },
  dy(b, d) { S.did = d.id; render(); },
  addday() { const W = curW(), D = newDay(); W.days.push(D); S.did = D.id; save(); render(); },
  delday() {
    const W = curW(), D = curD(); if (!W || !D) return;
    if (!confirm('Delete Day ' + (W.days.indexOf(D) + 1) + (D.title ? ' (' + D.title + ')' : '') + '? All its lifts and accessories will be removed.')) return;
    const i = W.days.indexOf(D); W.days.splice(i, 1); S.did = (W.days[Math.max(0, i - 1)] || {}).id; save(); render();
  },
  addrow(b, d) { const D = curD(); D[d.f].push(d.f === 'main' ? mrow() : arow()); save(); render(); },
  del(b, d) { const D = curD(); ['main', 'acc'].forEach(k => { const i = D[k].findIndex(r => r.id === d.rid); if (i >= 0) D[k].splice(i, 1); }); save(); render(); },
  vw(b, d) { DB.cfg.view = d.v; save(); render(); }
};
