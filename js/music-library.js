// หน้าแรก, คลังเพลง, เพลงโปรด: ค้นหา เรียง กรองหมวดหมู่ เมนูเพลง
import { songs, playlists, settings, setSetting, updateSong, deleteSong } from './store.js';
import { linkForm } from './youtube-import.js';
import { player } from './player.js';
import { on } from './events.js';
import { $, $$, esc, time, cover, lazyList, register, toast, openDialog, confirmDialog, empty } from './ui.js';
import { icon } from './icons.js';
import { season, left, fireworks } from './newyear.js';

const collator = new Intl.Collator('th', { numeric: true, sensitivity: 'base' });
const ISSUE = { removed: 'วิดีโอถูกลบหรือเป็นส่วนตัว', embed: 'เล่นนอก YouTube ไม่ได้', invalid: 'ลิงก์ไม่ถูกต้อง', html5: 'เล่นไม่ได้บนเครื่องนี้' };

// ---------- แถวเพลง ----------
export const songRow = (s, { list = '', extra = '' } = {}) => `<li class="song${player.id === s.id ? ' current' : ''}" data-song="${s.id}">
  <button class="song-main" data-action="song-play" data-id="${s.id}" data-list="${list}">${cover(s)}<span class="song-text"><b>${esc(s.title)}</b><small${s.issue ? ' class="bad"' : ''}>${s.issue ? ISSUE[s.issue] : esc(s.artist || 'ไม่ระบุนักร้อง')}</small></span></button>
  ${s.duration ? `<span class="song-time">${time(s.duration)}</span>` : ''}
  <button class="icon-btn fav" data-action="song-fav" data-id="${s.id}" aria-pressed="${s.favorite}" aria-label="เพลงโปรด">${icon(s.favorite ? 'heartOn' : 'heart')}</button>
  ${extra || `<button class="icon-btn" data-action="song-menu" data-id="${s.id}" aria-label="ตัวเลือกของ ${esc(s.title)}">${icon('more')}</button>`}</li>`;
/** อัปเดตเฉพาะแถวที่เปลี่ยน ไม่วาดรายการใหม่ทั้งหมด */
function patchRow(root, id) {
  for (const n of $$(`li.song[data-song="${id}"]`, root)) n.outerHTML = songRow(songs.get(id), { list: $('.song-main', n).dataset.list });
}
export function markCurrent() { for (const n of $$('li.song[data-song]')) n.classList.toggle('current', n.dataset.song === player.id); }
const ADD = (cls = 'primary') => `<button class="btn ${cls}" data-action="add-open">${icon('plus')}เพิ่มเพลง</button>`;

// ---------- ค้นหา / เรียง ----------
const view = { q: '', filter: 'all', category: '' };
const norm = (s) => s.normalize('NFC').toLowerCase();
export function searchSongs(q) {
  const words = norm(q).split(/\s+/).filter(Boolean);
  return [...songs.values()].filter((s) => { const t = norm(`${s.title} ${s.artist} ${s.category}`); return words.every((w) => t.includes(w)); });
}
const SORTS = { added: 'เพิ่มล่าสุด', title: 'ชื่อเพลง', artist: 'นักร้อง', plays: 'ร้องบ่อย', recent: 'ร้องล่าสุด' };
const SORT_FN = {
  added: (a, b) => b.addedAt - a.addedAt, title: (a, b) => collator.compare(a.title, b.title),
  artist: (a, b) => collator.compare(a.artist || '\uffff', b.artist || '\uffff') || collator.compare(a.title, b.title),
  plays: (a, b) => b.playCount - a.playCount || b.lastPlayed - a.lastPlayed, recent: (a, b) => b.lastPlayed - a.lastPlayed,
};
const categories = () => [...new Set([...songs.values()].map((s) => s.category).filter(Boolean))].sort(collator.compare);
let shown = []; // ลำดับที่เห็นบนจอ ใช้เป็นคิวเมื่อแตะเล่น

