// ห้องคาราโอเกะ: โหมดวิดีโอ / โหมดเนื้อเพลง, แถบควบคุม, คิว, เต็มจอ, แถบเล่นย่อ, คีย์ลัด
import { player } from './player.js';
import { yt, ERROR_TEXT, watchSlot, place } from './youtube-player.js';
import { LyricsView, lyricsState, offsetOf } from './lyrics-engine.js';
import { settings, setSetting, songs, updateSong, LYRIC_COLORS } from './store.js';
import { on, emit } from './events.js';
import { $, $$, esc, time, cover, register, toast, openDialog, sortable, empty, slider, paintRange } from './ui.js';
import { icon } from './icons.js';
import { orderKeys } from './playlist.js';
import { ConcertStage } from './concert-stage.js';

// ---------- ไฟ LED ในห้อง: กรอบแสงแผ่ออกจากจอ (วาดครั้งเดียวต่อขนาดจอ แสงหายใจด้วย CSS) ----------
class Room {
  constructor(cv, parts) {
    this.cv = cv; this.parts = parts;
    this.ro = new ResizeObserver(() => this.draw());
    this.ro.observe(cv);
  }
  destroy() { this.ro.disconnect(); }
  draw() {
    const { cv } = this, c = cv.getContext('2d');
    const r = Math.min(2, devicePixelRatio), box = cv.getBoundingClientRect(), W = box.width, H = box.height;
    if (!W) return;
    cv.width = Math.round(W * r); cv.height = Math.round(H * r);
    c.setTransform(r, 0, 0, r, 0, 0);
    const css = getComputedStyle(document.documentElement), led = css.getPropertyValue('--led-rgb'), led2 = css.getPropertyValue('--led2-rgb');
    const rel = (n) => { const q = n.getBoundingClientRect(); return [q.left - box.left, q.top - box.top, q.right - box.left, q.bottom - box.top]; };
    const neon = ([x0, y0, x1, y1], color, e, w, rad) => {
      for (const [lw, al] of [[30, 0.05], [14, 0.1], [5, 0.22], [1.6, 0.8]]) {
        c.strokeStyle = `rgb(${color} / ${al * e})`;
        c.lineWidth = lw * w;
        c.beginPath(); c.roundRect(x0, y0, x1 - x0, y1 - y0, rad); c.stroke();
      }
    };
    const { video, stage, title } = this.parts(), s = rel(stage);
    if (W < 720 || !video) {
      // จอแคบหรือโหมดเนื้อเพลง: กรอบไฟซ้อนรอบเนื้อเพลง ไม่ตัดผ่านตัวหนังสือ
      [0, 9, 20].forEach((d, i) => neon([s[0] + 6 + d, s[1] + 8 + d, s[2] - 6 - d, s[3] - 4 - d], i % 2 ? led2 : led, 0.85 - i * 0.28, 0.75, 22 - i * 5));
      return;
    }
    // โหมดวิดีโอบนจอกว้าง: กรอบไฟแผ่ออกจากจอแบบทัศนมิติ
    const v = rel(video), gap = 12, from = [v[0] - gap, v[1] - gap, v[2] + gap, v[3] + gap], to = [-18, -18, W + 18, H + 18];
    c.strokeStyle = `rgb(${led} / .2)`; c.lineWidth = 1;
    c.beginPath();
    for (const [i, j] of [[0, 1], [2, 1], [0, 3], [2, 3]]) { c.moveTo(from[i], from[j]); c.lineTo(to[i], to[j]); }
    c.stroke();
    [0, 0.24, 0.52, 0.86].forEach((k, i) => neon(from.map((x, n) => x + (to[n] - x) * k), i % 2 ? led2 : led, 1 - i * 0.17, 0.7 + k * 0.6, 14 + k * 16));
    // จางเส้นไฟหลังตัวหนังสือ ให้อ่านชื่อเพลงและเนื้อเพลงได้ชัด
    c.globalCompositeOperation = 'destination-out';
    const fade = ([x0, y0, x1, y1], soft) => { // วงรีขอบนุ่ม ไม่เห็นรอยตัด
      c.save();
      c.translate((x0 + x1) / 2, (y0 + y1) / 2); c.scale((x1 - x0) / 2, (y1 - y0) / 2);
      const g = c.createRadialGradient(0, 0, 0, 0, 0, 1);
      g.addColorStop(0, '#000'); g.addColorStop(soft, '#000'); g.addColorStop(1, 'transparent');
      c.fillStyle = g; c.fillRect(-1, -1, 2, 2);
      c.restore();
    };
    const t = rel(title), wide = (t[2] - t[0]) * 0.2 + 30;
    fade([t[0] - wide, t[1] - 34, t[2] + wide, t[3] + 48], 0.55);
    fade([s[0] - 40, v[3] + gap - 6, s[2] + 40, s[3] + 60], 0.5);
    c.globalCompositeOperation = 'source-over';
  }
}

