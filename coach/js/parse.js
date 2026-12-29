// Turns pasted KakaoTalk text into proposed sessions. Pure: no DOM, no storage.
// It proposes; the coach confirms. Anything guessed is reported in `flags`.
import { addDays, weekday, weekStart, daysBetween, makeDate } from './dates.js';

const DAYS = '월화수목금토일';
const EN_DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
const EN_MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const REPEAT_WEEKS = 4;

const PC_DIVIDER = /^-{3,}\s*(.+?)\s*-{3,}$/;
const PC_MESSAGE = /^\[(.+?)\]\s*\[(?:오전|오후|AM|PM)?\s*\d{1,2}:\d{2}\s*(?:AM|PM)?\]\s*(.*)$/i;
const KO_MESSAGE = /^(\d{4})[년.]\s*(\d{1,2})[월.]\s*(\d{1,2})[일.]?\s*(?:오전|오후)?\s*\d{1,2}:\d{2},\s*(.+?)\s:\s(.*)$/;
const EN_MESSAGE = /^([A-Z][a-z]+\s\d{1,2},\s\d{4})(?:,|\sat)?\s\d{1,2}:\d{2}\s*(?:AM|PM)?,\s(.+?)\s:\s(.*)$/i;
const KO_FULL = /^(\d{4})[년.]\s*(\d{1,2})[월.]\s*(\d{1,2})[일.]?/;
const KO_HEADER = /^\d{4}[년.]\s*\d{1,2}[월.]\s*\d{1,2}[일.]?\s*(?:[월화수목금토일]요일|(?:오전|오후)\s*\d{1,2}:\d{2})$/;

function fullDate(s) {
  let m = s.match(KO_FULL);
  if (m) return makeDate(+m[1], +m[2], +m[3]);
  m = s.match(/([A-Z][a-z]{2})[a-z]*\s(\d{1,2}),\s(\d{4})/);
  if (m) {
    const month = EN_MONTHS.indexOf(m[1].toLowerCase());
    if (month >= 0) return makeDate(+m[3], month + 1, +m[2]);
  }
  return null;
}

/** Split raw text into messages. Text without chat headers is one senderless message. */
export function readMessages(text, today) {
  const out = [];
  let current = null, date = today;
  for (const raw of text.replace(/\r/g, '').split('\n')) {
    const line = raw.replace(/[\u200b\u200e\u200f\ufeff]/g, '').replace(/[\u00a0\u202f]/g, ' ').trim();
    if (!line) continue;
    let m;
    if ((m = line.match(PC_DIVIDER)) && fullDate(m[1])) { date = fullDate(m[1]); current = null; continue; }
    if ((m = line.match(PC_MESSAGE))) { out.push(current = { date, sender: m[1].trim(), text: m[2] }); continue; }
    if ((m = line.match(KO_MESSAGE))) {
      date = makeDate(+m[1], +m[2], +m[3]) || date;
      out.push(current = { date, sender: m[4].trim(), text: m[5] }); continue;
    }
    if ((m = line.match(EN_MESSAGE))) {
      date = fullDate(m[1]) || date;
      out.push(current = { date, sender: m[2].trim(), text: m[3] }); continue;
    }
    // Phone exports put a bare date line between days of a chat.
    if (KO_HEADER.test(line) && out.some(x => x.sender)) { date = fullDate(line) || date; current = null; continue; }
    if (!current) out.push(current = { date, sender: null, text: line });
    else current.text += '\n' + line;
  }
  // In a chat export, lines with no sender are file headers and notices.
  return out.some(m => m.sender) ? out.filter(m => m.sender) : out;
}

export const listSenders = (text, today) =>
  [...new Set(readMessages(text, today).map(m => m.sender).filter(Boolean))];

const MARK = '오전|오후|아침|새벽|저녁|밤|낮|am|pm';
const TIME = new RegExp(
  `(?:(${MARK})\\s*)?(?<![\\d:.])(?:(\\d{1,2}):(\\d{2})(?!\\d)|(\\d{1,2})\\s*시(?!간)(?:\\s*(\\d{1,2})\\s*분|\\s*(반))?|(\\d{1,2})(?=\\s*(?:am|pm)\\b))(?:\\s*(am|pm)\\b)?`, 'gi');