export const libraryView = {
  title: () => 'คลังเพลงของฉัน',
  render(root) {
    let stopLazy = null;
    root.innerHTML = `<header class="page-head"><h1>${this.title()}</h1>${ADD()}</header>
      <div class="tools"><label class="search">${icon('search')}<input type="search" data-input="lib-search" value="${esc(view.q)}" placeholder="ค้นหาชื่อเพลง นักร้อง" aria-label="ค้นหาเพลง"></label>
      <select data-change="lib-sort" aria-label="เรียงตาม">${Object.entries(SORTS).map(([k, n]) => `<option value="${k}" ${settings.sort === k ? 'selected' : ''}>${n}</option>`).join('')}</select></div>
      <div class="chips scroll" id="lib-filters"></div><p class="count" id="lib-count" aria-live="polite"></p><ul class="songs" id="lib-list"></ul><div id="lib-empty"></div>`;
    const paint = () => {
      stopLazy?.();
      const cats = categories();
      if (view.filter === 'cat' && !cats.includes(view.category)) { view.filter = 'all'; view.category = ''; }
      const chip = (f, c, n) => `<button class="chip" data-action="lib-filter" data-filter="${f}" data-cat="${esc(c)}" aria-pressed="${view.filter === f && view.category === c}">${esc(n)}</button>`;
      $('#lib-filters', root).innerHTML = songs.size ? chip('all', '', 'ทั้งหมด') + ([...songs.values()].some((s) => s.kind === 'file') ? chip('file', '', 'จากไฟล์') : '') + cats.map((c) => chip('cat', c, c)).join('') : '';
      let list = searchSongs(view.q);
      if (view.filter === 'file') list = list.filter((s) => s.kind === 'file');
      if (view.filter === 'cat') list = list.filter((s) => s.category === view.category);
      if (settings.sort === 'recent') list = list.filter((s) => s.lastPlayed);
      list.sort(SORT_FN[settings.sort]);
      shown = list.map((s) => s.id);
      $('.tools', root).hidden = !songs.size;
      $('#lib-count', root).textContent = songs.size ? `${list.length} เพลง` : '';
      stopLazy = lazyList($('#lib-list', root), list, (s) => songRow(s, { list: 'library' }));
      $('#lib-empty', root).innerHTML = !songs.size ? empty('library', 'คลังเพลงยังว่างอยู่', 'วางลิงก์ YouTube หรือเลือกไฟล์เพลงในเครื่อง', linkForm('lib'))
        : !list.length ? empty('search', 'ไม่พบเพลง', 'ลองเปลี่ยนคำค้นหรือตัวกรอง') : '';
    };
    paint();
    this.paint = paint;
    const offs = [on('songs', (e) => {
      // กดหัวใจ: แก้แถวเดียว นอกนั้นอาจเปลี่ยนลำดับหรือตัวกรอง ต้องวาดใหม่
      if (e?.keys?.every((k) => k === 'favorite' || k === 'issue')) patchRow(root, e.id); else paint();
    }), on('player:song', markCurrent)];
    return () => { offs.forEach((f) => f()); stopLazy?.(); this.paint = null; };
  },
};

// ---------- เพลงโปรด ----------
const favs = () => [...songs.values()].filter((s) => s.favorite).sort(SORT_FN.title);
export const favoritesView = {
  title: () => 'เพลงโปรด',
  render(root) {
    const paint = () => {
      const list = favs();
      root.innerHTML = `<header class="page-head"><h1>${this.title()}</h1>${list.length ? `<button class="btn primary" data-action="fav-play">${icon('play')}ร้องทั้งหมด</button>` : ''}</header>
        ${list.length ? `<p class="count">${list.length} เพลง</p><ul class="songs">${list.map((s) => songRow(s, { list: 'fav' })).join('')}</ul>` : empty('heart', 'ยังไม่มีเพลงโปรด', 'กดหัวใจที่เพลงในคลัง แล้วเพลงจะมารวมกันที่นี่', '<a class="btn primary" href="#/library">ไปที่คลังเพลง</a>')}`;
    };
    paint();
    const offs = [on('songs', paint), on('player:song', markCurrent)];
    return () => offs.forEach((f) => f());
  },
};