// ---------- หน้าห้องร้อง ----------
const btn = (action, ic, label, x = '') => `<button class="icon-btn" data-action="${action}" aria-label="${label}" title="${label}" ${x}>${icon(ic)}</button>`;

export const karaokeView = {
  title: () => 'ห้องคาราโอเกะ',
  render(root) {
    root.innerHTML = `<div class="ktv"><canvas class="ktv-room" aria-hidden="true"></canvas>
      <div class="scene"><canvas aria-hidden="true"></canvas><button class="singer" aria-label="ตัวละครของฉัน แตะให้ทำท่า"><div></div></button><p class="led" hidden></p></div>
      <header class="ktv-head"><div class="ktv-title"></div><button class="btn small av-btn" data-action="av-open">${icon('user')}ตัวละคร</button><button class="icon-btn fav" data-action="song-fav" id="k-fav"></button></header>
      <div class="yt-slot" id="k-slot" aria-label="วิดีโอ YouTube"></div>
      <div class="ktv-up" id="k-up"></div>
      <div class="ktv-stage"><div class="ktv-issue" id="k-issue" role="alert" hidden></div><div class="lyrics" id="lyrics" tabindex="0" aria-label="เนื้อเพลง"></div><div class="ktv-note" id="k-note"></div></div>
      <footer class="ktv-deck">
        <div class="seek"><span id="k-now">0:00</span><input type="range" id="k-seek" min="0" max="1000" value="0" data-input="seek-drag" data-change="seek-commit" aria-label="ตำแหน่งวิดีโอ"><span id="k-end">0:00</span></div>
        <div class="keys">${btn('shuffle', 'shuffle', 'สุ่มเพลง', 'id="k-shuffle"')}${btn('prev', 'prev', 'เพลงก่อนหน้า')}<button class="round big" data-action="play-toggle" id="k-play"></button>${btn('next', 'next', 'เพลงถัดไป')}${btn('repeat', 'repeat', 'เล่นซ้ำ', 'id="k-repeat"')}</div>
        <div class="deck-tools"><label class="vol">${icon('volume')}<input type="range" id="k-vol" min="0" max="100" value="${settings.volume}" style="--v:${settings.volume}%" data-input="volume" data-change="volume-save" aria-label="ระดับเสียง"></label>
        ${btn('queue', 'queue', 'คิวเพลง')}${btn('k-layout', 'layout', '', 'id="k-layout"')}<button class="btn small mix-btn" data-action="k-mixer" id="k-mixer" hidden>${icon('studio')}ปรับเสียง</button>${btn('lyrics-edit', 'edit', 'แก้ไขเนื้อเพลง', 'id="k-edit"')}${btn('k-display', 'text', 'ขนาด สี และเวลาเนื้อเพลง', 'id="k-display"')}${btn('fullscreen', 'fullscreen', 'เต็มจอ', 'id="k-full"')}</div>
      </footer></div>`;
    const ktv = root.firstChild, slot = $('#k-slot', root), note = $('#k-note', root), seekEl = $('#k-seek', root);
    const room = new Room($('.ktv-room', root), () => ({ stage: $('.ktv-stage', root), title: $('.ktv-title h1', root) ?? $('.ktv-title', root), video: settings.layout === 'video' && slot.offsetWidth ? slot : null }));
    const ly = new LyricsView($('#lyrics', root), () => offsetOf(player.id));
    let shown;
    const concert = new ConcertStage(ktv, { scene: $('.scene', root), slot, lyrics: $('.ktv-stage', root), led: $('.led', root) });

    const paintSong = () => {
      const s = player.song;
      ktv.classList.toggle('no-song', !s);
      const file = s?.kind === 'file';
      $('#k-mixer', root).hidden = !file;
      paintLayout();
      $('.ktv-title', root).innerHTML = s ? `<h1>${esc(s.title)}</h1><p>${esc(s.artist || 'ไม่ระบุนักร้อง')}</p>` : `<h1>${this.title()}</h1>`;
      for (const id of ['k-edit', 'k-display', 'k-seek', 'k-layout']) $('#' + id, root).disabled = !s;
      const fav = $('#k-fav', root);
      fav.hidden = !s;
      if (s) { fav.dataset.id = $('#k-edit', root).dataset.id = s.id; fav.innerHTML = icon(s.favorite ? 'heartOn' : 'heart'); fav.setAttribute('aria-pressed', s.favorite); fav.setAttribute('aria-label', 'เพลงโปรด'); }
      paintLyrics(); paintUp(); paintState(); room.draw();
    };
    const paintLyrics = () => {
      const s = player.song, key = s ? s.id + JSON.stringify(s.lyrics) : '';
      if (key === shown) return;
      shown = key;
      ly.setLines(s?.lyrics ?? []);
      const st = lyricsState(s?.lyrics);
      note.className = `ktv-note${st === 'partial' || st === 'untimed' ? ' bar' : ''}`;
      note.innerHTML = !s
        ? empty('karaoke', 'เลือกเพลงก่อนเริ่มร้อง', 'วิดีโอและเนื้อร้องจะขึ้นในห้องนี้', '<div class="row wrap center"><a class="btn primary" href="#/library">ไปที่คลังเพลง</a><button class="btn" data-action="add-open">เพิ่มลิงก์ YouTube</button></div>')
        : st === 'none' ? empty('lyrics', 'เพลงนี้ยังไม่มีเนื้อเพลง', 'นำเข้าไฟล์ LRC หรือพิมพ์เองแล้วแตะจับเวลาตามวิดีโอ', `<button class="btn primary" data-action="lyrics-edit" data-id="${s.id}">เพิ่มเนื้อเพลง</button>`)
          : st !== 'synced' ? `<span>${st === 'partial' ? 'ยังตั้งเวลาไม่ครบ' : 'เนื้อเพลงนี้ยังไม่มีเวลา'} เลื่อนอ่านเองได้</span><button class="btn small" data-action="lyrics-edit" data-id="${s.id}">จับเวลา</button>` : '';
    };
    const paintUp = () => {
      const n = player.queue.slice(player.index + 1, player.index + 4).map((id) => songs.get(id)).filter(Boolean);
      $('#k-up', root).innerHTML = n.length ? `<h2>เพลงถัดไป</h2><ul>${n.map((s, i) => `<li><button data-action="queue-jump" data-i="${player.index + 1 + i}">${cover(s)}<span class="song-text"><b>${esc(s.title)}</b><small>${esc(s.artist)}</small></span></button></li>`).join('')}</ul>` : '';
    };
    const paintState = () => {
      const p = $('#k-play', root);
      p.innerHTML = player.loading ? '<i class="spin"></i>' : icon(player.playing ? 'pause' : 'play');
      p.setAttribute('aria-label', player.playing ? 'พัก' : 'เล่น');
      p.disabled = !player.song;
      ktv.classList.toggle('lit', player.playing);
      $('#k-shuffle', root).setAttribute('aria-pressed', player.shuffle);
      const r = $('#k-repeat', root);
      r.innerHTML = icon(player.repeat === 'one' ? 'repeatOne' : 'repeat');
      r.setAttribute('aria-pressed', player.repeat !== 'off');
      r.setAttribute('aria-label', { off: 'เล่นซ้ำ: ปิด', all: 'เล่นซ้ำ: ทั้งคิว', one: 'เล่นซ้ำ: เพลงเดียว' }[player.repeat]);
      paintIssue(); paintTime();
    };
    const paintIssue = () => {
      const n = $('#k-issue', root), s = player.song;
      const code = s && (yt.error ?? (yt.blocked ? 'blocked' : null));
      if (n.dataset.code === `${code}${s?.id}`) return;
      n.dataset.code = `${code}${s?.id}`;
      n.hidden = !code;
      ktv.classList.toggle('no-video', s?.kind === 'file' || ['referrer', 'offline', 'network'].includes(code)); room.draw(); // ไม่มีวิดีโอให้แสดง คืนพื้นที่ให้เนื้อเพลง
      if (!code) return;
      const [t, d] = ERROR_TEXT[code] ?? ['เบราว์เซอร์ยังไม่ให้เล่นอัตโนมัติ', s?.kind === 'file' ? 'แตะปุ่มเล่นหนึ่งครั้ง' : 'แตะปุ่มเล่นบนวิดีโอหนึ่งครั้ง'];
      const video = ['removed', 'embed', 'invalid'].includes(code);
      n.innerHTML = `${icon(code === 'offline' ? 'offline' : 'alert')}<div><b>${t}</b><p>${d}</p><div class="row wrap">
        ${video || code === 'html5' ? `<a class="btn small" href="${esc(s.url)}" target="_blank" rel="noopener">${icon('external')}เปิดใน YouTube</a>` : ''}
        ${video ? `<button class="btn small" data-action="song-edit" data-id="${s.id}">เปลี่ยนลิงก์</button>` : code === 'nofile' ? `<button class="btn small" data-action="file-add">${icon('upload')}เพิ่มไฟล์</button>` : code === 'blocked' ? '' : code === 'referrer' ? `<a class="btn small" href="https://www.cloudflare.com/drop/" target="_blank" rel="noopener">${icon('upload')}นำขึ้นเว็บฟรี</a><a class="btn small" href="${esc(s.url)}" target="_blank" rel="noopener">${icon('external')}เปิดใน YouTube</a>` : '<button class="btn small" data-action="retry">ลองใหม่</button>'}
        ${player.index + 1 < player.queue.length ? '<button class="btn small" data-action="next">เพลงถัดไป</button>' : ''}</div></div>`;
    };
    const paintTime = () => {
      const d = player.duration, t = player.time;
      if (!seekEl.dataset.drag) { seekEl.value = d ? (t / d) * 1000 : 0; paintRange(seekEl); $('#k-now', root).textContent = time(t); }
      $('#k-end', root).textContent = time(d);
    };
    const paintLayout = () => {
      const mode = layoutNow(), next = nextLayout();
      ktv.dataset.layout = mode;
      const b = $('#k-layout', root);
      b.innerHTML = icon({ stage: 'stage', video: 'layout', lyrics: 'layoutLyrics' }[next]);
      const label = { stage: 'สลับเป็นเวทีคอนเสิร์ต', video: 'สลับเป็นโหมดวิดีโอ', lyrics: 'สลับเป็นโหมดเนื้อเพลง' }[next];
      concert.enable(mode === 'stage');
      b.setAttribute('aria-label', label); b.title = label;
      place(); room.draw(); ly.center(false);
    };
    const paintFull = () => { const f = isFull(), b = $('#k-full', root); b.innerHTML = icon(f ? 'exitFull' : 'fullscreen'); b.setAttribute('aria-label', f ? 'ออกจากเต็มจอ' : 'เต็มจอ'); };
    paintSong(); paintFull();
    const offs = [
      watchSlot(slot, ktv), on('player:song', paintSong), on('player:state', paintState), on('player:time', paintTime), on('player:queue', paintUp),
      on('songs', (e) => { if (!e?.id || e.id === player.id) paintSong(); else paintUp(); }),
      on('layout', paintLayout), on('fullscreen', paintFull), on('theme', () => room.draw()),
      on('volume', () => { const v = $('#k-vol', root); v.value = settings.volume; paintRange(v); }),
    ];
    player.prepare();
    return () => { offs.forEach((f) => f()); room.destroy(); ly.destroy(); concert.destroy(); };
  },
};

