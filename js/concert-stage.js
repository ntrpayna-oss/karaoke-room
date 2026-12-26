// เวทีคอนเสิร์ต: ผนังจอ LED เต็มหลังเวที วิดีโออยู่ในผนังจอ ตัวละครยืนหน้าผนังจอ คนดูอยู่หน้าสุด
// ลำดับชั้น: ฉากหลัง (canvas) < วิดีโอ < ตัวละคร < คนดู (canvas.front เริ่มใต้ขอบล่างวิดีโอเสมอ)
// ตัวละครยืนหน้าส่วนของผนังจอที่ไม่มีวิดีโอ เพราะ YouTube ไม่อนุญาตให้มีสิ่งใดทับเครื่องเล่น
import { yt, S, place, isFile } from './youtube-player.js';
import { voiceLevel } from './audio-engine.js';
import { Avatar } from './avatar.js';
import { on, onFrame } from './events.js';
import { settings } from './store.js';
import { register } from './ui.js';
import { sfx } from './stage-sound.js';

// เวที 3 มิติ โหลดครั้งแรกตอนเข้าห้องร้อง เครื่องที่ไม่มี WebGL2 ใช้เวที 2 มิติแทน
let gl = null, failed = false, current = null;
const can3D = (() => { try { return !!globalThis.WebGL2RenderingContext; } catch { return false; } })();
async function load3D() {
  if (gl && gl.quality !== settings.gfx) { gl.r.dispose(); gl.r.forceContextLoss(); gl = null; }
  if (!gl) { const { Stage3D } = await import('./stage3d.js'); gl = new Stage3D(settings.gfx); }
  return gl;
}
const FX = { fire: ['fire', 'boom'], smoke: ['smoke', 'smoke'], cheer: ['cheer', 'cheer'], solo: ['solo', 'phin'] };
register({ fx: (el) => current?.fx(el.dataset.k) });


// ชุดสีไฟ เปลี่ยนพร้อมกันทั้งเวทีเหมือนมีคนคุมไฟ [สีหลัก, สีรอง]
const RGB = [[124, 74, 255], [255, 62, 165], [48, 120, 255], [60, 220, 255], [255, 150, 60], [255, 236, 210]];
const CUES = [[0, 1], [2, 3], [0, 5], [1, 4], [3, 0]];
const CUE_SEC = 9;
const rgba = (i, a) => `rgba(${RGB[i].join()},${a})`;
const sheet = (w, h) => { const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; };
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

/** ลำแสงขอบนุ่มและดวงเรืองแสง สร้างครั้งเดียวต่อสี */
let SPR = null;
function sprites() {
  if (SPR) return SPR;
  const make = (w, h, f, [r, g, b]) => {
    const cv = sheet(w, h), c = cv.getContext('2d'), d = c.createImageData(w, h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = (y * w + x) * 4, [a, hot] = f((x + 0.5) / w * 2 - 1, (y + 0.5) / h); d.data[i] = r + (255 - r) * hot; d.data[i + 1] = g + (255 - g) * hot; d.data[i + 2] = b + (255 - b) * hot; d.data[i + 3] = a * 255; }
    c.putImageData(d, 0, 0);
    return cv;
  };
  const beam = (u, v) => { const w = 0.05 + v * 0.62, k = Math.exp(-((u / w) ** 2) * 2.2); return [k * (1 - v) ** 1.35 * (0.95 - 0.35 * v), k * k * (1 - v) ** 3 * 0.75]; };
  const glow = (u, v) => { const d = Math.hypot(u, v * 2 - 1); return [Math.max(0, 1 - d) ** 2.2, Math.max(0, 1 - d * 3.2)]; };
  return (SPR = { beam: RGB.map((c) => make(72, 300, beam, c)), glow: RGB.map((c) => make(96, 96, glow, c)) });
}

