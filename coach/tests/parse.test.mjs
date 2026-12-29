import test from 'node:test';
import assert from 'node:assert/strict';
import { parseSchedule, listSenders } from '../js/parse.js';
const today = '2026-12-29'; // a Tuesday
const run = (text, o = {}) => parseSchedule(text, { today, ...o });
const brief = (text, o) => run(text, o).map(r => `${r.date} ${r.time} ${r.client}`);

test('typed timetable: heading date, one client per line, year rolls over', () => {
  assert.deepEqual(brief('1월 5일 월요일\n10:00 민수\n19:30 지영\n1/6 (화)\n오전 7시 현우 PT'),
    ['2027-01-05 10:00 민수', '2027-01-05 19:30 지영', '2027-01-06 07:00 현우']);
});
test('weekday lists, separators and inherited names', () => {
  assert.deepEqual(brief('민수 수,금 저녁 7시'), ['2026-12-30 19:00 민수', '2027-01-01 19:00 민수']);
  assert.deepEqual(brief('월 7시 지민 / 수 8시 현우'), ['2027-01-04 19:00 지민', '2026-12-30 20:00 현우']);
  assert.deepEqual(brief('민수 수 7시, 금 8시'), ['2026-12-30 19:00 민수', '2027-01-01 20:00 민수']);
  assert.deepEqual(brief('월요일 수요일 오후 7시 민수'), ['2027-01-04 19:00 민수', '2026-12-30 19:00 민수']);
});
test('next week applies to the weekdays that follow it', () => {
  assert.deepEqual(brief('다음주 스케줄\n월 오후 3시 민수\n목 20:00 지영'), ['2027-01-04 15:00 민수', '2027-01-07 20:00 지영']);
});
test('several times on one line', () => {
  assert.deepEqual(brief('내일 10시 민수 11시 지영'), ['2026-12-30 10:00 민수', '2026-12-30 11:00 지영']);
  assert.deepEqual(brief('내일 민수 10시 지영 11시'), ['2026-12-30 10:00 민수', '2026-12-30 11:00 지영']);
});
test('ranges set the length', () => {
  for (const [s, time, d] of [['내일 오후 7시~8시반 민수', '19:00', 90], ['내일 7-8시 민수', '19:00', 60], ['내일 19:00-19:50 민수', '19:00', 50], ['내일 11시~12시 민수', '11:00', 60]]) {
    const [r, ...rest] = run(s);
    assert.equal(rest.length, 0, s); assert.equal(r.time, time, s); assert.equal(r.duration, d, s);
  }
});
test('unmarked hours are flagged, marked and 24h ones are not', () => {
  assert.ok(run('내일 7시 민수')[0].flags.includes('ampm'));
  assert.ok(!run('내일 아침 7시 민수')[0].flags.includes('ampm'));
  assert.ok(!run('내일 07:00 민수')[0].flags.includes('ampm'));
  assert.deepEqual(run('내일 9:00 민수, 14:00 지영').map(r => r.flags), [[], []]);
});
test('PC chat export: dates relative to the day of the message', () => {
  const chat = `홍코치 님과 카카오톡 대화
저장한 날짜 : 2026-12-29 10:00:00

--------------- 2026년 12월 21일 월요일 ---------------
[박민수] [오후 3:21] 내일 저녁 7시 가능할까요?
[홍코치] [오후 3:25] 네 내일 저녁 7시에 봬요
[박민수] [오후 3:26] 운동 3시간 했어요ㅋㅋ`;
  assert.deepEqual(listSenders(chat, today), ['박민수', '홍코치']);
  const rows = run(chat, { coachName: '홍코치' });
  assert.deepEqual(rows.map(r => `${r.date} ${r.time} ${r.client}`), ['2026-12-22 19:00 박민수']);
  assert.ok(!rows[0].flags.includes('asking'), 'the later confirmation wins');
});
test('phone exports, Korean and English', () => {
  assert.deepEqual(brief('2026년 12월 28일 오후 3:21, 민수 : 모레 오후 6시 PT요', { coachName: '코치' }), ['2026-12-30 18:00 민수']);
  assert.deepEqual(brief('2026. 12. 28. 오후 3:21, 민수 : 모레 오후 6시 PT요'), ['2026-12-30 18:00 민수']);
  assert.deepEqual(brief('December 28, 2026 at 3:21 PM, Minsu : tomorrow 6pm?'), ['2026-12-29 18:00 Minsu']);
});
test('cancellations and moves', () => {
  const [c] = run('2026년 12월 28일 오후 3:21, 민수 : 내일 취소할게요 ㅠㅠ');
  assert.equal(c.kind, 'cancel'); assert.equal(c.date, today); assert.equal(c.time, null);
  const m = run('민수 금요일 오후 7시에서 오후 8시로 변경');
  assert.equal(m.length, 1); assert.equal(m[0].time, '20:00'); assert.ok(m[0].flags.includes('moved'));
});
test('a weekly slot expands to four weeks', () => {
  const r = run('민수 매주 수 19:00');
  assert.deepEqual(r.map(x => x.date), ['2026-12-30', '2027-01-06', '2027-01-13', '2027-01-20']);
  assert.ok(r[0].flags.includes('repeat'));
});
test('known names containing weekday letters are not dates', () => {
  assert.deepEqual(brief('내일 18:00 금비', { clients: ['금비'] }), ['2026-12-30 18:00 금비']);
});
test('English timetable', () => {
  assert.deepEqual(brief('Mon 7pm Jenny\nJan 6 10:30 Tom'), ['2027-01-04 19:00 Jenny', '2027-01-06 10:30 Tom']);
});
test('ordinary chatter yields nothing', () => {
  assert.deepEqual(brief('오늘 스쿼트 60kg 5세트 했어요\n닭가슴살 2개 먹음\n일주일 화이팅'), []);
});
const chat = (...lines) => run('--------------- 2026년 12월 29일 화요일 ---------------\n' + lines.map(([n, s]) => `[${n}] [오후 3:21] ${s}`).join('\n'), { coachName: '코치' })
  .map(r => `${r.date} ${r.time} ${r.client}${r.flags.includes('asking') ? ' ?' : ''}`);
test("the coach's reply confirms the request before it, and only that one", () => {
  assert.deepEqual(chat(['민수', '내일 저녁 7시 가능할까요?'], ['코치', '네 가능합니다!']), ['2026-12-30 19:00 민수']);
  assert.deepEqual(chat(['민수', '내일 저녁 7시 가능할까요?'], ['코치', '그 시간은 어려워요']), ['2026-12-30 19:00 민수 ?']);
  assert.deepEqual(chat(['민수', '내일 저녁 7시 가능할까요?'], ['코치', '네 확인해볼게요']), ['2026-12-30 19:00 민수 ?']);
  assert.deepEqual(chat(['민수', '내일 저녁 7시 가능할까요?'], ['코치', '네 내일 저녁 7시에 봬요'], ['지영', '모레 저녁 8시 될까요?']),
    ['2026-12-30 19:00 민수', '2026-12-31 20:00 지영 ?']);
});
