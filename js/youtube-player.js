// ตัวหุ้ม YouTube IFrame Player API ทางการ
// - สถานะและเวลาทั้งหมดอ่านจาก player จริง ไม่มีนาฬิกาแยก
// - มี player เดียวทั้งแอป ลอยทับ "ช่องวิดีโอ" (.yt-slot) ของหน้าที่เปิดอยู่
//   (ย้าย iframe ใน DOM ไม่ได้ เพราะเบราว์เซอร์จะโหลดวิดีโอใหม่)
// - ไม่วางสิ่งใดทับวิดีโอ และไม่เล่นขณะมองไม่เห็นวิดีโอ ตามข้อกำหนดของ YouTube
import { emit, onFrame, on } from './events.js';
import { settings } from './store.js';
import { isFileId } from './database.js';
import * as file from './file-player.js';

export const S = { UNSTARTED: -1, ENDED: 0, PLAYING: 1, PAUSED: 2, BUFFERING: 3, CUED: 5 };
export const yt = { state: S.UNSTARTED, error: null, ready: false, blocked: false };
// error: network | removed | embed | invalid | html5 | referrer | offline

const ERRORS = { 2: 'invalid', 5: 'html5', 100: 'removed', 101: 'embed', 150: 'embed', 153: 'referrer' };
export const ERROR_TEXT = {
  file: ['เปิดไฟล์เพลงนี้ไม่ได้', 'ไฟล์อาจเสีย ลบเพลงนี้แล้วเพิ่มไฟล์ใหม่'],
  nofile: ['ไม่มีไฟล์เสียงของเพลงนี้ในเครื่อง', 'กด “เพิ่มไฟล์” แล้วเลือกไฟล์เดิมอีกครั้ง เพลงและเนื้อเพลงจะกลับมาครบ'],
  offline: ['ไม่มีอินเทอร์เน็ต', 'วิดีโอ YouTube เล่นได้เมื่อออนไลน์เท่านั้น คลังเพลงและเนื้อเพลงยังดูและแก้ได้'],
  network: ['เชื่อมต่อ YouTube ไม่ได้', 'ตรวจอินเทอร์เน็ต หรือปิดตัวบล็อกโฆษณาที่บล็อก youtube.com แล้วลองใหม่'],
  removed: ['เปิดวิดีโอนี้ไม่ได้', 'วิดีโอถูกลบหรือเจ้าของตั้งเป็นส่วนตัว เปลี่ยนเป็นลิงก์อื่นของเพลงนี้ได้'],
  embed: ['เจ้าของวิดีโอไม่ให้เล่นนอก YouTube', 'เปิดดูใน YouTube ได้ หรือเปลี่ยนเป็นลิงก์อื่นของเพลงนี้'],
  invalid: ['รหัสวิดีโอไม่ถูกต้อง', 'แก้ลิงก์ของเพลงนี้แล้วลองใหม่'],
  html5: ['เล่นวิดีโอนี้ไม่ได้บนเบราว์เซอร์นี้', 'ลองใหม่อีกครั้ง หรือใช้ Chrome เวอร์ชันล่าสุด'],
  referrer: ['เปิดจากไฟล์ในเครื่อง YouTube จึงไม่ยอมเล่น', 'นำแอปขึ้นเว็บฟรีก่อน แล้วเปิดด้วยลิงก์ https:// ระหว่างนี้จัดคลังและแก้เนื้อเพลงได้'],
};

let p = null;           // YT.Player
let apiPromise = null;
let want = null;        // วิดีโอล่าสุดที่ผู้ใช้ต้องการ { id, start, autoplay }
let started = false;    // วิดีโอปัจจุบันเริ่มเล่นแล้วหรือยัง (กัน event ค้างของวิดีโอก่อนหน้า)

function loadApi() {
  apiPromise ??= new Promise((resolve, reject) => {
    if (globalThis.YT?.Player) return resolve();
    const tag = document.createElement('script');
    const fail = () => { clearTimeout(limit); tag.remove(); reject(new Error('network')); };
    const limit = setTimeout(fail, 20000); // เวลาหมดอายุของเครือข่าย
    globalThis.onYouTubeIframeAPIReady = () => { clearTimeout(limit); resolve(); };
    tag.src = 'https://www.youtube.com/iframe_api';
    tag.onerror = fail;
    document.head.append(tag);
  }).catch((e) => { apiPromise = null; throw e; });
  return apiPromise;
}
export const warmUp = () => { if (navigator.onLine) loadApi().catch(() => { /* แจ้งเมื่อผู้ใช้กดเล่น */ }); };