/** เพลงจากไฟล์ไม่มีวิดีโอ โหมดวิดีโอ/เนื้อเพลงจึงเป็นจอเนื้อเพลงใหญ่เหมือนกัน */
const layoutNow = () => (settings.layout === 'stage' || player.song?.kind !== 'file' ? settings.layout : 'audio');
const nextLayout = () => (player.song?.kind === 'file' ? (settings.layout === 'stage' ? 'lyrics' : 'stage') : { stage: 'video', video: 'lyrics', lyrics: 'stage' }[settings.layout]);

// ---------- เต็มจอ ----------
const isFull = () => !!document.fullscreenElement || document.body.classList.contains('immersive');
export async function leaveFullscreen() {
  document.body.classList.remove('immersive');
  if (document.fullscreenElement) await document.exitFullscreen();
}
async function toggleFullscreen() {
  if (isFull()) { await leaveFullscreen(); emit('fullscreen'); return; }
  if (!location.hash.startsWith('#/karaoke')) location.hash = '#/karaoke';
  document.body.classList.add('immersive'); // ซ่อนเมนู แม้เครื่องที่ไม่รองรับ Fullscreen API
  await document.documentElement.requestFullscreen?.({ navigationUI: 'hide' }).catch(() => { /* ใช้แบบซ่อนเมนูแทน */ });
  emit('fullscreen');
}
document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement) document.body.classList.remove('immersive'); emit('fullscreen'); });

