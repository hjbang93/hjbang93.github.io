import { state, save, uid, client, ensureClient, findClient, byTime } from './store.js';
import { h, t, fmt, field, group, select, suggestInput, exerciseInput, exerciseName, plate, dialog, toast, download } from './ui.js';
import { exerciseKey } from './exercises.js';
import { today, addDays, weekStart } from './dates.js';
import { parseSchedule, listSenders } from './parse.js';
import { render } from './app.js';

let week = weekStart(today());
export const STATUS = () => ({ planned: t('Planned', '예정'), done: t('Done', '완료'), noshow: t('No-show', '노쇼'), cancelled: t('Cancelled', '취소') });

export function scheduleView() {
  const now = today(), days = Array.from({ length: 7 }, (_, i) => addDays(week, i));
  const go = d => () => { week = d; render(); };
  return [
    h('div', { class: 'bar' },
      h('h1', {}, `${fmt(week, { month: 'long', day: 'numeric' })} – ${fmt(days[6], { month: 'long', day: 'numeric' })}`),
      h('div', { class: 'row' },
        h('button', { onclick: go(addDays(week, -7)), 'aria-label': t('Previous week', '이전 주') }, '←'),
        h('button', { onclick: go(weekStart(now)) }, t('This week', '이번 주')),
        h('button', { onclick: go(addDays(week, 7)), 'aria-label': t('Next week', '다음 주') }, '→'))),
    h('div', { class: 'row actions' },
      h('button', { class: 'primary', onclick: importDialog }, t('Add from KakaoTalk', '카톡에서 추가')),
      h('button', { onclick: () => sessionDialog({ date: now >= week && now <= days[6] ? now : week }) }, t('Add session', '수업 추가')),
      h('button', { onclick: exportIcs }, t('Export to calendar', '캘린더로 내보내기'))),
    !state.sessions.length && h('p', { class: 'empty' }, t('No sessions yet. Paste a KakaoTalk message or a chat export and the sessions in it appear here.', '아직 수업이 없어요. 카톡 메시지나 대화 내보내기 파일을 붙여넣으면 수업이 여기에 표시됩니다.')),
    h('div', { class: 'week' }, days.map(d => {
      const list = state.sessions.filter(s => s.date === d).sort(byTime);
      return h('section', { class: 'day' + (d === now ? ' now' : '') },
        h('h2', {}, h('span', {}, fmt(d, { weekday: 'short' })), ' ', h('b', {}, fmt(d, { day: 'numeric' }))),
        list.map(s => sessionButton(s)));
    })),
  ];
}
export function sessionButton(s, showDate) {
  const c = client(s.clientId);
  return h('button', { class: 'session ' + s.status, onclick: () => sessionDialog(s) },
    h('span', { class: 'time' }, showDate && fmt(s.date) + ' ', s.time), h('span', { class: 'who' }, plate(c), c?.name),
    s.status !== 'planned' && h('span', { class: 'st' }, STATUS()[s.status]),
    showDate && s.sets.length > 0 && h('span', { class: 'sets' }, s.sets.map(x => `${exerciseName(x.exercise)} ${setText(x)}`).join(', ')));
}
export const setText = x => `${x.weight ? x.weight + 'kg ' : ''}${x.sets}×${x.reps}`;

