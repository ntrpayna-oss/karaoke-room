// ตัวละคร 3D ปั้นด้วยโค้ดทั้งตัว (ไม่มีไฟล์โมเดลหรือรูปถ่าย) สูงราว 1.86 หน่วย เท้าอยู่ที่ y=0 หันหน้าไปทาง +z
// แขนขาขยับด้วย IK ถือพิณไฟฟ้าหรือไมค์ และทำรูปของผู้ใช้ให้เป็นภาพนูน 3 มิติได้
import * as T from './vendor/three.js';

const V = (x, y, z) => new T.Vector3(x, y, z), UP = V(0, 1, 0), PI = Math.PI;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), mix = (a, b, k) => a + (b - a) * k;
const rnd = (s) => { const x = Math.sin(s * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };

// ---------- เครื่องมือปั้น ----------
/** ผิวต่อเนื่องจากวงรีซ้อนกัน ring = {y,rx,rz,x,z,a,b} (a..b = ช่วงมุม 0 = ด้านหน้า) */
function loft(rings, seg = 28, sub = 3) {
  const R = [];
  const get = (r, k) => r[k] ?? { x: 0, z: 0, a: 0, b: PI * 2 }[k];
  for (let i = 0; i < rings.length - 1; i++) for (let s = 0; s < sub; s++) {
    const p = [rings[Math.max(0, i - 1)], rings[i], rings[i + 1], rings[Math.min(rings.length - 1, i + 2)]], t = s / sub, o = {};
    for (const k of ['y', 'rx', 'rz', 'x', 'z', 'a', 'b']) { const [a, b, c, d] = p.map((r) => get(r, k)); o[k] = 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t); }
    R.push(o);
  }
  const l = rings.at(-1); R.push(Object.fromEntries(['y', 'rx', 'rz', 'x', 'z', 'a', 'b'].map((k) => [k, get(l, k)])));
  const pos = [], uv = [], ix = [];
  R.forEach((r, i) => { for (let j = 0; j <= seg; j++) { const a = mix(r.a, r.b, j / seg); pos.push(r.x + Math.sin(a) * r.rx, r.y, r.z + Math.cos(a) * r.rz); uv.push(j / seg, i / (R.length - 1)); } });
  const up = R.at(-1).y > R[0].y;
  for (let i = 0; i < R.length - 1; i++) for (let j = 0; j < seg; j++) { const a = i * (seg + 1) + j, b = a + 1, c = a + seg + 1, d = c + 1; if (up) ix.push(a, b, c, b, d, c); else ix.push(a, c, b, b, c, d); }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2)); g.setIndex(ix); g.computeVertexNormals();
  // เชื่อมรอยต่อให้เงาเรียบ
  const n = g.attributes.normal;
  if (Math.abs(R[0].b - R[0].a - PI * 2) < 1e-3) for (let i = 0; i < R.length; i++) { const a = i * (seg + 1), b = a + seg, v = V(n.getX(a) + n.getX(b), n.getY(a) + n.getY(b), n.getZ(a) + n.getZ(b)).normalize(); n.setXYZ(a, v.x, v.y, v.z); n.setXYZ(b, v.x, v.y, v.z); }
  return g;
}
/** แท่งปลายมนตามแกน +y จาก 0 ถึง len รัศมีตามรายการ */
const limb = (len, radii, seg = 18) => {
  const pts = [], n = radii.length - 1, r0 = radii[0], r1 = radii[n];
  for (let i = 0; i <= 5; i++) { const a = (i / 5) * PI / 2; pts.push(new T.Vector2(Math.max(1e-4, Math.sin(a) * r0), -Math.cos(a) * r0)); }
  for (let i = 1; i < n * 4; i++) { const t = (i / (n * 4)) * n, k = Math.floor(t), f = t - k, s = f * f * (3 - 2 * f); pts.push(new T.Vector2(mix(radii[k], radii[Math.min(n, k + 1)], s), (i / (n * 4)) * len)); }
  for (let i = 0; i <= 5; i++) { const a = (i / 5) * PI / 2; pts.push(new T.Vector2(Math.max(1e-4, Math.cos(a) * r1), len + Math.sin(a) * r1)); }
  return new T.LatheGeometry(pts, seg);
};
/** ปอยเรียวแบนเล็กน้อย ใช้กับผมและเปลวทอง */
function lock(p0, p1, p2, r, flat = 0.55, seg = 7, rad = 6) {
  const pos = [], ix = [], c = p0.clone().add(p1).add(p2).multiplyScalar(1 / 3);
  let side = null;
  for (let i = 0; i <= seg; i++) {
    const t = i / seg, u = 1 - t, p = p0.clone().multiplyScalar(u * u).addScaledVector(p1, 2 * u * t).addScaledVector(p2, t * t);
    const d = p1.clone().sub(p0).multiplyScalar(u).add(p2.clone().sub(p1).multiplyScalar(t)).normalize();
    side ??= d.clone().cross(c.clone().setY(c.y - 1.5).normalize()).normalize();
    const nn = side.clone().cross(d).normalize(), k = r * Math.max(0.02, (1 - t ** 2.2) * (0.72 + 0.6 * t));
    for (let j = 0; j < rad; j++) { const a = (j / rad) * PI * 2, q = p.clone().addScaledVector(side, Math.cos(a) * k).addScaledVector(nn, Math.sin(a) * k * flat); pos.push(q.x, q.y, q.z); }
  }
  for (let i = 0; i < seg; i++) for (let j = 0; j < rad; j++) { const a = i * rad + j, b = i * rad + ((j + 1) % rad); ix.push(a, a + rad, b, b, a + rad, b + rad); }
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setIndex(ix); g.computeVertexNormals();
  return g;
}
const at = (g, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) => g.applyMatrix4(new T.Matrix4().compose(V(x, y, z), new T.Quaternion().setFromEuler(new T.Euler(rx, ry, rz)), V(sx, sy, sz)));
const ball = (r, x, y, z, sx = 1, sy = 1, sz = 1, d = 18) => at(new T.SphereGeometry(r, d, Math.round(d * 0.75)), x, y, z, 0, 0, 0, sx, sy, sz);
const merge = (l) => T.mergeGeometries(l.map((g) => { const o = g.index ? g.toNonIndexed() : g; for (const k of Object.keys(o.attributes)) if (!['position', 'normal'].includes(k)) o.deleteAttribute(k); return o; }));
const tube = (pts, r, n = 24, s = 8, closed = false) => new T.TubeGeometry(new T.CatmullRomCurve3(pts.map((p) => V(...p)), closed), n, r, s, closed);
const paint = (w, h, fn) => { const c = document.createElement('canvas'); c.width = w; c.height = h; fn(c.getContext('2d'), w, h); const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 4; return t; };

// ---------- รายละเอียดผิว ----------
const G2 = (x, y, cx, cy, sx, sy) => Math.exp(-(((x - cx) / sx) ** 2) - ((y - cy) / sy) ** 2), sm = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const vnoise = (x, y) => { const i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j, h = (a, b) => rnd(a * 1.7 + b * 57.31), u = f * f * (3 - 2 * f), v = g * g * (3 - 2 * g); return mix(mix(h(i, j), h(i + 1, j), u), mix(h(i, j + 1), h(i + 1, j + 1), u), v); };
/** ดันผิวตามแนวตั้งฉาก ใช้ทำรอยยับและกล้ามเนื้อ */
function push(g, fn) {
  const p = g.attributes.position, n = g.attributes.normal, q = p.array.slice();
  for (let i = 0; i < p.count; i++) { const x = q[i * 3], y = q[i * 3 + 1], z = q[i * 3 + 2], d = fn(x, y, z, Math.atan2(x, z)); p.setXYZ(i, x + n.getX(i) * d, y + n.getY(i) * d, z + n.getZ(i) * d); }
  const seam = []; const m = new Map(); for (let i = 0; i < p.count; i++) { const k = `${Math.round(q[i * 3] * 5e4)},${Math.round(q[i * 3 + 1] * 5e4)},${Math.round(q[i * 3 + 2] * 5e4)}`; if (m.has(k)) seam.push([m.get(k), i]); else m.set(k, i); }
  g.computeVertexNormals(); for (const [a, b] of seam) { const v = V(n.getX(a) + n.getX(b), n.getY(a) + n.getY(b), n.getZ(a) + n.getZ(b)).normalize(); n.setXYZ(a, v.x, v.y, v.z); n.setXYZ(b, v.x, v.y, v.z); }
  return g;
}
/** รอยย่นรอบแขนเสื้อ/ขากางเกง หนาแน่นช่วงข้อพับ */
const folds = (at0, at1, amp, f = 95) => (x, y, z, a) => { const w = sm(at0, mix(at0, at1, 0.5), y) * (1 - sm(mix(at0, at1, 0.6), at1, y)), k = y * f + Math.sin(a * 2 + y * 9) * 1.6 + vnoise(a * 1.6 + 9, y * 22) * 3; return (Math.abs(Math.sin(k)) ** 0.7 - 0.45) * amp * w * (0.55 + 0.45 * Math.cos(a - 0.6)); };
/** ท่อโค้งรัศมีไม่เท่ากัน (นิ้วมือ นิ้วเท้า หู) */
function pipe(pts, rad, n = 16, s = 10) {
  const c = new T.CatmullRomCurve3(pts), g = new T.TubeGeometry(c, n, 1, s, false), p = g.attributes.position;
  for (let i = 0; i <= n; i++) { const t = i / n, o = c.getPointAt(t), r = rad(t); for (let j = 0; j <= s; j++) { const k = i * (s + 1) + j; p.setXYZ(k, o.x + (p.getX(k) - o.x) * r, o.y + (p.getY(k) - o.y) * r, o.z + (p.getZ(k) - o.z) * r); } }
  g.computeVertexNormals(); return g;
}
const gray = (w, h, fn) => { const t = paint(w, h, (c) => { const d = c.createImageData(w, h); for (let i = 0; i < w * h; i++) { const v = clamp(fn(i % w, (i / w) | 0), 0, 1) * 255; d.data.set([v, v, v, 255], i * 4); } c.putImageData(d, 0, 0); }); t.colorSpace = ''; t.wrapS = t.wrapT = T.RepeatWrapping; return t; };
const TEX = {}; // ลายที่ใช้ซ้ำ สร้างครั้งเดียว
const pores = () => (TEX.pores ??= gray(256, 256, (x, y) => { const v = vnoise(x / 2.1, y / 2.1) * 0.55 + vnoise(x / 5, y / 5) * 0.45; return 0.35 + v * 0.65 - (rnd(x * 3.1 + y * 77.7) > 0.965 ? 0.35 : 0); }));
const weave = () => (TEX.weave ??= gray(128, 128, (x, y) => 0.5 + 0.28 * Math.sin((x + y) * 0.785) + 0.22 * (rnd(x + y * 131) - 0.5)));
const knit = () => (TEX.knit ??= gray(128, 128, (x, y) => 0.5 + 0.3 * Math.sin(x * 0.785) * Math.cos(y * 0.39 + (x % 8 < 4 ? 0 : 1.6)) + 0.15 * (rnd(x * 7 + y) - 0.5)));
const bumped = (m, tex, sc, rx, ry = rx) => { const t = tex.clone(); t.repeat.set(rx, ry); t.needsUpdate = true; m.bumpMap = t; m.bumpScale = sc; return m; };

