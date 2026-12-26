// เพลย์ลิสต์: สร้าง, เปลี่ยนชื่อ, ลบ, เพิ่ม/เอาเพลงออก, ลากเรียงลำดับ, ร้องทั้งหมด
import { songs, playlists, savePlaylist, deletePlaylist } from './store.js';
import { newId } from './database.js';
import { on } from './events.js';
import { player } from './player.js';
import { $, esc, cover, register, toast, openDialog, confirmDialog, promptDialog, empty, sortable, moved } from './ui.js';
import { icon } from './icons.js';
import { songRow, searchSongs, markCurrent } from './music-library.js';

const alive = (p) => p.songIds.filter((id) => songs.has(id));

async function create(songIds = []) {
  const name = await promptDialog({ title: 'เพลย์ลิสต์ใหม่', label: 'ชื่อเพลย์ลิสต์', ok: 'สร้าง' });
  if (!name) return null;
  const p = await savePlaylist({ id: newId(), name, songIds, createdAt: Date.now() });
  toast(`สร้าง “${name}” แล้ว`);
  return p;
}
const collage = (ids) => `<span class="collage">${ids.length ? ids.slice(0, ids.length >= 4 ? 4 : 1).map((id) => cover(songs.get(id))).join('') : icon('playlist')}</span>`;

export const playlistView = {
  title: () => 'เพลย์ลิสต์',
  render(root, id) { return id ? this.detail(root, id) : this.list(root); },
  list(root) {
    const paint = () => {
      const all = [...playlists.values()].sort((a, b) => b.updatedAt - a.updatedAt);
      root.innerHTML = `<header class="page-head"><h1>${this.title()}</h1>${all.length ? `<button class="btn primary" data-action="playlist-new">${icon('plus')}${'สร้างเพลย์ลิสต์'}</button>` : ''}</header>
      ${all.length ? `<ul class="plists">${all.map((p) => { const ids = alive(p); return `<li><a href="#/playlist/${p.id}">${collage(ids)}<b>${esc(p.name)}</b><small>${`${ids.length} เพลง`}</small></a></li>`; }).join('')}</ul>`
    : empty('playlist', 'ยังไม่มีเพลย์ลิสต์', 'รวมเพลงที่อยากร้องต่อกันไว้เป็นชุด', `<button class="btn primary" data-action="playlist-new">${icon('plus')}${'สร้างเพลย์ลิสต์'}</button>`)}`;
    };
    paint();
    const offs = [on('playlists', paint), on('songs', paint)];
    return () => offs.forEach((f) => f());
  },
  detail(root, id) {
    const paint = () => {
      const p = playlists.get(id);
      if (!p) { location.hash = '#/playlist'; return; }
      const ids = alive(p);
      root.innerHTML = `<a class="back" href="#/playlist">${icon('back')}${'เพลย์ลิสต์ทั้งหมด'}</a>
      <header class="pl-head">${collage(ids)}<div><h1>${esc(p.name)}</h1><p>${`${ids.length} เพลง`}</p>
      <div class="row wrap"><button class="btn primary" data-action="playlist-play" data-id="${id}">${icon('play')}${'ร้องทั้งหมด'}</button><button class="btn" data-action="playlist-pick" data-id="${id}">${icon('plus')}${'เพิ่มเพลง'}</button>
      <button class="icon-btn" data-action="playlist-rename" data-id="${id}" aria-label="${'เปลี่ยนชื่อ'}">${icon('edit')}</button><button class="icon-btn" data-action="playlist-delete" data-id="${id}" aria-label="${'ลบเพลย์ลิสต์'}">${icon('trash')}</button></div></div></header>
      ${ids.length ? `<ul class="songs sortable">${ids.map((s, i) => songRow(songs.get(s), { list: 'pl:' + id, extra: orderKeys('playlist-move', i, ids.length, id) + `<button class="icon-btn" data-action="playlist-remove" data-id="${id}" data-song="${s}" aria-label="${'เอาออกจากเพลย์ลิสต์'}">${icon('close')}</button>` })).join('')}</ul>`
    : empty('playlist', 'เพลย์ลิสต์นี้ยังไม่มีเพลง', 'เลือกเพลงจากคลังมาใส่ได้เลย')}`;
      const ul = $('.sortable', root);
      if (ul) sortable(ul, (a, b) => savePlaylist({ ...p, songIds: moved(ids, a, b) }));
    };
    paint();
    const offs = [on('playlists', paint), on('songs', paint), on('player:song', markCurrent)];
    return () => offs.forEach((f) => f());
  },
};
/** ที่จับสำหรับลาก + ปุ่มขึ้น/ลงสำหรับคีย์บอร์ดและโปรแกรมอ่านจอ */
export const orderKeys = (action, i, n, id = '') => `<span class="order"><button class="icon-btn" data-action="${action}" data-id="${id}" data-from="${i}" data-to="${i - 1}" ${i ? '' : 'disabled'} aria-label="${'เลื่อนขึ้น'}">${icon('up')}</button><button class="icon-btn" data-action="${action}" data-id="${id}" data-from="${i}" data-to="${i + 1}" ${i < n - 1 ? '' : 'disabled'} aria-label="${'เลื่อนลง'}">${icon('down')}</button></span><span class="grip" aria-hidden="true">${icon('grip')}</span>`;

