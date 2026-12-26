// อ่านชื่อเพลง/ศิลปิน/อัลบั้ม/ปก จากแท็ก ID3v2 ในไฟล์ MP3 และเดาจากชื่อไฟล์เมื่อไม่มีแท็ก
const syncsafe = (d, o) => (d[o] << 21) | (d[o + 1] << 14) | (d[o + 2] << 7) | d[o + 3];

function decode(b) {
  const enc = b[0], body = b.subarray(1);
  let label = 'utf-8';
  if (enc === 1) label = body[0] === 0xfe ? 'utf-16be' : 'utf-16le';
  else if (enc === 2) label = 'utf-16be';
  else if (enc === 0) {
    // แท็กไทยรุ่นเก่ามักเป็น TIS-620 แต่ประกาศว่าเป็น Latin-1
    try { return new TextDecoder('utf-8', { fatal: true }).decode(body).replace(/\0.*$/s, '').trim(); } catch { label = 'windows-874'; }
  }
  return new TextDecoder(label).decode(body).replace(/^\uFEFF/, '').replace(/\0.*$/s, '').trim();
}
function picture(b, v2) {
  const enc = b[0];
  let i = 1, mime;
  if (v2) { mime = String.fromCharCode(...b.subarray(1, 4)) === 'PNG' ? 'image/png' : 'image/jpeg'; i = 4; } else {
    const z = b.indexOf(0, 1);
    mime = String.fromCharCode(...b.subarray(1, z)) || 'image/jpeg';
    i = z + 1;
  }
  i++; // ประเภทภาพ
  if (enc === 1 || enc === 2) { while (i < b.length - 1 && (b[i] || b[i + 1])) i += 2; i += 2; } else i = b.indexOf(0, i) + 1;
  return new Blob([b.subarray(i)], { type: /^image\/(jpe?g|png|webp)$/.test(mime) ? mime : 'image/jpeg' });
}

export async function readTags(file) {
  const out = {};
  try {
    const h = new Uint8Array(await file.slice(0, 10).arrayBuffer());
    if (h[0] !== 0x49 || h[1] !== 0x44 || h[2] !== 0x33) return out;
    const ver = h[3], size = syncsafe(h, 6);
    if (size > 16 * 1048576) return out;
    const d = new Uint8Array(await file.slice(10, 10 + size).arrayBuffer());
    let o = 0;
    if (ver > 2 && h[5] & 0x40) o = ver === 4 ? syncsafe(d, 0) : 4 + ((d[0] << 24) | (d[1] << 16) | (d[2] << 8) | d[3]);
    const idLen = ver === 2 ? 3 : 4, headLen = ver === 2 ? 6 : 10;
    const names = { TIT2: 'title', TT2: 'title', TPE1: 'artist', TP1: 'artist', TALB: 'album', TAL: 'album', TCON: 'category', TCO: 'category' };
    while (o + headLen < d.length && d[o]) {
      const id = String.fromCharCode(...d.subarray(o, o + idLen));
      const n = ver === 2 ? (d[o + 3] << 16) | (d[o + 4] << 8) | d[o + 5] : ver === 4 ? syncsafe(d, o + 4) : (d[o + 4] << 24) | (d[o + 5] << 16) | (d[o + 6] << 8) | d[o + 7];
      if (n <= 0 || o + headLen + n > d.length) break;
      const body = d.subarray(o + headLen, o + headLen + n);
      if (names[id] && !out[names[id]]) out[names[id]] = decode(body);
      else if ((id === 'APIC' || id === 'PIC') && !out.cover) out.cover = picture(body, ver === 2);
      o += headLen + n;
    }
    if (/^\(?\d+\)?$/.test(out.category ?? '')) delete out.category; // รหัสตัวเลขของแนวเพลง ไม่มีความหมายกับผู้ใช้
  } catch { /* แท็กเสีย ใช้ชื่อไฟล์แทน */ }
  return out;
}

export const baseName = (n) => n.replace(/\.[^.]+$/, '').normalize('NFC').trim();
export function nameFromFile(fileName) {
  const n = baseName(fileName).replace(/_/g, ' ').replace(/^\d{1,3}[.)\s-]+(?=\D)/, '').trim() || baseName(fileName);
  const m = /^(.+?)\s+[-–—]\s+(.+)$/.exec(n);
  return m ? { artist: m[1].trim(), title: m[2].trim() } : { title: n };
}
