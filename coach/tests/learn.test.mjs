import test from 'node:test';
import assert from 'node:assert/strict';
import { angleAt, bodyAngles, suggest, goodRanges } from '../js/learn.js';
const A = (knee, hip, trunk) => ({ knee, hip, trunk, ankle: null, elbow: null, shoulder: null });
const R = (id, verdict, angles, cue = '', x = {}) => ({ id, exercise: 'Squat', phase: 'bottom', verdict, angles, cue, ...x });
const past = [R('a', 'good', A(90, 80, 35)), R('b', 'good', A(94, 84, 33)), R('c', 'good', A(87, 78, 36)),
  R('d', 'fix', A(125, 110, 20), 'Go deeper'), R('e', 'fix', A(130, 115, 18), 'Go deeper')];
const q = angles => suggest(past, { exercise: 'Squat', phase: 'bottom', angles });

test('angles', () => {
  assert.equal(Math.round(angleAt({ x: 0, y: -1 }, { x: 0, y: 0 }, { x: 1, y: 0 })), 90);
  assert.equal(Math.round(angleAt({ x: -1, y: 0.01 }, { x: 0, y: 0 }, { x: 1, y: 0 })), 179);
  const pts = Array.from({ length: 33 }, () => ({ x: 0, y: 0, visibility: 0 }));
  Object.assign(pts[11], { x: 10, y: 0, visibility: 1 }); Object.assign(pts[23], { x: 0, y: 10, visibility: 1 });
  const r = bodyAngles(pts, 'left');
  assert.equal(r.trunk, 45); assert.equal(r.knee, null, 'hidden joints are not guessed');
});
test('repeats what the coach said about similar frames', () => {
  assert.equal(q(A(91, 81, 34)).verdict, 'good');
  const s = q(A(127, 112, 19));
  assert.equal(s.verdict, 'fix'); assert.equal(s.cue, 'Go deeper'); assert.equal(s.of, 2);
});
test('stays quiet when it has no basis', () => {
  assert.equal(q(A(175, 175, 2)).status, 'unfamiliar');
  assert.equal(suggest(past.slice(0, 2), { exercise: 'Squat', phase: 'bottom', angles: A(90, 80, 35) }).status, 'few');
  assert.equal(suggest(past, { exercise: 'Deadlift', phase: 'bottom', angles: A(90, 80, 35) }).status, 'few');
  assert.equal(q({ knee: 90 }).status, 'none');
});
test('rejected advice loses weight', () => {
  const set = [R('a', 'fix', A(90, 80, 30), 'X', { rejected: 4 }), R('b', 'good', A(94, 84, 34)), R('c', 'good', A(150, 150, 5))];
  assert.equal(suggest(set, { exercise: 'Squat', phase: 'bottom', angles: A(90, 80, 30) }).verdict, 'good');
});
test('good range needs three good frames', () => {
  assert.deepEqual(goodRanges(past, { exercise: 'Squat', phase: 'bottom' }).knee, [87, 94]);
  assert.deepEqual(goodRanges(past.slice(1), { exercise: 'Squat', phase: 'bottom' }), {});
});
