// Joint angles, and suggestions drawn from the coach's own past reviews. Pure: no DOM.
// There is no black box here: a new frame is compared with frames the coach has already
// judged (same exercise, same position) and the closest ones vote.

// MediaPipe pose landmark numbers: [left, right]
const P = { ear: [7, 8], shoulder: [11, 12], elbow: [13, 14], wrist: [15, 16], hip: [23, 24], knee: [25, 26], ankle: [27, 28], toe: [31, 32] };
export const JOINTS = {
  knee: ['hip', 'knee', 'ankle'],
  hip: ['shoulder', 'hip', 'knee'],
  ankle: ['knee', 'ankle', 'toe'],
  shoulder: ['hip', 'shoulder', 'elbow'],
  elbow: ['shoulder', 'elbow', 'wrist'],
};
export const ANGLE_KEYS = [...Object.keys(JOINTS), 'trunk'];
export const BONES = [['shoulder', 'elbow'], ['elbow', 'wrist'], ['shoulder', 'hip'], ['hip', 'knee'], ['knee', 'ankle'], ['ankle', 'toe']];
export const pointIndex = (part, side) => P[part][side === 'left' ? 0 : 1];
const MIN_VISIBILITY = 0.5;

/** Angle at b, 0–180°, in the plane of the picture. */
export function angleAt(a, b, c) {
  const r = Math.abs(Math.atan2(a.y - b.y, a.x - b.x) - Math.atan2(c.y - b.y, c.x - b.x)) * 180 / Math.PI;
  return r > 180 ? 360 - r : r;
}

/** The side of the body the camera sees best. */
export function nearSide(points) {
  const score = s => ['shoulder', 'hip', 'knee', 'ankle'].reduce((t, part) => t + (points[pointIndex(part, s)].visibility ?? 1), 0);
  return score('left') >= score('right') ? 'left' : 'right';
}

/** points must be in pixels (not 0–1), or a non-square picture distorts every angle. */
export function bodyAngles(points, side) {
  const get = part => points[pointIndex(part, side)];
  const seen = (...ps) => ps.every(p => (p.visibility ?? 1) >= MIN_VISIBILITY);
  const out = {};
  for (const [joint, parts] of Object.entries(JOINTS)) {
    const pts = parts.map(get);
    out[joint] = seen(...pts) ? Math.round(angleAt(...pts)) : null;
  }
  const s = get('shoulder'), h = get('hip');
  out.trunk = seen(s, h) ? Math.round(angleAt(s, h, { x: h.x, y: h.y - 100 })) : null; // lean from vertical
  return out;
}

export const MIN_EXAMPLES = 3;
const FAMILIAR = 18; // mean difference in degrees beyond which past reviews say nothing useful

export function difference(a, b) {
  const shared = ANGLE_KEYS.filter(k => a?.[k] != null && b?.[k] != null);
  if (shared.length < 3) return Infinity;
  return Math.sqrt(shared.reduce((t, k) => t + (a[k] - b[k]) ** 2, 0) / shared.length);
}

/** Range of each angle across frames the coach marked good. Needs three before it says anything. */
export function goodRanges(reviews, { exercise, phase }) {
  const good = reviews.filter(r => r.verdict === 'good' && r.exercise === exercise && r.phase === phase);
  const out = {};
  for (const k of ANGLE_KEYS) {
    const v = good.map(r => r.angles?.[k]).filter(x => x != null);
    if (v.length >= MIN_EXAMPLES) out[k] = [Math.min(...v), Math.max(...v)];
  }
  return out;
}

/**
 * @returns {{status:'none'}|{status:'few',have:number}|{status:'unfamiliar',have:number}|
 *   {status:'ok',verdict:'good'|'fix',cue:string,agree:number,of:number,diff:number,basis:string[]}}
 */
export function suggest(reviews, { exercise, phase, angles }) {
  if (!angles || ANGLE_KEYS.filter(k => angles[k] != null).length < 3) return { status: 'none' };
  const pool = reviews.filter(r => r.exercise === exercise && r.phase === phase && r.angles);
  if (pool.length < MIN_EXAMPLES) return { status: 'few', have: pool.length };
  const near = pool.map(r => ({ r, d: difference(angles, r.angles) })).filter(x => x.d <= FAMILIAR)
    .sort((a, b) => a.d - b.d).slice(0, 5)
    .map(x => ({ ...x, w: 1 / (4 + x.d) / (1 + (x.r.rejected || 0)) }));
  if (!near.length) return { status: 'unfamiliar', have: pool.length };
  const weigh = (list, key) => {
    const t = new Map();
    for (const x of list) t.set(key(x), (t.get(key(x)) || 0) + x.w);
    return [...t].sort((a, b) => b[1] - a[1])[0][0];
  };
  const verdict = weigh(near, x => x.r.verdict);
  const side = near.filter(x => x.r.verdict === verdict);
  const cued = side.filter(x => x.r.cue);
  const cue = cued.length ? weigh(cued, x => x.r.cue.trim()) : '';
  return { status: 'ok', verdict, cue, agree: side.length, of: near.length, diff: Math.round(near[0].d), basis: side.map(x => x.r.id) };
}