export class ConcertStage {
  constructor(ktv, { scene, slot, screen, led }) {
    Object.assign(this, { ktv, scene, slot, screen, led });
    [this.cv, this.fv] = scene.querySelectorAll('canvas');
    this.c = this.cv.getContext('2d', { alpha: false });
    this.f = this.fv.getContext('2d');
    this.who = scene.querySelector('.singer');
    this.avatar = new Avatar(this.who.firstElementChild);
    this.calm = matchMedia('(prefers-reduced-motion: reduce)');
    this.on = false; this.last = 0; this.glow = 0.4; this.t = 0; this.v = 0;
    this.who.addEventListener('click', () => { if (!this.moved) this.tap(); });
    this.dragging(); current = this;
    if (can3D && !failed) { scene.classList.add('wait3d'); this.start3D(); }
    this.ro = new ResizeObserver(() => this.layout());
    this.ro.observe(scene);
    this.offs = [on('avatar', () => { this.avatar.set(); this.gl?.setHero(settings.avatar); this.layout(); }), on('theme', () => this.layout()), onFrame((ms) => this.frame(ms))];
  }
  destroy() { this.ro.disconnect(); this.offs.forEach((f) => f()); this.gl?.detach(); this.gl = null; this.dead = true; if (current === this) current = null; }
  async start3D() {
    try {
      const g = await load3D();
      if (this.dead) return;
      this.gl = g; this.scene.prepend(g.canvas); g.look.x = g.look.y = 0; g.setHero(settings.avatar);
      this.scene.classList.add('is3d');
      this.layout();
    } catch (e) { failed = true; console.warn('3D stage unavailable, using 2D', e); } finally { this.scene.classList.remove('wait3d'); this.layout(); }
  }
  /** ลากบนเวทีเพื่อขยับมุมกล้อง ปล่อยแล้วกล้องกลับเอง */
  dragging() {
    let p = null;
    const end = () => { p = null; if (this.gl) this.gl.look.x = this.gl.look.y = 0; };
    this.scene.addEventListener('pointerdown', (e) => { if (e.target.closest('.fx')) return; p = [e.clientX, e.clientY]; this.moved = false; });
    this.scene.addEventListener('pointermove', (e) => { if (!p || !this.gl) return; const dx = e.clientX - p[0], dy = e.clientY - p[1]; if (Math.hypot(dx, dy) > 8) this.moved = true; if (this.moved) { this.gl.look.x = clamp(-dx / 160, -1, 1); this.gl.look.y = clamp(dy / 160, -0.6, 1); } });
    for (const n of ['pointerup', 'pointercancel', 'pointerleave']) this.scene.addEventListener(n, end);
  }
  tap() {
    if (!this.gl) { this.avatar.react(this.t); this.boom(); return; }
    const k = this.gl.hero.react(!!this.g?.tall || isFile());
    this.gl.fx('paper'); this.gl.fx('cheer'); sfx('cheer', 0.7);
    if (k === 'solo') sfx('phin', 0.6);
  }
  /** ปุ่มเอฟเฟกต์: พลุ ควัน เฮ โซโล่ */
  fx(k) {
    const [v, s] = FX[k];
    sfx(s, k === 'cheer' ? 0.95 : 0.8);
    if (!this.gl) return this.boom();
    if (v === 'solo') { const h = this.gl.hero; if (h.relief) h.jump = h.t; else { h.move = 'solo'; h.until = h.t + 4.2; } this.gl.fx('cheer'); } else { this.gl.fx(v); if (v === 'cheer') this.gl.fx('paper'); }
  }
  /** เปิด/ปิดโหมดเวที */
  enable(v) { this.on = v; if (!v) for (const n of [this.slot, this.screen]) n.removeAttribute('style'); this.layout(); }
  /** แตะตัวละคร: พลุควันและคอนเฟตติ */
  boom() {
    if (!this.g || this.calm.matches) return;
    this.cheer = this.t;
    const { W, H } = this.g;
    this.paper = Array.from({ length: 90 }, (_, i) => ({ x: i % 2 ? W * 0.98 : W * 0.02, y: H * 0.8, vx: (i % 2 ? -1 : 1) * (0.1 + Math.random() * 0.75) * W, vy: -(0.6 + Math.random() * 0.9) * H, r: Math.random() * 6, w: 3 + Math.random() * 4, k: i % 6 }));
  }