/** รูปทรงหน้า: ความนูนของผิวที่ตำแหน่ง (x,y) มองจากด้านหน้า */
const EYE = { x: 0.0485, y: 0.004 };
function relief(x, y) {
  const a = Math.abs(x), nose = sm(0.022, -0.012, y) * sm(-0.0605, -0.0445, y), w = mix(0.0088, 0.0135, sm(0.012, -0.045, y));
  return nose * mix(0.006, 0.0165, sm(0.015, -0.043, y)) * Math.exp(-((x / w) ** 2)) + G2(x, y, 0, -0.0465, 0.0115, 0.0085) * 0.0098 + G2(a, y, 0.0158, -0.0488, 0.0068, 0.0066) * 0.0112 - G2(a, y, 0.0072, -0.0565, 0.0038, 0.0026) * 0.0055
    - G2(a, y, 0.047, 0.008, 0.027, 0.0175) * 0.0118 - G2(a, y, 0.0215, 0.007, 0.0085, 0.014) * 0.0045 + G2(a, y, 0.046, 0.0365, 0.034, 0.0095) * 0.0042 + G2(a, y, 0.047, -0.0125, 0.02, 0.005) * 0.0014
    + G2(a, y, 0.069, -0.034, 0.03, 0.02) * 0.0052 - G2(a, y, 0.062, -0.076, 0.024, 0.022) * 0.0036 - G2(a, y, 0.0335 + (-y - 0.055) * 0.28, y, 0.0042, 1) * sm(-0.05, -0.06, y) * sm(-0.1, -0.082, y) * 0.0019
    + G2(a, y, 0.0062, -0.0788, 0.0135, 0.0036) * 0.0048 + G2(x, y, 0, -0.0905, 0.0165, 0.0048) * 0.0062 - G2(x, y, 0, -0.0838, 0.0245, 0.0019) * 0.0042 - G2(x, y, 0, -0.1005, 0.018, 0.0048) * 0.0042 - G2(x, y, 0, -0.0675, 0.0034, 0.0065) * 0.0016 - G2(a, y, 0.0285, -0.0838, 0.005, 0.005) * 0.0022
    + G2(x, y, 0, -0.1235, 0.021, 0.0125) * 0.0062 + G2(x, y, 0, 0.07, 0.07, 0.03) * 0.002;
}
/** ผิวหน้า: สีเลือดฝาด ใต้ตา ริมฝีปาก ไรหนวดจาง ๆ (ฉายจากด้านหน้า กว้าง .34 สูง .34) */
function faceMap(base) {
  const N = 1024, c0 = new T.Color(base).getHSL({}), px = (x) => (x / 0.34 + 0.5) * N, py = (y) => (0.5 - y / 0.34) * N, k = N / 0.34;
  return paint(N, N, (c) => {
    c.fillStyle = base; c.fillRect(0, 0, N, N);
    const spot = (x, y, rx, ry, col, a) => { c.save(); c.translate(px(x), py(y)); c.scale(rx * k, ry * k); const g = c.createRadialGradient(0, 0, 0, 0, 0, 1); g.addColorStop(0, col.replace('A', a)); g.addColorStop(1, col.replace('A', 0)); c.fillStyle = g; c.fillRect(-1, -1, 2, 2); c.restore(); };
    for (const s of [-1, 1]) { spot(s * 0.066, -0.036, 0.05, 0.04, 'rgba(226,92,78,A)', 0.2); spot(s * 0.05, -0.014, 0.034, 0.015, 'rgba(120,58,60,A)', 0.2); spot(s * 0.049, 0.02, 0.036, 0.013, 'rgba(126,66,50,A)', 0.22); spot(s * 0.024, 0.006, 0.012, 0.018, 'rgba(110,54,44,A)', 0.2); spot(s * 0.0072, -0.0565, 0.0052, 0.0036, 'rgba(48,14,12,A)', 0.85); spot(s * 0.016, -0.052, 0.012, 0.01, 'rgba(200,80,66,A)', 0.2); spot(s * 0.128, -0.01, 0.03, 0.06, 'rgba(214,84,70,A)', 0.26); }
    spot(0, -0.042, 0.02, 0.018, 'rgba(228,96,80,A)', 0.22); spot(0, -0.125, 0.04, 0.026, 'rgba(206,98,80,A)', 0.12); spot(0, 0.075, 0.09, 0.04, 'rgba(255,232,196,A)', 0.16);
    spot(0, -0.071, 0.034, 0.0085, 'rgba(66,64,74,A)', 0.17); spot(0, -0.118, 0.056, 0.03, 'rgba(66,64,74,A)', 0.13); spot(0, -0.1, 0.03, 0.007, 'rgba(120,56,46,A)', 0.18);
    // จุดสีผิวไม่สม่ำเสมอและรูขุมขน
    for (let i = 0; i < 5200; i++) { const d = rnd(i) > 0.5; c.fillStyle = d ? `rgba(120,50,38,${0.02 + rnd(i + 0.4) * 0.05})` : `rgba(255,236,214,${0.02 + rnd(i + 0.4) * 0.05})`; c.beginPath(); c.arc(rnd(i + 0.1) * N, rnd(i + 0.2) * N, 0.7 + rnd(i + 0.3) * 3.4, 0, 7); c.fill(); }
    for (const [x, y, r] of [[0.058, -0.052, 0.0011], [-0.031, -0.098, 0.0009], [-0.074, -0.02, 0.0008]]) { c.fillStyle = 'rgba(70,34,26,.75)'; c.beginPath(); c.arc(px(x), py(y), r * k, 0, 7); c.fill(); }
    // ริมฝีปาก ขอบฟุ้ง มีเส้นร่อง
    const lips = (grow) => { const q = (x, y) => [px(x * grow), py(-0.0838 + (y + 0.0838) * grow)]; c.beginPath(); c.moveTo(...q(-0.0265, -0.0838)); c.bezierCurveTo(...q(-0.016, -0.079), ...q(-0.01, -0.0742), ...q(-0.0052, -0.0742)); c.quadraticCurveTo(...q(0, -0.0772), ...q(0.0052, -0.0742)); c.bezierCurveTo(...q(0.01, -0.0742), ...q(0.016, -0.079), ...q(0.0265, -0.0838)); c.bezierCurveTo(...q(0.016, -0.0945), ...q(0.008, -0.097), ...q(0, -0.097)); c.bezierCurveTo(...q(-0.008, -0.097), ...q(-0.016, -0.0945), ...q(-0.0265, -0.0838)); };
    for (let i = 0; i < 5; i++) { lips(1.09 - i * 0.03); c.fillStyle = `rgba(${c0.l < 0.5 ? '142,62,58' : '204,92,90'},.24)`; c.fill(); }
    c.save(); lips(1); c.clip(); for (let i = 0; i < 90; i++) { const x = -0.027 + rnd(i) * 0.054; c.strokeStyle = `rgba(${i % 3 ? '120,34,38' : '255,190,180'},.13)`; c.lineWidth = 0.8 + rnd(i + 3); c.beginPath(); c.moveTo(px(x), py(-0.073)); c.quadraticCurveTo(px(x * 1.08), py(-0.085), px(x * 0.94), py(-0.098)); c.stroke(); } c.restore();
    c.strokeStyle = 'rgba(74,18,20,.7)'; c.lineWidth = 2.4; c.beginPath(); c.moveTo(px(-0.0262), py(-0.0836)); c.quadraticCurveTo(px(-0.008), py(-0.0826), px(0), py(-0.0842)); c.quadraticCurveTo(px(0.008), py(-0.0826), px(0.0262), py(-0.0836)); c.stroke();
    // ไรขนคาง
    for (let i = 0; i < 1500; i++) { const x = (rnd(i) - 0.5) * 0.13, y = -0.068 - rnd(i + 0.7) * 0.078; if (Math.abs(y + 0.085) < 0.013 && Math.abs(x) < 0.03) continue; c.fillStyle = `rgba(36,30,38,${0.05 + rnd(i + 0.2) * 0.12})`; c.fillRect(px(x), py(y), 1, 1.6); }
  });
}
const irisMap = () => (TEX.iris ??= paint(512, 256, (c, w, h) => { // u .25 ของทรงกลม = ด้านหน้า
  c.fillStyle = '#F1ECE8'; c.fillRect(0, 0, w, h);
  for (let i = 0; i < 46; i++) { const l = rnd(i) > 0.5, x0 = l ? 70 : 186; c.strokeStyle = `rgba(196,70,62,${0.1 + rnd(i + 1) * 0.16})`; c.lineWidth = 0.7; c.beginPath(); c.moveTo(x0, 128 + (rnd(i + 2) - 0.5) * 60); c.quadraticCurveTo(x0 + (l ? 14 : -14), 128 + (rnd(i + 3) - 0.5) * 50, x0 + (l ? 27 : -27) * rnd(i + 4), 128 + (rnd(i + 5) - 0.5) * 44); c.stroke(); }
  const R = 35; let g = c.createRadialGradient(128, 128, 0, 128, 128, R + 2); g.addColorStop(0, '#5A3216'); g.addColorStop(0.62, '#3A1D0D'); g.addColorStop(0.86, '#1A0B06'); g.addColorStop(0.96, 'rgba(26,12,8,.9)'); g.addColorStop(1, 'rgba(26,12,8,0)'); c.fillStyle = g; c.beginPath(); c.arc(128, 128, R + 2, 0, 7); c.fill();
  for (let i = 0; i < 120; i++) { const a = (i / 120) * 6.283, r = 15 + rnd(i) * 3; c.strokeStyle = i % 2 ? 'rgba(168,100,52,.34)' : 'rgba(24,10,6,.4)'; c.lineWidth = 0.9; c.beginPath(); c.moveTo(128 + Math.cos(a) * r, 128 + Math.sin(a) * r); c.lineTo(128 + Math.cos(a) * 30, 128 + Math.sin(a) * 30); c.stroke(); }
  c.fillStyle = '#040202'; c.beginPath(); c.arc(128, 128, 14.5, 0, 7); c.fill();
}));

// ---------- ลายผ้าและไม้ ----------
function denim(base, rips) {
  return paint(512, 512, (c, w, h) => {
    c.fillStyle = base; c.fillRect(0, 0, w, h);
    for (let i = 0; i < 9000; i++) { c.fillStyle = `rgba(${rnd(i) > 0.5 ? '255,255,255' : '10,18,50'},${0.05 + rnd(i + 0.3) * 0.08})`; c.fillRect(rnd(i + 0.1) * w, rnd(i + 0.2) * h, 1.5, 3 + rnd(i + 0.4) * 9); }
    // ซีดกลางหน้าขา (u=0 และ 1 คือด้านหน้า)
    for (const x of [0, w]) { const g = c.createRadialGradient(x, h * 0.45, 0, x, h * 0.45, w * 0.24); g.addColorStop(0, 'rgba(205,222,255,.34)'); g.addColorStop(1, 'rgba(205,222,255,0)'); c.fillStyle = g; c.fillRect(0, 0, w, h); }
    // ตะเข็บข้างและรอยย่นซีด
    for (const x of [w * 0.25, w * 0.75]) { c.strokeStyle = 'rgba(14,24,58,.55)'; c.lineWidth = 5; c.beginPath(); c.moveTo(x, 0); c.lineTo(x, h); c.stroke(); c.strokeStyle = 'rgba(214,150,72,.8)'; c.lineWidth = 1.6; c.setLineDash([7, 4]); for (const o of [-6, 6]) { c.beginPath(); c.moveTo(x + o, 0); c.lineTo(x + o, h); c.stroke(); } c.setLineDash([]); }
    for (let i = 0; i < 26; i++) { const y = rnd(i + 31) * h, x = (rnd(i + 32) - 0.5) * w * 0.3; for (const o of [0, w]) { c.strokeStyle = `rgba(222,234,255,${0.07 + rnd(i) * 0.1})`; c.lineWidth = 3 + rnd(i + 3) * 6; c.beginPath(); c.moveTo(x + o - 60, y + 12); c.quadraticCurveTo(x + o, y - 14, x + o + 60, y + 8); c.stroke(); } }
    if (!rips) return;
    for (const [cx, cy, rw, rh] of [[18, 250, 46, 34], [w - 26, 340, 36, 24], [w + 18, 250, 46, 34], [-26, 340, 36, 24]]) {
      c.fillStyle = '#C98F6C'; c.beginPath(); c.ellipse(cx, cy, rw, rh, 0, 0, 7); c.fill();
      for (let i = 0; i < 26; i++) { const y = cy + (rnd(i + cy) - 0.5) * rh * 1.9, k = Math.sqrt(Math.max(0, 1 - ((y - cy) / rh) ** 2)) * rw + 5; c.strokeStyle = `rgba(238,243,255,${0.65 + rnd(i) * 0.35})`; c.lineWidth = 1.4 + rnd(i + 7) * 2.6; c.beginPath(); c.moveTo(cx - k, y); c.quadraticCurveTo(cx, y + (rnd(i + 3) - 0.5) * 9, cx + k, y); c.stroke(); }
    }
  });
}
const wood = () => paint(512, 256, (c, w, h) => {
  const g = c.createRadialGradient(w * 0.5, h * 0.5, 10, w * 0.5, h * 0.5, w * 0.52); g.addColorStop(0, '#C9702A'); g.addColorStop(0.5, '#8A3F14'); g.addColorStop(1, '#2A1008');
  c.fillStyle = g; c.fillRect(0, 0, w, h);
  for (let i = 0; i < 70; i++) { c.strokeStyle = `rgba(${i % 3 ? '40,14,4' : '255,170,90'},${0.08 + rnd(i) * 0.16})`; c.lineWidth = 0.6 + rnd(i + 5) * 2; c.beginPath(); const y = rnd(i + 2) * h; c.moveTo(0, y); c.bezierCurveTo(w * 0.3, y + 14 * (rnd(i + 3) - 0.5), w * 0.6, y - 22 * (rnd(i + 4) - 0.5), w, y + 6); c.stroke(); }
});
const brocade = () => paint(64, 256, (c, w, h) => {
  c.fillStyle = '#0B0B10'; c.fillRect(0, 0, w, h); c.strokeStyle = c.fillStyle = '#D9A93C'; c.lineWidth = 3; c.lineCap = 'round';
  c.strokeRect(3, -5, w - 6, h + 10);
  for (let y = 0; y < h; y += 64) { c.beginPath(); c.moveTo(32, y + 6); c.bezierCurveTo(6, y + 20, 14, y + 42, 32, y + 34); c.bezierCurveTo(50, y + 26, 58, y + 46, 32, y + 58); c.stroke(); for (const s of [-1, 1]) { c.beginPath(); c.arc(32 + s * 14, y + 18, 5, 0, 5); c.stroke(); c.beginPath(); c.arc(32 + s * 15, y + 50, 2.5, 0, 7); c.fill(); } }
});

