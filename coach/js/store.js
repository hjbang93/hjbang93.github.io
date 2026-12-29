// Everything lives in this browser's IndexedDB. All reads and writes go through this file,
// so a shared server can replace it later without touching the screens.
import { exerciseKey } from './exercises.js';
export const uid = () => crypto.randomUUID();
const empty = () => ({ v: 1, lang: null, coachName: '', clients: [], sessions: [], measures: [], reviews: [] });
export let state = empty();

let db;
const wrap = r => new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
const store = (name, mode = 'readonly') => db.transaction(name, mode).objectStore(name);
const channel = 'BroadcastChannel' in window ? new BroadcastChannel('coachbook') : null;

export async function open(onOutsideChange) {
  const req = indexedDB.open('coachbook', 1);
  req.onupgradeneeded = () => { req.result.createObjectStore('state'); req.result.createObjectStore('media'); };
  db = await wrap(req);
  await load();
  if (channel) channel.onmessage = async () => { await load(); onOutsideChange(); };
}
async function load() { state = { ...empty(), ...(await wrap(store('state').get('main'))) }; }

let asked = false;
export async function save() {
  await wrap(store('state', 'readwrite').put(state, 'main'));
  channel?.postMessage('changed');
  // Ask the browser not to clear this under storage pressure.
  if (!asked) { asked = true; navigator.storage?.persist?.().catch(() => {}); }
}
export const putMedia = (id, dataUrl) => wrap(store('media', 'readwrite').put(dataUrl, id));
export const getMedia = id => wrap(store('media').get(id));
export const deleteMedia = id => wrap(store('media', 'readwrite').delete(id));

export const client = id => state.clients.find(c => c.id === id);
export const byTime = (a, b) => (a.date + (a.time || '')).localeCompare(b.date + (b.time || ''));
const sameName = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase();
export const findClient = name => state.clients.find(c => sameName(c.name, name));
export function ensureClient(name) {
  let c = findClient(name);
  if (!c) state.clients.push(c = { id: uid(), name: name.trim(), goal: '', notes: '', plate: state.clients.length % 4 });
  return c;
}
export async function removeClient(id) {
  const media = state.reviews.filter(r => r.clientId === id).map(r => r.id);
  state.clients = state.clients.filter(c => c.id !== id);
  for (const k of ['sessions', 'measures', 'reviews']) state[k] = state[k].filter(x => x.clientId !== id);
  await save();
  await Promise.all(media.map(deleteMedia));
}

export async function backup() {
  const media = {};
  for (const r of state.reviews) { const m = await getMedia(r.id); if (m) media[r.id] = m; }
  return JSON.stringify({ app: 'coachbook', state, media });
}
export async function restore(text) {
  const b = JSON.parse(text);
  const lists = ['clients', 'sessions', 'measures', 'reviews'];
  if (b?.app !== 'coachbook' || !lists.every(k => Array.isArray(b.state?.[k]))) throw new Error('not a backup');
  state = { ...empty(), ...b.state };
  state.reviews.forEach(r => { r.exercise = exerciseKey(String(r.exercise)); });
  await wrap(store('media', 'readwrite').clear());
  for (const [id, url] of Object.entries(b.media || {})) if (/^data:image\/jpeg;base64,/.test(url)) await putMedia(id, url);
  await save();
}
