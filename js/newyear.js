// ธีมต้อนรับปีใหม่: ท้องฟ้าพลุสีเงิน นับถอยหลัง และคำอวยพร เปิดปิดเองตามวันที่
const ink = () => getComputedStyle(document.body).getPropertyValue('--ink').trim() || '255 255 255';
const calm = matchMedia('(prefers-reduced-motion: reduce)');

/** ช่วงเทศกาล: ธันวาคมนับถอยหลัง, 1–15 มกราคมอวยพร, นอกนั้นหน้าแรกแบบปกติ */
export function season(now = new Date()) {
  const y = now.getFullYear(), m = now.getMonth(), d = now.getDate();
  if (m === 11) return { mode: 'count', year: y + 1 + 543, at: new Date(y + 1, 0, 1).getTime() };
  if (m === 0 && d <= 15) return { mode: 'hello', year: y + 543 };
  return null;
}
export const left = (at, now = Date.now()) => { const s = Math.max(0, Math.floor((at - now) / 1000)); return [Math.floor(s / 86400), Math.floor(s / 3600) % 24, Math.floor(s / 60) % 60, s % 60]; };

const fit = (cv, max = 1.5) => { const r = Math.min(max, devicePixelRatio), w = cv.clientWidth, h = cv.clientHeight; cv.width = Math.max(1, w * r); cv.height = Math.max(1, h * r); const c = cv.getContext('2d'); c.scale(r, r); return [c, w, h]; };
function flower(c, x, y, R, col, a, seed = 1, n = 54) {
  const rnd = (i) => { const v = Math.sin(i * 91.7 + seed * 37.3) * 9973; return v - Math.floor(v); };
  c.lineCap = 'round';
  for (let i = 0; i < n; i++) {
    const an = (i / n) * Math.PI * 2 + rnd(i) * 0.08, r = R * (0.62 + 0.38 * rnd(i + 9)), fall = R * 0.1, x1 = x + Math.cos(an) * r, y1 = y + Math.sin(an) * r + fall;
    const g = c.createLinearGradient(x, y, x1, y1); g.addColorStop(0.15, `rgb(${col} / 0)`); g.addColorStop(1, `rgb(${col} / ${a})`);
    c.strokeStyle = g; c.lineWidth = 1 + rnd(i + 4); c.beginPath(); c.moveTo(x + Math.cos(an) * r * 0.18, y + Math.sin(an) * r * 0.18); c.quadraticCurveTo(x + Math.cos(an) * r * 0.7, y + Math.sin(an) * r * 0.7, x1, y1); c.stroke();
    c.fillStyle = `rgb(${col} / ${a * 1.5})`; c.beginPath(); c.arc(x1, y1, 1.1 + rnd(i + 2), 0, 7); c.fill();
  }
}
/** พื้นหลังทั้งแอป วาดครั้งเดียวต่อขนาดจอ ให้กระจกฝ้ามีอะไรให้เบลอ */
export function sky(cv) {
  const draw = () => {
    if (!cv.clientWidth) return;
    const [c, W, H] = fit(cv, 1), k = ink();
    c.clearRect(0, 0, W, H);
    for (const [x, y, r, a] of [[0.82, 0.1, 0.5, 0.17], [0.12, 0.42, 0.45, 0.1], [0.68, 0.95, 0.5, 0.13]]) { const R = r * Math.max(W, H), g = c.createRadialGradient(x * W, y * H, 0, x * W, y * H, R); g.addColorStop(0, `rgb(${k} / ${a})`); g.addColorStop(1, `rgb(${k} / 0)`); c.fillStyle = g; c.fillRect(0, 0, W, H); }
    if (season()) { const u = Math.min(W, H); flower(c, W * 0.86, H * 0.2, u * 0.34, k, 0.2, 1); flower(c, W * 0.2, H * 0.72, u * 0.24, k, 0.12, 5, 40); flower(c, W * 0.6, H * 0.9, u * 0.2, k, 0.1, 9, 36); }
  };
  new ResizeObserver(draw).observe(cv);
  return draw;
}

/** พลุเคลื่อนไหวในการ์ดหน้าแรก หยุดเองเมื่อเลื่อนพ้นจอหรือสลับแอป คืนฟังก์ชันหยุด */
export function fireworks(cv) {
  let c, W, H, raf = 0, last = 0, next = 0, seen = true, col = ink();
  const R = [], P = [];
  const size = () => { [c, W, H] = fit(cv); col = ink(); if (calm.matches) still(); };
  const still = () => { c.clearRect(0, 0, W, H); flower(c, W * 0.78, H * 0.36, H * 0.42, col, 0.6, 3); flower(c, W * 0.5, H * 0.28, H * 0.22, col, 0.35, 7, 40); };
  const burst = (x, y) => { const n = 46 + Math.random() * 30, v = 46 + Math.random() * 70, ring = Math.random() < 0.3; for (let i = 0; i < n; i++) { const a = (i / n) * 6.283, s = v * (ring ? 1 : 0.35 + Math.random() * 0.65); P.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, t: 0, d: 1.1 + Math.random() * 0.9, w: 1 + Math.random() }); } };
  const frame = (ms) => {
    raf = requestAnimationFrame(frame);
    if (!seen || document.hidden || ms - last < 30) return;
    const dt = Math.min(0.06, (ms - last) / 1000); last = ms;
    if (ms > next) { next = ms + 700 + Math.random() * 1300; R.push({ x: W * (W > 560 ? 0.56 + Math.random() * 0.42 : 0.35 + Math.random() * 0.6), y: H + 4, vy: -(H * (1.05 + Math.random() * 0.4)), top: H * (0.12 + Math.random() * 0.36) }); }
    c.globalCompositeOperation = 'destination-out'; c.fillStyle = 'rgb(0 0 0 / .16)'; c.fillRect(0, 0, W, H); c.globalCompositeOperation = 'source-over';
    for (let i = R.length; i--;) { const r = R[i], y = r.y; r.y += r.vy * dt; c.strokeStyle = `rgb(${col} / .55)`; c.lineWidth = 1.4; c.beginPath(); c.moveTo(r.x, y); c.lineTo(r.x, r.y); c.stroke(); if (r.y < r.top) { burst(r.x, r.y); R.splice(i, 1); } }
    for (let i = P.length; i--;) { const p = P[i], x = p.x, y = p.y; p.t += dt; if (p.t > p.d) { P.splice(i, 1); continue; } p.vx *= 0.965; p.vy = p.vy * 0.965 + 26 * dt; p.x += p.vx * dt; p.y += p.vy * dt; const a = (1 - p.t / p.d) ** 1.3; c.strokeStyle = `rgb(${col} / ${a * (p.t > p.d * 0.6 && Math.random() < 0.4 ? 0.3 : 0.95)})`; c.lineWidth = p.w; c.beginPath(); c.moveTo(x, y); c.lineTo(p.x, p.y); c.stroke(); }
  };
  const ro = new ResizeObserver(size), io = new IntersectionObserver((e) => { seen = e[0].isIntersecting; });
  ro.observe(cv); io.observe(cv); size();
  if (!calm.matches) { raf = requestAnimationFrame(frame); setTimeout(() => { if (raf) burst(W * 0.78, H * 0.34); }, 200); }
  return () => { cancelAnimationFrame(raf); raf = 0; ro.disconnect(); io.disconnect(); };
}