// ---------- แถบเล่นย่อ ----------
export function installMiniPlayer() {
  const box = $('#mini');
  const paint = () => {
    const s = player.song;
    box.hidden = !s;
    document.body.classList.toggle('has-mini', !!s);
    if (!s) return;
    box.innerHTML = `<div class="mini-bar"><i id="mini-p"></i></div><a href="#/karaoke" class="mini-main" aria-label="เปิดห้องคาราโอเกะ">${cover(s)}<span class="song-text"><b>${esc(s.title)}</b><small id="mini-s"></small></span></a>
      ${btn('prev', 'prev', 'เพลงก่อนหน้า').replace('icon-btn', 'icon-btn wide')}<button class="round" data-action="play-toggle" id="mini-play"></button>${btn('next', 'next', 'เพลงถัดไป').replace('icon-btn', 'icon-btn wide')}${btn('player-close', 'close', 'ปิดเครื่องเล่น')}`;
    state();
  };
  const state = () => {
    const b = $('#mini-play'), s = player.song;
    if (!b || !s) return;
    b.innerHTML = player.loading ? '<i class="spin"></i>' : icon(player.playing ? 'pause' : 'play');
    b.setAttribute('aria-label', player.playing ? 'พัก' : 'เล่น');
    $('#mini-s').textContent = yt.error ? ERROR_TEXT[yt.error][0] : player.playing ? (s.artist || 'กำลังเล่น') : 'พักอยู่ แตะเพื่อกลับห้องร้อง';
    prog();
  };
  const prog = () => { const p = $('#mini-p'); if (p) p.style.transform = `scaleX(${player.duration ? Math.min(1, player.time / player.duration) : 0})`; };
  on('player:song', paint); on('player:state', state); on('player:time', prog);
  on('songs', (e) => { if (!e?.id || e.id === player.id) paint(); });
  paint();
}

