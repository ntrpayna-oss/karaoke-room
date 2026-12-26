// เวทีคอนเสิร์ต: จอใหญ่กลางเวที ไฟสปอตไลต์ ลำโพง คนดู และตัวละครที่ยืนร้อง
// ฉากทั้งหมดอยู่หลังหรือรอบ ๆ จอ ไม่มีสิ่งใดทับวิดีโอ YouTube
import { player } from './player.js';
import { yt, S, now, place, isFile } from './youtube-player.js';
import { voiceLevel } from './audio-engine.js';
import { lineAt, lyricsState, offsetOf } from './lyrics-engine.js';
import { Avatar } from './avatar.js';
import { on, onFrame } from './events.js';

const BEAMS = ['139 92 246', '236 72 153', '56 189 248', '250 190 90', '139 92 246', '236 72 153'];

export class ConcertStage {
  constructor(ktv, { scene, slot, lyrics, led }) {
    Object.assign(this, { ktv, scene, slot, lyrics, led });
    this.cv = scene.querySelector('canvas');
    this.c = this.cv.getContext('2d');
    this.who = scene.querySelector('.singer');
    this.avatar = new Avatar(this.who.firstElementChild);
    this.calm = matchMedia('(prefers-reduced-motion: reduce)');
    this.on = false; this.last = 0; this.glow = 0; this.t = 0; this.prev = 0;
    this.who.addEventListener('click', () => { this.avatar.react(this.t); this.cheer = this.t; });
    this.ro = new ResizeObserver(() => this.layout());
    this.ro.observe(scene);
    this.offs = [on('avatar', () => this.avatar.set()), on('theme', () => this.layout()), onFrame((ms) => this.frame(ms))];
  }
  destroy() { this.ro.disconnect(); this.offs.forEach((f) => f()); }
  /** เปิด/ปิดโหมดเวที */
  enable(v) { this.on = v; if (!v) for (const n of [this.slot, this.lyrics]) n.removeAttribute('style'); this.layout(); }

