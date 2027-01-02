// หน้าแรก (ก่อนเข้าระบบ) และหน้านักเรียน: คะแนน / แบบทดสอบ / ปฏิทิน
const Student = (() => {
  let data = null, works = [], lines = [], tinfo = null, alerts = [], subjectId = null, view = 'home', dl = { today: '', quizzes: [] };
  let liveNow = [], liveVer = '', liveTimer = null, visBound = false;

  const WEEK = ['อา', 'จ', 'อ', 'พ', 'พฤ', 'ศ', 'ส'];
  const isoOf = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

  function calendarHtml(posts, month) {
    const y = month.getFullYear(), m = month.getMonth();
    const events = posts.filter(p => p.kind === 'event' && p.event_date);
    const today = isoOf(new Date());
    let cells = WEEK.map(d => `<span class="h">${d}</span>`).join('');
    cells += '<span></span>'.repeat(new Date(y, m, 1).getDay());
    for (let d = 1; d <= new Date(y, m + 1, 0).getDate(); d++) {
      const iso = isoOf(new Date(y, m, d));
      const has = events.some(e => e.event_date === iso);
      cells += has ? `<button type="button" class="${iso === today ? 'today' : 'ev'}${events.some(e => e.event_date === iso && e.deadline) ? ' dl' : ''}" data-day="${iso}" aria-label="ดูกิจกรรมวันที่ ${d}">${d}</button>` : `<span class="${iso === today ? 'today' : ''}">${d}</span>`;
    }
    const prefix = isoOf(month).slice(0, 7);
    const count = events.filter(e => e.event_date.startsWith(prefix)).length;
    return `<div class="row between"><button class="btn sm" data-month="-1" aria-label="เดือนก่อน">‹</button>
        <h4>${esc(month.toLocaleDateString('th-TH', { month: 'long', year: 'numeric' }))}</h4>
        <button class="btn sm" data-month="1" aria-label="เดือนถัดไป">›</button></div>
      <div class="cal" style="margin-top:12px">${cells}</div>
      <div class="small dim center" style="margin-top:12px">${count ? 'กดวันที่ที่มีสีเพื่อดูรายละเอียดกิจกรรม' : 'เดือนนี้ไม่มีกิจกรรม'}</div>`;
  }

  function bindCalendar(box, posts) {
    let month = new Date(); month.setDate(1);
    const draw = () => {
      box.innerHTML = calendarHtml(posts, month);
      $$('[data-month]', box).forEach(b => b.onclick = () => { month.setMonth(month.getMonth() + Number(b.dataset.month)); draw(); });
      $$('[data-day]', box).forEach(b => b.onclick = () => {
        const day = posts.filter(e => e.kind === 'event' && e.event_date === b.dataset.day);
        modal(thDate(b.dataset.day), `<div class="list">${day.map(e => `<div class="item"><b>${esc(e.title)}</b>${e.body ? `<div class="small" style="white-space:pre-line">${esc(e.body)}</div>` : ''}${safeUrl(e.link) ? `<a class="small" href="${esc(e.link)}" target="_blank" rel="noopener">เปิดลิงก์</a>` : ''}</div>`).join('')}</div>`);
      });
    };
    draw();
  }

  // ประกาศ: รูปประกอบอยู่ในกรอบ (กดดูรูปใหญ่) + ปุ่มเปิดลิงก์ไปเว็บอื่น
  const newsExtra = p => (safeUrl(p.image) ? `<a class="news-img" href="${esc(p.image)}" target="_blank" rel="noopener noreferrer" aria-label="เปิดดูรูปใหญ่"><img src="${esc(Photo.big(p.image))}" alt="รูปประกอบ: ${esc(p.title)}" loading="lazy" referrerpolicy="no-referrer" data-hide-err></a>` : '')
    + (safeUrl(p.link) ? `<a class="btn sm primary news-link" href="${esc(p.link)}" target="_blank" rel="noopener noreferrer">เปิดลิงก์ ↗</a>` : '');
  const newsHtml = posts => posts.filter(p => p.kind === 'news').map(p => `<div class="item">
      <div class="row between"><b>${esc(p.title)}</b></div>
      <div class="small" style="white-space:pre-line">${esc(p.body)}</div>
      ${newsExtra(p)}
    </div>`).join('') || '<div class="dim center small">ยังไม่มีประกาศ</div>';

  const atomArt = `<svg viewBox="0 0 200 200" fill="none" aria-hidden="true">
    <g class="spin" stroke="#2f6cb3" stroke-width="2.5">
      <ellipse cx="100" cy="100" rx="86" ry="32" transform="rotate(30 100 100)"/>
      <ellipse cx="100" cy="100" rx="86" ry="32" transform="rotate(90 100 100)" stroke="#4f93d9"/>
      <ellipse cx="100" cy="100" rx="86" ry="32" transform="rotate(150 100 100)" stroke="#fff"/>
      <circle cx="174" cy="143" r="7" fill="#2f6cb3" stroke="none"/>
      <circle cx="100" cy="14" r="7" fill="#4f93d9" stroke="none"/>
      <circle cx="26" cy="143" r="7" fill="#fff" stroke="none"/>
    </g>
    <circle cx="100" cy="100" r="17" fill="#2f6cb3"/><circle cx="94" cy="94" r="5" fill="#fff" opacity=".7"/></svg>`;

  // ฟอร์มคำร้อง: kind = new (ลงทะเบียนใหม่) | fix (แก้ข้อมูลที่ผิด) ใช้ทั้งก่อนและหลังเข้าสู่ระบบ
  function requestForm(kind, v, send) {
    const isNew = kind === 'new';
    const inp = (label, name, val = '', attrs = '', full = false) =>
      `<div class="${full ? 'full' : ''}"><label class="f">${label}</label><input name="${name}" value="${esc(val)}" ${attrs}></div>`;
    const m = modal(isNew ? 'ส่งคำร้องลงทะเบียนนักเรียน' : 'ขอแก้ไขข้อมูล', `<form class="form" id="rf">
      <div class="full small dim">${isNew ? 'กรอกข้อมูลให้ถูกต้อง ครูจะตรวจสอบและอนุมัติก่อน แล้วจึงเข้าสู่ระบบได้' : 'กรอกเฉพาะข้อมูลที่ถูกต้อง ครูจะตรวจสอบก่อนแก้ให้'}</div>
      ${inp('รหัสนักเรียน 5 หลัก', 'sid', v.sid || '', 'readonly')}
      ${inp(isNew ? 'เลขบัตรประชาชน 13 หลัก' : 'เลขบัตรประชาชนที่ถูกต้อง (กรอกเมื่อข้อมูลเดิมผิดเท่านั้น)', 'cid', '', `maxlength="13" autocomplete="off" inputmode="numeric" pattern="[0-9]{13}" title="กรอกตัวเลข 13 หลัก" oninput="this.value=this.value.replace(/\\D/g,'')" ${isNew ? 'required minlength="13"' : ''}`)}
      <div><label class="f">ชั้น</label><select name="grade" required>${['ม.1','ม.2','ม.3','ม.4','ม.5','ม.6'].map(g => `<option ${g === (v.grade || 'ม.6') ? 'selected' : ''}>${g}</option>`).join('')}</select></div>
      ${inp('ห้อง', 'room', v.room || '', 'required maxlength="5" inputmode="numeric"')}
      ${inp('เลขที่', 'no', v.no ?? '', 'inputmode="numeric" maxlength="3"')}${inp('คำนำหน้า', 'prefix', v.prefix || '', 'maxlength="20" placeholder="เช่น นาย / นางสาว / ด.ช."')}
      ${inp('ชื่อ', 'first_name', v.first_name || '', 'required maxlength="60"')}${inp('สกุล', 'last_name', v.last_name || '', 'maxlength="60"')}
      ${inp('ชื่อเล่น', 'nickname', v.nickname || '', 'maxlength="30"')}
      ${inp('หมายเหตุถึงครู (ถ้ามี)', 'note', '', 'maxlength="300"', true)}</form>`,
      { foot: '<button class="btn" data-close>ยกเลิก</button><button class="btn primary" form="rf">ส่งคำร้อง</button>' });
    $('#rf', m.el).onsubmit = e => {
      e.preventDefault();
      const p = Object.fromEntries([...new FormData(e.target)].map(([k, x]) => [k, String(x).trim()]));
      busy($('button[form=rf]', m.el), async () => { await send({ ...p, kind }); m.close(); toast('ส่งคำร้องแล้ว รอครูอนุมัติ', 'ok'); });
    };
  }

  function checkBox(box) {
    box.innerHTML = `<h3>ยังไม่มีข้อมูล หรือข้อมูลไม่ถูกต้อง?</h3>
      <div class="small dim">ใส่รหัสนักเรียนเพื่อตรวจว่ามีข้อมูลในระบบไหม ถ้าไม่มีหรือผิดส่งคำร้องให้ครูได้</div>
      <form class="row" id="chk"><input id="csid" inputmode="numeric" pattern="[0-9]{5}" maxlength="5" placeholder="รหัส 5 หลัก" required autocomplete="off" style="flex:1;min-width:120px">
        <button class="btn">ตรวจสอบ</button></form><div id="chk-res" class="stack"></div>`;
    $('#chk', box).onsubmit = e => {
      e.preventDefault();
      busy($('#chk button', box), async () => {
        const sid = $('#csid', box).value.trim();
        const r = await Api.rpc('public_check_sid', { p_sid: sid });
        const out = $('#chk-res', box);
        const send = p => Api.rpc('public_request_submit', { p });
        if (r.request === 'pending') { out.innerHTML = '<div class="card ok-note">คำร้องของรหัสนี้ส่งแล้ว กำลังรอครูอนุมัติ</div>'; return; }
        const rej = r.request === 'rejected' ? `<div class="small" style="color:var(--bad)">คำร้องครั้งก่อนไม่ได้รับอนุมัติ${r.note ? ': ' + esc(r.note) : ''}</div>` : '';
        out.innerHTML = r.exists
          ? `${rej}<div>✓ มีข้อมูลของรหัส ${esc(sid)} ในระบบแล้ว เข้าสู่ระบบด้านบนได้เลย</div><button class="btn" id="go-fix">ข้อมูลไม่ถูกต้อง ขอแก้ไข</button>`
          : `${rej}<div>ไม่พบรหัส ${esc(sid)} ในระบบ</div><button class="btn primary" id="go-new">ส่งคำร้องลงทะเบียน</button>`;
        if (r.exists) $('#go-fix', out).onclick = () => requestForm('fix', { sid }, send);
        else $('#go-new', out).onclick = () => requestForm('new', { sid }, send);
      });
    };
  }

  async function landing() {
    const home = await Api.rpc('public_home');
    const s = home.settings;
    document.title = s.site || 'EduSphere by TE.KET';
    header('');
    $('#app').className = '';
    $('#app').innerHTML = `<div class="split">
      <div class="stack">
        <div class="art"><img class="brand brand-light" src="img/logo-light.jpg?v=85" alt="EduSphere by TE.KET" width="260" height="260"><img class="brand brand-dark" src="img/logo-dark.jpg?v=85" alt="" width="260" height="260">
          <h2>${esc(s.site || 'EduSphere by TE.KET')}</h2>
          <div class="small">${esc(s.teacher)}${s.line ? ` · LINE: ${esc(s.line)}` : ''}</div>
          ${s.quote ? `<div>“${esc(s.quote)}”</div>` : ''}
        </div>
        <form class="card stack" id="login">
          <h3>เข้าสู่ระบบนักเรียน</h3>
          <div><label class="f" for="sid">เลขประจำตัวนักเรียน 5 หลัก</label>
            <input id="sid" inputmode="numeric" pattern="[0-9]{5}" maxlength="5" required autocomplete="off"></div>
          <div><label class="f" for="cid">เลขประจำตัวประชาชน 13 หลัก</label>
            <input id="cid" type="password" inputmode="numeric" pattern="[0-9]{13}" title="กรอกตัวเลข 13 หลัก" maxlength="13" minlength="13" required autocomplete="off"></div>
          <button class="btn primary">เข้าสู่ระบบ</button>
          <a href="#/t" class="small center">สำหรับครูผู้สอน</a>
        </form>
        <div class="card stack" id="reqbox"></div>
      </div>
      <div class="stack">
        <div class="card"><h3 style="margin-bottom:12px">ประกาศ</h3><div class="list">${newsHtml(home.posts)}</div></div>
        <div class="card" id="cal"></div>
      </div></div>`;
    bindCalendar($('#cal'), home.posts);
    checkBox($('#reqbox'));
    // ช่องรหัสนักเรียน/เลขบัตร รับได้เฉพาะตัวเลข (ลบตัวอักษรอื่นทิ้งทันที)
    ['#sid', '#cid'].forEach(q => $(q).addEventListener('input', e => { const v = e.target.value.replace(/\D/g, ''); if (v !== e.target.value) e.target.value = v; }));
    $('#login').onsubmit = e => {
      e.preventDefault();
      busy($('#login button'), async () => {
        const res = await Api.rpc('student_login', { p_sid: $('#sid').value.trim(), p_cid: $('#cid').value.trim() });
        if (res.error) return toast(res.error === 'locked' ? 'ใส่ผิดหลายครั้ง กรุณารอ 15 นาที หรือแจ้งครู' : 'รหัสนักเรียนหรือเลขบัตรไม่ถูกต้อง', 'bad');
        Store.token = res.token;
        view = 'home';
        App.render();
      });
    };
  }

  // กำหนดส่ง: วันนี้ตามเวลาไทยมาจากเซิร์ฟเวอร์ (ไม่เชื่อนาฬิกาเครื่อง)
  const daysLeft = due => Math.round((Date.parse(due) - Date.parse(dl.today)) / 864e5);
  const dueText = due => { const n = daysLeft(due); return n < 0 ? 'หมดเวลาแล้ว' : n === 0 ? 'วันนี้เป็นวันสุดท้ายของการทำงานนี้' : `วันสุดท้ายของการทำงานนี้ (เหลืออีก ${n} วัน)`; };
  const dueBadge = (due, done) => {
    if (!dl.today || !due) return '';
    const n = daysLeft(due);
    return n < 0 ? '<span class="badge bad">หมดเวลาแล้ว</span>' : done ? '' : n === 0 ? '<span class="badge warn">วันนี้วันสุดท้าย</span>' : n <= 2 ? `<span class="badge warn">เหลือ ${n} วัน</span>` : '';
  };
  const quizDl = id => dl.quizzes.find(x => x.id === id);
  const subjCode = id => data.subjects.find(x => x.id === id)?.code || '';
  const soon = () => dl.today ? data.subjects.flatMap(sj => sj.items.map(i => ({ ...i, subject_id: sj.id }))).filter(i => i.due && i.score === null && daysLeft(i.due) >= 0 && daysLeft(i.due) <= 2) : [];
  const deadlineEvents = () => data.subjects.flatMap(sj => sj.items.filter(i => i.due).map(i => ({ id: 'dl-' + i.id, kind: 'event', deadline: true, subject_id: sj.id, event_date: i.due, title: `[${sj.code}] กำหนดส่ง: ${i.title}`, body: dueText(i.due), link: '' })));
  const subjectPosts = () => data.posts.map(p => {
    const sub = data.subjects.find(s => s.id === p.subject_id);
    return sub ? { ...p, title: `[${sub.code}] ${p.title}` } : p;
  });
  const canDo = q => q.status === 'open' && !quizDl(q.id)?.closed && q.questions > 0 && (q.resume || q.attempts.length < q.max_attempts);
  // ยังไม่เคยส่งหรือค้างอยู่ = งานที่รอทำ (แยก แบบทดสอบ กับ วิดีโอ คนละเมนู)
  const waitingQ = () => data.subjects.flatMap(s => s.quizzes).filter(q => canDo(q) && (q.resume || !q.attempts.length)).length;
  const waitingV = () => data.subjects.flatMap(s => s.videos).filter(v => v.status === 'open' && !v.done).length;
  const waiting = () => data.subjects.flatMap(s => s.quizzes).filter(q => canDo(q) && (q.resume || !q.attempts.length)).length
    + data.subjects.flatMap(s => s.videos).filter(v => v.status === 'open' && !v.done).length;
  // ห้อง Quiz Live ที่ครูเปิดอยู่ (ยังไม่จบ)
  const liveOpen = () => data.subjects.flatMap(s => s.lives || []).filter(l => l.status !== 'ended').length;

  // เมนู กิจกรรม = แบบทดสอบ/งานอื่น ๆ · เมนู วิดีโอ = บทเรียนวิดีโอ · Quiz Live อยู่ในหน้าของตัวเอง
  const activities = s => s.quizzes.length ? s.quizzes.map(quizCard).join('') : '<div class="card empty">ยังไม่มีแบบทดสอบหรืองานที่เปิดให้ทำ</div>';
  const videosView = s => {
    const vids = typeof VideoStudent !== 'undefined' ? s.videos.map(v => VideoStudent.card(v)) : [];
    return vids.join('') || '<div class="card empty">ยังไม่มีวิดีโอที่เปิดให้ดู</div>';
  };

  function dots(got, max) {
    const total = 20, on = max > 0 ? Math.round(got / max * total) : 0;
    return `<div class="dots" role="img" aria-label="ได้ ${num(got)} จาก ${num(max)}">${Array.from({ length: total }, (_, i) => `<i class="${i < on ? 'on' : ''}"></i>`).join('')}</div>`;
  }

  const f2 = v => v === null || v === undefined ? '-' : num(v);
  // ข้อสังเกตรายบุคคล: ใช้ถ้อยคำให้กำลังใจ เทียบกับค่าเฉลี่ยห้องเท่านั้น ไม่ตัดสินความสามารถ
  function insight(g) {
    const st = g.stats; if (!st || g.my === null) return '';
    const z = Number(st.sd) > 0 ? (Number(g.my) - Number(st.mean)) / Number(st.sd) : 0;
    return z >= 1 ? 'คะแนนส่วนนี้สูงกว่าค่าเฉลี่ยของห้องค่อนข้างมาก ทำได้ยอดเยี่ยม รักษาแนวทางนี้ไว้ได้เลย'
      : z >= .25 ? 'คะแนนส่วนนี้สูงกว่าค่าเฉลี่ยของห้อง ทำได้ดีแล้ว'
      : z > -.25 ? 'คะแนนส่วนนี้ใกล้เคียงค่าเฉลี่ยของห้อง'
      : z > -1 ? 'คะแนนส่วนนี้ต่ำกว่าค่าเฉลี่ยของห้องเล็กน้อย ยังมีโอกาสเพิ่มได้อีก'
      : 'ส่วนนี้ยังมีพื้นที่ให้พัฒนาได้อีกมาก ลองทบทวนเนื้อหาร่วมกับครูหรือเพื่อน ๆ ได้เสมอ';
  }
  function compareParts(groups) {
    const mc = groups.find(g => g.part === 'mc'), sb = groups.find(g => g.part === 'sub');
    if (!mc || !sb || mc.my === null || sb.my === null || !Number(mc.max) || !Number(sb.max)) return '';
    const d = Number(mc.my) / Number(mc.max) * 100 - Number(sb.my) / Number(sb.max) * 100;
    return d >= 15 ? 'ส่วนปรนัยทำได้ดีกว่าอัตนัย แนะนำให้ฝึกเขียนอธิบายเหตุผลและแสดงวิธีทำทีละขั้นให้มากขึ้น'
      : d <= -15 ? 'ส่วนอัตนัยทำได้ดีกว่าปรนัย แนะนำให้ฝึกทำโจทย์ปรนัยให้คล่อง และตรวจทานตัวเลือกก่อนตอบ' : 'ทั้งส่วนปรนัยและอัตนัยอยู่ในระดับใกล้เคียงกัน';
  }
  function examBody(subject, per, on) {
    const label = PERIODS[per.period - 1], gl = g => g.part === 'all' ? `รวม${label}` : PARTS[g.part];
    const groups = per.groups.filter(g => per.groups.length > 1 || g.part === 'all');
    const showParts = per.items.some(i => i.part);
    const rows = !showParts ? per.items : per.items;
    const itemTable = per.items.length ? `<div class="wrap"><table><thead><tr><th>รายการ</th><th class="num">เต็ม</th><th class="num">ได้</th></tr></thead><tbody>
      ${rows.map(i => `<tr><td style="white-space:normal">${esc(i.title)}${i.part ? ` <span class="badge">${PARTS[i.part]}</span>` : ''}${i.description ? `<div class="small dim">${esc(i.description)}</div>` : ''}
        ${i.due ? `<div class="small ${dl.today && daysLeft(i.due) < 0 ? 'dl-bad' : 'dim'}">⏰ กำหนดส่ง ${esc(thDate(i.due))}${dl.today ? ' · ' + esc(dueText(i.due)) : ''}</div>` : ''}</td>
        <td class="num">${num(i.max)}</td><td class="num"><b>${f2(i.score)}</b></td></tr>`).join('')}
      <tr><td><b>รวม (เต็มของช่วงนี้ ${PERIOD_MAX[per.period - 1]})</b></td><td class="num">${num(per.items.reduce((t, i) => t + Number(i.max || 0), 0))}</td><td class="num"><b>${num(per.items.reduce((t, i) => t + Number(i.score || 0), 0))}</b></td></tr></tbody></table></div>` : '<div class="empty">ครูยังไม่ได้เพิ่มรายการคะแนนช่วงนี้</div>';
    if (!per.items.length) return itemTable;
    const withStats = groups.filter(g => g.stats);
    let stat = '';
    if (!on) stat = '<div class="small dim" style="margin-top:12px">ครูยังไม่เปิดให้ดูสถิติของห้อง</div>';
    else if (!withStats.length) stat = '<div class="small dim" style="margin-top:12px">สถิติจะแสดงเมื่อมีคะแนนของเพื่อนในห้องอย่างน้อย 3 คน</div>';
    else {
      const cols = withStats, m = (k, fmt = f2) => `<tr><td>${k[0]}</td>${cols.map(g => `<td class="num">${k[1](g, fmt)}</td>`).join('')}</tr>`;
      stat = `<h4 style="margin:16px 0 8px">สถิติของห้อง ${esc(roomOf(data.student))}</h4><div class="wrap"><table class="exst"><thead><tr><th></th>${cols.map(g => `<th class="num">${esc(gl(g))}</th>`).join('')}</tr></thead><tbody>
        ${m(['คะแนนของฉัน', (g, f) => `<b>${f(g.my)}</b>`])}${m(['คะแนนเต็ม', g => num(g.max)])}${m(['ค่าเฉลี่ย (Mean)', g => f2(g.stats.mean)])}${m(['สูงสุด (Max)', g => f2(g.stats.max)])}${m(['ต่ำสุด (Min)', g => f2(g.stats.min)])}
        ${m(['มัธยฐาน (Median)', g => f2(g.stats.median)])}${m(['ฐานนิยม (Mode)', g => g.stats.mode ? g.stats.mode.map(num).join(', ') : 'ไม่มี'])}${m(['ส่วนเบี่ยงเบนมาตรฐาน (S.D.)', g => f2(g.stats.sd)])}
        <tr><td>จำนวนที่นำมาคำนวณ</td>${cols.map(g => `<td class="num">${g.stats.n} คน</td>`).join('')}</tr></tbody></table></div>
        <h4 style="margin:16px 0 8px">ข้อสังเกตสำหรับเรา</h4><div class="insight">${cols.filter(g => g.my !== null).map(g => `<div><b>${esc(gl(g))}</b> · ${esc(insight(g))}</div>`).join('')}${compareParts(groups) ? `<div>${esc(compareParts(groups))}</div>` : ''}
        <div class="small dim">เป็นเพียงข้อสังเกตจากการเทียบกับค่าเฉลี่ยของเพื่อนในห้อง ไม่ใช่การตัดสินความสามารถ คะแนนเปลี่ยนแปลงได้เสมอเมื่อเราเตรียมตัวและฝึกฝนต่อเนื่อง</div></div>`;
    }
    return itemTable + stat;
  }
  async function examModal(subject, period) {
    const m = modal(`คะแนน${PERIODS[period - 1]} · ${subject.code}`, '<div class="empty">กำลังโหลด…</div>');
    try {
      const r = await Api.rpc('student_exam', { p_token: Store.token, p_subject: subject.id });
      const per = r.periods.find(x => x.period === period);
      $('.dbody', m.el).innerHTML = examBody(subject, per, r.stats_on);
    } catch (e) { $('.dbody', m.el).innerHTML = `<div class="empty">${esc(e.message)}</div>`; }
  }

  function itemsModal(subject, period) {
    if (period === 2 || period === 4) return examModal(subject, period);
    const items = subject.items.filter(i => i.period === period);
    const sum = key => items.reduce((t, i) => t + Number(i[key] || 0), 0);
    modal(`คะแนน${PERIODS[period - 1]} · ${subject.code}`, items.length ? `<div class="wrap"><table>
      <thead><tr><th>รายการ</th><th class="num">เต็ม</th><th class="num">ได้</th></tr></thead><tbody>
      ${items.map(i => `<tr><td style="white-space:normal">${esc(i.title)}
        ${i.description ? `<div class="small dim">${esc(i.description)}</div>` : ''}
        ${i.due ? `<div class="small ${dl.today && daysLeft(i.due) < 0 ? 'dl-bad' : dl.today && daysLeft(i.due) <= 2 && i.score === null ? 'dl-warn' : 'dim'}">⏰ กำหนดส่ง ${esc(thDate(i.due))}${dl.today ? ' · ' + esc(dueText(i.due)) : ''}</div>` : ''}</td>
        <td class="num">${num(i.max)}</td><td class="num"><b>${i.score === null ? '-' : num(i.score)}</b></td></tr>`).join('')}
      <tr><td><b>รวม (เต็มของช่วงนี้ ${PERIOD_MAX[period - 1]})</b></td><td class="num">${num(sum('max'))}</td><td class="num"><b>${num(sum('score'))}</b></td></tr>
      </tbody></table></div>` : '<div class="empty">ครูยังไม่ได้เพิ่มรายการคะแนนช่วงนี้</div>');
  }

  // วงกลมซ้ายบน: รูปโปรไฟล์จากลิงก์ที่ครูวางไว้ (โหลดไม่ได้ / ไม่มีรูป = อักษรแรกของชื่อ)
  function topAvatar(u) {
    const ch = esc((u.nickname || u.first_name || '?').trim().charAt(0));
    return u.photo ? `<img src="${esc(u.photo)}" alt="" referrerpolicy="no-referrer" data-ch="${ch}">` : ch;
  }

  // เอกสารการเรียนของวิชานี้ (ครูแนบเป็นลิงก์)
  function docsModal(subject) {
    const docs = (data.docs || []).filter(d => d.subject_id === subject.id);
    modal(`เอกสารการเรียน · ${subject.code}`, docs.length ? `<div class="list">${docs.map(d => `<div class="news-item">
      <b>${/drive\.google\.com\/drive\/(u\/\d+\/)?folders\//.test(d.url) ? '📁 ' : ''}${esc(d.title)}</b>${d.note ? `<div class="small dim">${esc(d.note)}</div>` : ''}
      <div style="margin-top:8px"><a class="btn sm primary" href="${esc(d.url)}" target="_blank" rel="noopener noreferrer">${/\/folders\//.test(d.url) ? 'เปิดโฟลเดอร์' : 'เปิดเอกสาร'}</a></div></div>`).join('')}</div>`
      : '<div class="empty">ครูยังไม่ได้แนบเอกสารในวิชานี้</div>');
  }

  const LINE_IC = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect width="24" height="24" rx="5.5" fill="#06C755"/><path fill="#fff" d="M12 4.6c-4.4 0-8 2.8-8 6.3 0 3.1 2.8 5.7 6.6 6.2.3.1.6.2.7.4.1.2.1.5 0 .8l-.1.6c0 .2-.2.8.7.4.9-.4 4.8-2.8 6.5-4.8 1.2-1.3 1.6-2.6 1.6-3.6 0-3.5-3.600-6.300-8-6.300z"/><text x="12" y="12.4" text-anchor="middle" font-size="4.3" font-weight="800" fill="#06C755" font-family="Arial,sans-serif">LINE</text></svg>';
  // ข้อมูลครู + ตารางสอน (ให้นักเรียนตามหาครูได้)
  const bkkNow = () => { const f = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Bangkok', weekday: 'short', hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(new Date());
    const g = t => f.find(x => x.type === t).value; return { day: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'].indexOf(g('weekday')) + 1, min: Number(g('hour')) % 24 * 60 + Number(g('minute')) }; };
  function teacherModal() {
    const t = tinfo || {};
    const sch = t.schedule || [], cell = (d, p) => sch.find(x => x.d === d && x.p === p);
    const n = bkkNow();
    let here = '';
    if (n.day >= 1) {
      for (let p = 1; p <= 9; p++) { const [a, b] = periodMin(p), c = cell(n.day, p);
        if (c && n.min >= a && n.min < b) { here = `${ICON.pin}<span>ตอนนี้ (คาบ ${p} · ${periodText(p)}) ครูสอน <b>${esc(c.s)}</b>${c.r ? ' · ห้อง <b>' + esc(c.r) + '</b>' : ''}</span>`; break; } }
    }
    const table = sch.length ? `<div class="wrap"><table class="tt"><thead><tr><th>คาบ</th>${PERIOD_DAYS.map(d => `<th>${d}</th>`).join('')}</tr></thead><tbody>${
      Array.from({ length: 9 }, (_, i) => i + 1).map(p => `<tr><th class="small">${p}<br><span class="dim">${periodText(p)}</span></th>${[1, 2, 3, 4, 5].map(d => { const c = cell(d, p); const on = c && n.day === d && n.min >= periodMin(p)[0] && n.min < periodMin(p)[1];
        return `<td class="${c ? 'has' : ''} ${on ? 'now' : ''}">${c ? `<b>${esc(c.s)}</b>${c.r ? '<div class="small">ห้อง ' + esc(c.r) + '</div>' : ''}` : ''}</td>`; }).join('')}</tr>`).join('')}</tbody></table></div>`
      : '<div class="small dim">ครูยังไม่ได้ใส่ตารางสอน</div>';
    const row = (ic, label, html) => html ? `<div class="t-row">${ic}<span><b>${label}</b> ${html}</span></div>` : '';
    modal('ข้อมูลครู', `<div class="stack">
      <div class="row" style="align-items:center;gap:14px">${t.photo ? `<img class="t-photo" src="${esc(t.photo)}" alt="" referrerpolicy="no-referrer" onerror="this.remove()">` : ''}
        <div><h3 style="margin:0">${esc(t.name || 'ครูผู้สอน')}</h3>${t.about ? `<div class="small dim">${esc(t.about)}</div>` : ''}</div></div>
      ${here ? `<div class="notice t-row">${here}</div>` : ''}
      ${row(ICON.pin, 'ที่พบครู', esc(t.office || ''))}${row(ICON.phone, 'โทร', t.phone ? `<a href="tel:${esc(String(t.phone).replace(/[^0-9+]/g, ''))}">${esc(t.phone)}</a>` : '')}${row(ICON.mail, 'อีเมล', t.email ? `<a href="mailto:${esc(t.email)}">${esc(t.email)}</a>` : '')}
      ${t.line_oa ? `<a class="btn line-row" href="${esc(t.line_oa)}" target="_blank" rel="noopener noreferrer"><span class="line-ic">${LINE_IC}</span><span>ติดต่อครูผ่าน LINE OA</span></a>` : ''}
      <h4 style="margin:6px 0 0">ตารางสอน</h4>${table}</div>`, { wide: true });
  }

  // คลังสื่อ: แบบฝึกหัดเพิ่มเติม / ใบความรู้ / สื่อจำลอง (ไม่เก็บคะแนน)
  async function mediaModal() {
    const dlg = modal('คลังสื่อ', '<div class="empty">กำลังโหลด…</div>', { wide: true });
    let list = [];
    try { list = await Api.rpc('student_media', { p_token: Store.token }); } catch (e) { dlg.el.querySelector('.dbody').innerHTML = '<div class="empty">โหลดไม่สำเร็จ ลองใหม่อีกครั้ง</div>'; return; }
    const KIND = { lesson: [ICON.file, 'ใบความรู้'], exercise: [ICON.pencil, 'แบบฝึกหัดเพิ่มเติม'], sim: [ICON.flask, 'สื่อจำลองอินเทอร์แอคทีฟ'] };
    const subj = id => data.subjects.find(x => x.id === id)?.code || '';
    const body = list.length ? Object.entries(KIND).map(([k, [ic, label]]) => { const l = list.filter(m => m.kind === k); return l.length ? `<h4 class="t-row" style="margin:10px 0 6px">${ic}<span>${label}</span></h4><div class="list">${l.map(m => `<div class="news-item">
        <div class="row between"><b>${esc(m.title)}</b><span class="badge">${esc(subj(m.subject_id))}</span></div>
        ${m.description ? `<div class="small">${esc(m.description)}</div>` : ''}${m.howto ? `<div class="small dim">วิธีใช้: ${esc(m.howto)}</div>` : ''}
        <div style="margin-top:8px" class="row">${m.has_code ? `<button class="btn sm primary" data-sim="${esc(m.id)}">เปิดสื่อจำลอง</button>` : ''}${m.url ? `<a class="btn sm ${m.has_code ? '' : 'primary'}" href="${esc(m.url)}" target="_blank" rel="noopener noreferrer">${m.has_code ? 'เปิดเอกสารประกอบ' : 'เปิดดู'}</a>` : ''}</div></div>`).join('')}</div>` : ''; }).join('')
      : '<div class="empty">ครูยังไม่ได้เพิ่มสื่อในวิชาที่คุณเรียน</div>';
    dlg.el.querySelector('.dbody').innerHTML = body + '<div class="small dim center" style="margin-top:10px">สื่อในคลังนี้ไม่เก็บคะแนน เปิดดูหรือเล่นได้อิสระ</div>';
    dlg.el.querySelectorAll('[data-sim]').forEach(b => b.onclick = async () => {
      const m = list.find(x => x.id === b.dataset.sim);
      b.disabled = true;
      try {
        const html = await Api.rpc('student_media_code', { p_token: Store.token, p_id: m.id });
        if (!html) throw new Error('ไม่พบสื่อนี้');
        let off = null;
        const sim = modal(m.title, `${m.howto ? `<div class="notice small">วิธีใช้: ${esc(m.howto)}</div>` : ''}<div id="simbox"></div>`, { wide: true, onClose: () => off && off() });
        off = Lab.mount(sim.el.querySelector('#simbox'), { kind: 'html', html, height: 0 });
      } catch (e) { toast(e.message || 'เปิดไม่ได้', 'bad'); }
      b.disabled = false;
    });
  }

  // อันดับ Quiz Live ในห้อง: 10 อันดับแรก + อันดับของตัวเอง
  /* ---- แบบฝึกหัด: ส่งไฟล์ PDF ให้ครูตรวจ ---- */
  const WORK_MAX_MB = 10;
  const readB64 = file => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1] || ''); r.onerror = () => no(new Error('อ่านไฟล์ไม่ได้')); r.readAsDataURL(file); });
  async function sendWork(a, file) {
    if (!/\.pdf$/i.test(file.name) || (file.type && file.type !== 'application/pdf')) throw new Error('ส่งได้เฉพาะไฟล์ PDF เท่านั้น');
    if (file.size > WORK_MAX_MB * 1024 * 1024) throw new Error(`ไฟล์ใหญ่เกิน ${WORK_MAX_MB} MB ลองบีบอัดไฟล์หรือสแกนที่ความละเอียดต่ำลง`);
    const head = new Uint8Array(await file.slice(0, 5).arrayBuffer());
    if (String.fromCharCode(...head) !== '%PDF-') throw new Error('ไฟล์นี้ไม่ใช่ PDF จริง (เปลี่ยนนามสกุลไม่ได้)');
    const t = await Api.rpc('student_submit_start', { p_token: Store.token, p_assignment: a.id });
    const r = await fetch(t.url, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ ticket: t.ticket, data: await readB64(file) }) });
    const j = await r.json().catch(() => ({}));
    if (!j.ok) throw new Error(j.error || 'ส่งไฟล์ไม่สำเร็จ ลองอีกครั้ง');
  }
  const WSTATE = { submitted: ['รอครูตรวจ', 'warn'], checked: ['ตรวจแล้ว', 'ok'], returned: ['ครูส่งกลับให้แก้', 'bad'] };
  function workCard(a) {
    const m = a.mine, st = m && WSTATE[m.status];
    const due = a.due ? (a.closed ? `<span class="badge bad">ปิดรับแล้ว (ส่งได้ถึง ${esc(a.due)})</span>` : `<span class="small dim">⏰ ส่งได้ถึง ${esc(a.due)} · ${esc(dueText(a.due))}</span>`) : (a.closed ? '<span class="badge bad">ปิดรับแล้ว</span>' : '');
    return `<div class="card stack" data-work="${esc(a.id)}">
      <div class="row between"><div class="grow"><b>${esc(a.title)}</b><div class="small dim">${esc(a.subject)} · ${num(a.n_items)} ข้อ${a.item_max ? ' · เต็ม ' + num(a.item_max) + ' คะแนน' : ''}</div></div>${st ? `<span class="badge ${st[1]}">${st[0]}</span>` : ''}</div>
      ${a.description ? `<div class="small">${esc(a.description)}</div>` : ''}${due ? `<div>${due}</div>` : ''}
      ${m ? `<div class="small dim">ไฟล์ที่ส่ง: ${esc(m.file_name || '-')} · ${esc(new Date(m.submitted_at).toLocaleString('th-TH', { dateStyle: 'medium', timeStyle: 'short' }))}</div>` : ''}
      ${m?.status === 'checked' ? `<div class="card" style="padding:12px"><b>ได้ ${num(m.score)}${a.item_max ? ' / ' + num(a.item_max) : ''} คะแนน</b> <span class="small dim">(ถูก ${num(m.correct)} จาก ${num(a.n_items)} ข้อ)</span>
        <div class="row" style="gap:4px;margin-top:6px">${(m.checks || []).map((c, i) => `<span class="badge ${c ? 'ok' : 'bad'}" title="ข้อ ${i + 1}">${i + 1} ${c ? '✓' : '✗'}</span>`).join('')}</div>${m.note ? `<div class="small" style="margin-top:6px">ข้อความจากครู: ${esc(m.note)}</div>` : ''}</div>` : ''}
      ${m?.status === 'returned' && m.note ? `<div class="notice bad small">ครูให้แก้: ${esc(m.note)}</div>` : ''}
      ${a.can_submit ? `<label class="btn ${m && m.status !== 'returned' ? '' : 'primary'}" style="justify-content:center">${m ? (m.status === 'returned' ? 'ส่งไฟล์ PDF ใหม่' : 'ส่งทับด้วยไฟล์ใหม่') : 'เลือกไฟล์ PDF แล้วส่ง'}<input type="file" accept="application/pdf,.pdf" hidden data-wfile="${esc(a.id)}"></label>
        <div class="small dim" data-wst="${esc(a.id)}">ส่งได้เฉพาะไฟล์ PDF ไม่เกิน ${WORK_MAX_MB} MB</div>` : ''}</div>`;
  }
  function worksModal(subject) {
    const mine = () => works.filter(w => w.subject_id === subject.id);
    const m = modal(`แบบฝึกหัด · ${esc(subject.code)}`, '<div class="stack" id="wlist"></div>');
    const paint = () => {
      const box = $('#wlist', m.el), list = mine();
      box.innerHTML = list.map(workCard).join('') || '<div class="card empty">ยังไม่มีแบบฝึกหัดในวิชานี้</div>';
      $$('[data-wfile]', box).forEach(inp => inp.onchange = async () => {
        const file = inp.files[0]; inp.value = '';
        if (!file) return;
        const a = list.find(x => x.id === inp.dataset.wfile), st = $(`[data-wst="${a.id}"]`, box);
        st.textContent = 'กำลังส่งไฟล์… อย่าปิดหน้านี้'; st.className = 'small';
        try { await sendWork(a, file); works = await Api.rpc('student_assignments', { p_token: Store.token }); toast('ส่งไฟล์เรียบร้อย รอครูตรวจ', 'ok'); paint(); redrawHome(); }
        catch (e) { st.textContent = e.message; st.className = 'small bad'; }
      });
    };
    paint();
  }
  const redrawHome = () => draw();
  const workSub = s => { const l = works.filter(w => w.subject_id === s.id); const todo = l.filter(w => w.can_submit && (!w.mine || w.mine.status === 'returned')).length; return !l.length ? 'ยังไม่มีงาน' : todo ? `ต้องส่ง ${todo} งาน` : 'ส่งครบแล้ว'; };

  // กรอกโค้ดรับคะแนนพิเศษ (เหมือนรหัสรับของขวัญ)
  const BONUS_ERR = { invalid: 'โค้ดไม่ถูกต้อง ตรวจตัวสะกดอีกครั้ง', expired: 'โค้ดนี้หมดอายุแล้ว', used: 'คุณใช้โค้ดนี้ไปแล้ว', full: 'โค้ดนี้ถูกใช้ครบจำนวนแล้ว', locked: 'ใส่ผิดหลายครั้ง กรุณารอ 15 นาทีแล้วลองใหม่' };
  function bonusModal(subject) {
    const m = modal(`โค้ดคะแนนพิเศษ · ${esc(subject.code)}`, `<form class="stack" id="bonus">
      <div class="small dim">ได้โค้ดจากครู? กรอกที่นี่เพื่อรับคะแนนพิเศษของวิชา ${esc(subject.name)} (โค้ดหนึ่งอันใช้ได้ครั้งเดียวต่อคน)</div>
      <input id="bcode" maxlength="24" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="เช่น PHYSICS10" aria-label="โค้ดคะแนนพิเศษ" style="text-transform:uppercase;letter-spacing:.12em;font-size:20px;text-align:center" required>
      <div id="bmsg" class="small" role="status"></div>
      <button class="btn primary" id="bgo">รับคะแนน</button>
      <div class="small dim">คะแนนพิเศษตอนนี้: <b>${num(subject.bonus || 0)}</b> คะแนน</div></form>`);
    const msg = $('#bmsg', m.el);
    setTimeout(() => $('#bcode', m.el)?.focus(), 80);
    $('#bonus', m.el).onsubmit = e => {
      e.preventDefault();
      busy($('#bgo', m.el), async () => {
        msg.textContent = ''; msg.className = 'small';
        const r = await Api.rpc('student_redeem_code', { p_token: Store.token, p_code: $('#bcode', m.el).value.trim() });
        if (!r.ok) { msg.className = 'small bad'; msg.textContent = BONUS_ERR[r.error] || 'ใช้โค้ดไม่ได้'; return; }
        m.close();
        toast(`🎉 ได้รับ +${num(r.points)} คะแนนพิเศษ${r.note ? ' · ' + r.note : ''}`, 'ok');
        data = await Api.rpc('student_home', { p_token: Store.token });
        draw();
      });
    };
  }

  async function rankModal(subject) {
    const m = modal(`อันดับ Quiz · ${subject.code}`, '<div class="empty">กำลังโหลด…</div>');
    try {
      const d = await Api.rpc('live_leaderboard', { p_token: Store.token, p_subject: subject.id });
      const body = $('.dbody', m.el) || m.el;
      if (!d) { body.innerHTML = '<div class="empty">ยังไม่มีรอบที่นับคะแนน</div>'; return; }
      const me = d.me ? `<div class="card" style="margin-top:10px"><b>อันดับของคุณ ${num(d.me.rank)} จาก ${num(d.of)} คนในห้อง</b><div class="small dim">${num(d.me.points)} แต้ม · คะแนน Quiz ${num(d.me.score)} / ${QUIZ_MAX}</div></div>` : '';
      body.innerHTML = `<div class="list">${d.top.map(x => `<div class="row between rank-row ${x.me ? 'me-row' : ''}">
        <span class="rk">${x.rank <= 3 ? ['🥇', '🥈', '🥉'][x.rank - 1] : x.rank}</span><span class="grow">${esc(x.name)}${x.me ? ' (คุณ)' : ''}</span>
        <b>${num(x.points)}</b><span class="small dim"> แต้ม</span></div>`).join('')}</div>${me}`;
    } catch (e) { m.close(); toast(e.message, 'bad'); }
  }

  // การ์ดต้อนรับ: คำทักทายตามเวลา ชื่อ ชั้น เลขที่ เลขประจำตัว ภาคเรียน / ปีการศึกษา (ไม่มีข้อมูล = -)
  function greetCard(u) {
    const h = new Date().getHours();
    const [hello, icon] = h >= 4 && h < 11 ? ['สวัสดีตอนเช้า', 'sun'] : h < 13 && h >= 11 ? ['สวัสดีตอนเที่ยง', 'sun'] : h >= 13 && h < 17 ? ['สวัสดีตอนบ่าย', 'sun'] : h >= 17 && h < 22 ? ['สวัสดีตอนเย็น', 'moon'] : ['สวัสดีตอนดึก', 'moon'];
    const st = data.settings || {};
    const dash = v => (v === null || v === undefined || String(v).trim() === '') ? '-' : esc(String(v).trim());
    return `<div class="greet" aria-label="ข้อมูลส่วนตัว">
      <div class="g1">${ICON[icon]}<span>${hello}</span></div>
      <div class="g2">${esc(fullName(u))}${u.nickname ? ` <span class="nick">(${esc(u.nickname)})</span>` : ''}</div>
      <div class="g3"><span>${ICON.calendar}ชั้น ${dash(roomOf(u))} · เลขที่ ${dash(u.no)} · เลขประจำตัว ${dash(u.sid)}</span></div>
      <div class="g3"><span>${ICON.award}ภาคเรียน ${dash(st.term)} · ปีการศึกษา ${dash(st.year)}</span></div>
      <div class="g3"><button class="greetlink" data-fixreq>ข้อมูลไม่ถูกต้อง? ขอแก้ไข</button></div></div>`;
  }

  function homeView(s, subjectBar = '') {
    const st = s.stats;
    const open = s.quizzes.filter(canDo).length, openV = s.videos.filter(v => v.status === 'open' && !v.done).length;
    const pct = s.max > 0 ? Math.round(s.total * 100 / s.max) : 0;
    const stat = (icon, label, value) => `<div class="card stat">${ICON[icon]}<div class="small dim">${label}</div><div class="v">${value}</div></div>`;
    const q = s.quiz;
    const u = data.student, C = 2 * Math.PI * 45, arc = Math.max(0, Math.min(1, Number(s.total) / (Number(s.max) || 100))) * C;
    const lineTiles = s => lines.filter(l => l.subject_id === s.id).sort((a, b) => a.room.localeCompare(b.room)).map(l => `<a class="card click tile" href="${esc(l.url)}" target="_blank" rel="noopener noreferrer"><span class="line-ic">${LINE_IC}</span><b>${l.room ? 'กลุ่ม LINE ห้อง ' + esc(l.room) : 'กลุ่ม LINE ของวิชา'}</b><span class="small dim">กดเพื่อเข้ากลุ่ม</span></a>`).join('');
    const tile = (attr, icon, title, sub) => `<button class="card click tile" ${attr}>${ICON[icon]}<b>${title}</b><span class="small dim">${sub}</span></button>`;
    const oa = tinfo && tinfo.line_oa ? `<a class="btn" href="${esc(tinfo.line_oa)}" target="_blank" rel="noopener noreferrer"><span class="line-ic">${LINE_IC}</span><span>ติดต่อครูผ่าน LINE</span></a>` : '';
    const quick = `<div class="row quick-links"><button class="btn" data-teacher>${ICON.user}<span>ข้อมูลครู / ตารางสอน</span></button><button class="btn" data-media>${ICON.book}<span>คลังสื่อ (ไม่เก็บคะแนน)</span></button>${oa}</div>`;
    return `<div class="card hub">${greetCard(u)}${quick}${subjectBar}
      <div class="sum">
        <div class="ring" role="img" aria-label="คะแนนรวม ${num(s.total)} จาก ${num(s.max)}">
          <svg viewBox="0 0 100 100" fill="none"><defs><linearGradient id="rg" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" style="stop-color:var(--ring-a)"/><stop offset=".55" style="stop-color:var(--ring-b)"/><stop offset="1" style="stop-color:var(--ring-c)"/></linearGradient></defs>
            <circle class="trk" cx="50" cy="50" r="45" stroke-width="9"/>
            <circle cx="50" cy="50" r="45" stroke="url(#rg)" stroke-width="9" stroke-linecap="round" stroke-dasharray="${arc.toFixed(1)} ${C.toFixed(1)}" ${arc < 1 ? 'opacity="0"' : ''}/></svg>
          <div class="in"><div class="n">${num(s.total)}</div><div class="of">/ ${num(s.max)}</div></div></div>
        <div class="grades">
          <div class="g"><div class="k">เกรดปัจจุบัน</div><div class="v">${esc(s.grade ?? '-')}</div></div>
          <div class="g"><div class="k">เกรดที่คาดว่าจะได้</div><div class="v">${esc(s.expected_grade ?? '-')}</div></div>
          <div class="small dim gnote">${s.expected_pct != null ? 'ถ้าได้อัตราเดิมต่อไป ≈ ' + num(s.expected_pct) + '%' : 'ยังไม่มีคะแนนให้คำนวณ'}${st && st.rank ? ` · อันดับในห้อง ${st.rank}/${st.of}` : ''}</div></div></div>
      <div class="two tl">
        ${lineTiles(s)}
        ${tile('data-attendance', 'calendar', 'การมาเรียน', 'คาบที่มา / ขาด')}
        ${tile('data-docs', 'file', 'เอกสารการเรียน', `${(data.docs || []).filter(d => d.subject_id === s.id).length} รายการ`)}
        ${tile('data-rank', 'trophy', 'อันดับ Quiz', 'แข่งกับเพื่อนในห้อง')}
        ${tile('data-works', 'file', 'แบบฝึกหัด', workSub(s))}
        ${tile('data-bonus', 'star', 'โค้ดคะแนนพิเศษ', Number(s.bonus) > 0 ? `ได้แล้ว +${num(s.bonus)} คะแนน` : 'กรอกโค้ดรับคะแนน')}
        ${tile('data-go="quiz"', 'quiz', 'กิจกรรมที่รอทำ', open ? `${open} รายการ` : 'ไม่มีงานค้าง')}
        ${tile('data-go="video"', 'video', 'วิดีโอที่รอดู', openV ? `${openV} รายการ` : 'ไม่มีวิดีโอค้าง')}
      </div>
      <h3 style="margin-top:6px">คะแนนแต่ละช่วง</h3>
      <div class="two">${PERIODS.map((p, i) => {
        const items = s.items.filter(x => x.period === i + 1);
        const got = items.filter(x => x.score !== null);
        const sum = got.reduce((t, x) => t + Number(x.score), 0), cap = PERIOD_MAX[i];
        return `<button class="card click" data-period="${i + 1}"><div class="small">${p}</div>
          <div class="big">${got.length ? num(sum) : '-'}<span class="small dim"> / ${cap}</span></div>${dots(sum, cap)}${(() => { const k = items.filter(x => x.due && x.score === null && dl.today && daysLeft(x.due) >= 0 && daysLeft(x.due) <= 2).length; return k ? `<div class="small dl-warn" style="margin-top:6px">⏰ ใกล้หมดเวลา ${k} รายการ</div>` : ''; })()}</button>`;
      }).join('')}
        <button class="card click" data-route="live" style="grid-column:1/-1"><div class="small">Quiz Live</div>
          <div class="big">${q ? num(q.score) : '-'}<span class="small dim"> / ${QUIZ_MAX}</span></div>${dots(q ? Number(q.score) : 0, QUIZ_MAX)}
          <div class="small dim">${q ? `${num(q.points)} แต้ม · อันดับ ${q.rank}/${q.of} ในห้อง` : 'ยังไม่มีรอบที่นับคะแนน'}</div></button></div>
      ${st && st.of ? `<div class="card"><h4>สถิติห้อง</h4><div class="row between" style="margin-top:8px">
        ${[['สูงสุด', st.max], ['ต่ำสุด', st.min], ['เฉลี่ย', st.mean], ['S.D.', st.sd]].map(x => `<div class="center"><div class="small dim">${x[0]}</div><b>${num(x[1])}</b></div>`).join('')}</div></div>` : ''}</div>`;
  }

  const ansText = a => a === null || a === undefined || a === '' ? '(ไม่ได้ตอบ)' : Array.isArray(a) ? a.join(', ') : String(a);
  async function reviewModal(q, no) {
    const r = await Api.rpc('quiz_review', { p_token: Store.token, p_quiz: q.id, p_no: no });
    modal(`ผลการทำ · ${q.title} · ครั้งที่ ${no}`, `<div class="stack">
      <div class="small dim">เห็นเฉพาะว่าถูกหรือผิด ไม่แสดงเฉลย</div>
      ${r.map(x => `<div class="card stack"><h4>ข้อ ${x.n}. ${esc(x.title)}</h4>${x.parts.map(p => {
        const full = Number(p.got) >= Number(p.points), none = Number(p.got) <= 0;
        return `<div class="item"><div class="row between"><span>${esc(p.label || 'คำตอบ')}</span>
          <span class="badge ${full ? 'ok' : none ? 'bad' : 'warn'}">${full ? '✓ ถูก' : none ? '✗ ผิด' : 'ได้บางส่วน'} · ${num(p.got)}/${num(p.points)}</span></div>
          <div class="small dim">คำตอบของคุณ: ${esc(ansText(p.answer))}</div></div>`;
      }).join('')}</div>`).join('') || '<div class="card empty">ไม่มีข้อมูล</div>'}</div>`, { wide: true });
  }

  function quizCard(q) {
    const done = q.attempts.length;
    const best = done ? Math.max(...q.attempts.map(a => Number(a.score))) : null;
    return `<div class="card stack">
      <div class="row between"><h3 class="grow">${esc(q.title)}</h3>
        <span class="badge ${done ? 'ok' : 'warn'}">ทำแล้ว ${done}/${q.max_attempts} ครั้ง</span></div>
      ${q.description ? `<div class="small dim">${esc(q.description)}</div>` : ''}
      <div class="small dim">${q.questions} ข้อ · ${num(q.points)} คะแนน</div>
      ${quizDl(q.id) ? `<div class="small ${quizDl(q.id).closed ? 'dl-bad' : daysLeft(quizDl(q.id).due) <= 2 ? 'dl-warn' : 'dim'}">⏰ กำหนดส่ง ${esc(thDate(quizDl(q.id).due))} · ${esc(dueText(quizDl(q.id).due))}</div>` : ''}
      ${best !== null ? `<div><div class="small">ได้สูงสุด</div><div class="big">${num(best)}<span class="small dim"> / ${num(q.points)}</span></div>${dots(best, Number(q.points))}</div>` : ''}
      ${q.attempts.map(a => `<div class="item small row between"><span>ครั้งที่ ${a.no}: <b>${num(a.score)}/${num(a.max)}</b> · ใช้เวลา ${clock(a.seconds)}</span><button class="btn sm" data-review="${esc(q.id)}" data-no="${a.no}">ดูว่าผิดข้อไหน</button></div>`).join('')}
      <button class="btn primary" data-quiz="${esc(q.id)}" ${canDo(q) ? '' : 'disabled'}>
        ${q.status !== 'open' ? 'ปิดแล้ว' : quizDl(q.id)?.closed ? 'หมดเวลาแล้ว' : q.resume ? 'ทำต่อ' : done >= q.max_attempts ? 'ครบจำนวนครั้งแล้ว' : 'เริ่มทำ'}</button>
    </div>`;
  }

  function draw() {
    const s = data.subjects.find(x => x.id === subjectId);
    const posts = subjectPosts();
    const picker = view === 'news' || data.subjects.length < 1 ? '' : `<div class="tabs">${data.subjects.map(x =>
      `<button class="tab ${x.id === subjectId ? 'on' : ''}" data-subject="${esc(x.id)}"><span class="pin" style="background:${esc(x.color)}"></span>${esc(x.code)}</button>`).join('')}</div>`;
    let body;
    if (view === 'news') body = `<div class="card" id="cal"></div><div class="card"><h3 style="margin-bottom:12px">ประกาศ</h3><div class="list">${newsHtml(posts)}</div></div>`;
    else if (!s) body = '<div class="card empty">ยังไม่ได้ลงทะเบียนในรายวิชาใด กรุณาแจ้งครูผู้สอน</div>';
    else if (view === 'quiz') body = `<h2 class="center">${esc(s.name)}</h2>${activities(s)}`;
    else if (view === 'video') body = `<h2 class="center">${esc(s.name)}</h2>${videosView(s)}`;
    else body = homeView(s, `<div class="hubsub">${picker}<div class="center small dim">${esc(s.name)}${s.credit ? ' · ' + esc(s.credit) : ''}</div></div>`);

    const n = waitingQ(), nv = waitingV(), nl = liveOpen();
    const navBtn = (id, icon, label, count) => `<button data-nav="${id}" class="${view === id ? 'on' : ''}" ${view === id ? 'aria-current="page"' : ''}>${ICON[icon]}${label}${count ? `<span class="count">${count}</span>` : ''}</button>`;
    const liveBtn = `<button data-route="live">${ICON.live}Quiz Live${nl ? `<span class="count">${nl}</span>` : ''}</button>`;
    $('#app').className = 'has-nav';
    $('#app').innerHTML = `<div class="stack column">${view === 'home' && s ? '' : picker}${body}</div>
      <nav class="nav">${navBtn('news', 'calendar', 'ปฏิทิน')}${navBtn('home', 'home', 'คะแนน')}${navBtn('quiz', 'quiz', 'กิจกรรม', n)}${navBtn('video', 'video', 'วิดีโอ', nv)}${liveBtn}</nav>`;

    const go = v => { view = v; draw(); window.scrollTo(0, 0); };
    $$('[data-nav]').forEach(b => b.onclick = () => go(b.dataset.nav));
    $$('[data-go]').forEach(b => b.onclick = () => go(b.dataset.go));
    $$('[data-attendance]').forEach(b => b.onclick = () => LiveStudent.attendancePage());
    $$('[data-docs]').forEach(b => b.onclick = () => docsModal(s));
    $$('[data-teacher]').forEach(b => b.onclick = () => teacherModal());
    $$('[data-media]').forEach(b => b.onclick = () => mediaModal());
    $$('[data-rank]').forEach(b => b.onclick = () => rankModal(s));
    $$('[data-bonus]').forEach(b => b.onclick = () => bonusModal(s));
    $$('[data-works]').forEach(b => b.onclick = () => worksModal(s));
    $$('[data-route]').forEach(b => b.onclick = () => App.go(b.dataset.route));
    $$('[data-subject]').forEach(b => b.onclick = () => { subjectId = b.dataset.subject; draw(); });
    $$('[data-period]').forEach(b => b.onclick = () => itemsModal(s, Number(b.dataset.period)));
    $$('[data-quiz]').forEach(b => b.onclick = () => Quiz.intro(s.quizzes.find(q => q.id === b.dataset.quiz)));
    $$('[data-fixreq]').forEach(b => b.onclick = () => requestForm('fix', data.student, p => Api.rpc('student_request_fix', { p_token: Store.token, p })));
    $$('[data-review]').forEach(b => b.onclick = () => busy(b, () => reviewModal(s.quizzes.find(q => q.id === b.dataset.review), Number(b.dataset.no))));
    if (view === 'news') bindCalendar($('#cal'), [...posts, ...deadlineEvents()]);
  }

  async function home() {
    data = await Api.rpc('student_home', { p_token: Store.token });
    alerts = await Api.rpc('student_att_alerts', { p_token: Store.token }).catch(() => []);
    dl = await Api.rpc('student_deadlines', { p_token: Store.token }).catch(() => ({ today: '', quizzes: [] }));
    works = await Api.rpc('student_assignments', { p_token: Store.token }).catch(() => []);
    lines = await Api.rpc('student_line_links', { p_token: Store.token }).catch(() => []);
    tinfo = await Api.rpc('student_teacher_info', { p_token: Store.token }).catch(() => null);
    const u = data.student;
    if (!data.subjects.some(s => s.id === subjectId)) subjectId = data.subjects[0]?.id || null;
    document.title = data.settings.site || 'EduSphere by TE.KET';
    const seenKey = 'ph-news-seen';
    const newsPosts = () => data.posts.filter(p => p.kind === 'news');
    const attKey = a => a.id + ':' + a.n + '/' + a.t;
    const attSeen = () => { try { return JSON.parse(localStorage.getItem('ph-att-seen') || '[]'); } catch { return []; } };
    const dlKey = i => 'dl:' + i.id + ':' + i.due + ':' + daysLeft(i.due);
    const hidKey = 'ph-bell-hidden';
    const hidden = () => { try { return JSON.parse(localStorage.getItem(hidKey) || '[]'); } catch { return []; } };
    const hide = k => { const h = hidden().filter(x => x !== k); h.push(k); try { localStorage.setItem(hidKey, JSON.stringify(h.slice(-300))); } catch { /* เต็มก็ไม่เป็นไร */ } };
    const postKey = p => 'p:' + p.id;
    const liveKey = l => 'lv:' + l.id;
    const vis = k => !hidden().includes(k);
    // แจ้งเตือนเรื่องแบบฝึกหัด: ครูตรวจแล้ว / ส่งกลับให้แก้ / ครูทวงงาน / ใกล้ครบกำหนด (ใช้ข้อมูลที่โหลดไว้แล้ว ไม่ขอเพิ่ม)
    const ago = t => t ? (Date.now() - new Date(t).getTime()) / 864e5 : 999;
    const workNotes = () => { const out = [];
      works.forEach(w => { const m = w.mine, subj = '[' + subjCode(w.subject_id) + '] ' + w.title;
        if (m && m.status === 'checked' && ago(m.checked_at) <= 14) out.push({ k: 'wc:' + w.id + ':' + m.checked_at, icon: '✅', head: 'ครูตรวจงานแล้ว · ' + subj, line: m.score != null ? 'ได้ ' + m.score + (w.item_max ? ' / ' + w.item_max : '') + ' คะแนน' : '' });
        if (m && m.status === 'returned' && ago(m.submitted_at) <= 30) out.push({ k: 'wr:' + w.id + ':' + m.submitted_at, icon: '↩️', head: 'ครูส่งกลับให้แก้ · ' + subj, line: m.note || 'แก้ไขแล้วส่งใหม่' });
        if (w.nudged_at && ago(w.nudged_at) <= 14) out.push({ k: 'wn:' + w.id + ':' + w.nudged_at, icon: '📣', head: 'ครูทวงงาน · ' + subj, line: w.due ? 'กำหนดส่ง ' + thDate(w.due) + ' · ' + dueText(w.due) : 'ยังไม่ได้ส่ง' });
        if (w.can_submit && w.due && (!m || m.status === 'returned') && daysLeft(w.due) <= 2 && daysLeft(w.due) >= 0) out.push({ k: 'wd:' + w.id + ':' + w.due, icon: '⏰', head: 'แบบฝึกหัดใกล้ครบกำหนด · ' + subj, line: 'กำหนดส่ง ' + thDate(w.due) + ' · ' + dueText(w.due) }); });
      return out.filter(x => vis(x.k)); };
    const liveShown = () => liveNow.filter(l => vis(liveKey(l)));
    const unread = () => { const seen = localStorage.getItem(seenKey) || ''; const s2 = attSeen();
      return newsPosts().filter(p => vis(postKey(p)) && p.created_at > seen).length + alerts.filter(a => vis(attKey(a)) && !s2.includes(attKey(a))).length
        + soon().filter(i => vis(dlKey(i)) && !s2.includes(dlKey(i))).length + workNotes().filter(x => !s2.includes(x.k)).length + liveShown().length; };
    const bellDot = () => { const n = unread(); return n ? `<span class="dot">${n > 9 ? '9+' : n}</span>` : ''; };
    header(fullName(u), `ชั้น ${roomOf(u)} เลขที่ ${u.no ?? '-'} · ${u.sid}`,
      `<button class="round" id="bell" aria-label="แจ้งเตือนข่าวสาร" title="ข่าวสาร">${ICON.bell}${bellDot()}</button>`,
      topAvatar(u),
      `<button class="round" id="out" aria-label="ออกจากระบบ" title="ออกจากระบบ">${ICON.logout}</button>`, true);
    $$('#top .logo img').forEach(i => { i.onerror = () => i.replaceWith(document.createTextNode(i.dataset.ch || '?')); });
    const item = (k, inner) => `<div class="bell-it" data-k="${esc(k)}"><button class="bell-x" data-del aria-label="ลบการแจ้งเตือนนี้" title="ลบ">${ICON.close}</button>${inner}</div>`;
    const liveAlert = l => item(liveKey(l), '<div class="news-item lv-alert"><div class="row between"><b>🔴 ครูกำลังไลฟ์ Quiz Live · ' + esc(l.title) + '</b><span class="badge lv-onair">● สด</span></div>' +
      '<div class="small">' + esc(l.subject || '') + '</div><div style="margin-top:8px"><button class="btn primary" data-golive>เข้าห้อง</button></div></div>');
    const openBell = () => {
      const liveHtml = liveShown().map(liveAlert).join('');
      const attHtml = alerts.filter(a => vis(attKey(a))).map(a => item(attKey(a), '<div class="news-item"><div class="row between"><b>⚠️ เวลาเรียนไม่ถึง 80% · ' + esc(a.code) + ' ' + esc(a.name) + '</b><span class="badge lv-onair">' + a.pct + '%</span></div>' +
        '<div class="small">เข้าเรียน ' + a.n + ' จาก ' + a.t + ' คาบ (ไม่ได้เข้าเรียน ' + (a.t - a.n) + ' คาบ รวมลากิจ/ลาป่วย/กิจกรรม/ขาด) · ต้องชดเชยด้วยการดูวิดีโอที่ครูเปิดให้' + (a.per ? ' (ประมาณ ' + a.per + ' นาทีต่อ 1 คาบ ชดเชยแล้ว ' + a.covered + ' คาบ)' : '') + '</div></div>')).join('');
      const dlHtml = soon().filter(i => vis(dlKey(i))).map(i => item(dlKey(i), '<div class="news-item"><div class="row between"><b>⏰ ใกล้หมดเวลา · [' + esc(subjCode(i.subject_id)) + '] ' + esc(i.title) + '</b></div><div class="small">กำหนดส่ง ' + esc(thDate(i.due)) + ' · ' + esc(dueText(i.due)) + '</div></div>')).join('');
      const posts = newsPosts().filter(p => vis(postKey(p)));
      const newsHtml2 = posts.map(p => item(postKey(p), `<div class="news-item"><div class="row between"><b>${esc(p.title)}</b></div>
        <div class="small" style="white-space:pre-line">${esc(p.body)}</div>${newsExtra(p)}</div>`)).join('');
      const wkHtml = workNotes().map(x => item(x.k, '<div class="news-item"><div class="row between"><b>' + x.icon + ' ' + esc(x.head) + '</b></div><div class="small">' + esc(x.line) + '</div><div style="margin-top:8px"><button class="btn sm" data-gowork>ไปที่แบบฝึกหัด</button></div></div>')).join('');
      const any = liveHtml || wkHtml || dlHtml || attHtml || newsHtml2;
      const dlg = modal('ข่าวสาร', liveHtml + wkHtml + dlHtml + attHtml + newsHtml2 + (any ? '<div class="small dim center" style="margin-top:10px">กดค้างที่รายการ (หรือกดปุ่ม ✕) เพื่อลบออกจากการแจ้งเตือน</div>' : '<div class="empty">ยังไม่มีข่าวสาร</div>'));
      localStorage.setItem('ph-att-seen', JSON.stringify([...alerts.map(attKey), ...soon().map(dlKey), ...workNotes().map(x => x.k)]));
      const latest = newsPosts().map(p => p.created_at).sort().pop();
      if (latest) localStorage.setItem(seenKey, latest);
      liveNow.forEach(l => { sessionStorage.setItem('ph-live-seen', JSON.stringify([...new Set([...JSON.parse(sessionStorage.getItem('ph-live-seen') || '[]'), l.id])])); });
      liveBanner();
      $('#bell .dot')?.remove();
      // ลบ: กดปุ่ม ✕ หรือกดค้างที่รายการ
      const drop = el => { hide(el.dataset.k); el.classList.add('gone'); setTimeout(() => el.remove(), 200); liveBanner(); };
      document.querySelectorAll('.bell-it').forEach(el => {
        el.querySelector('[data-del]').onclick = () => drop(el);
        el.querySelector('[data-gowork]')?.addEventListener('click', () => dlg.close());
        el.querySelector('[data-golive]')?.addEventListener('click', () => { dlg.close(); App.go('live'); });
        let t = null, moved = false, x0 = 0, y0 = 0;
        const clear = () => { clearTimeout(t); t = null; el.classList.remove('pressing'); };
        el.addEventListener('pointerdown', e => { if (e.target.closest('button,a')) return; moved = false; x0 = e.clientX; y0 = e.clientY; el.classList.add('pressing'); t = setTimeout(() => { t = null; if (!moved) { if (navigator.vibrate) navigator.vibrate(20); drop(el); } }, 650); });
        el.addEventListener('pointermove', e => { if (Math.abs(e.clientX - x0) > 8 || Math.abs(e.clientY - y0) > 8) { moved = true; clear(); } });
        ['pointerup', 'pointercancel', 'pointerleave'].forEach(ev => el.addEventListener(ev, clear));
        el.addEventListener('contextmenu', e => e.preventDefault());
      });
    };
    $('#bell').onclick = openBell;
    // แจ้งเตือนสีแดงเมื่อครูเปิดไลฟ์ Quiz Live: ถามเซิร์ฟเวอร์เบา ๆ ทุก 30 วินาที (ส่งแค่เวอร์ชัน ถ้าไม่เปลี่ยนจะตอบสั้นมาก)
    const liveSeen = () => { try { return JSON.parse(sessionStorage.getItem('ph-live-seen') || '[]'); } catch { return []; } };
    function liveBanner() {
      document.getElementById('live-alert')?.remove();
      const fresh = liveShown().filter(l => !liveSeen().includes(l.id));
      const dot = () => { const bt = $('#bell'); if (!bt) return; bt.querySelector('.dot')?.remove(); const h = bellDot(); if (h) bt.insertAdjacentHTML('beforeend', h); };
      dot();
      if (!fresh.length) return;
      const l = fresh[0];
      const el = document.createElement('div');
      el.id = 'live-alert'; el.setAttribute('role', 'alert');
      el.innerHTML = '<span class="lv-ping" aria-hidden="true"></span><div class="grow"><b>🔴 ครูกำลังไลฟ์ Quiz Live</b><small>' + esc(l.title) + (l.subject ? ' · ' + esc(l.subject) : '') + '</small></div><button class="btn" data-join>เข้าห้อง</button><button class="lv-x" data-x aria-label="ปิด">' + ICON.close + '</button>';
      document.body.appendChild(el);
      el.querySelector('[data-join]').onclick = () => { el.remove(); App.go('live'); };
      el.querySelector('[data-x]').onclick = () => { sessionStorage.setItem('ph-live-seen', JSON.stringify([...liveSeen(), ...fresh.map(x => x.id)])); liveBanner(); };
    }
    async function livePoll() {
      clearTimeout(liveTimer);
      if (!document.getElementById('bell')) { document.getElementById('live-alert')?.remove(); return; }   // ออกจากหน้านักเรียนแล้ว
      try {
        if (!document.hidden && Store.token) {
          if (++workTick % 5 === 0) await refreshWorks();
          const r = await Api.rpc('live_find', { p_token: Store.token, p_known: liveVer, p_quiz: false });
          if (!r.same) { liveVer = r.v; liveNow = r.sessions || []; liveBanner(); }
        }
      } catch (e) { /* ครั้งหน้าลองใหม่ */ }
      liveTimer = setTimeout(livePoll, 30000);
    }
    const refreshWorks = async () => { try { works = await Api.rpc('student_assignments', { p_token: Store.token }); liveBanner(); } catch (e) { /* ครั้งหน้า */ } };
    let workTick = 0;
    liveNow = []; liveVer = '';
    livePoll();
    if (!visBound) { visBound = true; document.addEventListener('visibilitychange', () => { if (!document.hidden && document.getElementById('bell')) { workTick = 4; livePoll(); } }); }
    $('#out').onclick = () => busy($('#out'), async () => {
      await Api.rpc('student_logout', { p_token: Store.token });
      Store.token = null; subjectId = null; view = 'home';
      App.go('');
    });
    draw();
  }

  return { landing, home };
})();
