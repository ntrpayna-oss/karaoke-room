// อ่านและเขียนไฟล์ LRC ไม่ยุ่งกับหน้าจอหรือวิดีโอ
const STAMP = /^\s*\[(\d{1,3}):(\d{1,2})(?:[.:](\d{1,3}))?\]/;
const STAMP_LIKE = /^\s*\[\s*-?\d+\s*[:.]/;
const WORD = /<(\d{1,3}):(\d{1,2})(?:[.:](\d{1,3}))?>/g;
const toSec = (m, s, f = '0') => (Number(s) < 60 ? Number(m) * 60 + Number(s) + Number(f.padEnd(3, '0')) / 1000 : NaN);

/**
 * คืนค่า { lines:[{t,text,words?}], timed, meta, bad }
 * - หลาย timestamp ต่อบรรทัด, metadata [ti:] [ar:] [al:], [offset:±ms], และเวลารายคำ <mm:ss.xx>
 * - บรรทัดที่ไม่มีเวลาได้ t = null เสมอ ไม่เดาเวลาให้
 * - bad = เลขบรรทัดที่หน้าตาเป็น timestamp แต่ค่าไม่ถูกต้อง เช่น [00:75.00]
 */
export function parseLrc(text) {
  const timed = [], plain = [], meta = {}, bad = [];
  let offset = 0;
  String(text ?? '').replace(/^\uFEFF/, '').split(/\r\n|\r|\n/).forEach((raw, n) => {
    let rest = raw;
    const stamps = [];
    for (let m; (m = STAMP.exec(rest)); rest = rest.slice(m[0].length)) {
      const t = toSec(m[1], m[2], m[3]);
      if (Number.isFinite(t)) stamps.push(t); else bad.push(n + 1);
    }
    if (!stamps.length) {
      const tag = /^\s*\[([a-zA-Z#]+):(.*)\]\s*$/.exec(raw);
      if (tag) {
        meta[tag[1].toLowerCase()] = tag[2].trim();
        if (tag[1].toLowerCase() === 'offset') offset = (Number(tag[2]) || 0) / 1000;
      } else if (STAMP_LIKE.test(raw)) { if (!bad.includes(n + 1)) bad.push(n + 1); } else if (rest === raw) plain.push(raw.trim());
      return;
    }
    const marks = [...rest.matchAll(WORD)];
    const words = marks.map((m, i) => ({ t: toSec(m[1], m[2], m[3]), text: rest.slice(m.index + m[0].length, marks[i + 1]?.index ?? rest.length) }));
    const clean = rest.replace(WORD, '').trim();
    for (const t of stamps) {
      const line = { t, text: clean };
      if (stamps.length === 1 && words.some((w) => w.text.trim())) line.words = words;
      timed.push(line);
    }
  });
  if (timed.length) {
    // มาตรฐาน LRC: offset บวก = เนื้อเพลงขึ้นเร็วขึ้น นำไปรวมกับเวลาทันที
    const sh = (t) => Math.max(0, Math.round((t - offset) * 1000) / 1000);
    for (const l of timed) { l.t = sh(l.t); if (l.words) l.words = l.words.map((w) => ({ ...w, t: sh(w.t) })); }
    timed.sort((a, b) => a.t - b.t);
    return { lines: timed, timed: true, meta, bad };
  }
  while (plain.length && !plain[0]) plain.shift();
  while (plain.length && !plain.at(-1)) plain.pop();
  return { lines: plain.map((t) => ({ t: null, text: t })), timed: false, meta, bad };
}

/** วินาที → "mm:ss.xx" */
export function formatStamp(t) {
  const cs = Math.round(t * 100);
  return `${String(Math.floor(cs / 6000)).padStart(2, '0')}:${String(Math.floor(cs / 100) % 60).padStart(2, '0')}.${String(cs % 100).padStart(2, '0')}`;
}
/** "1:23.4" / "83.4" → วินาที หรือ null ถ้าไม่ถูกต้อง */
export function readStamp(s) {
  const m = /^\s*(?:(\d{1,3}):)?(\d{1,3})(?:[.,:](\d{1,3}))?\s*$/.exec(s);
  if (!m) return null;
  if (m[1] === undefined) return Number(m[2]) + Number((m[3] ?? '0').padEnd(3, '0')) / 1000;
  const t = toSec(m[1], m[2], m[3]);
  return Number.isFinite(t) ? t : null;
}
export function toLrc(song) {
  const one = (l) => {
    if (l.t === null) return l.text;
    const body = l.words?.length ? l.words.map((w) => `<${formatStamp(w.t)}>${w.text}`).join('') : l.text;
    return `[${formatStamp(l.t)}]${body}`;
  };
  const head = [`[ti:${song.title}]`];
  if (song.artist) head.push(`[ar:${song.artist}]`);
  return [...head, ...song.lyrics.map(one)].join('\n') + '\n';
}
/** อ่านไฟล์ข้อความไทยทุกรุ่น: UTF-8 → UTF-16 → Windows-874/TIS-620 */
export function decodeText(buf) {
  const b = new Uint8Array(buf);
  if (b[0] === 0xff && b[1] === 0xfe) return new TextDecoder('utf-16le').decode(b);
  if (b[0] === 0xfe && b[1] === 0xff) return new TextDecoder('utf-16be').decode(b);
  try { return new TextDecoder('utf-8', { fatal: true }).decode(b); } catch { return new TextDecoder('windows-874').decode(b); }
}
