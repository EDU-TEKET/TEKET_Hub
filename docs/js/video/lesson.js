// หน้าเรียนวิดีโอของนักเรียน (ดัดจากต้นแบบ): ดูต่อเนื่อง กรอข้ามไม่ได้ คำถามเด้ง นาทีทอง สรุปผล
// ฐานข้อมูลเป็นคนนับเวลาและให้คะแนนเสมอ หน้านี้แค่แสดงผลและบังคับตำแหน่งวิดีโอ
import { fmtTime } from './guard.js';
import { createFlow, reconcileAnswer, recheck, RECHECK_MS, HB_FAIL_PAUSE } from './flow.js';
import { createGoldenUi } from './golden-sheet.js';
import { playHint } from './golden.js';

const NET_MSG = 'เชื่อมต่อไม่ได้ ตรวจอินเทอร์เน็ตแล้วลองใหม่อีกครั้ง';
const HB_PAUSE_MSG = 'เชื่อมต่อไม่ได้ จึงหยุดวิดีโอไว้ก่อน (ระบบยังไม่นับเวลาที่ดู) กดเล่นต่อเมื่ออินเทอร์เน็ตกลับมา';
const IDLE_NOTE = 'ดูต่อเนื่องจนจบ เลื่อนย้อนกลับได้เฉพาะส่วนที่ดูแล้ว';
const SAVING = 'กำลังบันทึกเวลาที่ดู…';
const behindMsg = (sec) => `ระบบบันทึกเวลาที่ดูได้ถึง ${fmtTime(sec)} กดเล่นเพื่อดูต่อจากตรงนั้น`;
// ข้อผิดพลาดที่ทำให้อยู่หน้านี้ต่อไม่ได้
const STOP = new Set(['expired', 'closed', 'gone']);
const NUM_RE = /^[+\-−]?(\d+\.?\d*|\.\d+)([eE][+-]?\d{1,3})?$/;
const TYPE_LABEL = { mc: 'เลือกตอบ', tf: 'ถูก / ผิด', short: 'ตอบสั้น', num: 'ตัวเลข' };

const PLAY = '<svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13l11-6.5z" fill="currentColor"/></svg>';
const PAUSE = '<svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true"><rect x="6.5" y="5" width="4" height="14" rx="1.5" fill="currentColor"/><rect x="13.5" y="5" width="4" height="14" rx="1.5" fill="currentColor"/></svg>';

