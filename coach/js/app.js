import * as store from './store.js';
import { h, t, lang, field, group, dialog, toast, download } from './ui.js';
import { scheduleView } from './schedule.js';
import { clientsView, clientView } from './clients.js';
import { videoView } from './video.js';
import { today } from './dates.js';

let cleanup = null;
export function render() {
  const [route, id] = (location.hash.slice(1) || 'schedule').split('/');
  cleanup?.(); cleanup = null;
  document.documentElement.lang = lang();
  const tab = (key, label, on = [key]) => h('a', { href: '#' + key, 'aria-current': on.includes(route) ? 'page' : null }, label);
  document.getElementById('top').replaceChildren(h('div', { class: 'brand' }, 'Coachbook'),
    h('nav', {}, tab('schedule', t('Schedule', '일정')), tab('clients', t('Clients', '회원'), ['clients', 'client']), tab('video', t('Video', '영상'))),
    h('button', { class: 'quiet', onclick: settings }, t('Settings', '설정')));
  let nodes;
  if (route === 'clients') nodes = clientsView();
  else if (route === 'client') nodes = clientView(id);
  else if (route === 'video') [nodes, cleanup] = videoView(id);
  else nodes = scheduleView();
  document.getElementById('view').replaceChildren(...nodes.filter(Boolean));
}

function settings() {
  const name = h('input', { value: store.state.coachName, onchange: async () => { store.state.coachName = name.value.trim(); await store.save(); } });
  const file = h('input', { type: 'file', accept: '.json', onchange: async () => {
    if (!file.files[0] || !confirm(t('Replace everything in this browser with the backup?', '이 브라우저의 모든 데이터를 백업으로 바꿀까요?'))) { file.value = ''; return; }
    try { await store.restore(await file.files[0].text()); d.close(); render(); toast(t('Backup restored', '백업을 복원했어요')); }
    catch { file.value = ''; toast(t('That file is not a Coachbook backup. Nothing was changed.', 'Coachbook 백업 파일이 아니에요. 변경된 내용은 없습니다.')); }
  } });
  const d = dialog(t('Settings', '설정'), h('div', {},
    group(t('Language', '언어'), h('div', { class: 'row' }, [['en', 'English'], ['ko', '한국어']].map(([k, label]) =>
      h('button', { 'aria-pressed': String(lang() === k), onclick: async () => { store.state.lang = k; await store.save(); d.close(); render(); } }, label)))),
    field(t('Your name in KakaoTalk', '카톡에서 보이는 내 이름'), name),
    h('h3', {}, t('Backup', '백업')),
    h('p', {}, t('Everything is stored only in this browser. Clearing site data erases it, so download a backup now and then, or to move to another device.', '모든 데이터는 이 브라우저에만 저장됩니다. 사이트 데이터를 지우면 사라지니 가끔 백업을 받아 두세요. 다른 기기로 옮길 때도 사용합니다.')),
    h('button', { class: 'primary', onclick: async () => download(new Blob([await store.backup()], { type: 'application/json' }), `coachbook-${today()}.json`) }, t('Download backup', '백업 다운로드')),
    field(t('Restore from a backup', '백업에서 복원'), file)));
}

// A save in another tab: don't pull the page out from under a dialog or an open video.
const outside = () => { if (!document.querySelector('dialog') && !location.hash.startsWith('#video')) render(); };
try {
  await store.open(outside);
  addEventListener('hashchange', () => { render(); scrollTo(0, 0); });
  render();
} catch (e) {
  console.error(e);
  document.getElementById('view').textContent = 'Coachbook could not open its storage. Private browsing may block it; try a normal window.';
}