  layout() {
    if (!this.on) return;
    const W = this.scene.clientWidth, H = this.scene.clientHeight;
    if (!W || !H) return;
    const deep = !!this.gl, tall = W / H < 1.05, y = !deep ? 48 : tall ? 60 : Math.round(clamp(H * 0.15, 48, 110)), // 3 มิติ: เว้นรอบจอให้เห็นไฟและเอฟเฟกต์
      img = !!this.avatar.pic, ar = img ? (this.avatar.pic.naturalWidth / this.avatar.pic.naturalHeight || 0.52) / 2 + 0.075 : 0;
    let x, sw, sh, ch, cx, wall, feet;
    if (tall) { // แนวตั้ง: วิดีโออยู่ครึ่งบนของผนังจอ ตัวละครยืนหน้าครึ่งล่าง
      sw = deep ? Math.min(W, Math.max(356, Math.min(W * 0.84, (H * 0.4 * 16) / 9))) : Math.min(W - (W > 600 ? 60 : 0), (H * 0.52 * 16) / 9); sh = Math.max(200, (sw * 9) / 16); x = (W - sw) / 2;
      const room = H - y - sh;
      feet = H - Math.max(this.gl ? Math.min(56, room * 0.2) : 30, room * 0.15);
      ch = Math.min(feet - y - sh - 10, W * 1.25); cx = W / 2;
      wall = feet - ch * 0.2;
    } else { // แนวนอน: วิดีโอชิดซ้าย ตัวละครตัวใหญ่ยืนหน้าผนังจอด้านขวา
      feet = H - Math.max(30, H * 0.115);
      ch = Math.min(H * (deep ? 0.76 : 0.86), (feet - 46) / 0.955, W * (deep ? 0.4 : 0.44));
      const over = isFile() ? ch * 0.15 : 0; // เพลงจากไฟล์ไม่มีวิดีโอ YouTube ตัวละครจึงยืนทับหน้าจอได้จริง
      const l = ch * (deep ? (img ? ar : 0.264) : img ? 0.27 : 0.185) - over, r = ch * (deep ? (img ? ar : 0.46) : 0.27);
      sh = clamp(((W - l - r - 14) * 9) / 16, 200, Math.max(200, H * (deep ? 0.55 : 0.7))); sw = Math.max(200, Math.min((sh * 16) / 9, W - l - r - 8));
      const free = W - l - r - sw;
      x = free * (deep ? 0.46 : 0.5); cx = x + sw + l + (deep ? Math.max(0, free) * 0.15 : free * 0.16);
      wall = deep ? Math.max(y + sh + 10, feet - H * 0.085) : y + sh + Math.max(8, H * 0.018);
    }
    const box = { left: `${Math.round(x)}px`, top: `${y}px`, width: `${Math.round(sw)}px`, height: `${Math.round(sh)}px` };
    for (const n of [this.slot, this.screen]) Object.assign(n.style, box);
    if (isFile() && !tall) this.screen.style.width = `${Math.round(sw - ch * 0.16)}px`; // เว้นที่ให้ตัวละคร
    Object.assign(this.who.style, { height: `${ch}px`, width: `${ch * 0.52}px`, left: `${cx - ch * 0.26}px`, top: `${feet - ch * 0.955}px` });
    Object.assign(this.led.style, { left: `${x}px`, width: `${sw}px`, top: `${tall ? y + sh + 4 : wall + 3}px` });
    const r = Math.min(1.5, devicePixelRatio), fy = Math.ceil(y + sh + 3);
    this.g = { W, H, x, y, sw, sh, ch, cx, wall, feet, tall, fy };
    this.r = r;
    if (this.gl) { this.gl.layout({ ...this.g, file: isFile() }); place(); return; }
    if (this.scene.classList.contains('wait3d')) { place(); return; }
    this.cv.width = Math.round(W * r); this.cv.height = Math.round(H * r);
    this.fv.style.top = `${fy}px`; this.fv.style.height = `${H - fy}px`;
    this.fv.width = Math.round(W * r); this.fv.height = Math.max(1, Math.round((H - fy) * r));
    this.vis = sheet(192, clamp((192 * (wall - 26)) / W, 40, 420));
    this.vc = this.vis.getContext('2d', { alpha: false });
    this.set = this.paintSet();
    this.people = this.paintPeople();
    place();
    this.paint(this.t, 0);
  }

