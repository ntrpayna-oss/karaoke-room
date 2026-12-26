// ตัวละครนักร้อง: วาดด้วย SVG ขยับด้วยข้อต่อ (IK) แต่งตัวได้ หรือใช้รูปตัวละครของผู้ใช้เอง
import { settings, setSetting } from './store.js';
import { emit } from './events.js';
import { $, register, toast, openDialog, pickFiles } from './ui.js';
import { icon } from './icons.js';

export const SKINS = ['#FBE0CB', '#F2C6A0', '#D9A074', '#B27A50', '#7C4F33'];
const HAIRS = { short: 'สั้น', side: 'ปัดข้าง', long: 'ยาว', bun: 'มวย', spike: 'ตั้ง', cap: 'หมวก' };
const TOPS = { jacket: 'แจ็กเก็ต', tee: 'เสื้อยืด', suit: 'สูท', dress: 'เดรส' };
const COLORS = { hair: ['#1B1620', '#4A2C1D', '#8C5A2E', '#D9B36A', '#C2356B', '#6D4AE0'], main: ['#17181F', '#7440E8', '#C9304C', '#1E9E8A', '#E09A2B', '#F1F1F6'], pants: ['#34508A', '#1A1D30', '#5B4636', '#D8D9E4', '#7A1F38', '#111'] };

