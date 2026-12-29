import { h, fmt } from './ui.js';
const NS = 'http://www.w3.org/2000/svg';
const s = (tag, attrs, text) => { const e = document.createElementNS(NS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); if (text != null) e.textContent = text; return e; };

/** Single-series line over dates. points: [{date, value}] sorted. The lists beside it carry the same numbers. */
export function lineChart(points, unit, label) {
  const W = 640, H = 220, L = 44, R = 56, T = 16, B = 30;
  const xs = points.map(p => +new Date(p.date)), ys = points.map(p => p.value);
  const step = [0.5, 1, 2, 5, 10, 20, 50, 100, 200].find(k => (Math.max(...ys) - Math.min(...ys)) / k <= 4) || 500;
  const lo = Math.floor(Math.min(...ys) / step) * step;
  const hi = Math.max(lo + step, Math.ceil(Math.max(...ys) / step) * step);
  const span = xs.at(-1) - xs[0];
  const x = v => span ? L + (v - xs[0]) / span * (W - L - R) : (L + W - R) / 2;
  const y = v => T + (hi - v) / (hi - lo) * (H - T - B);
  const svg = s('svg', { viewBox: `0 0 ${W} ${H}`, class: 'chart', role: 'img', 'aria-label': label });
  for (let v = lo; v <= hi + 1e-9; v += step) {
    svg.append(s('line', { x1: L, x2: W - R, y1: y(v), y2: y(v), class: 'grid' }), s('text', { x: L - 8, y: y(v) + 4, 'text-anchor': 'end' }, +v.toFixed(1)));
  }
  svg.append(s('text', { x: x(xs[0]), y: H - 8, 'text-anchor': span ? 'start' : 'middle' }, fmt(points[0].date, { month: 'short', day: 'numeric' })));
  if (span) svg.append(s('text', { x: x(xs.at(-1)), y: H - 8, 'text-anchor': 'end' }, fmt(points.at(-1).date, { month: 'short', day: 'numeric' })));
  svg.append(s('path', { class: 'line', d: points.map((p, i) => `${i ? 'L' : 'M'}${x(xs[i])} ${y(p.value)}`).join('') }));
  points.forEach((p, i) => svg.append(s('circle', { cx: x(xs[i]), cy: y(p.value), r: 4.5, class: 'dot' })));
  svg.append(s('text', { x: x(xs.at(-1)) + 10, y: y(ys.at(-1)) + 4, class: 'end' }, `${ys.at(-1)} ${unit}`));
  const cross = s('line', { y1: T, y2: H - B, class: 'cross', visibility: 'hidden' }); svg.append(cross);
  const tip = h('div', { class: 'tip', hidden: true });
  const box = h('div', { class: 'chartbox' }, svg, tip);
  box.addEventListener('pointermove', e => {
    const r = svg.getBoundingClientRect(), px = (e.clientX - r.left) / r.width * W;
    let i = 0; xs.forEach((v, k) => { if (Math.abs(x(v) - px) < Math.abs(x(xs[i]) - px)) i = k; });
    cross.setAttribute('x1', x(xs[i])); cross.setAttribute('x2', x(xs[i])); cross.setAttribute('visibility', 'visible');
    tip.hidden = false; tip.textContent = `${fmt(points[i].date)} · ${ys[i]} ${unit}`;
    tip.style.left = Math.min(80, Math.max(20, x(xs[i]) / W * 100)) + '%';
  });
  box.addEventListener('pointerleave', () => { tip.hidden = true; cross.setAttribute('visibility', 'hidden'); });
  return box;
}