  /** โครงเวทีที่ไม่ขยับ: รอยต่อแผง LED พื้นเงา โครงเหล็ก ลำโพง มอนิเตอร์ */
  paintSet() {
    const { W, H, x, y, sw, sh, wall, feet, cx, ch, tall } = this.g, cv = sheet(W * this.r, H * this.r), c = cv.getContext('2d');
    c.scale(this.r, this.r);
    let g;
    // ผิวจอ LED: จุดพิกเซล + รอยต่อแผง + ไล่มืดที่ขอบ
    const dot = sheet(3, 3), dc = dot.getContext('2d'); dc.fillStyle = 'rgba(0,0,0,.34)'; dc.fillRect(0, 0, 3, 1); dc.fillRect(0, 0, 1, 3);
    c.fillStyle = c.createPattern(dot, 'repeat'); c.fillRect(0, 26, W, wall - 26);
    const m = clamp(W / 14, 44, 84);
    c.lineWidth = 1;
    for (let i = (W / 2) % m; i < W; i += m) { c.fillStyle = 'rgba(0,0,0,.45)'; c.fillRect(i, 26, 1.2, wall - 26); c.fillStyle = 'rgba(255,255,255,.05)'; c.fillRect(i + 1.2, 26, 1, wall - 26); }
    for (let j = wall; j > 26; j -= m) { c.fillStyle = 'rgba(0,0,0,.45)'; c.fillRect(0, j, W, 1.2); }
    g = c.createLinearGradient(0, 0, W, 0); g.addColorStop(0, 'rgba(3,3,10,.8)'); g.addColorStop(0.14, 'rgba(3,3,10,0)'); g.addColorStop(0.88, 'rgba(3,3,10,0)'); g.addColorStop(1, 'rgba(3,3,10,.75)');
    c.fillStyle = g; c.fillRect(0, 26, W, wall - 26);
    g = c.createLinearGradient(0, 26, 0, wall); g.addColorStop(0, 'rgba(3,3,10,.7)'); g.addColorStop(0.3, 'rgba(3,3,10,0)'); g.addColorStop(1, 'rgba(3,3,10,.1)');
    c.fillStyle = g; c.fillRect(0, 26, W, wall - 26);
    // กรอบวิดีโอฝังในผนังจอ
    c.shadowColor = '#000'; c.shadowBlur = 26 * this.r; c.fillStyle = isFile() ? 'rgba(5,5,12,.42)' : '#05050C'; c.fillRect(x - 4, y - 4, sw + 8, sh + 8); c.shadowBlur = 0;
    g = c.createLinearGradient(0, y - 4, 0, y + sh + 4); g.addColorStop(0, '#6D7190'); g.addColorStop(0.5, '#2A2D44'); g.addColorStop(1, '#0F1020');
    c.strokeStyle = g; c.lineWidth = 1.5; c.strokeRect(x - 4, y - 4, sw + 8, sh + 8);
    // พื้นเวทีเงา (โปร่งพอให้เห็นเงาสะท้อนจากผนังจอ)
    g = c.createLinearGradient(0, wall, 0, H); g.addColorStop(0, 'rgba(7,7,18,.35)'); g.addColorStop(0.45, 'rgba(6,6,15,.66)'); g.addColorStop(1, 'rgba(3,3,9,.97)');
    c.fillStyle = g; c.fillRect(0, wall, W, H - wall);
    c.strokeStyle = 'rgba(255,255,255,.055)';
    for (let i = -14; i <= 14; i++) { c.beginPath(); c.moveTo(W / 2 + i * W * 0.05, wall); c.lineTo(W / 2 + i * W * 0.13, H); c.stroke(); }
    for (let j = 1; j < 5; j++) { const yy = wall + (H - wall) * (j / 5) ** 1.6; c.beginPath(); c.moveTo(0, yy); c.lineTo(W, yy); c.stroke(); }
    // ฐานผนังจอ
    g = c.createLinearGradient(0, wall - 5, 0, wall + 5); g.addColorStop(0, '#23253A'); g.addColorStop(1, '#050510');
    c.fillStyle = g; c.fillRect(0, wall - 4, W, 7);
    // เสาโครงเหล็กและคานบน
    const steel = (x0, y0, w, h, across) => {
      const tube = across ? c.createLinearGradient(0, y0, 0, y0 + h) : c.createLinearGradient(x0, 0, x0 + w, 0);
      [[0, '#14151F'], [0.12, '#8E93AE'], [0.24, '#23253A'], [0.76, '#1B1D2E'], [0.88, '#747993'], [1, '#101119']].forEach(([o, k]) => tube.addColorStop(o, k));
      c.fillStyle = 'rgba(6,6,14,.82)'; c.fillRect(x0, y0, w, h);
      c.strokeStyle = '#4A4E68'; c.lineWidth = 1.6; c.beginPath();
      const s = across ? h : w, n = (across ? w : h) / s;
      for (let i = 0; i < n; i++) { const a = i * s, b = a + s, up = i % 2; if (across) { c.moveTo(x0 + a, y0 + (up ? 2 : h - 2)); c.lineTo(x0 + b, y0 + (up ? h - 2 : 2)); } else { c.moveTo(x0 + (up ? 2 : w - 2), y0 + a); c.lineTo(x0 + (up ? w - 2 : 2), y0 + b); } }
      c.stroke();
      c.fillStyle = tube;
      if (across) { c.fillRect(x0, y0, w, 4); c.fillRect(x0, y0 + h - 4, w, 4); } else { c.fillRect(x0, y0, 4, h); c.fillRect(x0 + w - 4, y0, 4, h); }
    };
    if (!tall || x > 24) { const w = clamp(W * 0.018, 12, 20); steel(0, 20, w, wall - 16, false); steel(W - w, 20, w, wall - 16, false); }
    steel(0, 4, W, 20, true);
    // ลำโพงแขวน (line array) โค้งตามจริง
    const lane = x - 8;
    if (lane > 40) {
      const w = clamp(lane * 0.5, 22, 48), n = clamp(Math.floor((sh * 0.62) / (w * 0.36)), 4, 10);
      for (const side of [0, 1]) {
        if (side && (tall ? false : cx + ch * 0.3 > W - w - 8)) continue; // ไม่ให้ทับหลังตัวละคร
        const bx = side ? W - lane / 2 - w / 2 - 4 : lane / 2 - w / 2 + 8;
        c.strokeStyle = '#3A3D55'; c.lineWidth = 1.5; c.beginPath(); c.moveTo(bx + w * 0.25, 24); c.lineTo(bx + w * 0.25, y + 8); c.moveTo(bx + w * 0.75, 24); c.lineTo(bx + w * 0.75, y + 8); c.stroke();
        for (let i = 0; i < n; i++) {
          c.save(); c.translate(bx + w / 2 + (side ? -1 : 1) * -(i * i * 0.12), y + 8 + i * w * 0.36); c.rotate((side ? 1 : -1) * i * 0.012);
          g = c.createLinearGradient(-w / 2, 0, w / 2, 0); g.addColorStop(0, '#07070E'); g.addColorStop(0.5, '#24263A'); g.addColorStop(1, '#0A0A13');
          c.fillStyle = g; c.beginPath(); c.roundRect(-w / 2, 0, w, w * 0.33, 2); c.fill();
          c.fillStyle = 'rgba(255,255,255,.1)'; c.fillRect(-w / 2 + 1, 0, w - 2, 1);
          c.fillStyle = '#05050A'; for (const q of [-0.3, 0, 0.3]) { c.beginPath(); c.ellipse(q * w, w * 0.17, w * (q ? 0.1 : 0.13), w * 0.105, 0, 0, 7); c.fill(); }
          c.restore();
        }
      }
    }
    // มอนิเตอร์พื้นหน้าเวที
    const mw = clamp(ch * 0.2, 26, 78), my = feet + (H - feet) * 0.12;
    for (const mx of tall ? [cx - ch * 0.38, cx + ch * 0.38] : [x + sw * 0.22, x + sw * 0.66]) {
      if (mx - mw / 2 < 4 || mx + mw / 2 > W - 4) continue;
      g = c.createLinearGradient(0, my - mw * 0.4, 0, my); g.addColorStop(0, '#34374F'); g.addColorStop(1, '#0A0A14');
      c.fillStyle = g; c.beginPath(); c.moveTo(mx - mw * 0.42, my - mw * 0.36); c.lineTo(mx + mw * 0.42, my - mw * 0.36); c.lineTo(mx + mw * 0.5, my); c.lineTo(mx - mw * 0.5, my); c.fill();
      c.strokeStyle = 'rgba(255,255,255,.14)'; c.lineWidth = 1; c.stroke();
    }
    return cv;
  }

