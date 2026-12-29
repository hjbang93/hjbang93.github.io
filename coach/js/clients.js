import { state, save, uid, client, ensureClient, findClient, removeClient, byTime, getMedia, deleteMedia } from './store.js';
import { h, t, fmt, field, select, plate, dialog, toast, exerciseName } from './ui.js';
import { today } from './dates.js';
import { lineChart } from './chart.js';
import { sessionButton, sessionDialog, setText } from './schedule.js';
import { render } from './app.js';

export function clientsView() {
  const now = today();
  return [
    h('div', { class: 'bar' }, h('h1', {}, t('Clients', '회원')), h('button', { class: 'primary', onclick: () => editDialog() }, t('Add client', '회원 추가'))),
    state.clients.length ? h('ul', { class: 'clients' }, [...state.clients].sort((a, b) => a.name.localeCompare(b.name)).map(c => {
      const mine = state.sessions.filter(s => s.clientId === c.id).sort(byTime);
      const next = mine.find(s => s.status === 'planned' && s.date >= now);
      const done = mine.filter(s => s.status === 'done').length;
      return h('li', {}, h('a', { href: '#client/' + c.id }, plate(c), h('b', {}, c.name), h('span', {}, c.goal),
        h('span', { class: 'meta' }, next ? `${t('Next', '다음')} ${fmt(next.date)} ${next.time}` : t('Nothing booked', '예약 없음'), ' · ', t(`${done} done`, `${done}회 완료`))));
    })) : h('p', { class: 'empty' }, t('Clients appear here when you add a session for them.', '수업을 추가하면 회원이 여기에 표시됩니다.')),
  ];
}
function editDialog(c) {
  const form = h('form', { onsubmit: async e => {
    e.preventDefault();
    const f = new FormData(form), name = f.get('name').trim();
    if (!name) return;
    const clash = findClient(name);
    if (clash && clash !== c) return toast(t('There is already a client with that name', '같은 이름의 회원이 있어요'));
    const x = c ? client(c.id) : ensureClient(name);
    Object.assign(x, { name, goal: f.get('goal').trim(), notes: f.get('notes').trim() });
    await save(); d.close(); render();
  } },
    field(t('Name', '이름'), h('input', { name: 'name', required: true, value: c?.name || '' }), t('Use the name shown in KakaoTalk so messages match.', '카톡에 보이는 이름과 같으면 메시지가 자동으로 연결됩니다.')),
    field(t('Goal', '목표'), h('input', { name: 'goal', value: c?.goal || '' })),
    field(t('Notes (injuries, preferences)', '메모 (부상, 선호 등)'), h('textarea', { name: 'notes', rows: 3 }, c?.notes || '')),
    h('div', { class: 'row end' },
      c && h('button', { type: 'button', class: 'danger', onclick: async () => {
        if (!confirm(t(`Delete ${c.name} with all their sessions, progress and reviews?`, `${c.name} 회원의 수업, 기록, 리뷰를 모두 삭제할까요?`))) return;
        await removeClient(c.id); d.close(); location.hash = '#clients';
      } }, t('Delete', '삭제')),
      h('button', { class: 'primary' }, t('Save client', '회원 저장'))));
  const d = dialog(c ? t('Edit client', '회원 수정') : t('Add client', '회원 추가'), form);
}