const WEEK = '다다음\\s*주|다음\\s*주|담\\s*주|차주|이번\\s*주|금주|매주';
const DATE = new RegExp([
  '(\\d{4})\\s*[년.\\-/]\\s*(\\d{1,2})\\s*[월.\\-/]\\s*(\\d{1,2})(?:일|\\.)?',                       // 1-3
  '(\\d{1,2})\\s*월\\s*(\\d{1,2})\\s*일?(?!\\d|\\s*시)',                                              // 4-5
  '(?<![\\d/.:])(\\d{1,2})[/.](\\d{1,2})(?![\\d/.:]|\\s*시|\\s*(?:kg|km))',                            // 6-7
  '(오늘|금일|내일|모레|글피)',                                                                        // 8
  `(?:(${WEEK})\\s*)?(?<![가-힣\\d])([${DAYS}]요일(?:\\s*[${DAYS}]요일)*|[${DAYS}]{1,7})(?=$|[^가-힣]|에(?![가-힣])|은\\s|날)`, // 9-10
  `(${WEEK})`,                                                                                        // 11
  '(?<!\\d)(\\d{1,2})일(?!\\s*(?:뒤|후|전|동안|간|차|째))',                                            // 12
  '\\b(today|tomorrow)\\b',                                                                           // 13
  '\\b(?:(next|this|every)\\s+)?(mon|tue|wed|thu|fri|sat|sun)(?:day|sday|nesday|rsday|urday|s)?\\b',  // 14-15
  '\\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?\\b(?!:)', // 16-17
].join('|'), 'gi');

const weekMode = s => {
  const k = s.replace(/\s/g, '').toLowerCase();
  return { 다다음주: 2, 다음주: 1, 담주: 1, 차주: 1, next: 1, 이번주: 0, 금주: 0, this: 0, 매주: 'every', every: 'every' }[k];
};
const nearYear = (m, d, base) => {
  const y = +base.slice(0, 4), x = makeDate(y, m, d);
  return x && daysBetween(x, base) > 60 ? makeDate(y + 1, m, d) : x;
};
function weekdayDates(indices, mode, base) {
  return indices.flatMap(i => {
    if (typeof mode === 'number') return [addDays(weekStart(base), mode * 7 + i)];
    const first = addDays(base, (i - weekday(base) + 7) % 7);
    return mode === 'every' ? Array.from({ length: REPEAT_WEEKS }, (_, w) => addDays(first, w * 7)) : [first];
  });
}

/** One date match -> {dates} or {mode} (a "next week" that applies to later weekdays), or null. */
function readDate(m, base, mode) {
  if (m[1]) { const d = makeDate(+m[1], +m[2], +m[3]); return d && { dates: [d] }; }
  if (m[4]) { const d = nearYear(+m[4], +m[5], base); return d && { dates: [d] }; }
  if (m[6]) { const d = nearYear(+m[6], +m[7], base); return d && { dates: [d] }; }
  if (m[8]) return { dates: [addDays(base, { 오늘: 0, 금일: 0, 내일: 1, 모레: 2, 글피: 3 }[m[8]])] };
  if (m[10]) {
    const own = m[9] ? weekMode(m[9]) : mode;
    const letters = m[10].replace(/요일|\s/g, '');
    if (new Set(letters).size !== letters.length) return null;
    return { dates: weekdayDates([...letters].map(c => DAYS.indexOf(c)), own, base), mode: own, weekdays: true };
  }
  if (m[11]) return { dates: [], mode: weekMode(m[11]) };
  if (m[12]) {
    const [y, mo] = base.split('-').map(Number);
    let d = makeDate(y, mo, +m[12]);
    if (!d || d < base) d = mo === 12 ? makeDate(y + 1, 1, +m[12]) : makeDate(y, mo + 1, +m[12]);
    return d && { dates: [d] };
  }
  if (m[13]) return { dates: [addDays(base, m[13].toLowerCase() === 'today' ? 0 : 1)] };
  if (m[15]) {
    const own = m[14] ? weekMode(m[14]) : mode;
    return { dates: weekdayDates([EN_DAYS.indexOf(m[15].toLowerCase())], own, base), mode: own, weekdays: true };
  }
  if (m[16]) { const d = nearYear(EN_MONTHS.indexOf(m[16].toLowerCase()) + 1, +m[17], base); return d && { dates: [d] }; }
  return null;
}

function readTime(m, uses24h) {
  let h = +(m[2] ?? m[4] ?? m[7]);
  const min = m[3] ? +m[3] : m[5] ? +m[5] : m[6] ? 30 : 0;
  if (h > 24 || min > 59) return null;
  const mark = (m[1] || m[8] || '').toLowerCase();
  let guessed = false;
  if (/오후|저녁|pm/.test(mark) || (mark === '밤' && h !== 12) || (mark === '낮' && h < 7)) { if (h < 12) h += 12; }
  else if (/오전|아침|새벽|am|밤/.test(mark)) { if (h === 12) h = 0; }
  else if (!mark && h >= 1 && h <= 11 && !(m[2] && (uses24h || m[2].length === 2 && m[2][0] === '0'))) {
    guessed = true;
    if (h <= 8) h += 12; // evenings are the likelier PT slot; flagged for the coach either way
  }
  return { min: (h % 24) * 60 + min, guessed };
}
const clock = n => `${String(Math.floor(n / 60) % 24).padStart(2, '0')}:${String(n % 60).padStart(2, '0')}`;