  /** เงาคนดู 8 แบบ มีขอบแสงจากเวที */
  paintPeople() {
    const { W, H, feet, tall } = this.g, u = clamp((H - feet) / 46, 0.7, 1.6), S = this.r;
    const pics = Array.from({ length: 8 }, (_, i) => {
      const cv = sheet(56 * u * S, 92 * u * S), c = cv.getContext('2d');
      c.scale(u * S, u * S); c.lineCap = c.lineJoin = 'round';
      const shape = () => {
        c.beginPath(); c.ellipse(28, 46, 7.6 + (i % 3) * 0.5, 9.4, 0, 0, 7); c.fill();
        if (i % 4 === 1) { c.beginPath(); c.moveTo(20, 44); c.quadraticCurveTo(17, 60, 19, 66); c.lineTo(37, 66); c.quadraticCurveTo(39, 60, 36, 44); c.fill(); }
        if (i % 4 === 3) { c.beginPath(); c.arc(28, 35.5, 3.6, 0, 7); c.fill(); }
        c.beginPath(); c.moveTo(24, 52); c.lineTo(32, 52); c.quadraticCurveTo(33, 59, 43, 61); c.quadraticCurveTo(49, 63, 50, 92); c.lineTo(6, 92); c.quadraticCurveTo(7, 63, 13, 61); c.quadraticCurveTo(23, 59, 24, 52); c.fill();
        const arm = (a, b, d) => { c.lineWidth = 6.4; c.beginPath(); c.moveTo(...a); c.lineTo(...b); c.stroke(); c.lineWidth = 4.8; c.beginPath(); c.moveTo(...b); c.lineTo(...d); c.stroke(); c.beginPath(); c.arc(d[0], d[1] - 1, 3.3, 0, 7); c.fill(); };
        if (i === 0 || i === 5) arm([45, 66], [50, 47], [45, 25]);
        if (i === 2) { arm([44, 66], [51, 48], [43, 26]); arm([12, 66], [5, 48], [13, 26]); }
        if (i === 4) { arm([45, 66], [48, 50], [37, 34]); arm([11, 66], [8, 50], [21, 34]); }
        if (i === 7) arm([11, 66], [5, 46], [9, 23]);
      };
      c.fillStyle = c.strokeStyle = 'rgba(190,170,255,.5)'; shape();
      c.translate(0, 1.5); c.fillStyle = c.strokeStyle = '#05050B'; shape();
      c.translate(0, -1.5);
      if (i === 4) { c.fillStyle = '#0B0B14'; c.fillRect(19.5, 23, 19, 12); c.fillStyle = '#5F6FA8'; c.fillRect(20.5, 24, 17, 10); c.fillStyle = '#B9C6F2'; c.fillRect(24, 26, 5, 7); }
      return cv;
    });
    const rows = [];
    for (const [k, scale, drop, step] of [[0, 0.62, 26, 17], [1, 0.8, 13, 24], [2, 1, 0, 34]]) {
      for (let i = -1; i * step * u < W + 40; i++) { const h = ((i + 3) * 7919 + k * 104729) % 997; rows.push({ x: (i * step + (h % 9)) * u, s: scale * (0.93 + (h % 13) / 90), d: drop * u, p: (h % 63) / 10, i: (h * 3 + k) % 8, k }); }
    }
    return { pics, rows, u };
  }

