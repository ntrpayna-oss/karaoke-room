// เวทีคอนเสิร์ต 3 มิติ (three.js / WebGL)
// กล้องแบบ off-axis: ระนาบผนังจอ (z=0) ตรึงกับพิกเซลบนหน้าจอเสมอ วิดีโอ YouTube จึงฝังอยู่ในผนังจอได้พอดี
// แม้กล้องขยับจนเห็นมิติของตัวละคร พื้นเวที ลำแสง และคนดู
import * as T from './vendor/three.js';
import { Hero, studioEnv } from './hero3d.js';

const V = (x, y, z) => new T.Vector3(x, y, z), PI = Math.PI, S = Math.sin, C = Math.cos;
const mixv = (a, b, k) => a + (b - a) * k, clamp = (v, a, b) => Math.max(a, Math.min(b, v)), rand = (a, b) => a + Math.random() * (b - a);
const COL = ['#6A35FF', '#FF2E9A', '#1F6BFF', '#20D6FF', '#FF7A1E', '#FFE3B8', '#FF2A3C', '#18E0A0'].map((c) => new T.Color(c));
const CUES = [[0, 1], [2, 3], [4, 6], [0, 3], [1, 4], [7, 2]], CUE = 8.5;
const EZ = 11, K = 0.87; // ระยะกล้องถึงผนังจอ และสัดส่วนความลึกที่ตัวละครยืน

const WALL = `
uniform float t,k,beat,voice; uniform vec3 A,B; uniform vec2 ctr; uniform vec4 vid; uniform vec2 half_; uniform float base,topY,solid;
float h1(float n){return fract(sin(n*127.1)*43758.5453);}
vec3 wall(vec2 p){
  vec2 q=p-ctr; float r=length(q), a=atan(q.y,q.x), H=topY-base;
  vec3 c=mix(vec3(.012,.012,.035),vec3(.03,.02,.075),smoothstep(topY,base,p.y));
  float w=sin(p.x*.55+t*.5+sin(p.y*.8+t*.3))*.5+.5; c+=A*.13*w*k*smoothstep(topY,base,p.y);
  float ray=smoothstep(.62,1.,sin(a*9.+t*.55)*.5+.5)*.5+smoothstep(.75,1.,sin(a*14.-t*.35)*.5+.5)*.3;
  c+=mix(A,B,.5+.5*sin(a*3.+t))*ray*(.34+.3*beat)*k*exp(-r*.13);
  for(int i=0;i<3;i++){float f=fract(t*.32+float(i)/3.);c+=B*smoothstep(.13,.0,abs(r-f*7.5))*(1.-f)*.95*k;}
  c+=A*(.55+.35*beat)*k*exp(-r*r*.16);
  float n=floor(p.x*2.2), fx=fract(p.x*2.2), e=(.3+.7*abs(sin(t*(2.+h1(n)*3.)+n*1.7)*cos(t*1.3+n)))*(.35+.65*k)*(.75+.5*voice);
  float y=(p.y-base)/H, bar=step(.16,fx)*step(fx,.84)*step(y,e*.3)*step(.25,fract(y*34.)); c+=mix(A,B,clamp(y*4.,0.,1.))*bar*(.75*k+.12);
  return c*smoothstep(half_.x*1.02,half_.x*.8,abs(p.x));
}`;

