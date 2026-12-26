// ตัวเปลี่ยนคีย์เพลงแบบเรียลไทม์ (AudioWorklet)
// หลักการ: อ่านบัฟเฟอร์ด้วยความเร็วต่างจากตอนเขียน แล้วกระโดดกลับ/ไปข้างหน้า
// ณ จุดที่รูปคลื่นเหมือนกันที่สุด (cross-correlation) พร้อม crossfade เพื่อไม่ให้สะดุด
// เก็บเป็นข้อความเพื่อโหลดผ่าน Blob URL ได้ทั้งแบบโฮสต์จริงและไฟล์เดียว
export const PITCH_WORKLET = `
const SIZE = 16384, MASK = SIZE - 1, FADE = 512;
class PitchShift extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return [{ name: 'ratio', defaultValue: 1, minValue: 0.5, maxValue: 2, automationRate: 'k-rate' }];
  }
  constructor() {
    super();
    this.buf = [new Float32Array(SIZE), new Float32Array(SIZE)];
    this.w = 0;            // ตำแหน่งเขียน
    this.d = 2400;         // ระยะห่างหัวอ่านจากหัวเขียน
    this.d2 = 0;           // หัวอ่านใหม่ระหว่าง crossfade
    this.fade = 0;
    this.port.onmessage = (e) => { if (e.data === 'close') this.dead = true; };
  }
  at(ch, delay) {
    const p = this.w - delay, i = Math.floor(p), f = p - i, b = this.buf[ch];
    const a = b[i & MASK];
    return a + (b[(i + 1) & MASK] - a) * f;
  }
  // หาระยะกระโดด J ที่ทำให้คลื่นต่อกันสนิทที่สุด (dir=+1 ถอยไปอดีต, -1 เข้าใกล้ปัจจุบัน)
  splice(dir, min) {
    const L = this.buf[0], R = this.buf[1];
    const base = Math.floor(this.w - this.d);
    const lo = 220, hi = dir > 0 ? 1500 : Math.min(1500, Math.floor(this.d - min));
    const score = (j, step) => {
      let xy = 0, yy = 1e-9;
      const q = base - dir * j;
      for (let k = 0; k < FADE; k += step) {
        const x = L[(base + k) & MASK] + R[(base + k) & MASK];
        const y = L[(q + k) & MASK] + R[(q + k) & MASK];
        xy += x * y; yy += y * y;
      }
      return xy / Math.sqrt(yy);
    };
    let best = lo, top = -Infinity;
    for (let j = lo; j <= hi; j += 4) { const s = score(j, 4); if (s > top) { top = s; best = j; } }
    const c = best; top = -Infinity;
    for (let j = Math.max(lo, c - 4); j <= Math.min(hi, c + 4); j++) { const s = score(j, 2); if (s > top) { top = s; best = j; } }
    return best;
  }
  process(inputs, outputs, params) {
    if (this.dead) return false;
    const inp = inputs[0], out = outputs[0], r = params.ratio[0];
    const l = inp[0], rr = inp[1] || inp[0], n = out[0].length;
    const min = FADE * Math.max(1, r) + 16, max = 4200;
    for (let i = 0; i < n; i++) {
      this.buf[0][this.w & MASK] = l ? l[i] : 0;
      this.buf[1][this.w & MASK] = rr ? rr[i] : 0;
      this.w++;
      if (!this.fade && r !== 1) {
        if (r > 1 && this.d < min) { this.d2 = this.d + this.splice(1, min); this.fade = FADE; }
        else if (r < 1 && this.d > max) { this.d2 = this.d - this.splice(-1, min); this.fade = FADE; }
      }
      let a = this.at(0, this.d), b = this.at(1, this.d);
      if (this.fade) {
        const g = 0.5 + 0.5 * Math.cos(Math.PI * this.fade / FADE); // 0 -> 1
        a = a * (1 - g) + this.at(0, this.d2) * g;
        b = b * (1 - g) + this.at(1, this.d2) * g;
        this.d2 += 1 - r;
        if (--this.fade === 0) this.d = this.d2 - (1 - r);
      }
      this.d += 1 - r;
      out[0][i] = a;
      if (out[1]) out[1][i] = b;
    }
    return true;
  }
}
registerProcessor('pitch-shift', PitchShift);
`;