  layout() {
    if (!this.on) return;
    const W = this.scene.clientWidth, H = this.scene.clientHeight;
    if (!W || !H) return;
    const tall = W / H < 1.05, top = 48;
    let sw, sh, ch, cx, floor;
    if (tall) { // มือถือ/แท็บเล็ตแนวตั้ง: จอบน ตัวละครล่าง
      sw = Math.min(W - (W > 600 ? 60 : 0), (H * 0.52 * 16) / 9); sh = Math.max(200, (sw * 9) / 16);
      const room = H - top - sh;
      floor = H - Math.max(30, room * 0.17);
      ch = Math.min(floor - top - sh - (room < 220 ? 12 : 24), W * 1.15); cx = W / 2;
    } else { // แนวนอน: ตัวละครยืนข้างจอ
      floor = H - Math.max(38, H * 0.13);
      ch = Math.min(floor - top, H * 0.66, 460);
      const side = ch * 0.5;
      sh = Math.max(200, Math.min(floor - top - H * 0.05, ((W - side * 2) * 9) / 16)); sw = Math.max(200, Math.min((sh * 16) / 9, W - side * 2 + 8));
      cx = (W - sw) / 4 + (W + sw) / 2 - (W - sw) / 4 * 0.06;
    }
    const x = (W - sw) / 2, box = { left: `${Math.round(x)}px`, top: `${top}px`, width: `${Math.round(sw)}px`, height: `${Math.round(sh)}px` };
    for (const n of [this.slot, this.lyrics]) Object.assign(n.style, box);
    Object.assign(this.who.style, { height: `${ch}px`, width: `${ch * 0.52}px`, left: `${cx - ch * 0.26}px`, top: `${floor - ch * 0.955}px` });
    this.ktv.style.setProperty('--fs', `${Math.max(20, Math.min(sh * 0.12, sw * 0.068))}px`);
    const gap = floor - top - sh;
    Object.assign(this.led.style, { left: `${x}px`, width: `${sw}px`, top: `${tall ? top + sh + 8 : top + sh + Math.max(6, (gap - 34) / 2)}px` });
    this.g = { W, H, x, y: top, sw, sh, floor, cx, ch, tall };
    const r = Math.min(1.5, devicePixelRatio);
    this.cv.width = Math.round(W * r); this.cv.height = Math.round(H * r);
    this.r = r;
    this.back = this.paintBack();
    this.crowd = Array.from({ length: Math.ceil(W / 26) + 1 }, (_, i) => ({ x: i * 26 + ((i * 37) % 13), s: 0.8 + ((i * 53) % 10) / 22, p: (i * 1.7) % 6.28, k: i % 3 }));
    place();
    this.paint(0);
  }
  /** ส่วนที่ไม่ขยับ วาดครั้งเดียวต่อขนาดจอ */
  paintBack() {
    const { W, H, x, y, sw, sh, floor } = this.g, cv = document.createElement('canvas');
    cv.width = this.cv.width; cv.height = this.cv.height;
    const c = cv.getContext('2d'), css = getComputedStyle(document.documentElement), led = css.getPropertyValue('--led-rgb').trim();
    c.scale(this.r, this.r);
    let g = c.createLinearGradient(0, 0, 0, floor);
    g.addColorStop(0, '#05060E'); g.addColorStop(1, '#161236');
    c.fillStyle = g; c.fillRect(0, 0, W, H);
    // พื้นเวที
    g = c.createLinearGradient(0, floor - 36, 0, H);
    g.addColorStop(0, '#2A2158'); g.addColorStop(0.5, '#140F2E'); g.addColorStop(1, '#07060F');
    c.fillStyle = g; c.fillRect(0, floor - 36, W, H - floor + 36);
    c.strokeStyle = `rgb(${led} / .2)`; c.lineWidth = 1;
    for (let i = -8; i <= 8; i++) { c.beginPath(); c.moveTo(W / 2 + i * W * 0.06, floor - 36); c.lineTo(W / 2 + i * W * 0.13, H); c.stroke(); }
    c.fillStyle = `rgb(${led} / .55)`; c.fillRect(0, floor - 37, W, 1.5);
    // แสงจากจอสะท้อนพื้น
    g = c.createRadialGradient(W / 2, floor - 30, 0, W / 2, floor - 30, sw * 0.62);
    g.addColorStop(0, `rgb(${led} / .5)`); g.addColorStop(1, `rgb(${led} / 0)`);
    c.save(); c.translate(0, (floor - 30) * 0.86); c.scale(1, 0.14); c.fillStyle = g; c.fillRect(0, floor - 30 - sw, W, sw * 2); c.restore();
    // โครงเหล็กบน
    c.strokeStyle = '#3A3D5C'; c.lineWidth = 2;
    c.strokeRect(-4, 6, W + 8, 14);
    c.beginPath(); for (let i = 0; i < W; i += 16) { c.moveTo(i, 20); c.lineTo(i + 8, 6); c.lineTo(i + 16, 20); } c.stroke();
    // ลำโพงแขวนสองข้าง
    const room = x - 10;
    if (room > 34) {
      const w = Math.min(46, room * 0.42), n = Math.max(3, Math.floor(sh * 0.42 / (w * 0.42)));
      for (const left of [true, false]) {
        for (let i = 0; i < n; i++) {
          const bx = left ? x - w - 14 - i * i * 0.35 : x + sw + 14 + i * i * 0.35, by = y + 4 + i * w * 0.42;
          c.fillStyle = '#0B0C18'; c.beginPath(); c.roundRect(bx, by, w, w * 0.38, 3); c.fill();
          c.strokeStyle = '#34375A'; c.lineWidth = 1; c.stroke();
          c.fillStyle = '#23264233'; c.fillStyle = '#20233E'; c.fillRect(bx + 4, by + w * 0.1, w - 8, w * 0.18);
        }
      }
    }
    // กรอบจอ LED
    for (const [lw, a] of [[34, 0.08], [16, 0.16], [6, 0.4]]) { c.strokeStyle = `rgb(${led} / ${a})`; c.lineWidth = lw; c.strokeRect(x - 5, y - 5, sw + 10, sh + 10); }
    c.strokeStyle = '#2B2E4C'; c.lineWidth = 7; c.strokeRect(x - 4, y - 4, sw + 8, sh + 8);
    c.fillStyle = '#04050B'; c.fillRect(x, y, sw, sh);
    return cv;
  }
  frame(ms) {
    if (!this.on || !this.g || ms - this.last < 30) return; // ราว 30 ภาพต่อวินาที
    const dt = Math.min(0.1, (ms - this.last) / 1000);
    this.last = ms;
    const live = yt.state === S.PLAYING;
    if (this.calm.matches && this.still === live) { this.sing(live); return; }
    this.still = live;
    this.t += dt;
    this.glow += ((live ? 1 : 0.25) - this.glow) * 0.06;
    const v = this.sing(live);
    this.avatar.draw(this.t, this.calm.matches ? 0 : v, live && !this.calm.matches);
    this.paint(this.t);
  }
  /** ปากขยับ: เพลงจากไฟล์ใช้เสียงจริง / YouTube ใช้จังหวะเนื้อเพลงถ้ามี เพราะแอปอ่านเสียงคลิปไม่ได้ */
  sing(live) {
    const s = player.song, synced = s && lyricsState(s.lyrics) === 'synced';
    let text = '', singing = live;
    if (synced) {
      if (this.key !== s.lyrics) { this.key = s.lyrics; this.lines = s.lyrics.filter((l) => l.t !== null).sort((a, b) => a.t - b.t); }
      text = this.lines[lineAt(this.lines, now() - offsetOf(s.id))]?.text ?? '';
      singing = live && !!text;
    }
    const show = isFile() ? '' : text; // เพลงจากไฟล์เนื้อเพลงอยู่บนจอใหญ่แล้ว
    if (this.shown !== show) { this.shown = show; this.led.textContent = show; this.led.hidden = !show; }
    if (!singing) return 0;
    if (isFile()) return voiceLevel();
    const t = this.t;
    return Math.max(0, Math.sin(t * 9.3) * 0.5 + Math.sin(t * 5.1 + 1) * 0.4 + 0.2) * (synced || Math.sin(t * 0.8) > -0.55 ? 1 : 0);
  }
  paint(t) {
    const { c, r } = this, { W, H, floor, cx, ch, y, tall } = this.g, k = this.glow;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.drawImage(this.back, 0, 0);
    c.setTransform(r, 0, 0, r, 0, 0);
    c.globalCompositeOperation = 'lighter';
    BEAMS.forEach((col, i) => {
      const x0 = W * (0.06 + i * 0.176), a = Math.sin(t * (0.55 + i * 0.07) + i * 1.9) * 0.42, len = H * 1.15, x1 = x0 + Math.sin(a) * len, y1 = 18 + Math.cos(a) * len, w = 26 + W * 0.035;
      const g = c.createLinearGradient(x0, 18, x1, y1);
      g.addColorStop(0, `rgb(${col} / ${0.5 * k})`); g.addColorStop(0.5, `rgb(${col} / ${0.12 * k})`); g.addColorStop(1, `rgb(${col} / 0)`);
      c.fillStyle = g;
      c.beginPath(); c.moveTo(x0 - 3, 18); c.lineTo(x0 + 3, 18); c.lineTo(x1 + w, y1); c.lineTo(x1 - w, y1); c.fill();
      c.fillStyle = `rgb(${col} / ${0.4 + 0.6 * k})`; c.beginPath(); c.arc(x0, 20, 4, 0, 7); c.fill();
    });
    c.globalCompositeOperation = 'source-over';
    c.fillStyle = '#04050B'; c.fillRect(this.g.x, y, this.g.sw, this.g.sh); // ลำแสงไม่พาดหน้าจอ
    c.globalCompositeOperation = 'lighter';
    // สปอตไลต์ตามตัวละคร
    const g = c.createRadialGradient(0, 0, 0, 0, 0, ch * 0.42);
    g.addColorStop(0, `rgba(255,240,214,${0.3 + 0.35 * k})`); g.addColorStop(1, 'rgba(255,240,214,0)');
    c.save(); c.translate(cx, floor - 4); c.scale(1, 0.2); c.fillStyle = g; c.fillRect(-ch, -ch, ch * 2, ch * 2); c.restore();
    const b = c.createLinearGradient(0, tall ? floor - ch * 1.05 : y, 0, floor);
    b.addColorStop(0, 'rgba(255,240,214,0)'); b.addColorStop(0.55, `rgba(255,240,214,${0.03 + 0.04 * k})`); b.addColorStop(1, `rgba(255,240,214,${0.05 + 0.09 * k})`);
    c.fillStyle = b; c.beginPath(); c.moveTo(cx - ch * 0.1, floor - ch * 1.05); c.lineTo(cx + ch * 0.1, floor - ch * 1.05); c.lineTo(cx + ch * 0.32, floor); c.lineTo(cx - ch * 0.32, floor); c.fill();
    c.globalCompositeOperation = 'source-over';
    // คนดู
    const joy = this.cheer && t - this.cheer < 1.8 ? 1 : 0, base = H + 4, u = Math.min(1.2, (H - floor) / 46);
    for (const p of this.crowd) {
      const bob = Math.abs(Math.sin(t * 2.6 + p.p * 0.25)) * (5 * k + joy * 8), R = 9 * p.s * u, hy = base - 17 * u - bob;
      const sway = Math.sin(t * 2.6 + p.p * 0.2) * 9 * k;
      if (p.k !== 1 || joy) {
        const hx = p.x + sway, ty = hy - 25 * u * p.s;
        c.strokeStyle = '#05040C'; c.lineWidth = 5 * u; c.lineCap = 'round';
        c.beginPath(); c.moveTo(p.x + R, hy + 8); c.lineTo(hx + R, ty + 6); c.stroke();
        if (p.k === 0) { const col = BEAMS[Math.floor(p.p * 7) % 6]; c.strokeStyle = `rgb(${col} / ${0.35 + 0.65 * k})`; c.lineWidth = 3.4 * u; c.beginPath(); c.moveTo(hx + R, ty + 4); c.lineTo(hx + R + sway * 0.5, ty - 11 * u); c.stroke(); }
      }
      c.fillStyle = '#05040C';
      c.beginPath(); c.arc(p.x, hy, R, 0, 7); c.fill();
      c.beginPath(); c.ellipse(p.x, base, R * 1.9, 13 * u + bob * 0.4, 0, 0, 7); c.fill();
    }
  }
}
