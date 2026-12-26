// หน้าตั้งค่า: ธีม, เนื้อเพลง, เลย์เอาต์และเสียงเริ่มต้น, สำรอง/กู้คืน, ล้างข้อมูล
import { settings, setSetting, songs, playlists, clearEverything } from './store.js';
import { requestPersistence, hasLegacy, deleteLegacy } from './database.js';
import { createBackup, inspectBackup, restoreBackup } from './backup.js';
import { player } from './player.js';
import { SHORTCUTS, lookHTML, applyLook } from './karaoke-room.js';
import { emit, on } from './events.js';
import { $, esc, date, slider, register, toast, openDialog, confirmDialog, pickFiles, download, paintRange } from './ui.js';
import { hasKey, forgetSearch } from './youtube-search.js';
import { icon } from './icons.js';

const THEMES = { midnight: 'มิดไนท์', oled: 'ดำสนิท', ruby: 'ห้องทับทิม' };
const LAYOUTS = { video: 'วิดีโอใหญ่', lyrics: 'เนื้อเพลงใหญ่' };
export function applyTheme() {
  document.documentElement.dataset.theme = settings.theme;
  document.querySelector('meta[name=theme-color]').content = getComputedStyle(document.documentElement).getPropertyValue('--bg').trim();
  emit('theme');
}
const sec = (v) => `${v > 0 ? '+' : ''}${v.toFixed(1)} วิ`;
let installEvent = null;
addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installEvent = e; emit('install'); });
addEventListener('appinstalled', () => { installEvent = null; emit('install'); });

const card = (title, body) => `<section class="set"><h2>${title}</h2><div>${body}</div></section>`;
const seg = (label, key, opts) => `<div class="set-row"><span>${label}</span><div class="seg" role="group" aria-label="${label}">${Object.entries(opts).map(([k, n]) => `<button data-action="set-seg" data-k="${key}" data-v="${k}" aria-pressed="${settings[key] === k}">${n}</button>`).join('')}</div></div>`;

export const settingsView = {
  title: () => 'ตั้งค่า',
  render(root) {
    const paint = () => {
      root.innerHTML = `<header class="page-head"><h1>${this.title()}</h1></header><div class="sets">
      ${card('หน้าตา', seg('ธีม', 'theme', THEMES) + '<div id="set-install"></div>')}
      ${card('เนื้อเพลง', `<p class="ly-sample" aria-hidden="true">ตัวอย่างเนื้อเพลง</p>${lookHTML()}${slider({ id: 'gl-off', label: 'เลื่อนเวลาเนื้อเพลงทุกเพลง', min: -5, max: 5, step: 0.1, value: settings.lyricsOffset, fmt: sec, input: 'set-offset', change: 'set-offset-save' })}<p class="hint">+ ขึ้นช้าลง, − ขึ้นเร็วขึ้น ใช้ชดเชยลำโพงบลูทูธที่เสียงมาช้า ปรับเฉพาะเพลงได้ในห้องร้อง</p>`)}
      ${card('ห้องร้อง', seg('เลย์เอาต์เริ่มต้น', 'layout', LAYOUTS) + slider({ id: 'set-vol', label: 'ระดับเสียงเริ่มต้น', min: 0, max: 100, step: 1, value: settings.volume, fmt: (v) => `${v}%`, input: 'set-volume', change: 'volume-save' }))}
      ${card('ค้นหาใน YouTube', hasKey() ? '<div class="set-row"><span>API key<small>เก็บในเครื่องนี้ ไม่อยู่ในไฟล์สำรอง ค้นได้ราว 100 ครั้งต่อวัน</small></span><b>พร้อมใช้</b></div><button class="btn" data-action="yt-key-remove">เอาคีย์ออก</button>' : `<a class="set-link" href="#/search">${icon('search')}<span>เปิดระบบค้นหา<small>ใส่ API key ฟรีของคุณครั้งเดียว</small></span></a>`)}
      ${card('สำรองและกู้คืน', `<p class="hint">ไฟล์ JSON เก็บชื่อเพลง ลิงก์ YouTube เนื้อเพลงพร้อมเวลา เพลย์ลิสต์ เพลงโปรด และการตั้งค่า ไม่มีไฟล์วิดีโอหรือเสียง</p><div class="row wrap"><button class="btn" data-action="backup">${icon('download')}สำรองข้อมูล</button><button class="btn" data-action="restore">${icon('upload')}กู้คืนข้อมูล</button></div>`)}
      ${card('คีย์ลัด', `<dl class="keys-list">${SHORTCUTS.map(([k, v]) => `<div><dt><kbd>${k}</kbd></dt><dd>${v}</dd></div>`).join('')}</dl>`)}
      ${card('ล้างข้อมูล', `<p class="hint">ในเครื่องนี้มี ${songs.size} เพลง และ ${playlists.size} เพลย์ลิสต์</p><button class="btn danger" data-action="wipe">${icon('trash')}ล้างข้อมูลทั้งหมด</button><div id="set-legacy"></div>`)}
      <p class="hint">วิดีโอเล่นผ่าน YouTube และเป็นไปตาม<a href="https://www.youtube.com/t/terms" target="_blank" rel="noopener">ข้อกำหนดของ YouTube</a>กับ<a href="https://policies.google.com/privacy" target="_blank" rel="noopener">นโยบายความเป็นส่วนตัวของ Google</a></p></div>`;
      paintInstall(); paintLegacy();
    };
    const paintInstall = () => { const n = $('#set-install', root); if (n) n.innerHTML = installEvent ? `<button class="set-link" data-action="install">${icon('plus')}<span>ติดตั้งเป็นแอป<small>เปิดจากหน้าจอหลัก และแชร์คลิปจาก YouTube มาที่แอปนี้ได้</small></span></button>` : ''; };
    const paintLegacy = async () => {
      const n = $('#set-legacy', root);
      if (await hasLegacy() && n?.isConnected) n.innerHTML = `<button class="set-link" data-action="legacy-delete">${icon('trash')}<span>ลบข้อมูลเวอร์ชันเก่า<small>เพลงและเสียงบันทึกจากเวอร์ชัน 1 ยังค้างอยู่ในเครื่องและใช้พื้นที่</small></span></button>`;
    };
    paint();
    this.repaint = paint;
    const offs = [on('install', paintInstall), on('restored', paint), on('key', paint)];
    return () => { offs.forEach((f) => f()); this.repaint = null; };
  },
};
const slide = (el, fmt) => { paintRange(el); el.parentElement.querySelector('output').textContent = fmt(+el.value); };
function refreshAll() { applyTheme(); applyLook(); emit('songs'); emit('playlists'); emit('layout'); emit('volume'); emit('restored'); }