export function sessionDialog(s) {
  const isNew = !s.id;
  const who = suggestInput(state.clients.map(c => c.name), { name: 'client', required: true, value: client(s.clientId)?.name || '' });
  const rows = h('div', { class: 'setrows' });
  const addRow = (x = {}) => {
    const ex = exerciseInput(x.exercise, { 'aria-label': t('Exercise', '운동'), placeholder: t('Exercise', '운동') });
    const num = (k, label, step = 1) => h('input', { type: 'number', min: 0, step, inputmode: 'decimal', class: k, value: x[k] ?? '', placeholder: label, 'aria-label': label });
    const row = h('div', { class: 'setrow' }, ex.node, num('weight', 'kg', 'any'), num('sets', t('sets', '세트')), num('reps', t('reps', '회')),
      h('button', { type: 'button', class: 'quiet', 'aria-label': t('Remove exercise', '운동 삭제'), onclick: () => row.remove() }, '×'));
    rows.append(row);
  };
  (s.sets?.length ? s.sets : [{}]).forEach(addRow);
  const form = h('form', { onsubmit: async e => {
    e.preventDefault();
    const f = new FormData(form);
    const val = (r, k) => +r.querySelector('.' + k).value || 0;
    const next = {
      id: s.id || uid(), clientId: ensureClient(f.get('client')).id, date: f.get('date'), time: f.get('time'), duration: +f.get('duration') || 60,
      status: f.get('status'), notes: f.get('notes').trim(),
      sets: [...rows.children].map(r => ({ exercise: exerciseKey(r.querySelector('input').value), weight: val(r, 'weight'), sets: val(r, 'sets') || 1, reps: val(r, 'reps') || 1 })).filter(x => x.exercise),
    };
    state.sessions = state.sessions.filter(x => x.id !== next.id).concat(next);
    await save(); d.close(); render(); toast(t('Session saved', '수업을 저장했어요'));
  } },
    h('div', { class: 'grid2' },
      field(t('Client', '회원'), who.node),
      field(t('Status', '상태'), select(Object.entries(STATUS()), s.status || 'planned', { name: 'status' })),
      field(t('Date', '날짜'), h('input', { type: 'date', name: 'date', required: true, value: s.date })),
      field(t('Start', '시작'), h('input', { type: 'time', name: 'time', required: true, value: s.time || '19:00' })),
      field(t('Minutes', '분'), h('input', { type: 'number', name: 'duration', min: 10, max: 240, value: s.duration || 60 }))),
    h('h3', {}, t('What they did', '운동 기록')), rows,
    h('button', { type: 'button', onclick: () => addRow() }, t('Add exercise', '운동 추가')),
    field(t('Notes', '메모'), h('textarea', { name: 'notes', rows: 3 }, s.notes || '')),
    h('div', { class: 'row end' },
      !isNew && h('button', { type: 'button', class: 'danger', onclick: async () => {
        if (!confirm(t('Delete this session and its log?', '이 수업과 기록을 삭제할까요?'))) return;
        state.sessions = state.sessions.filter(x => x.id !== s.id); await save(); d.close(); render();
      } }, t('Delete', '삭제')),
      h('button', { class: 'primary' }, t('Save session', '수업 저장'))));
  const d = dialog(isNew ? t('Add session', '수업 추가') : t('Session', '수업'), form);
}

function importDialog() {
  const text = h('textarea', { rows: 9, placeholder: t('Mon 7pm Minsu\n1/6 (화) 오전 10시 지영\n…or a whole chat export', '1월 5일 월요일\n10:00 민수\n19:30 지영\n…또는 대화 내보내기 전체') });
  const who = h('div'), results = h('div');
  const read = () => {
    const senders = listSenders(text.value, today());
    who.replaceChildren(); results.replaceChildren();
    if (!text.value.trim()) return;
    if (senders.length && !senders.includes(state.coachName)) {
      who.append(group(t('Which of these is you?', '이 중 본인은 누구인가요?'), h('div', { class: 'row' }, senders.map(n =>
        h('button', { type: 'button', onclick: async () => { state.coachName = n; await save(); read(); } }, n)))));
      return;
    }
    results.append(reviewRows(parseSchedule(text.value, { today: today(), clients: state.clients.map(c => c.name), coachName: state.coachName }), () => d.close()));
  };
  const file = h('input', { type: 'file', accept: '.txt,.csv,text/plain', onchange: async () => { if (file.files[0]) { text.value = await file.files[0].text(); read(); } } });
  const d = dialog(t('Add from KakaoTalk', '카톡에서 추가'), h('div', {},
    field(t('Paste messages or a timetable', '메시지나 시간표를 붙여넣으세요'), text),
    field(t('Or choose an exported chat (.txt)', '또는 대화 내보내기 파일 (.txt)'), file),
    h('button', { class: 'primary', onclick: read }, t('Find sessions', '수업 찾기')), who, results), { wide: true });
}

