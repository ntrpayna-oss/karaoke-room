// ชั้นฐานข้อมูล IndexedDB: เปิด/อัปเกรดเวอร์ชัน, CRUD, ตรวจข้อมูล, จัดการข้อผิดพลาด
//
// songs / playlists / settings เก็บเฉพาะข้อมูลรายการ (ช่อง lyrics คงไว้เพื่อไม่ลบข้อมูลเดิมของผู้ใช้)
// files เก็บเฉพาะไฟล์เพลงที่ผู้ใช้เลือกจากเครื่องเอง
// ตัววิดีโออยู่ที่ YouTube เสมอ ไม่มีการดาวน์โหลดหรือเก็บเสียง/ภาพของวิดีโอไว้ในเครื่อง
//
// ใช้ชื่อฐานข้อมูลใหม่ แยกจากเวอร์ชัน 1 (ที่เก็บไฟล์เสียง) เพื่อไม่ลบหรือแตะข้อมูลเดิมของผู้ใช้
const DB_NAME = 'karaoke-room-youtube';
export const LEGACY_DB = 'karaoke-room';

// เพิ่มเวอร์ชันใหม่โดยต่อท้ายอาร์เรย์นี้ ห้ามแก้รายการเดิม
const MIGRATIONS = [
  (db) => {
    const songs = db.createObjectStore('songs', { keyPath: 'id' });
    songs.createIndex('videoId', 'videoId', { unique: true });
    db.createObjectStore('playlists', { keyPath: 'id' });
    db.createObjectStore('settings', { keyPath: 'key' });
  },
  // 2: ไฟล์เพลงที่ผู้ใช้เพิ่มเอง key = videoId ของเพลงนั้น ("file-...")
  (db) => { db.createObjectStore('files', { keyPath: 'key' }); },
];
export const DB_VERSION = MIGRATIONS.length;
export const STORES = ['songs', 'playlists', 'settings', 'files'];

export class DBError extends Error {
  constructor(code, cause) {
    super(code);
    this.name = 'DBError';
    this.code = code; // unavailable | blocked | quota | invalid | duplicate | failed
    this.cause = cause;
  }
}
const wrap = (err) => {
  if (err instanceof DBError) return err;
  return new DBError({ QuotaExceededError: 'quota', ConstraintError: 'duplicate' }[err?.name] ?? 'failed', err);
};

let dbPromise = null;

export function openDatabase() {
  dbPromise ??= new Promise((resolve, reject) => {
    if (!('indexedDB' in globalThis)) return reject(new DBError('unavailable'));
    let req;
    try {
      req = indexedDB.open(DB_NAME, DB_VERSION);
    } catch (e) {
      return reject(new DBError('unavailable', e));
    }
    req.onupgradeneeded = (e) => {
      for (let v = e.oldVersion; v < DB_VERSION; v++) MIGRATIONS[v](req.result, req.transaction);
    };
    req.onblocked = () => reject(new DBError('blocked'));
    req.onerror = () => reject(new DBError('unavailable', req.error));
    req.onsuccess = () => {
      const db = req.result;
      // แท็บอื่นต้องการอัปเกรดฐานข้อมูล: ปิดของเราเพื่อไม่ให้ค้าง
      db.onversionchange = () => { db.close(); dbPromise = null; };
      db.onclose = () => { dbPromise = null; };
      resolve(db);
    };
  }).catch((e) => { dbPromise = null; throw e; });
  return dbPromise;
}

const asPromise = (req) => new Promise((res, rej) => {
  req.onsuccess = () => res(req.result);
  req.onerror = () => rej(wrap(req.error));
});

export async function get(store, key) {
  return asPromise((await openDatabase()).transaction(store).objectStore(store).get(key));
}
export async function getAll(store) {
  return asPromise((await openDatabase()).transaction(store).objectStore(store).getAll());
}

/** เขียนหลาย store ใน transaction เดียว สำเร็จทั้งหมดหรือไม่เปลี่ยนอะไรเลย */
export async function write(stores, fn) {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    let tx;
    try {
      tx = db.transaction(stores, 'readwrite');
    } catch (e) {
      return reject(wrap(e));
    }
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(wrap(tx.error));
    tx.onerror = (e) => { /* onabort ส่งต่อข้อผิดพลาดให้แล้ว */ }
    try {
      fn(Object.fromEntries([].concat(stores).map((s) => [s, tx.objectStore(s)])));
    } catch (e) {
      try { tx.abort(); } catch { /* ปิดไปแล้ว */ }
      reject(wrap(e));
    }
  });
}
export const put = (store, value) =>
  write(store, (s) => s[store].put(store === 'files' ? value : validate(store, value)));

