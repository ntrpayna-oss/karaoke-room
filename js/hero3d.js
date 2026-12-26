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

// ---------- ลายผ้าและไม้ ----------
function denim(base, rips) {
  return paint(512, 512, (c, w, h) => {
    c.fillStyle = base; c.fillRect(0, 0, w, h);
    for (let i = 0; i < 9000; i++) { c.fillStyle = `rgba(${rnd(i) > 0.5 ? '255,255,255' : '10,18,50'},${0.05 + rnd(i + 0.3) * 0.08})`; c.fillRect(rnd(i + 0.1) * w, rnd(i + 0.2) * h, 1.5, 3 + rnd(i + 0.4) * 9); }
    // ซีดกลางหน้าขา (u=0 และ 1 คือด้านหน้า)
    for (const x of [0, w]) { const g = c.createRadialGradient(x, h * 0.45, 0, x, h * 0.45, w * 0.24); g.addColorStop(0, 'rgba(205,222,255,.34)'); g.addColorStop(1, 'rgba(205,222,255,0)'); c.fillStyle = g; c.fillRect(0, 0, w, h); }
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
    const skin = M(cfg.skin, 0.6); skin.color.multiplyScalar(0.8); const hair = M(cfg.hairColor, 0.38, 0.05), top = M(cfg.topColor, 0.82, 0, { side: T.DoubleSide }), black = M('#0C0C11', 0.6), gold = M('#F0B436', 0.26, 1), white = M('#F4F1EA', 0.55);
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
      add(chest, loft(inner), M('#131319', 0.92));
      const J = [[0.75, 0.226, 0.16, 0.62], [0.86, 0.213, 0.152, 0.5], [0.98, 0.196, 0.14, 0.34], [1.1, 0.202, 0.142, 0.5], [1.24, 0.222, 0.142, 0.66], [1.34, 0.2, 0.12, 0.66], [1.392, 0.108, 0.09, 0.8], [1.418, 0.074, 0.076, 0.95]];
      add(chest, loft(c(J.map(([y, rx, rz, g]) => ({ y, rx, rz, a: g, b: PI * 2 - g }))), 40), top);
      // ปกสูท
      const L = [[0.99, 0.02], [1.08, 0.2], [1.2, 0.36], [1.29, 0.42], [1.31, 0.2], [1.36, 0.3], [1.42, 0.3]];
      const J2 = (y) => { let i = 0; while (i < J.length - 2 && J[i + 1][0] < y) i++; const k = clamp((y - J[i][0]) / (J[i + 1][0] - J[i][0]), 0, 1); return J[i].map((v, n) => mix(v, J[i + 1][n], k)); };
      const lap = M(cfg.topColor, 0.55, 0, { side: T.DoubleSide }); lap.color.offsetHSL(0, 0, 0.018);
      for (const s of [1, -1]) add(chest, loft(c(L.map(([y, w]) => { const [, rx, rz, g] = J2(y); return { y, rx: rx + 0.012, rz: rz + 0.014, a: s > 0 ? g - 0.03 : -g - w, b: s > 0 ? g + w : -g + 0.03 }; })), 8, 2), lap);
      add(chest, merge([ball(0.011, -0.055, 0.955 - Y, 0.147), ball(0.011, -0.075, 0.87 - Y, 0.15)]), M('#2B2B33', 0.3, 0.4));
      add(chest, at(new T.BoxGeometry(0.075, 0.012, 0.012), 0.115, 1.235 - Y, 0.127, 0, 0.62, 0.06), lap);
    } else if (cfg.top === 'suit') {
      add(chest, loft(inner.map((r) => ({ ...r, rx: r.rx + 0.016, rz: r.rz + 0.016 })), 32), top);
      add(chest, loft(c([{ y: 1.12, rx: 0.19, rz: 0.139, a: -0.02, b: 0.02 }, { y: 1.27, rx: 0.21, rz: 0.142, a: -0.27, b: 0.27 }, { y: 1.36, rx: 0.17, rz: 0.121, a: -0.42, b: 0.42 }, { y: 1.415, rx: 0.085, rz: 0.088, a: -0.8, b: 0.8 }]), 10), M('#F2F1F7', 0.7, 0, { side: T.DoubleSide }));
      add(chest, merge([at(new T.CylinderGeometry(0.012, 0.024, 0.24, 4), 0, 1.255 - Y, 0.147, -0.1, PI / 4, 0, 1, 1, 0.5), ball(0.019, 0, 1.385 - Y, 0.104, 1, 0.8, 0.7)]), M('#C22744', 0.5));
      add(chest, merge([ball(0.011, 0, 1.06 - Y, 0.137), ball(0.011, 0, 0.98 - Y, 0.13)]), black);
    } else {
      add(chest, loft(inner.map((r) => ({ ...r, rx: r.rx + 0.014, rz: r.rz + 0.014 })), 32), top);
      if (bare) { add(hips, loft([{ y: 0.04, rx: 0.178, rz: 0.125 }, { y: -0.1, rx: 0.235, rz: 0.19 }, { y: -0.26, rx: 0.31, rz: 0.27 }, { y: -0.4, rx: 0.37, rz: 0.33 }], 40), top); add(hips, at(new T.TorusGeometry(0.17, 0.016, 8, 40), 0, 0.05, 0, PI / 2, 0, 0, 1, 0.72, 1), gold); }
    }
    add(chest, loft(c([{ y: 1.36, rx: 0.07, rz: 0.062 }, { y: 1.41, rx: 0.049, rz: 0.05 }, { y: 1.49, rx: 0.048, rz: 0.053, z: 0.006 }])), skin);

    // ---- กางเกงและขา ----
    const cloth = M('#ffffff', 0.9, 0, { map: denim(cfg.pantsColor, shorts), side: T.DoubleSide }), plain = shorts ? M('#ffffff', 0.9, 0, { map: denim(cfg.pantsColor, false), side: T.DoubleSide }) : cloth;
    if (!bare) { add(hips, loft([{ y: -0.11, rx: 0.1, rz: 0.09 }, { y: -0.08, rx: 0.186, rz: 0.13 }, { y: 0.0, rx: 0.186, rz: 0.13 }, { y: 0.085, rx: 0.172, rz: 0.118 }], 32), plain); add(hips, merge([ball(0.011, 0, 0.055, 0.125)]), gold); }
    this.legs = [-1, 1].map((s) => {
      const thigh = grp(this.body), shin = grp(this.body), foot = grp(this.body, s * (bare ? 0.12 : 0.25), 0, 0.02);
      foot.rotation.y = s * 0.42;
      if (shorts || bare) {
        add(thigh, limb(0.39, [0.084, 0.072, 0.05]), skin);
        add(shin, limb(0.37, [0.048, 0.056, 0.045, 0.031]), skin);
        if (shorts) {
          add(thigh, loft([{ y: -0.04, rx: 0.102, rz: 0.108 }, { y: 0.1, rx: 0.106, rz: 0.11 }, { y: 0.24, rx: 0.106, rz: 0.108 }, { y: 0.345, rx: 0.112, rz: 0.113 }], 28), cloth);
          const f = []; for (let i = 0; i < 58; i++) { const a = (i / 58) * PI * 2, k = 0.02 + rnd(i + s) * 0.034; f.push(at(new T.ConeGeometry(0.0042, k, 4), Math.sin(a) * 0.112, 0.343 + k / 2, Math.cos(a) * 0.113, (rnd(i) - 0.5) * 0.5, 0, (rnd(i + 9) - 0.5) * 0.7)); }
          add(thigh, merge(f), M('#B9CBEA', 0.95));
        }
      } else { add(thigh, limb(0.39, [0.1, 0.094, 0.074]), cloth); add(shin, limb(0.36, [0.073, 0.074, 0.066, 0.064]), cloth); }
      if (shorts) { // รองเท้าแตะสีน้ำเงิน
        const sole = (g, y, h, k) => { const sh = new T.Shape(); sh.absellipse(0, 0, 0.056 * k, 0.142 * k, 0, PI * 2); return at(new T.ExtrudeGeometry(sh, { depth: h, bevelEnabled: true, bevelSize: 0.004, bevelThickness: 0.004, bevelSegments: 2, curveSegments: 28 }), 0, y + h, 0.052, PI / 2, 0, 0); };
        add(foot, sole(0, 0.004, 0.012, 1.02), M('#1C35B5', 0.6)); add(foot, sole(0, 0.022, 0.012, 1), white);
        const toes = [ball(0.0175, -s * 0.03, 0.05, 0.166, 1, 0.75, 1.25)]; for (let i = 0; i < 4; i++) toes.push(ball(0.0125 - i * 0.0011, s * (0.0 + i * 0.0165), 0.049, 0.172 - i * i * 0.0042, 1, 0.85, 1.35));
        add(foot, merge([ball(0.05, 0, 0.066, -0.026, 0.86, 0.8, 1.15), ball(0.05, 0, 0.062, 0.05, 0.92, 0.62, 1.75), ball(0.042, 0, 0.088, 0.0, 0.92, 1.05, 1.1), ...toes]), skin);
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
        add(up, limb(0.27, [0.07, 0.065, 0.057]), top); add(lo, limb(0.105, [0.058, 0.054]), top);
        add(lo, merge([at(new T.TorusGeometry(0.05, 0.0135, 8, 26), 0, 0.112, 0, PI / 2), at(new T.TorusGeometry(0.05, 0.012, 8, 26), 0, 0.094, 0, PI / 2 + 0.12)]), top);
      } else { add(up, limb(0.27, [0.058, 0.052, 0.044]), skin); add(up, loft([{ y: -0.05, rx: 0.05, rz: 0.05 }, { y: 0.0, rx: 0.069, rz: 0.069 }, { y: 0.12, rx: 0.064, rz: 0.064 }], 20), top); }
      add(lo, limb(0.245, [0.045, 0.045, 0.034, 0.028]), skin);
      if (s > 0) add(lo, merge([at(new T.TorusGeometry(0.031, 0.009, 8, 24), 0, 0.225, 0, PI / 2)]), black);
      return { s, up, lo, hand: this.makeHand(s, skin) };
    });

    this.buildHead(grp, add, M);
    if (phin) this.buildPhin(grp, add, M); else this.buildMic(add, M);
    this.pose(0);
  }

  makeHand(s, mat) { // นิ้วชี้ไปทาง +y ฝ่ามือหันไปทาง +z
    const g = new T.Group(), l = [ball(0.036, 0, 0.034, 0, 0.92, 1.12, 0.52)];
    const fingers = new T.Group();
    for (let i = 0; i < 4; i++) { const x = (i - 1.5) * 0.0168, k = [0.92, 1, 0.96, 0.8][i]; l.push(at(limb(0.034 * k, [0.0092, 0.0086], 10), x, 0.062, 0.002, 0.75, 0, -x * 2.5)); l.push(at(limb(0.036 * k, [0.0086, 0.0068], 10), x * 1.08, 0.062 + 0.026 * k, 0.026 * k, 2.05, 0, 0)); }
    l.push(at(limb(0.034, [0.0115, 0.0098], 10), -s * 0.03, 0.022, 0.008, 0.6, 0, s * 0.85)); l.push(at(limb(0.026, [0.0098, 0.0075], 10), -s * 0.052, 0.042, 0.026, 1.0, 0, s * 0.1));
    const m = new T.Mesh(merge(l), mat); m.castShadow = this.shadow; g.add(m, fingers);
    return g;
  }

  buildHead(grp, add, M) {
    const { cfg } = this, { skin, hair } = this.mat, head = (this.head = grp(this.chest, 0, 0.5, 0.012));
    const H = grp(head, 0, 0.1, 0.004); H.scale.setScalar(0.8); // สัดส่วนราว 6.5 หัว
    // กะโหลกและกราม
    const sk = new T.SphereGeometry(1, 48, 40), p = sk.attributes.position;
    for (let i = 0; i < p.count; i++) {
      let x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      const d = Math.max(0, -y), f = Math.max(0, z);
      const w = 1 - 0.23 * d ** 2.2 - 0.05 * Math.max(0, y) ** 2, cheek = Math.exp(-(((y + 0.18) / 0.3) ** 2)) * 0.03;
      p.setXYZ(i, x * (0.128 * w + cheek * 0.12), y * (y < 0 ? 0.147 : 0.15), z * (z > 0 ? 0.132 - 0.012 * d : 0.142 * (1 - 0.28 * d)) + d * d * 0.012 - (f > 0.8 ? (f - 0.8) * 0.02 : 0));
    }
    sk.computeVertexNormals(); add(H, sk, skin);
    add(H, merge([...[-1, 1].flatMap((s) => [at(new T.SphereGeometry(0.026, 14, 12), s * 0.13, -0.012, -0.008, 0, s * 0.35, s * -0.12, 0.42, 1.28, 0.85)]), ball(0.0135, 0, -0.027, 0.1335, 1, 0.78, 0.8), ball(0.0085, -0.0115, -0.03, 0.1265, 1, 0.8, 1), ball(0.0085, 0.0115, -0.03, 0.1265, 1, 0.8, 1), at(limb(0.045, [0.0098, 0.0062], 12), 0, -0.024, 0.126, -0.1)]), skin);
    // ตา
    const eye = (this.eyes = grp(H)); this.lids = grp(H);
    const e = (g) => merge([-1, 1].map((s) => g(s)));
    add(eye, e((s) => at(new T.SphereGeometry(0.0225, 20, 16), s * 0.0465, 0.014, 0.1105, 0, s * 0.3, 0, 1, 0.6, 0.55)), M('#F6F4F2', 0.25));
    add(eye, e((s) => at(new T.SphereGeometry(0.0118, 18, 14), s * 0.045, 0.0145, 0.1185, 0, s * 0.18, 0, 1, 1, 0.5)), M('#2C1A12', 0.15));
    add(eye, e((s) => ball(0.0062, s * 0.045, 0.0145, 0.1232, 1, 1, 0.45, 12)), M('#050305', 0.1));
    add(eye, e((s) => ball(0.0026, s * 0.045 + 0.0038, 0.0192, 0.1252, 1, 1, 0.6, 8)), new T.MeshBasicMaterial({ color: '#ffffff' }));
    const arc = (s, y, up, r) => tube([[s * 0.0235, y, 0.1195], [s * 0.036, y + up, 0.1235], [s * 0.053, y + up * 0.95, 0.1195], [s * 0.0685, y - 0.001, 0.107]], r, 16, 6);
    add(eye, e((s) => arc(s, 0.0165, 0.0115, 0.0028)), M('#120A0A', 0.6)); add(eye, e((s) => at(arc(s, 0.0165, 0.0115, 0.0048), 0, 0.0052, -0.001)), skin);
    add(this.lids, e((s) => at(new T.SphereGeometry(0.0236, 18, 14), s * 0.0465, 0.014, 0.1108, 0, s * 0.3, 0, 1, 0.6, 0.58)), skin); add(this.lids, e((s) => arc(s, 0.009, -0.006, 0.0026)), M('#120A0A', 0.6));
    this.brows = add(grp(H), e((s) => tube([[s * 0.022, 0.0465, 0.1245], [s * 0.043, 0.0545, 0.1215], [s * 0.069, 0.0475, 0.1035]], 0.0044, 14, 6)), M(cfg.hairColor === '#D9B36A' ? '#8C5A2E' : cfg.hairColor, 0.7));
    // ปาก
    const lip = M('#C96F69', 0.4); lip.color.lerp(new T.Color(cfg.skin), 0.4);
    this.lipU = add(H, tube([[-0.025, -0.0745, 0.1125], [-0.013, -0.0685, 0.1185], [0, -0.0705, 0.121], [0.013, -0.0685, 0.1185], [0.025, -0.0745, 0.1125]], 0.003, 20, 8), lip);
    this.lipU.scale.z = 1; this.lipL = add(H, tube([[-0.023, -0.0755, 0.1125], [-0.012, -0.0805, 0.117], [0, -0.0815, 0.1195], [0.012, -0.0805, 0.117], [0.023, -0.0755, 0.1125]], 0.0038, 20, 8), lip);
    this.mouth = add(H, at(new T.SphereGeometry(0.024, 18, 14), 0, 0, 0, 0, 0, 0, 1, 1, 0.5), M('#3A0B14', 0.6)); this.mouth.position.set(0, -0.0765, 0.1075);
    this.teeth = add(H, at(new T.SphereGeometry(0.018, 14, 10), 0, 0, 0, 0, 0, 0, 1, 0.28, 0.42), M('#FFFFFF', 0.3)); this.teeth.position.set(0, -0.0725, 0.1125);

    // แว่น
    if (cfg.glasses) {
      const fr = (s) => { const pts = []; for (let i = 0; i < 28; i++) { const a = (i / 28) * PI * 2, k = 0.55, u = Math.sign(Math.cos(a)) * Math.abs(Math.cos(a)) ** k, v = Math.sign(Math.sin(a)) * Math.abs(Math.sin(a)) ** k; const x = s * 0.0475 + u * 0.0365; pts.push([x, 0.0115 + v * 0.0225, 0.1405 - Math.abs(x) ** 2 * 3.1]); } return tube(pts, 0.0031, 60, 6, true); };
      add(H, merge([fr(-1), fr(1), tube([[-0.012, 0.018, 0.14], [0, 0.0215, 0.143], [0.012, 0.018, 0.14]], 0.003, 8, 6), ...[-1, 1].map((s) => tube([[s * 0.0835, 0.018, 0.118], [s * 0.118, 0.018, 0.075], [s * 0.135, 0.012, -0.012]], 0.0032, 12, 6))]), M('#0A0A0E', 0.25, 0.3));
      add(H, merge([-1, 1].map((s) => at(new T.PlaneGeometry(0.072, 0.044), s * 0.0475, 0.0115, 0.1335, 0, s * 0.29, 0))), new T.MeshStandardMaterial({ color: '#BFD8FF', transparent: true, opacity: 0.1, roughness: 0.05, metalness: 0.6, depthWrite: false }));
    }
    this.buildHair(H, add, hair, M);
  }

  buildHair(H, add, mat, M) {
    const k = this.cfg.hair, L = [], sc = (a, b, r = 1) => V(Math.sin(a) * Math.cos(b) * 0.138 * r, Math.sin(b) * 0.163 * r + 0.004, Math.cos(a) * Math.cos(b) * (Math.cos(a) > 0 ? 0.138 : 0.152) * r); // a รอบหัว (0 หน้า), b เงย
    const cap = new T.SphereGeometry(1, 44, 30), p = cap.attributes.position, keep = [];
    for (let i = 0; i < p.count; i++) p.setXYZ(i, p.getX(i) * 0.139, p.getY(i) * 0.164 + 0.004, p.getZ(i) * (p.getZ(i) > 0 ? 0.137 : 0.152));
    const ok = (i) => { const y = p.getY(i), z = p.getZ(i); return z > 0.06 ? y > 0.112 : z > 0.0 ? y > mix(0.012, 0.112, z / 0.06) : y > mix(-0.095, 0.012, clamp((z + 0.1) / 0.1, 0, 1)); };
    const ix = cap.index.array; for (let i = 0; i < ix.length; i += 3) if (ok(ix[i]) && ok(ix[i + 1]) && ok(ix[i + 2])) keep.push(ix[i], ix[i + 1], ix[i + 2]);
    cap.setIndex(keep); cap.computeVertexNormals(); L.push(cap);
    const strand = (a, b, da, b2, r, lift = 1.13, tip = 1.07) => L.push(lock(sc(a, b, 1.0), sc(a + da * 0.5, mix(b, b2, 0.45), lift), sc(a + da, b2, tip), r));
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
      for (let i = 0; i < n; i++) { const q = i / (n - 1), a = mix(-1.05, 1.25, q); const part = side ? 0.42 : 0.5; const dir = a > part ? 0.35 : -0.42; strand(a * 0.72 + 0.12, 1.12 + rnd(i + 60) * 0.22, dir + (rnd(i + 61) - 0.5) * 0.22, (side ? 0.62 - 0.32 * Math.abs(a - part) : 0.36 + 0.11 * rnd(i + 62)) - Math.max(0, Math.abs(a) - 0.7) * 0.6, 0.031, 1.22, 1.075); }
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
    const G = []; for (let i = 0; i <= 40; i++) { const t = i / 40, q = c.getPoint(t), r = 0.03 * (1 - t) ** 0.7 + 0.0025; G.push(ball(r, q.x, q.y, q.z, 1, 1, 0.8, 10)); }
    for (let i = 1; i < 15; i++) { const t = i / 16, q = c.getPoint(t), d = c.getTangent(t), n = V(d.y, -d.x, 0), r = 0.03 * (1 - t) ** 0.7; for (const o of [1, -1]) { if (o < 0 && i % 2) continue; const a = q.clone().addScaledVector(n, o * r * 0.7), k = 0.042 * (1 - t * 0.55) * (o > 0 ? 1 : 0.7); G.push(lock(a, a.clone().addScaledVector(n, o * k * 0.8).addScaledVector(d, k * 0.1), a.clone().addScaledVector(n, o * k * 0.75).addScaledVector(d, k * 1.15), 0.0145 * (1 - t * 0.4), 0.55, 5, 5)); } if (i < 11) for (const z of [-1, 1]) G.push(ball(r * 0.42, q.x, q.y, z * r * 0.72, 1, 1, 0.6, 8)); }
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
      const gh = 150, gw = Math.max(12, Math.round((gh * img.naturalWidth) / img.naturalHeight)), c = document.createElement('canvas'); c.width = gw; c.height = gh;
      const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(img, 0, 0, gw, gh);
      const d = x.getImageData(0, 0, gw, gh).data, D = new Float32Array(gw * gh), a = (i, j) => (i < 0 || j < 0 || i >= gw || j >= gh ? 0 : d[(j * gw + i) * 4 + 3]);
      for (let j = 0; j < gh; j++) for (let i = 0; i < gw; i++) D[j * gw + i] = a(i, j) > 100 ? 99 : 0;
      const g = (i, j) => (i < 0 || j < 0 || i >= gw || j >= gh ? 0 : D[j * gw + i]);
      for (let j = 0; j < gh; j++) for (let i = 0; i < gw; i++) if (D[j * gw + i]) D[j * gw + i] = Math.min(D[j * gw + i], g(i - 1, j) + 1, g(i, j - 1) + 1, g(i - 1, j - 1) + 1.4, g(i + 1, j - 1) + 1.4);
      for (let j = gh - 1; j >= 0; j--) for (let i = gw - 1; i >= 0; i--) if (D[j * gw + i]) D[j * gw + i] = Math.min(D[j * gw + i], g(i + 1, j) + 1, g(i, j + 1) + 1, g(i + 1, j + 1) + 1.4, g(i - 1, j + 1) + 1.4);
      let z = D.map((v) => Math.sqrt(Math.max(0, 1 - (1 - Math.min(1, v / 17)) ** 2)) * 0.12);
      for (let k = 0; k < 5; k++) z = z.map((v, n) => { const i = n % gw, j = (n / gw) | 0; if (!D[n]) return 0; let s = v * 2, w = 2; for (const [p, q] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (i + p >= 0 && i + p < gw && j + q >= 0 && j + q < gh) { s += z[(j + q) * gw + i + p]; w++; } return s / w; });
      const h = 1.8, w = (h * img.naturalWidth) / img.naturalHeight, tex = new T.CanvasTexture(img); tex.colorSpace = T.SRGBColorSpace; tex.anisotropy = 4;
      const geo = (s) => { const q = new T.PlaneGeometry(w, h, gw - 1, gh - 1), p = q.attributes.position; for (let n = 0; n < p.count; n++) p.setZ(n, z[n] * s); q.translate(0, h / 2, 0); q.computeVertexNormals(); return q; };
      const mat = new T.MeshStandardMaterial({ map: tex, alphaTest: 0.5, roughness: 0.75, emissive: '#ffffff', emissiveMap: tex, emissiveIntensity: 0.28 });
      const front = new T.Mesh(geo(1), mat), back = new T.Mesh(geo(-0.7), new T.MeshStandardMaterial({ map: tex, alphaTest: 0.5, roughness: 0.9, color: '#55556a', side: T.BackSide })); front.castShadow = this.shadow;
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
    if (this.relief) { this.body.position.set(sway * 1.3, hop, 0); this.body.rotation.z = -S(B / 2) * 0.035 * w; this.body.scale.set(1 + dip * 0.3, 1 - dip * 0.7, 1); return; }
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
    this.mouth.scale.set(0.95 - o * 0.12, 0.02 + o * 0.92, 1); this.mouth.visible = this.teeth.visible = o > 0.08; this.mouth.position.y = -0.0765 - o * 0.007;
    this.lipU.position.y = o * 0.0075; this.lipL.position.y = -o * 0.022; this.lipL.scale.x = this.lipU.scale.x = 1 - o * 0.12; this.teeth.position.y = -0.0735 + o * 0.0055;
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