/** งอแขนขาสองท่อน คืนตำแหน่งข้อพับ */
function bend(a, b, l1, l2, pole) {
  const d = b.clone().sub(a), L = clamp(d.length(), 0.05, (l1 + l2) * 0.999); d.normalize();
  const k = (l1 * l1 + L * L - l2 * l2) / (2 * L), h = Math.sqrt(Math.max(0, l1 * l1 - k * k));
  const p = pole.clone().addScaledVector(d, -pole.dot(d)).normalize();
  return a.clone().addScaledVector(d, k).addScaledVector(p, h);
}

const SHORT = 'shorts';
export class Hero {
  constructor(cfg, { shadow = false } = {}) {
    this.root = new T.Group(); this.shadow = shadow;
    this.t = 0; this.beat = 0; this.open = 0; this.move = 'groove'; this.until = 0; this.tap = 0; this.solo = 0; this.jump = -9; this.spin = -9; this.bang = 0; this.raise = 0;
    this.hand = V(0.42, 0.9, 0.2);
    this.build(cfg);
  }
  dispose() { this.root.traverse((o) => { o.geometry?.dispose(); for (const m of [o.material].flat()) if (m) { m.map?.dispose(); m.dispose(); } }); this.root.clear(); }
  set(cfg) { this.dispose(); this.build(cfg); }