// ---------- ตรวจความถูกต้องของข้อมูลก่อนเขียนทุกครั้ง ----------
const str = (v, max = 300) => (typeof v === 'string' ? v.slice(0, max) : '');
const num = (v, d = 0) => (Number.isFinite(v) ? v : d);
const okId = (v) => typeof v === 'string' && /^[\w-]{1,64}$/.test(v);

export const VIDEO_ID = /^[\w-]{11}$/;
export const isFileId = (v) => typeof v === 'string' && /^file-[\w-]{1,64}$/.test(v);
export const ISSUES = ['removed', 'embed', 'invalid', 'html5'];

function lyricLine(l) {
  const line = { t: Number.isFinite(l?.t) && l.t >= 0 ? Math.round(l.t * 1000) / 1000 : null, text: str(l?.text, 500).trim() };
  if (Array.isArray(l?.words) && l.words.length) {
    line.words = l.words.slice(0, 200).filter((w) => Number.isFinite(w?.t)).map((w) => ({ t: w.t, text: str(w.text, 200) }));
  }
  return line;
}
const SCHEMAS = {
  songs: (s) => {
    const file = isFileId(s.videoId);
    if (!file && !VIDEO_ID.test(s.videoId)) throw new DBError('invalid');
    const lines = Array.isArray(s.lyrics) ? s.lyrics.slice(0, 2000).map(lyricLine) : [];
    const has = lines.some((l) => l.text);
    return {
      id: s.id,
      videoId: s.videoId,
      kind: file ? 'file' : 'youtube',
      url: file ? '' : `https://www.youtube.com/watch?v=${s.videoId}`,
      title: str(s.title).trim() || 'ไม่มีชื่อ',
      artist: str(s.artist).trim(),
      thumbnail: file ? (/^data:image\/jpeg;base64,[\w+/=]+$/.test(s.thumbnail) && s.thumbnail.length < 120000 ? s.thumbnail : '')
        : /^https:\/\/i\d*\.ytimg\.com\//.test(s.thumbnail) ? s.thumbnail.slice(0, 300) : `https://i.ytimg.com/vi/${s.videoId}/hqdefault.jpg`,
      category: str(s.category, 60).trim(),
      lyrics: has ? lines : [],
      lyricsType: has ? (s.lyricsType === 'lrc' ? 'lrc' : 'manual') : 'none',
      lyricsOffset: Math.max(-60, Math.min(60, num(s.lyricsOffset))),
      duration: Math.max(0, num(s.duration)),
      favorite: !!s.favorite,
      playCount: Math.max(0, num(s.playCount)),
      addedAt: num(s.addedAt, Date.now()),
      lastPlayed: num(s.lastPlayed),
      ...(file && { fingerprint: str(s.fingerprint, 80), fileName: str(s.fileName), vocalCut: !!s.vocalCut, key: Math.max(-6, Math.min(6, Math.round(num(s.key)))) }),
      issue: ISSUES.includes(s.issue) ? s.issue : null,
    };
  },
  playlists: (p) => ({
    id: p.id,
    name: str(p.name, 120).trim() || 'เพลย์ลิสต์',
    songIds: Array.isArray(p.songIds) ? [...new Set(p.songIds.filter(okId))] : [],
    createdAt: num(p.createdAt, Date.now()),
    updatedAt: num(p.updatedAt, Date.now()),
  }),
};

export function validate(store, value) {
  if (store === 'settings') {
    if (typeof value?.key !== 'string') throw new DBError('invalid');
    return { key: value.key, value: value.value };
  }
  if (!value || !okId(value.id)) throw new DBError('invalid');
  return SCHEMAS[store](value);
}

// ---------- พื้นที่จัดเก็บ ----------
export async function storageEstimate() {
  if (!navigator.storage?.estimate) return null;
  try {
    const { usage = 0, quota = 0 } = await navigator.storage.estimate();
    return { usage, quota, free: Math.max(0, quota - usage) };
  } catch {
    return null;
  }
}
export async function requestPersistence() {
  try {
    if (await navigator.storage?.persisted?.()) return true;
    return (await navigator.storage?.persist?.()) ?? false;
  } catch {
    return false;
  }
}
export const newId = () =>
  Date.now().toString(36) + '-' + Array.from(crypto.getRandomValues(new Uint8Array(6)), (b) => b.toString(36)).join('');

// ---------- ข้อมูลเวอร์ชัน 1 ----------
export async function hasLegacy() {
  try { return (await indexedDB.databases()).some((d) => d.name === LEGACY_DB); } catch { return false; }
}
export const deleteLegacy = () => new Promise((res, rej) => {
  const r = indexedDB.deleteDatabase(LEGACY_DB);
  r.onsuccess = () => res();
  r.onerror = () => rej(wrap(r.error));
  r.onblocked = () => rej(new DBError('blocked'));
});