/** Break a line into ordered date / time / text tokens. */
function tokenize(line, base, mode, uses24h) {
  const s = line
    .replace(new RegExp(`(?<![가-힣])([${DAYS}])\\s*[,·/]\\s*(?=[${DAYS}](?![가-힣]))`, 'g'), '$1')
    .replace(/(\d{1,2})\s*[~\-–]\s*(\d{1,2}\s*시)/g, '$1시~$2');
  const marks = [];
  let m, week = mode;
  DATE.lastIndex = 0;
  while ((m = DATE.exec(s))) {
    const r = readDate(m, base, week);
    if (!r) continue;
    if ('mode' in r && r.mode !== undefined) week = r.mode;
    marks.push({ type: 'date', at: m.index, end: DATE.lastIndex, ...r });
  }
  TIME.lastIndex = 0;
  while ((m = TIME.exec(s))) {
    if (marks.some(k => m.index < k.end && TIME.lastIndex > k.at)) continue;
    const r = readTime(m, uses24h);
    if (r) marks.push({ type: 'time', at: m.index, end: TIME.lastIndex, marked: !!(m[1] || m[8]), ...r });
  }
  marks.sort((a, b) => a.at - b.at);
  const tokens = [];
  let pos = 0;
  for (const k of [...marks, { at: s.length, end: s.length }]) {
    const text = s.slice(pos, k.at);
    if (text.trim()) tokens.push({ type: 'text', text });
    if (k.type) tokens.push(k);
    pos = k.end;
  }
  return { tokens, mode: week };
}