/** h('div', { class, text, attrs, on }, ...children): ข้อความใส่ผ่าน textContent เสมอ */
function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  if (props.class) el.className = props.class;
  if (props.text != null) el.textContent = String(props.text);
  for (const [k, v] of Object.entries(props.attrs ?? {})) {
    if (v === false || v == null) continue;
    el.setAttribute(k, v === true ? '' : String(v));
  }
  for (const [k, fn] of Object.entries(props.on ?? {})) el.addEventListener(k, fn);
  for (const c of children.flat()) {
    if (c == null || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return el;
}

const pts = (n) => String(Math.round((Number(n) || 0) * 100) / 100);
const button = (cls, label, onClick) => h('button', { class: cls, text: label, attrs: { type: 'button' }, on: onClick ? { click: onClick } : {} });

/**
 * @param {HTMLElement} root
 * @param {{ api: {load, heartbeat, answer, goldenAnswer}, createSource: Function, data: object,
 *           loadSent: number, onBack: Function, onStop: (err) => void }} o
 * @returns {() => void} เก็บกวาด (หยุดตัวจับเวลาและเครื่องเล่น)
 */
const FS_ON = '<svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const FS_OFF = '<svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>';

export function mount(root, { api, createSource, data, loadSent, onBack, onStop }) {
  let teardown = () => {};
  let destroyed = false;

  // เต็มจอ: ใช้ Fullscreen API ถ้ามี (คอม/แอนดรอยด์) และใช้ชั้นเต็มจอของหน้าเองเสมอ (ใช้ได้บน iPhone ที่ไม่มี API)
  const fsEl = () => document.fullscreenElement || document.webkitFullscreenElement;
  function setFull(on) {
    root.classList.toggle('is-full', on);
    document.body.classList.toggle('vq-fs', on);
    root.querySelectorAll('.vq-fs-btn').forEach((b) => {
      b.innerHTML = on ? FS_OFF : FS_ON;
      b.setAttribute('aria-label', on ? 'ออกจากเต็มจอ' : 'เต็มจอ');
      b.setAttribute('aria-pressed', String(on));
    });
    window.dispatchEvent(new Event('resize'));
    if (on) {
      const req = root.requestFullscreen || root.webkitRequestFullscreen;
      try { const r = req && req.call(root); if (r && r.catch) r.catch(() => {}); } catch { /* ใช้ชั้นเต็มจอของหน้าแทน */ }
      try { const o = screen.orientation; if (o && o.lock) o.lock('landscape').catch(() => {}); } catch { /* ไม่รองรับ */ }
    } else {
      try { if (fsEl()) (document.exitFullscreen || document.webkitExitFullscreen).call(document); } catch { /* ออกไปแล้ว */ }
      try { screen.orientation && screen.orientation.unlock && screen.orientation.unlock(); } catch { /* ไม่รองรับ */ }
    }
  }
  const onFsChange = () => { if (!fsEl() && root.classList.contains('is-full')) setFull(false); };
  document.addEventListener('fullscreenchange', onFsChange);
  document.addEventListener('webkitfullscreenchange', onFsChange);

  function show(...nodes) {
    teardown();
    teardown = () => {};
    if (root.classList.contains('is-full')) setFull(false);
    root.replaceChildren(...nodes);
    window.scrollTo(0, 0);
  }

  function stopWith(e) {
    if (destroyed) return;
    onStop(e);
  }

  // ------------------------------------------------------------ สรุปผล
  function done(d) {
    const qs = d.questions;
    const byId = new Map(d.answered.map((a) => [a.question_id, a]));
    const got = Number(d.score) || 0;
    const total = Number(d.points) || 0;
    const right = qs.filter((q) => byId.get(q.id)?.correct).length;
    const complete = d.progress.status === 'done';
    const gr = d.golden_result;
    show(h('div', { class: 'stack column vq-done' },
      h('div', { class: 'card center' },
        h('span', { class: `badge ${complete ? 'ok' : 'warn'}`, text: complete ? 'เรียนครบแล้ว' : 'ปิดรับแล้ว (ยังดูไม่ครบ)' }),
        h('div', { class: 'vq-score', text: total > 0 ? `${Math.round((100 * got) / total)}%` : '-' }),
        h('div', { text: `ได้ ${pts(got)} จาก ${pts(total)} คะแนน · ตอบถูก ${right} จาก ${qs.length} ข้อ` }),
        gr ? h('div', { class: 'small dim', text: `คะแนนนาทีทอง ${pts(gr.got)} จาก ${pts(gr.total)}` }) : null),
      qs.length ? h('div', { class: 'card' },
        h('h3', { text: 'ผลรายข้อ' }),
        h('ol', { class: 'vq-results' }, qs.map((q, i) => {
          const a = byId.get(q.id);
          return h('li', { class: `item ${a?.correct ? 'ok-row' : 'bad-row'}` },
            h('div', { class: 'row between' },
              h('b', { text: `${a?.correct ? '✓' : '✗'} ข้อ ${i + 1} · นาที ${fmtTime(q.at_second)}` }),
              h('span', { class: 'small', text: `${pts(a?.points)}/${pts(q.points)}` })),
            h('div', { class: 'small', text: q.text }),
            a?.reveal != null ? h('div', { class: 'small', text: `คำตอบที่ถูก: ${a.reveal}` }) : null,
            a?.explanation ? h('div', { class: 'small dim', text: a.explanation }) : null);
        }))) : null,
      h('div', { class: 'row vq-actions' },
        d.writable ? button('btn', 'ดูวิดีโออีกครั้ง', () => lesson({ ...d, golden: undefined }, performance.now())) : null,
        button('btn primary', 'กลับหน้ากิจกรรม', onBack))));
  }

  // ------------------------------------------------------------ เรียน
  function lesson(d0, sentAt) {
    const L = d0.lesson;
    const duration = Number(L.duration) || 1;
    let qs = [...d0.questions].sort((a, b) => a.at_second - b.at_second);
    const results = new Map(d0.answered.map((a) => [a.question_id, a]));
    const flow = createFlow({ questions: qs, duration, maxWatched: d0.progress.max_watched, previous: d0.answered });
    let status = d0.progress.status;
    const wasDone = status === 'done';
    let srcState = 'paused';
    let source = null;
    let sheet = null;
    let sheetFor = null;
    let alive = true;
    let finishing = false;
    let serverMax = Number(d0.progress.max_watched) || 0;
    let hbFails = 0;
    let keepNote = null;
    let goldFrom = 'paused';

    const gold = createGoldenUi({
      root, h, session: null,
      api: { goldenAnswer: (_, id, value) => api.goldenAnswer(id, value) },
      onOpen: (replacing) => {
        if (!replacing) goldFrom = srcState;
        if (source && srcState !== 'ended') source.pause();
        sheet?.setAttribute('inert', '');
      },
      onClose: () => {
        if (!alive) return;
        if (status === 'done' && !wasDone) { finish(); return; }
        if (sheet) {
          sheet.removeAttribute('inert');
          sheet.querySelector('.sheet').focus({ preventScroll: true });
        } else if (srcState === 'ended' || goldFrom === 'ended') checkEnd();
        else if (goldFrom === 'playing' && flow.canResume() && source) {
          source.play(); // ไม่มีการแตะจอ: มือถือบางเครื่องอาจไม่ยอมเล่น
          setTimeout(() => {
            if (alive && source && playHint(srcState, canPlay(), !!sheet)) setNote('กดเล่นเพื่อดูต่อ', true);
          }, 1000);
        }
        paint();
      },
      stop: (e) => STOP.has(e?.code) && (stopWith(e), true),
      poll: () => beatNow('paused'),
    });
    const canPlay = () => flow.canResume() && !gold.blocking();

    // --- ส่วนประกอบหน้า
    const videoEl = h('div', { class: 'video-el' });
    const playBtn = h('button', { class: 'round vq-play', attrs: { type: 'button', 'aria-label': 'เล่น' } });
    const timeEl = h('span', { class: 'small vq-time' });
    const fsBtn = h('button', { class: 'round vq-fs-btn', attrs: { type: 'button', 'aria-label': 'เต็มจอ', 'aria-pressed': 'false' }, on: { click: () => setFull(!root.classList.contains('is-full')) } });
    fsBtn.innerHTML = FS_ON;
    const watched = h('div', { class: 'vq-watched' });
    const head = h('div', { class: 'vq-head' });
    const makeMarks = () => qs.map((q, i) => {
      const m = h('span', { class: 'vq-mark', attrs: { title: `คำถามที่ ${i + 1} · ${fmtTime(q.at_second)}` } });
      m.style.left = `${(Math.min(q.at_second, duration) / duration) * 100}%`;
      return m;
    });
    let marks = makeMarks();
    const track = h('div', {
      class: 'vq-bar',
      attrs: { role: 'slider', tabindex: '0', 'aria-label': 'ตำแหน่งวิดีโอ (ย้อนกลับได้เฉพาะส่วนที่ดูแล้ว)', 'aria-valuemin': '0', 'aria-valuemax': String(Math.round(duration)) },
    }, watched, ...marks, head);
    const note = h('p', { class: 'small dim vq-note', text: IDLE_NOTE, attrs: { role: 'status' } });
    const pctEl = h('div', { class: 'big' });
    const pctFill = h('span');
    const subEl = h('div', { class: 'small dim' });
    const listEl = h('ol', { class: 'vq-list' });
    const vidErrText = h('p');
    const vidRetry = button('btn', 'ลองเล่นอีกครั้ง');
    const vidErr = h('div', { class: 'card vq-error', attrs: { role: 'alert', hidden: true } }, vidErrText, vidRetry);

    show(h('div', { class: 'vq-grid' },
      h('div', { class: 'stack' },
        h('div', { class: 'card vq-player' },
          h('div', { class: 'vq-video' }, videoEl),
          h('div', { class: 'vq-controls' }, playBtn, h('div', { class: 'vq-barwrap' }, track), timeEl, fsBtn),
          note),
        vidErr),
      h('div', { class: 'stack' },
        h('div', { class: 'card', attrs: { 'aria-label': 'ความคืบหน้า' } },
          h('div', { class: 'small dim', text: 'ดูแล้ว' }), pctEl,
          h('div', { class: 'vq-mini', attrs: { 'aria-hidden': 'true' } }, pctFill), subEl),
        h('div', { class: 'card' }, h('h3', { text: 'คำถามในบทเรียน' }), listEl))));

    let lastIcon = '';
    function paint() {
      const pos = source ? source.pos() : flow.maxWatched();
      const max = flow.maxWatched();
      watched.style.width = `${(max / duration) * 100}%`;
      head.style.left = `${(pos / duration) * 100}%`;
      track.setAttribute('aria-valuenow', String(Math.round(pos)));
      track.setAttribute('aria-valuetext', `${fmtTime(pos)} จาก ${fmtTime(duration)}`);
      timeEl.textContent = `${fmtTime(pos)} / ${fmtTime(duration)}`;
      const saved = Math.max(0, Math.min(serverMax, duration)); // ตัวเลขที่ฐานข้อมูลนับไว้
      const pct = Math.min(100, Math.floor((saved / duration) * 100 + 1e-9));
      pctEl.textContent = `${pct}%`;
      pctFill.style.width = `${pct}%`;
      subEl.textContent = `บันทึกแล้ว ${fmtTime(saved)} จาก ${fmtTime(duration)} · ตอบแล้ว ${qs.filter((q) => flow.isDone(q.id)).length} จาก ${qs.length} ข้อ`;
      const playing = srcState === 'playing';
      const name = playing ? PAUSE : PLAY;
      if (name !== lastIcon) {
        playBtn.innerHTML = name; // ไอคอนคงที่ ไม่มีข้อมูลผู้ใช้
        playBtn.setAttribute('aria-label', playing ? 'หยุด' : 'เล่น');
        lastIcon = name;
      }
      marks.forEach((m, i) => m.classList.toggle('done', !!qs[i] && flow.isDone(qs[i].id)));
    }

    function setNote(text, keep = false) {
      note.textContent = text;
      keepNote = keep ? text : null;
    }

    let listKey = '';
    function paintList(force = false) {
      const open = flow.openQuestion();
      const max = flow.maxWatched();
      const key = qs.map((q) => `${q.at_second <= max + 0.01 ? 1 : 0}${flow.isDone(q.id) ? 1 : 0}${results.get(q.id)?.correct ? 1 : 0}`).join('') + (open ? open.id : '');
      if (!force && key === listKey) return;
      listKey = key;
      listEl.replaceChildren(...qs.map((q, i) => {
        const r = results.get(q.id);
        const reached = q.at_second <= max + 0.01;
        const isOpen = open?.id === q.id;
        const isDone = flow.isDone(q.id);
        const state = isDone ? (r?.correct ? '✓' : '✗') : isOpen ? 'ตอนนี้' : reached ? '' : 'ยังไม่ถึง';
        const b = h('button', {
          class: `vq-q ${isDone ? (r?.correct ? 'ok-row' : 'bad-row') : isOpen ? 'now' : ''}`,
          attrs: { type: 'button', disabled: !reached },
          on: {
            click: () => {
              if (isOpen) openSheet(q);
              else if (reached && source && canPlay()) source.seek(Math.max(0, q.at_second - 2));
            },
          },
        },
        h('span', { class: 'grow', text: `ข้อ ${i + 1} · ${TYPE_LABEL[q.type] ?? ''} · ${fmtTime(q.at_second)}` }),
        h('span', { class: 'small', text: state }));
        return h('li', {}, b);
      }));
    }

    // --- ข้อมูลจากฐานข้อมูล
    function applyServer(m, at, sent) {
      const v = Number(m);
      if (!Number.isFinite(v)) return;
      serverMax = v;
      const before = flow.openQuestion();
      const act = flow.server(v, at, sent);
      if (before && !flow.openQuestion() && sheetFor === before) closeSheet();
      if (act.type === 'seek') {
        if (source) { source.pause(); source.seek(act.to); }
        setNote(behindMsg(v), true);
      }
    }

    function refreshFrom(d, at, sent) {
      for (const a of d.answered ?? []) results.set(a.question_id, a);
      const sig = (list) => JSON.stringify(list.map((q) => [q.id, q.at_second, q.type, q.text, q.options ?? null, q.points, q.secs ?? null]));
      const next = [...(d.questions ?? [])].sort((a, b) => a.at_second - b.at_second);
      if (sig(next) !== sig(qs)) {
        qs = next;
        const r = flow.setQuestions(qs);
        marks.forEach((m) => m.remove());
        marks = makeMarks();
        head.before(...marks);
        if (r.closedOpen) { closeSheet(); setNote('ครูแก้ไขคำถาม ข้อที่เปิดอยู่ถูกลบแล้ว ดูต่อได้เลย', true); }
      }
      flow.sync(d.answered);
      applyServer(d.progress?.max_watched, at);
      gold.server(d.golden, sent);
      paintList(true);
      paint();
    }

    // คลิปจบแต่ยังไม่ครบ: โหลดใหม่ เปิดข้อที่ค้าง หรือบอกให้ดูส่วนที่ระบบยังไม่ได้นับ
    let checkingEnd = false;
    async function checkEnd() {
      if (!alive || checkingEnd || finishing || sheet || !canPlay()) return;
      checkingEnd = true;
      try {
        const at = source ? source.pos() : flow.maxWatched();
        const sent = gold.now();
        const d = await api.load();
        if (!alive) return;
        if (d.retake) { showRetake(); return; }
        refreshFrom(d, at, sent);
        if (gold.blocking()) return;
        if (d.progress.status === 'done') { if (!wasDone) finish(); return; }
        const a = flow.atEnd();
        if (a.type === 'question' && !keepNote) openSheet(a.question);
        else if (Number(d.progress.max_watched) < duration - 3 && source) {
          source.seek(Number(d.progress.max_watched));
          setNote(behindMsg(d.progress.max_watched), true);
        }
      } catch (e) {
        if (!alive) return;
        if (STOP.has(e?.code)) stopWith(e);
        else note.textContent = NET_MSG;
      } finally {
        checkingEnd = false;
      }
    }

    // --- สัญญาณทุก 10 วินาที (ทีละครั้ง)
    let hbPromise = null;
    async function beat(state) {
      const st = state ?? (canPlay() ? srcState : 'paused');
      const at = source.pos();
      const sent = gold.now();
      try {
        const r = await api.heartbeat(at, st);
        if (!alive) return;
        if (r.status === 'retake') { showRetake(); return; }
        status = r.status;
        hbFails = 0;
        if (note.textContent === NET_MSG || keepNote === HB_PAUSE_MSG) setNote(IDLE_NOTE);
        applyServer(r.max_watched, at, st);
        gold.server(r.golden, sent);
        paint();
        paintList();
        if (status === 'done' && !wasDone) finish();
        else if (srcState === 'ended' && status !== 'done') checkEnd();
      } catch (e) {
        if (!alive) return;
        if (STOP.has(e?.code)) { stopWith(e); return; }
        hbFails += 1;
        if (hbFails >= HB_FAIL_PAUSE && source && srcState === 'playing') {
          source.pause();
          setNote(HB_PAUSE_MSG, true);
        } else if (keepNote !== HB_PAUSE_MSG) {
          note.textContent = NET_MSG;
        }
      }
    }
    function heartbeat(state) {
      if (!alive || !source) return Promise.resolve();
      if (hbPromise) return hbPromise;
      hbPromise = beat(state).finally(() => { hbPromise = null; });
      return hbPromise;
    }
    async function beatNow(state) {
      while (hbPromise) await hbPromise;
      return heartbeat(state);
    }

    function finish() {
      if (!alive || finishing || gold.blocking()) return; // ปิดแผ่นนาทีทองแล้วจะเรียกอีกที
      finishing = true;
      const sent = gold.now();
      api.load()
        .then((d) => {
          if (!alive) return;
          if (d.golden) {
            gold.server(d.golden, sent);
            if (gold.blocking()) { finishing = false; return; }
          }
          done(d);
        })
        .catch((e) => {
          if (!alive) return;
          if (STOP.has(e?.code)) stopWith(e);
          else { finishing = false; note.textContent = NET_MSG; } // สัญญาณครั้งหน้าจะลองใหม่
        });
    }

    // เตือนเมื่อนักเรียนพยายามกรอ/ข้ามวิดีโอ (หยุดวิดีโอไว้ก่อน กด "เข้าใจแล้ว" จึงดูต่อ)
    let skipWarn = null;
    function warnSkip() {
      if (skipWarn || !alive) return;
      if (source && srcState === 'playing') source.pause();
      const ok = button('btn primary', 'เข้าใจแล้ว', () => {
        skipWarn?.remove();
        skipWarn = null;
        if (alive && source && !sheet && flow.canResume() && !gold.blocking()) source.play();
      });
      skipWarn = h('div', { class: 'sheet-scrim skip-warn' },
        h('section', { class: 'sheet', attrs: { role: 'alertdialog', 'aria-modal': 'true', 'aria-label': 'ห้ามกรอหรือข้ามวิดีโอ', tabindex: '-1' } },
          h('h3', { text: '⚠️ กรอหรือข้ามวิดีโอไม่ได้' }),
          h('p', { text: 'ต้องดูต่อเนื่องจนจบ ระบบนับเวลาที่ดูจริงเท่านั้น ย้อนกลับไปดูซ้ำได้เฉพาะส่วนที่ดูแล้ว ถ้ากรอไปข้างหน้าระบบจะพาย้อนกลับมาที่เดิม' }),
          ok));
      root.append(skipWarn);
      ok.focus();
    }

    // ตอบถูกไม่ถึง 50%: ต้องดูใหม่ตั้งแต่ต้น (ฐานข้อมูลเริ่มรอบใหม่ให้แล้ว กรอข้ามไม่ได้)
    function showRetake() {
      const go = button('btn primary', 'เริ่มดูใหม่ตั้งแต่ต้น', async () => {
        go.disabled = true;
        try {
          const d = await api.load();
          if (destroyed) return;
          lesson(d, performance.now());
        } catch (e) {
          go.disabled = false;
          if (STOP.has(e?.code)) stopWith(e);
        }
      });
      show(h('div', { class: 'stack column vq-done' },
        h('div', { class: 'card center stack' },
          h('span', { class: 'badge warn', text: 'ยังไม่ผ่าน' }),
          h('h3', { text: 'ต้องดูวิดีโอใหม่ตั้งแต่ต้น' }),
          h('p', { text: 'เพราะตอบถูกไม่ถึง 50% ของคำถามทั้งหมด หรือไม่ตอบภายในเวลาที่กำหนด กรอหรือข้ามไม่ได้ และต้องตอบคำถามใหม่ทุกข้อ (ตอบได้ข้อละครั้ง)' }),
          go),
        h('div', { class: 'row vq-actions' }, button('btn', 'กลับหน้ากิจกรรม', onBack))));
    }

    // --- แผ่นคำถาม (ตอบให้จบก่อนจึงเล่นต่อได้ ตอบได้ครั้งเดียว มีเวลาจำกัด)
    function openSheet(q) {
      closeSheet();
      sheetFor = q;
      const i = qs.indexOf(q);
      const secs = Number(q.secs) || 90;
      const fb = h('p', { class: 'sheet-feedback', attrs: { role: 'status' } });
      const tries = h('p', { class: 'small dim', text: 'ตอบได้ครั้งเดียว · ตอบผิดหรือหมดเวลา = 0 คะแนน' });
      const clock = h('span', { class: 'badge warn sheet-clock', attrs: { role: 'timer' }, text: `เหลือ ${fmtTime(secs)}` });
      const answers = h('div', { class: 'answers busy' });   // รอฐานข้อมูลเริ่มจับเวลาก่อน
      const after = h('div', { class: 'stack', attrs: { hidden: true } });
      let sending = false;
      let ended = false;
      let deadline = null;
      let tick = null;
      let retakeNext = false;

      const stopClock = () => { clearInterval(tick); tick = null; };
      const lockInputs = () => { answers.classList.add('busy'); answers.querySelectorAll('button,input').forEach((e) => { e.disabled = true; }); };

      function showFinished(r, timedOut = false) {
        ended = true;
        stopClock();
        clock.hidden = true;
        answers.hidden = true;
        tries.hidden = true;
        if (r.status === 'retake') retakeNext = true;
        fb.textContent = r.correct
          ? `ถูกต้อง ได้ ${pts(r.points)} จาก ${pts(q.points)} คะแนน`
          : (timedOut || r.timeout) ? 'หมดเวลา ข้อนี้ได้ 0 คะแนน' : 'ตอบผิด ข้อนี้ได้ 0 คะแนน (ตอบได้ครั้งเดียว)';
        fb.className = `sheet-feedback ${r.correct ? 'good' : 'bad'}`;
        const cont = button('btn primary', 'ดูต่อ', () => {
          closeSheet();
          if (retakeNext) { showRetake(); return; }
          if (srcState === 'ended') checkEnd();
          else if (source) source.play();
        });
        after.replaceChildren(...[
          r.correct && r.explanation ? h('p', { class: 'item', text: r.explanation }) : null,
          retakeNext ? h('p', { class: 'item warn', text: (timedOut || r.timeout) ? 'ไม่ตอบทันเวลา ต้องดูวิดีโอใหม่ตั้งแต่ต้น' : 'ตอบครบแล้ว แต่ถูกไม่ถึง 50% ต้องดูใหม่ตั้งแต่ต้น' }) : null,
          cont,
        ].filter(Boolean));
        after.hidden = false;
        cont.focus();
        paintList();
        paint();
      }

      // คำตอบส่งไปแล้วแต่ไม่ได้ผลกลับมา (หรือหมดเวลา): ถามฐานข้อมูลก่อน ห้ามส่งซ้ำเอง
      async function reconcile(timedOut = false, checks = 0) {
        fb.textContent = 'กำลังตรวจสอบคำตอบกับระบบ…';
        fb.className = 'sheet-feedback';
        let d;
        let sent = 0;
        try {
          if (checks > 0) await new Promise((r) => setTimeout(r, RECHECK_MS));
          if (!alive) return;
          sent = gold.now();
          d = await api.load();
        } catch (e) {
          if (!alive) return;
          if (STOP.has(e?.code)) { stopWith(e); return; }
          answers.hidden = true;
          fb.textContent = 'เชื่อมต่อไม่ได้ ยังไม่ทราบว่าคำตอบถึงระบบหรือไม่';
          fb.className = 'sheet-feedback warn';
          const again = button('btn primary', 'ตรวจสอบอีกครั้ง', async () => {
            again.disabled = true;
            await reconcile(timedOut);
          });
          after.replaceChildren(again);
          after.hidden = false;
          return;
        }
        if (!alive) return;
        if (d.retake) { showRetake(); return; }
        refreshFrom(d, source ? source.pos() : q.at_second, sent);
        if (!sheet || sheetFor !== q) return;
        const rc = reconcileAnswer(d.answered, q.id, 0);
        if (rc.kind === 'finished') { showFinished(rc.result, timedOut); return; }
        if (timedOut) {   // เวลาหมดแล้วแต่ฐานข้อมูลยังไม่นับ (ช่วงผ่อนผัน 3 วินาที): ถามซ้ำ
          if (checks < 4) { await reconcile(true, checks + 1); return; }
        }
        after.hidden = true;
        after.replaceChildren();
        if (recheck(rc, checks + 1)) { await reconcile(false, checks + 1); return; }
        answers.hidden = false;
        fb.textContent = 'คำตอบยังไม่ถึงระบบ ตอบใหม่ได้';
        fb.className = 'sheet-feedback warn';
        answers.classList.remove('busy');
        answers.querySelectorAll('button,input').forEach((e) => { e.disabled = false; });
      }

      function paintClock() {
        const s = Math.max(0, Math.ceil((deadline - performance.now()) / 1000));
        clock.textContent = `เหลือ ${fmtTime(s)}`;
        clock.classList.toggle('danger', s <= 10);
        if (s <= 0 && !ended) timeUp();
      }
      function startClock(left) {
        deadline = performance.now() + Math.max(0, Number(left) || 0) * 1000;
        stopClock();
        tick = setInterval(() => {
          if (!alive || sheetFor !== q || ended) { stopClock(); return; }
          paintClock();
        }, 250);
        paintClock();
      }
      // หมดเวลา: ฐานข้อมูลนับผิดให้เองหลังช่วงผ่อนผันเน็ตไม่กี่วินาที แล้วหน้านี้ถามผลกลับมา
      async function timeUp() {
        stopClock();
        ended = true;
        lockInputs();
        fb.textContent = 'หมดเวลาแล้ว กำลังบันทึก…';
        fb.className = 'sheet-feedback warn';
        await new Promise((r) => setTimeout(r, 3500));
        if (!alive || sheetFor !== q) return;
        if (sending) return;
        await reconcile(true);
      }

      async function submit(value, chosen) {
        if (sending || ended) return;
        sending = true;
        answers.classList.add('busy');
        fb.textContent = 'กำลังตรวจคำตอบ…';
        fb.className = 'sheet-feedback';
        try {
          let r;
          try {
            r = await api.answer(q.id, value);
          } catch (e) {
            if (!alive) return;
            if (STOP.has(e?.code)) { stopWith(e); return; }
            if (e?.code !== 'bad') { await reconcile(); return; }
            // ฐานข้อมูลอาจยังไม่เห็นว่าดูถึงวินาทีนี้: แจ้งตำแหน่งแล้วลองอีกครั้งเดียว
            await beatNow('playing');
            if (!alive) return;
            try {
              r = await api.answer(q.id, value);
            } catch (e2) {
              if (!alive) return;
              if (STOP.has(e2?.code)) { stopWith(e2); return; }
              await reconcile();
              return;
            }
          }
          if (!alive) return;
          results.set(q.id, { question_id: q.id, correct: r.correct, attempt: r.attempt, points: r.points, reveal: r.reveal });
          flow.answered(q.id, r);
          if (r.status && r.status !== 'retake') status = r.status;
          showFinished(r);
        } finally {
          sending = false;
          if (!ended) answers.classList.remove('busy');
        }
      }

      if (q.type === 'mc' || q.type === 'tf') {
        const opts = q.type === 'mc' ? (q.options ?? []).map((t, k) => [t, k]) : [['ถูก', true], ['ผิด', false]];
        const letters = 'กขคงจฉ';
        for (const [t, v] of opts) {
          const b = h('button', { class: 'opt', attrs: { type: 'button' } },
            q.type === 'mc' ? h('span', { class: 'opt-key', text: letters[v] ?? '' }) : null,
            h('span', { class: 'opt-text', text: t }));
          b.addEventListener('click', () => submit(v, b));
          answers.append(b);
        }
      } else {
        const inp = h('input', { attrs: { type: 'text', autocomplete: 'off', placeholder: q.type === 'num' ? 'พิมพ์ตัวเลข' : 'พิมพ์คำตอบ', 'aria-label': 'คำตอบ', maxlength: '200', ...(q.type === 'num' ? { inputmode: 'decimal' } : {}) } });
        const form = h('form', { class: 'short-form' }, inp, h('button', { class: 'btn primary', text: 'ส่งคำตอบ', attrs: { type: 'submit' } }));
        form.addEventListener('submit', async (ev) => {
          ev.preventDefault();
          if (!inp.value.trim()) {
            fb.textContent = 'พิมพ์คำตอบก่อนส่ง';
            fb.className = 'sheet-feedback warn';
            return;
          }
          if (q.type === 'num' && !NUM_RE.test(inp.value.trim().replace(/[๐-๙]/g, c => String(c.charCodeAt(0) - 0xE50)))) {
            fb.textContent = 'พิมพ์เป็นตัวเลข ใช้จุดเป็นทศนิยม (เช่น 9.8)';
            fb.className = 'sheet-feedback warn';
            return;
          }
          await submit(inp.value, null);
        });
        answers.append(form);
      }

      sheet = h('div', { class: 'sheet-scrim' },
        h('section', { class: 'sheet', attrs: { role: 'dialog', 'aria-modal': 'true', 'aria-label': `คำถามที่ ${i + 1}`, tabindex: '-1' } },
          h('div', { class: 'row between' },
            h('span', { class: 'badge', text: `คำถามที่ ${i + 1} จาก ${qs.length}` }),
            h('span', { class: 'small dim', text: `นาที ${fmtTime(q.at_second)} · ${pts(q.points)} คะแนน` })),
          h('div', { class: 'row between' }, tries, clock),
          h('h3', { class: 'sheet-q', text: q.text }),
          answers, fb, after));
      root.append(sheet);
      document.body.classList.add('sheet-open');
      if (gold.blocking()) sheet.setAttribute('inert', '');
      else sheet.querySelector('.sheet').focus({ preventScroll: true });

      // ฐานข้อมูลเริ่มจับเวลา (เปิดซ้ำ / โหลดหน้าใหม่ เวลาไม่เริ่มนับใหม่)
      const begin = async (tries0 = 0) => {
        try {
          const o = await api.open(q.id);
          if (!alive || sheetFor !== q) return;
          if (o.answered) { await reconcile(); return; }
          answers.classList.remove('busy');
          startClock(o.secs_left);
        } catch (e) {
          if (!alive || sheetFor !== q) return;
          if (STOP.has(e?.code)) { stopWith(e); return; }
          if (tries0 < 2) { setTimeout(() => begin(tries0 + 1), 1500); return; }
          fb.textContent = 'เชื่อมต่อไม่ได้ เปิดข้อคำถามไม่สำเร็จ';
          fb.className = 'sheet-feedback warn';
          const again = button('btn primary', 'ลองอีกครั้ง', () => { again.remove(); fb.textContent = ''; begin(); });
          after.replaceChildren(again);
          after.hidden = false;
        }
      };
      begin();
    }

    function closeSheet() {
      sheet?.remove();
      sheet = null;
      sheetFor = null;
      if (!root.querySelector('.sheet-scrim')) document.body.classList.remove('sheet-open');
    }

    // --- เหตุการณ์จากเครื่องเล่น
    function onState(s) {
      const before = srcState;
      srcState = s;
      const act = flow.onState(s);
      if ((act.type === 'pause' || (s === 'playing' && gold.blocking())) && source) source.pause();
      if (s === 'ended') beatNow('ended');
      // หยุดกลางคัน: ส่งเวลาที่ดูไปแล้วทันที ไม่งั้นช่วงนี้จะหายจากการนับ
      else if (before === 'playing' && s !== 'playing' && !flow.openQuestion() && !finishing) beatNow('playing');
      if (s === 'playing') keepNote = null;
      if (s === 'ad') note.textContent = 'กำลังเล่นโฆษณา ช่วงนี้ไม่นับเวลาและไม่มีคำถาม';
      else if (s === 'ended' && status !== 'done') note.textContent = 'ดูจบแล้ว กำลังบันทึกผล…';
      else if (keepNote) note.textContent = keepNote;
      else if (note.textContent !== NET_MSG) note.textContent = IDLE_NOTE;
      paint();
    }

    function onTime(pos) {
      if (!source) return;
      const act = flow.onTime(pos);
      if (act.type === 'seek') { source.seek(act.to); warnSkip(); return; }
      if (act.type === 'question') {
        source.pause();
        const q = act.question;
        note.textContent = SAVING;
        beatNow('playing').then(() => {
          if (!alive || flow.openQuestion() !== q || sheetFor === q) return;
          if (note.textContent === SAVING) note.textContent = IDLE_NOTE;
          openSheet(q);
        });
      }
      paint();
      paintList();
    }

    playBtn.addEventListener('click', () => {
      if (!source) return;
      if (gold.blocking()) { gold.focus(); return; }
      if (!flow.canResume()) { openSheet(flow.openQuestion()); return; }
      if (srcState === 'playing') source.pause();
      else source.play();
    });
    track.addEventListener('click', (ev) => {
      if (!source || !canPlay()) return;
      const r = track.getBoundingClientRect();
      const x = Math.min(Math.max(0, ev.clientX - r.left), r.width);
      const want = (x / r.width) * duration;
      source.seek(Math.min(want, flow.maxWatched()));
      if (want > flow.maxWatched() + 1.5) warnSkip();
    });
    track.addEventListener('keydown', (ev) => {
      if (!source || !canPlay()) return;
      if (ev.key === 'ArrowLeft') source.seek(Math.max(0, source.pos() - 5));
      else if (ev.key === 'ArrowRight') { if (source.pos() + 5 > flow.maxWatched() + 1.5) warnSkip(); source.seek(Math.min(flow.maxWatched(), source.pos() + 5)); }
      else return;
      ev.preventDefault();
    });

    const onVis = () => {
      if (document.hidden) { source?.pause(); return; }
      if (gold.blocking()) beatNow('paused');
    };
    document.addEventListener('visibilitychange', onVis);

    function onError(code) {
      if (!alive) return;
      srcState = 'paused';
      vidErrText.textContent = `วิดีโอเล่นไม่ได้${code ? ` (รหัส ${String(code).slice(0, 12)})` : ''} กด "ลองเล่นอีกครั้ง" ถ้ายังไม่ได้ให้แจ้งครู`;
      vidErr.hidden = false;
      paint();
    }

    function startSource() {
      vidErr.hidden = true;
      source?.destroy();
      source = null;
      srcState = 'paused';
      try {
        source = createSource(videoEl, { videoId: L.youtube_id, duration, onState, onTime, onError });
      } catch {
        onError('');
        return;
      }
      source.seek(wasDone ? 0 : flow.maxWatched()); // ดูซ้ำเริ่มต้นคลิป, ยังไม่จบดูต่อจากเดิม
      paint();
    }
    vidRetry.addEventListener('click', startSource);
    startSource();
    const timer = setInterval(() => heartbeat(), 10_000);

    teardown = () => {
      // ออกจากหน้าระหว่างเล่น: ฝากเวลาล่าสุดไว้ก่อน
      if (source && srcState === 'playing') api.heartbeat(source.pos(), 'playing').catch(() => {});
      alive = false;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVis);
      gold.destroy();
      skipWarn?.remove();
      closeSheet();
      source?.destroy();
      source = null;
    };
    paintList(true);
    paint();
    gold.server(d0.golden, sentAt);
  }

  // เปิดครั้งแรก: ครบแล้ว (และไม่มีนาทีทองใหม่) หรือปิดรับแล้ว = หน้าสรุปผล
  if (!data.writable || (data.progress.status === 'done' && !data.golden)) done(data);
  else lesson(data, loadSent);

  return () => {
    destroyed = true;
    teardown();
    teardown = () => {};
    if (root.classList.contains('is-full')) setFull(false);
    document.removeEventListener('fullscreenchange', onFsChange);
    document.removeEventListener('webkitfullscreenchange', onFsChange);
    document.body.classList.remove('sheet-open', 'vq-fs');
  };
}
