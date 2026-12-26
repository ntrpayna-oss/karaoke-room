// ข้อมูลที่โหลดไว้ในหน่วยความจำ และการบันทึกลงฐานข้อมูล
import * as db from './database.js';
import { emit } from './events.js';

export const songs = new Map();
export const playlists = new Map();

export const DEFAULTS = {
  theme: 'midnight', // midnight | oled | ruby
  layout: 'stage', // stage | video
  avatar: { v: 3, kind: 'drawn', skin: '#F2C6A0', hair: 'short', hairColor: '#1B1620', top: 'jacket', topColor: '#17181F', pants: 'shorts', pantsColor: '#34508A', glasses: true, hold: 'phin', image: '' },
  crowd: true, // เสียงคนดูและเอฟเฟกต์
  gfx: 'auto', // auto | high | low
  volume: 80,
  mix: { bass: 0, mid: 0, treble: 0, echo: 0, reverb: 0 },
  sort: 'added',
};
export const settings = { ...DEFAULTS };

function cleanAvatar(a) {
  const d = DEFAULTS.avatar, color = (k) => (/^#[0-9A-Fa-f]{3,6}$/.test(a?.[k]) ? a[k] : d[k]), one = (k, ...o) => (o.includes(a?.[k]) ? a[k] : d[k]);
  const image = typeof a?.image === 'string' && a.image.length < 2000000 && /^data:image\/(webp|png);base64,[\w+/=]+$/.test(a.image) ? a.image : '';
  if (a?.v !== 3) return { ...d, image }; // ตัวละครรุ่น 2 มิติ → ตัวละคร 3 มิติชุดใหม่
  return { v: 3, kind: a?.kind === 'image' && image ? 'image' : 'drawn', skin: color('skin'), hair: one('hair', 'short', 'side', 'long', 'bun', 'spike', 'cap'), hairColor: color('hairColor'), top: one('top', 'jacket', 'tee', 'suit', 'dress'), topColor: color('topColor'), pants: one('pants', 'shorts', 'long'), pantsColor: color('pantsColor'), glasses: !!a?.glasses, hold: one('hold', 'phin', 'mic'), image };
}
/** รับเฉพาะค่าที่รู้จักและอยู่ในช่วงที่ถูกต้อง */
export function cleanSettings(v = {}) {
  const pick = (k, ok) => (ok(v?.[k]) ? v[k] : DEFAULTS[k]);
  const range = (a, b) => (x) => Number.isFinite(x) && x >= a && x <= b;
  const one = (...o) => (x) => o.includes(x);
  return {
    theme: pick('theme', one('midnight', 'oled', 'ruby')),
    layout: pick('layout', one('stage', 'video')),
    avatar: cleanAvatar(v?.avatar),
    crowd: pick('crowd', (x) => typeof x === 'boolean'),
    gfx: pick('gfx', one('auto', 'high', 'low')),
    mix: Object.fromEntries(Object.keys(DEFAULTS.mix).map((k) => { const n = v?.mix?.[k], fx = k === 'echo' || k === 'reverb'; return [k, Number.isFinite(n) && n >= (fx ? 0 : -12) && n <= (fx ? 1 : 12) ? n : 0]; })),
    volume: pick('volume', range(0, 100)),
    sort: pick('sort', one('added', 'title', 'artist', 'plays', 'recent')),
  };
}

const LS = 'karaoke-room:yt';
export const readLocal = () => { try { return JSON.parse(localStorage.getItem(LS)) ?? {}; } catch { return {}; } };
export const writeLocal = (patch) => { try { localStorage.setItem(LS, JSON.stringify({ ...readLocal(), ...patch })); } catch { /* โหมดส่วนตัว */ } };
export const clearLocal = () => { try { localStorage.removeItem(LS); } catch { /* - */ } };

export async function loadAll() {
  const [s, p, st] = await Promise.all(['songs', 'playlists', 'settings'].map(db.getAll));
  for (const [map, rows] of [[songs, s], [playlists, p]]) {
    map.clear();
    for (const row of rows) map.set(row.id, row);
  }
  Object.assign(settings, cleanSettings(Object.fromEntries(st.map((x) => [x.key, x.value]))));
  writeLocal({ theme: settings.theme });
}
export async function setSetting(key, value) {
  settings[key] = value;
  if (key === 'theme') writeLocal({ theme: value });
  await db.put('settings', { key, value });
}

// ---------- เพลง ----------
export const findByVideo = (videoId) => [...songs.values()].find((s) => s.videoId === videoId);

export async function addSong(song) {
  if (findByVideo(song.videoId)) throw new db.DBError('duplicate');
  const row = db.validate('songs', { ...song, id: db.newId(), addedAt: Date.now() });
  await db.put('songs', row);
  songs.set(row.id, row);
  emit('songs');
  return row;
}
/** เพลงจากไฟล์: เก็บข้อมูลกับไฟล์เสียงพร้อมกัน */
export async function addFileSong(song, blob) {
  const row = db.validate('songs', { ...song, id: db.newId(), videoId: 'file-' + db.newId(), addedAt: Date.now() });
  await db.write(['songs', 'files'], (s) => { s.songs.put(row); s.files.put({ key: row.videoId, blob }); });
  songs.set(row.id, row);
  emit('songs');
  return row;
}
export const attachAudio = (song, blob) => db.put('files', { key: song.videoId, blob });
export const getAudio = async (key) => (await db.get('files', key))?.blob ?? null;
export const hasAudio = async (song) => !!(await getAudio(song.videoId));
/** quiet = ไม่ต้องวาดรายการใหม่ */
export async function updateSong(id, patch, { quiet } = {}) {
  const cur = songs.get(id);
  if (!cur) return null;
  const row = db.validate('songs', { ...cur, ...patch });
  const twin = findByVideo(row.videoId);
  if (twin && twin.id !== id) throw new db.DBError('duplicate');
  await db.put('songs', row);
  songs.set(id, row);
  if (!quiet) emit('songs', { id, keys: Object.keys(patch) });
  return row;
}
export async function deleteSong(id) {
  const touched = [...playlists.values()].filter((p) => p.songIds.includes(id)).map((p) => ({ ...p, songIds: p.songIds.filter((i) => i !== id) }));
  const { videoId } = songs.get(id);
  await db.write(['songs', 'playlists', 'files'], (s) => { s.songs.delete(id); s.files.delete(videoId); for (const p of touched) s.playlists.put(p); });
  songs.delete(id);
  for (const p of touched) playlists.set(p.id, p);
  emit('songs:deleted', [id]);
  emit('songs');
}

// ---------- เพลย์ลิสต์ ----------
export async function savePlaylist(p) {
  const row = db.validate('playlists', { ...p, updatedAt: Date.now() });
  await db.put('playlists', row);
  playlists.set(row.id, row);
  emit('playlists');
  return row;
}
export async function deletePlaylist(id) {
  await db.write('playlists', (s) => s.playlists.delete(id));
  playlists.delete(id);
  emit('playlists');
}

export async function clearEverything() {
  await db.write(db.STORES, (s) => { for (const k in s) s[k].clear(); });
  songs.clear(); playlists.clear();
  Object.assign(settings, DEFAULTS);
  clearLocal();
}