register({
  'set-seg': async (el) => { await setSetting(el.dataset.k, el.dataset.v); if (el.dataset.k === 'theme') applyTheme(); settingsView.repaint?.(); },
  'set-offset': (el) => { slide(el, sec); settings.lyricsOffset = +el.value; },
  'set-offset-save': (el) => setSetting('lyricsOffset', +el.value),
  'set-volume': (el) => { slide(el, (v) => `${v}%`); return player.setVolume(+el.value, false); },
  install: async () => { const e = installEvent; if (!e) return; await e.prompt(); installEvent = null; emit('install'); },
  backup: () => {
    if (!songs.size && !playlists.size) return toast('ยังไม่มีข้อมูลให้สำรอง', 'info');
    const t = new Date(), z = (n) => String(n).padStart(2, '0');
    download(createBackup(), `karaoke-room-backup-${t.getFullYear()}${z(t.getMonth() + 1)}${z(t.getDate())}-${z(t.getHours())}${z(t.getMinutes())}.json`);
    requestPersistence();
    toast(`สำรอง ${songs.size} เพลง ${playlists.size} เพลย์ลิสต์แล้ว`);
  },
  restore: async () => {
    const [file] = await pickFiles();
    if (!file) return;
    const b = await inspectBackup(file);
    const d = openDialog({
      title: 'กู้คืนข้อมูล', cls: 'small',
      body: `<p>ไฟล์สำรองเมื่อ ${esc(date(b.createdAt))}<br>${b.songs.length} เพลง, ${b.playlists.length} เพลย์ลิสต์</p>${b.rejected ? `<div class="notice warn">${icon('alert')}<span>มี ${b.rejected} รายการที่ข้อมูลไม่ถูกต้องหรือซ้ำ จะถูกข้าม</span></div>` : ''}
      <div class="menu"><button class="menu-item" data-mode="merge">${icon('plus')}<span>รวมกับข้อมูลเดิม<small>ข้ามวิดีโอที่มีอยู่แล้ว ไม่ลบอะไร</small></span></button>
      <button class="menu-item" data-mode="replace">${icon('undo')}<span>แทนที่ทั้งหมด<small>ลบข้อมูลปัจจุบันแล้วใช้ไฟล์สำรองนี้</small></span></button></div>`,
    });
    $('.menu', d).addEventListener('click', async (e) => {
      const mode = e.target.closest('[data-mode]')?.dataset.mode;
      if (!mode) return;
      d.close();
      if (mode === 'replace' && songs.size && !await confirmDialog({ title: 'แทนที่ข้อมูลทั้งหมด?', text: `${songs.size} เพลงและ ${playlists.size} เพลย์ลิสต์ในเครื่องจะถูกแทนที่ กู้กลับไม่ได้`, ok: 'แทนที่', danger: true })) return;
      try {
        if (mode === 'replace') player.unload();
        const r = await restoreBackup(b, mode);
        refreshAll();
        toast(`กู้คืนแล้ว ${r.songs} เพลง ${r.playlists} เพลย์ลิสต์`);
      } catch (err) { emit('error', err); }
    });
  },
  wipe: async () => {
    if (!await confirmDialog({ title: 'ล้างข้อมูลทั้งหมด?', text: `${songs.size} เพลง เนื้อเพลงทั้งหมด และ ${playlists.size} เพลย์ลิสต์จะถูกลบถาวร สำรองข้อมูลไว้ก่อนถ้ายังต้องการ`, ok: 'ลบทั้งหมด', danger: true })) return;
    player.unload();
    await clearEverything();
    forgetSearch();
    refreshAll();
    toast('ล้างข้อมูลแล้ว');
  },
  'legacy-delete': async (el) => {
    if (!await confirmDialog({ title: 'ลบข้อมูลเวอร์ชันเก่า?', text: 'เพลง ไฟล์เสียง และเสียงร้องที่บันทึกในเวอร์ชัน 1 จะถูกลบถาวร คลัง YouTube ไม่ถูกแตะต้อง', ok: 'ลบข้อมูลเก่า', danger: true })) return;
    await deleteLegacy();
    el.remove();
    toast('ลบข้อมูลเวอร์ชันเก่าแล้ว');
  },
});
