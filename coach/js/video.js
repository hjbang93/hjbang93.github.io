import { state, save, uid, client, ensureClient, putMedia } from './store.js';
import { h, t, field, select, suggestInput, exerciseInput, toast, download } from './ui.js';
import { exerciseKey } from './exercises.js';
import { today } from './dates.js';
import { loadPose } from './pose.js';
import { JOINTS, BONES, ANGLE_KEYS, MIN_EXAMPLES, pointIndex, nearSide, bodyAngles, angleAt, suggest, goodRanges } from './learn.js';

const MAX = 1280, FRAME = 1 / 30, SCAN = 48;
const names = () => ({ knee: t('Knee', '무릎'), hip: t('Hip', '고관절'), ankle: t('Ankle', '발목'), shoulder: t('Shoulder', '어깨'), elbow: t('Elbow', '팔꿈치'), trunk: t('Trunk lean', '상체 기울기') });
const phases = () => [['start', t('Start', '시작')], ['bottom', t('Deepest point', '최저점')], ['finish', t('Finish', '마무리')]];

export function videoView(clientId) {
  const frame = document.createElement('canvas');        // the clean picture
  const stage = h('canvas', { class: 'stage', tabindex: 0, 'aria-label': t('Video frame with body outline', '자세 표시가 있는 영상 화면') });
  const ctx = stage.getContext('2d');
  let video = null, url = null, detect = null, points = null, marks = [], tool = false, drag = null;
  let outline = true, side = 'auto', clipSide = null, angles = null, suggestion = null, scan = null, busy = false, dead = false, raf = 0, clip = 0;

  // ---- loading ----
  const status = h('p', { class: 'status', role: 'status' });
  const say = m => { status.textContent = m || ''; };
  const pickFile = h('input', { type: 'file', accept: 'video/*,image/*', class: 'sr', onchange: () => load(pickFile.files[0]) });
  const film = h('input', { type: 'file', accept: 'video/*', capture: 'environment', class: 'sr', onchange: () => load(film.files[0]) });

  async function load(file) {
    if (!file) return;
    const mine = ++clip;
    video?.pause(); if (url) URL.revokeObjectURL(url);
    url = URL.createObjectURL(file); video = null; points = null; marks = []; scan = null; angles = null; clipSide = null;
    say(t('Opening…', '여는 중…'));
    try {
      if (file.type.startsWith('image/')) {
        const img = await createImageBitmap(file, { imageOrientation: 'from-image' });
        if (mine !== clip || dead) return;
        size(img.width, img.height); frame.getContext('2d').drawImage(img, 0, 0, frame.width, frame.height);
      } else {
        const v = h('video', { muted: true, playsinline: true, preload: 'auto', src: url });
        await new Promise((ok, no) => { v.onloadeddata = ok; v.onerror = no; v.load(); });
        if (mine !== clip || dead) return;
        // Some recorders write no length; seeking far ahead makes the browser work it out.
        if (!isFinite(v.duration)) { await seekTo(v, 1e7); await seekTo(v, 0); }
        video = v; size(v.videoWidth, v.videoHeight); grab();
        v.onended = v.onpause = () => { playBtn.textContent = t('Play', '재생'); settle(); };
        v.onplay = () => { playBtn.textContent = t('Pause', '일시정지'); loop(); };
        v.playbackRate = +speed.value;
        seek.max = v.duration; seek.value = 0;
      }
    } catch { if (mine === clip) say(t('This browser cannot open that file. Try MP4 (H.264), or a photo.', '이 브라우저에서 열 수 없는 파일이에요. MP4(H.264) 영상이나 사진을 사용해 보세요.')); return; }
    root.classList.add('loaded'); transport.hidden = scanBox.hidden = !video;
    drawScan(); draw();
    if (!detect) {
      say(t('Loading body tracking. The first time downloads about 23 MB.', '자세 인식을 불러오는 중… 처음에는 약 23MB를 내려받습니다.'));
      try { detect = await loadPose(); }
      catch (e) { console.error(e); say(t('Body tracking could not load, so check your connection and reopen the video. The angle tool still works.', '자세 인식을 불러오지 못했어요. 연결을 확인하고 영상을 다시 열어 주세요. 각도 도구는 쓸 수 있습니다.')); return; }
    }
    if (mine === clip && !dead) settle();
  }
  function size(w, hgt) {
    const k = Math.min(1, MAX / Math.max(w, hgt));
    frame.width = stage.width = Math.round(w * k); frame.height = stage.height = Math.round(hgt * k);
  }
  const grab = () => frame.getContext('2d', { willReadFrequently: true }).drawImage(video, 0, 0, frame.width, frame.height);
  const seekTo = (v, s) => new Promise(ok => {
    const done = () => { clearTimeout(limit); v.removeEventListener('seeked', done); ok(); };
    const limit = setTimeout(done, 3000);
    v.addEventListener('seeked', done); v.currentTime = s;
  });

  function track() {
    if (!detect) return;
    try { points = detect(frame); } catch (e) { console.error(e); points = null; }
  }
  /** A still frame: track it, then compare it with past reviews. */
  function settle() {
    if (dead || !frame.width) return;
    if (video) { grab(); seek.value = video.currentTime; }
    track(); measure(); refreshPanel(); draw(); drawScan();
    if (detect) say(points ? (tool ? toolHint() : t('Drag a dot if it is off the joint.', '점이 관절에서 벗어났으면 끌어서 맞추세요.')) : t('No person found in this frame. Try one where the whole body shows.', '이 화면에서 사람을 찾지 못했어요. 전신이 보이는 장면을 골라 보세요.'));
  }
  function loop() {
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(() => {
      if (dead || !video || video.paused) return;
      grab(); if (outline) track(); else points = null;
      measure(); refreshAngles(); draw(); seek.value = video.currentTime; loop();
    });
  }
  // Automatic picks once per clip: legs of similar visibility would otherwise swap from frame to frame.
  const useSide = () => side !== 'auto' ? side : clipSide ||= nearSide(points);
  function measure() { angles = points ? bodyAngles(points, useSide()) : null; }

  // ---- drawing ----
  function draw(target = ctx) {
    const c = target, u = Math.max(frame.width, frame.height) / 640;
    c.drawImage(frame, 0, 0);
    c.lineCap = c.lineJoin = 'round';
    const line = (a, b, color) => { for (const [w, s] of [[6, 'rgba(0,0,0,.55)'], [3, color]]) { c.lineWidth = w * u; c.strokeStyle = s; c.beginPath(); c.moveTo(a.x, a.y); c.lineTo(b.x, b.y); c.stroke(); } };
    const dot = (p, color) => { c.beginPath(); c.arc(p.x, p.y, 5.5 * u, 0, 7); c.fillStyle = color; c.fill(); c.lineWidth = 2 * u; c.strokeStyle = '#000'; c.stroke(); };
    const tag = (p, text, color) => {
      c.font = `700 ${15 * u}px "IBM Plex Sans KR", system-ui, sans-serif`;
      const w = c.measureText(text).width + 10 * u, H = 22 * u;
      const x = Math.min(Math.max(2, p.x + 11 * u), frame.width - w - 2), y = Math.min(Math.max(2, p.y - H / 2), frame.height - H - 2);
      c.fillStyle = 'rgba(12,14,18,.82)'; c.beginPath(); c.roundRect(x, y, w, H, 4 * u); c.fill();
      c.fillStyle = color; c.textBaseline = 'middle'; c.fillText(text, x + 5 * u, y + H / 2 + u);
    };
    if (outline && points) {
      const s = useSide(), at = part => points[pointIndex(part, s)], ok = p => (p.visibility ?? 1) >= .5;
      for (const [a, b] of BONES) if (ok(at(a)) && ok(at(b))) line(at(a), at(b), '#ffd60a');
      for (const part of ['shoulder', 'elbow', 'wrist', 'hip', 'knee', 'ankle', 'toe']) if (ok(at(part))) dot(at(part), '#ffd60a');
      for (const j of Object.keys(JOINTS)) if (angles?.[j] != null) tag(at(j), angles[j] + '°', '#ffd60a');
    }
    marks.forEach(m => {
      if (m[1]) line(m[0], m[1], '#5ee7ff'); if (m[2]) line(m[1], m[2], '#5ee7ff');
      m.forEach(p => dot(p, '#5ee7ff'));
      if (m[2]) tag(m[1], Math.round(angleAt(...m)) + '°', '#5ee7ff');
    });
  }

  // ---- tapping and dragging ----
  const toolHint = () => t('Tap three points: one end, the joint, the other end.', '세 점을 차례로 누르세요: 한쪽 끝, 관절, 반대쪽 끝.');
  const where = e => { const r = stage.getBoundingClientRect(); return { x: (e.clientX - r.left) / r.width * stage.width, y: (e.clientY - r.top) / r.height * stage.height, reach: 22 / r.width * stage.width }; };
  function grabbed(p) {
    const pool = marks.flat();
    if (outline && points) for (const part of ['shoulder', 'elbow', 'wrist', 'hip', 'knee', 'ankle', 'toe']) pool.push(points[pointIndex(part, useSide())]);
    let best = null, d = p.reach;
    for (const q of pool) { const k = Math.hypot(q.x - p.x, q.y - p.y); if (k < d) { d = k; best = q; } }
    return best;
  }
  stage.addEventListener('pointerdown', e => {
    if (!frame.width || (video && !video.paused)) return;
    const p = where(e), hit = tool && marks.at(-1)?.length < 3 ? null : grabbed(p);
    if (hit) {
      // A corrected dot is a deliberate choice of side, so show it in the picker.
      if (points && side === 'auto') side = sideSel.value = useSide();
      drag = hit; stage.setPointerCapture(e.pointerId); return;
    }
    if (!tool) return;
    if (!marks.length || marks.at(-1).length === 3) marks.push([]);
    marks.at(-1).push({ x: p.x, y: p.y }); draw(); refreshAngles();
  });
  stage.addEventListener('pointermove', e => { if (!drag) return; const p = where(e); drag.x = p.x; drag.y = p.y; if ('visibility' in drag) drag.visibility = 1; measure(); refreshAngles(); draw(); });
  const drop = () => { if (drag) { drag = null; refreshPanel(); } };
  stage.addEventListener('pointerup', drop); stage.addEventListener('pointercancel', drop);
  stage.addEventListener('keydown', e => { if (e.key === ' ') { e.preventDefault(); toggle(); } if (e.key === 'ArrowLeft') step(-1); if (e.key === 'ArrowRight') step(1); });

  // ---- transport ----
  const toggle = () => { if (video && !busy) video.paused ? video.play() : video.pause(); };
  // Seeks queue one deep so dragging the slider stays responsive.
  let wanted = null, seeking = false;
  async function goTo(s) {
    if (!video || busy) return;
    if (!video.paused) video.pause();
    wanted = Math.min(Math.max(0, s), Math.max(0, video.duration - 0.01));
    if (seeking) return;
    seeking = true;
    while (wanted != null && video && !dead) { const s2 = wanted; wanted = null; marks = []; await seekTo(video, s2); settle(); }
    seeking = false;
  }
  const step = n => video && goTo(video.currentTime + n * FRAME);
  const playBtn = h('button', { onclick: toggle }, t('Play', '재생'));
  const seek = h('input', { type: 'range', min: 0, max: 1, step: 0.01, value: 0, 'aria-label': t('Position in video', '영상 위치'), oninput: () => goTo(+seek.value) });
  const speed = select([['1', '1×'], ['0.5', '0.5×'], ['0.25', '0.25×']], '1', { 'aria-label': t('Speed', '속도'), onchange: () => { if (video) video.playbackRate = +speed.value; } });
  const transport = h('div', { class: 'row transport', hidden: true }, playBtn,
    h('button', { onclick: () => step(-1), 'aria-label': t('Back one frame', '한 프레임 뒤로') }, '‹'), h('button', { onclick: () => step(1), 'aria-label': t('Forward one frame', '한 프레임 앞으로') }, '›'), seek, speed);
  const outlineBtn = h('button', { 'aria-pressed': 'true', onclick: () => { outline = !outline; outlineBtn.setAttribute('aria-pressed', String(outline)); draw(); } }, t('Body outline', '자세 선'));
  const toolBtn = h('button', { 'aria-pressed': 'false', onclick: () => { tool = !tool; if (!tool) marks = marks.filter(m => m.length === 3); toolBtn.setAttribute('aria-pressed', String(tool)); say(tool ? toolHint() : ''); draw(); } }, t('Angle tool', '각도 도구'));
  const sideSel = select([['auto', t('Nearest side', '가까운 쪽')], ['left', t('Left side', '왼쪽')], ['right', t('Right side', '오른쪽')]], 'auto', { 'aria-label': t('Side to measure', '측정할 쪽'), onchange: () => { side = sideSel.value; measure(); refreshPanel(); draw(); } });
  const tools = h('div', { class: 'row tools' }, outlineBtn, toolBtn, h('button', { onclick: () => { marks = []; draw(); refreshAngles(); } }, t('Clear marks', '표시 지우기')), sideSel);

  // ---- scan the clip ----
  const scanCanvas = h('canvas', { class: 'trace', width: 900, height: 150, role: 'img', 'aria-label': t('Joint angle through the clip', '영상 전체의 관절 각도'), onclick: e => { if (scan) goTo((e.clientX - scanCanvas.getBoundingClientRect().left) / scanCanvas.clientWidth * video.duration); } });
  const scanSel = select(Object.keys(JOINTS).map(k => [k, names()[k]]), 'knee', { 'aria-label': t('Joint', '관절'), onchange: () => drawScan() });
  const scanBtn = h('button', { onclick: runScan }, t('Scan the clip', '영상 전체 분석'));
  const lowBtn = h('button', { hidden: true, onclick: () => { const m = lowest(); if (m) goTo(m.time); } });
  const scanBox = h('div', { class: 'scan', hidden: true }, h('div', { class: 'row' }, scanBtn, scanSel, lowBtn), scanCanvas);
  const lowest = () => scan?.filter(p => p.angles?.[scanSel.value] != null).reduce((a, b) => !a || b.angles[scanSel.value] < a.angles[scanSel.value] ? b : a, null);
  async function runScan() {
    if (!video || !detect || busy) return;
    video.pause(); busy = true; scanBtn.disabled = true;
    const mine = clip, v = video, home = v.currentTime, out = [];
    // One side for the whole clip, chosen by the frames together, so the line can't jump between legs.
    const seen = [];
    for (let i = 0; i < SCAN && mine === clip && !dead; i++) {
      const time = v.duration * i / SCAN;
      await seekTo(v, time);
      if (mine !== clip || dead) break;
      grab(); track(); seen.push({ time, points }); say(t(`Scanning ${Math.round((i + 1) / SCAN * 100)}%`, `분석 중 ${Math.round((i + 1) / SCAN * 100)}%`));
      draw(); await new Promise(r => setTimeout(r));
    }
    busy = false; scanBtn.disabled = false;
    if (mine !== clip || dead) return;
    const votes = seen.filter(p => p.points).map(p => nearSide(p.points));
    const s = side !== 'auto' ? side : votes.filter(x => x === 'left').length * 2 >= votes.length ? 'left' : 'right';
    if (side === 'auto' && votes.length) clipSide = s;
    for (const p of seen) out.push({ time: p.time, angles: p.points && bodyAngles(p.points, s) });
    scan = out;
    await goTo(lowest()?.time ?? home);
  }
  function drawScan() {
    const g = scanCanvas.getContext('2d'), W = scanCanvas.width, H = scanCanvas.height, css = getComputedStyle(document.documentElement);
    scanCanvas.hidden = !scan; const low = lowest(); lowBtn.hidden = !low;
    if (!scan) return;
    const k = scanSel.value;
    if (low) lowBtn.textContent = t(`Go to smallest angle (${low.angles[k]}°)`, `최소 각도로 이동 (${low.angles[k]}°)`);
    const y = a => 14 + (180 - a) / 180 * (H - 28), x = s => s / video.duration * W;
    g.clearRect(0, 0, W, H); g.lineWidth = 1; g.strokeStyle = css.getPropertyValue('--line'); g.fillStyle = css.getPropertyValue('--muted'); g.font = '18px system-ui';
    for (const a of [0, 90, 180]) { g.beginPath(); g.moveTo(0, y(a)); g.lineTo(W, y(a)); g.stroke(); g.fillText(a + '°', 4, y(a) + (a === 180 ? 18 : -5)); }
    g.strokeStyle = css.getPropertyValue('--accent'); g.lineWidth = 4; g.lineJoin = 'round'; g.beginPath();
    let pen = false; // gaps stay gaps where the joint was not visible
    for (const p of scan) { const a = p.angles?.[k]; if (a == null) { pen = false; continue; } pen ? g.lineTo(x(p.time), y(a)) : g.moveTo(x(p.time), y(a)); pen = true; }
    g.stroke();
    g.strokeStyle = css.getPropertyValue('--ink'); g.lineWidth = 2; g.beginPath(); g.moveTo(x(video.currentTime), 0); g.lineTo(x(video.currentTime), H); g.stroke();
  }

  // ---- the coach's side ----
  const ex = exerciseInput('Squat', { onchange: () => refreshPanel() });
  const phase = select(phases(), 'bottom', { onchange: () => refreshPanel() });
  const who = suggestInput(state.clients.map(c => c.name), { value: client(clientId)?.name || '' });
  const cue = h('textarea', { rows: 3, placeholder: t('Push the knees out over the toes', '무릎을 발끝 방향으로 밀어 주세요') });
  const verdict = v => h('label', { class: 'radio' }, h('input', { type: 'radio', name: 'verdict', value: v }), v === 'good' ? t('Looks good', '좋아요') : t('Needs work', '교정 필요'));
  const good = verdict('good'), fix = verdict('fix');
  const table = h('table', { class: 'angles' }), advice = h('div', { class: 'advice' });
  const context = () => ({ exercise: exerciseKey(ex.input.value), phase: phase.value });
  let ranges = {};
  function refreshAngles() {
    const n = names();
    table.replaceChildren(h('thead', {}, h('tr', {}, h('th', {}, t('Joint', '관절')), h('th', {}, t('Now', '현재')), h('th', {}, t('Your good reps', '좋은 자세 범위')))),
      h('tbody', {}, ANGLE_KEYS.map(k => {
        const r = ranges[k], a = angles?.[k], off = r && a != null ? (a < r[0] - 3 ? a - r[0] : a > r[1] + 3 ? a - r[1] : 0) : 0;
        return h('tr', {}, h('td', {}, n[k]), h('td', { class: 'num' }, a == null ? '–' : a + '°'),
          h('td', { class: 'num' }, r ? `${r[0]}–${r[1]}°` : '–', off ? h('span', { class: 'chip warn' }, `${off > 0 ? '+' : ''}${off}°`) : ''));
      }), marks.filter(m => m[2]).map((m, i) => h('tr', { class: 'mine' }, h('td', {}, t(`Your mark ${i + 1}`, `직접 표시 ${i + 1}`)), h('td', { class: 'num' }, Math.round(angleAt(...m)) + '°'), h('td')))));
  }
  function refreshPanel() {
    if (dead) return;
    ranges = goodRanges(state.reviews, context()); refreshAngles();
    suggestion = suggest(state.reviews, { ...context(), angles });
    const s = suggestion, box = [h('h3', {}, t('From your past reviews', '지난 리뷰 기반 제안'))];
    if (s.status === 'none') box.push(h('p', {}, t('Pause on a frame where the body is tracked.', '자세가 인식된 장면에서 멈춰 주세요.')));
    if (s.status === 'few') box.push(h('p', {}, t(`Review ${MIN_EXAMPLES - s.have} more frames of this exercise and position to start getting suggestions.`, `이 운동과 자세를 ${MIN_EXAMPLES - s.have}개 더 리뷰하면 제안이 시작됩니다.`)));
    if (s.status === 'unfamiliar') box.push(h('p', {}, t(`Nothing like this among your ${s.have} reviews, so there is no suggestion. Your review will teach it.`, `리뷰 ${s.have}개 중 비슷한 자세가 없어 제안하지 않아요. 이번 리뷰로 학습합니다.`)));
    if (s.status === 'ok') box.push(
      h('p', { class: 'big' }, s.verdict === 'good' ? t('Looks good', '좋아요') : t('Needs work', '교정 필요'), s.cue && ': ' + s.cue),
      h('p', {}, t(`${s.agree} of the ${s.of} most similar frames got this from you. The closest differs by about ${s.diff}° per joint.`, `가장 비슷한 ${s.of}개 중 ${s.agree}개에 이렇게 리뷰하셨어요. 가장 가까운 자세와 관절당 약 ${s.diff}° 차이입니다.`)),
      h('div', { class: 'row' },
        h('button', { onclick: () => { (s.verdict === 'good' ? good : fix).firstChild.checked = true; cue.value = s.cue; } }, t('Use this', '사용하기')),
        h('button', { onclick: async () => { state.reviews.filter(r => s.basis.includes(r.id)).forEach(r => { r.rejected = (r.rejected || 0) + 1; }); await save(); refreshPanel(); toast(t('Noted. Those reviews now count for less.', '반영했어요. 해당 리뷰의 비중을 낮췄습니다.')); } }, t('Not right', '맞지 않아요'))));
    advice.replaceChildren(...box);
  }

  const chosenVerdict = () => form.querySelector('[name=verdict]:checked')?.value;
  /** The marked frame, optionally with the cue written underneath. */
  function picture(caption) {
    const k = Math.min(1, 900 / Math.max(frame.width, frame.height)), W = Math.round(frame.width * k), H = Math.round(frame.height * k);
    const c = document.createElement('canvas'), g = c.getContext('2d'), size = Math.max(18, W / 26), font = `${size}px "IBM Plex Sans KR", system-ui, sans-serif`;
    g.font = font;
    const lines = [];
    for (const para of caption.split('\n')) { let l = ''; for (const ch of para) { if (g.measureText(l + ch).width > W - size * 2) { const cut = l.lastIndexOf(' ') > l.length / 2 ? l.lastIndexOf(' ') : l.length; lines.push(l.slice(0, cut)); l = l.slice(cut).trimStart(); } l += ch; } if (l) lines.push(l); }
    c.width = W; c.height = H + (lines.length ? size * (1.45 * lines.length + 1.4) : 0);
    g.fillStyle = '#12161d'; g.fillRect(0, 0, c.width, c.height); draw(); g.drawImage(stage, 0, 0, W, H);
    g.font = font; g.fillStyle = '#fff'; g.textBaseline = 'top'; lines.forEach((l, i) => g.fillText(l, size, H + size * (.8 + i * 1.45)));
    return c;
  }
  async function share() {
    if (!frame.width) return;
    const blob = await new Promise(r => picture(cue.value.trim()).toBlob(r, 'image/jpeg', .88));
    const file = new File([blob], 'feedback.jpg', { type: 'image/jpeg' });
    if (navigator.canShare?.({ files: [file] })) { try { await navigator.share({ files: [file] }); } catch (e) { if (e.name !== 'AbortError') download(blob, file.name); } }
    else download(blob, file.name);
  }
  const form = h('form', { class: 'reviewform', onsubmit: async e => {
    e.preventDefault();
    const v = chosenVerdict();
    if (!who.input.value.trim()) { who.input.focus(); return toast(t('Choose a client', '회원을 선택하세요')); }
    if (!ex.input.value.trim()) { ex.input.focus(); return toast(t('Name the exercise', '운동을 입력하세요')); }
    if (!v) return toast(t('Choose “Looks good” or “Needs work”', '“좋아요” 또는 “교정 필요”를 선택하세요'));
    if (v === 'fix' && !cue.value.trim()) { cue.focus(); return toast(t('Say what to change', '무엇을 고칠지 적어 주세요')); }
    video?.pause();
    const c = ensureClient(who.input.value), id = uid();
    await putMedia(id, picture('').toDataURL('image/jpeg', .8));
    state.reviews.push({ id, clientId: c.id, ...context(), date: today(), at: Date.now(), verdict: v, cue: cue.value.trim(), angles, manual: marks.filter(m => m[2]).map(m => Math.round(angleAt(...m))) });
    await save();
    form.querySelectorAll('[name=verdict]').forEach(x => { x.checked = false; }); cue.value = ''; refreshPanel();
    toast(angles ? t(`Saved to ${c.name}. Future suggestions will use it.`, `${c.name} 회원에 저장했어요. 다음 제안에 반영됩니다.`) : t(`Saved to ${c.name}`, `${c.name} 회원에 저장했어요`));
  } },
    h('div', { class: 'grid2' }, field(t('Exercise', '운동'), ex.node), field(t('Position', '자세 시점'), phase)),
    table, advice, h('h3', {}, t('Your review', '코치 리뷰')),
    field(t('Client', '회원'), who.node), h('div', { class: 'row', role: 'radiogroup', 'aria-label': t('Your review', '코치 리뷰') }, good, fix), field(t('What to tell them', '전달할 내용'), cue),
    h('div', { class: 'row end' }, h('button', { type: 'button', onclick: share }, t('Share picture', '사진 공유')), h('button', { class: 'primary' }, t('Save review', '리뷰 저장'))));

  const root = h('div', { class: 'video' },
    h('div', {}, h('div', { class: 'stagebox' }, h('div', { class: 'intro' }, h('p', {}, t('Film from the side, with the whole body in view. The video stays on this device.', '옆에서 전신이 보이게 촬영하세요. 영상은 이 기기를 벗어나지 않습니다.'))), stage), status, transport, tools, scanBox), form);
  refreshPanel();
  return [[
    h('div', { class: 'bar' }, h('h1', {}, t('Movement review', '자세 분석')), h('div', { class: 'row' },
      h('label', { class: 'btn primary' }, t('Choose video or photo', '영상/사진 선택'), pickFile), h('label', { class: 'btn' }, t('Film now', '바로 촬영'), film))),
    root,
  ], () => { dead = true; clip++; cancelAnimationFrame(raf); video?.pause(); if (url) URL.revokeObjectURL(url); }];
}