  build(cfg) {
    this.cfg = cfg; this.relief = null;
    this.body = new T.Group(); this.root.add(this.body);
    if (cfg.kind === 'image' && cfg.image) return this.buildRelief(cfg.image);
    const M = (color, roughness = 0.8, metalness = 0, x = {}) => new T.MeshStandardMaterial({ color, roughness, metalness, ...x });
    const P = (color, roughness, x = {}) => new T.MeshPhysicalMaterial({ color, roughness, ...x }), skin = bumped(P(cfg.skin, 0.55, { sheen: 0.35, sheenRoughness: 0.5, sheenColor: '#FF9A7A' }), pores(), 0.35, 5, 7); skin.color.multiplyScalar(0.8); const hair = P(cfg.hairColor, 0.46, { sheen: 0.6, sheenRoughness: 0.35, sheenColor: new T.Color(cfg.hairColor).lerp(new T.Color('#B9A9C9'), 0.35), specularIntensity: 0.7 }), top = bumped(P(cfg.topColor, 0.84, { side: T.DoubleSide, sheen: 0.1, sheenRoughness: 0.6, sheenColor: new T.Color(cfg.topColor).lerp(new T.Color('#ffffff'), 0.35) }), cfg.top === 'tee' ? knit() : weave(), 0.22, 9, 8), black = M('#0C0C11', 0.6), gold = M('#F0B436', 0.26, 1), white = M('#F4F1EA', 0.55);
    this.mat = { skin, hair, top, black, gold, white };
    const add = (p, g, m, name) => { const o = new T.Mesh(g, m); o.castShadow = o.receiveShadow = this.shadow; p.add(o); if (name) this[name] = o; return o; };
    const grp = (p, x = 0, y = 0, z = 0) => { const g = new T.Group(); g.position.set(x, y, z); p.add(g); return g; };
    const shorts = cfg.pants === SHORT && cfg.top !== 'dress', bare = cfg.top === 'dress', open = cfg.top === 'jacket', phin = cfg.hold !== 'mic';
    this.phinOn = phin;

    // ---- ลำตัว (chest หมุนรอบเอว) ----
    const hips = (this.hips = grp(this.body, 0, 0.86, 0)), chest = (this.chest = grp(hips, 0, 0.1, 0));
    const Y = 0.96, c = (r) => r.map((q) => ({ ...q, y: q.y - Y }));
    const inner = c([{ y: 0.84, rx: 0.172, rz: 0.115 }, { y: 0.98, rx: 0.16, rz: 0.108 }, { y: 1.12, rx: 0.172, rz: 0.115 }, { y: 1.26, rx: 0.192, rz: 0.118 }, { y: 1.35, rx: 0.165, rz: 0.1 }, { y: 1.385, rx: 0.088, rz: 0.076 }, { y: 1.402, rx: 0.064, rz: 0.062 }]);
    if (open) {
      add(chest, push(loft(inner, 72, 8), (x, y, z, a) => { const f = Math.cos(a) > 0 ? 1 : 0.4; return f * ((Math.sin(y * 46 + x * 30 + vnoise(x * 24, y * 16) * 5) * 0.5 + 0.5) ** 2 * 0.0046 * sm(0.2, -0.08, y) + G2(Math.abs(x), y, 0.085, 0.24, 0.07, 0.055) * 0.009); }), bumped(M('#131319', 0.93), knit(), 0.22, 10, 9));
      add(chest, at(new T.TorusGeometry(0.066, 0.0055, 8, 40), 0, 0.449, 0.001, PI / 2 + 0.06, 0, 0, 1, 0.96, 1), M('#101015', 0.9));
      const J = [[0.75, 0.226, 0.16, 0.62], [0.86, 0.213, 0.152, 0.5], [0.98, 0.196, 0.14, 0.34], [1.1, 0.202, 0.142, 0.5], [1.24, 0.222, 0.142, 0.66], [1.34, 0.2, 0.12, 0.66], [1.392, 0.108, 0.09, 0.8], [1.418, 0.074, 0.076, 0.95]];
      add(chest, push(loft(c(J.map(([y, rx, rz, g]) => ({ y, rx, rz, a: g, b: PI * 2 - g }))), 84, 9), (x, y, z, a) => { const s = Math.abs(x); return (Math.abs(Math.sin(y * 34 + s * 52 + vnoise(s * 18 + 3, y * 13) * 4.2)) ** 0.8 - 0.5) * 0.0052 * sm(0.3, 0.02, y) * (0.6 + 0.4 * vnoise(a * 2, y * 7)) + Math.sin(a * 7) * 0.004 * sm(-0.02, -0.2, y); }), top);
      // ปกสูท
      const L = [[0.99, 0.02], [1.08, 0.2], [1.2, 0.36], [1.285, 0.44], [1.3, 0.26], [1.35, 0.3], [1.405, 0.2]];
      const J2 = (y) => { let i = 0; while (i < J.length - 2 && J[i + 1][0] < y) i++; const k = clamp((y - J[i][0]) / (J[i + 1][0] - J[i][0]), 0, 1); return J[i].map((v, n) => mix(v, J[i + 1][n], k)); };
      const lap = M(cfg.topColor, 0.7, 0, { side: T.DoubleSide }); lap.color.offsetHSL(0, 0, 0.012);
      add(chest, loft([{ y: 0.425, rx: 0.1, rz: 0.088, a: 0.95, b: PI * 2 - 0.95 }, { y: 0.462, rx: 0.079, rz: 0.081, a: 0.85, b: PI * 2 - 0.85 }, { y: 0.476, rx: 0.076, rz: 0.079, a: 0.95, b: PI * 2 - 0.95 }, { y: 0.462, rx: 0.086, rz: 0.088, a: 0.85, b: PI * 2 - 0.85 }, { y: 0.428, rx: 0.114, rz: 0.1, a: 0.8, b: PI * 2 - 0.8 }], 48, 4), lap);
      for (const s of [1, -1]) add(chest, loft(c(L.map(([y, w]) => { const [, rx, rz, g] = J2(y); return { y, rx: rx + 0.007, rz: rz + 0.008, a: s > 0 ? g - 0.03 : -g - w, b: s > 0 ? g + w : -g + 0.03 }; })), 8, 2), lap);
      add(chest, merge([ball(0.011, -0.055, 0.955 - Y, 0.147), ball(0.011, -0.075, 0.87 - Y, 0.15)]), M('#2B2B33', 0.3, 0.4));
      add(chest, at(new T.BoxGeometry(0.075, 0.012, 0.012), 0.115, 1.235 - Y, 0.127, 0, 0.62, 0.06), lap);
      for (const s of [-1, 1]) add(chest, at(new T.BoxGeometry(0.1, 0.03, 0.01), s * 0.158, 0.9 - Y, 0.108, 0.04, s * 0.92, s * -0.04), lap); // ฝากระเป๋า
    } else if (cfg.top === 'suit') {
      add(chest, push(loft(inner.map((r) => ({ ...r, rx: r.rx + 0.016, rz: r.rz + 0.016 })), 72, 8), (x, y) => (Math.abs(Math.sin(y * 34 + Math.abs(x) * 50 + vnoise(x * 18, y * 13) * 4)) ** 0.8 - 0.5) * 0.0042 * sm(0.3, 0.02, y)), top);
      add(chest, loft(c([{ y: 1.12, rx: 0.19, rz: 0.139, a: -0.02, b: 0.02 }, { y: 1.27, rx: 0.21, rz: 0.142, a: -0.27, b: 0.27 }, { y: 1.36, rx: 0.17, rz: 0.121, a: -0.42, b: 0.42 }, { y: 1.415, rx: 0.085, rz: 0.088, a: -0.8, b: 0.8 }]), 10), M('#F2F1F7', 0.7, 0, { side: T.DoubleSide }));
      add(chest, merge([at(new T.CylinderGeometry(0.012, 0.024, 0.24, 4), 0, 1.255 - Y, 0.147, -0.1, PI / 4, 0, 1, 1, 0.5), ball(0.019, 0, 1.385 - Y, 0.104, 1, 0.8, 0.7)]), M('#C22744', 0.5));
      add(chest, merge([ball(0.011, 0, 1.06 - Y, 0.137), ball(0.011, 0, 0.98 - Y, 0.13)]), black);
    } else {
      add(chest, push(loft(inner.map((r) => ({ ...r, rx: r.rx + 0.014, rz: r.rz + 0.014 })), 72, 8), (x, y, z, a) => (Math.sin(y * 42 + x * 26 + vnoise(x * 22, y * 15) * 5) * 0.5 + 0.5) ** 2 * 0.005 * sm(0.24, -0.06, y)), top);
      if (bare) { add(hips, loft([{ y: 0.04, rx: 0.178, rz: 0.125 }, { y: -0.1, rx: 0.235, rz: 0.19 }, { y: -0.26, rx: 0.31, rz: 0.27 }, { y: -0.4, rx: 0.37, rz: 0.33 }], 40), top); add(hips, at(new T.TorusGeometry(0.17, 0.016, 8, 40), 0, 0.05, 0, PI / 2, 0, 0, 1, 0.72, 1), gold); }
    }
    add(chest, push(loft(c([{ y: 1.36, rx: 0.07, rz: 0.062 }, { y: 1.41, rx: 0.049, rz: 0.05 }, { y: 1.455, rx: 0.047, rz: 0.05, z: 0.0 }, { y: 1.5, rx: 0.046, rz: 0.042, z: -0.022 }]), 56, 9), (x, y, z) => (z > 0 ? G2(x, y, 0, 1.445 - Y, 0.009, 0.013) * 0.0042 + G2(Math.abs(x), y, 0.03 - (y - 0.45) * -0.22, y, 0.009, 1) * 0.0026 - G2(x, y, 0, 1.392 - Y, 0.014, 0.012) * 0.004 : 0)), skin);

    // ---- กางเกงและขา ----
    const cloth = M('#ffffff', 0.9, 0, { map: denim(cfg.pantsColor, shorts), side: T.DoubleSide, bumpMap: weave(), bumpScale: 0.6 }), plain = shorts ? M('#ffffff', 0.9, 0, { map: denim(cfg.pantsColor, false), side: T.DoubleSide, bumpMap: weave(), bumpScale: 0.6 }) : cloth;
    if (!bare) { add(hips, loft([{ y: -0.11, rx: 0.1, rz: 0.09 }, { y: -0.08, rx: 0.186, rz: 0.13 }, { y: 0.0, rx: 0.186, rz: 0.13 }, { y: 0.085, rx: 0.172, rz: 0.118 }], 32), plain); add(hips, merge([ball(0.0105, 0, 0.055, 0.125, 1, 1, 0.5), ...[-0.1, -0.05, 0.05, 0.1].map((x) => ball(0.0042, x, 0.018, Math.sqrt(1 - (x / 0.186) ** 2) * 0.13 + 0.001, 1, 1, 0.6, 8))]), gold); const w = (m, y0, dy) => tube(m.map(([x, y]) => [x, y, Math.sqrt(Math.max(0, 1 - (x / 0.187) ** 2)) * 0.1305 + 0.0012]), 0.0014, 20, 5); add(hips, merge([w([[0.012, 0.05], [0.014, -0.02], [0, -0.075]]), w([[0.055, 0.05], [0.09, 0.015], [0.15, 0.008]]), w([[-0.055, 0.05], [-0.09, 0.015], [-0.15, 0.008]])]), M('#C98B42', 0.8)); for (const x of [-0.085, 0.085]) add(hips, at(new T.BoxGeometry(0.012, 0.05, 0.006), x, 0.058, Math.sqrt(1 - (x / 0.18) ** 2) * 0.124 + 0.003, 0, x * 4), plain); }
    this.legs = [-1, 1].map((s) => {
      const thigh = grp(this.body), shin = grp(this.body), foot = grp(this.body, s * (bare ? 0.12 : 0.25), 0, 0.02);
      foot.rotation.y = s * 0.42;
      if (shorts || bare) {
        add(thigh, limb(0.39, [0.084, 0.072, 0.0485], 28), skin);
        // เข่า สันหน้าแข้ง น่องด้านหลัง ตาตุ่ม
        add(shin, push(loft([{ y: -0.045, rx: 0.02, rz: 0.02 }, { y: -0.03, rx: 0.045, rz: 0.044 }, { y: 0.0, rx: 0.05, rz: 0.051, z: 0.002 }, { y: 0.05, rx: 0.046, rz: 0.049, z: -0.002 }, { y: 0.12, rx: 0.051, rz: 0.056, z: -0.011 }, { y: 0.2, rx: 0.045, rz: 0.05, z: -0.01 }, { y: 0.29, rx: 0.033, rz: 0.036, z: -0.004 }, { y: 0.355, rx: 0.029, rz: 0.034, z: -0.001 }, { y: 0.39, rx: 0.032, rz: 0.038 }], 40, 6), (x, y, z) => (z > 0 ? G2(x, y, 0, 0.002, 0.021, 0.024) * 0.0072 - G2(Math.abs(x), y, 0.027, 0.006, 0.008, 0.02) * 0.0035 + G2(x, y, 0, 0.17, 0.008, 0.11) * 0.0026 : G2(x, y, 0, 0.12, 0.007, 0.05) * -0.002) + G2(Math.abs(x), y, 0.03, 0.365, 0.01, 0.012) * 0.0062), skin);
        if (shorts) {
          add(thigh, push(loft([{ y: -0.04, rx: 0.102, rz: 0.108 }, { y: 0.1, rx: 0.106, rz: 0.11 }, { y: 0.24, rx: 0.106, rz: 0.108 }, { y: 0.345, rx: 0.112, rz: 0.113 }], 64, 9), (x, y, z, a) => folds(-0.02, 0.2, 0.0085, 60)(x, y, z, a) + folds(0.16, 0.36, 0.0055, 48)(x, y, z, a) + Math.sin(a * 5 + 1) * 0.0042 * sm(0.2, 0.34, y)), cloth);
          const f = []; for (let i = 0; i < 190; i++) { const a = (i / 190) * PI * 2, k = 0.012 + rnd(i + s) ** 2 * 0.034; f.push(at(new T.ConeGeometry(0.0013 + rnd(i + 3) * 0.0009, k, 4), Math.sin(a) * 0.112, 0.343 + k / 2, Math.cos(a) * 0.113, (rnd(i) - 0.5) * 0.5, 0, (rnd(i + 9) - 0.5) * 0.7)); }
          add(thigh, merge(f), M('#B9CBEA', 0.95));
        }
      } else { add(thigh, push(limb(0.39, [0.1, 0.094, 0.074], 40), folds(0.2, 0.44, 0.007, 80)), cloth); add(shin, push(limb(0.36, [0.073, 0.074, 0.066, 0.064], 40), (x, y, z, a) => folds(-0.03, 0.14, 0.006, 80)(x, y, z, a) + folds(0.2, 0.4, 0.008, 70)(x, y, z, a)), cloth); }
      if (shorts) { // รองเท้าแตะสีน้ำเงิน
        const sole = (g, y, h, k) => { const sh = new T.Shape(); sh.absellipse(0, 0, 0.056 * k, 0.142 * k, 0, PI * 2); return at(new T.ExtrudeGeometry(sh, { depth: h, bevelEnabled: true, bevelSize: 0.004, bevelThickness: 0.004, bevelSegments: 2, curveSegments: 28 }), 0, y + h, 0.052, PI / 2, 0, 0); };
        add(foot, sole(0, 0.004, 0.012, 1.02), M('#1C35B5', 0.6)); add(foot, sole(0, 0.022, 0.012, 1), white);
        const toes = [], nails = [];
        for (let i = 0; i < 5; i++) { const x = i ? s * (-0.004 + (i - 1) * 0.0152) : -s * 0.0275, z = i ? 0.146 - (i - 1) ** 2 * 0.0042 : 0.142, r = i ? 0.0102 - i * 0.0006 : 0.0152, L = i ? 0.036 - i * 0.002 : 0.04; toes.push(pipe([V(x, 0.052, z - 0.016), V(x, 0.055, z + L * 0.35), V(x, 0.049, z + L * 0.75), V(x, 0.045, z + L)], (t) => r * (0.94 + 0.16 * Math.sin(t * 3.1 + 0.4)) * Math.sqrt(Math.max(0.003, 1 - Math.max(0, (t - 0.8) / 0.2) ** 2)), 14, 12)); nails.push(at(new T.SphereGeometry(r * 0.72, 12, 8), x, 0.0475 + r * 0.72, z + L * 0.8, 0.42, 0, 0, 1, 0.22, 1.05)); }
        const sole2 = push(at(loft([{ y: -0.07, rx: 0.016, rz: 0.018, z: 0.0 }, { y: -0.055, rx: 0.033, rz: 0.034, z: 0.006 }, { y: -0.02, rx: 0.036, rz: 0.04, z: 0.014 }, { y: 0.03, rx: 0.036, rz: 0.036, z: 0.012 }, { y: 0.08, rx: 0.042, rz: 0.025, z: 0.002 }, { y: 0.13, rx: 0.047, rz: 0.0165, z: -0.006 }, { y: 0.152, rx: 0.043, rz: 0.013, z: -0.008 }], 40, 6), 0, 0.058, 0, PI / 2, 0, 0, 1, 1, -1), () => 0); sole2.index.array.reverse(); sole2.computeVertexNormals();
        add(foot, merge([sole2, pipe([V(0, 0.125, -0.008), V(0, 0.098, -0.004), V(0, 0.07, 0.004)], (t) => mix(0.031, 0.036, t), 8, 20), ...toes]), skin); add(foot, merge(nails), M('#EBC3B2', 0.28));
        const v = V(-s * 0.012, 0.066, 0.146);
        add(foot, merge([-1, 1].map((q) => tube([[v.x, v.y, v.z], [q * 0.036, 0.097, 0.09], [q * 0.054, 0.066, 0.02], [q * 0.05, 0.036, -0.01]], 0.0115, 20, 8))), M('#2340D6', 0.55));
      } else { const shoe = bare ? top : white; add(foot, merge([ball(0.06, 0, 0.056, -0.01, 0.85, 0.95, 1.3), ball(0.06, 0, 0.046, 0.09, 0.88, 0.75, 1.5)]), shoe); add(foot, at(new T.CylinderGeometry(0.06, 0.06, 0.022, 28), 0, 0.012, 0.045, 0, 0, 0, 0.98, 1, 2.3), M(bare ? '#111118' : '#D8D9E4', 0.7)); }
      return { s, thigh, shin, foot };
    });

    // ---- แขน ----
    const sleeve = cfg.top === 'tee' || bare ? 'short' : 'long';
    this.arms = [-1, 1].map((s) => {
      const up = grp(chest), lo = grp(chest);
      if (sleeve === 'long') {
        add(up, push(limb(0.27, [0.07, 0.065, 0.057], 44), (x, y, z, a) => folds(0.12, 0.32, 0.0078, 88)(x, y, z, a) + folds(-0.06, 0.1, 0.004, 60)(x, y, z, a)), top); add(lo, push(limb(0.105, [0.058, 0.054], 44), folds(-0.05, 0.13, 0.0072, 100)), top);
        add(lo, merge([at(new T.TorusGeometry(0.05, 0.0135, 8, 26), 0, 0.112, 0, PI / 2), at(new T.TorusGeometry(0.05, 0.012, 8, 26), 0, 0.094, 0, PI / 2 + 0.12)]), top);
      } else { add(up, limb(0.27, [0.058, 0.052, 0.044]), skin); add(up, loft([{ y: -0.05, rx: 0.05, rz: 0.05 }, { y: 0.0, rx: 0.069, rz: 0.069 }, { y: 0.12, rx: 0.064, rz: 0.064 }], 20), top); }
      add(lo, push(loft([{ y: -0.04, rx: 0.02, rz: 0.02 }, { y: -0.02, rx: 0.042, rz: 0.041 }, { y: 0.03, rx: 0.046, rz: 0.043 }, { y: 0.09, rx: 0.044, rz: 0.04 }, { y: 0.16, rx: 0.035, rz: 0.031 }, { y: 0.215, rx: 0.029, rz: 0.0225 }, { y: 0.252, rx: 0.0275, rz: 0.0215 }, { y: 0.27, rx: 0.018, rz: 0.014 }], 32, 5), (x, y, z, a) => G2(x, y, 0.02, 0.228, 0.01, 0.01) * 0.003 + Math.max(0, Math.sin(a * 2)) * 0.0022 * G2(0, y, 0, 0.07, 1, 0.06)), skin);
      if (s > 0) { add(lo, at(new T.TorusGeometry(0.0285, 0.0085, 10, 40), 0, 0.226, 0, PI / 2, 0, 0, 1, 0.84, 1.15), bumped(M('#101014', 0.55), weave(), 0.6, 12, 2)); add(lo, at(new T.CylinderGeometry(0.019, 0.0205, 0.011, 32), 0, 0.226, -0.031, PI / 2), M('#17181D', 0.25, 0.7)); add(lo, at(new T.CylinderGeometry(0.0162, 0.0162, 0.0118, 32), 0, 0.226, -0.0314, PI / 2), M('#05060A', 0.06, 0.4)); }
      return { s, up, lo, hand: this.makeHand(s, skin) };
    });

    this.buildHead(grp, add, M);
    if (phin) this.buildPhin(grp, add, M); else this.buildMic(add, M);
    this.pose(0);
  }