// ---------- หน้าแรก ----------
const tile = (s, list) => `<li class="tile" data-song="${s.id}"><button data-action="song-play" data-id="${s.id}" data-list="${list}">${cover(s, 'big')}<b>${esc(s.title)}</b><small>${esc(s.artist || 'ไม่ระบุนักร้อง')}</small></button></li>`;
const homeLists = {
  recent: () => [...songs.values()].filter((s) => s.lastPlayed).sort(SORT_FN.recent).slice(0, 12),
  favHome: () => favs().slice(0, 12),
  fav: favs,
  added: () => [...songs.values()].sort(SORT_FN.added),
};
/** เพลงเด่น: เพลงที่ร้องได้ทันที (มีเนื้อซิงก์) ที่ชอบหรือร้องบ่อย ถ้าไม่มีใช้เพลงที่เพิ่งเพิ่ม */
function featured() {
  const score = (s) => (s.issue ? -200 : 0) + (s.favorite ? 20 : 0) + Math.min(15, s.playCount) + s.addedAt / 1e13;
  return [...songs.values()].sort((a, b) => score(b) - score(a))[0];
}
/** การ์ดต้อนรับ: ช่วงปีใหม่มีพลุและนับถอยหลัง นอกช่วงเป็นหัวข้อปกติ */
function hero(first) {
  const ny = season(), cell = (n, u) => `<div><b>${String(n).padStart(2, '0')}</b><span>${u}</span></div>`;
  const top = ny?.mode === 'count' ? `<h2>นับถอยหลังสู่ปีใหม่ ${ny.year}</h2><div class="count-ny" id="ny" data-at="${ny.at}" role="timer" aria-label="นับถอยหลังสู่ปีใหม่">${left(ny.at).map((n, i) => cell(n, ['วัน', 'ชั่วโมง', 'นาที', 'วินาที'][i])).join('')}</div>`
    : ny ? `<h2>ขอให้เป็นปีที่ร้องเพลงสนุกทุกวัน</h2><p class="hail">สวัสดีปีใหม่ ${ny.year}</p>` : `<h2>${first ? 'เริ่มจากเพลงแรกของคุณ' : 'เจอเพลงถูกใจ วางลิงก์ได้เลย'}</h2>`;
  return `<section class="hero">${ny ? '<canvas aria-hidden="true"></canvas>' : ''}${top}${first ? '<p>วางลิงก์ YouTube แล้วขึ้นเวทีร้องได้ทันที หรือเลือกไฟล์เพลงในเครื่องเพื่อตัดเสียงร้องและปรับเสียง</p>' : ''}${linkForm('home')}</section>`;
}
export const homeView = {
  title: () => 'หน้าแรก',
  render(root) {
    const h = new Date().getHours();
    const hello = h < 5 ? 'ดึกแล้ว ยังไม่ง่วงใช่ไหม' : h < 12 ? 'สวัสดีตอนเช้า' : h < 17 ? 'สวัสดีตอนบ่าย' : 'สวัสดีตอนเย็น';
    root.innerHTML = `<header class="page-head home-head"><div><p>${hello}</p><h1>วันนี้ร้องเพลงอะไรดี</h1></div>
      <label class="search" id="home-find">${icon('search')}<input type="search" data-input="home-search" placeholder="ค้นหาในคลังเพลง" aria-label="ค้นหาเพลง"></label></header>
      <div id="home-results" hidden></div><div id="home-body"></div>`;
    let stop = null;
    const light = () => { stop?.(); const cv = $('.hero canvas', root); stop = cv ? fireworks(cv) : null; };
    const tick = setInterval(() => { const n = $('#ny', root); if (!n) return; const v = left(+n.dataset.at); if (!v.some(Boolean)) return paint(); $$('b', n).forEach((b, i) => { const t = String(v[i]).padStart(2, '0'); if (b.textContent !== t) b.textContent = t; }); }, 1000);
    const sec = (title, body, link = '') => `<section class="home-sec"><header><h2>${title}</h2>${link}</header>${body}</section>`;
    const paint = () => {
      const typing = document.activeElement?.closest?.('#home-body .link-form')?.elements.link.value; // ไม่ให้ข้อความที่พิมพ์ค้างหาย
      const f = featured(), body = $('#home-body', root);
      $('#home-find', root).hidden = !f;
      if (!f) {
        body.innerHTML = `<div class="hero-grid solo">${hero(true)}</div>`;
        light();
        return;
      }
      const rc = homeLists.recent(), fv = homeLists.favHome(), cats = categories();
      const pl = [...playlists.values()].sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 8);
      const go = rc[0] ?? f; // ชวนกลับไปเพลงที่ร้องค้างไว้ก่อน
      body.innerHTML = `<div class="hero-grid">${hero(false)}
        <button class="song-card" data-action="song-play" data-id="${go.id}" data-list="${rc.length ? 'recent' : 'added'}">${cover(go, 'big')}<span><small>${rc.length ? 'ร้องต่อจากครั้งก่อน' : 'พร้อมขึ้นเวที'}</small><b>${esc(go.title)}</b><small>${esc(go.artist || 'ไม่ระบุนักร้อง')}</small></span><span class="go">${icon('play')}</span></button></div>
        ${rc.length ? sec('ร้องล่าสุด', `<ul class="tiles">${rc.map((s) => tile(s, 'recent')).join('')}</ul>`) : sec('เพิ่งเพิ่ม', `<ul class="tiles">${homeLists.added().slice(0, 12).map((s) => tile(s, 'added')).join('')}</ul>`, '<a href="#/library">ดูทั้งหมด</a>')}
        ${fv.length ? sec('เพลงโปรด', `<ul class="tiles">${fv.map((s) => tile(s, 'fav')).join('')}</ul>`, '<a href="#/favorites">ดูทั้งหมด</a>') : ''}
        ${sec('เพลย์ลิสต์ของฉัน', pl.length ? `<ul class="tiles">${pl.map((p) => { const ids = p.songIds.filter((i) => songs.has(i)); return `<li class="tile"><a href="#/playlist/${p.id}">${ids.length ? cover(songs.get(ids[0]), 'big stack') : `<span class="cover big blank">${icon('playlist')}</span>`}<b>${esc(p.name)}</b><small>${ids.length} เพลง</small></a></li>`; }).join('')}</ul>` : '<p class="hint">รวมเพลงที่อยากร้องต่อกันไว้เป็นชุด</p>', pl.length ? '<a href="#/playlist">ดูทั้งหมด</a>' : '<button class="link" data-action="playlist-new">สร้างเพลย์ลิสต์</button>')}
        ${cats.length ? sec('หมวดหมู่', `<div class="chips">${cats.map((c) => `<button class="chip" data-action="home-cat" data-cat="${esc(c)}">${esc(c)} <small>${[...songs.values()].filter((s) => s.category === c).length}</small></button>`).join('')}</div>`) : ''}`;
      light();
      if (typing) { const i = $('.link-form input', body); i.value = typing; i.focus(); }
    };
    this.search = (q) => {
      const box = $('#home-results', root), on = !!q.trim();
      box.hidden = !on;
      $('#home-body', root).hidden = on;
      if (!on) return;
      const r = searchSongs(q).slice(0, 30);
      shown = r.map((s) => s.id);
      box.innerHTML = r.length ? `<ul class="songs">${r.map((s) => songRow(s, { list: 'library' })).join('')}</ul>` : empty('search', 'ไม่พบเพลงในคลัง', 'ลองคำอื่น หรือเพิ่มจากลิงก์ YouTube', ADD(''));
    };
    paint();
    const again = () => { paint(); const q = $('#home-find input', root).value; if (q.trim()) this.search(q); };
    const offs = [on('songs', again), on('playlists', paint), on('player:song', markCurrent)];
    return () => { offs.forEach((f) => f()); clearInterval(tick); stop?.(); };
  },
};