function picker(id) {
  const p = playlists.get(id), chosen = new Set();
  const d = openDialog({
    title: 'เพิ่มเพลงลงเพลย์ลิสต์', cls: 'tall',
    body: `<label class="search">${icon('search')}<input type="search" id="pick-q" placeholder="${'ค้นหาเพลง'}" aria-label="${'ค้นหาเพลง'}"></label><ul class="pick" id="pick-list"></ul>`,
    footer: `<button class="btn" data-action="dialog-close">${'ยกเลิก'}</button><button class="btn primary" id="pick-ok" disabled></button>`,
  });
  const ok = $('#pick-ok', d);
  const label = () => { ok.disabled = !chosen.size; ok.textContent = `เพิ่ม ${chosen.size} เพลง`; };
  const paint = (q = '') => {
    const list = searchSongs(q).filter((s) => !p.songIds.includes(s.id)).slice(0, 200);
    $('#pick-list', d).innerHTML = list.map((s) => `<li><label><input type="checkbox" value="${s.id}" ${chosen.has(s.id) ? 'checked' : ''}>${cover(s)}<span class="song-text"><b>${esc(s.title)}</b><small>${esc(s.artist)}</small></span></label></li>`).join('') || `<li class="hint">${songs.size ? 'ไม่มีเพลงให้เพิ่ม' : 'คลังเพลงยังว่างอยู่ เพิ่มเพลงในคลังก่อน'}</li>`;
  };
  $('#pick-q', d).addEventListener('input', (e) => paint(e.target.value));
  $('#pick-list', d).addEventListener('change', (e) => { if (e.target.checked) chosen.add(e.target.value); else chosen.delete(e.target.value); label(); });
  ok.addEventListener('click', async () => {
    const cur = playlists.get(id);
    await savePlaylist({ ...cur, songIds: [...cur.songIds, ...chosen] });
    d.close();
    toast(`เพิ่ม ${chosen.size} เพลงแล้ว`);
  });
  paint(); label();
}

register({
  'playlist-new': async () => { const p = await create(); if (p) location.hash = '#/playlist/' + p.id; },
  'playlist-play': async (el) => {
    const ids = alive(playlists.get(el.dataset.id));
    if (!ids.length) return toast('เพลย์ลิสต์นี้ยังไม่มีเพลง', 'info');
    location.hash = '#/karaoke';
    await player.playIds(ids, 0);
  },
  'playlist-pick': (el) => picker(el.dataset.id),
  'playlist-rename': async (el) => {
    const p = playlists.get(el.dataset.id);
    const name = await promptDialog({ title: 'เปลี่ยนชื่อเพลย์ลิสต์', label: 'ชื่อเพลย์ลิสต์', value: p.name, ok: 'บันทึก' });
    if (name) { await savePlaylist({ ...p, name }); toast('เปลี่ยนชื่อแล้ว'); }
  },
  'playlist-delete': async (el) => {
    const p = playlists.get(el.dataset.id);
    if (!await confirmDialog({ title: 'ลบเพลย์ลิสต์นี้?', text: `“${p.name}” จะหายไป แต่เพลงทั้งหมดยังอยู่ในคลัง`, ok: 'ลบเพลย์ลิสต์', danger: true })) return;
    await deletePlaylist(p.id);
    toast('ลบเพลย์ลิสต์แล้ว');
  },
  'playlist-remove': async (el) => {
    const p = playlists.get(el.dataset.id);
    await savePlaylist({ ...p, songIds: p.songIds.filter((x) => x !== el.dataset.song) });
    toast('เอาเพลงออกแล้ว');
  },
  'playlist-move': (el) => { const p = playlists.get(el.dataset.id); return savePlaylist({ ...p, songIds: moved(alive(p), +el.dataset.from, +el.dataset.to) }); },
  'playlist-add': (el) => {
    el.closest('dialog')?.close();
    const id = el.dataset.id;
    const all = [...playlists.values()].sort((a, b) => b.updatedAt - a.updatedAt);
    openDialog({
      title: 'เพิ่มลงเพลย์ลิสต์', cls: 'small',
      body: `<div class="menu"><button class="menu-item" data-action="playlist-add-new" data-song="${id}">${icon('plus')}<span>${'สร้างเพลย์ลิสต์ใหม่'}</span></button>
      ${all.map((p) => { const has = p.songIds.includes(id); return `<button class="menu-item" data-action="playlist-add-to" data-id="${p.id}" data-song="${id}" ${has ? 'disabled' : ''}>${icon(has ? 'check' : 'playlist')}<span>${esc(p.name)}<small>${has ? 'มีเพลงนี้แล้ว' : `${alive(p).length} เพลง`}</small></span></button>`; }).join('')}</div>`,
    });
  },
  'playlist-add-new': async (el) => { el.closest('dialog').close(); await create([el.dataset.song]); },
  'playlist-add-to': async (el) => {
    const p = playlists.get(el.dataset.id);
    await savePlaylist({ ...p, songIds: [...p.songIds, el.dataset.song] });
    el.closest('dialog').close();
    toast(`เพิ่มลง “${p.name}” แล้ว`);
  },
});