// ---------- คิว ----------
function openQueue() {
  let d;
  const paint = () => {
    const q = player.queue;
    $('.sheet-body', d).innerHTML = q.length ? `<ul class="songs sortable queue">${q.map((id, i) => { const s = songs.get(id); return `<li class="song${i === player.index ? ' current' : ''}"><button class="song-main" data-action="queue-jump" data-i="${i}">${cover(s)}<span class="song-text"><b>${esc(s.title)}</b><small>${esc(s.artist)}</small></span></button>${orderKeys('queue-move', i, q.length)}<button class="icon-btn" data-action="queue-remove" data-i="${i}" ${i === player.index ? 'disabled' : ''} aria-label="เอาออกจากคิว">${icon('close')}</button></li>`; }).join('')}</ul>` : empty('queue', 'คิวว่างอยู่', 'แตะเพลงในคลังเพื่อเริ่ม');
    const ul = $('ul', d);
    if (ul) sortable(ul, (a, b) => player.move(a, b));
  };
  const offs = [on('player:queue', () => paint()), on('player:song', () => paint())];
  d = openDialog({ title: 'คิวเพลง', cls: 'tall', body: '', footer: '<button class="btn" data-action="queue-clear">ล้างเพลงที่รออยู่</button><button class="btn primary" data-action="dialog-close">เสร็จ</button>', onClose: () => offs.forEach((f) => f()) });
  paint();
}