const AGREES = /가능(?:합니다|해요|하세요|하십니다)|좋아요|좋습니다|[봬뵈]요|봬용|뵐게요|뵙겠|확정|예약\s*(?:했|해\s*드|됐|되었|완료)|오세요|\b(?:ok|okay|yes|sure|confirmed|see you)\b/i;
const DECLINES = /불가|안\s*(?:돼|되|될)|어려|어렵|힘들|못|\?|대신|\b(?:no|can't|cannot|sorry)\b/i;
const NOT_NAMES = new Set(('pt 피티 수업 레슨 운동 세션 스케줄 일정 예약 확정 가능 취소 변경 시간 네 넵 넹 예 아 그럼 저 제가 저는 쌤 선생님 코치님 트레이너님 회원님 ' +
  '이번 다음 매주 오전 오후 하체 상체 가슴 어깨 등 팔 복근 코어 유산소 스트레칭 필라테스 요가 상담 체험 휴무 휴가 완료 노쇼 마감 부터 까지 에서 으로 에 로 은 는 분 시 ' +
  'session training class schedule confirmed cancel cancelled canceled at to from on and the with ok yes next this week').split(' '));
function nameIn(text) {
  const polite = text.match(/([가-힣]{2,4}?)\s*(?:회원)?님/);
  if (polite && !NOT_NAMES.has(polite[1]) && !NOT_NAMES.has(polite[1] + '님') && polite[1] !== '회원') return polite[1];
  for (const w of text.split(/[^가-힣A-Za-z]+/)) {
    if (NOT_NAMES.has(w.toLowerCase())) continue;
    if (/^[가-힣]{2,4}$/.test(w) || /^[A-Z][a-z]+$/.test(w)) return w;
  }
  return null;
}

/**
 * @param {string} text pasted messages, a chat export, or a hand-typed timetable
 * @param {{today:string, clients?:string[], coachName?:string}} opts
 * @returns {{date:string,time:string|null,duration:number,client:string|null,kind:'session'|'cancel',flags:string[],source:string}[]}
 * flags: ampm (guessed), noname, nodate, asking (a question, not a confirmation), moved, repeat
 */
export function parseSchedule(text, { today, clients = [], coachName = '' }) {
  const messages = readMessages(text, today);
  const others = [...new Set(messages.map(m => m.sender).filter(s => s && s !== coachName))];
  const known = [...clients].sort((a, b) => b.length - a.length);
  const knownIn = s => known.find(n => s.toLowerCase().includes(n.toLowerCase())) || null;
  const uses24h = /(?<!\d)(1[3-9]|2[0-3]):\d{2}/.test(messages.map(m => m.text).join('\n'));
  const found = new Map();
  let asked = []; // the latest request still waiting for the coach's answer

  for (const msg of messages) {
    let carried = null, mode;
    const fromCoach = !!msg.sender && msg.sender === coachName;
    const agrees = fromCoach && AGREES.test(msg.text) && !DECLINES.test(msg.text);
    const rowsBefore = new Set(found.values());
    const chatName = msg.sender && (msg.sender !== coachName ? msg.sender : others.length === 1 ? others[0] : null);

    for (const line of msg.text.split('\n')) {
      let lineName = null;
      // Hide known names so "수일" or "금비" is never read as a weekday.
      let masked = line;
      for (const n of known) masked = masked.split(n).join(` \u0001${known.indexOf(n)}\u0002 `);
      const unmask = s => s.replace(/\u0001(\d+)\u0002/g, (_, i) => known[+i]);
      const parsed = tokenize(masked, msg.date, mode, uses24h);
      mode = parsed.mode;

      const groups = [];
      let g = null;
      const open = () => groups.push(g = { dates: [], times: [], before: '', after: '', gap: '' });
      for (const t of parsed.tokens) {
        if (!g) open();
        if (t.type === 'date') {
          const isMove = /에서|→|->|\bto\b/.test(g.gap);
          if (g.times.length && !isMove) open();
          // "1/5 (월)" – the weekday repeats the date, it doesn't add one.
          if (t.weekdays && g.dates.length && !g.times.length && !g.fromWeekdays) continue;
          if (isMove && g.times.length) g.dates = [];
          g.dates.push(...t.dates); g.fromWeekdays = !!t.weekdays;
        } else if (t.type === 'time') {
          const prev = g.times.at(-1);
          const range = prev && /^\s*(?:[~\-–]|부터)\s*$/.test(g.gap);
          const move = prev && /에서|→|->|\bto\b/.test(g.gap);
          if (range) {
            // "오후 7시~8시": the marker covers both ends.
            let end = t.min;
            if (t.guessed || !t.marked) { end %= 720; while (end <= prev.min) end += 720; }
            if (end > prev.min && end - prev.min <= 240) prev.duration = end - prev.min;
          } else if (move) {
            g.times = [t]; g.moved = true;
          } else if (prev) {
            // "10시 민수 11시 지영" (name follows) vs "민수 10시 지영 11시" (name leads)
            const leads = nameIn(unmask(g.before)) || knownIn(unmask(g.before));
            const dates = g.dates, carry = leads ? g.after : '';
            if (leads) g.after = '';
            open(); g.dates = dates; g.before = carry; g.times.push(t);
          } else g.times.push(t);
          g.gap = '';
        } else {
          g[g.times.length ? 'after' : 'before'] += ' ' + t.text;
          g.gap = g.times.length ? g.gap + t.text : '';
        }
      }

      const cancel = /취소|캔슬|cancel/i.test(line);
      const moved = /변경|옮|미루|미뤄|reschedul/i.test(line);
      const asking = /\?|될까|가능할|어때|어떠|괜찮으/.test(line);
      for (const x of groups) {
        const textAll = unmask(x.before + ' ' + x.after);
        const name = knownIn(textAll) || chatName || (msg.sender ? null : nameIn(textAll)) || lineName;
        if (name) lineName = name;
        if (x.dates.length) carried = x.dates;
        if (!x.times.length && !(cancel && x.dates.length)) continue;
        const flags = [];
        if (!x.dates.length && !carried) flags.push('nodate');
        if (!name) flags.push('noname');
        if (x.times[0]?.guessed) flags.push('ampm');
        if (asking && !cancel) flags.push('asking');
        if ((x.moved || moved) && !cancel) flags.push('moved');
        if (mode === 'every' && x.fromWeekdays) flags.push('repeat');
        const dates = x.dates.length ? x.dates : carried || [msg.date];
        for (const date of new Set(dates)) {
          const time = x.times[0] ? clock(x.times[0].min) : null;
          const row = { date, time, duration: x.times[0]?.duration || 60, client: name, kind: cancel ? 'cancel' : 'session', flags: [...flags], source: line.trim() };
          if (fromCoach && !name) {
            // "네 내일 7시에 봬요" in a chat with several people: whoever asked for that slot
            const match = asked.filter(a => a.date === date && a.time === time);
            if (match.length === 1) { row.client = match[0].client; row.flags = row.flags.filter(f => f !== 'noname'); }
          }
          const key = [date, time, row.client, row.kind].join('|');
          found.delete(key); // the latest mention wins
          found.set(key, row);
        }
      }
    }
    const fresh = [...found.values()].filter(r => !rowsBefore.has(r));
    if (fromCoach) {
      // "네 가능합니다" with no time of its own confirms the request before it.
      if (agrees && !fresh.length) asked.forEach(r => { r.flags = r.flags.filter(f => f !== 'asking'); });
      asked = [];
    } else if (fresh.length) asked = fresh.filter(r => r.flags.includes('asking'));
  }
  return [...found.values()];
}