// ---------- เมนูเพลง ----------
const listIds = (name, id) => {
  if (name === 'one') return [id];
  if (name === 'library') return shown;
  if (name?.startsWith('pl:')) return playlists.get(name.slice(3))?.songIds.filter((x) => songs.has(x)) ?? [id];
  return homeLists[name] ? homeLists[name]().map((s) => s.id) : [id];
};
function songMenu(id) {
  const s = songs.get(id);
  const it = (a, ic, t) => `<button class="menu-item" data-action="${a}" data-id="${id}">${icon(ic)}<span>${t}</span></button>`;
  openDialog({
    title: s.title, cls: 'small',
    body: `<div class="menu">${it('song-next', 'next', 'ร้องเป็นเพลงถัดไป')}${it('song-queue', 'queue', 'ต่อท้ายคิว')}${it('playlist-add', 'playlist', 'เพิ่มลงเพลย์ลิสต์')}${it('song-edit', 'edit', 'แก้ไขข้อมูลเพลง')}${s.kind === 'file' ? '' : `<a class="menu-item" href="${esc(s.url)}" target="_blank" rel="noopener">${icon('external')}<span>เปิดใน YouTube</span></a>`}${it('song-delete', 'trash', 'ลบออกจากคลัง')}</div>
    <p class="hint">${[s.category, `ร้องแล้ว ${s.playCount} ครั้ง`].filter(Boolean).map(esc).join(', ')}</p>`,
  });
}
const shut = (el) => el.closest('dialog')?.close();