  makeHand(s, mat) { // นิ้วชี้ไปทาง +y ฝ่ามือหันไปทาง +z
    const g = new T.Group(), l = [], nails = [];
    const palm = push(loft([{ y: -0.022, rx: 0.02, rz: 0.0155 }, { y: -0.008, rx: 0.026, rz: 0.018 }, { y: 0.016, rx: 0.0335, rz: 0.0185, z: 0.001 }, { y: 0.045, rx: 0.0372, rz: 0.0158 }, { y: 0.066, rx: 0.0365, rz: 0.0128 }, { y: 0.074, rx: 0.031, rz: 0.008 }], 36, 6), (x, y, z) => (z > 0 ? G2(x, y, -s * 0.021, 0.02, 0.013, 0.02) * 0.0072 + G2(x, y, s * 0.022, 0.018, 0.011, 0.022) * 0.004 - G2(x, y, 0, 0.036, 0.012, 0.016) * 0.0036 : [0, 1, 2, 3].reduce((q, i) => q + G2(x, y, (i - 1.5) * 0.0176, 0.063, 0.0056, 0.007) * 0.0042 + G2(x, y, (i - 1.5) * (0.009 + y * 0.12), 0.036, 0.0016, 0.024) * 0.0013, 0)));
    l.push(palm);
    const digit = (p, r) => { const c = pipe(p, (t) => r * (1.02 - 0.24 * t + 0.09 * Math.exp(-(((t - 0.36) / 0.055) ** 2)) + 0.07 * Math.exp(-(((t - 0.7) / 0.05) ** 2))) * Math.sqrt(Math.max(0.003, 1 - Math.max(0, (t - 0.9) / 0.1) ** 2)), 24, 14); l.push(c); const q = new T.CatmullRomCurve3(p), e = q.getPointAt(0.91), d = q.getTangentAt(0.91), o = p[0].clone().sub(p[1]).cross(p[2].clone().sub(p[1])); return [e, d, o]; };
    for (let i = 0; i < 4; i++) {
      const x = (i - 1.5) * 0.0176, k = [0.94, 1.04, 0.98, 0.78][s > 0 ? i : 3 - i], sp = (i - 1.5) * 0.0022, r = 0.0089 * (0.9 + 0.12 * k);
      const [e, d] = digit([V(x, 0.058, -0.001), V(x + sp, 0.058 + 0.036 * k, 0.008), V(x + sp * 1.5, 0.058 + 0.05 * k, 0.031 * k + 0.004), V(x + sp * 1.4, 0.058 + 0.036 * k, 0.05 * k + 0.004), V(x + sp, 0.058 + 0.022 * k, 0.057 * k + 0.003)], r);
      const n = new T.SphereGeometry(r * 0.72, 12, 8); n.scale(1, 1.25, 0.24); const Q = new T.Matrix4(), y = d.clone().normalize(), X = V(1, 0, 0), z = X.clone().cross(y).normalize(); Q.makeBasis(X, y, z).setPosition(e.clone().addScaledVector(z, r * 0.6 * (z.y > 0 || z.z > 0 ? 1 : -1))); nails.push(n.applyMatrix4(Q));
    }
    const [e, d] = digit([V(-s * 0.018, 0.006, 0.006), V(-s * 0.038, 0.024, 0.015), V(-s * 0.049, 0.046, 0.027), V(-s * 0.05, 0.062, 0.038)], 0.0112); { const n = new T.SphereGeometry(0.0078, 12, 8); n.scale(1, 1.3, 0.26); const y = d.clone().normalize(), z = V(-s * 0.72, 0.1, -0.68).addScaledVector(y, -V(-s * 0.72, 0.1, -0.68).dot(y)).normalize(), X = y.clone().cross(z); nails.push(n.applyMatrix4(new T.Matrix4().makeBasis(X, y, z).setPosition(e.clone().addScaledVector(z, 0.0062)))); }
    for (const [q, m] of [[l, mat], [nails, new T.MeshStandardMaterial({ color: new T.Color(this.cfg.skin).lerp(new T.Color('#F3B9AE'), 0.55), roughness: 0.25 })]]) { const o = new T.Mesh(merge(q), m); o.castShadow = this.shadow; g.add(o); }
    return g;
  }

  buildHead(grp, add, M) {
    const P2 = (o) => new T.MeshPhysicalMaterial(o), { cfg } = this, { skin, hair } = this.mat, head = (this.head = grp(this.chest, 0, 0.5, 0.012));
    const H = grp(head, 0, 0.1, 0.004); H.scale.setScalar(0.8); // สัดส่วนราว 6.5 หัว
    // กะโหลกและใบหน้า: ผิวเดียวต่อเนื่อง ความละเอียดสูงด้านหน้า เจาะช่องตาและปาก
    const U = 190, W = 170, pos = [], uv = [], idx = [], F = [];
    for (let j = 0; j <= W; j++) for (let i = 0; i <= U; i++) {
      const u = (i / U) * 2 - 1, a = PI * (0.42 * u + 0.58 * u * u * u), v = j / W, b = PI * (v + 0.045 * Math.sin(v * PI * 2)) - PI / 2; // a=0 ด้านหน้า
      const sy = Math.sin(b), cb = Math.cos(b), sx = Math.sin(a) * cb, sz = Math.cos(a) * cb, d = Math.max(0, -sy);
      const jaw = 1 - 0.25 * d ** 2 - 0.04 * Math.max(0, sy) ** 2 - 0.05 * Math.exp(-(((sy - 0.42) / 0.3) ** 2)) * Math.abs(sx) ** 2;
      let x = sx * 0.1125 * jaw + Math.sign(sx) * Math.abs(sx) ** 4 * Math.exp(-(((sy + 0.5) / 0.2) ** 2)) * 0.0065, y = sy * (sy < 0 ? 0.148 : 0.151), z = sz * (sz > 0 ? 0.124 - 0.008 * d : 0.143 * (1 - 0.3 * d)) + d * d * 0.01;
      const f = sm(0.0, 0.075, z); z += relief(x, y) * f; // แก้มและหน้าผากแบนลงเล็กน้อยแบบหน้าคน
      z -= f * (Math.max(0, Math.abs(x) - 0.07) ** 2) * 1.6; F.push([x, y, f]); pos.push(x, y, z); uv.push(x / 0.34 + 0.5, y / 0.34 + 0.5);
    }
    const inEye = (x, y) => { const q = (Math.abs(x) - EYE.x) / 0.0218; if (Math.abs(q) >= 1) return false; const w = 1 - q * q, dy = y - EYE.y - q * 0.0014; return dy < 0.0071 * w ** 0.7 && dy > -0.0054 * w ** 0.8; }, inMouth = (x, y) => Math.abs(x) < 0.0225 && Math.abs(y + 0.0838) < 0.0013;
    const hole = (n) => { const c = n.reduce((o, k) => [o[0] + F[k][0] / 3, o[1] + F[k][1] / 3, Math.min(o[2], F[k][2])], [0, 0, 1]); return c[2] > 0.5 && (inEye(c[0], c[1]) || inMouth(c[0], c[1])); };
    for (let j = 0; j < W; j++) for (let i = 0; i < U; i++) { const a = j * (U + 1) + i, b = a + 1, c = a + U + 1, d = c + 1; for (const t of [[a, b, c], [b, d, c]]) if (!hole(t)) idx.push(...t); }
    const sk = new T.BufferGeometry(); sk.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); sk.setAttribute('uv', new T.Float32BufferAttribute(uv, 2)); sk.setAttribute('uv1', new T.Float32BufferAttribute(Array.from({ length: (U + 1) * (W + 1) * 2 }, (_, i) => (i % 2 ? ((i >> 1) / (U + 1) | 0) / W : ((i >> 1) % (U + 1)) / U)), 2)); sk.setIndex(idx); sk.computeVertexNormals();
    { const n = sk.attributes.normal; for (let j = 0; j <= W; j++) { const a = j * (U + 1), b = a + U, v = V(n.getX(a) + n.getX(b), n.getY(a) + n.getY(b), n.getZ(a) + n.getZ(b)).normalize(); n.setXYZ(a, v.x, v.y, v.z); n.setXYZ(b, v.x, v.y, v.z); } }
    // ท่าอ้าปาก: กรามล่างเลื่อนลงและถอยหลัง
    const mo = new Float32Array(pos.length); F.forEach(([x, y, f], i) => { if (f < 0.05) return; const lo = sm(-0.0836, -0.0842, y), k = Math.exp(-((x / 0.05) ** 2)) * f; mo[i * 3 + 1] = lo ? -0.0235 * lo * mix(k, f, sm(-0.09, -0.135, y)) * (1 - 0.15 * sm(-0.1, -0.148, y)) : 0.0042 * Math.exp(-((x / 0.022) ** 2)) * G2(0, y, 0, -0.079, 1, 0.009) * f; mo[i * 3 + 2] = lo * -0.0055 * f; mo[i * 3] = -Math.sign(x) * 0.0035 * G2(Math.abs(x), y, 0.026, -0.084, 0.012, 0.012) * f; });
    sk.morphAttributes.position = [new T.Float32BufferAttribute(mo, 3)]; sk.morphTargetsRelative = true;
    const face = skin.clone(); face.color.set('#ffffff').multiplyScalar(0.84); face.map = faceMap(cfg.skin); face.bumpMap = pores().clone(); face.bumpMap.channel = 1; face.bumpMap.repeat.set(9, 7); face.bumpMap.needsUpdate = true; face.bumpScale = 0.3; face.roughness = 0.48;
    this.face = add(H, sk, face); this.face.morphTargetInfluences = [0];
    // หู: ใบหู ขอบม้วน แอ่ง และติ่ง
    add(H, merge([-1, 1].flatMap((s) => [at(new T.SphereGeometry(0.021, 20, 16), s * 0.127, -0.012, -0.006, 0, s * 0.5, s * -0.1, 0.32, 1.25, 0.82), pipe([V(s * 0.124, -0.018, 0.013), V(s * 0.131, 0.004, 0.013), V(s * 0.138, 0.02, 0.0), V(s * 0.142, 0.012, -0.018), V(s * 0.139, -0.012, -0.021), V(s * 0.131, -0.031, -0.009), V(s * 0.124, -0.036, 0.004)], (t) => 0.0046 + 0.0022 * Math.sin(t * PI) + (t > 0.85 ? 0.0022 : 0), 30, 8), pipe([V(s * 0.131, 0.007, 0.003), V(s * 0.136, 0.002, -0.009), V(s * 0.133, -0.018, -0.009), V(s * 0.128, -0.023, 0.003)], () => 0.0034, 16, 7), at(new T.SphereGeometry(0.0062, 10, 8), s * 0.1255, -0.013, 0.013, 0, 0, 0, 0.7, 1, 0.8)])).scale(0.905, 1, 1), skin);
    // ลูกตาจริงหลังช่องตา + ขอบตา ขนตา เปลือกตา
    const eye = (this.eyes = grp(H)); this.lids = grp(H); const e = (g) => merge([-1, 1].map((s) => g(s))), rE = 0.0212;
    const zAt = (x, y) => { const b = Math.max(0.2, 1 - (x / 0.1125) ** 2 - (y / 0.15) ** 2) ** 0.5 * 0.124 + relief(x, y) - (Math.max(0, Math.abs(x) - 0.07) ** 2) * 1.6; return b; };
    const zE = zAt(EYE.x, EYE.y) + 0.0026 - rE;
    const eb = P2({ map: irisMap(), roughness: 0.08, clearcoat: 1, clearcoatRoughness: 0.03 }); this.balls = [-1, 1].map((s) => { const g = grp(eye, s * EYE.x, EYE.y + 0.0008, zE); add(g, at(new T.SphereGeometry(rE, 36, 28), 0, 0, 0, 0, 0, 0), eb); return g; });
    const rim = (s, up, o = 0, dz = 0, n = 13) => Array.from({ length: n }, (_, i) => { const q = (i / (n - 1)) * 2 - 1, w = Math.max(0, 1 - q * q), x = s * (EYE.x + q * 0.0222), y = EYE.y + q * 0.0014 + (up ? 0.0071 * w ** 0.7 + o * w ** 0.4 : -0.0054 * w ** 0.8 - o); return V(x, y, Math.max(zAt(x, y), zE + Math.sqrt(Math.max(0, rE * rE - (q * 0.0222) ** 2 - (y - EYE.y) ** 2)) + 0.0006) + dz); });
    add(H, merge([-1, 1].flatMap((s) => [pipe(rim(s, true, 0.0014, -0.0006), (t) => 0.0021 * (0.35 + 0.65 * Math.sin(t * PI)), 30, 8), pipe(rim(s, false, 0.0008, -0.0008), (t) => 0.0016 * (0.35 + 0.65 * Math.sin(t * PI)), 30, 8), ball(0.002, s * (EYE.x - 0.0212), EYE.y - 0.0008, zAt(s * (EYE.x - 0.0212), EYE.y) - 0.0004, 1, 0.8, 0.7, 10)])), skin);
    add(eye, merge([-1, 1].flatMap((s) => { const r = rim(s, true, -0.0002, 0.0011, 23); return [pipe(r, (t) => 0.00095 * (0.4 + 0.8 * Math.sin(t * PI * 0.9 + 0.2)), 34, 6), ...r.slice(2, 22).map((p, i) => lock(p, p.clone().add(V(s * (i - 8) * 0.00018, 0.0012, 0.0042)), p.clone().add(V(s * (i - 8) * 0.00036, 0.0046, 0.0058)), 0.00052, 1, 4, 4))]; })), M('#0B0607', 0.7));
    add(this.lids, e((s) => at(new T.SphereGeometry(rE + 0.0011, 26, 20), s * EYE.x, EYE.y + 0.0008, zE)), skin); add(this.lids, merge([-1, 1].flatMap((s) => { const r = rim(s, false, -0.0012, 0.0014, 19); return [pipe(r, () => 0.0009, 26, 6), ...r.slice(2, 17).map((p, i) => lock(p, p.clone().add(V(0, -0.001, 0.003)), p.clone().add(V(s * (i - 7) * 0.0002, -0.0034, 0.0044)), 0.0005, 1, 4, 4))]; })), M('#0B0607', 0.7));
    // คิ้วเป็นเส้นขนทีละเส้น
    const bh = []; for (const s of [-1, 1]) for (let i = 0; i < 95; i++) { const q = rnd(i + 200), t = (i % 24) / 23, th = (1 - t * 0.62) * 0.0052, x = s * mix(0.0195, 0.0735, t + (q - 0.5) * 0.04), y = 0.0325 + Math.sin(Math.min(1, t * 1.35) * PI * 0.5) * 0.0095 - Math.max(0, t - 0.68) * 0.026 + (rnd(i + 300) - 0.5) * th * 1.5, z = zAt(x, y) + 0.0002, an = mix(0.85, 0.1, Math.min(1, t * 1.6)) + (q - 0.5) * 0.4, L = 0.0088 + q * 0.004, X = x + s * Math.cos(an) * L, Yy = y + Math.sin(an) * L * 0.75 - t * 0.003; bh.push(lock(V(x, y, z), V((x + X) / 2, (y + Yy) / 2, zAt((x + X) / 2, (y + Yy) / 2) + 0.0014), V(X, Yy, zAt(X, Yy) + 0.0004), 0.00072, 0.8, 4, 4)); }
    this.brows = add(grp(H), merge(bh), M(cfg.hairColor === '#D9B36A' ? '#8C5A2E' : cfg.hairColor, 0.75));
    // ในปาก: โพรงมืด ลิ้น ฟันเรียงซี่
    this.mouth = add(H, at(new T.SphereGeometry(0.03, 24, 16), 0, 0, 0, 0, 0, 0, 0.95, 0.85, 1), M('#2A070C', 0.8, 0, { side: T.BackSide })); this.mouth.position.set(0, -0.092, 0.064);
    this.tongue = add(H, at(new T.SphereGeometry(0.016, 18, 12), 0, 0, 0, 0, 0, 0, 1, 0.42, 1.1), M('#B4545A', 0.35)); this.tongue.position.set(0, -0.103, 0.079);
    this.teeth = add(H, merge(Array.from({ length: 8 }, (_, i) => { const x = (i - 3.5) * 0.0053; return at(new T.BoxGeometry(0.0049, i > 2 && i < 5 ? 0.0082 : 0.007, 0.003, 2, 2, 1), x, 0, -x * x * 14, 0, x * -14); })), M('#F3EEE4', 0.18)); this.teeth.position.set(0, -0.0808, 0.0935);

