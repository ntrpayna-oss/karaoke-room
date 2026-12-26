// สำรอง/กู้คืนเป็นไฟล์ JSON ไฟล์เดียว: ข้อมูลเพลง ลิงก์ YouTube เนื้อเพลง เพลย์ลิสต์ เพลงโปรด การตั้งค่า
// ไม่มีไฟล์วิดีโอหรือเสียงอยู่ในไฟล์สำรอง เพราะแอปไม่เคยเก็บไว้
import * as db from './database.js';
import { songs, playlists, settings, loadAll, cleanSettings } from './store.js';
import { userError } from './ui.js';

const APP = 'KARAOKE ROOM', FORMAT = 2;

export function createBackup() {
  const data = { app: APP, format: FORMAT, createdAt: new Date().toISOString(), songs: [...songs.values()], playlists: [...playlists.values()], settings: { ...settings } };
  return new Blob([JSON.stringify(data, null, 1)], { type: 'application/json' });
}

/** อ่านและตรวจทุกรายการ ยังไม่แตะฐานข้อมูล */
export async function inspectBackup(file) {
  if (/\.zip$/i.test(file.name)) throw userError('ไฟล์ .zip เป็นไฟล์สำรองของเวอร์ชันเก่าที่เก็บไฟล์เสียง ใช้กับเวอร์ชัน YouTube ไม่ได้ เลือกไฟล์ .json');
  if (file.size > 60 * 1048576) throw userError('ไฟล์ใหญ่เกินไป ไม่ใช่ไฟล์สำรองของ KARAOKE ROOM');
  let d;
  try { d = JSON.parse(await file.text()); } catch { throw userError('อ่านไฟล์ไม่ได้ ไฟล์อาจเสียหรือไม่ใช่ไฟล์สำรอง'); }
  if (d?.app !== APP || !Array.isArray(d.songs) || !Array.isArray(d.playlists)) throw userError('นี่ไม่ใช่ไฟล์สำรองของ KARAOKE ROOM');
  if (!(d.format <= FORMAT)) throw userError('ไฟล์นี้สร้างจากแอปเวอร์ชันใหม่กว่า อัปเดตแอปก่อน');
  const valid = (store, list) => list.flatMap((r) => { try { return [db.validate(store, r)]; } catch { return []; } });
  const seen = new Set();
  const okSongs = valid('songs', d.songs).filter((s) => !seen.has(s.videoId) && !seen.has(s.id) && seen.add(s.videoId) && seen.add(s.id));
  const okLists = valid('playlists', d.playlists);
  const rejected = d.songs.length - okSongs.length + d.playlists.length - okLists.length;
  if (rejected && !okSongs.length && !okLists.length) throw userError('ไม่มีรายการที่ถูกต้องในไฟล์นี้ จึงไม่ได้กู้คืน');
  return { songs: okSongs, playlists: okLists, settings: d.settings ? cleanSettings(d.settings) : null, createdAt: Date.parse(d.createdAt) || Date.now(), rejected };
}

/** เขียนใน transaction เดียว: สำเร็จทั้งหมด หรือข้อมูลเดิมไม่เปลี่ยนเลย */
export async function restoreBackup(b, mode) {
  const remap = new Map();
  let sRows = b.songs, pRows = b.playlists;
  if (mode === 'merge') {
    const byVideo = new Map([...songs.values()].flatMap((s) => [[s.videoId, s.id], ...(s.fingerprint ? [[s.fingerprint, s.id]] : [])]));
    sRows = sRows.filter((s) => { const have = byVideo.get(s.videoId) ?? (s.fingerprint && byVideo.get(s.fingerprint)); if (have) remap.set(s.id, have); return !have; })
      .map((s) => { if (!songs.has(s.id)) return s; const id = db.newId(); remap.set(s.id, id); return { ...s, id }; });
    pRows = pRows.filter((p) => !playlists.has(p.id));
  }
  const known = new Set([...sRows.map((s) => s.id), ...(mode === 'merge' ? songs.keys() : [])]);
  pRows = pRows.map((p) => ({ ...p, songIds: [...new Set(p.songIds.map((i) => remap.get(i) ?? i))].filter((i) => known.has(i)) }));
  await db.write(db.STORES, (s) => {
    if (mode === 'replace') {
      for (const k of ['songs', 'playlists', 'settings']) s[k].clear();
      // เก็บไฟล์เสียงของเพลงที่ยังอยู่ในไฟล์สำรองไว้ ลบเฉพาะที่ไม่มีเพลงแล้ว
      const used = new Set(sRows.map((r) => r.videoId));
      s.files.getAllKeys().onsuccess = (e) => { for (const k of e.target.result) if (!used.has(k)) s.files.delete(k); };
    }
    for (const r of sRows) s.songs.put(r);
    for (const p of pRows) s.playlists.put(p);
    if (mode === 'replace' && b.settings) for (const [key, value] of Object.entries(b.settings)) s.settings.put({ key, value });
  });
  await loadAll();
  return { songs: sRows.length, playlists: pRows.length };
}