/** พื้นผิวเรืองแสงขอบนุ่ม */
const soft = (pow = 2, core = 0) => { const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'), d = x.createImageData(64, 64); for (let i = 0; i < 4096; i++) { const r = Math.hypot((i % 64) - 31.5, ((i / 64) | 0) - 31.5) / 32, v = Math.max(0, 1 - r) ** pow + (core ? Math.max(0, 1 - r * 4) * core : 0); d.data.set([255, 255, 255, Math.min(1, v) * 255], i * 4); } x.putImageData(d, 0, 0); return new T.CanvasTexture(c); };

export class Stage3D {
  constructor(quality = 'auto') {
    this.canvas = document.createElement('canvas'); this.canvas.className = 'gl'; this.canvas.setAttribute('aria-hidden', 'true');
    this.r = new T.WebGLRenderer({ canvas: this.canvas, antialias: true, powerPreference: 'high-performance' });
    this.r.toneMapping = T.ACESFilmicToneMapping; this.r.toneMappingExposure = 1.0; this.r.shadowMap.type = T.PCFShadowMap;
    this.quality = quality; this.level = quality === 'low' ? 0 : 2; this.auto = quality === 'auto'; this.slow = this.count = 0;
    this.s = new T.Scene(); this.s.background = new T.Color('#030309'); this.s.environment = studioEnv(this.r); this.s.environmentIntensity = 0.55;
    this.cam = new T.PerspectiveCamera(); this.cam.matrixAutoUpdate = true;
    this.eye = V(0, 0, EZ); this.look = { x: 0, y: 0 }; this.drag = { x: 0, y: 0 };
    this.t = 0; this.k = 0.35; this.voice = 0; this.cue = 0; this.cueT = 0;
    this.u = { t: { value: 0 }, k: { value: 0 }, beat: { value: 0 }, voice: { value: 0 }, A: { value: COL[0].clone() }, B: { value: COL[1].clone() }, ctr: { value: new T.Vector2() }, vid: { value: new T.Vector4() }, half_: { value: new T.Vector2(8, 4) }, base: { value: -2 }, topY: { value: 4 }, solid: { value: 1 }, cam: { value: this.eye }, spot: { value: new T.Vector4() }, fl: { value: 0 } };
    this.set = new T.Group(); this.s.add(this.set);
    this.lights();
    this.particles();
    this.lost = false;
    this.canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.lost = true; }); this.canvas.addEventListener('webglcontextrestored', () => { this.lost = false; });
  }
  lights() {
    this.s.add(new T.HemisphereLight('#8C86C8', '#1B1230', 0.75));
    const key = (this.key = new T.DirectionalLight('#FFF0DA', 2.5)); this.s.add(key, key.target); key.shadow.mapSize.set(1024, 1024); key.shadow.bias = -0.0006; key.shadow.normalBias = 0.02;
    this.rim = [0, 1].map(() => { const l = new T.DirectionalLight('#fff', 4); this.s.add(l, l.target); return l; });
    this.flash = new T.PointLight('#FFC27A', 0, 0, 1.4); this.s.add(this.flash);
  }
  setHero(cfg) { if (this.hero) { this.s.remove(this.hero.root); this.hero.dispose(); } this.hero = new Hero(cfg, { shadow: true }); this.s.add(this.hero.root); if (this.g) this.layout(this.g); }

  // ---------- จัดฉากตามขนาดจอ ----------
  layout(g) {
    this.g = g; const { W, H, wall, feet, ch, cx, tall } = g;
    const s = (this.sc = (tall ? 11 : 8) / H), oy = H / 2, X = (px) => (px - W / 2) * s, Y = (py) => (oy - py) * s;
    this.X = X; this.Y = Y;
    this.ey0 = Y(wall - (K / (1 - K)) * (feet - wall)); this.eye.set(0, this.ey0, EZ);
    const y0 = (this.floorY = Y(wall)), zc = (this.zc = EZ * (1 - K)), px = (x, z) => X(x) * (EZ - z) / EZ; this.px = px;
    // จุด y ของพิกเซลหน้าจอ ณ ความลึก z
    this.yAt = (py, z) => this.ey0 + (Y(py) - this.ey0) * (EZ - z) / EZ;
    this.zFloor = (py) => EZ * (1 - (y0 - this.ey0) / (Y(py) - this.ey0));
    const u = this.u; u.base.value = y0; u.topY.value = Y(24); u.half_.value.set((W * s) / 2, (H * s) / 2);
    this.hs = (ch * s * K) / 1.86; this.hx = px(cx, zc);
    u.ctr.value.set(X(cx), Y(feet - ch * 0.62)); u.vid.value.set(X(g.x), Y(g.y + g.sh), X(g.x + g.sw), Y(g.y)); u.solid.value = g.file ? 0 : 1; u.spot.value.set(this.hx, zc, this.hs, 0);
    if (this.hero) { this.hero.root.position.set(this.hx, y0, zc); this.hero.root.scale.setScalar(this.hs); }
    const at = V(this.hx, y0 + this.hs, zc); this.key.position.set(this.hx + 1.5 * this.hs, y0 + 4.2 * this.hs, zc + 4 * this.hs); this.key.target.position.copy(at);
    const sh = this.key.shadow.camera, q = 1.35 * this.hs; Object.assign(sh, { left: -q, right: q, top: q, bottom: -q, near: 0.1, far: 12 * this.hs }); sh.updateProjectionMatrix();
    this.rim.forEach((l, i) => { l.position.set(this.hx + (i ? 3.2 : -3.2) * this.hs, y0 + 2.6 * this.hs, zc - 2.6 * this.hs); l.target.position.copy(at); });
    this.build(); this.resize();
  }
  resize() {
    if (!this.g) return;
    const { W, H } = this.g, dpr = Math.min(devicePixelRatio, [0.8, 1.15, 1.6][this.level]);
    this.r.setPixelRatio(dpr); this.r.setSize(W, H, false);
    const sh = this.level > 0; if (this.r.shadowMap.enabled !== sh) { this.r.shadowMap.enabled = sh; this.key.castShadow = sh; this.s.traverse((o) => { for (const m of [o.material].flat()) if (m) m.needsUpdate = true; }); }
    this.composer?.dispose?.(); this.composer = null;
    if (this.level === 2) {
      const rt = new T.WebGLRenderTarget(W * dpr, H * dpr, { type: T.HalfFloatType, samples: 4 }), c = (this.composer = new T.EffectComposer(this.r, rt));
      c.setPixelRatio(dpr); c.setSize(W, H); c.addPass(new T.RenderPass(this.s, this.cam)); c.addPass(new T.UnrealBloomPass(new T.Vector2(W / 2, H / 2), 0.3, 0.5, 0.86)); c.addPass(new T.OutputPass());
    }
  }

  build() {
    for (const o of [...this.set.children]) { this.set.remove(o); o.traverse((n) => { n.geometry?.dispose(); for (const m of [n.material].flat()) m?.dispose(); }); }
    const { W, H, tall, x, y, sw, sh, wall, feet, cx, ch } = this.g, { X, Y, floorY: y0, u, set } = this, s = this.sc, w = W * s, top = Y(0);
    const add = (g, m, px = 0, py = 0, pz = 0, p = set) => { const o = new T.Mesh(g, m); o.position.set(px, py, pz); p.add(o); return o; };
    const steel = new T.MeshStandardMaterial({ color: '#8A8FA8', roughness: 0.32, metalness: 0.95 }), dark = new T.MeshStandardMaterial({ color: '#12131C', roughness: 0.55, metalness: 0.4 });
    // ผนังจอ LED
    const wh = Y(24) - y0; this.wallM = new T.ShaderMaterial({ uniforms: u, vertexShader: 'varying vec2 p;void main(){vec4 w=modelMatrix*vec4(position,1.);p=w.xy;gl_Position=projectionMatrix*viewMatrix*w;}',
      fragmentShader: `varying vec2 p;${WALL}
      void main(){vec3 c=wall(p);vec2 g=abs(fract(p*${(1 / (s * 3.2)).toFixed(2)})-.5);c*=.62+.75*smoothstep(.5,.2,max(g.x,g.y));
      vec2 m=abs(fract(p/${(s * clamp(W / 13, 46, 90)).toFixed(3)})-.5);c*=.55+.45*smoothstep(.5,.488,max(m.x,m.y));
      vec2 lo=p-vid.xy,hi=vid.zw-p;float d=min(min(lo.x,lo.y),min(hi.x,hi.y));
      if(d>0.){c=solid>.5?vec3(0.):c*.34;}else{c*=1.-.55*smoothstep(-.5,-.12,d);c+=mix(A,vec3(1.),.35)*smoothstep(.05,.015,abs(d+.13))*(.2+.3*k);}
      gl_FragColor=vec4(c*1.15,1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      }` });
    add(new T.PlaneGeometry(w * 1.02, wh), this.wallM, 0, y0 + wh / 2, 0);
    // จอแขวน: กรอบโลหะกับขายึดขึ้นคานบน
    { const x0 = u.vid.value.x, y1 = u.vid.value.y, x2 = u.vid.value.z, y3 = u.vid.value.w, b = 0.1, z = 0.02; for (const [w_, h_, a, c] of [[x2 - x0 + b * 2, b, (x0 + x2) / 2, y1 - b / 2], [x2 - x0 + b * 2, b, (x0 + x2) / 2, y3 + b / 2], [b, y3 - y1, x0 - b / 2, (y1 + y3) / 2], [b, y3 - y1, x2 + b / 2, (y1 + y3) / 2]]) add(new T.BoxGeometry(w_, h_, 0.12), dark, a, c, z); for (const q of [0.12, 0.5, 0.88]) add(new T.BoxGeometry(0.05, Math.max(0.05, top - y3), 0.05), steel, mixv(x0, x2, q), (top + y3) / 2, 0.06); }
    // พื้นเวทีมันวาว สะท้อนผนังจอจริงด้วยการยิงรังสีใน shader
    const zEdge = (this.zEdge = this.zFloor(Math.min(H - 6, feet + (H - feet) * 0.55)));
    const floor = add(new T.PlaneGeometry(w * 2.2, zEdge + 0.02), new T.ShaderMaterial({ uniforms: u, vertexShader: 'varying vec3 w;void main(){vec4 q=modelMatrix*vec4(position,1.);w=q.xyz;gl_Position=projectionMatrix*viewMatrix*q;}',
      fragmentShader: `varying vec3 w;uniform vec3 cam;uniform vec4 spot;uniform float fl;${WALL}
      vec3 hit(vec2 h){if(h.y>topY)return vec3(0.);vec2 lo=h-vid.xy,hi=vid.zw-h;float d=min(min(lo.x,lo.y),min(hi.x,hi.y));return d>0.?mix(A,B,.3)*(.1+.1*k)*(solid>.5?1.:.6):wall(h);}
      void main(){vec3 d=normalize(w-cam);vec3 r=vec3(d.x,-d.y,d.z);float q=-w.z/min(r.z,-.01);vec2 h=(w+r*q).xy;float n=sin(w.x*41.)*sin(w.z*57.)*.03;
      float b=.05+w.z*.12;vec3 c=(hit(h+vec2(n,0.))*2.+hit(h+vec2(b,b))+hit(h+vec2(-b,b*2.))+hit(h+vec2(b*.6,b*3.))+hit(h-vec2(b*.6,-b*.4)))/6.;
      float fr=pow(1.-abs(d.y),2.);c*=(.16+.42*fr);c+=vec3(.010,.009,.02);
      vec2 g=abs(fract(vec2(w.x*.8,w.z*1.25))-.5);c*=.72+.28*smoothstep(.5,.482,max(g.x,g.y));
      vec2 sp=(w.xz-spot.xy)/spot.z;float R=length(sp*vec2(1.,1.15));c+=vec3(1.,.9,.74)*(.05+.11*k)*smoothstep(1.,.35,R);c+=mix(A,B,.5)*.1*k*exp(-R*1.7);
      c*=1.-.86*exp(-dot(sp*vec2(2.1,3.2),sp*vec2(2.1,3.2)));c+=vec3(1.,.62,.28)*fl*exp(-abs(w.x)*.12);
      gl_FragColor=vec4(c,1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      }` }), 0, y0, zEdge / 2); floor.rotation.x = -PI / 2;
    // ขอบเวทีเรืองแสง
    this.lipM = new T.MeshBasicMaterial({ color: '#fff' }); add(new T.BoxGeometry(w * 2.2, 0.045, 0.045), this.lipM, 0, y0, zEdge); add(new T.PlaneGeometry(w * 2.2, 2), new T.MeshStandardMaterial({ color: '#0A0A14', roughness: 0.6, metalness: 0.4 }), 0, y0 - 1.02, zEdge);
    this.baseM = new T.MeshBasicMaterial({ color: '#fff' }); add(new T.BoxGeometry(w * 1.02, 0.05, 0.05), this.baseM, 0, y0 + 0.02, 0.03);
    // โครงเหล็กสามเหลี่ยม
    const truss = (len, n, q) => { const l = [], b = (a, c, r) => { const d = c.clone().sub(a), g = new T.CylinderGeometry(r, r, d.length(), 6); g.applyQuaternion(new T.Quaternion().setFromUnitVectors(V(0, 1, 0), d.clone().normalize())); g.translate(...a.clone().add(c).multiplyScalar(0.5).toArray()); l.push(g); }, P = [[-q, -q], [q, -q], [q, q], [-q, q]]; for (const [i, j] of P) b(V(-len / 2, i, j), V(len / 2, i, j), q * 0.17); for (let i = 0; i < n; i++) { const a = -len / 2 + (i * len) / n, c = a + len / n; P.forEach(([p0, p1], e) => { const [r0, r1] = P[(e + 1) % 4]; b(i % 2 ? V(a, p0, p1) : V(a, r0, r1), i % 2 ? V(c, r0, r1) : V(c, p0, p1), q * 0.08); }); } return T.mergeGeometries(l); };
    const zT = 1.3, yT = this.yAt(13, zT), q = clamp(w * 0.011, 0.1, 0.17); add(truss(w * 1.1, Math.round(w * 1.4), q), steel, 0, yT, zT);
    if (!tall || x > 24) for (const e of [-1, 1]) { const tw = truss(yT - y0, Math.round((yT - y0) * 1.5), q * 0.95); tw.rotateZ(PI / 2); add(tw, steel, this.px(e < 0 ? 9 : W - 9, 0.35), (yT + y0) / 2, 0.35); }
    // ลำโพงแขวน
    const lane = Math.max(x - 10, 0), LA = (cxp, dir) => { const g = new T.Group(), bw = clamp(lane * 0.55, 24, 54) * s, bh = bw * 0.36, n = clamp(Math.floor((sh * 0.62 * s) / bh), 5, 11); let yy = Y(y + 6), a = 0, zz = 0.5; for (let i = 0; i < n; i++) { const b = new T.Group(); b.position.set(this.px(cxp, 0.5), yy, zz); b.rotation.set(a, dir * 0.28, 0); add(new T.BoxGeometry(bw, bh * 0.93, bw * 0.55), dark, 0, 0, 0, b); add(new T.BoxGeometry(bw * 0.92, bh * 0.72, 0.01), new T.MeshStandardMaterial({ color: '#05060A', roughness: 0.35, metalness: 0.7 }), 0, 0, bw * 0.278, b); for (const o of [-0.29, 0.29]) add(new T.CylinderGeometry(bh * 0.29, bh * 0.2, 0.02, 20).rotateX(PI / 2), new T.MeshStandardMaterial({ color: '#2A2C38', roughness: 0.6, metalness: 0.3 }), o * bw, 0, bw * 0.286, b); g.add(b); yy -= bh * C(a) ; zz -= bh * S(a) * 0.9; a += 0.028 * (i > 3 ? 1.6 : 0.5); } set.add(g); };
    if (lane > 42) { LA(lane / 2 + 6, 1); if (!tall && cx + ch * 0.36 < W - lane * 0.55 - 14) LA(W - lane / 2 - 6, -1); }
    // มอนิเตอร์และตู้แอมป์
    const wedge = (xx, z) => { const b = 0.62 * (tall ? 0.8 : 1), sh_ = new T.Shape(); sh_.moveTo(-0.26 * b, 0); sh_.lineTo(0.3 * b, 0); sh_.lineTo(0.02 * b, 0.42 * b); sh_.lineTo(-0.26 * b, 0.3 * b); const g = new T.ExtrudeGeometry(sh_, { depth: b * 1.1, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.012, bevelSegments: 2 }); g.translate(0, 0, -b * 0.55); g.rotateY(PI / 2); add(g, dark, xx, y0, z); };
    for (const e of tall ? [cx - ch * 0.42, cx + ch * 0.42] : [x + sw * 0.2, x + sw * 0.55]) { const z = zEdge - 0.42; const xx = this.px(e, z); if (Math.abs(xx) < (w / 2) * (EZ - z) / EZ - 0.3) wedge(xx, z); }
    // หัวไฟหมุนและลำแสง
    this.beams = []; const cone = new T.CylinderGeometry(0.035, 1, 1, 26, 12, true); cone.translate(0, -0.5, 0);
    const head = T.mergeGeometries([new T.CylinderGeometry(0.115, 0.09, 0.24, 16).translate(0, -0.1, 0).toNonIndexed(), new T.SphereGeometry(0.115, 14, 10).translate(0, 0.02, 0).toNonIndexed()]);
    const beam = (bx, by, bz, len, rad, up, i) => {
      const m = new T.ShaderMaterial({ uniforms: { c: { value: new T.Color() }, a: { value: 0 }, t: u.t }, transparent: true, depthWrite: false, blending: T.AdditiveBlending, side: T.DoubleSide,
        vertexShader: 'varying vec3 n,e;varying float v;varying vec3 q;void main(){v=-position.y;vec4 m=modelViewMatrix*vec4(position,1.);n=normalize(normalMatrix*vec3(normal.x,0.,normal.z));e=normalize(-m.xyz);q=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*m;}',
        fragmentShader: 'uniform vec3 c;uniform float a,t;varying vec3 n,e,q;varying float v;void main(){float f=pow(abs(dot(normalize(n),e)),2.6);float s=.78+.22*sin(q.x*1.7+t*.7+sin(q.y*2.1-t*.5)*1.6);float z=pow(1.-v,1.5)*f*s*a;gl_FragColor=vec4(mix(c,vec3(1.),.45*pow(1.-v,8.))*z,1.);}' });
      const piv = new T.Group(); piv.position.set(bx, by, bz); set.add(piv); const o = add(cone, m, 0, 0, 0, piv); o.scale.set(rad, len, rad); o.renderOrder = 3; add(head, dark, 0, 0.02, 0, piv);
      const gl = new T.Sprite(new T.SpriteMaterial({ map: this.softT, transparent: true, depthWrite: false, blending: T.AdditiveBlending })); gl.position.set(0, -0.24, 0.02); gl.scale.setScalar(0.62); gl.renderOrder = 4; piv.add(gl);
      this.beams.push({ piv, m, gl, up, i });
    };
    const n = tall ? 6 : 10, L = (yT - y0) * 1.5;
    for (let i = 0; i < n; i++) beam(this.px(W * ((i + 0.5) / n), zT), yT - 0.28, zT + 0.05, L, tall ? 0.9 : 1.15, false, i);
    for (let i = 0; i < 6; i++) { const e = i < 3 ? -1 : 1; beam(this.px(e < 0 ? W * (0.02 + i * 0.03) : W * (0.98 - (i - 3) * 0.03), 0.6), y0 + 0.2, 0.6, L * 0.95, tall ? 0.55 : 0.7, true, i); }
    // เลเซอร์
    this.lasers = []; for (const e of [-1, 1]) { const g = new T.Group(); g.position.set(this.px(e < 0 ? 4 : W - 4, 0.9), Y(60), 0.9); set.add(g); const m = new T.MeshBasicMaterial({ transparent: true, depthWrite: false, blending: T.AdditiveBlending, color: '#fff' }); const l = []; for (let i = 0; i < 9; i++) { const p = new T.PlaneGeometry(0.022, 16); p.translate(0, -8, 0); l.push(add(p, m, 0, 0, 0, g)); } this.lasers.push({ g, m, l, e }); }
    this.crowd(w);
    // หมอก
    this.fog = Array.from({ length: 7 }, (_, i) => { const m = new T.SpriteMaterial({ map: this.softT2, transparent: true, depthWrite: false, blending: T.AdditiveBlending, opacity: 0.1 }), o = new T.Sprite(m); o.scale.set(w * 0.62, 1.7, 1); o.renderOrder = 2; set.add(o); return { o, m, p: i / 7, i }; });
  }

  /** คนดูหลายแถว ปั้นเป็นหุ่นต่ำ ใช้ instancing ขยับใน shader */
  crowd(w) {
    const { W, H, feet, tall } = this.g, person = (v) => {
      const l = [], bar = (a, b, r0, r1) => { const d = V(...b).sub(V(...a)), g = new T.CapsuleGeometry((r0 + r1) / 2, d.length(), 3, 8); g.applyQuaternion(new T.Quaternion().setFromUnitVectors(V(0, 1, 0), d.normalize())); g.translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2); l.push(g); };
      l.push(new T.SphereGeometry(0.105, 12, 10).scale(0.9, 1.12, 1)); l.push(new T.SphereGeometry(0.115, 12, 8).scale(0.95, 0.95, 1).translate(0, 0.022, 0.022));
      if (v === 1) l.push(new T.SphereGeometry(0.11, 10, 8).scale(1, 1.7, 0.7).translate(0, -0.1, 0.05)); if (v === 2) l.push(new T.SphereGeometry(0.048, 8, 6).translate(0, 0.135, 0.04));
      bar([0, -0.18, 0], [0, -0.1, 0], 0.045, 0.045); l.push(new T.SphereGeometry(0.2, 14, 10).scale(1.08, 0.62, 0.62).translate(0, -0.29, 0)); l.push(new T.CylinderGeometry(0.175, 0.16, 0.7, 12).scale(1, 1, 0.7).translate(0, -0.63, 0));
      const arm = (e, up) => { if (up === 2) { bar([e * 0.2, -0.27, 0], [e * 0.21, -0.12, -0.12], 0.042, 0.036); bar([e * 0.21, -0.12, -0.12], [e * 0.06, 0.1, -0.22], 0.034, 0.028); } else if (up) { bar([e * 0.2, -0.27, 0], [e * 0.27, 0.0, -0.05], 0.042, 0.036); bar([e * 0.27, 0.0, -0.05], [e * 0.21, 0.28, -0.08], 0.034, 0.028); l.push(new T.SphereGeometry(0.04, 8, 6).translate(e * 0.21, 0.335, -0.08)); } else bar([e * 0.2, -0.27, 0], [e * 0.25, -0.62, 0], 0.042, 0.036); };
      const A = [[1, 1], [0, 1], [2, 2], [0, 1], [1, 0]][v]; arm(-1, A[0]); arm(1, A[1]);
      return T.mergeGeometries(l.map((g) => { const o = g.index ? g.toNonIndexed() : g; o.deleteAttribute('uv'); return o; }));
    };
    const mat = (this.crowdM = new T.ShaderMaterial({ uniforms: { ...this.u, jump: (this.jumpU = { value: 0 }) }, vertexShader: 'attribute vec3 ph;uniform float t,k,jump;varying vec3 n;varying float y;varying float d;void main(){vec3 p=position;y=p.y;float b=t*5.97+ph.x*.7;float hop=abs(sin(b))*(.045*k+.12*jump);float sw=sin(t*2.98+ph.x*.5)*.05*k;p.x+=sw*(p.y+1.);p.z+=sin(b)*.02*k;p.y+=hop;vec4 w=instanceMatrix*vec4(p,1.);n=normalize(normalMatrix*mat3(instanceMatrix)*normal);d=ph.z;gl_Position=projectionMatrix*modelViewMatrix*w;}',
      fragmentShader: 'uniform vec3 A,B;uniform float k,beat,fl;varying vec3 n;varying float y,d;void main(){vec3 q=normalize(n);float r=pow(1.-abs(q.z),2.4);float up=smoothstep(-.1,1.,q.y);vec3 c=vec3(.006,.006,.013)+mix(A,B,smoothstep(-.7,.7,q.x))*(r*.42*up+up*.012)*(.3+.75*k)*(1.-d*.35)+vec3(1.,.65,.3)*fl*up*.16;c*=smoothstep(-.95,-.1,y)*.85+.15;gl_FragColor=vec4(c,1.);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}' }));
    const rows = [], band = H - feet; // แถวหน้าใกล้กล้อง หัวอยู่ต่ำกว่า
    for (const [z, py, sc, gap] of [[4.0, feet + band * 0.62, 0.56, 0.36], [4.7, feet + band * 0.76, 0.64, 0.42], [5.4, feet + band * 0.92, 0.74, 0.5]]) { const kz = (EZ - z) / EZ, ww = w * kz, f = clamp((band * this.sc) / 0.92, 0.55, 1.5) * sc; for (let x = -ww / 2 - 0.3; x < ww / 2 + 0.4; x += gap * f * 1.05) rows.push([x + rand(-0.05, 0.05), this.yAt(py, z) + rand(-0.05, 0.03) * f, z + rand(-0.15, 0.15), f * rand(0.92, 1.08), (5.4 - z) / 1.4]); }
    const by = [0, 1, 2, 3, 4].map(() => []); rows.forEach((r) => by[Math.floor(Math.random() * 5)].push(r)); const M = new T.Matrix4(), ph = [], glow = [];
    by.forEach((list, v) => {
      if (!list.length) return; const g = person(v), P = new Float32Array(list.length * 3), o = new T.InstancedMesh(g, mat, list.length);
      list.forEach((r, i) => { M.compose(V(r[0], r[1], r[2]), new T.Quaternion().setFromEuler(new T.Euler(0, rand(-0.25, 0.25), 0)), V(r[3], r[3], r[3])); o.setMatrixAt(i, M); const f = Math.random() * 6.28; P.set([f, v, r[4]], i * 3); if (v === 2) ph.push([...r, f]); if (v === 0 || v === 3) if (Math.random() < 0.7) glow.push([...r, f]); });
      g.setAttribute('ph', new T.InstancedBufferAttribute(P, 3)); o.frustumCulled = false; this.set.add(o);
    });
    // จอมือถือและแท่งไฟ
    const lit = (g, list, color, dx, dy, dz, tilt) => { if (!list.length) return null; const o = new T.InstancedMesh(g, new T.MeshBasicMaterial({ color }), list.length); o.userData = { list, dx, dy, dz, tilt }; o.frustumCulled = false; this.set.add(o); return o; };
    this.phones = lit(new T.BoxGeometry(0.2, 0.115, 0.012), ph.slice(0, 16), new T.Color('#9DB4FF').multiplyScalar(0.5), 0, 0.15, -0.23, 0);
    this.sticks = lit(new T.CapsuleGeometry(0.017, 0.24, 3, 8), glow, '#ffffff', 0.21, 0.47, -0.09, 1);
    if (this.sticks) glow.forEach((_, i) => this.sticks.setColorAt(i, COL[[1, 3, 4, 0, 7][i % 5]].clone().multiplyScalar(2.2)));
  }

  particles() {
    this.softT = soft(3, 1); this.softT2 = soft(2);
    // ประกายพลุ
    const N = (this.N = 900), g = new T.BufferGeometry(); this.sp = Array.from({ length: N }, () => ({ life: 0 })); this.spI = 0;
    g.setAttribute('position', new T.BufferAttribute(new Float32Array(N * 3), 3).setUsage(T.DynamicDrawUsage)); g.setAttribute('color', new T.BufferAttribute(new Float32Array(N * 3), 3).setUsage(T.DynamicDrawUsage));
    this.sparks = new T.Points(g, new T.PointsMaterial({ size: 0.15, map: this.softT, vertexColors: true, transparent: true, depthWrite: false, blending: T.AdditiveBlending })); this.sparks.frustumCulled = false; this.sparks.renderOrder = 6; this.s.add(this.sparks);
    // คอนเฟตติ
    this.paper = new T.InstancedMesh(new T.PlaneGeometry(0.1, 0.16), new T.MeshStandardMaterial({ side: T.DoubleSide, roughness: 0.35, metalness: 0.3, emissiveIntensity: 0.2 }), 260); this.paper.frustumCulled = false; this.paper.visible = false; this.s.add(this.paper);
    this.pp = Array.from({ length: 260 }, (_, i) => { this.paper.setColorAt(i, COL[[0, 1, 3, 4, 5, 7][i % 6]]); return { on: false, p: V(0, -99, 0), v: V(0, 0, 0), r: V(0, 0, 0), w: V(0, 0, 0) }; });
    // ควัน CO2
    this.puffs = Array.from({ length: 44 }, () => { const m = new T.SpriteMaterial({ map: this.softT2, transparent: true, depthWrite: false, opacity: 0, color: '#DCE4FF' }), o = new T.Sprite(m); o.visible = false; o.renderOrder = 5; this.s.add(o); return { o, m, life: 0, v: V(0, 0, 0) }; }); this.puI = 0;
    this.jets = []; this.fl = 0;
  }
  /** ตำแหน่งยิงเอฟเฟกต์: ชิดสองข้างจอวิดีโอ ให้เห็นเต็ม ไม่ถูกจอบัง */
  sides() { const { W, tall, x, sw } = this.g; return tall ? [Math.max(10, x * 0.5), Math.min(W - 10, W - x * 0.5)] : [Math.max(14, x * 0.62), x + sw + Math.max(10, x * 0.3)]; }
  /** เอฟเฟกต์: fire พลุ, smoke ควัน, paper คอนเฟตติ */
  fx(k) {
    if (!this.g) return;
    if (k === 'smoke') for (const px of this.sides()) this.jets.push({ k, x: this.px(px, 1), z: 1, t: 0, d: 0.9 });
    if (k === 'fire') { const { W } = this.g, xs = this.g.tall ? [0.2, 0.8] : [0.03, 0.97]; for (const q of [...this.sides().map((p) => p / W), ...xs]) this.jets.push({ k, x: this.px(W * q, 0.8), z: 0.8, t: 0, d: 1.7 }); this.fl = 1; }
    if (k === 'paper') { this.paper.visible = true; const { W, H } = this.g; this.pp.forEach((o, i) => { const e = i % 2 ? 1 : -1, z = rand(0.6, 3.4); o.on = true; o.p.set(this.px(e < 0 ? 0 : W, z), this.yAt(H * 0.75, z), z); o.v.set(-e * rand(0.4, 1) * W * this.sc * 0.62, rand(4.2, 8.5), rand(-0.3, 0.5)); o.r.set(rand(0, 6), rand(0, 6), rand(0, 6)); o.w.set(rand(-9, 9), rand(-9, 9), rand(-6, 6)); }); }
    if (k === 'cheer') this.jumpT = this.t;
  }
  spark(x, y, z, vx, vy, vz, life, c) { const o = this.sp[(this.spI = (this.spI + 1) % this.N)]; Object.assign(o, { x, y, z, vx, vy, vz, life, max: life, c }); }

  // ---------- วาดหนึ่งเฟรม ----------
  frame(dt, live, voice, interval) {
    if (!this.g || this.lost) return;
    this.t += dt; const { t, u } = this, { W, H, tall } = this.g, B = t * PI * 2 * 0.95;
    this.k += ((live ? 1 : 0.4) - this.k) * Math.min(1, dt * 1.8); this.voice += (voice - this.voice) * 0.3; const k = this.k, beat = Math.max(0, C(B)) ** 3 * k;
    // ชุดสีไฟ
    const c = Math.floor(t / CUE), f = clamp(((t / CUE) % 1) / 0.08, 0, 1), P = CUES[(c + CUES.length - 1) % CUES.length], N = CUES[c % CUES.length];
    u.A.value.lerpColors(COL[P[0]], COL[N[0]], f); u.B.value.lerpColors(COL[P[1]], COL[N[1]], f); const A = u.A.value, D = u.B.value;
    if (c !== this.cue) { this.cue = c; if (live && c % 5 === 4) this.fx('fire'); else if (live && c % 5 === 2) this.fx('smoke'); }
    u.t.value = t; u.k.value = k; u.beat.value = beat; u.voice.value = this.voice; this.fl *= Math.exp(-dt * 1.6); u.fl.value = this.fl * 0.8 * (0.8 + 0.2 * Math.random());
    this.rim[0].color.copy(A).lerp(COL[5], 0.12); this.rim[1].color.copy(D).lerp(COL[5], 0.12); this.rim.forEach((l) => { l.intensity = (3.6 + 2.2 * beat) * (0.45 + 0.55 * k); }); this.key.intensity = 1.5 + 0.55 * k;
    this.flash.position.set(0, this.floorY + 2, 2.5); this.flash.intensity = this.fl * 26; this.lipM.color.copy(A).multiplyScalar(0.35 + 0.75 * k); this.baseM.color.copy(D).multiplyScalar(0.3 + 0.6 * k);
    // กล้อง: ลอยช้า ๆ + ลากนิ้วหมุนมุมได้
    this.drag.x += (this.look.x - this.drag.x) * Math.min(1, dt * 5); this.drag.y += (this.look.y - this.drag.y) * Math.min(1, dt * 5);
    const mv = live ? 1 : 0.6; this.eye.set((S(t * 0.21) * 1.15 * mv + this.drag.x * 2.6) * (tall ? 0.7 : 1), this.ey0 + S(t * 0.17 + 1) * 0.28 * mv + this.drag.y * 1.1, EZ + S(t * 0.13) * 0.7 * mv); this.project();
    this.hero?.update(dt, voice, live);
    // ลำแสง
    const n = tall ? 6 : 10, mode = c % 4;
    for (const b of this.beams) {
      const i = b.i, m = (i - (n - 1) / 2) / n; let rz, rx;
      if (b.up) { const e = i < 3 ? 1 : -1; rz = PI - e * (0.14 + (i % 3) * 0.17 + 0.17 * S(t * 0.75 + i)); rx = 0.05; }
      else { rz = mode === 0 ? S(t * 0.7 + i * 0.6) * 0.45 : mode === 1 ? m * 1.5 * S(t * 0.5) : mode === 2 ? S(t * 0.9) * 0.5 * (i % 2 ? 1 : -1) : m * -0.9 + S(t * 1.3 + i) * 0.13; rx = -0.03 + 0.03 * S(t * 0.6 + i * 0.4); }
      b.piv.rotation.set(rx, 0, rz); const col = (i % 2 ? D : A); b.m.uniforms.c.value.copy(col); const st = mode === 3 && live ? (Math.floor(t * 7.6 + i * 1.7) % 3 ? 1 : 0.25) : 1;
      const land = b.piv.position.x + S(b.up ? PI - rz : rz) * (b.up ? 1 : 1) * 4 * this.hs * 0.5, near = Math.exp(-(((land - this.hx) / (0.62 * this.hs)) ** 2)); // ไม่ให้ลำแสงบังตัวละครจนซีด
      b.m.uniforms.a.value = (0.5 + 0.35 * beat) * k * st * (b.up ? 0.7 : 1) * (1 - 0.8 * near); b.gl.material.color.copy(col).lerp(COL[5], 0.4).multiplyScalar((0.35 + 1.1 * k) * st);
    }
    const on = live && (c % 3 === 1) ? 1 : 0; this.lz = (this.lz ?? 0) + (on - (this.lz ?? 0)) * Math.min(1, dt * 3);
    for (const { g, m, l, e } of this.lasers) { g.visible = this.lz > 0.02; m.color.copy(D).lerp(COL[5], 0.1).multiplyScalar(0.7 * this.lz); l.forEach((o, i) => { o.rotation.z = e * -1 * (0.35 + i * 0.1 * (0.7 + 0.5 * S(t * 0.9)) + 0.25 * S(t * 0.6)) * -1; }); }
    const w = W * this.sc; for (const q of this.fog) { const x = (((q.p + t * 0.012 * (1 + (q.i % 3) * 0.4)) % 1) - 0.5) * w * 1.6; q.o.position.set(x, this.floorY + 0.28 + 0.1 * S(t * 0.4 + q.i), 0.4 + (q.i % 4) * 0.62); q.m.color.copy(q.i % 2 ? A : D); q.m.opacity = 0.1 + 0.13 * k; }
    // คนดู
    const J = this.jumpT !== undefined ? clamp(1 - (t - this.jumpT) / 2.6, 0, 1) : 0; this.jumpU.value += (J - this.jumpU.value) * 0.2; const M = new T.Matrix4(), Q = new T.Quaternion(), E = new T.Euler();
    for (const o of [this.phones, this.sticks]) if (o) { const { list, dx, dy, dz, tilt } = o.userData; list.forEach((r, i) => { const hop = Math.abs(S(t * 5.97 + r[5] * 0.7)) * (0.045 * k + 0.12 * this.jumpU.value), sw = S(t * 2.98 + r[5] * 0.5) * 0.05 * k * (dy + 1); E.set(tilt ? 0 : -0.1, 0, tilt ? S(t * 2.98 + r[5] * 0.5) * -0.35 * k - 0.12 : 0.03); M.compose(V(r[0] + (dx + sw) * r[3], r[1] + (dy + hop) * r[3], r[2] + dz * r[3]), Q.setFromEuler(E), V(r[3], r[3], r[3])); o.setMatrixAt(i, M); }); o.instanceMatrix.needsUpdate = true; }
    this.simulate(dt);
    if (this.composer) this.composer.render(dt); else this.r.render(this.s, this.cam);
    // เครื่องช้า: ลดคุณภาพเองทีละขั้น
    if (this.auto && interval && interval < 400) { this.count++; this.slow += interval; if (this.count >= 45) { const a = this.slow / this.count; this.count = this.slow = 0; this.avg = a; if (a > 30 && this.level > 0 && this.t > 1.5) { this.level--; this.resize(); } } }
  }
  project() {
    const { W, H } = this.g, s = this.sc, n = 0.5, e = this.eye, q = n / e.z, m = this.cam; m.position.copy(e); m.rotation.set(0, 0, 0); m.updateMatrixWorld();
    m.near = n; m.far = 60; m.projectionMatrix.makePerspective((-W * s / 2 - e.x) * q, (W * s / 2 - e.x) * q, (H * s / 2 - e.y) * q, (-H * s / 2 - e.y) * q, n, 60, m.coordinateSystem); m.projectionMatrixInverse.copy(m.projectionMatrix).invert();
  }
  simulate(dt) {
    const y0 = this.floorY, up = this.Y(20) - y0;
    for (const j of this.jets) { j.t += dt; if (j.k === 'fire') { for (let i = 0; i < 7; i++) this.spark(j.x + rand(-0.03, 0.03), y0 + 0.1, j.z, rand(-0.55, 0.55), up * rand(1.25, 1.95), rand(-0.2, 0.5), rand(0.55, 1.05), Math.random() < 0.75 ? 4 : 5); } else { const p = this.puffs[(this.puI = (this.puI + 1) % this.puffs.length)]; p.life = p.max = rand(0.8, 1.3); p.o.position.set(j.x, y0 + 0.2, j.z); p.v.set(rand(-0.25, 0.25), up * rand(0.9, 1.35), 0.1); } } this.jets = this.jets.filter((j) => j.t < j.d);
    const P = this.sparks.geometry.attributes.position, Cc = this.sparks.geometry.attributes.color; let any = false;
    this.sp.forEach((o, i) => { if (o.life > 0) { any = true; o.life -= dt; o.vy -= 7.5 * dt; o.x += o.vx * dt; o.y += o.vy * dt; o.z += o.vz * dt; if (o.y < y0 + 0.03) { o.y = y0 + 0.03; o.vy *= -0.3; o.vx *= 0.6; } const a = clamp(o.life / o.max, 0, 1) * 2.4, c = COL[o.c]; P.setXYZ(i, o.x, o.y, o.z); Cc.setXYZ(i, c.r * a, c.g * a * 0.9, c.b * a * 0.8); } else { P.setXYZ(i, 0, -99, 0); } }); this.sparks.visible = any; P.needsUpdate = Cc.needsUpdate = true;
    for (const p of this.puffs) { p.life -= dt; p.o.visible = p.life > 0; if (p.life > 0) { p.v.multiplyScalar(Math.exp(-dt * 2.2)); p.o.position.addScaledVector(p.v, dt); const a = 1 - p.life / p.max; p.o.scale.setScalar(0.3 + a * 2.1); p.m.opacity = (1 - a) * 0.22; } }
    if (this.paper.visible) { let on = false; const M = new T.Matrix4(), Q = new T.Quaternion(), E = new T.Euler(), one = V(1, 1, 1), off = V(0, 0, 0); this.pp.forEach((o, i) => { if (o.on) { o.v.y = Math.max(-1.5, o.v.y - 9 * dt); o.v.x *= Math.exp(-dt * 1.3); o.p.addScaledVector(o.v, dt); o.p.x += S(this.t * 3 + i) * 0.35 * dt; o.r.addScaledVector(o.w, dt); if (o.p.y < y0 - (o.p.z > this.zEdge ? 1.5 : 0)) o.on = false; else on = true; } M.compose(o.p, Q.setFromEuler(E.set(o.r.x, o.r.y, o.r.z)), o.on ? one : off); this.paper.setMatrixAt(i, M); }); this.paper.instanceMatrix.needsUpdate = true; this.paper.visible = on; }
  }
  /** ยอมรับผลเมื่อออกจากห้อง: หยุดวาด แต่เก็บไว้ใช้ซ้ำ */
  detach() { this.canvas.remove(); }
}