// ---------- การแสดงเนื้อเพลง ----------
const COLOR_NAMES = { white: 'ขาว', violet: 'ม่วง', gold: 'ทอง', mint: 'มิ้นต์', rose: 'ชมพู' };
const signed = (v) => `${v > 0 ? '+' : ''}${v.toFixed(1)} วิ`;
export const lookHTML = () => `${slider({ id: 'ly-size', label: 'ขนาดตัวอักษร', min: 0.7, max: 1.5, step: 0.05, value: settings.lyricsSize, fmt: (v) => `${Math.round(v * 100)}%`, input: 'lyrics-size' })}
  <div class="set-row"><span>สีเนื้อเพลง</span><div class="swatches" role="group" aria-label="สีเนื้อเพลง">${Object.entries(LYRIC_COLORS).map(([k, c]) => `<button data-action="lyrics-color" data-v="${k}" aria-pressed="${settings.lyricsColor === k}" aria-label="${COLOR_NAMES[k]}" title="${COLOR_NAMES[k]}" style="--c:${c}"></button>`).join('')}</div></div>`;
const offsetHTML = () => `<div class="stepper"><span>เวลาเนื้อเพลงของเพลงนี้<small>+ ขึ้นช้าลง, − ขึ้นเร็วขึ้น แอปจำค่าแยกแต่ละเพลง</small></span><button class="icon-btn" data-action="offset-step" data-by="-0.1" aria-label="เร็วขึ้น 0.1 วินาที">${icon('down')}</button><output>${signed(player.song?.lyricsOffset ?? 0)}</output><button class="icon-btn" data-action="offset-step" data-by="0.1" aria-label="ช้าลง 0.1 วินาที">${icon('up')}</button><button class="btn small" data-action="offset-step" data-by="0">รีเซ็ต</button></div>`;
export function applyLook() {
  const s = document.documentElement.style;
  s.setProperty('--ly', settings.lyricsSize);
  s.setProperty('--ly-color', LYRIC_COLORS[settings.lyricsColor]);
}

