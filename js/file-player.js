// เล่นเพลงจากไฟล์ รายงานสถานะด้วยรหัสชุดเดียวกับ YouTube Player เพื่อให้ทั้งแอปใช้ร่วมกันได้
import * as engine from './audio-engine.js';
import { getAudio, songs, settings } from './store.js';

const { el } = engine;
let report = () => {}, active = false, token = 0;
/** report(state) หรือ report(null, errorCode) */
export function connect(fn) {
  report = (...a) => { if (active) fn(...a); };
  const S = { play: 3, playing: 1, waiting: 3, seeked: null, pause: 2, ended: 0 };
  for (const [e, s] of Object.entries(S)) el.addEventListener(e, () => { if (e === 'pause' && el.ended) return; if (s !== null) report(s); else if (!el.paused) report(1); });
  el.addEventListener('error', () => { if (el.getAttribute('src')) report(null, 'file'); });
}
export async function load(id, { start, autoplay }, speed) {
  const my = ++token, song = [...songs.values()].find((s) => s.videoId === id);
  active = false;
  el.pause();
  active = true;
  const awake = autoplay ? engine.wake() : null; // ปลุกเครื่องเสียงขณะยังอยู่ในจังหวะที่ผู้ใช้กด
  const blob = await getAudio(id);
  if (my !== token) return;
  if (!blob) return report(null, 'nofile');
  engine.setSource(blob);
  engine.setSpeed(speed);
  engine.setCut(!!song?.vocalCut);
  engine.setKey(song?.key ?? 0);
  engine.setVolume(settings.volume);
  if (start) el.addEventListener('loadedmetadata', () => { if (my === token) el.currentTime = Math.min(start, el.duration - 1); }, { once: true });
  if (!autoplay) return report(5);
  await awake;
  if (my === token) await play();
}
export async function play() {
  await engine.wake();
  try { await el.play(); } catch (e) { if (e.name === 'NotAllowedError') report(null, 'tap'); else if (e.name !== 'AbortError' && !el.error) throw e; }
}
export const pause = () => el.pause();
export const seek = (t) => { el.currentTime = t; };
export const now = engine.audibleTime;
export const duration = () => (Number.isFinite(el.duration) ? el.duration : 0);
export const setVolume = engine.setVolume;
export function stop() {
  if (!active) return;
  token++; active = false;
  el.pause();
  engine.setSource(null);
}
