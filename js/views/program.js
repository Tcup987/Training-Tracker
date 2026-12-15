// Program tab: create mesocycles, copy / add / delete weeks (from any mesocycle).
import { DB, S, save, curM, curW, nav } from '../state.js';
import { $, esc, fd, today, addD, daysB, clone, toast } from '../ui.js';
import { n, shiftRpeWeek } from '../calc.js';
import { uid, newDay, reId, clearWeek } from '../data.js';

const wlab = (w, i) => `Week ${i + 1}${w.title ? ' – ' + esc(w.title.replace(/^Week\s*\d+\s*/i, '')) : ''}${w.start ? ' (' + fd(w.start) + ')' : ''}`;

export function render() {
  const M = curM();
  if (!DB.mesos.find(m => m.id === S.pm)) { S.pm = M?.id; S.pw = curW()?.id; }
  const SM = DB.mesos.find(m => m.id === S.pm);
  const sopts = [...DB.mesos].reverse().map(m => `<option value="${m.id}" ${m.id === S.pm ? 'selected' : ''}>${esc(m.name)}</option>`).join('');
  const wopts = (X, sel) => X ? X.weeks.map((w, i) => `<option value="${w.id}" ${w.id === sel ? 'selected' : ''}>${wlab(w, i)}</option>`).join('') : '';
  const tplopts = [...DB.mesos].reverse().map((m, i) => `<option value="${m.id}" ${i === 0 ? 'selected' : ''}>${esc(m.name)}</option>`).join('');
  const swSel = SM && SM.weeks.some(w => w.id === S.pw) ? S.pw : SM?.weeks[0]?.id;
  $('#tab-prog').innerHTML = `<div class="cols"><div class="panel"><h2>New mesocycle</h2>
  <div class="row"><label>Name<input id="m_name" placeholder="e.g. Peaking 4-1" size="18"></label><label>First week starts<input type="date" id="m_start" value="${today()}"></label></div>
  <div class="row" style="margin-top:10px"><label>Copy structure from<select id="m_tpl"><option value="">Blank</option>${tplopts}</select></label></div>
  <div style="margin-top:10px;display:grid;gap:8px"><label class="check"><input type="checkbox" id="m_rpe" checked>Clear logged RPE</label><label class="check"><input type="checkbox" id="m_notes" checked>Clear accessory notes</label><label class="check"><input type="checkbox" id="m_loads">Clear typed loads</label></div>
  <div style="margin-top:14px"><button class="go" data-act="mk">Create mesocycle</button></div>
  <p class="hint">Training maxes start blank, so they default to the best E1RM of the mesocycle before it, divided by ${DB.cfg.tmfrac}.</p></div>
  <div class="panel"><h2>Weeks</h2>
  <div class="row"><label>Mesocycle<select data-act="srcmeso">${sopts}</select></label><label>Week<select id="cw_week">${wopts(SM, swSel)}</select></label>
  <label>RPE change<input id="cw_rpe" value="0" inputmode="decimal" size="4" placeholder="+0.5"></label></div>
  <div class="row" style="margin-top:12px"><label>Copy into (${esc(M?.name || '–')})<select id="cw_to">${wopts(M, M && M.weeks[Math.min(M.weeks.indexOf(curW()) + 1, M.weeks.length - 1)]?.id)}</select></label><button class="go" data-act="cp">Copy</button></div>
  <div class="row" style="margin-top:12px"><button class="quiet" data-act="addweek">Add as new week</button><button class="danger" data-act="delweek">Delete week</button></div>
  <p class="hint"><b>Copy</b> replaces the chosen week of the mesocycle open on the Training tab (${esc(M?.name || '–')}) with the week picked above, from any mesocycle. <b>Add</b> puts it at the end of that mesocycle as a new week. <b>Delete</b> removes the picked week from the mesocycle picked above. RPE change shifts the goal RPE of the copy (for example +0.5 or -1; ranges like 5-6 shift too). Logged RPE and notes are cleared in the copy.</p></div></div>`;
}

export function change(e, t, d) {
  if (d.act === 'srcmeso') { S.pm = t.value; S.pw = null; render(); return true; }
  if (t.id === 'cw_week') { S.pw = t.value; return true; }
  return false;
}

const srcWeek = () => { const SM = DB.mesos.find(m => m.id === S.pm); return { SM, sw: SM?.weeks.find(w => w.id === $('#cw_week').value) }; };

export const click = {
  mk() {
    const name = $('#m_name').value.trim(), st = $('#m_start').value, ti = $('#m_tpl').value;
    if (!name) return toast('Enter a name.', 1);
    if (DB.mesos.some(m => m.name === name)) return toast('That name is already used.', 1);
    let m;
    if (ti === '') m = { id: uid(), name, weeks: [{ id: uid(), title: 'Week 1', start: st || today(), days: [newDay()] }] };
    else {
      m = reId(clone(DB.mesos.find(x => x.id === ti))); m.name = name; delete m.tm;
      const delta = st && m.weeks[0].start ? daysB(m.weeks[0].start, st) : 0;
      m.weeks.forEach(w => { if (w.start) w.start = addD(w.start, delta); clearWeek(w, { rpe: $('#m_rpe').checked, notes: $('#m_notes').checked, loads: $('#m_loads').checked }); });
    }
    DB.mesos.push(m); S.pm = null; S.mid = m.id; S.wid = null; S.did = null; save(); toast('Created "' + name + '"'); nav.go('train');
  },
  cp() {
    const M = curM(), { sw } = srcWeek(), tw = M && M.weeks.find(w => w.id === $('#cw_to').value), dl = n($('#cw_rpe').value) || 0;
    if (!sw || !tw) return;
    if (sw === tw) return toast('Pick a different target week.', 1);
    if (tw.days.length && !confirm('Replace the plan of "' + (tw.title || 'this week') + '"?')) return;
    const src = reId(clone(sw)); clearWeek(src, { rpe: 1, notes: 1 }); if (dl) shiftRpeWeek(src, dl);
    tw.days = src.days; S.wid = tw.id; S.did = null; save(); toast('Week copied'); nav.go('train');
  },
  addweek() {
    const M = curM(), { sw } = srcWeek(), dl = n($('#cw_rpe').value) || 0; if (!M || !sw) return;
    const w = reId(clone(sw)), last = M.weeks[M.weeks.length - 1];
    clearWeek(w, { rpe: 1, notes: 1 }); if (dl) shiftRpeWeek(w, dl);
    w.title = 'Week ' + (M.weeks.length + 1); w.start = last && last.start ? addD(last.start, 7) : '';
    M.weeks.push(w); S.wid = w.id; S.did = null; save(); toast('Week added'); nav.go('train');
  },
  delweek() {
    const { SM, sw } = srcWeek(); if (!SM || !sw) return;
    if (SM.weeks.length < 2) return toast('A mesocycle needs at least one week. Delete the whole mesocycle instead.', 1);
    if (!confirm('Delete "' + (sw.title || 'this week') + '" from "' + SM.name + '"? Its days and lifts will be removed.')) return;
    const i = SM.weeks.indexOf(sw); SM.weeks.splice(i, 1);
    if (S.wid === sw.id) { S.wid = null; S.did = null; }
    S.pw = SM.weeks[Math.min(i, SM.weeks.length - 1)].id; save(); render(); toast('Week deleted');
  }
};