register({
  'play-toggle': () => player.toggle(),
  retry: () => player.reload(),
  next: () => player.next(),
  prev: () => player.prev(),
  'player-close': () => player.unload(),
  shuffle: () => { player.setShuffle(!player.shuffle); toast(player.shuffle ? 'สุ่มลำดับเพลงในคิวแล้ว' : 'กลับไปลำดับเดิม', 'info'); },
  repeat: () => { player.cycleRepeat(); toast({ off: 'ปิดเล่นซ้ำ', all: 'เล่นซ้ำทั้งคิว', one: 'เล่นซ้ำเพลงเดียว' }[player.repeat], 'info'); },
  'seek-drag': (el) => { el.dataset.drag = '1'; paintRange(el); $('#k-now').textContent = time((el.value / 1000) * player.duration); },
  'seek-commit': (el) => { delete el.dataset.drag; player.seek((el.value / 1000) * player.duration); },
  volume: (el) => { paintRange(el); return player.setVolume(+el.value, false); },
  'volume-save': (el) => player.setVolume(+el.value),
  fullscreen: toggleFullscreen,
  'k-layout': async () => { await setSetting('layout', nextLayout()); emit('layout'); },
  'k-display': () => openDialog({ title: 'การแสดงเนื้อเพลง', cls: 'small glass', body: `<div class="live-offset">${offsetHTML()}</div>${lookHTML()}` }),
  'offset-step': async (el) => {
    const s = player.song, by = +el.dataset.by;
    if (!s) return;
    await updateSong(s.id, { lyricsOffset: by ? Math.round((s.lyricsOffset + by) * 10) / 10 : 0 }, { quiet: true });
    for (const n of $$('.live-offset')) n.innerHTML = offsetHTML();
  },
  'lyrics-size': async (el) => { paintRange(el); el.parentElement.querySelector('output').textContent = `${Math.round(el.value * 100)}%`; settings.lyricsSize = +el.value; applyLook(); await setSetting('lyricsSize', +el.value); },
  'lyrics-color': async (el) => { await setSetting('lyricsColor', el.dataset.v); applyLook(); for (const n of $$('.swatches button')) n.setAttribute('aria-pressed', n.dataset.v === el.dataset.v); },
  queue: openQueue,
  'queue-jump': (el) => player.jump(+el.dataset.i),
  'queue-remove': (el) => player.removeAt(+el.dataset.i),
  'queue-move': (el) => player.move(+el.dataset.from, +el.dataset.to),
  'queue-clear': () => { player.clearUpcoming(); toast('ล้างเพลงที่รออยู่แล้ว', 'info'); },
});

// ---------- คีย์ลัด ----------
export const SHORTCUTS = [['Space', 'เล่น / พัก'], ['← →', 'ถอย / ข้าม 5 วินาที'], ['↑ ↓', 'เสียงดังขึ้น / เบาลง (ในห้องร้อง)'], ['N / P', 'เพลงถัดไป / ก่อนหน้า'], ['L', 'สลับเวที / วิดีโอ / เนื้อเพลง'], ['F', 'เต็มจอ'], ['/', 'ค้นหาเพลง']];
export function installKeyboard() {
  document.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey || document.querySelector('dialog[open]')) return;
    const t = e.target, k = e.code, range = t.matches('input[type=range]'), room = location.hash.startsWith('#/karaoke');
    if (t.matches('input:not([type=range]), textarea, select')) return;
    const map = {
      Space: () => { if (t.matches('button, a, [role=switch]')) return false; player.toggle(); },
      ArrowLeft: () => { if (range) return false; player.seek(player.time - 5); },
      ArrowRight: () => { if (range) return false; player.seek(player.time + 5); },
      ArrowUp: () => { if (range || !room) return false; player.setVolume(settings.volume + 5); },
      ArrowDown: () => { if (range || !room) return false; player.setVolume(settings.volume - 5); },
      KeyN: () => player.next(), KeyP: () => player.prev(), KeyF: toggleFullscreen,
      KeyL: () => { if (!room) return false; $('#k-layout')?.click(); },
      Slash: () => { if ($('.search input')) $('.search input').focus(); else location.hash = '#/library'; },
    };
    if (!map[k] || (e.repeat && !k.startsWith('Arrow'))) return;
    if (!player.song && k !== 'Slash') return;
    if (map[k]() !== false) e.preventDefault();
  });
}