  frame(ms) {
    if (!this.on || !this.g || this.scene.classList.contains('wait3d')) return;
    if (ms - this.last < (this.gl && this.gl.level > 0 ? 14 : 30)) return; // 3 มิติ 60 ภาพ, ประหยัด 30 ภาพต่อวินาที
    const gap = ms - this.last, dt = Math.min(0.1, gap / 1000);
    this.last = ms;
    const live = yt.state === S.PLAYING;
    if (this.calm.matches && this.still === live) { this.sing(live); return; }
    this.still = live;
    this.t += dt;
    if (live && !this.wasLive && this.t - (this.hail ?? -99) > 25) { this.hail = this.t; sfx('cheer', 0.55); this.gl?.fx('paper'); this.gl?.fx('cheer'); } // เปิดเพลง คนดูเฮรับ
    this.wasLive = live;
    this.glow += ((live ? 1 : 0.38) - this.glow) * 0.05;
    const v = this.sing(live);
    this.v += (v - this.v) * 0.3;
    if (this.gl) { this.gl.frame(dt, live && !this.calm.matches, this.calm.matches ? 0 : v, gap); return; }
    this.avatar.draw(this.t, this.calm.matches ? 0 : v, live && !this.calm.matches);
    this.paint(this.t, dt);
  }
  /** ข้อความสั้นใต้จอ เช่น บอกให้แตะปุ่มเล่นบนวิดีโอ */
  say(text) { this.led.textContent = text; this.led.hidden = !text; }
  /** ปากขยับ: เพลงจากไฟล์ใช้เสียงจริง / คลิป YouTube ขยับเป็นช่วงวลี เพราะแอปอ่านเสียงคลิปไม่ได้ */
  sing(live) {
    if (!live) return 0;
    if (isFile()) return voiceLevel();
    const t = this.t;
    return Math.sin(t * 0.8) > -0.55 ? Math.max(0, Math.sin(t * 9.3) * 0.5 + Math.sin(t * 5.1 + 1) * 0.4 + 0.2) : 0;
  }
  /** กราฟิกบนผนังจอ LED วาดเล็กแล้วขยาย จึงเบาและฟุ้งเหมือนจอจริง */
  paintWall(t, a, b, beat) {
    const c = this.vc, w = this.vis.width, h = this.vis.height, k = this.glow, { W, cx, ch, feet, tall } = this.g, s = w / W;
    const ox = cx * s, oy = clamp((feet - ch * 0.62 - 26) * s, 0, h);
    c.globalCompositeOperation = 'source-over';
    const g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#04040C'); g.addColorStop(1, '#0C0A1E');
    c.fillStyle = g; c.fillRect(0, 0, w, h);
    c.globalCompositeOperation = 'lighter';
    const { glow } = sprites(), blob = (i, x, y, r, al) => { c.globalAlpha = al; c.drawImage(glow[i], x - r, y - r, r * 2, r * 2); };
    blob(a, w * (0.2 + 0.12 * Math.sin(t * 0.31)), h * 0.9, w * 0.5, 0.5 * k); blob(b, w * (0.62 + 0.14 * Math.cos(t * 0.23)), h * 0.95, w * 0.42, 0.34 * k);
    blob(a, ox, oy, w * 0.34, (0.5 + 0.25 * beat) * k);
    // แฉกแสงหมุนหลังตัวละคร
    const R = Math.hypot(w, h);
    c.globalAlpha = 1;
    for (let i = 0; i < 14; i++) { const an = (i / 14) * Math.PI * 2 + t * 0.09, d = 0.09; c.fillStyle = rgba(i % 2 ? a : b, (0.1 + 0.07 * beat) * k); c.beginPath(); c.moveTo(ox, oy); c.lineTo(ox + Math.cos(an - d) * R, oy + Math.sin(an - d) * R); c.lineTo(ox + Math.cos(an + d) * R, oy + Math.sin(an + d) * R); c.fill(); }
    // วงแหวนขยายตามจังหวะ
    for (let i = 0; i < 3; i++) { const q = (t * 0.42 + i / 3) % 1; c.strokeStyle = rgba(b, (1 - q) * 0.5 * k); c.lineWidth = 0.8 + 2 * (1 - q); c.beginPath(); c.arc(ox, oy, 6 + q * w * 0.34, 0, 7); c.stroke(); }
    // แท่งอีควอไลเซอร์ตามขอบล่าง
    const n = tall ? 26 : 44, bw = w / n;
    for (let i = 0; i < n; i++) { const e = (0.35 + 0.65 * Math.abs(Math.sin(t * (2.1 + (i % 5) * 0.5) + i * 1.3) * Math.cos(t * 1.1 + i * 0.7))) * (0.4 + 0.6 * k) * (0.7 + 0.6 * this.v), bh = h * (tall ? 0.16 : 0.3) * e; c.fillStyle = rgba(i % 2 ? a : b, 0.5 * k + 0.08); c.fillRect(i * bw + bw * 0.18, h - bh, bw * 0.64, bh); }
    c.globalAlpha = 1;
  }