function setError(code) {
  yt.error = code;
  yt.state = S.UNSTARTED;
  emit('yt:error', { code, id: want?.id });
  emit('player:state');
}

/** เพลงปัจจุบันมาจากไฟล์ในเครื่อง ไม่ใช่ YouTube */
export const isFile = () => isFileId(want?.id);
file.connect((state, error) => {
  if (error === 'tap') { yt.blocked = true; return emit('player:state'); }
  if (error) return setError(error);
  yt.state = state;
  if (state === S.PLAYING) { yt.error = null; yt.blocked = false; }
  emit('player:state');
  if (state === S.PLAYING) emit('yt:playing', { id: want.id });
  if (state === S.ENDED) emit('yt:ended');
});
export const speed = { value: 1 };

let creating = false, readyLimit = 0;
export async function load(id, { start = 0, autoplay = true } = {}) {
  want = { id, start, autoplay };
  started = false;
  yt.error = null; yt.blocked = false; yt.state = S.UNSTARTED;
  clock.raw = -1;
  if (isFile()) {
    resume = false;
    if (yt.ready) p.stopVideo();
    place();
    emit('player:state');
    return file.load(id, { start, autoplay }, speed.value);
  }
  file.stop();
  place();
  // ยังไม่มีพื้นที่แสดงวิดีโอ: เตรียมไว้ก่อน แล้วเล่นเมื่อผู้ใช้เข้าห้องร้อง
  if (autoplay && !visible()) { want.autoplay = false; resume = true; }
  emit('player:state');
  // เปิดจากไฟล์ในเครื่อง (file:// หรือ content://): YouTube ตอบ Error 153 เสมอ บอกผู้ใช้ทันที
  if (!/^https?:$/.test(location.protocol)) return setError('referrer');
  if (!navigator.onLine) { p?.stopVideo?.(); return setError('offline'); }
  if (p && yt.ready) return push();
  if (creating) return; // onReady จะหยิบ want ล่าสุดไปใช้เอง
  creating = true;
  try {
    await loadApi();
  } catch { creating = false; return setError('network'); }
  if (!want || isFile()) { creating = false; return; }
  place();
  if (resume && visible()) { resume = false; want.autoplay = true; } // ระหว่างรอ API ผู้ใช้เข้าห้องร้องแล้ว
  const first = want;
  const host = document.createElement('div');
  document.getElementById('stage').replaceChildren(host);
  clearTimeout(readyLimit);
  readyLimit = setTimeout(() => { if (!yt.ready) { creating = false; setError('network'); } }, 20000); // player ไม่ตอบ
  p = new YT.Player(host, {
    width: '100%', height: '100%', videoId: first.id,
    playerVars: { autoplay: first.autoplay ? 1 : 0, start: Math.floor(first.start), playsinline: 1, rel: 0, fs: 0, hl: 'th', origin: location.origin },
    events: {
      onReady: () => {
        clearTimeout(readyLimit);
        creating = false;
        yt.ready = true;
        p.setVolume(settings.volume);
        if (!want || isFile()) p.stopVideo();
        else if (want !== first) push();
        if (want && !isFile() && resume && visible()) { resume = false; p.playVideo(); }
        emit('player:state');
      },
      onStateChange: ({ data }) => {
        if (!want || isFile()) return;
        if (data === S.PLAYING) { started = true; yt.error = null; yt.blocked = false; }
        if (data === S.ENDED && !started) return; // ของวิดีโอก่อนหน้า
        yt.state = data;
        clock.raw = -1;
        if (data === S.PLAYING && !visible()) { resume = true; p.pauseVideo(); }
        emit('player:state');
        if (data === S.PLAYING) emit('yt:playing', { id: want.id });
        if (data === S.ENDED) { started = false; emit('yt:ended'); }
      },
      onError: ({ data }) => !isFile() && setError(ERRORS[data] ?? 'html5'),
      onAutoplayBlocked: () => { yt.blocked = true; emit('player:state'); },
    },
  });
}
function push() {
  const v = { videoId: want.id, startSeconds: want.start };
  if (want.autoplay) p.loadVideoById(v); else p.cueVideoById(v);
}
export function unload() {
  file.stop();
  want = null; started = false;
  yt.state = S.UNSTARTED; yt.error = null; yt.blocked = false;
  if (yt.ready) p.stopVideo();
  place();
}

