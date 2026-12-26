// วางลิงก์ YouTube → ตรวจ → ดึงชื่อ/ภาพจาก oEmbed ทางการของ YouTube → ให้ผู้ใช้แก้แล้วบันทึก
import { songs, addSong, updateSong, findByVideo } from './store.js';
import { VIDEO_ID } from './database.js';
import { $, esc, register, toast, openDialog, cover, errorText } from './ui.js';
import { icon } from './icons.js';
import { player } from './player.js';

/** คืนค่า { id } หรือ { error } รับได้ทั้งลิงก์ล้วนและข้อความแชร์ที่มีลิงก์ปน */
export function parseYouTube(text) {
  const raw = String(text ?? '').trim();
  if (!raw) return { error: 'วางลิงก์ YouTube ก่อน' };
  if (VIDEO_ID.test(raw) && /[\d_A-Z-]/.test(raw)) return { id: raw };
  // แยกทีละคำแล้วตรวจชื่อโดเมนจริง กันลิงก์ปลอมที่ซ่อน youtube.com ไว้ใน path
  const HOSTS = ['youtube.com', 'youtu.be', 'youtube-nocookie.com'];
  const hostOf = (x) => x.hostname.toLowerCase().replace(/^(www|m|music)\./, '');
  let u = null;
  for (const word of raw.split(/[\s<>"']+/)) {
    if (!word.includes('/') || !word.includes('.')) continue;
    try {
      const x = new URL(/^[a-z][a-z\d+.-]*:/i.test(word) ? word : 'https://' + word);
      if (/^https?:$/.test(x.protocol) && HOSTS.includes(hostOf(x))) { u = x; break; }
    } catch { /* ไม่ใช่ลิงก์ */ }
  }
  if (!u) return { error: 'นี่ไม่ใช่ลิงก์ YouTube ใช้ลิงก์จากปุ่ม “แชร์” ในแอป YouTube' };
  const host = hostOf(u);
  const seg = u.pathname.split('/').filter(Boolean);
  let id = null;
  if (host === 'youtu.be') id = seg[0];
  else if (seg[0] === 'watch') id = u.searchParams.get('v');
  else if (['shorts', 'embed', 'live', 'v'].includes(seg[0])) id = seg[1];
  if (!id) {
    if (u.searchParams.has('list') || seg[0] === 'playlist') return { error: 'นี่คือลิงก์เพลย์ลิสต์ เปิดวิดีโอทีละเพลงแล้วคัดลอกลิงก์ของเพลงนั้น' };
    return { error: 'ลิงก์นี้ไม่ใช่หน้าวิดีโอ เปิดวิดีโอเพลงแล้วคัดลอกลิงก์ใหม่' };
  }
  return VIDEO_ID.test(id) ? { id } : { error: 'รหัสวิดีโอในลิงก์ไม่ครบ คัดลอกลิงก์ใหม่อีกครั้ง' };
}

/** สถานะ: ok | removed | restricted | offline | unknown (ดึงไม่ได้ แต่ยังเพิ่มเองได้) */
export async function fetchInfo(id) {
  if (!navigator.onLine) return { status: 'offline' };
  const q = `https://www.youtube.com/oembed?format=json&url=${encodeURIComponent('https://www.youtube.com/watch?v=' + id)}`;
  try {
    const r = await fetch(q, { signal: AbortSignal.timeout(12000), credentials: 'omit' });
    if (r.status === 404 || r.status === 400) return { status: 'removed' };
    if (r.status === 401 || r.status === 403) return { status: 'restricted' };
    if (!r.ok) return { status: 'unknown' };
    const j = await r.json();
    return { status: 'ok', title: String(j.title ?? ''), channel: String(j.author_name ?? ''), thumbnail: String(j.thumbnail_url ?? '') };
  } catch {
    return { status: navigator.onLine ? 'unknown' : 'offline' };
  }
}
const INFO_TEXT = {
  removed: 'ไม่พบวิดีโอนี้ อาจถูกลบหรือลิงก์ผิด',
  restricted: 'วิดีโอนี้เป็นส่วนตัวหรือเจ้าของปิดการเล่นนอก YouTube เพิ่มได้ แต่มักเล่นในแอปไม่ได้ ลองหาคลิปอื่นของเพลงเดียวกัน',
  offline: 'ไม่มีอินเทอร์เน็ต จึงยังตรวจวิดีโอไม่ได้ กรอกชื่อเองแล้วบันทึกไว้ก่อนได้',
  unknown: 'ดึงชื่อจาก YouTube ไม่สำเร็จ กรอกชื่อเพลงเองได้',
};
const datalist = (id, key) => `<datalist id="${id}">${[...new Set([...songs.values()].map((s) => s[key]).filter(Boolean))].map((v) => `<option value="${esc(v)}">`).join('')}</datalist>`;
const fields = (s) => {
  const f = (n, t, v, x = '') => `<label class="field"><span>${t}</span><input name="${n}" value="${esc(v)}" maxlength="200" autocomplete="off" ${x}></label>`;
  return `${f('title', 'ชื่อเพลง', s.title, 'required')}${f('artist', 'ชื่อนักร้อง', s.artist, 'list="dl-artist"')}${f('category', 'หมวดหมู่', s.category, 'list="dl-cat" placeholder="เช่น ลูกทุ่ง, สตริง"')}${datalist('dl-artist', 'artist')}${datalist('dl-cat', 'category')}`;
};

let session = 0;
export async function openAdd(text) {
  const { id, error } = parseYouTube(text);
  if (error) { toast(error, 'error'); return false; }
  const have = findByVideo(id);
  if (have) {
    openDialog({
      title: 'มีเพลงนี้แล้ว', cls: 'small', body: `<div class="found">${cover(have)}<div><b>${esc(have.title)}</b><small>${esc(have.artist)}</small></div></div>`,
      footer: `<button class="btn" data-action="dialog-close">ปิด</button><button class="btn primary" data-action="song-play" data-id="${have.id}" data-list="one">ร้องเพลงนี้</button>`,
    });
    return true;
  }
  const my = ++session;
  const d = openDialog({ title: 'เพิ่มเพลงจาก YouTube', body: '<div class="loading"><i class="spin"></i><p>กำลังตรวจวิดีโอ</p></div>', onClose: () => { session++; } });
  const info = await fetchInfo(id);
  if (my !== session) return true; // ปิดไปแล้ว
  const body = $('.sheet-body', d);
  if (info.status === 'removed') {
    body.innerHTML = `<div class="empty">${icon('alert')}<h3>เพิ่มเพลงนี้ไม่ได้</h3><p>${INFO_TEXT.removed}</p><button class="btn primary" data-action="dialog-close">ใช้ลิงก์อื่น</button></div>`;
    return true;
  }
  const draft = { videoId: id, title: info.title ?? '', artist: '', category: '', thumbnail: info.thumbnail || `https://i.ytimg.com/vi/${id}/hqdefault.jpg` };
  body.innerHTML = `${INFO_TEXT[info.status] ? `<div class="notice warn">${icon(info.status === 'offline' ? 'offline' : 'alert')}<span>${INFO_TEXT[info.status]}</span></div>` : ''}
    <form id="add-form" class="song-form"><div>${cover(draft, 'big')}${info.channel ? `<p class="hint">ช่อง ${esc(info.channel)}</p>` : ''}</div><div>${fields(draft)}</div></form>`;
  d.insertAdjacentHTML('beforeend', '<footer><button class="btn" form="add-form" value="save">บันทึกลงคลัง</button><button class="btn primary" form="add-form" value="sing">บันทึกแล้วร้องเลย</button></footer>');
  $('#add-form', d).addEventListener('submit', async (e) => {
    e.preventDefault();
    const sing = e.submitter?.value === 'sing';
    try {
      const row = await addSong({ ...draft, ...Object.fromEntries(new FormData(e.target)) });
      d.close();
      if (!sing) toast('เพิ่มเพลงแล้ว');
      else { location.hash = '#/karaoke'; await player.playIds([row.id], 0); }
    } catch (err) { toast(errorText(err), 'error'); }
  });
  if (!draft.title) $('[name=title]', d).focus();
  return true;
}

export function openEdit(id) {
  const s = songs.get(id);
  const d = openDialog({
    title: 'แก้ไขข้อมูลเพลง',
    body: `<form id="edit-form" class="song-form"><div>${cover(s, 'big')}</div><div>${fields(s)}${s.kind === 'file' ? '' : `<label class="field"><span>ลิงก์ YouTube</span><input name="url" value="${esc(s.url)}" inputmode="url" autocomplete="off" required></label>`}</div></form>`,
    footer: '<button class="btn" data-action="dialog-close">ยกเลิก</button><button class="btn primary" form="edit-form">บันทึก</button>',
  });
  $('#edit-form', d).addEventListener('submit', async (e) => {
    e.preventDefault();
    const { url, ...v } = Object.fromEntries(new FormData(e.target));
    const link = s.kind === 'file' ? { id: s.videoId } : parseYouTube(url);
    if (link.error) return toast(link.error, 'error');
    const swapped = link.id !== s.videoId;
    try {
      await updateSong(id, { ...v, videoId: link.id, ...(swapped && { thumbnail: '', duration: 0, issue: null }) });
      d.close();
      if (swapped && player.id === id) await player.reload();
      toast('บันทึกข้อมูลเพลงแล้ว');
    } catch (err) { toast(errorText(err), 'error'); }
  });
}

register({
  'add-open': () => {
    const d = openDialog({
      title: 'เพิ่มเพลง',
      body: `${linkForm('dlg')}<p class="hint">วางลิงก์ YouTube หรือเลือกไฟล์เพลงในเครื่อง เพลงจากไฟล์ตัดเสียงร้องและปรับเสียงได้</p>`,
    });
    $('input', d).focus();
  },
  'add-submit': async (form) => {
    const i = form.elements.link;
    if (!await openAdd(i.value)) return i.select();
    i.value = '';
    form.closest('dialog')?.close();
  },
  'add-paste': async (el) => {
    const i = el.closest('form').elements.link;
    try {
      i.value = (await navigator.clipboard.readText()).trim();
    } catch { i.focus(); return toast('เบราว์เซอร์ไม่ให้อ่านคลิปบอร์ด กดค้างในช่องแล้วเลือก “วาง”', 'info'); }
    el.closest('form').requestSubmit();
  },
  'song-edit': (el) => { el.closest('dialog')?.close(); openEdit(el.dataset.id); },
});
export const linkForm = (id) => `<form class="link-form" data-submit="add-submit"><label class="link-box">${icon('link')}<input name="link" id="link-${id}" inputmode="url" autocomplete="off" placeholder="วางลิงก์ YouTube" aria-label="ลิงก์ YouTube"><button type="button" class="icon-btn" data-action="add-paste" aria-label="วางจากคลิปบอร์ด">${icon('paste')}</button></label><button class="btn primary">เพิ่มเพลง</button><button type="button" class="btn" data-action="file-add">${icon('upload')}เพิ่มไฟล์</button></form>`;