    // แว่น
    if (cfg.glasses) {
      const fr = (s) => { const pts = []; for (let i = 0; i < 28; i++) { const a = (i / 28) * PI * 2, k = 0.55, u = Math.sign(Math.cos(a)) * Math.abs(Math.cos(a)) ** k, v = Math.sign(Math.sin(a)) * Math.abs(Math.sin(a)) ** k; const x = s * 0.0485 + u * 0.0365; pts.push([x, 0.0045 + v * 0.0228, 0.1395 - Math.abs(x) ** 2 * 3.1]); } return tube(pts, 0.0023, 70, 8, true); };
      add(H, merge([fr(-1), fr(1), tube([[-0.013, 0.0115, 0.139], [0, 0.0155, 0.1425], [0.013, 0.0115, 0.139]], 0.0021, 12, 8), ...[-1, 1].map((s) => ball(0.0052, s * 0.0125, -0.0035, 0.1335, 0.5, 1.1, 0.7, 10)), ...[-1, 1].flatMap((s) => [tube([[s * 0.0845, 0.014, 0.118], [s * 0.111, 0.0145, 0.082], [s * 0.1235, 0.0125, 0.02], [s * 0.1245, 0.009, -0.012]], 0.0023, 24, 8), ball(0.0034, s * 0.0855, 0.014, 0.1175, 1, 1.4, 1, 8)])]), M('#0A0A0E', 0.25, 0.3));
      add(H, merge([-1, 1].map((s) => at(new T.PlaneGeometry(0.072, 0.044), s * 0.0485, 0.0045, 0.1325, 0, s * 0.29, 0))), new T.MeshStandardMaterial({ color: '#BFD8FF', transparent: true, opacity: 0.07, roughness: 0.03, metalness: 0.6, depthWrite: false }));
    }
    this.buildHair(H, add, hair, M);
  }

  buildHair(H, add, mat, M) {
    const k = this.cfg.hair, L = [], sc = (a, b, r = 1) => V(Math.sin(a) * Math.cos(b) * 0.129 * r, Math.sin(b) * 0.163 * r + 0.004, Math.cos(a) * Math.cos(b) * (Math.cos(a) > 0 ? 0.138 : 0.152) * r); // a รอบหัว (0 หน้า), b เงย
    const cap = new T.SphereGeometry(1, 80, 56), p = cap.attributes.position, keep = [];
    for (let i = 0; i < p.count; i++) p.setXYZ(i, p.getX(i) * 0.1245, p.getY(i) * 0.16 + 0.004, p.getZ(i) * (p.getZ(i) > 0 ? 0.132 : 0.1495));
    const ok = (i) => { const y = p.getY(i), z = p.getZ(i); return z > 0.06 ? y > 0.112 : z > 0.0 ? y > mix(0.012, 0.112, z / 0.06) : y > mix(-0.095, 0.012, clamp((z + 0.1) / 0.1, 0, 1)); };
    const ix = cap.index.array; for (let i = 0; i < ix.length; i += 3) if (ok(ix[i]) && ok(ix[i + 1]) && ok(ix[i + 2])) keep.push(ix[i], ix[i + 1], ix[i + 2]);
    cap.setIndex(keep); cap.computeVertexNormals(); L.push(cap);
    let hs = 0; const strand = (a, b, da, b2, r, lift = 1.13, tip = 1.07) => { for (let q = 0; q < 9; q++) { const h = ++hs * 1.37, w = (k_) => (rnd(h + k_) - 0.5); const a_ = a + w(1) * 0.2, B2 = b2 + w(4) * 0.13, l_ = lift + w(5) * 0.07 - (q > 3 ? 0.05 : 0); one(a_, b + w(2) * 0.12, da + w(3) * 0.16, B2, r * (0.19 + rnd(h + 6) * 0.13), l_, tip + w(7) * 0.045); } }, one = (a, b, da, b2, r, lift, tip) => L.push(lock(sc(a, b, 1.0), sc(a + da * 0.5, mix(b, b2, 0.45), lift), sc(a + da, b2, tip), r, 0.5, 7, 4));
    if (k === 'cap') {
      const c = M(this.cfg.topColor === '#17181F' ? '#C9304C' : this.cfg.topColor, 0.8);
      const s = new T.SphereGeometry(1, 40, 16, 0, PI * 2, 0, PI * 0.5); add(H, at(s, 0, 0.045, -0.004, 0, 0, 0, 0.152, 0.142, 0.162), c);
      const v = new T.CylinderGeometry(0.128, 0.132, 0.01, 40, 1, false, -PI * 0.42, PI * 0.84); add(H, at(v, 0, 0.052, 0.07, 0.16, 0, 0, 1.02, 1, 1.25), c); add(H, ball(0.012, 0, 0.187, -0.004), c);
      for (let i = 0; i < 16; i++) strand(PI * 0.55 + (i / 15) * PI * 0.9, 0.2, 0.06, -0.55, 0.026);
    } else if (k === 'spike') {
      for (let i = 0; i < 74; i++) { const a = rnd(i) * PI * 2, b = 0.42 + rnd(i + 0.5) * 1.12, f = Math.cos(a) > 0.3; if (f && b < 0.62) continue; const s = sc(a, b, 0.98), e = sc(a, Math.min(1.5, b + 0.15), 1.42 + rnd(i + 2) * 0.16); L.push(lock(s, sc(a, b, 1.2), e.setY(e.y + 0.016), 0.03, 0.8)); }
      for (let i = 0; i < 26; i++) strand(PI * 0.42 + (i / 25) * PI * 1.16, 0.4, 0.05, -0.45 + 0.35 * Math.abs(Math.cos(PI * 0.42 + (i / 25) * PI * 1.16)), 0.024, 1.06, 1.02);
    } else {
      // กลางกระหม่อมไล่ลงรอบหัว
      for (let i = 0; i < 46; i++) { const a = PI * 0.36 + (i / 45) * PI * 1.28, back = -Math.cos(a); strand(a, 0.95 + rnd(i) * 0.4, (rnd(i + 1) - 0.5) * 0.3, back > 0.35 ? -0.62 + rnd(i + 2) * 0.16 : -0.05 + rnd(i + 2) * 0.16, 0.032, 1.14); }
      for (let i = 0; i < 34; i++) strand(rnd(i + 40) * PI * 2, 1.25 + rnd(i + 41) * 0.25, (rnd(i + 42) - 0.5) * 1.1, 0.5 + rnd(i + 43) * 0.3, 0.034, 1.16, 1.09);
      // หน้าม้า: สั้น = ปัดหนาเหนือคิ้ว, ปัดข้าง = เปิดหน้าผาก
      const side = k === 'side', n = 32;
      for (let i = 0; i < n; i++) { const q = i / (n - 1), a = mix(-1.2, 1.3, q); const part = side ? 0.42 : 9; const dir = a > part ? 0.35 : -0.42; strand(a * 0.72 + 0.12, 1.12 + rnd(i + 60) * 0.22, dir + (rnd(i + 61) - 0.5) * 0.22, (side ? 0.62 - 0.32 * Math.abs(a - part) : 0.27 + 0.12 * rnd(i + 62)) - Math.max(0, (a > 0 ? a * 0.45 : -a) - 0.7) * 0.6, 0.031, 1.22, 1.075); }
      for (let i = 0; i < 12; i++) { const a = 0.72 + (i / 11) * 0.65; strand(a, 1.0 + rnd(i + 80) * 0.25, 0.12 + rnd(i + 81) * 0.1, mix(0.46, 0.02, (i / 11) ** 1.3), 0.031, 1.17, 1.07); } // ขมับขวา
      if (k === 'long') for (let i = 0; i < 44; i++) { const a = PI * 0.4 + (i / 43) * PI * 1.2, s = sc(a, 0.25, 1.02), o = sc(a, -0.2, 1.24), e = V(Math.sin(a) * 0.155, -0.36 - rnd(i) * 0.07, Math.cos(a) * 0.125 - 0.035); L.push(lock(s, o.setY(-0.12), e, 0.034, 0.6, 9)); }
      if (k === 'bun') { L.push(ball(0.062, 0, 0.19, -0.05, 1, 0.86, 1)); for (let i = 0; i < 12; i++) { const a = (i / 12) * PI * 2; L.push(lock(V(Math.sin(a) * 0.05, 0.17, -0.05 + Math.cos(a) * 0.05), V(Math.sin(a + 0.8) * 0.082, 0.205, -0.05 + Math.cos(a + 0.8) * 0.08), V(Math.sin(a + 1.8) * 0.03, 0.243, -0.05 + Math.cos(a + 1.8) * 0.03), 0.019)); } }
    }
    add(H, merge(L), mat);
  }

  buildPhin(grp, add, M) {
    const { gold, white, black } = this.mat, P = (this.phin = grp(this.chest, -0.06, -0.015, 0.215)); // แกน x = คอพิณ, z = หน้าพิณ
    const s = new T.Shape(); s.moveTo(-0.215, 0); s.bezierCurveTo(-0.215, 0.13, -0.09, 0.14, 0.0, 0.115); s.bezierCurveTo(0.07, 0.092, 0.13, 0.05, 0.19, 0.02); s.lineTo(0.19, -0.02); s.bezierCurveTo(0.13, -0.05, 0.07, -0.092, 0, -0.115); s.bezierCurveTo(-0.09, -0.14, -0.215, -0.13, -0.215, 0);
    const w = wood(); w.wrapS = w.wrapT = T.RepeatWrapping; w.repeat.set(2.3, 3.6); w.offset.set(0.5, 0.5);
    add(P, at(new T.ExtrudeGeometry(s, { depth: 0.03, bevelEnabled: true, bevelSize: 0.014, bevelThickness: 0.013, bevelSegments: 5, curveSegments: 22 }), 0, 0, -0.03), M('#ffffff', 0.24, 0.08, { map: w }));
    const dark = M('#3A170C', 0.38);
    add(P, merge([at(new T.BoxGeometry(0.43, 0.034, 0.022), 0.325, 0, 0.004), at(limb(0.42, [0.018, 0.0165], 14), 0.13, 0, -0.008, 0, 0, -PI / 2)]), dark);
    const hs = new T.Shape(); hs.moveTo(0, 0.017); hs.bezierCurveTo(0.03, 0.05, 0.11, 0.038, 0.17, 0.028); hs.lineTo(0.17, 0.0); hs.bezierCurveTo(0.1, -0.012, 0.04, -0.035, 0, -0.017);
    add(P, at(new T.ExtrudeGeometry(hs, { depth: 0.018, bevelEnabled: true, bevelSize: 0.005, bevelThickness: 0.005, bevelSegments: 3 }), 0.53, 0, -0.012), dark);
    const fr = []; for (let i = 0; i < 12; i++) fr.push(at(new T.BoxGeometry(0.0036, 0.035, 0.004), 0.15 + 0.39 * (1 - 0.93 ** (i * 1.35)) / (1 - 0.93 ** (12 * 1.35)), 0, 0.0165));
    const st = []; for (const y of [-0.009, 0, 0.009]) st.push(at(new T.CylinderGeometry(0.0009, 0.0009, 0.69, 5), 0.2, y, 0.0225, 0, 0, PI / 2));
    add(P, merge([...fr, ...st]), M('#E9E2C9', 0.25, 0.9));
    const pegs = []; for (let i = 0; i < 4; i++) { const x = 0.57 + (i >> 1) * 0.055, q = i % 2 ? 1 : -1; pegs.push(at(new T.CylinderGeometry(0.0045, 0.0045, 0.04, 8), x, 0.012 + q * 0.042, 0, 0, 0, 0), at(new T.SphereGeometry(0.0145, 12, 10), x, 0.012 + q * 0.068, 0, 0, 0, 0, 1.15, 0.75, 0.5)); }
    pegs.push(at(new T.BoxGeometry(0.018, 0.07, 0.01), -0.135, 0, 0.018), at(new T.CylinderGeometry(0.0155, 0.017, 0.016, 20), -0.045, -0.086, 0.021, PI / 2), at(new T.CylinderGeometry(0.0155, 0.017, 0.016, 20), 0.006, -0.077, 0.021, PI / 2));
    for (let i = 0; i < 7; i++) pegs.push(lock(V(-0.175, -0.01 + (i - 3) * 0.002, 0.0145), V(-0.17 - i * 0.002, (i - 3) * 0.018, 0.018), V(-0.158 + Math.abs(i - 3) * 0.006, (i - 3) * 0.023, 0.0145), 0.005, 0.5, 5, 5));
    add(P, merge(pegs), gold);
    add(P, merge([at(new T.BoxGeometry(0.062, 0.082, 0.014), 0.045, 0, 0.0165), at(new T.CylinderGeometry(0.014, 0.014, 0.02, 16), -0.095, -0.075, 0.02, PI / 2)]), black);
    add(P, merge([0, 1, 2, 3, 4, 5].map((i) => ball(0.0038, 0.032 + (i % 2) * 0.026, (Math.floor(i / 2) - 1) * 0.02, 0.0245, 1, 1, 0.5, 8))), M('#D8D8E0', 0.2, 1));
    // หัวพญานาคทอง: ลำตัวโค้งขึ้น เกล็ดและเปลวกนก
    const N = grp(P, 0.7, 0.014, 0); N.rotation.z = -0.5;
    const c = new T.CatmullRomCurve3([[0, 0, 0], [0.05, 0.02, 0], [0.09, 0.075, 0], [0.088, 0.14, 0], [0.05, 0.185, 0], [0.034, 0.225, 0], [0.056, 0.27, 0], [0.05, 0.33, 0]].map((q) => V(...q)));
    const G = []; G.push(pipe(Array.from({ length: 24 }, (_, i) => c.getPoint(i / 23)), (t) => (0.029 * (1 - t) ** 0.7 + 0.0015), 90, 14));
    for (let i = 0; i < 9; i++) { const t = 0.03 + i * 0.1, q = c.getPoint(t), d = c.getTangent(t), n = V(d.y, -d.x, 0), r = 0.029 * (1 - t) ** 0.7; for (const o of [1, -1]) { if (o < 0 && i % 2 === 0) continue; const a = q.clone().addScaledVector(n, o * r * 0.35), k = (o > 0 ? 0.066 : 0.036) * (1 - t * 0.45); G.push(lock(a, a.clone().addScaledVector(n, o * k * 0.85).addScaledVector(d, k * 0.1), a.clone().addScaledVector(n, o * k * 0.42).addScaledVector(d, k * 1.25), 0.021 * (1 - t * 0.5), 0.36, 10, 8)); } }
    add(N, merge(G), M('#F5B53A', 0.24, 1, { emissive: '#5A2F00', emissiveIntensity: 0.18 }));
    // พวงมาลัย แกว่งได้
    const m = (this.garland = grp(P, 0.715, 0.0, 0.004)), wb = [], rb = [];
    for (let i = 0; i < 11; i++) for (let j = 0; j < 5; j++) { const a = (j / 5) * PI * 2 + i * 0.6; wb.push(ball(0.0098, Math.sin(a) * 0.0135, -0.024 - i * 0.0128, Math.cos(a) * 0.0135, 1, 1.2, 1, 7)); }
    for (let i = 0; i < 2; i++) for (let j = 0; j < 6; j++) { const a = (j / 6) * PI * 2 + i; rb.push(ball(0.0118, Math.sin(a) * 0.0175, -0.176 - i * 0.026, Math.cos(a) * 0.0175, 1, 1, 1, 7)); }
    for (let j = 0; j < 4; j++) { const a = (j / 4) * PI * 2; for (let i = 0; i < 2; i++) wb.push(ball(0.0095, Math.sin(a) * 0.0125, -0.226 - i * 0.022, Math.cos(a) * 0.0125, 1, 1.5, 1, 7)); }
    add(m, merge(wb), M('#FFFDF2', 0.6)); add(m, merge(rb), M('#D8142F', 0.5));
    // มือเกาะกับพิณ แล้วแขนตามไป
    this.pick = grp(P, -0.035, 0.022, 0.062); this.pick.rotation.set(0.35, -0.5, -1.25); this.pick.rotation.order = 'ZYX';
    this.fret = grp(P, 0.4, -0.062, -0.012); this.fret.rotation.set(0.1, 0, 0.12);
    const [r, l] = this.arms; this.pick.add(r.hand); r.hand.rotation.set(0, PI, 0); this.fret.add(l.hand); l.hand.scale.setScalar(1.05);
    // สายสะพายลายทอง
    const b = brocade(); b.wrapS = b.wrapT = T.RepeatWrapping; b.repeat.set(1, 3);
    const R = new T.CatmullRomCurve3([[0.05, 0.02, -0.15], [0.1, 0.3, -0.155], [0.128, 0.418, -0.06], [0.126, 0.43, 0.03], [0.118, 0.36, 0.128], [0.106, 0.24, 0.17], [0.1, 0.12, 0.19], [0.1, 0.06, 0.2]].map((q) => V(...q))), pos = [], uv = [], ix = [];
    for (let i = 0; i <= 40; i++) { const q = R.getPoint(i / 40); for (const o of [-1, 1]) { pos.push(q.x + o * 0.0255, q.y + (q.z > 0.05 ? -o * 0.003 : 0), q.z - (o > 0 ? 0.014 : 0)); uv.push(o > 0 ? 1 : 0, i / 40); } if (i < 40) { const a = i * 2; ix.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); } }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2)); g.setIndex(ix); g.computeVertexNormals();
    add(this.chest, g, M('#ffffff', 0.55, 0.15, { map: b, side: T.DoubleSide }));
    this.cable = add(this.body, tube([[-0.24, 0.86, 0.2], [-0.33, 0.6, 0.16], [-0.38, 0.25, 0.1], [-0.36, 0.012, 0.05], [-0.2, 0.008, -0.2], [-0.1, 0.008, -0.6]], 0.0065, 50, 6), black);
  }

  buildMic(add, M) {
    const [r, l] = this.arms, m = (this.mic = new T.Group());
    add(m, limb(0.15, [0.0125, 0.017], 14), M('#16171F', 0.35, 0.6)); add(m, ball(0.031, 0, 0.18, 0, 1, 1.05, 1), M('#C9CBDA', 0.35, 0.9)); add(m, at(new T.TorusGeometry(0.0305, 0.003, 6, 24), 0, 0.177, 0, PI / 2), M('#5C5F78', 0.3, 1));
    this.chest.add(r.hand, l.hand, m);
  }

  /** รูปของผู้ใช้ → ภาพนูน: ความหนาคำนวณจากระยะถึงขอบตัวละคร */
  buildRelief(src) {
    const holder = (this.relief = new T.Group()); this.body.add(holder);
    const img = new Image();
    img.onload = () => {
      if (this.relief !== holder) return;
      const gh = 230, gw = Math.max(12, Math.round((gh * img.naturalWidth) / img.naturalHeight)), c = document.createElement('canvas'); c.width = gw; c.height = gh;
      const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(img, 0, 0, gw, gh);
      const d = x.getImageData(0, 0, gw, gh).data, D = new Float32Array(gw * gh), a = (i, j) => (i < 0 || j < 0 || i >= gw || j >= gh ? 0 : d[(j * gw + i) * 4 + 3]);
      for (let j = 0; j < gh; j++) for (let i = 0; i < gw; i++) D[j * gw + i] = a(i, j) > 100 ? 99 : 0;
      const g = (i, j) => (i < 0 || j < 0 || i >= gw || j >= gh ? 0 : D[j * gw + i]);
      for (let j = 0; j < gh; j++) for (let i = 0; i < gw; i++) if (D[j * gw + i]) D[j * gw + i] = Math.min(D[j * gw + i], g(i - 1, j) + 1, g(i, j - 1) + 1, g(i - 1, j - 1) + 1.4, g(i + 1, j - 1) + 1.4);
      for (let j = gh - 1; j >= 0; j--) for (let i = gw - 1; i >= 0; i--) if (D[j * gw + i]) D[j * gw + i] = Math.min(D[j * gw + i], g(i + 1, j) + 1, g(i, j + 1) + 1, g(i + 1, j + 1) + 1.4, g(i - 1, j + 1) + 1.4);
      let z = D.map((v) => Math.sqrt(Math.max(0, 1 - (1 - Math.min(1, v / 26)) ** 2)) * 0.12);
      for (let k = 0; k < 9; k++) z = z.map((v, n) => { const i = n % gw, j = (n / gw) | 0; if (!D[n]) return 0; let s = v * 2, w = 2; for (const [p, q] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (i + p >= 0 && i + p < gw && j + q >= 0 && j + q < gh) { s += z[(j + q) * gw + i + p]; w++; } return s / w; });
      const h = 1.8, w = (h * img.naturalWidth) / img.naturalHeight, tex = new T.CanvasTexture(img); tex.colorSpace = T.SRGBColorSpace; tex.anisotropy = 8;
      const geo = (s) => { const q = new T.PlaneGeometry(w, h, gw - 1, gh - 1), p = q.attributes.position; for (let n = 0; n < p.count; n++) p.setZ(n, z[n] * s); q.translate(0, h / 2, 0); q.computeVertexNormals(); return q; };
      const fine = document.createElement('canvas'), fw = (fine.width = Math.min(768, img.naturalWidth)), fh = (fine.height = Math.round((fw * img.naturalHeight) / img.naturalWidth)), fx = fine.getContext('2d'); fx.fillStyle = '#777'; fx.fillRect(0, 0, fw, fh); fx.filter = 'grayscale(1)'; fx.drawImage(img, 0, 0, fw, fh); const bump = new T.CanvasTexture(fine);
      this.bendU = { value: new T.Vector4() }; // x โยกตัว, y หันหัว, z พยักหน้า
      const flex = (m) => { m.onBeforeCompile = (sh) => { sh.uniforms.bend = this.bendU; sh.vertexShader = 'uniform vec4 bend;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
        float yy = position.y / 1.8; transformed.x += bend.x * yy * yy * .9 + sin(yy * 3.1) * bend.x * .35; float hd = smoothstep(.835, .9, yy); vec3 pv = vec3(${(this.neck ?? 0).toFixed(4)}, 1.53, 0.); vec3 q = transformed - pv; float c1 = cos(bend.y * hd), s1 = sin(bend.y * hd), c2 = cos(bend.z * hd), s2 = sin(bend.z * hd); q = vec3(c1 * q.x + s1 * q.z, q.y, -s1 * q.x + c1 * q.z); q = vec3(q.x, c2 * q.y - s2 * q.z, s2 * q.y + c2 * q.z); transformed = q + pv;`); }; return m; };
      { let sx = 0, n = 0; for (let j = 0; j < gh * 0.13; j++) for (let i = 0; i < gw; i++) if (D[j * gw + i]) { sx += i; n++; } this.neck = n ? ((sx / n) / gw - 0.5) * w : 0; }
      const mat = flex(new T.MeshStandardMaterial({ map: tex, bumpMap: bump, bumpScale: 1.6, alphaTest: 0.5, alphaToCoverage: true, roughness: 0.68, emissive: '#ffffff', emissiveMap: tex, emissiveIntensity: 0.2 }));
      const front = new T.Mesh(geo(1), mat), back = new T.Mesh(geo(-0.7), flex(new T.MeshStandardMaterial({ map: tex, alphaTest: 0.5, roughness: 0.9, color: '#55556a', side: T.BackSide }))); front.castShadow = this.shadow;
      holder.add(front, back);
    };
    img.src = src;
  }

  // ---------- การเคลื่อนไหว ----------
  react(turn = false) {
    const m = this.relief ? ['jump', 'spin'] : ['solo', 'jump', 'bang', ...(turn ? ['spin'] : [])], k = m[this.tap++ % m.length];
    if (k === 'jump') this.jump = this.t; else if (k === 'spin') this.spin = this.t; else { this.move = k; this.until = this.t + (k === 'solo' ? 4.2 : 3); }
    return k;
  }
  /** voice 0-1 ปากอ้า, live = เพลงกำลังเล่น */
  update(dt, voice, live) {
    this.t += dt; const { t } = this, e = (k, v, s) => { this[k] += (v - this[k]) * (1 - Math.exp(-dt * s)); };
    if (t > this.until) { if (live) { const pool = ['groove', 'groove', 'solo', 'bang', 'lean', 'raise']; this.move = pool[Math.floor(Math.random() * pool.length)]; this.until = t + 3 + Math.random() * 4; } else this.move = 'rest'; }
    e('beat', live ? 1 : 0.12, 3); e('open', voice, 18); e('solo', this.move === 'solo' ? 1 : 0, 4); e('bang', this.move === 'bang' ? 1 : 0, 4); e('raise', this.move === 'raise' ? 1 : 0, 4);
    this.pose(t);
  }
  pose(t) {
    const w = this.beat, B = t * PI * 2 * 0.95, S = Math.sin, jn = clamp((t - this.jump) / 0.75, 0, 1), hop = jn > 0 && jn < 1 ? S(jn * PI) * 0.3 : 0, sq = jn > 0 && jn < 1 ? Math.max(0, S(jn * PI * 2 + 0.4)) * 0.03 : 0;
    const sn = clamp((t - this.spin) / 1.3, 0, 1), turn = sn < 1 ? (sn * sn * (3 - 2 * sn)) * PI * 2 : 0;
    const dip = Math.abs(S(B)) * 0.024 * w + (S(t * 1.7) + 1) * 0.003 + sq + this.solo * 0.03, sway = S(B / 2) * 0.034 * w + S(t * 0.8) * 0.006;
    this.body.rotation.y = S(t * 0.55) * 0.16 * (0.3 + w * 0.7) + turn - (this.phinOn ? 0.1 : 0);
    if (this.relief) { this.body.position.set(sway * 1.3, hop, 0); this.body.rotation.z = -S(B / 2) * 0.035 * w; this.body.scale.set(1 + dip * 0.3, 1 - dip * 0.7, 1); this.bendU?.value.set(S(B / 2 + 0.4) * 0.03 * w, S(t * 0.7) * 0.2 * (0.4 + 0.6 * w), Math.max(0, S(B)) * 0.07 * w, 0); return; }
    this.body.position.y = hop;
    this.hips.position.set(sway, 0.86 - dip, 0); this.hips.rotation.set(0, S(B / 2) * 0.09 * w, -S(B / 2) * 0.05 * w);
    this.chest.rotation.set(-0.02 - this.solo * 0.24 + this.bang * 0.1 + S(B) * 0.012 * w, -S(B / 2) * 0.05 * w, S(B / 2) * 0.075 * w + this.solo * 0.05);
    this.chest.scale.setScalar(1 + S(t * 1.7) * 0.004);
    this.head.rotation.set(0.03 + Math.max(0, S(B)) * 0.07 * w + this.bang * (0.16 + S(B * 2) * 0.3) - this.solo * 0.22 - this.open * 0.06, S(t * 0.7) * 0.16 * w + this.solo * 0.25, S(B / 2 + 0.5) * 0.07 * w);
    // ขา
    this.legs.forEach(({ s, thigh, shin, foot }) => {
      const tapF = s < 0 ? Math.max(0, S(B)) * 0.13 * w : 0; foot.rotation.x = -tapF + (hop ? 0.35 : 0); foot.position.y = 0; foot.updateMatrix();
      const h = V(s * 0.088, -0.03, 0).applyEuler(this.hips.rotation).add(this.hips.position), f = V(0, 0.085, 0).applyMatrix4(foot.matrix); if (hop) f.y += 0.05 * S(jn * PI);
      if (hop) foot.position.y = 0.05 * S(jn * PI);
      const k = bend(h, f, 0.4, 0.4, V(s * (this.cfg.top === 'dress' ? 0.05 : 0.55), 0, 1)); this.bone(thigh, h, k); this.bone(shin, k, f);
    });
    // มือ
    const [r, l] = this.arms;
    if (this.phinOn) {
      const P = this.phin; P.rotation.set(-0.06, 0.1 - this.solo * 0.06, 0.46 + this.solo * 0.32 + this.raise * 0.22 + S(B / 2) * 0.03 * w); P.position.set(-0.075, -0.02 + this.solo * 0.05 + this.raise * 0.03, 0.215 + this.solo * 0.02);
      const pk = S(t * 34) * w; this.pick.position.set(-0.03, 0.035 + pk * 0.02, 0.07); this.pick.rotation.z = -1.25 + pk * 0.16;
      const slide = this.solo * (0.5 + 0.5 * S(t * 2.3)) * -0.17 + Math.round(S(t * 1.9) * 2) * 0.012 * w; e2(this, 'sl', slide, 0.2); this.fret.position.x = 0.4 + this.sl;
      this.garland.rotation.z = -P.rotation.z - this.chest.rotation.z + S(t * 2.4) * 0.12 * (0.3 + w) + S(B) * 0.05 * w; this.garland.rotation.x = S(t * 1.9) * 0.1;
      P.updateMatrix(); this.pick.updateMatrix(); this.fret.updateMatrix();
      const a = V(0, -0.012, 0).applyMatrix4(this.pick.matrix).applyMatrix4(P.matrix), b = V(0, -0.012, 0).applyMatrix4(this.fret.matrix).applyMatrix4(P.matrix);
      this.arm(r, V(-0.212, 0.345, 0), a, V(-1, 0.15, 0.35)); this.arm(l, V(0.212, 0.345, 0), b, V(0.75, -1, -0.35));
    } else {
      const up = this.raise + this.solo, g = this.move === 'groove' || this.move === 'lean';
      const goal = up > 0.5 ? V(0.34, 0.78 + S(B) * 0.03, 0.08) : g && w > 0.5 ? V(0.42 + S(t * 1.7) * 0.05, 0.32 + S(t * 2.2) * 0.07, 0.26) : V(0.29, -0.1 + S(B) * 0.012, 0.06);
      this.hand.lerp(goal, 0.09); const m = V(-0.052, 0.452 - this.open * 0.006, 0.17).applyEuler(new T.Euler(this.head.rotation.x * 0.5, this.head.rotation.y * 0.5, 0));
      this.arm(r, V(-0.212, 0.345, 0), m, V(-0.7, -1, 0.1)); this.arm(l, V(0.212, 0.345, 0), this.hand, V(0.5, -0.6, -0.8));
      const lay = (h, at_, dir, fw) => { h.position.copy(at_); const y = dir.clone().normalize(), z = fw.clone().addScaledVector(y, -fw.dot(y)).normalize(), x = y.clone().cross(z); h.quaternion.setFromRotationMatrix(new T.Matrix4().makeBasis(x, y, z)); };
      lay(r.hand, m, V(0.75, 0.5, 0.3), V(0.2, -0.2, -1)); lay(l.hand, this.hand, this.hand.clone().sub(this.elbowL ?? V(0.3, 0.1, 0)), V(-0.4, 0.3, 1));
      this.mic.position.copy(m).add(V(0.036, -0.045, 0.012)); this.mic.quaternion.setFromUnitVectors(UP, V(0.08, 0.82, -0.36).normalize());
    }
    // หน้า
    const o = this.open, bl = t % 3.9 < 0.13 || (w > 0.6 && o > 0.8 && S(t * 0.9) > 0.2) || this.solo > 0.6;
    this.eyes.visible = !bl; this.lids.visible = bl; this.brows.position.y = o * 0.006 + this.solo * 0.005;
this.face.morphTargetInfluences[0] = o; this.tongue.position.y = -0.1 - o * 0.017; this.mouth.position.y = -0.09 - o * 0.012; this.teeth.visible = o > 0.04;
    const gx = S(t * 0.6) * 0.16 + S(t * 1.7) * 0.05, gy = 0.05 + S(t * 0.43) * 0.05 + (this.phinOn && S(t * 0.31) > 0.55 ? 0.22 : 0); this.balls.forEach((b) => { b.rotation.set(gy, gx, 0); });
  }
  bone(g, a, b) { g.position.copy(a); g.quaternion.setFromUnitVectors(UP, b.clone().sub(a).normalize()); }
  arm(o, s, h, pole) { const k = bend(s, h, 0.275, 0.255, pole); this.bone(o.up, s, k); this.bone(o.lo, k, h); if (o.s > 0) this.elbowL = k; }
}
function e2(o, k, v, s) { o[k] = (o[k] ?? 0) + (v - (o[k] ?? 0)) * s; }

/** แสงสะท้อนสำหรับผิวโลหะและแว่น */
export function studioEnv(renderer) {
  const s = new T.Scene(), pm = new T.PMREMGenerator(renderer), box = (c, k, x, y, z, w, h, d) => { const m = new T.Mesh(new T.BoxGeometry(w, h, d), new T.MeshBasicMaterial({ color: new T.Color(c).multiplyScalar(k) })); m.position.set(x, y, z); s.add(m); };
  s.add(new T.Mesh(new T.SphereGeometry(20, 16, 12), new T.MeshBasicMaterial({ color: '#0D0B1C', side: T.BackSide })));
  box('#FFE9CC', 9, 0, 9, 5, 8, 0.4, 3); box('#9B6BFF', 7, -9, 3, -3, 0.4, 8, 5); box('#FF4FA8', 7, 9, 3, -3, 0.4, 8, 5); box('#FFFFFF', 3, 0, 2, 11, 7, 3, 0.4); box('#3355FF', 1.2, 0, -6, 0, 14, 0.4, 14);
  const t = pm.fromScene(s, 0.03).texture; pm.dispose();
  return t;
}
