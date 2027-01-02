// ของใช้ร่วม: ข้อความ หน้าต่าง การเรียกฐานข้อมูล และการเปลี่ยนหน้า
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const num = v => v === null || v === undefined || v === '' ? '-' : String(Math.round(Number(v) * 100) / 100);
const PERIODS = ['ก่อนกลางภาค', 'สอบกลางภาค', 'หลังกลางภาค', 'สอบปลายภาค'];
const PARTS = { mc: 'ปรนัย', sub: 'อัตนัย' };   // ส่วนของข้อสอบ (เฉพาะสอบกลางภาค / สอบปลายภาค)
const PERIOD_MAX = [20, 20, 30, 30];   // คะแนนเต็มแต่ละช่วง (คงที่ ตรงกับ private.period_max)
const QUIZ_MAX = 10;                    // Quiz Live เต็ม 10 รวมทั้งหมด 110
const clock = sec => `${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(Math.floor(sec % 60)).padStart(2, '0')}`;
// เวลาคาบเรียน: คาบ 1 เริ่ม 08:30 คาบละ 50 นาที (คาบ 1–8 ต่อเนื่อง) คาบ 9 เริ่ม 16:00
const PERIOD_DAYS = ['จันทร์', 'อังคาร', 'พุธ', 'พฤหัสบดี', 'ศุกร์'];
const periodMin = n => { const a = n <= 8 ? 510 + 50 * (n - 1) : 960; return [a, a + 50]; };
const hhmm = m => String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
const periodText = n => { const [a, b] = periodMin(n); return hhmm(a) + '–' + hhmm(b); };
const thDate = d => d ? new Date(d).toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: '2-digit' }) : '';
const fullName = s => `${s.prefix || ''}${s.first_name} ${s.last_name || ''}`.trim();
const roomOf = s => `${s.grade}/${s.room}`;
const safeUrl = u => /^https?:\/\//i.test(u || '') ? u : '';

// ข้อความโจทย์ยอมให้ใช้แท็กจัดรูปแบบง่าย ๆ เท่านั้น
function safeHtml(html) {
  const allow = new Set(['STRONG', 'B', 'EM', 'I', 'U', 'SUB', 'SUP', 'BR', 'P', 'UL', 'OL', 'LI', 'CODE']);
  const walk = node => [...node.childNodes].map(c => {
    if (c.nodeType === 3) return esc(c.textContent);
    if (c.nodeType !== 1 || ['SCRIPT', 'STYLE'].includes(c.tagName)) return '';
    const t = c.tagName.toLowerCase();
    if (!allow.has(c.tagName)) return walk(c);
    return t === 'br' ? '<br>' : `<${t}>${walk(c)}</${t}>`;
  }).join('');
  return walk(new DOMParser().parseFromString(String(html || ''), 'text/html').body);
}

function toast(msg, type = '') {
  const el = document.createElement('div');
  el.className = 'toast ' + type;
  el.textContent = msg;
  $('#toasts').appendChild(el);
  setTimeout(() => el.remove(), type === 'bad' ? 6000 : 3200);
}

// หน้าต่าง: ปิดด้วย ✕ / ยกเลิก / Esc เท่านั้น (แตะพื้นหลังไม่ปิด กันข้อมูลหาย)
function modal(title, body, { foot = '', wide = false, onClose } = {}) {
  const el = document.createElement('div');
  el.className = 'scrim';
  el.innerHTML = `<div class="dialog ${wide ? 'lg' : ''}" role="dialog" aria-modal="true">
    <div class="dhead"><h3 class="grow">${esc(title)}</h3><button class="x" type="button" data-close aria-label="ปิด">✕</button></div>
    <div class="dbody">${body}</div>${foot ? `<div class="dfoot">${foot}</div>` : ''}</div>`;
  document.body.appendChild(el);
  document.body.classList.add('locked');
  const close = () => {
    el.remove();
    document.removeEventListener('keydown', onKey);
    if (!$('.scrim')) document.body.classList.remove('locked');
    if (onClose) onClose();
  };
  const onKey = e => { if (e.key === 'Escape' && [...$$('.scrim')].pop() === el) close(); };
  document.addEventListener('keydown', onKey);
  el.addEventListener('click', e => { if (e.target.closest('[data-close]')) close(); });
  return { el, close };
}

