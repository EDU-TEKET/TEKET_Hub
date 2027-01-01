/* EduSphere by TE.KET: service worker ของเว็บแอป (PWA)
   เก็บเฉพาะ "ไฟล์โปรแกรม" (js / css / รูปของเว็บ ที่มี ?v= ต่อท้าย) ไว้ในเครื่องเพื่อเปิดเร็วขึ้น
   ไม่เก็บข้อมูลคะแนน รายชื่อ หรือคำตอบใด ๆ (ข้อมูลมาจากฐานข้อมูลทุกครั้งที่เปิด ต้องต่ออินเทอร์เน็ต)
   หน้า index.html โหลดจากเน็ตก่อนเสมอ เพื่อให้ได้เวอร์ชันใหม่ล่าสุดทันทีที่ครูอัปเดต */
const STATIC = 'edusphere-static';
const SHELL = 'edusphere-shell';
const FILE = /\.(?:js|css|png|jpe?g|webp|svg|ico|webmanifest)$/i;

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;   // ฐานข้อมูล ฟอนต์ ไลบรารีภายนอก: ไม่ยุ่ง
  if (req.mode === 'navigate') {
    e.respondWith((async () => {
      try {
        const res = await fetch(req);
        if (res.ok) { const c = await caches.open(SHELL); c.put('./index', res.clone()); }
        return res;
      } catch (err) {
        const hit = await (await caches.open(SHELL)).match('./index');
        return hit || new Response('ออฟไลน์อยู่ ต้องต่ออินเทอร์เน็ตเพื่อใช้งาน', { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
      }
    })());
    return;
  }
  if (!FILE.test(url.pathname) || !url.searchParams.has('v')) return;
  e.respondWith((async () => {
    const cache = await caches.open(STATIC);
    const hit = await cache.match(req);
    if (hit) return hit;
    const res = await fetch(req);
    if (res.ok) {
      // ลบไฟล์เดิมเวอร์ชันเก่าของ path เดียวกัน แล้วเก็บตัวใหม่
      for (const k of await cache.keys()) { const u = new URL(k.url); if (u.pathname === url.pathname && u.search !== url.search) await cache.delete(k); }
      cache.put(req, res.clone());
    }
    return res;
  })());
});
