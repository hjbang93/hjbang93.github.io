import { state } from './store.js';
import { EXERCISES } from './exercises.js';
import { toDate } from './dates.js';

/** Build an element. Text is always set as text, so pasted messages can't inject markup. */
export function h(tag, props, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className = v;
    else if (['value', 'checked', 'selected', 'muted', 'open'].includes(k)) el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...kids.flat(Infinity).filter(x => x != null && x !== false));
  return el;
}
export const lang = () => state.lang || (navigator.language?.startsWith('ko') ? 'ko' : 'en');
export const t = (en, ko) => lang() === 'ko' ? ko : en;
export const exerciseName = key => lang() === 'ko' ? EXERCISES[key] || key : key;
export const fmt = (s, opts = { month: 'short', day: 'numeric', weekday: 'short' }) =>
  new Intl.DateTimeFormat(lang() === 'ko' ? 'ko-KR' : 'en-GB', opts).format(toDate(s));

export const field = (label, input, hint) => h('label', { class: 'field' }, h('span', {}, label), input, hint && h('small', {}, hint));
export const select = (options, value, props = {}) =>
  h('select', props, options.map(([v, label]) => h('option', { value: v, selected: v === value }, label)));
let listN = 0;
/** Text input with suggestions; returns a fragment-friendly array. */
export function suggestInput(options, props) {
  const id = 'dl' + ++listN;
  const input = h('input', { list: id, autocomplete: 'off', ...props });
  return { input, node: h('span', { class: 'combo' }, input, h('datalist', { id }, options.map(o => h('option', { value: o })))) };
}
export const exerciseInput = (value, props = {}) =>
  suggestInput([...new Set([...Object.keys(EXERCISES), ...state.sessions.flatMap(s => s.sets.map(x => x.exercise)), ...state.reviews.map(r => r.exercise)])].map(exerciseName),
    { value: exerciseName(value || ''), ...props });
export const plate = c => h('i', { class: `plate p${c?.plate ?? 0}`, 'aria-hidden': 'true' });

export function dialog(title, body, { wide } = {}) {
  const d = h('dialog', { class: wide ? 'wide' : '', 'aria-label': title },
    h('div', { class: 'dhead' }, h('h2', {}, title), h('button', { type: 'button', class: 'quiet', onclick: () => d.close() }, t('Close', '닫기'))), body);
  d.addEventListener('close', () => d.remove());
  document.body.append(d);
  d.showModal();
  return d;
}
let timer;
export function toast(msg) {
  const el = document.getElementById('toast');
  el.textContent = msg; el.classList.add('on');
  clearTimeout(timer); timer = setTimeout(() => el.classList.remove('on'), 4000);
}
export function download(blob, name) {
  const a = h('a', { href: URL.createObjectURL(blob), download: name });
  a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}
/** Like field, for a set of buttons. A <label> would forward taps on its text to the first button. */
export const group = (label, ...kids) => h('div', { class: 'field', role: 'group', 'aria-label': label }, h('span', {}, label), kids);