// ---------- ส่วนประกอบ ----------
const dark = 'rgba(8,6,20,.22)';
function hairBack(a) {
  if (a.hair === 'long') return `<path d="M72 74C66 24 154 24 148 74c-1 26 10 52 6 84-18 10-70 10-88 0-4-32 7-58 6-84z" fill="${a.hairColor}"/><path d="M72 74c-1 26-10 52-6 84 6 4 14 6 22 7-8-30-8-62-4-91z" fill="${dark}"/>`;
  if (a.hair === 'bun') return `<circle cx="110" cy="24" r="17" fill="${a.hairColor}"/><path d="M96 30c8 8 20 8 28 0" stroke="${dark}" stroke-width="4" fill="none"/>`;
  return '';
}
function hairFront(a) {
  const c = a.hairColor, p = {
    short: 'M76 80c-8-46 18-58 36-58 24 0 42 16 33 58-2-14-6-24-12-31-18 5-36 4-46-1-6 8-10 18-11 32z',
    side: 'M75 84c-10-50 16-64 40-63 26 1 40 22 31 62-2-16-7-26-14-33-20 2-34-3-42-12-1 16-9 26-15 46z',
    long: 'M74 88c-8-52 18-66 37-66 21 0 44 14 35 66-2-24-12-38-34-46-20 6-36 22-38 46z',
    bun: 'M76 82c-7-46 16-54 34-54s42 8 34 54c-3-18-12-30-34-33-22 3-31 15-34 33z',
    spike: 'M76 78c-10-20-6-34-4-40l9 8 2-22 14 14 8-24 12 21 13-19 3 23 15-9-4 20 8 1c-2 8-5 18-7 27-2-12-6-20-12-26-16 5-34 4-44-1-6 7-11 16-13 27z',
    cap: 'M74 70c-4-34 16-50 36-50s40 14 36 50c-20-9-52-9-72 0z',
  }[a.hair];
  const shine = a.hair === 'cap' ? `<path d="M70 72c22-14 58-14 88-2 6 4 2 10-6 8-26-8-52-8-78 0-7 1-9-3-4-6z" fill="${c}"/><path d="M70 72c22-14 58-14 88-2" stroke="${dark}" stroke-width="3" fill="none"/>` : '<path d="M92 36c8-6 20-7 30-4" stroke="#fff" stroke-opacity=".22" stroke-width="5" stroke-linecap="round" fill="none"/>';
  return `<path d="${p}" fill="${c}"/>${shine}`;
}
function torso(a) {
  const c = a.topColor, body = 'M84 134c-18 3-27 10-29 24l7 92c28 8 68 8 96 0l7-92c-2-14-11-21-29-24-14 9-38 9-52 0z';
  const shade = `<path d="M136 134c18 3 27 10 29 24l-7 92c-10 3-20 4-30 5 14-34 16-80 8-121z" fill="${dark}"/>`;
  if (a.top === 'tee') return `<path d="${body}" fill="${c}"/>${shade}<path d="M88 134c8 14 36 14 44 0" fill="none" stroke="${dark}" stroke-width="5"/><path d="m110 176 6 13 14 2-10 10 2 14-12-7-12 7 2-14-10-10 14-2z" fill="#fff" fill-opacity=".85"/>`;
  if (a.top === 'suit') return `<path d="${body}" fill="${c}"/><path d="M92 134l18 66 18-66c-10 6-26 6-36 0z" fill="#F4F3FA"/><path d="m104 146 6-4 6 4-3 8 5 34-8 12-8-12 5-34z" fill="#C9304C"/>${shade}<path d="M90 133 78 158l12 6-4 8 24 44 24-44-4-8 12-6-12-25-20 70z" fill="${c}" stroke="${dark}" stroke-width="2.5"/><circle cx="110" cy="226" r="3" fill="#fff" fill-opacity=".6"/>`;
  if (a.top === 'dress') return `<path d="M84 134c-16 3-24 10-26 24l12 66c-10 32-22 66-26 104 40 16 92 16 132 0-4-38-16-72-26-104l12-66c-2-14-10-21-26-24-14 12-38 12-52 0z" fill="${c}"/><path d="M136 134c16 3 24 10 26 24l-12 66c10 32 22 66 26 104-14 6-29 9-45 11 12-70 14-140 5-205z" fill="${dark}"/><path d="M70 222c26 7 54 7 80 0" stroke="#fff" stroke-opacity=".7" stroke-width="6" fill="none"/><g fill="#fff" fill-opacity=".75"><circle cx="82" cy="262" r="2.6"/><circle cx="110" cy="284" r="2.6"/><circle cx="136" cy="258" r="2.6"/><circle cx="74" cy="304" r="2.6"/><circle cx="144" cy="306" r="2.6"/><circle cx="106" cy="318" r="2.6"/></g>`;
  return `<path d="M88 134h44l6 116c-18 4-38 4-56 0z" fill="#F4F3FA"/><path d="M89 134c8 13 34 13 42 0" stroke="${dark}" stroke-width="4" fill="none"/>
    <path d="M86 133c-20 3-29 11-31 25l7 94c10 3 20 4 30 5l4-60z" fill="${c}"/><path d="M134 133c20 3 29 11 31 25l-7 94c-10 3-20 4-30 5l-4-60z" fill="${c}"/><path d="M134 133c20 3 29 11 31 25l-7 94c-10 3-20 4-30 5l-1-14c14-30 16-70 7-110z" fill="${dark}"/>
    <path d="m86 133-10 22 20 22-4 80M134 133l10 22-20 22 4 80" fill="none" stroke="${dark}" stroke-width="3"/><path d="M66 214h20M134 214h20" stroke="#fff" stroke-opacity=".45" stroke-width="3" stroke-linecap="round"/>`;
}
const face = (a) => `<path d="M96 108h28v28c-6 9-22 9-28 0z" fill="${a.skin}"/><path d="M96 118c10 8 20 8 28 0v10c-9 6-19 6-28 0z" fill="${dark}"/>
  <ellipse cx="75" cy="84" rx="7" ry="10" fill="${a.skin}"/><ellipse cx="145" cy="84" rx="7" ry="10" fill="${a.skin}"/>
  <path d="M76 70c0-28 14-42 34-42s34 14 34 42c0 32-14 54-34 54S76 102 76 70z" fill="${a.skin}"/><path d="M144 70c0 32-14 54-34 54 16-12 24-40 22-86 8 7 12 18 12 32z" fill="${dark}" opacity=".6"/>
  <g class="eyes"><ellipse cx="96" cy="80" rx="7.5" ry="8.5" fill="#fff"/><ellipse cx="124" cy="80" rx="7.5" ry="8.5" fill="#fff"/><circle cx="97" cy="81" r="5" fill="#2A1A20"/><circle cx="125" cy="81" r="5" fill="#2A1A20"/><circle cx="98.8" cy="79" r="1.7" fill="#fff"/><circle cx="126.8" cy="79" r="1.7" fill="#fff"/></g>
  <g class="lids" fill="none" stroke="#2A1A20" stroke-width="3" stroke-linecap="round" opacity="0"><path d="M89 82c4 4 10 4 14 0M117 82c4 4 10 4 14 0"/></g>
  <g class="brows" fill="none" stroke="${a.hair === 'cap' ? '#2A1A20' : a.hairColor}" stroke-width="4" stroke-linecap="round"><path d="M88 67c4-4 11-5 15-2M117 65c4-3 11-2 15 2"/></g>
  <path d="M110 84c-1 5-3 8-2 10 1 1 3 1 5 0" fill="none" stroke="${dark}" stroke-width="2.5" stroke-linecap="round"/>
  <ellipse cx="88" cy="97" rx="7" ry="4" fill="#FF5E7E" opacity=".25"/><ellipse cx="132" cy="97" rx="7" ry="4" fill="#FF5E7E" opacity=".25"/>
  <g class="mouth"><ellipse cx="110" cy="107" rx="9" ry="6" fill="#5A1024"/><ellipse class="tongue" cx="110" cy="110" rx="6" ry="3" fill="#E8607A"/></g><path class="smile" d="M100 105c6 6 14 6 20 0" fill="none" stroke="#5A1024" stroke-width="3" stroke-linecap="round"/>
  ${a.glasses ? '<g fill="rgba(20,16,40,.25)" stroke="#14101F" stroke-width="3"><rect x="84" y="71" width="23" height="18" rx="7"/><rect x="113" y="71" width="23" height="18" rx="7"/><path d="M107 78h6" fill="none"/></g>' : ''}`;