  paint(t, dt) {
    const { c, r } = this, { W, H, x, y, sw, sh, wall, feet, cx, ch, tall } = this.g, k = this.glow, { beam, glow } = sprites();
    const q = t / CUE_SEC, [a, b] = CUES[Math.floor(q) % CUES.length], [na, nb] = CUES[(Math.floor(q) + 1) % CUES.length], mix = clamp((q % 1 - 0.88) / 0.12, 0, 1);
    const A = mix > 0.5 ? na : a, B = mix > 0.5 ? nb : b, cut = 1 - 0.65 * Math.sin(mix * Math.PI);
    const beat = Math.max(0, Math.cos(t * Math.PI * 2 * 0.95)) ** 3 * k, boom = this.cheer !== undefined ? clamp(1 - (t - this.cheer) / 1.6, 0, 1) : 0;
    this.paintWall(t, A, B, beat);
    c.setTransform(r, 0, 0, r, 0, 0);
    c.globalAlpha = 1; c.globalCompositeOperation = 'source-over';
    c.fillStyle = '#04040A'; c.fillRect(0, 0, W, H);
    c.drawImage(this.vis, 0, 26, W, wall - 26);
    // เงาสะท้อนผนังจอบนพื้น
    c.save(); c.translate(0, wall * 2); c.scale(1, -1); c.globalAlpha = 0.75; const fh = H - wall; c.drawImage(this.vis, 0, this.vis.height * 0.45, this.vis.width, this.vis.height * 0.55, 0, wall - fh, W, fh); c.restore();
    c.drawImage(this.set, 0, 0, W, H);
    if (!isFile()) { c.fillStyle = '#000'; c.fillRect(x, y, sw, sh); }
    c.globalCompositeOperation = 'lighter';
    // แสงขอบฐานผนังจอ
    c.fillStyle = rgba(A, 0.55 * k + 0.2); c.fillRect(0, wall - 1, W, 1.6);
    c.globalAlpha = 0.55 * k; c.drawImage(glow[A], -W * 0.1, wall - 16, W * 1.2, 32); c.globalAlpha = 1;
    // ลำแสง: ตัดบริเวณจอออก เพื่อไม่พาดหน้าจอ
    c.save(); c.beginPath(); c.rect(0, 0, W, H); c.rect(x - 4, y - 4, sw + 8, sh + 8); c.clip('evenodd');
    const shine = (i, px, py, an, len, wd, al) => { c.save(); c.translate(px, py); c.rotate(an); c.globalAlpha = clamp(al, 0, 1); c.drawImage(beam[i], -wd / 2, 0, wd, len); c.restore(); };
    const n = tall ? 6 : 9, heads = [];
    for (let i = 0; i < n; i++) {
      const px = W * ((i + 0.5) / n), side = (i - (n - 1) / 2) / n, an = Math.sin(t * 0.6 + i * 0.55) * 0.34 - side * 0.7 * Math.sin(t * 0.21);
      heads.push([px, an, i % 2 ? B : A]);
      shine(i % 2 ? B : A, px, 30, an, H * 1.05, W * (tall ? 0.34 : 0.17), (0.5 + 0.3 * beat) * k * cut);
    }
    for (let i = 0; i < 6; i++) { const L = i < 3, px = L ? W * (0.015 + i * 0.035) : W * (0.985 - (i - 3) * 0.035); shine(A, px, wall, Math.PI + (L ? 1 : -1) * (0.16 + (i % 3) * 0.17 + 0.16 * Math.sin(t * 0.7 + i)), H * 0.95, W * (tall ? 0.22 : 0.1), 0.42 * k * cut); }
    // ไฟหลังและไฟส่องหลักของตัวละคร
    c.globalAlpha = (0.55 + 0.25 * beat) * (0.5 + 0.5 * k); c.drawImage(glow[B], cx - ch * 0.42, feet - ch * 1.05, ch * 0.84, ch * 0.95);
    shine(5, cx - ch * 0.1, 26, -0.1 * ch / H, feet - 10, ch * 0.95, 0.4 + 0.3 * k);
    c.restore();
    c.globalAlpha = 0.65 + 0.3 * k; c.drawImage(glow[5], cx - ch * 0.42, feet - ch * 0.085, ch * 0.84, ch * 0.15);
    c.globalAlpha = 0.5 * k; c.drawImage(glow[A], cx - ch * 0.75, feet - ch * 0.13, ch * 1.5, ch * 0.26);
    // หมอกบนพื้นเวที
    for (let i = 0; i < 5; i++) { const px = ((t * (9 + i * 3) + i * W * 0.31) % (W * 1.5)) - W * 0.25; c.globalAlpha = 0.17 + 0.1 * k; c.drawImage(glow[i % 2 ? B : A], px - W * 0.28, wall - 22, W * 0.56, (H - wall) * 0.9 + 20); }
    c.globalAlpha = 1;
    // เสาควัน CO2 ตอนแตะตัวละคร
    if (boom) { const up = clamp((1 - boom) * 5, 0, 1); for (const px of tall ? [W * 0.1, W * 0.9] : [x * 0.6 + 6, W * 0.97]) for (const d of [-0.07, 0.05]) shine(5, px, wall, Math.PI + d, wall * 0.95 * up, W * (tall ? 0.3 : 0.11), boom * 0.85); }
    // หัวไฟหมุนบนคาน
    c.globalAlpha = 1; c.globalCompositeOperation = 'source-over';
    for (const [px, an] of heads) { c.save(); c.translate(px, 24); c.fillStyle = '#15161F'; c.fillRect(-6, -4, 12, 5); c.fillRect(-8, 0, 2.5, 9); c.fillRect(5.5, 0, 2.5, 9); c.translate(0, 7); c.rotate(an); c.fillStyle = '#2A2C3C'; c.beginPath(); c.roundRect(-5, -5, 10, 13, 3); c.fill(); c.restore(); }
    c.globalCompositeOperation = 'lighter';
    for (const [px, an, i] of heads) { const lx = px - Math.sin(an) * 8, ly = 31 + Math.cos(an) * 8, R = 11 + 5 * beat; c.globalAlpha = 0.35 + 0.65 * k; c.drawImage(glow[i], lx - R, ly - R, R * 2, R * 2); }
    c.globalAlpha = 1; c.globalCompositeOperation = 'source-over';
    // คอนเฟตติ
    if (this.paper) { let any = false; for (const p of this.paper) { p.vy += H * 1.1 * dt; p.vx *= 0.985; p.vy = Math.min(p.vy, H * 0.28); p.x += p.vx * dt; p.y += p.vy * dt; p.r += dt * 7; if (p.y > H) continue; any = true; c.fillStyle = rgba(p.k, 0.95); c.save(); c.translate(p.x, p.y); c.rotate(p.r); c.scale(1, Math.sin(p.r * 1.7)); c.fillRect(-p.w / 2, -p.w, p.w, p.w * 2); c.restore(); } if (!any) this.paper = null; }
    this.paintFront(t, A, B, k, boom);
  }