function ask(text, { ok = 'ยืนยัน', danger = false } = {}) {
  return new Promise(resolve => {
    let answer = false;
    const m = modal('ยืนยัน', `<p style="white-space:pre-line;margin:0">${esc(text)}</p>`, {
      foot: `<button class="btn" data-close>ยกเลิก</button><button class="btn ${danger ? 'red' : 'primary'}" data-ok>${esc(ok)}</button>`,
      onClose: () => resolve(answer)
    });
    $('[data-ok]', m.el).onclick = () => { answer = true; m.close(); };
  });
}

// กดปุ่มแล้วล็อกไว้ระหว่างทำงาน แสดงข้อผิดพลาดเป็นข้อความ
async function busy(button, fn) {
  if (button) button.disabled = true;
  try { return await fn(); }
  catch (e) { toast(e.message || String(e), 'bad'); }
  finally { if (button) button.disabled = false; }
}

const Api = (() => {
  const live = !!CONFIG.url;
  const sb = live ? window.supabase.createClient(CONFIG.url, CONFIG.key) : null;
  const DEV_TEACHER = '00000000-0000-4000-8000-000000000001';

  async function rpc(fn, args = {}) {
    if (live) {
      const { data, error } = await sb.rpc(fn, args);
      if (error) throw Object.assign(new Error(error.message), { code: error.code });
      return data;
    }
    const res = await fetch('rpc/' + fn, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...(sessionStorage.getItem('hub-dev') ? { 'x-dev-user': DEV_TEACHER } : {}) },
      body: JSON.stringify(args)
    });
    const body = await res.json();
    if (!res.ok) throw Object.assign(new Error(body.message), { code: body.code });
    return body.data;
  }
  async function teacherSignIn(email, password) {
    if (!live) { sessionStorage.setItem('hub-dev', '1'); return; }
    const { error } = await sb.auth.signInWithPassword({ email, password });
    if (error) throw new Error('อีเมลหรือรหัสผ่านไม่ถูกต้อง');
  }
  async function teacherSignOut() {
    if (!live) sessionStorage.removeItem('hub-dev');
    else await sb.auth.signOut();
  }
  async function hasTeacherSession() {
    if (!live) return !!sessionStorage.getItem('hub-dev');
    return !!(await sb.auth.getSession()).data.session;
  }
  return { rpc, teacherSignIn, teacherSignOut, hasTeacherSession, live };
})();

const Store = {
  get token() { return sessionStorage.getItem('hub-token'); },
  set token(v) { v ? sessionStorage.setItem('hub-token', v) : sessionStorage.removeItem('hub-token'); }
};