const samePlace = (r, c) => state.sessions.filter(s => c && s.clientId === c.id && s.date === r.date && s.status === 'planned');
function reviewRows(found, close) {
  if (!found.length) return h('p', { class: 'empty' }, t('No dates and times found. Each session needs a time, such as “Mon 7pm Minsu”.', '날짜와 시간을 찾지 못했어요. “월 저녁 7시 민수”처럼 시간이 있어야 합니다.'));
  const now = today();
  const FLAGS = { nodate: t('No date given', '날짜 없음'), noname: t('Who is this?', '회원 이름 없음'), asking: t('Asked, not confirmed', '문의 (미확정)'), moved: t('Moved: check the old time', '변경: 기존 시간 확인'), repeat: t('Weekly, next 4 weeks', '매주, 4주치') };
  const rows = found.sort(byTime).map(r => {
    const c = r.client && findClient(r.client);
    const already = r.kind === 'session' && state.sessions.some(s => c && s.clientId === c.id && s.date === r.date && s.time === r.time);
    const cancels = r.kind === 'cancel' ? samePlace(r, c).filter(s => !r.time || s.time === r.time) : [];
    const past = r.date < now;
    const pick = h('input', { type: 'checkbox', checked: !already && !past && !r.flags.includes('asking') && !r.flags.includes('nodate') && !!r.client, 'aria-label': t('Include', '포함') });
    const name = suggestInput(state.clients.map(x => x.name), { value: r.client || '', 'aria-label': t('Client', '회원'), placeholder: t('Client', '회원') });
    const date = h('input', { type: 'date', value: r.date, 'aria-label': t('Date', '날짜') });
    const time = h('input', { type: 'time', value: r.time || '', 'aria-label': t('Start', '시작') });
    name.input.addEventListener('input', () => { if (name.input.value.trim()) pick.checked = true; count(); });
    pick.addEventListener('change', () => count());
    const chips = [
      r.kind === 'cancel' && [t('Cancellation', '취소'), 'bad'],
      already && [t('Already saved', '이미 저장됨')], past && [t('In the past', '지난 날짜')],
      ...r.flags.filter(f => FLAGS[f]).map(f => [FLAGS[f], 'warn']),
    ].filter(Boolean);
    const node = h('li', { class: 'found' }, pick,
      h('div', { class: 'edit' }, date, time,
        r.flags.includes('ampm') && h('button', { type: 'button', class: 'warnbtn', onclick: () => {
          const [hh, mm] = time.value.split(':'); time.value = `${String((+hh + 12) % 24).padStart(2, '0')}:${mm}`;
        } }, t('AM or PM? Swap', '오전/오후 바꾸기')),
        name.node, chips.map(([label, cls = '']) => h('span', { class: 'chip ' + cls }, label))),
      h('q', {}, r.source.length > 140 ? r.source.slice(0, 140) + '…' : r.source));
    return { r, pick, name: name.input, date, time, node, cancels };
  });
  const btn = h('button', { class: 'primary', onclick: async () => {
    const chosen = rows.filter(x => x.pick.checked);
    const bad = chosen.find(x => !x.name.value.trim() || !x.date.value || (x.r.kind === 'session' && !x.time.value));
    if (bad) { (!bad.name.value.trim() ? bad.name : !bad.date.value ? bad.date : bad.time).focus(); toast(t('This one needs a client, date and time', '회원, 날짜, 시간을 입력해 주세요')); return; }
    let added = 0, changed = 0, missed = 0;
    for (const x of chosen.sort((a, b) => (a.r.kind === 'cancel') - (b.r.kind === 'cancel'))) {
      const row = { date: x.date.value, time: x.time.value };
      if (x.r.kind === 'cancel') {
        const hit = samePlace(row, findClient(x.name.value)).filter(s => !row.time || s.time === row.time);
        hit.forEach(s => { s.status = 'cancelled'; });
        hit.length ? changed += hit.length : missed++;
        continue;
      }
      const c = ensureClient(x.name.value);
      const old = samePlace(row, c);
      if (state.sessions.some(s => s.clientId === c.id && s.date === row.date && s.time === row.time && s.status !== 'cancelled')) continue;
      if (x.r.flags.includes('moved') && old.length === 1) { old[0].time = row.time; changed++; continue; }
      state.sessions.push({ id: uid(), clientId: c.id, ...row, duration: x.r.duration, status: 'planned', notes: '', sets: [] });
      added++;
    }
    await save();
    if (chosen.length) week = weekStart(chosen.map(x => x.date.value).sort()[0]);
    close(); render();
    toast([t(`${added} added`, `${added}개 추가`), changed && t(`${changed} changed`, `${changed}개 변경`), missed && t(`${missed} cancellation matched no session`, `취소 ${missed}건은 해당 수업 없음`)].filter(Boolean).join(', '));
  } });
  const count = () => { const n = rows.filter(x => x.pick.checked).length; btn.textContent = t(`Save ${n} selected`, `선택한 ${n}개 저장`); btn.disabled = !n; };
  count();
  return h('div', {}, h('h3', {}, t('Check before saving', '저장 전 확인')), h('ul', { class: 'foundlist' }, rows.map(x => x.node)), h('div', { class: 'row end sticky' }, btn));
}

function exportIcs() {
  const list = state.sessions.filter(s => s.status === 'planned' && s.date >= today()).sort(byTime);
  if (!list.length) return toast(t('No upcoming sessions to export', '내보낼 예정 수업이 없어요'));
  const esc = s => s.replace(/[\\;,]/g, '\\$&').replace(/\n/g, '\\n');
  const stamp = new Date().toISOString().replace(/[-:]|\.\d+/g, '');
  const lines = list.flatMap(s => ['BEGIN:VEVENT', `UID:${s.id}@coachbook`, `DTSTAMP:${stamp}`, `DTSTART:${s.date.replace(/-/g, '')}T${s.time.replace(':', '')}00`,
    `DURATION:PT${s.duration}M`, `SUMMARY:${esc(client(s.clientId)?.name || '')}`, 'END:VEVENT']);
  download(new Blob([['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Coachbook//EN', ...lines, 'END:VCALENDAR', ''].join('\r\n')], { type: 'text/calendar' }), 'sessions.ics');
}