/** ตัวอย่างตัวละครหมุนได้ในหน้าต่างแต่งตัว */
export class HeroPreview {
  constructor(box, cfg) {
    this.r = new T.WebGLRenderer({ antialias: true, alpha: true }); this.r.toneMapping = T.ACESFilmicToneMapping; this.r.toneMappingExposure = 1.1; this.r.setPixelRatio(Math.min(2, devicePixelRatio)); box.replaceChildren(this.r.domElement); this.box = box;
    this.s = new T.Scene(); this.s.environment = studioEnv(this.r); this.s.environmentIntensity = 0.7; this.cam = new T.PerspectiveCamera(24, 1, 0.1, 30);
    for (const [c, i, x, y, z] of [['#FFF0DA', 2.4, 1.5, 3, 4], ['#7C4AFF', 4.5, -3, 2.5, -2], ['#FF3EA5', 4, 3, 2, -2]]) { const l = new T.DirectionalLight(c, i); l.position.set(x, y, z); this.s.add(l); }
    this.hero = new Hero(cfg); this.s.add(this.hero.root); this.yaw = 0.15; this.last = 0;
    let px = null; box.addEventListener('pointerdown', (e) => { px = e.clientX; box.setPointerCapture(e.pointerId); }); box.addEventListener('pointermove', (e) => { if (px !== null) { this.yaw += (e.clientX - px) * 0.012; px = e.clientX; } }); box.addEventListener('pointerup', () => { px = null; });
  }
  set(cfg) { this.hero.set(cfg); }
  draw(t) {
    const w = this.box.clientWidth, h = this.box.clientHeight; if (!w || !h) return; if (this.w !== w || this.h !== h) { this.w = w; this.h = h; this.r.setSize(w, h, false); this.cam.aspect = w / h; this.cam.updateProjectionMatrix(); }
    const dt = Math.min(0.05, Math.max(0, t - this.last)); this.last = t; this.hero.update(dt, Math.max(0, S(t * 7)) * 0.4, true); this.hero.root.rotation.y = this.yaw;
    const d = Math.max(1.02 / Math.tan(0.2094), 0.78 / Math.tan(0.2094) / this.cam.aspect); this.cam.position.set(0.06, 1.05, d); this.cam.lookAt(0.06, 0.96, 0); this.r.render(this.s, this.cam);
  }
  destroy() { this.hero.dispose(); this.r.dispose(); this.r.forceContextLoss(); }
}