const svg = d => `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const ICON = {
  user: svg('<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4.4 3.6-7 8-7s8 2.6 8 7"/>'),
  book: svg('<path d="M4 5a2 2 0 0 1 2-2h12v16H6a2 2 0 0 0-2 2z"/><path d="M4 19V5M8 7h6"/>'),
  phone: svg('<path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z"/>'),
  mail: svg('<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/>'),
  pin: svg('<path d="M12 21s7-6.2 7-11.5a7 7 0 0 0-14 0C5 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/>'),
  flask: svg('<path d="M9 3h6M10 3v6l-5.5 9.5A2 2 0 0 0 6.2 21h11.6a2 2 0 0 0 1.7-2.5L14 9V3"/><path d="M7.5 15h9"/>'),
  pencil: svg('<path d="M4 20l1-4L16.5 4.5a2.1 2.1 0 0 1 3 3L8 19z"/><path d="M14 7l3 3"/>'),
  home: svg('<path d="M3 11 12 3l9 8"/><path d="M5 10v10h14V10"/><path d="M10 20v-6h4v6"/>'),
  file: svg('<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5M9 13h6M9 17h6"/>'),
  calendar: svg('<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M3 10h18M8 3v4M16 3v4"/>'),
  video: svg('<rect x="3" y="5" width="18" height="14" rx="3"/><path d="m10 9 5 3-5 3z"/>'),
  quiz: svg('<path d="M14 4H6a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2v-7"/><path d="m18 3 3 3-9 9-4 1 1-4z"/>'),
  menu: svg('<path d="M4 7h16M4 12h16M4 17h16"/>'),
  close: svg('<path d="M6 6l12 12M18 6 6 18"/>'),
  download: svg('<path d="M12 4v11"/><path d="m7 11 5 5 5-5"/><path d="M5 20h14"/>'),
  logout: svg('<path d="M9 4H5a1 1 0 0 0-1 1v14a1 1 0 0 0 1 1h4"/><path d="m15 8 4 4-4 4M19 12H9"/>'),
  award: svg('<circle cx="12" cy="9" r="6"/><path d="m9 14-2 7 5-3 5 3-2-7"/>'),
  star: svg('<path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z"/>'),
  trophy: svg('<path d="M8 4h8v5a4 4 0 0 1-8 0z"/><path d="M8 6H4a4 4 0 0 0 4 5M16 6h4a4 4 0 0 1-4 5M12 13v4M8 21h8"/>'),
  live: svg('<circle cx="12" cy="12" r="2"/><path d="M7.8 7.8a6 6 0 0 0 0 8.4M16.2 7.8a6 6 0 0 1 0 8.4M4.9 4.9a10 10 0 0 0 0 14.2M19.1 4.9a10 10 0 0 1 0 14.2"/>'),
  bell: svg('<path d="M6 9a6 6 0 0 1 12 0c0 6 2 7.5 2 7.5H4S6 15 6 9z"/><path d="M10 20a2 2 0 0 0 4 0"/>'),
  sun: svg('<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>'),
  moon: svg('<path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/>'),
  percent: svg('<path d="M19 5 5 19"/><circle cx="7" cy="7" r="2.5"/><circle cx="17" cy="17" r="2.5"/>'),
  atom: svg('<circle cx="12" cy="12" r="1.6" fill="currentColor"/><ellipse cx="12" cy="12" rx="10" ry="4" transform="rotate(30 12 12)"/><ellipse cx="12" cy="12" rx="10" ry="4" transform="rotate(150 12 12)"/><ellipse cx="12" cy="12" rx="10" ry="4" transform="rotate(90 12 12)"/>')
};

// badge = ตัวอักษรในวงกลมซ้าย (ค่าเริ่มต้นเป็นรูปอะตอม)
// แถบหัวค้างบนสุด: ปุ่มของหน้า (แจ้งเตือน) → สลับโหมดสว่าง/มืด → ปุ่มท้าย (ออก)
const Theme = {
  get: () => document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light',
  icon() { return this.get() === 'dark' ? ICON.moon : ICON.sun; },
  html() { return `<span class="tl">${this.get() === 'dark' ? 'มืด' : 'สว่าง'}</span>${this.icon()}`; },
  set(t) {
    document.documentElement.dataset.theme = t;
    try { localStorage.setItem('ph-theme', t); } catch (e) { /* ใช้ได้ต่อโดยไม่จำค่า */ }
    const m = document.querySelector('meta[name=theme-color]'); if (m) m.content = t === 'dark' ? '#18202b' : '#f6f3f9';
    $$('[data-theme-toggle]').forEach(b => { b.innerHTML = this.html(); b.setAttribute('aria-label', t === 'dark' ? 'เปลี่ยนเป็นโหมดสว่าง' : 'เปลี่ยนเป็นโหมดมืด'); });
  },
  toggle() { this.set(this.get() === 'dark' ? 'light' : 'dark'); }
};
document.addEventListener('click', e => { if (e.target.closest('[data-theme-toggle]')) Theme.toggle(); });
// รูปที่โหลดไม่ขึ้น (ลิงก์เสีย/ไม่ได้แชร์) ซ่อนกรอบทิ้ง ไม่ให้เห็นรูปแตก
document.addEventListener('error', e => { if (e.target?.matches?.('img[data-hide-err]')) { const b = e.target.closest('.news-img'); if (b) b.style.display = 'none'; } }, true);

// สีของเว็บ: ครูตั้งในหน้าตั้งค่า (เก็บใน settings: c_main, c_second, c_bg) ทุกคนเห็นเหมือนกัน
// จำค่าล่าสุดไว้ในเครื่อง (ph-colors) เพื่อไม่ให้สีกระพริบตอนเปิดเว็บ ค่าต้องเป็น #rrggbb เท่านั้น
const Colors = {
  PRESETS: [
    ['ค่าเดิม', '', '', ''], ['ฟ้าทะเล', '#2f80c8', '#7cc4ee', '#1f4f7a'], ['ม่วงลาเวนเดอร์', '#7c5cc4', '#c4a8ee', '#3b2a6b'],
    ['เขียวมรกต', '#1f9d74', '#7fd8b8', '#14513f'], ['ส้มพีช', '#e0743d', '#f6b48f', '#6b3318'], ['ชมพูหวาน', '#d6457f', '#f4a6c4', '#6b1f3f']],
  ok: v => /^#[0-9a-f]{6}$/i.test(v || ''),
  lum(h) { const [r, g, b] = [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255).map(c => c <= .03928 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4); return .2126 * r + .7152 * g + .0722 * b; },
  css(c) {
    const m = this.ok(c?.main) ? c.main : '', sc = this.ok(c?.second) ? c.second : '', bg = this.ok(c?.bg) ? c.bg : '';
    let t = '';
    if (m) t += `:root,:root[data-theme=dark]{--blue-strong:${m};--ring-c:${m};--on-primary:${this.lum(m) > .45 ? '#1b1b1f' : '#fff'}}
