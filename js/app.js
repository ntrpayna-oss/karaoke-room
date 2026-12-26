// จุดเริ่มต้นของแอป: เปิดฐานข้อมูล, นำทาง, สถานะเน็ต, รับลิงก์ที่แชร์มา, ลงทะเบียน PWA
import { loadAll } from './store.js';
import { on } from './events.js';
import { $, register, installDelegation, confirmDialog, reportError, errorText, esc } from './ui.js';
import { icon } from './icons.js';
import { player } from './player.js';
import { warmUp, place } from './youtube-player.js';
import { openAdd } from './youtube-import.js';
import { searchView } from './youtube-search.js';
import { homeView, libraryView, favoritesView } from './music-library.js';
import { playlistView } from './playlist.js';
import { karaokeView, installMiniPlayer, installKeyboard, leaveFullscreen, applyLook } from './karaoke-room.js';
import { editorView } from './lyrics-engine.js';
import { settingsView, applyTheme } from './settings.js';

const ROUTES = {
  home: { view: homeView, icon: 'home', label: 'หน้าแรก' },
  search: { view: searchView, icon: 'search', label: 'ค้นหาเพลง', wide: true },
  library: { view: libraryView, icon: 'library', label: 'คลังเพลง' },
  karaoke: { view: karaokeView, icon: 'karaoke', label: 'ห้องร้อง' },
  playlist: { view: playlistView, icon: 'playlist', label: 'เพลย์ลิสต์' },
  favorites: { view: favoritesView, icon: 'heart', label: 'เพลงโปรด' },
  settings: { view: settingsView, icon: 'settings', label: 'ตั้งค่า' },
  lyrics: { view: editorView, hidden: true },
};
let current = null, cleanup = null;

const parse = () => { const [, name = 'home', id = ''] = location.hash.split('/'); return ROUTES[name] ? [name, id] : ['home', '']; };
function paintNav() {
  const link = ([k, r]) => `<a href="#/${k}" class="${k === 'karaoke' ? 'main' : r.wide ? 'wide' : ''}" ${k === current[0] ? 'aria-current="page"' : ''}>${icon(r.icon)}<span>${r.label}</span></a>`;
  $('#nav').innerHTML = `<a class="brand" href="#/home"><img src="./assets/icons/icon.svg" alt="" width="36" height="36"><b>KARAOKE<br>ROOM</b></a>${Object.entries(ROUTES).filter(([, r]) => !r.hidden).map(link).join('')}`;
}
function show(first) {
  const next = parse();
  if (!first && next.join() === current.join()) return;
  const leaving = current && ROUTES[current[0]].view;
  if (leaving?.dirty?.()) {
    const to = location.hash;
    history.replaceState(null, '', '#/' + current.filter(Boolean).join('/'));
    confirmDialog({ title: 'ยังไม่ได้บันทึกเนื้อเพลง', text: 'ถ้าออกตอนนี้ ข้อความและเวลาที่แก้ไว้จะหายไป', ok: 'ออกโดยไม่บันทึก', danger: true }).then((yes) => { if (yes) { leaving.discard(); location.hash = to; } });
    return;
  }
  cleanup?.();
  cleanup = null;
  current = next;
  if (next[0] !== 'karaoke') leaveFullscreen().catch(() => { /* ออกไปแล้ว */ });
  const main = $('#view'), { view } = ROUTES[next[0]];
  document.body.dataset.view = next[0];
  document.title = `${view.title()} | KARAOKE ROOM`;
  const root = document.createElement('div');
  root.className = 'page';
  main.replaceChildren(root);
  cleanup = view.render(root, next[1]) ?? null;
  paintNav();
  place();
  scrollTo(0, 0);
  if (!first) main.focus({ preventScroll: true });
}

function paintNet() {
  const n = $('#net');
  n.hidden = navigator.onLine;
  document.body.classList.toggle('offline', !navigator.onLine);
  if (!navigator.onLine) n.innerHTML = `${icon('offline')}<span>ออฟไลน์ วิดีโอ YouTube เล่นไม่ได้ แต่ดูคลังและแก้เนื้อเพลงได้</span>`;
  place();
}
register({ reload: () => location.reload() });

function fatal(err) {
  document.body.classList.remove('booting');
  $('#view').innerHTML = `<div class="page"><div class="empty">${icon('alert')}<h3>เปิดแอปไม่สำเร็จ</h3><p>${esc(errorText(err))}</p><button class="btn primary" data-action="reload">โหลดใหม่</button></div></div>`;
}

/** รับคลิปจากปุ่ม “แชร์” ในแอป YouTube (Web Share Target) */
function takeShared() {
  const q = new URLSearchParams(location.search);
  const text = [q.get('url'), q.get('text'), q.get('title')].filter(Boolean).join(' ');
  if (!location.search) return;
  history.replaceState(null, '', location.pathname + (location.hash || '#/library'));
  if (text) openAdd(text).catch(reportError);
}

async function serviceWorker() {
  if (!('serviceWorker' in navigator) || !/^https?:$/.test(location.protocol) || !isSecureContext) return;
  const reg = await navigator.serviceWorker.register('./service-worker.js');
  const offer = (w) => {
    if (!w || !navigator.serviceWorker.controller) return;
    const bar = $('#update');
    bar.innerHTML = '<span>มีแอปเวอร์ชันใหม่</span><button class="btn small primary">อัปเดต</button>';
    bar.hidden = false;
    $('button', bar).addEventListener('click', () => {
      navigator.serviceWorker.addEventListener('controllerchange', () => location.reload(), { once: true });
      w.postMessage('skip-waiting');
    }, { once: true });
  };
  if (reg.waiting) offer(reg.waiting);
  reg.addEventListener('updatefound', () => {
    const w = reg.installing;
    w.addEventListener('statechange', () => { if (w.state === 'installed') offer(w); });
  });
}

async function boot() {
  installDelegation();
  try { await loadAll(); } catch (e) { return fatal(e); }
  applyTheme();
  applyLook();
  player.restore();
  installMiniPlayer();
  installKeyboard();
  addEventListener('hashchange', () => show());
  on('net', () => { paintNet(); if (navigator.onLine) warmUp(); });
  on('error', reportError);
  addEventListener('unhandledrejection', (e) => { e.preventDefault(); reportError(e.reason); });
  takeSharedHash();
  show(true);
  paintNet();
  document.body.classList.remove('booting');
  takeShared();
  warmUp();
  serviceWorker().catch((e) => console.warn('service worker', e));
}
const takeSharedHash = () => { if (location.search && !location.hash) history.replaceState(null, '', location.pathname + location.search + '#/library'); };
boot();
