// เสียงประกอบเวที สร้างด้วยโค้ดทั้งหมด: เฮ ปรบมือ พลุ ควัน และลูกโซโล่พิณ (ทำนองแต่งเอง)
import { settings } from './store.js';
let ctx = null, out = null;
const cache = {};
function ready() {
  const AC = globalThis.AudioContext || globalThis.webkitAudioContext;
  if (!AC) return false;
  if (!ctx) { ctx = new AC(); out = ctx.createDynamicsCompressor(); out.connect(ctx.destination); }
  if (ctx.state === 'suspended') ctx.resume().catch(() => { /* รอแตะครั้งแรก */ });
  return true;
}
const TAU = Math.PI * 2, R = () => Math.random() * 2 - 1;
const MAKE = {
  // เสียงเฮ: ลมหายใจฝูงชน + เสียง "วู้" หลายคน + ปรบมือ
  cheer(sr, L, S) {
    for (let v = 0; v < 26; v++) {
      const f0 = 230 + Math.random() * 420, st = Math.random() * 0.7, len = 0.9 + Math.random() * 1.7, pan = Math.random(), a = 0.016 + Math.random() * 0.018, up = 1.12 + Math.random() * 0.5, vib = 4 + Math.random() * 3; let ph = 0;
      for (let i = 0; i < len * sr; i++) { const t = i / sr, k = t / len, n = Math.floor(st * sr) + i; if (n >= L.length) break; ph += (TAU * f0 * (1 + (up - 1) * Math.sin(k * 2.6)) * (1 + 0.012 * Math.sin(TAU * vib * t))) / sr; const e = Math.min(1, t * 7) * (1 - k) ** 0.8, y = (Math.sin(ph) + 0.55 * Math.sin(2 * ph) + 0.3 * Math.sin(3 * ph) + 0.12 * Math.sin(5 * ph)) * e * a; L[n] += y * (1 - pan * 0.7); S[n] += y * (0.3 + pan * 0.7); }
    }
    for (const B of [L, S]) { let a = 0, b = 0; for (let i = 0; i < B.length; i++) { const t = i / sr, e = Math.min(1, t * 3) * Math.max(0, 1 - t / 3.4) ** 1.2; a += 0.22 * (R() - a); b += 0.035 * (a - b); B[i] += (a - b) * 0.62 * e; } }
    MAKE.clap(sr, L, S, 0.5);
  },
  clap(sr, L, S, amp = 1) {
    const T = L.length / sr;
    for (let c = 0; c < 420; c++) { const st = Math.random() ** 1.3 * T * 0.9, e0 = Math.min(1, st * 5) * (1 - st / T) * amp * (0.06 + Math.random() * 0.1), pan = Math.random(), f = 900 + Math.random() * 1500; let y1 = 0, y2 = 0; const r = 0.93, k = 2 * r * Math.cos((TAU * f) / sr); for (let i = 0; i < 0.022 * sr; i++) { const n = Math.floor(st * sr) + i; if (n >= L.length) break; const x = R() * Math.exp(-i / (0.0035 * sr)) + k * y1 - r * r * y2; y2 = y1; y1 = x; L[n] += x * e0 * (1 - pan * 0.6); S[n] += x * e0 * (0.4 + pan * 0.6); } }
  },
  boom(sr, L, S) {
    let ph = 0, a = 0;
    for (let i = 0; i < L.length; i++) { const t = i / sr; ph += (TAU * (38 + 95 * Math.exp(-t * 16))) / sr; a += 0.12 * (R() - a); const y = Math.sin(ph) * Math.exp(-t * 4.2) * 0.75 + a * Math.exp(-t * 7) * 0.9 + R() * Math.exp(-t * 3) * 0.05 * (Math.random() < 0.06 ? 6 : 0.4); L[i] += y; S[i] += y; }
  },
  smoke(sr, L, S) { for (const B of [L, S]) { let a = 0; for (let i = 0; i < B.length; i++) { const t = i / sr; a += 0.45 * (R() - a); B[i] += (R() - a) * 0.22 * Math.min(1, t * 40) * Math.exp(-t * 2.4); } } },
  // สายพิณแบบ Karplus-Strong เพนทาโทนิก ลา
  phin(sr, L, S) {
    const N = [0, 3, 5, 7, 10, 12, 15, 17, 19], hz = (d) => 220 * 2 ** (N[d] / 12), q = 0.112, tune = [5, 6, 7, 8, 7, 6, 5, 4, 5, 5, 6, 5, 4, 3, 2, 3, 4, 5, 7, 6, 5, 4, 3, 2, 3, 3, 5, 5];
    const pluck = (f, st, len, amp) => { const n = Math.round(sr / f), b = Float32Array.from({ length: n }, R); let p = 0, lp = 0; for (let i = 0; i < len * sr; i++) { const k = Math.floor(st * sr) + i; if (k >= L.length) break; const y = b[p], z = b[(p + 1) % n]; b[p] = (y * 0.52 + z * 0.48) * 0.9965; p = (p + 1) % n; lp += 0.5 * (y - lp); const o = Math.tanh(lp * 2.6) * amp * Math.min(1, (len - i / sr) * 14); L[k] += o; S[k] += o * 0.86; } };
    tune.forEach((d, i) => { pluck(hz(d), i * q, i === tune.length - 1 ? 1.2 : q * 1.7, 0.3); if (i % 4 === 0) pluck(110, i * q, 0.5, 0.17); if (i % 2 && i > 15) pluck(hz(d), i * q + q / 2, q, 0.2); });
  },
};
const LEN = { cheer: 3.4, clap: 2.6, boom: 1.6, smoke: 1.8, phin: 4.4 };
/** เล่นเสียงประกอบ ดังตามระดับเสียงของแอป */
export function sfx(name, gain = 1, when = 0) {
  if (!settings.crowd || !ready()) return;
  const b = (cache[name] ??= (() => { const b = ctx.createBuffer(2, Math.round(LEN[name] * ctx.sampleRate), ctx.sampleRate), l = new Float32Array(b.length), r = new Float32Array(b.length); MAKE[name](ctx.sampleRate, l, r); b.copyToChannel(l, 0); b.copyToChannel(r, 1); return b; })());
  const s = ctx.createBufferSource(), g = ctx.createGain();
  s.buffer = b; g.gain.value = gain * (settings.volume / 100) * 0.8; s.connect(g).connect(out); s.start(ctx.currentTime + when);
}
export const soundInfo = () => ({ state: ctx?.state, made: Object.fromEntries(Object.entries(cache).map(([k, b]) => { const d = b.getChannelData(0); let m = 0; for (const v of d) m = Math.max(m, Math.abs(v)); return [k, +m.toFixed(2)]; })) });