:root[data-theme=dark] .btn.primary,:root[data-theme=dark] .nav button.on{box-shadow:0 0 16px color-mix(in srgb,${m} 38%,transparent)}
:root .greet{color:${this.lum(m) > .45 ? '#1b1b1f' : '#fff'};background:linear-gradient(135deg,${m},color-mix(in srgb,${m} 74%,${this.lum(m) > .45 ? '#fff' : '#000'}))}
:root .greetlink{color:inherit}
:root[data-theme=dark] .greet{color:#fff;background:linear-gradient(135deg,color-mix(in srgb,${m} 48%,#3b3f4d),color-mix(in srgb,${m} 16%,#24252c))}
:root[data-theme=dark] .greetlink{color:#fff}`;
    if (sc) t += `:root,:root[data-theme=dark]{--blue:${sc};--ring-a:${sc};--ring-b:color-mix(in srgb,${sc} 55%,${m || '#4f82ad'})}`;
    if (bg) t += `:root{--bg:color-mix(in srgb,${bg} 9%,#fff)}
:root[data-theme=dark]{--bg:color-mix(in srgb,${bg} 30%,#0b0f16)}
:root[data-theme=dark] body{background:radial-gradient(120% 80% at 20% 0%,color-mix(in srgb,${bg} 55%,#0b0f16) 0,color-mix(in srgb,${bg} 34%,#0b0f16) 45%,color-mix(in srgb,${bg} 20%,#06090f) 100%) fixed}`;
    return t;
  },
  apply(c) {
    let st = document.getElementById('ph-colors'); if (!st) { st = document.createElement('style'); st.id = 'ph-colors'; document.head.appendChild(st); }
    st.textContent = this.css(c);
  },
  fromSettings: s => ({ main: s?.c_main, second: s?.c_second, bg: s?.c_bg }),
  remember(c) { try { localStorage.setItem('ph-colors', JSON.stringify(c)); } catch (e) { /* ไม่จำก็ใช้ได้ */ } },
  cached() { try { return JSON.parse(localStorage.getItem('ph-colors') || 'null'); } catch (e) { return null; } },
  async load() {
    try { const h = await Api.rpc('public_home'); const c = this.fromSettings(h.settings); this.apply(c); this.remember(c); } catch (e) { /* ใช้สีที่จำไว้ */ }
  }
};

