// เครื่องเสียงสำหรับเพลงจากไฟล์ในเครื่อง (Web Audio API)
// <audio> → [เปลี่ยนคีย์] → [ลดเสียงร้อง] → EQ → Echo/Reverb → ระดับเสียง → Limiter → ลำโพง
// ใช้กับ YouTube ไม่ได้ เพราะ YouTube ไม่ให้เว็บเข้าถึงเสียงของวิดีโอ
import { PITCH_WORKLET } from './pitch-worklet.js';
import { settings } from './store.js';

export const el = new Audio();
el.preload = 'auto';
el.preservesPitch = true;

const AC = globalThis.AudioContext || globalThis.webkitAudioContext;
export const support = { mixer: !!AC, pitch: !!AC && 'AudioWorkletNode' in globalThis };

let ctx = null, g = null, url = null;
let semis = 0, cut = false, pitchState = 'idle';

const ramp = (p, v) => p.setTargetAtTime(v, ctx.currentTime, 0.015);
function impulse(seconds = 2.4) {
  const len = Math.floor(ctx.sampleRate * seconds), buf = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch);
    let lp = 0;
    for (let i = 0; i < len; i++) { const t = i / len; lp += (0.75 - 0.6 * t) * ((Math.random() * 2 - 1) - lp); d[i] = lp * (1 - t) ** 2.6; }
  }
  return buf;
}
function build() {
  ctx = new AC({ latencyHint: 'playback' });
  const gain = (v = 1) => { const n = ctx.createGain(); n.gain.value = v; return n; };
  const filter = (type, f, q) => { const n = ctx.createBiquadFilter(); n.type = type; n.frequency.value = f; if (q) n.Q.value = q; return n; };
  g = {
    src: ctx.createMediaElementSource(el), pre: gain(), keep: gain(), cut: gain(0), sum: gain(),
    bass: filter('lowshelf', 180), mid: filter('peaking', 1400, 0.8), treble: filter('highshelf', 4200), out: gain(),
    echo: gain(0), back: gain(0), reverb: gain(0), master: gain(settings.volume / 100), limiter: ctx.createDynamicsCompressor(), meter: ctx.createAnalyser(),
  };
  g.src.connect(g.pre);
  // ลดเสียงร้อง: ลบสิ่งที่ดังเท่ากันสองข้าง (เสียงร้องมักอยู่ตรงกลาง) แล้วเติมเบสกับประกายเสียงแหลมกลับ
  g.pre.channelCount = 2; g.pre.channelCountMode = 'explicit';
  const split = ctx.createChannelSplitter(2), side = gain(), inv = gain(-1), mono = gain(0.5);
  for (const n of [side, inv, mono]) { n.channelCount = 1; n.channelCountMode = 'explicit'; }
  g.pre.connect(g.keep).connect(g.sum);
  g.pre.connect(split);
  split.connect(side, 0); split.connect(inv, 1).connect(side);
  split.connect(mono, 0); split.connect(mono, 1);
  side.connect(g.cut);
  const l1 = filter('lowpass', 140), l2 = filter('lowpass', 140), h1 = filter('highpass', 9000), h2 = filter('highpass', 9000);
  mono.connect(l1).connect(l2).connect(g.cut);
  mono.connect(h1).connect(h2).connect(g.cut);
  g.cut.connect(g.sum);

  g.sum.connect(g.bass).connect(g.mid).connect(g.treble).connect(g.out);
  const delay = ctx.createDelay(1), damp = filter('lowpass', 3200), conv = ctx.createConvolver();
  delay.delayTime.value = 0.29;
  conv.buffer = impulse();
  g.echo.connect(delay).connect(damp).connect(g.out);
  damp.connect(g.back).connect(delay);
  g.reverb.connect(conv).connect(g.out);
  const c = g.limiter;
  c.threshold.value = -3; c.knee.value = 3; c.ratio.value = 16; c.attack.value = 0.002; c.release.value = 0.12;
  g.out.connect(g.master).connect(c).connect(ctx.destination);
  c.connect(g.meter);
  applyMix(); applyCut(); applyKey();
}
/** สร้าง/ปลุกเครื่องเสียง ต้องมาจากการกดของผู้ใช้ */
export async function wake() {
  if (!AC) return;
  if (!ctx) build();
  if (ctx.state !== 'running') await ctx.resume();
}
export const nodes = () => ({ ...g, ctx });