let chosen = '';
export function clientView(id) {
  const c = client(id);
  if (!c) return [h('p', { class: 'empty' }, t('That client no longer exists.', '삭제된 회원입니다.')), h('a', { href: '#clients' }, t('All clients', '전체 회원'))];
  const sessions = state.sessions.filter(s => s.clientId === id).sort(byTime).reverse();
  const measures = state.measures.filter(m => m.clientId === id).sort(byTime);
  const reviews = state.reviews.filter(r => r.clientId === id).sort((a, b) => b.at - a.at);

  // Heaviest set per day for each exercise; body weight sits in the same picker.
  const series = new Map();
  for (const s of [...sessions].reverse()) if (s.status !== 'cancelled') for (const x of s.sets) if (x.weight) {
    const list = series.get(x.exercise) || series.set(x.exercise, []).get(x.exercise);
    const day = list.find(p => p.date === s.date);
    if (!day) list.push({ date: s.date, value: x.weight }); else day.value = Math.max(day.value, x.weight);
  }
  if (measures.length) series.set('@body', measures.map(m => ({ date: m.date, value: m.weight })));
  const chartArea = h('div');
  const label = k => k === '@body' ? t('Body weight', '체중') : exerciseName(k);
  const draw = () => {
    const pts = series.get(chosen);
    const diff = +(pts.at(-1).value - pts[0].value).toFixed(1);
    chartArea.replaceChildren(
      h('p', {}, chosen === '@body' ? '' : t('Heaviest set each day. ', '날짜별 최고 중량. '),
        pts.length > 1 ? t(`${diff > 0 ? '+' : ''}${diff} kg since ${fmt(pts[0].date)}`, `${fmt(pts[0].date)}부터 ${diff > 0 ? '+' : ''}${diff}kg`) : t('Log it again to see a trend.', '한 번 더 기록하면 변화가 보여요.')),
      lineChart(pts, 'kg', `${label(chosen)}: ${pts.map(p => `${p.date} ${p.value}kg`).join(', ')}`));
  };
  if (!series.has(chosen)) chosen = series.keys().next().value || '';
  if (chosen) draw();
  const kg = h('input', { type: 'number', step: 'any', min: 20, max: 400, required: true, inputmode: 'decimal', 'aria-label': t('Body weight in kg', '체중 (kg)'), placeholder: 'kg' });

  return [
    h('a', { href: '#clients', class: 'back' }, '← ' + t('All clients', '전체 회원')),
    h('div', { class: 'bar' }, h('h1', {}, plate(c), c.name), h('div', { class: 'row' },
      h('button', { onclick: () => editDialog(c) }, t('Edit', '수정')),
      h('button', { onclick: () => sessionDialog({ date: today(), clientId: id }) }, t('Add session', '수업 추가')),
      h('a', { class: 'btn primary', href: '#video/' + id }, t('Review a video', '영상 분석')))),
    (c.goal || c.notes) && h('p', { class: 'pre' }, [c.goal, c.notes].filter(Boolean).join('\n')),
    h('div', { class: 'cols' },
      h('section', {},
        h('div', { class: 'bar' }, h('h2', {}, t('Progress', '변화')),
          series.size > 0 && select([...series.keys()].map(k => [k, label(k)]), chosen, { 'aria-label': t('Measure', '항목'), onchange: e => { chosen = e.target.value; draw(); } })),
        series.size ? chartArea : h('p', { class: 'empty' }, t('Open a session and log weights to see progress.', '수업을 열어 중량을 기록하면 변화가 표시됩니다.')),
        h('form', { class: 'row', onsubmit: async e => {
          e.preventDefault();
          const date = today();
          state.measures = state.measures.filter(m => !(m.clientId === id && m.date === date)).concat({ id: uid(), clientId: id, date, weight: +kg.value });
          chosen = '@body'; await save(); render();
        } }, kg, h('button', {}, t('Log body weight today', '오늘 체중 기록'))),
        h('h2', {}, t('Sessions', '수업')),
        sessions.length ? h('div', { class: 'list' }, sessions.map(s => sessionButton(s, true))) : h('p', { class: 'empty' }, t('No sessions yet.', '아직 수업이 없어요.'))),
      h('section', {}, h('h2', {}, t('Movement reviews', '자세 리뷰')),
        reviews.length ? reviews.map(reviewCard) : h('p', { class: 'empty' }, t('No reviews yet. Review a video to save the first one.', '아직 리뷰가 없어요. 영상을 분석해 첫 리뷰를 저장하세요.')))),
  ];
}
function reviewCard(r) {
  const img = h('img', { alt: `${exerciseName(r.exercise)}`, loading: 'lazy' });
  getMedia(r.id).then(u => { if (u) img.src = u; else img.remove(); });
  return h('article', { class: 'review' }, img, h('div', {},
    h('b', {}, exerciseName(r.exercise)), h('span', { class: 'chip ' + (r.verdict === 'good' ? 'ok' : 'warn') }, r.verdict === 'good' ? t('Looks good', '좋아요') : t('Needs work', '교정 필요')),
    h('p', { class: 'pre' }, r.cue), h('small', {}, fmt(r.date)), ' ',
    h('button', { class: 'quiet', onclick: async () => {
      if (!confirm(t('Delete this review? Suggestions will stop using it.', '이 리뷰를 삭제할까요? 제안에도 더 이상 쓰이지 않습니다.'))) return;
      state.reviews = state.reviews.filter(x => x.id !== r.id); await save(); await deleteMedia(r.id); render();
    } }, t('Delete', '삭제'))));
}
