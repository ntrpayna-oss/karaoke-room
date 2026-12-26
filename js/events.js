// ตัวกลางส่งเหตุการณ์ระหว่างโมดูล + ตัวจับเวลา requestAnimationFrame ร่วม
const target = new EventTarget();

export function emit(name, detail) {
  target.dispatchEvent(new CustomEvent(name, { detail }));
}

/** ลงทะเบียนรับเหตุการณ์ คืนค่าฟังก์ชันยกเลิก */
export function on(name, fn) {
  const h = (e) => fn(e.detail);
  target.addEventListener(name, h);
  return () => target.removeEventListener(name, h);
}

// rAF loop เดียวทั้งแอป ทำงานเฉพาะตอนที่มีผู้ใช้งาน
const subs = new Set();
let raf = 0;
function frame(ts) {
  for (const fn of subs) fn(ts);
  raf = subs.size ? requestAnimationFrame(frame) : 0;
}
export function onFrame(fn) {
  subs.add(fn);
  if (!raf) raf = requestAnimationFrame(frame);
  return () => subs.delete(fn);
}