const sleeve = (a) => (a.top === 'tee' || a.top === 'dress' ? a.skin : a.topColor);
const drawn = (a) => {
  const bare = a.top === 'dress';
  return `<svg viewBox="0 0 220 460" class="av" aria-hidden="true"><ellipse class="shadow" cx="110" cy="440" rx="74" ry="11" fill="#000" opacity=".45"/>
  <g fill="none" stroke-linecap="round" stroke-linejoin="round"><path class="legR" stroke="${bare ? a.skin : a.pantsColor}" stroke-width="${bare ? 20 : 33}"/><path class="legL" stroke="${bare ? a.skin : a.pantsColor}" stroke-width="${bare ? 20 : 33}"/><path class="legS" stroke="${dark}" stroke-width="${bare ? 8 : 12}"/></g>
  <g class="shoes"><path d="M64 422h28c4 6 4 14 2 18H50c-3-8 4-14 14-18z" fill="${bare ? a.topColor : '#F1F1F6'}"/><path d="M50 440h44v4H50z" fill="#14101F"/><path d="M156 422h-28c-4 6-4 14-2 18h44c3-8-4-14-14-18z" fill="${bare ? a.topColor : '#F1F1F6'}"/><path d="M126 440h44v4h-44z" fill="#14101F"/></g>
  <g class="body">${hairBack(a)}
    <g fill="none" stroke-linecap="round" stroke-linejoin="round"><path class="armL" stroke="${sleeve(a)}" stroke-width="24"/><path class="armLs" stroke="${dark}" stroke-width="24"/><path class="foreL" stroke="${a.skin}" stroke-width="17"/>${a.top === 'tee' || bare ? `<path class="capL" stroke="${a.topColor}" stroke-width="28"/>` : ''}</g><circle class="handL" r="11" fill="${a.skin}"/>
    ${torso(a)}<g class="head">${face(a)}${hairFront(a)}</g>
    <g class="mic"><path d="M0 0 0-30" stroke="#20222E" stroke-width="9" stroke-linecap="round"/><circle cy="-38" r="10.5" fill="#C9CBDA"/><path d="M-9-40h18M-9-35h18M-4-47v18M4-47v18" stroke="#6C6F86" stroke-width="1.5"/></g>
    <g fill="none" stroke-linecap="round" stroke-linejoin="round"><path class="armR" stroke="${sleeve(a)}" stroke-width="25"/><path class="foreR" stroke="${a.skin}" stroke-width="17"/>${a.top === 'tee' || bare ? `<path class="capR" stroke="${a.topColor}" stroke-width="28"/>` : ''}</g><circle class="handR" r="11.5" fill="${a.skin}"/></g></svg>`;
};