/** คืนค่า false ถ้ายังไม่มีพื้นที่แสดงวิดีโอ (จะเล่นเองเมื่อเข้าห้องร้อง) */
export function play() {
  if (isFile()) { file.play(); return true; }
  if (!visible()) { resume = true; return false; }
  if (yt.ready) p.playVideo();
  return true;
}
export const pause = () => {
  if (isFile()) return file.pause();
  if (yt.ready) p.pauseVideo(); };
export const seek = (t) => {
  if (isFile()) { file.seek(t); return emit('player:time'); }
  if (yt.ready) { p.seekTo(t, true); clock.raw = -1; emit('player:time'); } };
export const setVolume = (v) => {
  file.setVolume(v);
  if (yt.ready) { if (v > 0 && p.isMuted?.()) p.unMute(); p.setVolume(v); } };
export const duration = () => (isFile() ? file.duration() : yt.ready && want && p.getDuration?.()) || 0;
export const loadedId = () => want?.id ?? null;

/**
 * เวลาของวิดีโอจริง (getCurrentTime) บางเบราว์เซอร์ส่งค่ามาเป็นช่วง ๆ
 * จึงเดินต่อให้ลื่นระหว่างค่าสองค่า ไม่เกิน 0.6 วินาที และเฉพาะตอนที่วิดีโอกำลังเล่นจริง
 */
const clock = { raw: -1, at: 0 };
export function now() {
  if (isFile()) return file.now();
  if (!yt.ready || !want) return 0;
  const raw = p.getCurrentTime?.() || 0, t = performance.now();
  if (raw !== clock.raw) { clock.raw = raw; clock.at = t; }
  if (yt.state !== S.PLAYING) return raw;
  return raw + Math.min(0.6, ((t - clock.at) / 1000) * (p.getPlaybackRate?.() || 1));
}
let lastTick = 0, offTick = null;
on('player:state', () => {
  const run = yt.state === S.PLAYING;
  if (run && !offTick) offTick = onFrame((ts) => { if (ts - lastTick > 200) { lastTick = ts; emit('player:time'); } });
  else if (!run && offTick) { offTick(); offTick = null; emit('player:time'); }
});

// ---------- วางตำแหน่งวิดีโอ ----------
const stage = () => document.getElementById('stage');
const canDock = matchMedia('(min-width:720px) and (min-height:640px)');
let resume = false;
/** หน้านี้มีที่แสดงวิดีโอหรือไม่ (ช่องวิดีโอ หรือมุมจอบนจอใหญ่) */
export const canPlayHere = () => canDock.matches || !!document.querySelector('.yt-slot');
export const visible = () => stage().dataset.at !== 'off';

/** เรียกทุกครั้งที่เปลี่ยนหน้า เลย์เอาต์ หรือขนาดจอ */
export function place() {
  const el = stage(), slot = document.querySelector('.yt-slot');
  const active = !!want && !isFile(); // เพลงจากไฟล์ไม่มีวิดีโอ เล่นต่อได้ทุกหน้า
  let at = 'off';
  if (slot?.offsetWidth && active) {
    const r = slot.getBoundingClientRect();
    Object.assign(el.style, { left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px` });
    at = 'slot';
    document.documentElement.style.setProperty('--vid-b', `${Math.max(0, r.bottom)}px`);
  } else {
    document.documentElement.style.setProperty('--vid-b', '0px');
    el.removeAttribute('style');
    // จอใหญ่: ย่อไว้มุมจอแล้วเล่นต่อได้ / จอเล็ก: พักวิดีโอ เพราะห้ามเล่นแบบมองไม่เห็น
    if (active && canDock.matches && !yt.error) at = 'dock';
  }
  const was = el.dataset.at;
  el.dataset.at = at;
  document.body.classList.toggle('docked', at === 'dock');
  if (was === at || !yt.ready || isFile()) return;
  if (at === 'off' && (yt.state === S.PLAYING || yt.state === S.BUFFERING)) { resume = active; pause(); }
  else if (at === 'slot' && was === 'off' && resume) { resume = false; play(); }
}
export const cancelResume = () => { resume = false; };
const ro = new ResizeObserver(place);
/** ให้ตำแหน่งวิดีโอตามช่องในหน้าที่กำลังแสดง */
export function watchSlot(...nodes) {
  ro.disconnect();
  for (const n of nodes) ro.observe(n);
  place();
  return () => ro.disconnect();
}
addEventListener('resize', place);
canDock.addEventListener('change', place);