let echoOn = false, revOn = false;
export function applyMix() {
  if (!g) return;
  const m = settings.mix;
  ramp(g.bass.gain, m.bass); ramp(g.mid.gain, m.mid); ramp(g.treble.gain, m.treble);
  ramp(g.echo.gain, m.echo * 0.8); ramp(g.back.gain, m.echo * 0.55); ramp(g.reverb.gain, m.reverb * 1.4);
  // ถอดเอฟเฟกต์ที่ไม่ได้ใช้ ประหยัด CPU มือถือ
  if (m.echo > 0 !== echoOn) { echoOn = !echoOn; echoOn ? g.treble.connect(g.echo) : g.treble.disconnect(g.echo); }
  if (m.reverb > 0 !== revOn) { revOn = !revOn; revOn ? g.treble.connect(g.reverb) : g.treble.disconnect(g.reverb); }
}
export function setVolume(v) { if (g) ramp(g.master.gain, v / 100); else el.volume = AC ? 1 : v / 100; }
export function setCut(on) { cut = on; applyCut(); }
function applyCut() { if (g) { ramp(g.keep.gain, cut ? 0 : 1); ramp(g.cut.gain, cut ? 1 : 0); } }
export function setSpeed(v) { el.defaultPlaybackRate = v; el.playbackRate = v; }
export function setKey(v) { semis = v; return applyKey(); }
async function applyKey() {
  if (!g || !support.pitch) return;
  if (semis && pitchState === 'idle') {
    pitchState = 'loading';
    const u = URL.createObjectURL(new Blob([PITCH_WORKLET], { type: 'text/javascript' }));
    try {
      await ctx.audioWorklet.addModule(u);
      g.pitch = new AudioWorkletNode(ctx, 'pitch-shift', { outputChannelCount: [2], channelCount: 2, channelCountMode: 'explicit' });
      pitchState = 'ready';
    } catch { pitchState = 'off'; support.pitch = false; } finally { URL.revokeObjectURL(u); }
  }
  if (pitchState !== 'ready') return;
  if (semis) g.pitch.parameters.get('ratio').value = 2 ** (semis / 12);
  if (!!semis !== !!g.pitchOn) { // คีย์ปกติต่อสายตรง ได้เสียงต้นฉบับ
    g.src.disconnect();
    if (semis) { g.src.connect(g.pitch); g.pitch.connect(g.pre); } else { g.pitch.disconnect(); g.src.connect(g.pre); }
    g.pitchOn = !!semis;
  }
}
export function setSource(blob) {
  const old = url;
  url = blob ? URL.createObjectURL(blob) : null;
  if (url) el.src = url; else { el.removeAttribute('src'); el.load(); }
  if (old) URL.revokeObjectURL(old);
}
let bins = new Uint8Array(0);
/** ความดังย่านเสียงร้อง 0-1 ใช้ขยับปากตัวละคร */
export function voiceLevel() {
  if (!g || el.paused) return 0;
  if (bins.length !== g.meter.frequencyBinCount) bins = new Uint8Array(g.meter.frequencyBinCount);
  g.meter.getByteFrequencyData(bins);
  const hz = ctx.sampleRate / g.meter.fftSize, a = Math.floor(300 / hz), b = Math.ceil(3000 / hz);
  let sum = 0;
  for (let i = a; i < b; i++) sum += bins[i];
  return Math.max(0, Math.min(1, (sum / (b - a) / 255 - 0.28) * 2.4));
}
/** เวลาที่ได้ยินจริง หักดีเลย์ลำโพง/บลูทูธที่เบราว์เซอร์รายงาน */
export const audibleTime = () => Math.max(0, el.currentTime - (el.paused ? 0 : Math.min(0.5, ctx?.outputLatency || 0) * el.playbackRate));