// ติดตั้งเป็นแอป (PWA): Android/คอม = ปุ่มติดตั้งของเบราว์เซอร์  iPhone/iPad = แสดงวิธีเพิ่มไปที่หน้าจอโฮม
const Install = {
  ev: null,
  standalone: () => window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true,
  ios: () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1),
  can() { return !this.standalone() && (!!this.ev || this.ios()); },
  html() { return `<button class="round" data-install aria-label="ติดตั้งแอป" title="ติดตั้งแอปไว้ที่หน้าจอ" ${this.can() ? '' : 'hidden'}>${ICON.download}</button>`; },
  sync() { document.querySelectorAll('[data-install]').forEach(b => { b.hidden = !this.can(); }); },
  async run() {
    if (this.ev) { const e = this.ev; this.ev = null; e.prompt(); try { await e.userChoice; } catch (x) { /* ปิดหน้าต่างเอง */ } this.sync(); return; }
    modal('ติดตั้งแอปไว้ที่หน้าจอโฮม', `<div class="stack"><div class="small dim">ใช้ Safari บน iPhone / iPad (ถ้าเปิดในแอปอื่น ให้กด ⋯ แล้วเลือก "เปิดใน Safari" ก่อน)</div>
      <ol style="padding-left:20px;display:grid;gap:8px"><li>กดปุ่ม <b>แชร์</b> (สี่เหลี่ยมมีลูกศรชี้ขึ้น) ที่แถบด้านล่างหรือด้านบนของ Safari</li><li>เลื่อนลงแล้วเลือก <b>เพิ่มไปยังหน้าจอโฮม</b></li><li>กด <b>เพิ่ม</b> จะได้ไอคอน EduSphere บนหน้าจอ เปิดแล้วเต็มจอเหมือนแอป</li></ol>
      <div class="small dim">ข้อมูลคะแนนโหลดจากเว็บทุกครั้งที่เปิด ต้องต่ออินเทอร์เน็ต</div></div>`);
  }
};
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); Install.ev = e; Install.sync(); });
window.addEventListener('appinstalled', () => { Install.ev = null; Install.sync(); toast('ติดตั้งแอปเรียบร้อย', 'ok'); });
document.addEventListener('click', e => { if (e.target.closest('[data-install]')) Install.run(); });
// แถบแจ้งเมื่อไม่มีอินเทอร์เน็ต
(() => {
  const bar = () => { let b = document.getElementById('offline-bar'); if (!b) { b = document.createElement('div'); b.id = 'offline-bar'; b.setAttribute('role', 'status'); b.textContent = 'ไม่ได้ต่ออินเทอร์เน็ต · ข้อมูลคะแนนต้องต่อเน็ตถึงจะโหลดและบันทึกได้'; document.body.appendChild(b); } return b; };
  const upd = () => { const b = bar(); b.hidden = navigator.onLine; };
  window.addEventListener('online', upd); window.addEventListener('offline', upd);
  document.addEventListener('DOMContentLoaded', upd);
})();

function header(title, sub, actions = '', badge = '', after = '', quiet = false) {
  const label = Theme.get() === 'dark' ? 'เปลี่ยนเป็นโหมดสว่าง' : 'เปลี่ยนเป็นโหมดมืด';
  const theme = `<button class="round theme-pill" data-theme-toggle aria-label="${label}" title="สว่าง / มืด">${Theme.html()}</button>`;
  $('#top').innerHTML = `<div class="bar">${title ? `<div class="logo">${badge || '<img src="img/badge-96.png?v=85" alt="EduSphere">'}</div>
    ${quiet ? '<div class="grow"></div>' : `<div class="grow"><b>${esc(title)}</b><small>${esc(sub)}</small></div>`}` : '<div class="grow"></div>'}${actions}${Install.html()}${theme}${after}</div>`;
}

const App = {
  cleanup: null,
  async render() {
    if (this.cleanup) { this.cleanup(); this.cleanup = null; }
    $$('.scrim, .drawer, .drawer-scrim').forEach(s => s.remove());
    document.body.classList.remove('drawer-open');
    document.body.classList.remove('locked');
    const [page, arg] = location.hash.replace(/^#\/?/, '').split('/');
    $('#app').className = '';
    try {
      if (page === 't') await Teacher.render(arg);
      else if (Store.token && page === 'quiz') await Quiz.render(arg);
      else if (Store.token && page === 'video' && typeof VideoStudent !== 'undefined') await VideoStudent.render(arg);
      else if (Store.token && page === 'live' && typeof LiveStudent !== 'undefined') await LiveStudent.render(arg);
      else if (Store.token) await Student.home();
      else await Student.landing();
    } catch (e) {
      if (e.code === '28000') { Store.token = null; toast(e.message, 'bad'); return this.go(''); }
      header('');
      $('#app').innerHTML = `<div class="empty">${esc(e.message)}<p><button class="btn" onclick="App.render()">ลองอีกครั้ง</button></p></div>`;
    }
  },
  go(hash) {
    if (location.hash.replace(/^#\/?/, '') === hash) return this.render();
    location.hash = '#/' + hash;
  },
  start() {
    window.addEventListener('hashchange', () => this.render());
    Colors.apply(Colors.cached());
    Colors.load();
    this.render();
  }
};
