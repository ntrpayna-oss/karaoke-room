// คิวเพลง, สุ่ม, เล่นซ้ำ และคำสั่งเล่นทั้งหมด (ไม่มีโค้ดหน้าจอ) ตัววิดีโออยู่ใน youtube-player.js
import * as yt from './youtube-player.js';
import { songs, settings, setSetting, updateSong, readLocal, writeLocal } from './store.js';
import { emit, on } from './events.js';
import { toast, moved } from './ui.js';

function shuffleInPlace(a) {
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

class Player {
  queue = [];       // ลำดับที่จะเล่นจริง (หลังสุ่มแล้ว)
  original = null;  // ลำดับเดิมก่อนสุ่ม
  index = -1;
  shuffle = false;
  repeat = 'off';   // off | all | one
  #counted = null;

  constructor() {
    on('yt:playing', ({ id }) => this.#began(id));
    on('yt:ended', () => this.#ended());
    on('yt:error', ({ code, id }) => this.#failed(code, id));
    on('player:state', () => { if (yt.yt.state === yt.S.PAUSED) this.persist(); });
    on('songs:deleted', (ids) => this.#purge(new Set(ids)));
    addEventListener('pagehide', () => this.persist());
    addEventListener('online', () => { if (this.song && ['offline', 'network'].includes(yt.yt.error)) this.reload(); emit('net'); });
    addEventListener('offline', () => emit('net'));
  }

  get id() { return this.queue[this.index] ?? null; }
  get song() { return songs.get(this.id) ?? null; }
  /** กำลังเล่นหรือกำลังโหลดเพื่อเล่น ตามที่ YouTube รายงาน */
  get playing() { return yt.yt.state === yt.S.PLAYING || yt.yt.state === yt.S.BUFFERING; }
  get loading() { return !!this.song && !yt.yt.error && !yt.yt.blocked && (yt.yt.state === yt.S.BUFFERING || (yt.yt.state === yt.S.UNSTARTED && this.wantPlay && yt.loadedId() === this.song.videoId)); }
  get duration() { return (yt.loadedId() === this.song?.videoId && yt.duration()) || this.song?.duration || 0; }
  get time() { return yt.loadedId() === this.song?.videoId ? yt.now() : 0; }
  wantPlay = false;
  get speed() { return yt.speed.value; }
  set speed(v) { yt.speed.value = v; }

  async playIds(ids, index = 0, { autoplay = true } = {}) {
    if (!ids.length) return;
    const first = ids[index];
    this.queue = [...ids];
    this.index = index;
    this.original = null;
    if (this.shuffle) {
      this.original = [...ids];
      this.queue = [first, ...shuffleInPlace(ids.filter((x) => x !== first))];
      this.index = 0;
    }
    await this.#load(autoplay);
  }

  async #load(autoplay, at = 0) {
    const song = this.song;
    this.#counted = null;
    if (!song) return this.unload();
    this.wantPlay = autoplay;
    yt.cancelResume();
    emit('player:song');
    this.#lockScreen();
    this.persist(at);
    await yt.load(song.videoId, { start: at, autoplay });
  }
  /** ปุ่มบนหน้าจอล็อก/หูฟัง สำหรับเพลงจากไฟล์ */
  #lockScreen() {
    const ms = navigator.mediaSession, s = this.song;
    if (!ms || !globalThis.MediaMetadata || s.kind !== 'file') return;
    ms.metadata = new MediaMetadata({ title: s.title, artist: s.artist });
    for (const [a, f] of [['play', () => this.play()], ['pause', () => this.pause()], ['nexttrack', () => this.next()], ['previoustrack', () => this.prev()]]) { try { ms.setActionHandler(a, f); } catch { /* ไม่รองรับปุ่มนี้ */ } }
  }
  reload() { return this.#load(true); }

  #began(videoId) {
    const s = this.song;
    if (!s || s.videoId !== videoId) return;
    this.wantPlay = false;
    const d = Math.round(yt.duration());
    const patch = {};
    if (d && d !== s.duration) patch.duration = d;
    if (s.issue) patch.issue = null;
    if (this.#counted !== s.id) { this.#counted = s.id; patch.playCount = s.playCount + 1; patch.lastPlayed = Date.now(); }
    if (Object.keys(patch).length) updateSong(s.id, patch, { quiet: !('issue' in patch) }).catch(() => { /* สถิติไม่สำคัญเท่าการเล่น */ });
  }
  #failed(code, videoId) {
    const s = this.song;
    this.wantPlay = false;
    // จำไว้เฉพาะปัญหาของตัววิดีโอ ไม่ใช่ปัญหาเครือข่าย
    if (s?.videoId === videoId && ['removed', 'embed', 'invalid'].includes(code) && s.issue !== code) updateSong(s.id, { issue: code }).catch(() => { /* แจ้งบนหน้าจอแล้ว */ });
  }

  async play() {
    if (!this.song) return;
    if (yt.yt.error || yt.loadedId() !== this.song.videoId) { if (this.song.kind !== 'file' && !yt.canPlayHere()) location.hash = '#/karaoke'; return this.#load(true); }
    this.wantPlay = true;
    if (!yt.play()) location.hash = '#/karaoke';
  }
  pause() { this.wantPlay = false; yt.cancelResume(); yt.pause(); }
  toggle() { return this.playing ? this.pause() : this.play(); }
  seek(t) { if (this.song) yt.seek(Math.max(0, Math.min(t, (this.duration || t) - 0.2))); }
  async setVolume(v, save = true) {
    settings.volume = Math.max(0, Math.min(100, Math.round(v)));
    yt.setVolume(settings.volume);
    emit('volume');
    if (save) await setSetting('volume', settings.volume);
  }
  next() {
    if (this.index + 1 < this.queue.length) { this.index++; return this.#load(true); }
    if (this.repeat !== 'off' && this.queue.length) { this.index = 0; return this.#load(true); }
    toast('นี่คือเพลงสุดท้ายในคิว', 'info');
  }
  prev() {
    if (this.time > 3 || this.index <= 0) return this.seek(0);
    this.index--;
    return this.#load(true);
  }
  /** ร้องเพลงนี้ทันที โดยไม่ทิ้งเพลงที่ต่อคิวไว้ */
  async playNow(id) {
    if (this.id === id) return this.play();
    if (!this.song) return this.playIds([id], 0);
    this.enqueue([id], true);
    return this.jump(this.queue.indexOf(id));
  }
  jump(i) { this.index = i; return this.#load(true); }
  /** ให้เพลงนี้เป็นเพลงปัจจุบันโดยไม่ทิ้งคิวเดิม (ใช้ในหน้าแก้เนื้อเพลง) */
  async focus(id) {
    if (this.id === id) { if (yt.loadedId() !== this.song.videoId) await this.#load(false); return; }
    const i = this.queue.indexOf(id);
    if (i >= 0) this.index = i;
    else { this.queue.splice(++this.index, 0, id); this.original?.push(id); }
    this.#queueChanged();
    await this.#load(false);
  }

  #ended() {
    if (this.repeat === 'one') { yt.seek(0); return yt.play(); }
    if (this.index + 1 < this.queue.length || (this.repeat === 'all' && this.queue.length)) return this.next();
  }

  setShuffle(onOff) {
    this.shuffle = onOff;
    const cur = this.id;
    if (onOff) {
      this.original = [...this.queue];
      const rest = this.queue.filter((_, i) => i !== this.index);
      this.queue = cur ? [cur, ...shuffleInPlace(rest)] : shuffleInPlace(rest);
      this.index = cur ? 0 : -1;
    } else if (this.original) {
      this.queue = this.original;
      this.original = null;
      this.index = this.queue.indexOf(cur);
    }
    this.#queueChanged();
  }
  cycleRepeat() { this.repeat = { off: 'all', all: 'one', one: 'off' }[this.repeat]; this.#queueChanged(); }

  // ---------- คิว ----------
  enqueue(ids, next = false) {
    const add = ids.filter((id) => id !== this.id);
    if (!this.queue.length) { this.queue = [...ids]; this.index = 0; this.#queueChanged(); return this.#load(false); }
    const cur = this.id;
    this.queue = this.queue.filter((id) => id === cur || !add.includes(id));
    this.index = this.queue.indexOf(cur);
    const at = next ? this.index + 1 : this.queue.length;
    this.queue.splice(at, 0, ...add);
    if (this.original) this.original = [...this.original.filter((x) => !add.includes(x)), ...add];
    this.#queueChanged();
  }
  removeAt(i) {
    if (i === this.index) return;
    const [id] = this.queue.splice(i, 1);
    if (i < this.index) this.index--;
    if (this.original) this.original = this.original.filter((x) => x !== id);
    this.#queueChanged();
  }
  move(from, to) {
    const cur = this.id;
    this.queue = moved(this.queue, from, to);
    this.index = this.queue.indexOf(cur);
    this.#queueChanged();
  }
  clearUpcoming() {
    this.queue = this.queue.slice(0, this.index + 1);
    this.original = null;
    this.#queueChanged();
  }
  #queueChanged() { this.persist(); emit('player:queue'); emit('player:state'); }

  #purge(gone) {
    if (!this.queue.some((id) => gone.has(id))) return;
    const lost = gone.has(this.id);
    const cur = this.id;
    const before = this.queue.slice(0, this.index).filter((id) => !gone.has(id)).length;
    this.queue = this.queue.filter((id) => !gone.has(id));
    this.original = this.original?.filter((id) => !gone.has(id)) ?? null;
    if (!lost) this.index = this.queue.indexOf(cur);
    else if (this.queue.length) { this.index = Math.min(before, this.queue.length - 1); this.#load(false); } else this.unload();
    this.#queueChanged();
  }
  unload() {
    this.queue = []; this.original = null; this.index = -1; this.wantPlay = false;
    yt.unload();
    emit('player:song');
    this.#queueChanged();
  }

  persist(at = this.time) {
    writeLocal({ player: { queue: this.queue, original: this.original, index: this.index, at, shuffle: this.shuffle, repeat: this.repeat } });
  }
  /** จำคิวและตำแหน่งเดิมหลัง Refresh โดยไม่เล่นเอง */
  restore() {
    const p = readLocal().player;
    if (!p || !Array.isArray(p.queue)) return;
    const cur = p.queue[p.index];
    this.queue = p.queue.filter((id) => songs.has(id));
    this.original = Array.isArray(p.original) ? p.original.filter((id) => songs.has(id)) : null;
    this.shuffle = !!p.shuffle;
    this.repeat = ['off', 'all', 'one'].includes(p.repeat) ? p.repeat : 'off';
    this.index = this.queue.indexOf(cur);
    if (this.index < 0 && this.queue.length) this.index = 0;
    this.resumeAt = this.id === cur ? Number(p.at) || 0 : 0;
  }
  /** เปิดหน้าห้องร้องครั้งแรกหลัง Refresh: เตรียมวิดีโอไว้ที่ตำแหน่งเดิม */
  prepare() {
    if (this.song && yt.loadedId() !== this.song.videoId) this.#load(false, this.resumeAt ?? 0);
    this.resumeAt = 0;
  }
}
export const player = new Player();
