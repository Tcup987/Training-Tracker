// Hand-drawn SVG time-series charts (no library, works offline).
// chart(id, series, opts)
//   series: [{ name, p:[[isoDate, value]], color, dots, line:false, r }]
//   opts:   min/max/step  fixed y-axis      mult  keep automatic steps a multiple of this
//           x0/x1         x-axis domain (ISO dates)   marks [{d,label}] dashed vertical lines
//           refs [{v,label,color}] dashed horizontal reference lines   zero  brighter zero line
import { $, esc, fd, fdm } from './ui.js';

const REG = {};   // chart id -> plotted points, used by tip()

export function chart(id, series, o = {}) {
  const el = $('#' + id); if (!el) return;
  const all = series.flatMap(s => s.p), refs = o.refs || [], marks = o.marks || [];
  if (!all.length) { el.innerHTML = '<p class="empty">No data in this range.</p>'; delete REG[id]; return; }
  const W = Math.max(el.clientWidth, 260), H = o.h || 200, L = 46, R = 10, T = 14, B = 24, t = d => Date.parse(d + 'T00:00');
  const xs = all.map(p => t(p[0]));
  const x0 = o.x0 ? t(o.x0) : Math.min(...xs), x1 = o.x1 ? t(o.x1) : Math.max(...xs);
  const vs = all.map(p => p[1]).concat(refs.map(r => r.v)), lo = Math.min(...vs), hi = Math.max(...vs);

  // y axis: fixed bounds if given, else round steps
  let y0, y1, step;
  if (o.min != null && o.max != null) { y0 = o.min; y1 = o.max; step = o.step || (y1 - y0) / 4; }
  else {
    const span = hi - lo || Math.abs(hi) * .1 || 1;
    if (o.mult) step = [1, 2, 4, 8, 10, 20, 40].map(k => k * o.mult).find(c => span / c <= 5) || o.mult * 40;
    else { const raw = span / 4, mag = 10 ** Math.floor(Math.log10(raw)), f = raw / mag; step = (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * mag; }
    y0 = Math.floor(lo / step + 1e-9) * step; y1 = Math.ceil(hi / step - 1e-9) * step; if (y1 <= y0) y1 = y0 + step;
  }
  const X = v => L + (x1 === x0 ? .5 : (v - x0) / (x1 - x0)) * (W - L - R), Y = v => T + (1 - (v - y0) / (y1 - y0)) * (H - T - B), cid = 'cp_' + id;

  let g = ''; const nt = Math.round((y1 - y0) / step);
  for (let i = 0; i <= nt; i++) {
    const v = y0 + i * step, y = Y(v);
    g += `<line x1="${L}" x2="${W - R}" y1="${y}" y2="${y}" stroke="${o.zero && Math.abs(v) < 1e-9 ? '#4A5F55' : '#26332D'}"/><text x="${L - 6}" y="${y + 4}" text-anchor="end" fill="#8FA39A" font-size="11">${+v.toFixed(3)}</text>`;
  }
  const nx = x1 === x0 ? 0 : (W > 480 ? 4 : 2);
  for (let i = 0; i <= nx; i++) {
    const v = x0 + (x1 - x0) * (nx ? i / nx : .5);
    g += `<text x="${X(v)}" y="${H - 6}" text-anchor="${nx === 0 || (i > 0 && i < nx) ? 'middle' : i === 0 ? 'start' : 'end'}" fill="#8FA39A" font-size="11">${fdm(v)}</text>`;
  }
  let labelEnd = -Infinity;                              // mesocycle boundaries; a label is skipped if it would overlap the previous one
  marks.filter(m => { const mx = t(m.d); return mx >= x0 && mx <= x1; }).sort((a, b) => t(a.d) - t(b.d)).forEach(m => {
    const x = X(t(m.d)), text = String(m.label).slice(0, 12), w = text.length * 6 + 6;
    g += `<line x1="${x}" x2="${x}" y1="${T}" y2="${H - B}" stroke="#4A5F55" stroke-dasharray="3 3"/>`;
    if (x + 3 >= labelEnd) { g += `<text x="${x + 3}" y="${T + 9}" fill="#8FA39A" font-size="10">${esc(text)}</text>`; labelEnd = x + 3 + w; }
  });
  refs.forEach(r => {                                    // e.g. competition max
    const y = Y(r.v); if (y < T - 1 || y > H - B + 1) return;
    g += `<line x1="${L}" x2="${W - R}" y1="${y}" y2="${y}" stroke="${r.color || '#E6EFEA'}" stroke-dasharray="6 4" stroke-width="1.5"/><text x="${W - R - 2}" y="${y - 4}" text-anchor="end" fill="${r.color || '#E6EFEA'}" font-size="10">${esc(r.label)}</text>`;
  });

  let sg = ''; const pts = [];
  series.forEach(s => {
    const xy = s.p.map(p => [X(t(p[0])), Y(p[1])]);
    s.p.forEach((p, i) => pts.push({ x: xy[i][0], y: xy[i][1], name: s.name || '', d: p[0], v: p[1] }));
    if (s.line !== false && xy.length > 1) sg += `<path d="M${xy.map(p => p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join('L')}" fill="none" stroke="${s.color}" stroke-width="2.5"/>`;
    if (s.dots || xy.length === 1) xy.forEach(p => { sg += `<circle cx="${p[0].toFixed(1)}" cy="${p[1].toFixed(1)}" r="${s.r || 3.5}" fill="${s.color}"/>`; });
  });
  const leg = series.length > 1 ? `<div class="leg">${series.map(s => `<span><i style="background:${s.color}"></i>${s.name}</span>`).join('')}</div>` : '';
  el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" width="100%" height="${H}"><defs><clipPath id="${cid}"><rect x="${L - 4}" y="${T - 4}" width="${W - L - R + 8}" height="${H - T - B + 8}"/></clipPath></defs>${g}<g clip-path="url(#${cid})">${sg}</g></svg>${leg}`;
  REG[id] = { pts, W, H };
}

// Tap / click on a chart: ring the nearest point and show its date and value.
export function tip(id, cx, cy) {
  const el = $('#' + id), r = REG[id], svg = el && el.querySelector('svg'); if (!r || !svg) return;
  el.querySelectorAll('.tip,.hl').forEach(x => x.remove());
  const b = svg.getBoundingClientRect(), k = r.W / b.width, px = (cx - b.left) * k, py = (cy - b.top) * k;
  let best = null, bd = Infinity;
  r.pts.forEach(p => { const d = (p.x - px) ** 2 + (p.y - py) ** 2; if (d < bd) { bd = d; best = p; } });
  if (!best || bd > 48 * 48) return;
  svg.insertAdjacentHTML('beforeend', `<circle class="hl" cx="${best.x}" cy="${best.y}" r="7" fill="none" stroke="#fff" stroke-width="2"/>`);
  const d = document.createElement('div'); d.className = 'tip';
  d.textContent = `${fd(best.d)} · ${best.name ? best.name + ' ' : ''}${+best.v.toFixed(2)}`;
  d.style.left = Math.min(Math.max(best.x / k, 70), b.width - 70) + 'px';
  d.style.top = Math.max(best.y / k - 34, 0) + 'px';
  el.appendChild(d);
}
