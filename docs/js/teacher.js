// ฝั่งครู: สมุดคะแนน นักเรียน รายวิชา ข่าว/ปฏิทิน ตั้งค่า (แบบทดสอบอยู่ใน editor.js)
const Teacher = (() => {
  const TABS = [['scores', 'สมุดคะแนน'], ['work', 'แบบฝึกหัด'], ['quizzes', 'แบบทดสอบ'], ['videos', 'วิดีโอควิซ'], ['live', 'ควิซสด'], ['attend', 'เช็คชื่อ'], ['students', 'นักเรียน'], ['requests', 'คำร้อง'], ['docs', 'เอกสาร'], ['media', 'คลังสื่อ'], ['bonus', 'คะแนนพิเศษ'], ['subjects', 'รายวิชา'], ['posts', 'ข่าว / ปฏิทิน'], ['settings', 'ตั้งค่า']];
  let db = null, tab = 'scores', subjectId = '', room = '', reqCount = 0;
  let workWait = 0, workTimer = 0;
  const setWorkBadge = () => { document.querySelectorAll('[data-tab=work]').forEach(b => b.innerHTML = 'แบบฝึกหัด' + (workWait ? ` <span class="badge warn" title="งานรอตรวจ">รอตรวจ ${workWait}</span>` : '')); };
  const pollWork = async () => {
    if (document.hidden || !document.querySelector('[data-tab=work]')) return;
    try { const l = await Api.rpc('teacher_work_waiting'); const n = l.reduce((t, x) => t + Number(x.waiting), 0); if (n !== workWait) { workWait = n; setWorkBadge(); } } catch (e) { /* ไม่เป็นไร ลองใหม่รอบหน้า */ }
  };
  const setReqBadge = () => { document.querySelectorAll('[data-tab=requests]').forEach(b => b.innerHTML = 'คำร้อง' + (reqCount ? ` <span class="badge warn">${reqCount}</span>` : ''));};

  const load = async () => {
    db = await Api.rpc('teacher_data');
    reqCount = await Api.rpc('teacher_request_count').catch(() => 0);
    setReqBadge();
    if (!db.subjects.some(s => s.id === subjectId)) subjectId = db.subjects[0]?.id || '';
  };
  const reload = async () => { await load(); draw(); };
  const rooms = list => [...new Set(list.map(roomOf))].sort((a, b) => a.localeCompare(b, 'th', { numeric: true }));
  const enrolled = sid => new Set(db.enrollments.filter(e => e[0] === sid).map(e => e[1]));
  const subjectOptions = cur => db.subjects.map(s => `<option value="${esc(s.id)}" ${s.id === cur ? 'selected' : ''}>${esc(s.code)} · ${esc(s.name)}</option>`).join('');

  // ฟอร์มในหน้าต่าง: คืนค่าจาก name="" ของแต่ละช่อง
  function formModal(title, html, onSave, opts = {}) {
    const m = modal(title, `<form class="form" id="mf">${html}</form>`, {
      wide: opts.wide, foot: '<button class="btn" data-close>ยกเลิก</button><button class="btn primary" form="mf">บันทึก</button>'
    });
    const form = $('#mf', m.el);
    form.onsubmit = e => {
      e.preventDefault();
      const values = {};
      $$('[name]', form).forEach(f => values[f.name] = f.type === 'checkbox' ? f.checked : f.value);
      busy($('button[form=mf]', m.el), async () => {
        if (await onSave(values) === false) return;
        m.close();
        toast('บันทึกแล้ว', 'ok');
        await reload();
      });
    };
    return m;
  }
  const field = (label, name, value = '', attrs = '', full = false) =>
    `<div class="${full ? 'full' : ''}"><label class="f">${label}</label><input name="${name}" value="${esc(value)}" ${attrs}></div>`;

  async function remove(kind, id, text) {
    if (!await ask(text, { ok: 'ลบ', danger: true })) return;
    await busy(null, async () => { await Api.rpc('teacher_delete', { p_kind: kind, p_id: id }); toast('ลบแล้ว', 'ok'); await reload(); });
  }

  /* ---------------- สมุดคะแนน ---------------- */
  function itemForm(item) {
    const i = item || { period: 1, max_score: 10, visible: true };
    const fixed = !!(item && item.part && (item.period === 2 || item.period === 4));
    formModal(item ? 'แก้รายการคะแนน' : 'เพิ่มรายการคะแนน', `
      ${fixed ? `<div class="full card" style="padding:12px"><b>${esc(i.title)}</b><div class="small dim">${PERIODS[i.period - 1]} · ${PARTS[i.part]} · คะแนนเต็ม ${num(i.max_score)} (รายการสอบคงที่ แก้ชื่อ/คะแนนเต็มหรือลบไม่ได้ แก้ได้เฉพาะกำหนดส่ง รายละเอียด และการให้นักเรียนเห็น)</div>
        <input type="hidden" name="title" value="${esc(i.title)}"><input type="hidden" name="period" value="${i.period}"><input type="hidden" name="part" value="${i.part}"><input type="hidden" name="max_score" value="${i.max_score}"></div>` : `
      ${field('ชื่อรายการ', 'title', i.title, 'required', true)}
      <div><label class="f">ช่วง (คะแนนเต็มของช่วงตายตัว) · สอบกลางภาค / ปลายภาคสร้างให้อัตโนมัติแล้ว</label><select name="period">${[1, 3].map(k => {
        const used = db.items.filter(x => x.subject_id === subjectId && x.period === k && x.id !== i.id).reduce((t, x) => t + Number(x.max_score), 0);
        return `<option value="${k}" ${i.period === k ? 'selected' : ''}>${PERIODS[k - 1]} · เต็ม ${PERIOD_MAX[k - 1]} (ใช้แล้ว ${num(used)})</option>`;
      }).join('')}</select></div>
      ${field('คะแนนเต็ม', 'max_score', i.max_score, 'type="number" step="any" min="0.5" required')}`}
      ${field('กำหนดส่ง (เลยวันนี้ นักเรียนทำแบบทดสอบที่ผูกไว้ไม่ได้)', 'due', i.due || '', 'type="date"')}
      <fieldset class="full checks" ${fixed ? 'hidden style="display:none"' : ''}><legend class="f">ดึงคะแนนจากแบบทดสอบ (ติ๊กได้หลายชุด)</legend>
                ${db.quizzes.filter(x => x.subject_id === subjectId).map(x => { const link = (i.quizzes || []).find(l => l.id === x.id); return `<div class="qrow"><label class="check"><input type="checkbox" data-quiz="${esc(x.id)}" ${link ? 'checked' : ''}> ${esc(x.title)}</label><label class="qpts"><input type="number" min="1" max="100" step="1" inputmode="numeric" data-qp="${esc(x.id)}" value="${link ? link.points : 5}" aria-label="คะแนนที่ให้"><span>คะแนน</span></label></div>`; }).join('') || '<div class="small dim">วิชานี้ยังไม่มีแบบทดสอบ</div>'}
        <div class="small dim">ติ๊กแล้วใส่ว่าแบบทดสอบชุดนั้นให้กี่คะแนน (จำนวนเต็ม) เช่น ชุดเต็ม 20 ให้ 5 คะแนน = ทำได้ 20/20 ได้ 5, ทำได้ 10/20 ได้ 3 (ปัดเศษ) · คะแนนเต็มของรายการ = ผลรวมคะแนนที่ให้ · ชุดที่ยังไม่ได้ทำนับ 0 · ไม่ติ๊กเลย = ครูกรอกเอง</div></fieldset>
      <div class="full"><label class="f">รายละเอียด</label><textarea name="description" rows="2">${esc(i.description || '')}</textarea></div>
      <label class="check full"><input type="checkbox" name="visible" ${i.visible ? 'checked' : ''}> ให้นักเรียนเห็น</label>
      ${item && !fixed ? '<div class="full"><button type="button" class="btn red sm" id="del">ลบรายการนี้</button></div>' : ''}`,
      v => {
        const quizzes = $$('[data-quiz]:checked', $('#mf')).map(c => ({ id: c.dataset.quiz, points: Number($('[data-qp="' + c.dataset.quiz + '"]', $('#mf')).value) }));
        if (quizzes.some(q => !Number.isInteger(q.points) || q.points < 1 || q.points > 100)) { toast('คะแนนของแบบทดสอบแต่ละชุดต้องเป็นจำนวนเต็ม 1–100', 'bad'); return false; }
        return Api.rpc('teacher_save_item', { p: { ...v, quizzes, video_id: '', id: i.id || '', subject_id: subjectId, sort: i.sort || 0 } });
      });
    const sync = () => {
      const on = $$('[data-quiz]:checked', $('#mf')), box = $('#mf [name=max_score]');
      $$('[data-qp]', $('#mf')).forEach(p => { p.disabled = !$('[data-quiz="' + p.dataset.qp + '"]', $('#mf')).checked; });
      box.readOnly = on.length > 0;
      if (on.length) box.value = on.reduce((t, c) => t + (Number($('[data-qp="' + c.dataset.quiz + '"]', $('#mf')).value) || 0), 0);
    };
    $('#mf').addEventListener('input', sync); $('#mf').addEventListener('change', sync); sync();
    if (item && !fixed) $('#del').onclick = () => remove('item', i.id, `ลบ "${i.title}" และคะแนนที่กรอกไว้ทั้งหมดของรายการนี้`);
  }

  function pasteScores(items) {
    const m = modal('วางคะแนนจาก Excel', `<div class="stack">
      <div><label class="f">รายการคะแนน</label><select id="ps-item">${items.map(i => `<option value="${esc(i.id)}">${PERIODS[i.period - 1]} · ${esc(i.title)} (เต็ม ${num(i.max_score)})</option>`).join('')}</select></div>
      <div><label class="f">บรรทัดละคน: รหัสนักเรียน เว้นวรรคหรือแท็บ แล้วตามด้วยคะแนน</label><textarea id="ps-text" rows="10" placeholder="66101  8&#10;66102  9.5"></textarea></div></div>`,
      { foot: '<button class="btn" data-close>ยกเลิก</button><button class="btn primary" id="ps-save">บันทึก</button>' });
    $('#ps-save', m.el).onclick = e => busy(e.target, async () => {
      const item = $('#ps-item', m.el).value, known = enrolled(subjectId), rows = [], bad = [];
      $('#ps-text', m.el).value.split('\n').map(l => l.trim()).filter(Boolean).forEach(line => {
        const [sid, score] = line.split(/[\s,]+/);
        if (known.has(sid) && score !== undefined && !isNaN(score)) rows.push({ item_id: item, sid, score }); else bad.push(line);
      });
      if (bad.length) return toast(`ยังไม่บันทึก มีบรรทัดผิด ${bad.length} บรรทัด เช่น "${bad[0]}" (รหัสไม่อยู่ในวิชา หรือไม่มีคะแนน)`, 'bad');
      await Api.rpc('teacher_set_scores', { p_rows: rows });
      m.close(); toast(`บันทึก ${rows.length} คน`, 'ok'); draw();
    });
  }

  function csv(name, rows) {
    // กันสูตรใน Excel: ค่าที่ขึ้นต้นด้วย = + - @ ถูกนำหน้าด้วย '
    const cell = v => { let s = String(v ?? ''); if (/^[=+\-@]/.test(s)) s = "'" + s; return `"${s.replace(/"/g, '""')}"`; };
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(['﻿' + rows.map(r => r.map(cell).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' }));
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  async function scoresTab(box) {
    if (!subjectId) { box.innerHTML = '<div class="card empty">ยังไม่มีรายวิชา ไปที่แท็บ "รายวิชา" เพื่อเพิ่ม</div>'; return; }
    const book = await Api.rpc('teacher_gradebook', { p_subject: subjectId });
    const ids = enrolled(subjectId);
    const all = db.students.filter(s => ids.has(s.sid));
    if (room && !rooms(all).includes(room)) room = '';
    const list = all.filter(s => !room || roomOf(s) === room);
    const items = db.items.filter(i => i.subject_id === subjectId);
    const quiz = sid => book[sid]?._quiz || null;
    const total = sid => items.reduce((t, i) => t + Number(book[sid]?.[i.id]?.score || 0), 0) + Number(quiz(sid)?.score || 0);
    const planned = p => items.filter(i => i.period === p).reduce((t, i) => t + Number(i.max_score), 0);
    const plan = PERIODS.map((p, k) => `${p} <b>${num(planned(k + 1))}/${PERIOD_MAX[k]}</b>`).join(' · ');
    box.innerHTML = `<div class="stack">
      <div class="row no-print">
        <select id="sub" style="width:auto;max-width:100%">${subjectOptions(subjectId)}</select>
        <select id="room" style="width:auto"><option value="">ทุกห้อง (${all.length} คน)</option>${rooms(all).map(r => `<option ${r === room ? 'selected' : ''}>${esc(r)}</option>`).join('')}</select>
        <button class="btn" id="add">+ รายการคะแนน</button>
        <button class="btn" id="paste" ${items.length ? '' : 'disabled'}>วางจาก Excel</button>
        <button class="btn" id="csv">ส่งออก CSV</button>
        <button class="btn" id="print">พิมพ์</button>
        <button class="btn primary" id="save" disabled>บันทึกคะแนนที่แก้</button>
      </div>
      <div class="small dim no-print">ตัวเลขสีฟ้า = คะแนนอัตโนมัติจากแบบทดสอบ พิมพ์ทับได้ ลบออกจะกลับไปใช้อัตโนมัติ · กดหัวคอลัมน์เพื่อแก้รายการ</div>
      <div class="small no-print">คะแนนที่วางแผนไว้ในแต่ละช่วง (เต็มตายตัว): ${plan} · Quiz Live <b>10</b> (คะแนนเสริม) · แสดงให้นักเรียนเต็ม <b>100</b> รวมได้ถึง 110</div>
      <div class="wrap scorewrap"><table><thead><tr><th class="num">เลขที่</th><th class="sticky">ชื่อ</th><th>ห้อง</th>
        ${items.map(i => `<th class="num"><button class="btn sm" data-item="${esc(i.id)}">${esc(i.title)}<br><span class="small dim">${PERIODS[i.period - 1]} · ${num(i.max_score)}${i.visible ? '' : ' · ซ่อน'}</span></button></th>`).join('')}
        <th class="num">Quiz Live<br><span class="small dim">เต็ม 10</span></th><th class="num">รวม<br><span class="small dim">เต็ม 100 (+10)</span></th></tr></thead><tbody>
        ${list.map(s => `<tr><td class="num">${esc(s.no ?? '')}</td><td class="sticky">${esc(fullName(s))}<div class="small dim">${esc(s.sid)}</div></td><td>${esc(roomOf(s))}</td>
          ${items.map(i => {
            const c = book[s.sid]?.[i.id] || {};
            const manual = c.manual ? num(c.score) : '';
            const auto = !c.manual && c.score !== null && c.score !== undefined ? num(c.score) : '';
            return `<td class="num"><input class="cell" inputmode="decimal" data-sid="${esc(s.sid)}" data-id="${esc(i.id)}" data-old="${manual}" value="${manual}" placeholder="${auto}" aria-label="${esc(fullName(s) + ' ' + i.title)}"></td>`;
          }).join('')}
          <td class="num" title="${quiz(s.sid) ? `${num(quiz(s.sid).points)} แต้ม จากสูงสุดในห้อง ${num(quiz(s.sid).top)}` : ''}">${quiz(s.sid) ? num(quiz(s.sid).score) : '-'}</td>
          <td class="num"><b>${num(total(s.sid))}</b></td></tr>`).join('') || `<tr><td colspan="${items.length + 5}" class="empty">ยังไม่มีนักเรียนในวิชานี้ เพิ่มที่แท็บ "นักเรียน"</td></tr>`}
        </tbody></table></div></div>`;
    $('#sub').onchange = e => { subjectId = e.target.value; room = ''; draw(); };
    $('#room').onchange = e => { room = e.target.value; draw(); };
    $('#add').onclick = () => itemForm();
    $('#paste').onclick = () => pasteScores(items);
    $('#print').onclick = () => window.print();
    $$('[data-item]').forEach(b => b.onclick = () => itemForm(items.find(i => i.id === b.dataset.item)));
    const changed = () => $$('input.cell').filter(c => c.value.trim() !== c.dataset.old);
    $('table', box).oninput = e => {
      e.target.classList.toggle('changed', e.target.value.trim() !== e.target.dataset.old);
      $('#save').disabled = !changed().length;
    };
    $('#save').onclick = e => busy(e.target, async () => {
      const rows = changed().map(c => ({ item_id: c.dataset.id, sid: c.dataset.sid, score: c.value.trim() === '' ? null : c.value.trim() }));
      if (rows.some(r => r.score !== null && isNaN(r.score))) return toast('คะแนนต้องเป็นตัวเลข', 'bad');
      await Api.rpc('teacher_set_scores', { p_rows: rows });
      toast(`บันทึก ${rows.length} ช่อง`, 'ok'); draw();
    });
    $('#csv').onclick = () => {
      const s = db.subjects.find(x => x.id === subjectId);
      csv(`คะแนน_${s.code}_${(room || 'ทุกห้อง').replace('/', '-')}.csv`, [
        ['ห้อง', 'เลขที่', 'รหัส', 'ชื่อ', ...items.map(i => `${i.title} (${PERIODS[i.period - 1]} ${num(i.max_score)})`), 'Quiz Live (10)', 'รวม (เต็ม 100 +10)'],
        ...list.map(st => [roomOf(st), st.no, st.sid, fullName(st), ...items.map(i => book[st.sid]?.[i.id]?.score ?? ''), quiz(st.sid)?.score ?? '', total(st.sid)])]);
    };
  }

  /* ---------------- นักเรียน ---------------- */
  const ROSTER = ['sid', 'cid', 'no', 'grade', 'room', 'prefix', 'first_name', 'last_name', 'nickname'];
  function parseRoster(text) {
    const rows = [], bad = [];
    text.split('\n').map(l => l.trim()).filter(Boolean).forEach((line, i) => {
      // คัดลอกจาก Excel คั่นด้วยแท็บ หรือพิมพ์คั่นด้วย -
      const linkM = line.match(/https?:\/\/\S+/);
      const link = linkM ? linkM[0].replace(/[),.;]+$/, '') : '';
      const rest = linkM ? line.replace(linkM[0], '').replace(/[-\t\s]+$/, '') : line;
      const p = (rest.includes('\t') ? rest.split('\t') : rest.split('-')).map(x => x.trim());
      if (p.length < 8 || p.length > 9) bad.push(`บรรทัด ${i + 1}: มี ${p.length} ช่อง (ต้องมี 9)`);
      else if (link && !/^https:\/\//i.test(link)) bad.push(`บรรทัด ${i + 1}: ลิงก์รูปต้องขึ้นต้นด้วย https://`);
      else rows.push({ ...Object.fromEntries(ROSTER.map((k, j) => [k, p[j] || ''])), photo: link ? Photo.drive(link) : '' });
    });
    return { rows, bad };
  }

  function studentForm(s) {
    const v = s || { grade: 'ม.6', room: '1', prefix: '' };
    formModal(s ? 'แก้ข้อมูลนักเรียน' : 'เพิ่มนักเรียน', `
      ${field('รหัสนักเรียน 5 หลัก', 'sid', v.sid, `inputmode="numeric" pattern="[0-9]{5}" maxlength="5" required ${s ? 'readonly' : ''}`)}
      ${field(s ? 'เลขบัตรใหม่ (เว้นว่าง = ไม่เปลี่ยน)' : 'เลขบัตรประชาชน 13 หลัก', 'cid', '', `maxlength="13" autocomplete="off" ${s ? '' : 'required'}`)}
      ${field('ชั้น', 'grade', v.grade, 'required')}${field('ห้อง', 'room', v.room, 'required')}
      ${field('เลขที่', 'no', v.no ?? '', 'inputmode="numeric"')}${field('คำนำหน้า', 'prefix', v.prefix)}
      ${field('ชื่อ', 'first_name', v.first_name, 'required')}${field('สกุล', 'last_name', v.last_name)}
      ${field('ชื่อเล่น', 'nickname', v.nickname)}
      <div class="full"><label class="f">เรียนวิชา</label>${db.subjects.map(sub => `<label class="check"><input type="checkbox" name="sub_${esc(sub.id)}" ${s && enrolled(sub.id).has(s.sid) ? 'checked' : ''}> ${esc(sub.code)} · ${esc(sub.name)}</label>`).join('')}</div>`,
      async values => {
        const res = await Api.rpc('teacher_save_students', { p_rows: [values] });
        if (res.errors.length) { toast(res.errors.join('\n'), 'bad'); return false; }
        for (const sub of db.subjects) await Api.rpc('teacher_enroll', { p_subject: sub.id, p_sids: [values.sid], p_on: values['sub_' + sub.id] });
      });
  }

  function studentsTab(box) {
    const inRoom = db.students.filter(s => !room || roomOf(s) === room);
    box.innerHTML = `<div class="stack">
      <div class="card stack"><h3>เพิ่มนักเรียนแบบวางข้อความ</h3>
        <div class="small dim">บรรทัดละคน: รหัส5หลัก-เลขบัตร13หลัก-เลขที่-ชั้น-ห้อง-คำนำหน้า-ชื่อ-สกุล-ชื่อเล่น-ลิงก์รูป (หรือคัดลอกจาก Excel เรียงคอลัมน์ตามนี้)
          · ลิงก์รูปไม่บังคับ (https หรือลิงก์แชร์ Google Drive ที่ตั้งเป็น "ทุกคนที่มีลิงก์") · วางรหัสเดิมซ้ำ = อัปเดตทับ ช่องที่เว้นว่างคงค่าเดิม คะแนนและงานไม่หาย · เลขบัตรถูกเก็บแบบเข้ารหัส ดูย้อนกลับไม่ได้</div>
        <textarea id="roster" rows="4" placeholder="66101-1100100999001-1-ม.6-1-นาย-สมชาย-รักเรียน-ชาย-https://drive.google.com/file/d/…/view"></textarea>
        <div class="row">${db.subjects.map(s => `<label class="check"><input type="checkbox" class="imp" value="${esc(s.id)}" checked> เข้าวิชา ${esc(s.code)}</label>`).join('')}
          <button class="btn primary" id="import">นำเข้า</button><button class="btn" id="one">เพิ่มทีละคน</button></div></div>
      <div class="card stack stu-filter">
        <div class="row"><select id="room" style="width:auto;max-width:100%"><option value="">ทุกห้อง (${db.students.length} คน)</option>${rooms(db.students).map(r => `<option ${r === room ? 'selected' : ''}>${esc(r)}</option>`).join('')}</select>
          <input id="find" placeholder="ค้นหารหัสหรือชื่อ" style="flex:1;min-width:180px"></div>
        ${db.subjects.length ? `<div class="row small stu-bulk"><b>ทั้ง ${inRoom.length} คนที่แสดงตามห้อง:</b>
          <select id="bulk-sub" style="width:auto;max-width:100%">${subjectOptions(subjectId)}</select>
          <button class="btn sm" id="bulk-on">เพิ่มเข้าวิชา</button><button class="btn sm" id="bulk-off">เอาออกจากวิชา</button></div>` : ''}</div>
      <div class="wrap"><table><thead><tr><th>ห้อง</th><th class="num">เลขที่</th><th>รหัส</th><th>ชื่อ</th><th>วิชา</th><th></th></tr></thead>
        <tbody id="rows"></tbody></table></div></div>`;
    const sets = db.subjects.map(s => [s, enrolled(s.id)]);
    const drawRows = () => {
      const q = $('#find').value.trim().toLowerCase();
      const list = inRoom.filter(s => !q || `${s.sid} ${fullName(s)} ${s.nickname}`.toLowerCase().includes(q));
      $('#rows').innerHTML = list.slice(0, 300).map(s => `<tr><td>${esc(roomOf(s))}</td><td class="num">${esc(s.no ?? '')}</td><td>${esc(s.sid)}</td>
        <td><div class="row" style="flex-wrap:nowrap;gap:10px"><span class="sav">${s.photo ? `<img src="${esc(s.photo)}" alt="" loading="lazy" referrerpolicy="no-referrer" data-ch="${esc((s.nickname || s.first_name || '?').trim().charAt(0))}">` : esc((s.nickname || s.first_name || '?').trim().charAt(0))}</span><span>${esc(fullName(s))} <span class="dim">${esc(s.nickname)}</span></span></div></td>
        <td>${sets.filter(x => x[1].has(s.sid)).map(x => `<span class="badge">${esc(x[0].code)}</span>`).join(' ')}</td>
        <td><button class="btn sm" data-edit="${esc(s.sid)}">แก้</button> <button class="btn sm red" data-del="${esc(s.sid)}">ลบ</button></td></tr>`).join('')
        || '<tr><td colspan="6" class="empty">ไม่พบนักเรียน</td></tr>';
      $$('#rows .sav img').forEach(i => { i.onerror = () => i.replaceWith(document.createTextNode(i.dataset.ch || '?')); });
      if (list.length > 300) $('#rows').innerHTML += `<tr><td colspan="6" class="dim center">แสดง 300 จาก ${list.length} คน ใช้ช่องค้นหาหรือเลือกห้อง</td></tr>`;
    };
    drawRows();
    $('#find').oninput = drawRows;
    $('#room').onchange = e => { room = e.target.value; draw(); };
    $('#one').onclick = () => studentForm();
    $('#rows').onclick = e => {
      const sid = e.target.dataset.edit || e.target.dataset.del;
      if (!sid) return;
      const s = db.students.find(x => x.sid === sid);
      if (e.target.dataset.edit) studentForm(s);
      else remove('student', sid, `ลบ ${fullName(s)} (${sid}) พร้อมคะแนนและผลแบบทดสอบทั้งหมด กู้คืนไม่ได้`);
    };
    $('#import').onclick = e => busy(e.target, async () => {
      const { rows, bad } = parseRoster($('#roster').value);
      if (bad.length) return toast(`ยังไม่นำเข้า\n${bad.slice(0, 3).join(' · ')}`, 'bad');
      if (!rows.length) return toast('ยังไม่ได้วางรายชื่อ', 'bad');
      const res = await Api.rpc('teacher_save_students', { p_rows: rows.map(({ photo, ...r }) => r) });
      const pics = rows.filter(r => r.photo).map(r => ({ sid: r.sid, url: r.photo }));
      if (pics.length) { const pr = await Api.rpc('teacher_save_photos', { p_rows: pics }); res.errors.push(...pr.errors); }
      const sids = rows.map(r => r.sid);
      for (const c of $$('.imp:checked')) await Api.rpc('teacher_enroll', { p_subject: c.value, p_sids: sids, p_on: true });
      toast(`เพิ่มใหม่ ${res.added} · แก้ ${res.updated} · ผิด ${res.errors.length}`, res.errors.length ? 'bad' : 'ok');
      await load(); draw();
      if (res.errors.length) modal('แถวที่ไม่ได้นำเข้า', res.errors.map(esc).join('<br>'));
    });
    const bulk = on => async e => {
      const sub = $('#bulk-sub').value;
      if (!await ask(`${on ? 'เพิ่ม' : 'เอา'}นักเรียน ${inRoom.length} คน (${room || 'ทุกห้อง'}) ${on ? 'เข้า' : 'ออกจาก'}วิชานี้`)) return;
      await busy(e.target, async () => { await Api.rpc('teacher_enroll', { p_subject: sub, p_sids: inRoom.map(s => s.sid), p_on: on }); toast('บันทึกแล้ว', 'ok'); await reload(); });
    };
    if ($('#bulk-on')) { $('#bulk-on').onclick = bulk(true); $('#bulk-off').onclick = bulk(false); }
  }

  /* ---------------- คำร้องจากนักเรียน ---------------- */
  const REQ_FIELDS = [['prefix', 'คำนำหน้า'], ['first_name', 'ชื่อ'], ['last_name', 'สกุล'], ['nickname', 'ชื่อเล่น'], ['grade', 'ชั้น'], ['room', 'ห้อง'], ['no', 'เลขที่']];
  async function requestsTab(box) {
    box.innerHTML = '<div class="card empty">กำลังโหลด…</div>';
    const list = await Api.rpc('teacher_requests');
    reqCount = list.filter(r => r.status === 'pending').length; setReqBadge();
    const card = r => {
      const cur = r.current || {};
      const rows = REQ_FIELDS.filter(([k]) => r.data[k] !== undefined || r.kind === 'new').map(([k, label]) => {
        const nv = r.data[k] ?? '', ov = cur[k] ?? '', diff = r.kind === 'fix' && String(nv) !== String(ov);
        return `<tr><td>${label}</td>${r.kind === 'fix' ? `<td class="dim">${esc(ov) || '-'}</td>` : ''}<td ${diff ? 'style="font-weight:700;color:var(--ok)"' : ''}>${esc(nv) || '-'}</td></tr>`;
      }).join('');
      return `<div class="card stack"><div class="row between"><div><span class="badge ${r.kind === 'new' ? 'warn' : ''}">${r.kind === 'new' ? 'ลงทะเบียนใหม่' : 'ขอแก้ข้อมูล'}</span>
          <b>รหัส ${esc(r.sid)}</b> <span class="small dim">${esc(new Date(r.created_at).toLocaleString('th-TH'))}${r.source === 'student' ? ' · ส่งหลังเข้าสู่ระบบ' : ''}</span></div>
          <span class="badge ${r.status === 'approved' ? 'ok' : r.status === 'rejected' ? 'bad' : 'warn'}">${{ pending: 'รออนุมัติ', approved: 'อนุมัติแล้ว', rejected: 'ไม่อนุมัติ' }[r.status]}</span></div>
        <div class="wrap"><table><thead><tr><th>ข้อมูล</th>${r.kind === 'fix' ? '<th>ในระบบตอนนี้</th>' : ''}<th>${r.kind === 'fix' ? 'ที่ขอแก้เป็น' : 'ที่กรอก'}</th></tr></thead><tbody>${rows}</tbody></table></div>
        ${r.cid ? '<div class="small">มีการกรอกเลขบัตรประชาชนใหม่ (เก็บแบบเข้ารหัส เมื่ออนุมัติจะใช้เป็นรหัสเข้าสู่ระบบ)</div>' : ''}
        ${r.note ? `<div class="small">หมายเหตุ: ${esc(r.note)}</div>` : ''}
        ${r.decision_note ? `<div class="small dim">เหตุผลของครู: ${esc(r.decision_note)}</div>` : ''}
        ${r.status === 'pending' ? `<div class="row"><button class="btn green" data-ok="${esc(r.id)}">อนุมัติ</button><button class="btn red" data-no="${esc(r.id)}">ไม่อนุมัติ</button></div>` : ''}</div>`;
    };
    box.innerHTML = `<div class="stack"><div class="small dim">นักเรียนส่งคำร้องจากหน้าแรกก่อนเข้าสู่ระบบ หรือจากปุ่ม "ขอแก้ไข" ในหน้าของตัวเอง ตรวจสอบกับทะเบียนจริงก่อนอนุมัติ</div>
      ${list.map(card).join('') || '<div class="card empty">ยังไม่มีคำร้อง</div>'}</div>`;
    $$('[data-ok]', box).forEach(b => b.onclick = async () => {
      const r = list.find(x => x.id === b.dataset.ok);
      if (r.kind === 'fix') {
        if (!await ask(`อนุมัติแก้ข้อมูลรหัส ${r.sid}`, { ok: 'อนุมัติ' })) return;
        return busy(b, async () => { await Api.rpc('teacher_decide_request', { p_id: r.id, p_approve: true, p_note: '', p_subjects: [] }); toast('อนุมัติแล้ว', 'ok'); await reload(); });
      }
      const same = db.students.filter(s => s.grade === r.data.grade && s.room === r.data.room).map(s => s.sid);
      const pre = new Set(db.subjects.filter(sub => same.length && same.filter(id => enrolled(sub.id).has(id)).length * 2 >= same.length).map(sub => sub.id));
      const m = modal('อนุมัติลงทะเบียน รหัส ' + r.sid, `<div class="stack"><div>เลือกวิชาที่นักเรียนคนนี้เรียน (เลือกให้ตามเพื่อนห้อง ${esc(r.data.grade)}/${esc(r.data.room)} แล้ว)</div>
        ${db.subjects.map(sub => `<label class="check"><input type="checkbox" data-sub="${esc(sub.id)}" ${pre.has(sub.id) ? 'checked' : ''}> ${esc(sub.code)} · ${esc(sub.name)}</label>`).join('') || '<div class="dim">ยังไม่มีรายวิชา</div>'}</div>`,
        { foot: '<button class="btn" data-close>ยกเลิก</button><button class="btn green" id="do-ok">อนุมัติ</button>' });
      $('#do-ok', m.el).onclick = e => busy(e.target, async () => {
        await Api.rpc('teacher_decide_request', { p_id: r.id, p_approve: true, p_note: '', p_subjects: $$('[data-sub]:checked', m.el).map(c => c.dataset.sub) });
        m.close(); toast('อนุมัติและเพิ่มนักเรียนแล้ว', 'ok'); await reload();
      });
    });
    $$('[data-no]', box).forEach(b => b.onclick = () => {
      const r = list.find(x => x.id === b.dataset.no);
      const m = modal('ไม่อนุมัติคำร้อง รหัส ' + r.sid, '<div class="stack"><label class="f">เหตุผล (นักเรียนจะเห็นเมื่อตรวจรหัส)</label><input id="rj" maxlength="300"></div>',
        { foot: '<button class="btn" data-close>ยกเลิก</button><button class="btn red" id="do-no">ไม่อนุมัติ</button>' });
      $('#do-no', m.el).onclick = e => busy(e.target, async () => {
        await Api.rpc('teacher_decide_request', { p_id: r.id, p_approve: false, p_note: $('#rj', m.el).value, p_subjects: [] });
        m.close(); toast('บันทึกแล้ว', 'ok'); await reload();
      });
    });
  }

  /* ---------------- เอกสารการเรียน (แนบเป็นลิงก์) ---------------- */
  function docForm(d) {
    const v = d || { subject_id: subjectId };
    formModal(d ? 'แก้เอกสาร' : 'เพิ่มเอกสารการเรียน', `
      ${field('ชื่อเอกสาร', 'title', v.title, 'required maxlength="200"', true)}
      ${field('ลิงก์ไฟล์ หรือโฟลเดอร์ Google Drive (https://…)', 'url', v.url, 'required type="url" placeholder="https://drive.google.com/drive/folders/…"', true)}
      <div class="full"><label class="f">รายวิชา</label><select name="subject_id">${subjectOptions(v.subject_id)}</select></div>
      ${field('หมายเหตุ (ไม่บังคับ)', 'note', v.note, 'maxlength="500"', true)}
      <label class="check full"><input type="checkbox" name="visible" ${v.visible === false ? '' : 'checked'}> เปิดให้นักเรียนเห็น</label>
      <div class="full small dim"><b>ใส่ลิงก์โฟลเดอร์ Drive ไว้ครั้งเดียว</b> แล้วลากไฟล์ไปวางในโฟลเดอร์นั้นใน Drive ของคุณได้เลย นักเรียนเปิดลิงก์จะเห็นไฟล์ใหม่ทันที ไม่ต้องมาแก้ที่นี่อีก<br>ต้องตั้งแชร์โฟลเดอร์เป็น "ทุกคนที่มีลิงก์ → ผู้ดู" นักเรียนที่ลงวิชานี้จะเห็นในหน้าคะแนน</div>`,
      values => Api.rpc('teacher_save_doc', { p: { ...values, id: v.id || '' } }));
  }
  /* ---- ลากไฟล์เก็บใน Google Drive ของครู (ผ่าน Apps Script ของครูเอง) ---- */
  const DRIVE_SCRIPT = "// Physics Hub: รับไฟล์จากหน้าเว็บแล้วเก็บในโฟลเดอร์ Google Drive ของคุณ\n// 1) ครูลากเอกสารมาวาง   2) นักเรียนส่งแบบฝึกหัด (PDF) ด้วยตั๋วที่ระบบออกให้ — สคริปต์ตรวจตั๋วกับฐานข้อมูลก่อนเก็บไฟล์ทุกครั้ง\nconst SECRET = '__SECRET__';                 // รหัสลับ (ใส่ให้อัตโนมัติจากหน้าเว็บ)\nconst SUPABASE_URL = '__SUPABASE_URL__';     // ใส่ให้อัตโนมัติ\nconst SUPABASE_KEY = '__SUPABASE_KEY__';     // publishable key (เปิดเผยได้) ใส่ให้อัตโนมัติ\nconst ROOT = 'Physics Hub เอกสาร';           // ชื่อโฟลเดอร์หลักใน Drive (สร้างให้เองถ้ายังไม่มี)\nconst MAX_PDF = 12 * 1024 * 1024;            // ไฟล์ PDF ของนักเรียนใหญ่สุด 12 MB\n\nfunction doPost(e) {\n  try {\n    const d = JSON.parse(e.postData.contents);\n    if (d.ticket) return submit(d);          // นักเรียนส่งแบบฝึกหัด\n    if (d.secret !== SECRET) return out({ ok: false, error: 'รหัสลับไม่ตรงกัน' });\n    if (!d.name || !d.data) return out({ ok: false, error: 'ไม่มีไฟล์' });\n    const folder = pathFolder(d.folder);\n    const blob = Utilities.newBlob(Utilities.base64Decode(d.data), d.mime || 'application/octet-stream', d.name);\n    const file = folder.createFile(blob);\n    file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);\n    return out({ ok: true, url: file.getUrl(), name: file.getName() });\n  } catch (err) {\n    return out({ ok: false, error: String(err) });\n  }\n}\n\nfunction submit(d) {\n  const chk = rpc('submit_ticket_check', { p_ticket: d.ticket, p_secret: SECRET });\n  if (!chk || !chk.ok) return out({ ok: false, error: (chk && chk.error) || 'ตั๋วไม่ถูกต้อง' });\n  if (!d.data || String(d.data).indexOf('JVBER') !== 0) return out({ ok: false, error: 'ต้องเป็นไฟล์ PDF เท่านั้น' });\n  if (String(d.data).length * 0.75 > MAX_PDF) return out({ ok: false, error: 'ไฟล์ใหญ่เกิน 12 MB' });\n  const blob = Utilities.newBlob(Utilities.base64Decode(d.data), 'application/pdf', chk.filename);\n  const file = pathFolder(chk.folder).createFile(blob);   // ไม่แชร์สาธารณะ: ครูเจ้าของ Drive เปิดดูได้เท่านั้น\n  const done = rpc('submit_ticket_done', { p_ticket: d.ticket, p_secret: SECRET, p_url: file.getUrl(), p_name: chk.filename });\n  if (!done || !done.ok) { file.setTrashed(true); return out({ ok: false, error: (done && done.error) || 'บันทึกไม่สำเร็จ' }); }\n  return out({ ok: true });\n}\n\nfunction rpc(fn, args) {\n  const r = UrlFetchApp.fetch(SUPABASE_URL + '/rest/v1/rpc/' + fn, {\n    method: 'post', contentType: 'application/json', muteHttpExceptions: true,\n    headers: { apikey: SUPABASE_KEY, Authorization: 'Bearer ' + SUPABASE_KEY }, payload: JSON.stringify(args) });\n  try { return JSON.parse(r.getContentText()); } catch (e) { return null; }\n}\nfunction pathFolder(path) {                   // 'ก/ข/ค' → สร้างโฟลเดอร์ซ้อนให้เอง\n  const it = DriveApp.getFoldersByName(ROOT);\n  let folder = it.hasNext() ? it.next() : DriveApp.createFolder(ROOT);\n  String(path || '').split('/').filter(String).forEach(function (name) {\n    const f = folder.getFoldersByName(name);\n    folder = f.hasNext() ? f.next() : folder.createFolder(name);\n  });\n  return folder;\n}\nfunction out(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }\n";
  let driveCfg;   // undefined = ยังไม่โหลด, null = ยังไม่ตั้งค่า
  const MAX_MB = 30;
  const randSecret = () => [...crypto.getRandomValues(new Uint8Array(24))].map(b => 'abcdefghijkmnpqrstuvwxyz23456789'[b % 32]).join('');
  const toBase64 = file => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1] || ''); r.onerror = () => no(new Error('อ่านไฟล์ไม่ได้')); r.readAsDataURL(file); });
  function driveSetup(after) {
    const secret = driveCfg?.secret || randSecret();
    const m = modal('ตั้งค่าที่เก็บไฟล์ใน Google Drive ของคุณ (ทำครั้งเดียว)', `<div class="stack">
      <div class="small dim">เว็บส่งไฟล์ที่ลากมาวางเข้า Drive ของคุณผ่านสคริปต์เล็ก ๆ ที่คุณเป็นเจ้าของเอง ไฟล์จะอยู่ในโฟลเดอร์ "Physics Hub เอกสาร" แยกโฟลเดอร์ตามวิชา</div>
      <ol class="small" style="padding-left:20px;display:grid;gap:6px">
        <li>เปิด <a href="https://script.google.com/home/start" target="_blank" rel="noopener">script.google.com</a> ด้วยบัญชี Google ที่ต้องการเก็บไฟล์ → กด <b>โปรเจกต์ใหม่</b></li>
        <li>ลบโค้ดเดิมทั้งหมด แล้ว <button class="btn sm" id="dv-copy" type="button">คัดลอกโค้ดสคริปต์</button> ไปวาง (รหัสลับใส่ให้แล้ว) กดบันทึก</li>
        <li>กด <b>ทำให้ใช้งานได้ (Deploy) → การทำให้ใช้งานได้รายการใหม่</b> → ประเภท <b>เว็บแอป</b> → "เรียกใช้แอปในฐานะ" = <b>ฉัน</b> · "ผู้มีสิทธิ์เข้าถึง" = <b>ทุกคน</b> → Deploy → กดอนุญาตสิทธิ์</li>
        <li>คัดลอก <b>URL ของเว็บแอป</b> (ลงท้ายด้วย /exec) มาวางช่องด้านล่าง</li></ol>
      <div><label class="f">URL ของเว็บแอป</label><input id="dv-url" placeholder="https://script.google.com/macros/s/…/exec" value="${esc(driveCfg?.url || '')}"></div>
      <div class="small dim">ถ้า Google บัญชีโรงเรียนห้ามแชร์แบบ "ทุกคนที่มีลิงก์" นักเรียนจะเปิดไฟล์ไม่ได้ ให้ใช้บัญชี Google ส่วนตัวแทน</div></div>`,
      { foot: '<button class="btn" data-close>ยกเลิก</button><button class="btn primary" id="dv-save">บันทึก</button>' });
    $('#dv-copy', m.el).onclick = async () => { try { await navigator.clipboard.writeText(DRIVE_SCRIPT.replace('__SECRET__', secret).replace('__SUPABASE_URL__', window.CONFIG?.url || '').replace('__SUPABASE_KEY__', window.CONFIG?.key || '')); toast('คัดลอกโค้ดแล้ว', 'ok'); } catch { toast('คัดลอกไม่ได้ ลองใหม่', 'bad'); } };
    $('#dv-save', m.el).onclick = e => busy(e.target, async () => {
      await Api.rpc('teacher_drive_set', { p_url: $('#dv-url', m.el).value.trim(), p_secret: secret });
      driveCfg = { url: $('#dv-url', m.el).value.trim(), secret };
      m.close(); toast('บันทึกแล้ว ลองลากไฟล์มาวางได้เลย', 'ok'); if (after) after();
    });
  }
  async function uploadFiles(files, status) {
    const sub = db.subjects.find(s => s.id === subjectId);
    let ok = 0;
    for (const f of files) {
      status.textContent = `กำลังอัปโหลด ${f.name} …`;
      try {
        if (f.size > MAX_MB * 1024 * 1024) throw new Error(`ไฟล์ใหญ่เกิน ${MAX_MB} MB (ไฟล์ใหญ่ให้อัปโหลดใน Drive เองแล้ววางลิงก์)`);
        const body = JSON.stringify({ secret: driveCfg.secret, name: f.name, mime: f.type, folder: `${sub?.code || ''} ${sub?.name || ''}`.trim(), data: await toBase64(f) });
        const r = await fetch(driveCfg.url, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body });
        const j = await r.json();
        if (!j.ok) throw new Error(j.error || 'อัปโหลดไม่สำเร็จ');
        await Api.rpc('teacher_save_doc', { p: { subject_id: subjectId, title: f.name.replace(/\.[^.]+$/, ''), url: j.url, note: '', visible: true } });
        ok++;
      } catch (e) { toast(`${f.name}: ${e.message}`, 'bad'); }
    }
    status.textContent = '';
    if (ok) { toast(`อัปโหลด ${ok} ไฟล์แล้ว`, 'ok'); await reload(); }
  }

  /* ---------------- แบบฝึกหัด (รับไฟล์ PDF + ตรวจเช็คลิสต์ซ้าย/ขวา) ---------------- */
  const pdfView = u => /drive\.google\.com\/file\/d\//.test(u) ? u.replace(/\/(view|edit)(\?.*)?$/, '/preview') : u;
  const WST = { submitted: ['รอตรวจ', 'warn'], checked: ['ตรวจแล้ว', 'ok'], returned: ['ส่งกลับให้แก้', 'bad'] };
  async function workTab(box, openId) {
    if (!subjectId) { box.innerHTML = '<div class="card empty">ยังไม่มีรายวิชา ไปที่แท็บ "รายวิชา" เพื่อเพิ่ม</div>'; return; }
    if (driveCfg === undefined) driveCfg = await Api.rpc('teacher_drive_get').catch(() => null);
    if (openId) return gradeView(box, openId);
    const list = await Api.rpc('teacher_assignments', { p_subject: subjectId });
    const taken = new Set(list.map(a => a.item_id).filter(Boolean));
    const free = id => db.items.filter(i => i.subject_id === subjectId && [1, 3].includes(i.period) && !(i.quiz_ids || []).length && !i.video_id && (!taken.has(i.id) || i.id === id));
    box.innerHTML = `<div class="stack"><div class="row">
        <select id="sub" style="width:auto;max-width:100%" aria-label="รายวิชา">${subjectOptions(subjectId)}</select>
        <button class="btn primary" id="adda">+ สร้างแบบฝึกหัด</button></div>
      ${driveCfg ? '' : '<div class="notice warn small">ยังไม่ได้ตั้งค่าที่เก็บไฟล์ Google Drive นักเรียนจะส่งไฟล์ไม่ได้ · <button class="btn sm" id="adrv">ตั้งค่าตอนนี้</button></div>'}
      <div class="small dim">นักเรียนส่งได้เฉพาะไฟล์ PDF · ตั้งว่ามีกี่ข้อ แล้วโยงกับรายการคะแนน (ก่อนกลางภาค / หลังกลางภาค) ตอนตรวจจะติ๊กถูก/ผิดรายข้อ คะแนนเข้ารายการให้อัตโนมัติ = ถูกกี่ข้อ ÷ ทั้งหมด × คะแนนเต็ม</div>
      <div class="grid">${list.map(a => `<div class="card stack">
        <div class="row between"><h3>${esc(a.title)}</h3>${a.open ? '<span class="badge ok">เปิดรับ</span>' : '<span class="badge warn">ปิดรับ</span>'}</div>
        <div class="small dim">${num(a.n_items)} ข้อ · ${a.item_title ? 'โยง: ' + esc(a.item_title) + ' (เต็ม ' + num(a.item_max) + ')' : 'ไม่ได้โยงกับรายการคะแนน'}${a.due ? ' · ส่งได้ถึง ' + esc(a.due) : ''}</div>
        <div><span class="badge">ส่งแล้ว ${num(a.submitted)} / ${num(a.enrolled)}</span> <span class="badge ok">ตรวจแล้ว ${num(a.checked)}</span>${Number(a.submitted) - Number(a.checked) - Number(a.returned) > 0 ? ` <span class="badge warn">รอตรวจ ${num(Number(a.submitted) - Number(a.checked) - Number(a.returned))}</span>` : ''}${Number(a.returned) ? ` <span class="badge bad">ส่งกลับ ${num(a.returned)}</span>` : ''}</div>
        <div class="row"><button class="btn primary sm" data-grade="${esc(a.id)}">ตรวจงาน</button><button class="btn sm" data-edit="${esc(a.id)}">แก้ไข</button><button class="btn red sm" data-del="${esc(a.id)}">ลบ</button>${a.open && Number(a.missing) > 0 ? `<button class="btn sm" data-nudge="${esc(a.id)}" title="แจ้งเตือนเฉพาะคนที่ยังไม่ส่ง">แจ้งคนที่ยังไม่ส่ง (${num(a.missing)})</button>` : ''}</div></div>`).join('') || '<div class="card empty">ยังไม่มีแบบฝึกหัดในวิชานี้ กด "+ สร้างแบบฝึกหัด"</div>'}</div></div>`;
    $('#sub', box).onchange = e => { subjectId = e.target.value; draw(); };
    $$('[data-nudge]', box).forEach(b => b.onclick = () => busy(b, async () => { const r = await Api.rpc('teacher_nudge_assignment', { p_id: b.dataset.nudge }); toast(`แจ้งเตือน ${num(r.missing)} คนที่ยังไม่ส่งแล้ว`, 'ok'); draw(); }));
    $('#adrv', box)?.addEventListener('click', () => driveSetup(() => draw()));
    const form = a => {
      const x = a || { n_items: 5, open: true };
      formModal(a ? 'แก้ไขแบบฝึกหัด' : 'สร้างแบบฝึกหัด', `
        ${field('ชื่อแบบฝึกหัด', 'title', x.title || '', 'required maxlength="150"', true)}
        ${field('จำนวนข้อ', 'n_items', x.n_items, 'type="number" min="1" max="100" step="1" inputmode="numeric" required')}
        <div><label class="f">โยงกับรายการคะแนน</label><select name="item_id"><option value="">ไม่โยง (ตรวจอย่างเดียว)</option>${free(x.item_id).map(i => `<option value="${esc(i.id)}" ${i.id === x.item_id ? 'selected' : ''}>${PERIODS[i.period - 1]} · ${esc(i.title)} (เต็ม ${num(i.max_score)})</option>`).join('')}</select></div>
        ${field('ส่งได้ถึงวันที่ (เว้นว่าง = ไม่จำกัด)', 'due', x.due || '', 'type="date"')}
        <div class="full"><label class="f">รายละเอียด / คำสั่ง</label><textarea name="description" rows="3" maxlength="1000">${esc(x.description || '')}</textarea></div>
        <label class="check full"><input type="checkbox" name="open" ${x.open ? 'checked' : ''}> เปิดรับไฟล์จากนักเรียน</label>
        <div class="full small dim">รายการคะแนนที่โยงได้ = ช่วงก่อน/หลังกลางภาค ที่ไม่ได้ดึงจากแบบทดสอบหรือวิดีโอ (ถ้ายังไม่มี ให้ไปสร้างในแท็บสมุดคะแนนก่อน) · รายการหนึ่งโยงได้กับแบบฝึกหัดเดียว</div>`,
        v => Api.rpc('teacher_save_assignment', { p: { ...v, id: a?.id || '', subject_id: subjectId } }));
    };
    $('#adda', box).onclick = () => form(null);
    $$('[data-edit]', box).forEach(b => b.onclick = () => form(list.find(a => a.id === b.dataset.edit)));
    $$('[data-del]', box).forEach(b => b.onclick = () => { const a = list.find(x => x.id === b.dataset.del); remove('assignment', a.id, `ลบแบบฝึกหัด "${a.title}" ไฟล์ที่นักเรียนส่งและผลตรวจในเว็บจะหายไป (ไฟล์ใน Drive ยังอยู่) คะแนนที่ใส่เข้ารายการคะแนนแล้วจะไม่ถูกลบ`); });
    $$('[data-grade]', box).forEach(b => b.onclick = () => gradeView(box, b.dataset.grade));
  }

  async function gradeView(box, aid, startSid) {
    const d = await Api.rpc('teacher_submissions', { p_assignment: aid });
    const a = d.assignment, N = a.n_items;
    let rows = d.rows, filter = 'all', cur = rows.findIndex(r => r.sid === startSid), checks = [], note = '', dirty = false;
    if (cur < 0) cur = Math.max(0, rows.findIndex(r => r.sub && r.sub.status === 'submitted'));
    const shown = () => rows.map((r, i) => ({ r, i })).filter(({ r }) => filter === 'all' || (filter === 'todo' ? r.sub && r.sub.status === 'submitted' : filter === 'done' ? r.sub && r.sub.status === 'checked' : !r.sub));
    const load = () => { const s = rows[cur]?.sub; checks = s ? Array.from({ length: N }, (_, i) => s.checks?.[i] ?? null) : []; note = s?.note || ''; dirty = false; };
    const calc = () => { const ok = checks.filter(c => c === true).length; return { ok, left: checks.filter(c => c === null).length, score: a.item_max ? Math.round(ok / N * Number(a.item_max) * 100) / 100 : ok }; };
    const save = async action => {
      const r = rows[cur];
      const res = await Api.rpc('teacher_mark_submission', { p_assignment: aid, p_sid: r.sid, p_checks: checks, p_note: note, p_action: action });
      r.sub.checks = [...checks]; r.sub.note = note; r.sub.status = res.status; if (res.score !== undefined) r.sub.score = res.score; if (action === 'return') r.sub.score = null;
      dirty = false; return res;
    };
    const go = async i => { if (i < 0 || i >= rows.length) return; if (dirty && rows[cur].sub) await busy(null, () => save('save')); cur = i; load(); paint(); };
    const nextTodo = () => { for (let k = 1; k <= rows.length; k++) { const i = (cur + k) % rows.length; if (rows[i].sub && rows[i].sub.status === 'submitted' && i !== cur) return i; } return -1; };
    function paint() {
      const r = rows[cur], s = r?.sub, c = calc(), st = s && WST[s.status];
      const cnt = { todo: rows.filter(x => x.sub && x.sub.status === 'submitted').length, done: rows.filter(x => x.sub && x.sub.status === 'checked').length, none: rows.filter(x => !x.sub).length };
      box.innerHTML = `<div class="stack"><div class="row between no-print"><button class="btn sm" id="wback">← กลับรายการแบบฝึกหัด</button><div><b>${esc(a.title)}</b> <span class="small dim">${N} ข้อ${a.item_title ? ' · โยง ' + esc(a.item_title) + ' (เต็ม ' + num(a.item_max) + ')' : ''}</span></div></div>
        <div class="wk">
          <div class="wk-pdf card">${s ? `<div class="row between small"><span>${esc(s.file_name || 'ไฟล์ที่ส่ง')}</span><a href="${esc(s.file_url)}" target="_blank" rel="noopener noreferrer">เปิดในแท็บใหม่ ↗</a></div>
            <iframe src="${esc(pdfView(s.file_url))}" title="ไฟล์ PDF ที่นักเรียนส่ง" loading="lazy"></iframe>
            <div class="small dim">ถ้าไฟล์ไม่ขึ้น ให้ล็อกอิน Google ด้วยบัญชีเดียวกับที่ตั้งค่า Drive ไว้ แล้วโหลดหน้านี้ใหม่</div>`
            : '<div class="empty" style="margin:auto">นักเรียนคนนี้ยังไม่ได้ส่งไฟล์</div>'}</div>
          <div class="wk-side card stack">
            <div class="row"><select id="wsel" aria-label="เลือกนักเรียน" style="flex:1;min-width:0">${shown().map(({ r: x, i }) => `<option value="${i}" ${i === cur ? 'selected' : ''}>${x.sub ? (x.sub.status === 'checked' ? '✓ ' : x.sub.status === 'returned' ? '↩ ' : '● ') : '○ '}${esc(x.room)} เลขที่ ${esc(x.no ?? '-')} ${esc(x.name)}</option>`).join('')}</select>
              <button class="btn sm" id="wprev" aria-label="คนก่อนหน้า">‹</button><button class="btn sm" id="wnext" aria-label="คนถัดไป">›</button></div>
            <div class="row" style="gap:6px;flex-wrap:wrap">${[['all', 'ทั้งหมด', rows.length], ['todo', 'รอตรวจ', cnt.todo], ['done', 'ตรวจแล้ว', cnt.done], ['none', 'ยังไม่ส่ง', cnt.none]].map(([k, l, n]) => `<button class="btn sm ${filter === k ? 'primary' : ''}" data-f="${k}">${l} ${n}</button>`).join('')}</div>
            ${r ? `<div class="row between"><div><b>${esc(r.name)}</b><div class="small dim">${esc(r.room)} · เลขที่ ${esc(r.no ?? '-')} · ${esc(r.sid)}</div></div>${st ? `<span class="badge ${st[1]}">${st[0]}</span>` : '<span class="badge">ยังไม่ส่ง</span>'}</div>` : ''}
            ${s ? `<div><div class="row between"><b>เช็คลิสต์ (แตะ: ถูก → ผิด → ยังไม่ตรวจ)</b><span class="small"><button class="btn sm" id="wall">ถูกทั้งหมด</button> <button class="btn sm" id="wclr">ล้าง</button></span></div>
              <div class="wk-checks">${checks.map((v, i) => `<button class="wk-c ${v === true ? 'y' : v === false ? 'n' : ''}" data-c="${i}" aria-label="ข้อ ${i + 1} ${v === true ? 'ถูก' : v === false ? 'ผิด' : 'ยังไม่ตรวจ'}"><b>${i + 1}</b><span>${v === true ? '✓' : v === false ? '✗' : '·'}</span></button>`).join('')}</div></div>
              <div class="wk-score"><b>${num(c.ok)} / ${N} ข้อถูก</b> → <b class="big">${num(c.score)}</b>${a.item_max ? ` / ${num(a.item_max)} คะแนน` : ' คะแนน'}${c.left ? ` <span class="small dim">(ยังไม่ตรวจ ${c.left} ข้อ)</span>` : ''}</div>
              <div><label class="f">ข้อความถึงนักเรียน (ไม่บังคับ · ส่งกลับต้องมี)</label><textarea id="wnote" rows="2" maxlength="1000">${esc(note)}</textarea></div>
              <div class="row"><button class="btn primary" id="wdone" ${c.left ? 'disabled' : ''}>ตรวจเสร็จ · คนถัดไป</button><button class="btn" id="wsave">บันทึกไว้ก่อน</button><button class="btn red" id="wret">ส่งกลับให้แก้</button></div>
              <div class="small dim">คีย์ลัด: ← → เปลี่ยนคน · กดเลขข้อบนจอเพื่อสลับถูก/ผิด</div>` : ''}
          </div></div></div>`;
      $('#wback', box).onclick = () => { document.removeEventListener('keydown', key); draw(); };
      $('#wsel', box).onchange = e => go(Number(e.target.value));
      $('#wprev', box).onclick = () => { const sh = shown().map(x => x.i), k = sh.indexOf(cur); go(sh[k > 0 ? k - 1 : sh.length - 1] ?? cur); };
      $('#wnext', box).onclick = () => { const sh = shown().map(x => x.i), k = sh.indexOf(cur); go(sh[k + 1 < sh.length ? k + 1 : 0] ?? cur); };
      $$('[data-f]', box).forEach(b => b.onclick = () => { filter = b.dataset.f; const sh = shown().map(x => x.i); if (sh.length && !sh.includes(cur)) go(sh[0]); else paint(); });
      if (!s) return;
      $$('[data-c]', box).forEach(b => b.onclick = () => { const i = Number(b.dataset.c); checks[i] = checks[i] === null ? true : checks[i] === true ? false : null; dirty = true; keep(); paint(); });
      $('#wall', box).onclick = () => { checks = checks.map(() => true); dirty = true; keep(); paint(); };
      $('#wclr', box).onclick = () => { checks = checks.map(() => null); dirty = true; keep(); paint(); };
      $('#wnote', box).oninput = e => { note = e.target.value; dirty = true; };
      $('#wsave', box).onclick = e => busy(e.target, async () => { await save('save'); toast('บันทึกไว้แล้ว', 'ok'); paint(); });
      $('#wdone', box).onclick = e => busy(e.target, async () => { const res = await save('done'); toast(`ตรวจเสร็จ ได้ ${num(res.score)} คะแนน`, 'ok'); const n = nextTodo(); if (n >= 0) { cur = n; load(); } paint(); });
      $('#wret', box).onclick = e => busy(e.target, async () => { if (!note.trim()) { toast('พิมพ์เหตุผลที่ส่งกลับในช่องข้อความก่อน', 'bad'); $('#wnote', box).focus(); return; } await save('return'); toast('ส่งกลับให้นักเรียนแก้แล้ว', 'ok'); paint(); });
    }
    const keep = () => { note = $('#wnote', box)?.value ?? note; };
    const key = e => {
      if (!document.body.contains(box) || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) || document.querySelector('.scrim')) return;
      if (e.key === 'ArrowRight') $('#wnext', box)?.click(); else if (e.key === 'ArrowLeft') $('#wprev', box)?.click();
    };
    document.addEventListener('keydown', key);
    const prevClean = App.cleanup; App.cleanup = () => { document.removeEventListener('keydown', key); if (prevClean) prevClean(); };
    load(); paint();
  }

  /* ---------------- โค้ดคะแนนพิเศษ ---------------- */
  const genCode = () => { const A = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; const b = crypto.getRandomValues(new Uint8Array(8)); return [...b].map(x => A[x % A.length]).join(''); };
  async function bonusTab(box) {
    if (!subjectId) { box.innerHTML = '<div class="card empty">ยังไม่มีรายวิชา ไปที่แท็บ "รายวิชา" เพื่อเพิ่ม</div>'; return; }
    const codes = await Api.rpc('teacher_bonus_codes', { p_subject: subjectId });
    const today = new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10);
    const state = c => !c.active ? '<span class="badge warn">ปิดอยู่</span>' : c.expires && c.expires < today ? '<span class="badge bad">หมดอายุ</span>'
      : c.max_uses && Number(c.used) >= c.max_uses ? '<span class="badge warn">ใช้ครบแล้ว</span>' : '<span class="badge ok">ใช้ได้</span>';
    box.innerHTML = `<div class="stack"><div class="row">
        <select id="sub" style="width:auto;max-width:100%" aria-label="รายวิชา">${subjectOptions(subjectId)}</select>
        <button class="btn primary" id="addb">+ สร้างโค้ด</button></div>
      <div class="small dim">นักเรียนกรอกโค้ดในหน้าของตัวเอง ได้คะแนนบวกเข้ารวมของวิชานี้ (เป็นคะแนนเสริม รวมได้เกิน 100) · โค้ดหนึ่งอันใช้ได้ครั้งเดียวต่อคน · ผิดเกิน 5 ครั้งระบบล็อก 15 นาที · ถ้าลบโค้ด คะแนนจากโค้ดนั้นจะหายไปด้วย ถ้าแค่ไม่อยากให้ใช้แล้วให้กด "ปิดโค้ด"</div>
      <div class="grid">${codes.map(c => `<div class="card stack">
        <div class="row between"><b style="font-size:20px;letter-spacing:.12em">${esc(c.code)}</b>${state(c)}</div>
        <div><span class="badge ok">+${num(c.points)} คะแนน</span> <span class="small dim">ใช้แล้ว ${num(c.used)}${c.max_uses ? ' / ' + c.max_uses : ''} คน${c.expires ? ' · ถึง ' + esc(c.expires) : ''}</span></div>
        ${c.note ? `<div class="small dim">${esc(c.note)}</div>` : ''}
        ${c.people.length ? `<details><summary class="small">ดูคนที่ใช้โค้ด (${c.people.length})</summary><div class="small">${c.people.map(p => `${esc(p.room)} · ${esc(p.name)} (${esc(p.sid)})`).join('<br>')}</div></details>` : ''}
        <div class="row"><button class="btn sm" data-edit="${esc(c.id)}">แก้ไข</button><button class="btn sm ${c.active ? '' : 'green'}" data-act="${esc(c.id)}">${c.active ? 'ปิดโค้ด' : 'เปิดโค้ด'}</button><button class="btn red sm" data-del="${esc(c.id)}">ลบ</button></div></div>`).join('') || '<div class="card empty">ยังไม่มีโค้ดในวิชานี้ กด "+ สร้างโค้ด"</div>'}</div></div>`;
    $('#sub', box).onchange = e => { subjectId = e.target.value; draw(); };
    const form = c => {
      const x = c || { code: genCode(), points: 5, active: true };
      formModal(c ? 'แก้ไขโค้ด' : 'สร้างโค้ดคะแนนพิเศษ', `
        <div class="full"><label class="f">โค้ด (ตัวอังกฤษ/ตัวเลข 4–20 ตัว)</label><div class="row"><input name="code" value="${esc(x.code)}" maxlength="20" required style="text-transform:uppercase;letter-spacing:.1em"><button type="button" class="btn sm" id="gen">สุ่มโค้ด</button></div></div>
        ${field('คะแนนที่ได้', 'points', x.points, 'type="number" step="any" min="0.5" max="100" required')}
        ${field('ใช้ได้กี่คน (เว้นว่าง = ไม่จำกัด)', 'max_uses', x.max_uses ?? '', 'type="number" min="1" step="1" inputmode="numeric"')}
        ${field('ใช้ได้ถึงวันที่ (เว้นว่าง = ไม่หมดอายุ)', 'expires', x.expires || '', 'type="date"')}
        ${field('บันทึกช่วยจำ (นักเรียนเห็นตอนได้คะแนน)', 'note', x.note || '', 'maxlength="200"', true)}
        <label class="check full"><input type="checkbox" name="active" ${x.active ? 'checked' : ''}> เปิดให้ใช้โค้ดนี้</label>`,
        v => Api.rpc('teacher_save_bonus_code', { p: { ...v, id: c?.id || '', subject_id: subjectId } }));
      $('#gen').onclick = () => { $('#mf [name=code]').value = genCode(); };
    };
    $('#addb', box).onclick = () => form(null);
    $$('[data-edit]', box).forEach(b => b.onclick = () => form(codes.find(c => c.id === b.dataset.edit)));
    $$('[data-act]', box).forEach(b => b.onclick = () => busy(b, async () => { const c = codes.find(x => x.id === b.dataset.act); await Api.rpc('teacher_save_bonus_code', { p: { ...c, subject_id: subjectId, active: !c.active } }); draw(); }));
    $$('[data-del]', box).forEach(b => b.onclick = () => { const c = codes.find(x => x.id === b.dataset.del); remove('bonus_code', c.id, `ลบโค้ด ${c.code}${Number(c.used) ? ` คะแนนของ ${c.used} คนที่ใช้โค้ดนี้จะหายไปด้วย` : ''}`); });
  }

  async function docsTab(box) {
    if (driveCfg === undefined) driveCfg = await Api.rpc('teacher_drive_get').catch(() => null);
    return docsTabDraw(box);
  }
  function docsTabDraw(box) {
    const docs = (db.documents || []).filter(d => d.subject_id === subjectId);
    box.innerHTML = `<div class="stack"><div class="row">
        <select id="sub" style="width:auto;max-width:100%" aria-label="รายวิชา">${subjectOptions(subjectId)}</select>
        <button class="btn primary" id="adoc" ${subjectId ? '' : 'disabled'}>+ เพิ่มลิงก์เอกสาร</button><button class="btn sm" id="dv-set">${driveCfg ? 'ตั้งค่า Google Drive ✓' : 'ตั้งค่า Google Drive'}</button></div>
      <label class="dropzone" id="drop"><input type="file" id="pick" multiple hidden ${subjectId ? '' : 'disabled'}><b>ลากไฟล์มาวางที่นี่</b> หรือกดเพื่อเลือกไฟล์<div class="small dim">ไฟล์จะไปอยู่ใน Google Drive ของคุณ (ไม่เกิน ${MAX_MB} MB ต่อไฟล์) แล้วนักเรียนเห็นในวิชานี้</div><div class="small" id="drop-st"></div></label>
      <div class="grid">${docs.map(d => `<div class="card stack" ${d.visible === false ? 'style="opacity:.7"' : ''}><div class="row between"><h3>${/drive\.google\.com\/drive\/(u\/\d+\/)?folders\//.test(d.url) ? '📁 ' : ''}${esc(d.title)}</h3><span class="badge ${d.visible === false ? 'warn' : 'ok'}">${d.visible === false ? 'ซ่อนอยู่' : 'นักเรียนเห็น'}</span></div>
        <a class="small" href="${esc(d.url)}" target="_blank" rel="noopener noreferrer" style="word-break:break-all">${esc(d.url)}</a>
        ${d.note ? `<div class="small dim">${esc(d.note)}</div>` : ''}
        <div class="row"><button class="btn sm ${d.visible === false ? 'green' : ''}" data-vis="${esc(d.id)}">${d.visible === false ? 'เปิดให้นักเรียนเห็น' : 'ซ่อนจากนักเรียน'}</button><button class="btn sm" data-edit="${esc(d.id)}">แก้</button><button class="btn red sm" data-del="${esc(d.id)}">ลบ</button></div></div>`).join('')
        || '<div class="card empty">ยังไม่มีเอกสารในวิชานี้</div>'}</div></div>`;
    $$('[data-vis]', box).forEach(b => b.onclick = () => busy(b, async () => {
      const d = docs.find(x => x.id === b.dataset.vis);
      await Api.rpc('teacher_save_doc', { p: { id: d.id, subject_id: d.subject_id, title: d.title, url: d.url, note: d.note, sort: d.sort, visible: d.visible === false } });
      await reload();
    }));
    $('#sub', box).onchange = e => { subjectId = e.target.value; draw(); };
    $('#adoc', box).onclick = () => docForm(null);
    $('#dv-set', box).onclick = () => driveSetup(() => docsTabDraw(box));
    const drop = $('#drop', box), st = $('#drop-st', box);
    const take = files => {
      files = [...files];
      if (!files.length) return;
      if (!driveCfg) return driveSetup(() => take(files));
      uploadFiles(files, st);
    };
    ['dragenter', 'dragover'].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.add('over'); }));
    ['dragleave', 'drop'].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.remove('over'); }));
    drop.addEventListener('drop', e => take(e.dataTransfer.files));
    $('#pick', box).onchange = e => { take(e.target.files); e.target.value = ''; };
    $$('[data-edit]', box).forEach(b => b.onclick = () => docForm(docs.find(x => x.id === b.dataset.edit)));
    $$('[data-del]', box).forEach(b => b.onclick = () => remove('doc', b.dataset.del, 'ลบเอกสารนี้ นักเรียนจะไม่เห็นอีก'));
  }

  /* ---------------- คลังสื่อ (ไม่เก็บคะแนน) ---------------- */
  const MKIND = { lesson: 'ใบความรู้', exercise: 'แบบฝึกหัดเพิ่มเติม', sim: 'สื่อจำลอง' };
  async function mediaForm(m, box) {
    const v = m ? { ...(await Api.rpc('teacher_media_get', { p_id: m.id })) } : { subject_id: subjectId, kind: 'lesson', visible: true };
    formModal(m ? 'แก้สื่อ' : 'เพิ่มสื่อ', `
      <div><label class="f">หมวด</label><select name="kind">${Object.entries(MKIND).map(([k, l]) => `<option value="${k}" ${v.kind === k ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
      <div><label class="f">รายวิชา</label><select name="subject_id">${subjectOptions(v.subject_id)}</select></div>
      ${field('ชื่อสื่อ', 'title', v.title, 'required maxlength="200"', true)}
      <div class="full"><label class="f">รายละเอียด</label><textarea name="description" rows="2" maxlength="1000">${esc(v.description || '')}</textarea></div>
      <div class="full"><label class="f">วิธีใช้</label><textarea name="howto" rows="2" maxlength="1000" placeholder="เช่น ลากแถบเลื่อนเพื่อเปลี่ยนค่า แล้วดูกราฟ">${esc(v.howto || '')}</textarea></div>
      ${field('ลิงก์ไฟล์ (https://… เช่น ลิงก์ PDF ใน Drive) — ถ้าเป็นสื่อจำลองที่วางโค้ด เว้นว่างได้', 'url', v.url || '', 'type="url" placeholder="https://drive.google.com/file/d/…"', true)}
      <div class="full" id="codebox"><label class="f">โค้ดสื่อจำลอง (HTML ไฟล์เดียว วางได้เลย)</label><textarea name="code" rows="8" spellcheck="false" style="font-family:monospace;font-size:13px" placeholder="<!DOCTYPE html>…">${esc(v.code || '')}</textarea>
        <div class="small dim">รันในกรอบแยกที่ปลอดภัย (ไม่อ่านข้อมูลเข้าระบบของเว็บได้) · ขนาดไม่เกิน 400,000 ตัวอักษร</div></div>
      <label class="check full"><input type="checkbox" name="visible" ${v.visible === false ? '' : 'checked'}> เปิดให้นักเรียนเห็น</label>`,
      async values => {
        if (!values.url.trim() && !values.code.trim()) { toast('ใส่ลิงก์ไฟล์ หรือวางโค้ดสื่อจำลองอย่างใดอย่างหนึ่ง', 'bad'); return false; }
        await Api.rpc('teacher_save_media', { p: { ...values, id: v.id || '' } });
        subjectId = values.subject_id;
        draw();
      }, { wide: true });
  }
  async function mediaTab(box) {
    if (!subjectId) { box.innerHTML = '<div class="card empty">ยังไม่มีรายวิชา ไปที่แท็บ "รายวิชา" เพื่อเพิ่ม</div>'; return; }
    if (driveCfg === undefined) driveCfg = await Api.rpc('teacher_drive_get').catch(() => null);
    const list = await Api.rpc('teacher_media_list', { p_subject: subjectId });
    box.innerHTML = `<div class="stack"><div class="row">
        <select id="sub" style="width:auto;max-width:100%" aria-label="รายวิชา">${subjectOptions(subjectId)}</select>
        <button class="btn primary" id="msim">+ สื่อจำลอง (วางโค้ด)</button><button class="btn" id="mlink">+ เพิ่มลิงก์ไฟล์</button>
        <button class="btn sm" id="dv-set">${driveCfg ? 'ตั้งค่า Google Drive ✓' : 'ตั้งค่า Google Drive'}</button></div>
      <div class="row"><label class="f" style="margin:0">ไฟล์ที่ลากวางเป็นหมวด</label><select id="mk" style="width:auto">${Object.entries(MKIND).filter(([k]) => k !== 'sim').map(([k, l]) => `<option value="${k}">${l}</option>`).join('')}</select></div>
      <label class="dropzone" id="drop"><input type="file" id="pick" multiple hidden><b>ลากไฟล์ PDF มาวางที่นี่</b> หรือกดเพื่อเลือกไฟล์<div class="small dim">ไปอยู่ใน Google Drive ของคุณ (ไม่เกิน ${MAX_MB} MB) · วางแล้วกด "แก้" เพื่อเติมรายละเอียด วิธีใช้</div><div class="small" id="drop-st"></div></label>
      <div class="small dim">สื่อในคลังนี้ไม่เก็บคะแนน นักเรียนเปิดดู/เล่นได้อิสระ เห็นเฉพาะวิชาที่ลงทะเบียน</div>
      <div class="grid">${list.map(m => `<div class="card stack" ${m.visible ? '' : 'style="opacity:.7"'}><div class="row between"><h3>${esc(m.title)}</h3><span class="badge ${m.visible ? 'ok' : 'warn'}">${m.visible ? 'นักเรียนเห็น' : 'ซ่อนอยู่'}</span></div>
        <div><span class="badge">${MKIND[m.kind]}</span></div>
        ${m.description ? `<div class="small">${esc(m.description)}</div>` : ''}${m.howto ? `<div class="small dim">วิธีใช้: ${esc(m.howto)}</div>` : ''}
        ${m.url ? `<a class="small" href="${esc(m.url)}" target="_blank" rel="noopener noreferrer" style="word-break:break-all">${esc(m.url)}</a>` : ''}
        <div class="row"><button class="btn sm ${m.visible ? '' : 'green'}" data-vis="${esc(m.id)}">${m.visible ? 'ซ่อนจากนักเรียน' : 'เปิดให้นักเรียนเห็น'}</button><button class="btn sm" data-edit="${esc(m.id)}">แก้</button><button class="btn red sm" data-del="${esc(m.id)}">ลบ</button></div></div>`).join('')
        || '<div class="card empty">ยังไม่มีสื่อในวิชานี้</div>'}</div></div>`;
    $('#sub', box).onchange = e => { subjectId = e.target.value; draw(); };
    $('#msim', box).onclick = () => mediaForm(null, box).then(() => { const k = $('#mf [name=kind]'); if (k) k.value = 'sim'; });
    $('#mlink', box).onclick = () => mediaForm(null, box);
    $('#dv-set', box).onclick = () => driveSetup(() => draw());
    $$('[data-edit]', box).forEach(b => b.onclick = () => mediaForm(list.find(x => x.id === b.dataset.edit), box));
    $$('[data-del]', box).forEach(b => b.onclick = async () => {
      if (!await ask('ลบสื่อนี้ นักเรียนจะไม่เห็นอีก', { ok: 'ลบ', danger: true })) return;
      busy(b, async () => { await Api.rpc('teacher_delete_media', { p_id: b.dataset.del }); toast('ลบแล้ว', 'ok'); draw(); });
    });
    $$('[data-vis]', box).forEach(b => b.onclick = () => busy(b, async () => {
      const m = await Api.rpc('teacher_media_get', { p_id: b.dataset.vis });
      await Api.rpc('teacher_save_media', { p: { ...m, visible: !m.visible } }); draw();
    }));
    const drop = $('#drop', box), st = $('#drop-st', box);
    const take = async files => {
      files = [...files]; if (!files.length) return;
      if (!driveCfg) return driveSetup(() => take(files));
      const sub = db.subjects.find(s => s.id === subjectId); let ok = 0;
      for (const f of files) {
        st.textContent = `กำลังอัปโหลด ${f.name} …`;
        try {
          if (f.size > MAX_MB * 1024 * 1024) throw new Error(`ไฟล์ใหญ่เกิน ${MAX_MB} MB (ไฟล์ใหญ่ให้อัปโหลดใน Drive เองแล้ววางลิงก์)`);
          const body = JSON.stringify({ secret: driveCfg.secret, name: f.name, mime: f.type, folder: `${sub?.code || ''} ${sub?.name || ''}`.trim(), data: await toBase64(f) });
          const r = await fetch(driveCfg.url, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body });
          const j = await r.json(); if (!j.ok) throw new Error(j.error || 'อัปโหลดไม่สำเร็จ');
          await Api.rpc('teacher_save_media', { p: { subject_id: subjectId, kind: $('#mk', box).value, title: f.name.replace(/\.[^.]+$/, ''), url: j.url, visible: true } });
          ok++;
        } catch (e) { toast(`${f.name}: ${e.message}`, 'bad'); }
      }
      st.textContent = '';
      if (ok) { toast(`อัปโหลด ${ok} ไฟล์แล้ว`, 'ok'); draw(); }
    };
    ['dragenter', 'dragover'].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.add('over'); }));
    ['dragleave', 'drop'].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.remove('over'); }));
    drop.addEventListener('drop', e => take(e.dataTransfer.files));
    $('#pick', box).onchange = e => { take(e.target.files); e.target.value = ''; };
  }

  /* ---------------- ข้อมูลครู + ตารางสอน (ตั้งค่า) ---------------- */
  async function profileCard(box) {
    let pr;
    try { pr = await Api.rpc('teacher_profile_get'); } catch (e) { box.innerHTML = ''; return; }
    pr = pr || {};
    const grid = {}; (pr.schedule || []).forEach(x => { grid[x.d + '-' + x.p] = { s: x.s, r: x.r }; });
    let day = 1;
    box.innerHTML = `<form class="card form" id="prof" style="max-width:640px;margin-top:14px">
      <div class="full"><b>ข้อมูลครู (นักเรียนกดปุ่ม "ข้อมูลครู" เพื่อดู)</b></div>
      ${field('ลิงก์รูปครู (https://…)', 'photo', pr.photo || '', 'type="url" placeholder="ไม่ใส่ก็ได้"', true)}
      ${field('LINE OA (https://lin.ee/… หรือ https://line.me/…)', 'line_oa', pr.line_oa || '', 'type="url" placeholder="ช่องทางติดต่อทางการ"', true)}
      ${field('เบอร์โทร', 'phone', pr.phone || '', 'maxlength="30"')}${field('อีเมล', 'email', pr.email || '', 'maxlength="100"')}
      ${field('ห้องพักครู / ที่พบครู', 'office', pr.office || '', 'maxlength="100"', true)}
      <div class="full"><label class="f">เกี่ยวกับครู</label><textarea name="about" rows="2" maxlength="500">${esc(pr.about || '')}</textarea></div>
      <div class="full"><b>ตารางสอน</b><div class="small dim">คาบ 1 เริ่ม 08:30 คาบละ 50 นาที · คาบ 9 เริ่ม 16:00 · ช่องที่ไม่ได้สอนเว้นว่าง (ไม่มีพักกลางวันตายตัว)</div>
        <div class="row" id="days" style="margin:8px 0">${PERIOD_DAYS.map((d, i) => `<button type="button" class="btn sm" data-day="${i + 1}">${d}</button>`).join('')}</div>
        <div id="prows" class="stack"></div></div>
      <div class="full"><button class="btn primary" id="psave">บันทึกข้อมูลครูและตารางสอน</button></div></form>`;
    const form = $('#prof', box);
    const keep = () => $$('[data-cell]', form).forEach(i => { const [d, p, k] = i.dataset.cell.split('-'); const key = d + '-' + p; (grid[key] = grid[key] || { s: '', r: '' })[k] = i.value; });
    const drawDay = () => {
      $$('[data-day]', form).forEach(b => b.classList.toggle('primary', Number(b.dataset.day) === day));
      $('#prows', form).innerHTML = Array.from({ length: 9 }, (_, i) => i + 1).map(p => { const g = grid[day + '-' + p] || { s: '', r: '' };
        return `<div class="row" style="gap:6px;align-items:center"><span class="small" style="width:92px;flex:none"><b>คาบ ${p}</b><br><span class="dim">${periodText(p)}</span></span>
          <input data-cell="${day}-${p}-s" value="${esc(g.s)}" placeholder="วิชา / ห้องเรียนที่สอน เช่น ฟิสิกส์ ม.6/1" maxlength="80" style="flex:2;min-width:0"><input data-cell="${day}-${p}-r" value="${esc(g.r)}" placeholder="ห้อง" maxlength="40" style="flex:1;min-width:0"></div>`; }).join('');
    };
    $$('[data-day]', form).forEach(b => b.onclick = () => { keep(); day = Number(b.dataset.day); drawDay(); });
    drawDay();
    form.onsubmit = e => {
      e.preventDefault(); keep();
      const schedule = Object.entries(grid).filter(([, g]) => (g.s || '').trim() || (g.r || '').trim()).map(([k, g]) => ({ d: Number(k.split('-')[0]), p: Number(k.split('-')[1]), s: g.s, r: g.r }));
      const v = {}; ['photo', 'line_oa', 'phone', 'email', 'office', 'about'].forEach(k => v[k] = form.elements[k].value.trim());
      busy($('#psave', form), async () => { await Api.rpc('teacher_profile_save', { p: { ...v, schedule } }); toast('บันทึกข้อมูลครูและตารางสอนแล้ว', 'ok'); });
    };
  }

  /* ---------------- รายวิชา ---------------- */
  function subjectForm(s) {
    const v = s || { color: '#4f93d9', show_grade: false, show_rank: false };
    const copyOpt = s || !db.subjects.length ? '' : `<div class="full"><label class="f">คัดลอกโครงสร้างคะแนนจากวิชา</label>
        <select name="copy_from"><option value="">ไม่คัดลอก (วิชาว่าง)</option>${db.subjects.map(x => `<option value="${esc(x.id)}">${esc(x.code)} ${esc(x.name)}</option>`).join('')}</select>
        <div class="small dim">ได้รายการคะแนนและน้ำหนักเหมือนวิชาเดิม ส่วนงาน วิดีโอ แบบทดสอบ และนักเรียน ใส่ใหม่เอง</div></div>`;
    const have = s ? enrolled(s.id) : new Set();
    const roomList = rooms(db.students).map(r => {
      const sids = db.students.filter(x => roomOf(x) === r).map(x => x.sid);
      return { r, sids, was: !!s && sids.length > 0 && sids.every(id => have.has(id)) };
    });
    const roomOpt = roomList.length ? `<div class="full"><label class="f">ใช้กับห้องไหน (ติ๊กห้องที่เรียนวิชานี้)</label>
        <div class="row">${roomList.map((x, i) => `<label class="check"><input type="checkbox" name="rm_${i}" ${x.was ? 'checked' : ''}> ${esc(x.r)} <span class="dim small">(${x.sids.length})</span></label>`).join('')}</div>
        <div class="small dim">เพิ่มห้องทีหลังได้ที่แท็บนักเรียน</div></div>` : '';
    formModal(s ? 'แก้รายวิชา' : 'เพิ่มรายวิชา', `
      ${copyOpt}${field('รหัสวิชา', 'code', v.code, 'required')}${field('หน่วยกิต / คาบ', 'credit', v.credit)}
      ${field('ชื่อวิชา', 'name', v.name, 'required', true)}
      ${field('สีประจำวิชา', 'color', v.color, 'type="color"')}${field('ลำดับการแสดง', 'sort', v.sort ?? 0, 'type="number"')}
      <label class="check full"><input type="checkbox" name="show_grade" ${v.show_grade ? 'checked' : ''}> ประกาศเกรดให้นักเรียนเห็น</label>
      <label class="check full"><input type="checkbox" name="show_rank" ${v.show_rank ? 'checked' : ''}> แสดงอันดับและสถิติห้อง</label>${roomOpt}`,
      async values => {
        const { copy_from, ...rest } = values;
        roomList.forEach((x, i) => delete rest['rm_' + i]);
        const id = copy_from ? await Api.rpc('teacher_copy_subject', { p_from: copy_from, p: rest })
          : await Api.rpc('teacher_save_subject', { p: { ...rest, id: v.id || '' } });
        for (const [i, x] of roomList.entries()) {
          if (values['rm_' + i] !== x.was) await Api.rpc('teacher_enroll', { p_subject: id, p_sids: x.sids, p_on: values['rm_' + i] });
        }
      });
  }
  // ลิงก์กลุ่ม LINE ต่อวิชา และต่อห้อง (นักเรียนเห็นเฉพาะวิชาที่ลง + ห้องตัวเอง)
  async function lineForm(sub) {
    const cur = await Api.rpc('teacher_line_links', { p_subject: sub.id });
    const url = room => cur.find(x => x.room === room)?.url || '';
    const ids = enrolled(sub.id);
    const rms = [...new Set(db.students.filter(s => ids.has(s.sid)).map(s => roomOf(s)))].sort((a, b) => a.localeCompare(b, 'th', { numeric: true }));
    const row = (room, label) => `<div><label class="f">${esc(label)}</label><input type="url" data-lr="${esc(room)}" value="${esc(url(room))}" placeholder="https://line.me/ti/g/…  หรือ  https://lin.ee/…" maxlength="300"></div>`;
    const m = modal('กลุ่ม LINE · ' + sub.code + ' ' + sub.name,
      `<div class="stack">${row('', 'กลุ่มของทั้งวิชา (ทุกห้อง)')}${rms.map(r => row(r, 'ห้อง ' + r)).join('')}
      <div class="small dim">ว่างไว้ = ไม่มีลิงก์ · นักเรียนเห็นปุ่ม LINE ของวิชานี้กับของห้องตัวเองเท่านั้น · ใช้ได้เฉพาะลิงก์ LINE (https://line.me/… หรือ https://lin.ee/…)</div></div>`,
      { foot: '<button class="btn primary" id="lsave">บันทึก</button>' });
    $('#lsave', m.el).onclick = e => busy(e.target, async () => {
      for (const i of $$('[data-lr]', m.el)) {
        if (i.value.trim() !== url(i.dataset.lr)) await Api.rpc('teacher_line_save', { p_subject: sub.id, p_room: i.dataset.lr, p_url: i.value });
      }
      m.close(); toast('บันทึกลิงก์ LINE แล้ว', 'ok');
    });
  }
  function subjectsTab(box) {
    box.innerHTML = `<div class="stack"><div><button class="btn primary" id="add">+ รายวิชา</button></div><div class="grid">
      ${db.subjects.map(s => `<div class="card stack" style="border-top:5px solid ${esc(s.color)}">
        <div><span class="badge">${esc(s.code)}</span><h3>${esc(s.name)}</h3><div class="small dim">${esc(s.credit)} · นักเรียน ${enrolled(s.id).size} คน</div></div>
        <div class="row"><span class="badge ${s.show_grade ? 'ok' : ''}">เกรด: ${s.show_grade ? 'ประกาศแล้ว' : 'ยังไม่ประกาศ'}</span><span class="badge">อันดับ: ${s.show_rank ? 'แสดง' : 'ซ่อน'}</span></div>
        <div class="row"><button class="btn sm" data-edit="${esc(s.id)}">แก้</button><button class="btn sm" data-line="${esc(s.id)}">กลุ่ม LINE</button><button class="btn sm red" data-del="${esc(s.id)}">ลบ</button></div></div>`).join('')}
      </div></div>`;
    $('#add').onclick = () => subjectForm();
    $$('[data-line]', box).forEach(b => b.onclick = () => lineForm(db.subjects.find(s => s.id === b.dataset.line)));
    $$('[data-edit]', box).forEach(b => b.onclick = () => subjectForm(db.subjects.find(s => s.id === b.dataset.edit)));
    $$('[data-del]', box).forEach(b => b.onclick = () => {
      const s = db.subjects.find(x => x.id === b.dataset.del);
      remove('subject', s.id, `ลบวิชา ${s.code} พร้อมรายการคะแนน คะแนน แบบทดสอบ และผลสอบทั้งหมดของวิชา กู้คืนไม่ได้`);
    });
  }

  /* ---------------- ข่าว / ปฏิทิน ---------------- */
  function postForm(p) {
    const v = p || { kind: 'news' };
    formModal(p ? 'แก้ประกาศ' : 'ประกาศใหม่', `
      <div><label class="f">ชนิด</label><select name="kind"><option value="news">ข่าว / ประกาศ</option><option value="event" ${v.kind === 'event' ? 'selected' : ''}>กิจกรรมในปฏิทิน</option></select></div>
      <div><label class="f">ให้ใครเห็น</label><select name="subject_id"><option value="">ทุกคน (รวมหน้าแรก)</option>${subjectOptions(v.subject_id)}</select></div>
      ${field('หัวข้อ', 'title', v.title, 'required', true)}
      <div class="full"><label class="f">รายละเอียด</label><textarea name="body" rows="4">${esc(v.body || '')}</textarea></div>
      <div id="datebox">${field('วันที่ของกิจกรรมในปฏิทิน', 'event_date', v.event_date || '', 'type="date"')}</div>
      ${field('ลิงก์รูปประกอบ (https://… หรือลิงก์แชร์รูปจาก Google Drive)', 'image', v.image || '', 'type="url" placeholder="ไม่ใส่ก็ได้"', true)}
      ${field('ลิงก์ไปเว็บอื่น (https://…)', 'link', v.link, 'type="url" placeholder="ไม่ใส่ก็ได้"', true)}
      <div class="full small dim">ประกาศทั่วไปไม่ต้องระบุวันที่ · วันที่ใช้เฉพาะ "กิจกรรมในปฏิทิน" · นักเรียนจะเห็นรูปในกรอบ และมีปุ่มเปิดลิงก์</div>`,
      values => {
        if (values.kind === 'event' && !values.event_date) { toast('กิจกรรมในปฏิทินต้องมีวันที่', 'bad'); return false; }
        if (values.kind === 'news') values.event_date = '';
        return Api.rpc('teacher_save_post', { p: { ...values, id: v.id || '' } });
      });
    const syncKind = () => { $('#datebox').style.display = $('#mf [name=kind]').value === 'event' ? '' : 'none'; };
    $('#mf [name=kind]').addEventListener('change', syncKind); syncKind();
  }
  function postsTab(box) {
    box.innerHTML = `<div class="stack"><div><button class="btn primary" id="add">+ ประกาศ / กิจกรรม</button></div>
      <div class="list">${db.posts.map(p => {
        const s = db.subjects.find(x => x.id === p.subject_id);
        return `<div class="card row between"><div class="grow"><span class="badge">${p.kind === 'news' ? 'ข่าว' : 'ปฏิทิน ' + esc(thDate(p.event_date))}</span>
          <span class="badge">${s ? esc(s.code) : 'ทุกคน'}</span><h4>${esc(p.title)}</h4><div class="small dim" style="white-space:pre-line">${esc(p.body)}</div></div>
          <div class="row"><button class="btn sm" data-edit="${esc(p.id)}">แก้</button><button class="btn sm red" data-del="${esc(p.id)}">ลบ</button></div></div>`;
      }).join('') || '<div class="card empty">ยังไม่มีประกาศ</div>'}</div></div>`;
    $('#add').onclick = () => postForm();
    $$('[data-edit]', box).forEach(b => b.onclick = () => postForm(db.posts.find(p => p.id === b.dataset.edit)));
    $$('[data-del]', box).forEach(b => b.onclick = () => remove('post', b.dataset.del, 'ลบประกาศนี้'));
  }

  function settingsTab(box) {
    const s = db.settings;
    box.innerHTML = `<form class="card form" id="set" style="max-width:640px">
      ${field('ชื่อเว็บ', 'site', s.site, 'required', true)}${field('ชื่อครูผู้สอน', 'teacher', s.teacher)}${field('LINE', 'line', s.line)}
      ${field('ภาคเรียน', 'term', s.term, 'maxlength="20" placeholder="เช่น 2"')}${field('ปีการศึกษา', 'year', s.year, 'maxlength="20" placeholder="เช่น 2569"')}
      ${field('คำคมหน้าแรก', 'quote', s.quote, '', true)}<div class="full"><button class="btn primary">บันทึก</button></div></form>
    <div id="tprof"></div>
    <form class="card form" id="colors" style="max-width:640px;margin-top:14px"><div class="full"><b>สีของเว็บ</b><div class="small dim">เลือกแล้วเห็นผลทันทีในเครื่องนี้ กด "บันทึกสีให้ทุกคน" เพื่อให้นักเรียนทุกคนเห็นสีเดียวกัน (ใช้ได้ทั้งโหมดสว่างและมืด)</div></div>
      <div class="full row" id="cpre" style="flex-wrap:wrap;gap:8px">${Colors.PRESETS.map((p, i) => `<button type="button" class="btn sm" data-p="${i}">${p[1] ? `<span style="display:inline-block;width:14px;height:14px;border-radius:50%;background:${p[1]};vertical-align:-2px;margin-right:6px"></span>` : ''}${esc(p[0])}</button>`).join('')}</div>
      ${[['c_main', 'สีหลัก (ปุ่ม ตัวเลือกที่เลือก)', '#4f82ad'], ['c_second', 'สีรอง (ไอคอน วงแหวนคะแนน)', '#9dc3e2'], ['c_bg', 'สีพื้นหลัง (เป็นโทนอ่อน/เข้มตามโหมด)', '#6a7a99']].map(([k, l, d]) => `<label class="field"><span>${l}</span><input type="color" name="${k}" value="${Colors.ok(s[k]) ? s[k] : d}" data-set="${Colors.ok(s[k]) ? 1 : 0}" style="height:44px;width:100%;padding:2px"></label>`).join('')}
      <div class="full row" style="gap:8px;flex-wrap:wrap"><button class="btn primary">บันทึกสีให้ทุกคน</button><button type="button" class="btn" id="creset">คืนค่าเดิม</button></div></form>`;
    profileCard($('#tprof', box));
    const cur = () => ({ main: $('#colors [name=c_main]').dataset.set === '1' ? $('#colors [name=c_main]').value : '', second: $('#colors [name=c_second]').dataset.set === '1' ? $('#colors [name=c_second]').value : '', bg: $('#colors [name=c_bg]').dataset.set === '1' ? $('#colors [name=c_bg]').value : '' });
    $$('#colors input[type=color]').forEach(i => i.oninput = () => { i.dataset.set = 1; Colors.apply(cur()); });
    $$('#cpre [data-p]').forEach(b => b.onclick = () => {
      const p = Colors.PRESETS[b.dataset.p];
      [['c_main', p[1], '#4f82ad'], ['c_second', p[2], '#9dc3e2'], ['c_bg', p[3], '#6a7a99']].forEach(([k, v, d]) => { const i = $('#colors [name=' + k + ']'); i.value = v || d; i.dataset.set = v ? 1 : 0; });
      Colors.apply(cur());
    });
    const saveColors = async c => { await Api.rpc('teacher_save_settings', { p: { c_main: c.main, c_second: c.second, c_bg: c.bg } }); Colors.apply(c); Colors.remember(c); toast('บันทึกสีแล้ว ทุกคนจะเห็นสีนี้', 'ok'); await reload(); };
    $('#colors').onsubmit = e => { e.preventDefault(); busy($('#colors .btn.primary'), () => saveColors(cur())); };
    $('#creset').onclick = () => busy($('#creset'), () => saveColors({ main: '', second: '', bg: '' }));
    $('#set').onsubmit = e => {
      e.preventDefault();
      busy($('#set button'), async () => {
        await Api.rpc('teacher_save_settings', { p: Object.fromEntries($$('#set [name]').map(f => [f.name, f.value.trim()])) });
        toast('บันทึกแล้ว', 'ok'); await reload();
      });
    };
  }

  function draw() {
    if (App.cleanup) { App.cleanup(); App.cleanup = null; }   // หยุดตัวจับเวลาของแท็บก่อนหน้า
    const box = $('#tbody');
    if (!box) return;
    $$('[data-tab]').forEach(b => b.classList.toggle('on', b.dataset.tab === tab));
    const views = { scores: scoresTab, work: workTab, quizzes: el => Editor.tab(el, ctx), videos: el => VideoTeacher.tab(el, ctx), live: el => LiveTeacher.tab(el, ctx), attend: el => LiveTeacher.attendanceTab(el, ctx), students: studentsTab, requests: requestsTab, docs: docsTab, media: mediaTab, bonus: bonusTab, subjects: subjectsTab, posts: postsTab, settings: settingsTab };
    Promise.resolve(views[tab](box)).catch(e => toast(e.message, 'bad'));
  }

  const ctx = {
    get db() { return db; }, get subjectId() { return subjectId; }, set subjectId(v) { subjectId = v; },
    subjectOptions, enrolled, formModal, field, remove, reload, redraw: () => draw(), csv
  };

  function loginView() {
    header('');
    $('#app').innerHTML = `<form class="card stack" id="tl" style="max-width:420px;margin:60px auto">
      <h2 class="center">ครูผู้สอน</h2>
      <div><label class="f">อีเมล</label><input id="em" type="email" autocomplete="username" required></div>
      <div><label class="f">รหัสผ่าน</label><input id="pw" type="password" autocomplete="current-password" required></div>
      <button class="btn primary">เข้าสู่ระบบ</button>
      ${Api.live ? '' : '<div class="small center" style="color:var(--warn);font-weight:600">โหมดทดลองในเครื่อง ใส่อะไรก็ได้</div>'}
      <a href="#/" class="small dim center">กลับหน้าแรก</a></form>`;
    $('#tl').onsubmit = e => {
      e.preventDefault();
      busy($('#tl button'), async () => { await Api.teacherSignIn($('#em').value, $('#pw').value); App.render(); });
    };
  }

  async function render() {
    if (!await Api.hasTeacherSession()) return loginView();
    try { await load(); }
    catch (e) {
      if (e.code !== '42501') throw e;
      await Api.teacherSignOut();
      toast('บัญชีนี้ไม่ได้รับสิทธิ์ครู', 'bad');
      return loginView();
    }
    header(db.settings.site, 'ฝั่งครูผู้สอน', '', '', `<button class="round menu-btn" id="menu" aria-label="เมนู" title="เมนู">${ICON.menu}</button><button class="round" id="out" aria-label="ออกจากระบบ" title="ออกจากระบบ">${ICON.logout}</button>`);
    $('#out').onclick = async () => { await Api.teacherSignOut(); db = null; App.go(''); };
    $('#app').innerHTML = `<div class="stack"><div class="tabs all no-print">${TABS.map(t => `<button class="tab" data-tab="${t[0]}">${t[1]}</button>`).join('')}</div><div id="tbody"></div></div>`;
    document.querySelector('.drawer-scrim')?.remove(); document.querySelector('.drawer')?.remove();
    document.body.insertAdjacentHTML('beforeend', `<div class="drawer-scrim no-print"></div><aside class="drawer no-print" aria-label="เมนูครู"><div class="drawer-head"><b>เมนู</b><button class="round" id="dclose" aria-label="ปิดเมนู">${ICON.close || '✕'}</button></div>${TABS.map(t => `<button class="tab" data-tab="${t[0]}">${t[1]}</button>`).join('')}</aside>`);
    const dr = on => { document.body.classList.toggle('drawer-open', on); };
    $('#menu').onclick = () => dr(true);
    $('#dclose').onclick = () => dr(false);
    document.querySelector('.drawer-scrim').onclick = () => dr(false);
    $$('[data-tab]').forEach(b => b.onclick = () => { tab = b.dataset.tab; dr(false); draw(); });
    setReqBadge();
    pollWork();
    clearInterval(workTimer); workTimer = setInterval(pollWork, 120000);
    if (!window._phWorkVis) { window._phWorkVis = true; document.addEventListener('visibilitychange', () => { if (!document.hidden) pollWork(); }); }
    draw();
  }

  return { render, parseRoster };
})();