  /** คนดูอยู่หน้าสุด หน้าตัวละคร */
  paintFront(t, A, B, k, boom) {
    const { f, r } = this, { W, H, fy } = this.g, { pics, rows, u } = this.people, { glow } = sprites();
    f.setTransform(1, 0, 0, 1, 0, 0); f.clearRect(0, 0, this.fv.width, this.fv.height);
    f.setTransform(r, 0, 0, r, 0, -fy * r);
    let row = -1;
    for (const p of rows) {
      if (p.k !== row) { row = p.k; if (row) { f.globalCompositeOperation = 'lighter'; f.globalAlpha = 0.14 * k; f.drawImage(glow[row === 1 ? A : B], -W * 0.1, H - 46 * u, W * 1.2, 60 * u); f.globalCompositeOperation = 'source-over'; f.globalAlpha = 1; } }
      const w = 56 * u * p.s, h = 92 * u * p.s, bob = Math.abs(Math.sin(t * 2.98 + p.p * 0.12)) * (2.6 * k + boom * 7) * u, sway = Math.sin(t * 1.49 + p.p * 0.15) * 2.6 * k * u;
      f.drawImage(pics[p.i], p.x - w / 2 + sway, H - p.d * 0.8 - bob - h * 0.36 - 17 * u * p.s + (p.k === 2 ? 8 * u : 0), w, h);
    }
  }
}
/** สถานะเวที 3 มิติ (ใช้ตรวจสอบ) */
export const stage3D = () => gl;