register({
  'song-play': async (el) => {
    const id = el.dataset.id, ids = listIds(el.dataset.list, id), i = ids.indexOf(id);
    shut(el);
    location.hash = '#/karaoke';
    if (player.id === id && player.queue.length > 1 && !el.dataset.list?.startsWith('pl:')) return player.play();
    await player.playIds(i < 0 ? [id] : ids, Math.max(0, i));
  },
  'fav-play': async () => { location.hash = '#/karaoke'; await player.playIds(favs().map((s) => s.id), 0); },
  'song-fav': async (el) => {
    const s = songs.get(el.dataset.id);
    await updateSong(s.id, { favorite: !s.favorite });
    toast(s.favorite ? 'นำออกจากเพลงโปรดแล้ว' : 'เพิ่มในเพลงโปรดแล้ว');
  },
  'song-menu': (el) => songMenu(el.dataset.id),
  'song-next': (el) => { shut(el); player.enqueue([el.dataset.id], true); toast('จะเล่นเป็นเพลงถัดไป'); },
  'song-queue': (el) => { shut(el); player.enqueue([el.dataset.id]); toast('ต่อท้ายคิวแล้ว'); },
  'song-delete': async (el) => {
    shut(el);
    const s = songs.get(el.dataset.id);
    if (!await confirmDialog({ title: 'ลบเพลงนี้?', text: `“${s.title}” จะถูกลบออกจากคลังและเพลย์ลิสต์ ${s.kind === 'file' ? 'ไฟล์ต้นฉบับในเครื่อง' : 'วิดีโอบน YouTube '}ไม่ถูกแตะต้อง`, ok: 'ลบเพลง', danger: true })) return;
    await deleteSong(s.id);
    toast('ลบเพลงแล้ว');
  },
  'lib-search': (el) => { view.q = el.value; libraryView.paint?.(); },
  'lib-sort': async (el) => { await setSetting('sort', el.value); libraryView.paint?.(); },
  'lib-filter': (el) => { view.filter = el.dataset.filter; view.category = el.dataset.cat; libraryView.paint?.(); },
  'home-cat': (el) => { view.q = ''; view.filter = 'cat'; view.category = el.dataset.cat; location.hash = '#/library'; },
  'home-search': (el) => homeView.search(el.value),
});