// ---------- การเคลื่อนไหว ----------
function joint(s, t, l1, l2, bend) {
  const dx = t[0] - s[0], dy = t[1] - s[1], d = Math.min(l1 + l2 - 0.5, Math.max(12, Math.hypot(dx, dy)));
  const k = Math.acos(Math.max(-1, Math.min(1, (l1 * l1 + d * d - l2 * l2) / (2 * l1 * d)))), a = Math.atan2(dy, dx) + bend * k;
  const e = [s[0] + Math.cos(a) * l1, s[1] + Math.sin(a) * l1], b = Math.atan2(t[1] - e[1], t[0] - e[0]);
  return [e, [e[0] + Math.cos(b) * l2, e[1] + Math.sin(b) * l2]];
}
const P = (...pts) => 'M' + pts.map((p) => `${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join('L');
// จุดที่มือซ้ายไป ณ เวลา t ของแต่ละท่า
const MOVES = {
  rest: (t) => [182 + Math.sin(t * 2) * 3, 238], hip: (t) => [160, 226 + Math.sin(t * 4) * 2], open: (t) => [206, 176 + Math.sin(t * 3) * 8],
  up: (t) => [186 + Math.sin(t * 6) * 6, 62], wave: (t) => [190 + Math.sin(t * 11) * 20, 76], point: () => [214, 118], heart: () => [122, 176],
};
const TAPS = ['wave', 'jump', 'up', 'heart', 'point'];

export class Avatar {
  constructor(root) { this.root = root; this.hand = [182, 238]; this.move = 'rest'; this.until = 0; this.jump = 0; this.tap = 0; this.open = 0; this.beat = 0; this.set(); }
  set(cfg = settings.avatar) {
    this.cfg = cfg;
    const img = cfg.kind === 'image' && cfg.image;
    this.root.innerHTML = img ? '<div class="av-img"><i class="av-shadow"></i><img alt=""></div>' : drawn(cfg);
    if (img) { this.pic = $('img', this.root); this.pic.src = cfg.image; } else {
      this.pic = null;
      this.n = Object.fromEntries(['legR', 'legL', 'legS', 'body', 'head', 'armL', 'armLs', 'foreL', 'handL', 'armR', 'foreR', 'handR', 'capL', 'capR', 'mic', 'eyes', 'lids', 'brows', 'mouth', 'smile', 'shoes', 'shadow'].map((c) => [c, this.root.querySelector('.' + c)]));
    }
    this.draw(0, 0, false);
  }
  /** แตะตัวละคร: โบกมือ กระโดด ชูมือ ฯลฯ */
  react(t) { const m = TAPS[this.tap++ % TAPS.length]; if (m === 'jump') this.jump = t; else { this.move = m; this.until = t + 2.2; } }
  /** t วินาที, voice 0-1 = ปากอ้าแค่ไหน, live = เพลงกำลังเล่น */
  draw(t, voice, live) {
    if (live && t > this.until) { const pool = ['open', 'hip', 'up', 'rest', 'point', 'open']; this.move = pool[Math.floor(Math.random() * pool.length)]; this.until = t + 2.5 + Math.random() * 3; } else if (!live && t > this.until) this.move = 'rest';
    this.beat += ((live ? 1 : 0) - this.beat) * 0.08;
    this.open += (voice - this.open) * 0.45;
    const w = this.beat, j = Math.max(0, 1 - (t - this.jump) / 0.65), hop = this.jump && j > 0 ? Math.sin(j * Math.PI) * 44 : 0;
    const sway = Math.sin(t * 2.6) * 7 * w + Math.sin(t * 0.9) * 1.5, dip = Math.abs(Math.sin(t * 5.2)) * 6 * w + Math.sin(t * 1.8) * 1.2, tilt = Math.sin(t * 2.6 + 0.5) * 2.4 * w;
    if (this.pic) {
      const sq = 1 - dip * 0.004 + this.open * 0.012;
      this.pic.style.transform = `translate(${(sway * 0.5).toFixed(2)}%, ${(-hop * 0.35).toFixed(2)}%) rotate(${(tilt * (this.move === 'wave' ? 2.2 : 1)).toFixed(2)}deg) scale(${(2 - sq).toFixed(4)}, ${sq.toFixed(4)})`;
      return;
    }
    const n = this.n, S = (el, k, v) => el?.setAttribute(k, v), up = dip - hop;
    S(n.body, 'transform', `translate(${sway.toFixed(2)} ${up.toFixed(2)}) rotate(${tilt.toFixed(2)} 110 250)`);
    S(n.head, 'transform', `rotate(${(Math.sin(t * 2.6 + 1.2) * 4 * w - this.open * 3).toFixed(2)} 110 122)`);
    const leg = (hx, fx, b) => { const h = [hx + sway, 244 + up], f = [fx, 420 - hop]; const [k, e] = joint(h, f, 88, 90, b); return [h, k, e]; };
    const r = leg(92, 80, 1), l = leg(128, 140, -1);
    S(n.legR, 'd', P(...r)); S(n.legL, 'd', P(...l)); S(n.legS, 'd', P(...l.map(([x, y]) => [x + 9, y])));
    S(n.shoes, 'transform', `translate(0 ${(-hop).toFixed(1)})`); S(n.shadow, 'rx', (74 - hop * 0.6).toFixed(1));
    const goal = MOVES[this.move](t);
    this.hand = this.hand.map((v, i) => v + (goal[i] - v) * 0.14);
    const sl = [154, 152], [el, hl] = joint(sl, this.hand, 56, 60, this.hand[1] < 150 || this.hand[0] < 150 ? 0.9 : -0.9);
    const sr = [66, 152], [er, hr] = joint(sr, [88, 150 + Math.sin(t * 3) * 1.5 - this.open * 3], 56, 60, 1);
    const mid = (a, b, k) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k], long = !n.capL;
    S(n.armL, 'd', P(sl, el, ...(long ? [mid(el, hl, 0.72)] : []))); S(n.armLs, 'd', P(sl, el)); S(n.armLs, 'opacity', long ? 0.8 : 0.3); S(n.foreL, 'd', P(el, hl)); S(n.handL, 'cx', hl[0]); S(n.handL, 'cy', hl[1]);
    S(n.armR, 'd', P(sr, er, ...(long ? [mid(er, hr, 0.72)] : []))); S(n.foreR, 'd', P(er, hr)); S(n.handR, 'cx', hr[0]); S(n.handR, 'cy', hr[1]);
    S(n.capL, 'd', P(sl, mid(sl, el, 0.4))); S(n.capR, 'd', P(sr, mid(sr, er, 0.4)));
    S(n.mic, 'transform', `translate(${hr[0].toFixed(1)} ${hr[1].toFixed(1)}) rotate(16)`);
    if (long) { S(n.foreL, 'd', P(mid(el, hl, 0.72), hl)); S(n.foreR, 'd', P(mid(er, hr, 0.72), hr)); }
    const o = this.open, sing = o > 0.06;
    S(n.mouth, 'opacity', sing ? 1 : 0); S(n.smile, 'opacity', sing ? 0 : 1);
    S(n.mouth, 'transform', `translate(110 107) scale(${(0.75 + o * 0.35).toFixed(2)} ${(0.25 + o * 1.35).toFixed(2)}) translate(-110 -107)`);
    const blink = t % 3.7 < 0.13 || (live && o > 0.85);
    S(n.eyes, 'opacity', blink ? 0 : 1); S(n.lids, 'opacity', blink ? 1 : 0); S(n.brows, 'transform', `translate(0 ${(-o * 3).toFixed(1)})`);
  }
}

// ---------- รูปตัวละครของผู้ใช้ ----------
/** ลบพื้นหลังสีเรียบ โดยไล่จากขอบภาพเข้ามา ไม่แตะสีเดียวกันที่อยู่ในตัวละคร */
function cutBackground(c) {
  const g = c.getContext('2d'), { width: W, height: H } = c, d = g.getImageData(0, 0, W, H), p = d.data, at = (x, y) => (y * W + x) * 4;
  const corner = [at(0, 0), at(W - 1, 0), at(0, H - 1), at(W - 1, H - 1)];
  if (corner.some((i) => p[i + 3] < 20)) return true; // โปร่งใสอยู่แล้ว
  const bg = [0, 1, 2].map((k) => (p[corner[0] + k] + p[corner[1] + k]) / 2), dist = (i) => Math.hypot(p[i] - bg[0], p[i + 1] - bg[1], p[i + 2] - bg[2]);
  if (dist(corner[0]) > 30 || dist(corner[1]) > 30) return false; // พื้นหลังไม่ใช่สีเรียบ
  const seen = new Uint8Array(W * H), q = [];
  const add = (x, y) => { const k = y * W + x; if (x >= 0 && y >= 0 && x < W && y < H && !seen[k] && dist(k * 4) < 46) { seen[k] = 1; q.push(k); } };
  for (let x = 0; x < W; x++) { add(x, 0); add(x, H - 1); }
  for (let y = 0; y < H; y++) { add(0, y); add(W - 1, y); }
  while (q.length) { const k = q.pop(), x = k % W, y = (k / W) | 0; add(x + 1, y); add(x - 1, y); add(x, y + 1); add(x, y - 1); }
  for (let k = 0; k < seen.length; k++) {
    if (seen[k]) p[k * 4 + 3] = 0;
    else { const x = k % W; const near = (x && seen[k - 1]) || (x < W - 1 && seen[k + 1]) || seen[k - W] || seen[k + W]; if (near) p[k * 4 + 3] = Math.min(p[k * 4 + 3], 150); }
  }
  g.putImageData(d, 0, 0);
  return true;
}
async function loadCharacter(file, cut) {
  const b = await createImageBitmap(file), k = Math.min(1, 1280 / b.height, 1280 / b.width), c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(b.width * k)); c.height = Math.max(1, Math.round(b.height * k));
  const g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(b, 0, 0, c.width, c.height);
  b.close();
  const ok = cut ? cutBackground(c) : true;
  // ตัดขอบว่าง ให้เท้าแตะพื้นเวทีพอดี
  const { data } = g.getImageData(0, 0, c.width, c.height);
  let x0 = c.width, y0 = c.height, x1 = 0, y1 = 0;
  for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) if (data[(y * c.width + x) * 4 + 3] > 40) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  if (x1 <= x0 || y1 <= y0) return { ok: false };
  const o = document.createElement('canvas');
  o.width = x1 - x0 + 1; o.height = y1 - y0 + 1;
  o.getContext('2d').drawImage(c, -x0, -y0);
  return { ok, url: o.toDataURL('image/webp', 0.9) };
}

// ---------- หน้าต่างแต่งตัวละคร ----------
const PANTS = { shorts: 'ยีนส์ขาสั้น', long: 'ขายาว' }, HOLD = { phin: 'พิณไฟฟ้า', mic: 'ไมค์' };
let draft = null, view = null, source = null;
const sw = (key, list) => `<div class="swatches">${list.map((c) => `<button data-action="av-set" data-k="${key}" data-v="${c}" aria-pressed="${draft[key] === c}" aria-label="สี ${c}" style="--c:${c}"></button>`).join('')}</div>`;
const chips = (key, map) => `<div class="chips">${Object.entries(map).map(([k, n]) => `<button class="chip" data-action="av-set" data-k="${key}" data-v="${k}" aria-pressed="${draft[key] === k}">${n}</button>`).join('')}</div>`;
function options() {
  const img = draft.kind === 'image';
  return `<div class="seg"><button data-action="av-kind" data-v="drawn" aria-pressed="${!img}">แต่งตัวเอง</button><button data-action="av-kind" data-v="image" aria-pressed="${img}">ใช้รูปของฉัน</button></div>
  ${img ? `<button class="btn primary" data-action="av-pick">${icon('upload')}${draft.image ? 'เปลี่ยนรูป' : 'เลือกรูปตัวละคร'}</button><p class="hint">แอปทำรูปให้นูนเป็น 3 มิติ ใช้รูปเต็มตัว ถ้าเป็น PNG พื้นใสจะสวยที่สุด พื้นหลังสีเรียบแอปลบให้เอง รูปเก็บในเครื่องนี้เท่านั้น</p>`
    : `<h3>ถืออะไร</h3>${chips('hold', HOLD)}<h3>สีผิว</h3>${sw('skin', SKINS)}<h3>ทรงผม</h3>${chips('hair', HAIRS)}${sw('hairColor', COLORS.hair)}<h3>ชุด</h3>${chips('top', TOPS)}${sw('topColor', COLORS.main)}${draft.top === 'dress' ? '' : `<h3>กางเกง</h3>${chips('pants', PANTS)}${sw('pantsColor', COLORS.pants)}`}<h3>แว่น</h3><div class="chips"><button class="chip" data-action="av-glasses" aria-pressed="${draft.glasses}">${draft.glasses ? 'ใส่แว่น' : 'ไม่ใส่แว่น'}</button></div>`}`;
}
const repaint = () => { $('#av-opts').innerHTML = options(); view?.set(draft); };
register({
  'av-open': async () => {
    draft = { ...settings.avatar };
    let live = true;
    const d = openDialog({
      title: 'ตัวละครของฉัน', cls: 'tall avatar-dlg', body: '<div class="av-edit"><div class="av-stage"><div id="av-view"></div></div><div id="av-opts"></div></div>',
      footer: '<button class="btn" data-action="dialog-close">ยกเลิก</button><button class="btn primary" data-action="av-save">ขึ้นเวที</button>', onClose: () => { live = false; view?.destroy?.(); view = null; source = null; },
    });
    const box = $('#av-view', d);
    try { if (!globalThis.WebGL2RenderingContext) throw new Error('no webgl2'); const { HeroPreview } = await import('./stage3d.js'); if (!live) return; view = new HeroPreview(box, draft); } catch { view = new Avatar(box); }
    repaint();
    const go = (ms) => { if (!live) return; const t = ms / 1000; view.draw(t, Math.max(0, Math.sin(t * 7)) * (0.5 + 0.5 * Math.sin(t * 1.3)), true); requestAnimationFrame(go); };
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) requestAnimationFrame(go);
  },
  'av-set': (el) => { draft[el.dataset.k] = el.dataset.v; repaint(); },
  'av-glasses': () => { draft.glasses = !draft.glasses; repaint(); },
  'av-kind': (el) => { draft.kind = el.dataset.v; repaint(); },
  'av-pick': async () => {
    const [f] = await pickFiles({ accept: 'image/*' });
    if (!f || !view) return;
    source = f;
    let r;
    try { r = await loadCharacter(source, true); } catch { return toast('เปิดรูปนี้ไม่ได้ ลองไฟล์ PNG หรือ JPG', 'error'); }
    if (!r.url) return toast('ไม่พบตัวละครในรูปนี้ ลองรูปอื่น', 'error');
    draft.image = r.url;
    repaint();
    if (!r.ok) toast('พื้นหลังรูปนี้ไม่ใช่สีเรียบ จึงลบให้ไม่ได้ ใช้ PNG พื้นใสจะสวยกว่า', 'info');
  },
  'av-save': async (el) => {
    if (draft.kind === 'image' && !draft.image) return toast('เลือกรูปก่อน หรือกด “แต่งตัวเอง”', 'info');
    await setSetting('avatar', { ...draft });
    el.closest('dialog').close();
    emit('avatar');
  },
});

