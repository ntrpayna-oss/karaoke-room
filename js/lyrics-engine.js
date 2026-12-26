// จอเนื้อเพลงซิงก์กับเวลาของวิดีโอ YouTube และหน้าแก้ไขเนื้อเพลง (พิมพ์เอง / นำเข้า LRC)
import { now, watchSlot, yt, S } from './youtube-player.js';
import { player } from './player.js';
import { songs, settings, updateSong } from './store.js';
import { parseLrc, decodeText, formatStamp, readStamp, toLrc } from './lrc-parser.js';
import { on, onFrame } from './events.js';
import { $, $$, esc, register, toast, openDialog, confirmDialog, pickFiles, download, empty, sortable, moved, userError, reportError } from './ui.js';
import { icon } from './icons.js';

/** none = ไม่มี, synced = ทุกบรรทัดมีเวลา, partial = มีเวลาบางบรรทัด, untimed = ไม่มีเวลาเลย */
export function lyricsState(lines) {
  const sung = (lines ?? []).filter((l) => l.text);
  if (!sung.length) return 'none';
  const n = sung.filter((l) => l.t !== null).length;
  return n === sung.length ? 'synced' : n ? 'partial' : 'untimed';
}
/** ดัชนีบรรทัดที่กำลังร้อง ณ เวลา t (binary search), -1 = ยังไม่ถึงบรรทัดแรก */
export function lineAt(lines, t) {
  let lo = 0, hi = lines.length - 1, r = -1;
  while (lo <= hi) {
    const m = (lo + hi) >> 1;
    if (lines[m].t <= t) { r = m; lo = m + 1; } else hi = m - 1;
  }
  return r;
}
/** + = เนื้อเพลงขึ้นช้าลง, − = ขึ้นเร็วขึ้น */
export const offsetOf = (id) => settings.lyricsOffset + (songs.get(id)?.lyricsOffset ?? 0);

export class LyricsView {
  /** shift() คืนค่า offset เป็นวินาที */
  constructor(root, shift) {
    this.root = root;
    this.shift = shift;
    this.off = onFrame(() => this.tick());
    this.ro = new ResizeObserver(() => this.center(false));
    this.ro.observe(root);
  }
  destroy() { this.off(); this.ro.disconnect(); }

  setLines(lines) {
    const st = lyricsState(lines);
    this.synced = st === 'synced';
    this.active = -2; this.count = 0;
    this.root.classList.toggle('synced', this.synced);
    this.root.classList.toggle('plain', st === 'partial' || st === 'untimed');
    this.root.scrollTop = 0;
    if (st === 'none') { this.root.innerHTML = ''; this.lines = []; return; }
    if (!this.synced) { this.root.innerHTML = lines.map((l) => `<p>${esc(l.text) || '&nbsp;'}</p>`).join(''); return; }
    this.lines = lines.filter((l) => l.t !== null).sort((a, b) => a.t - b.t);
    this.root.innerHTML = this.lines.map((l) => {
      const inner = l.words ? l.words.map((w) => `<span class="w">${esc(w.text)}</span>`).join('') : esc(l.text);
      return `<button class="line${l.text ? '' : ' gap'}" data-action="lyrics-seek" data-t="${l.t}">${inner || '<i></i><i></i><i></i>'}</button>`;
    }).join('');
    this.nodes = [...this.root.children];
    this.tick();
  }
  tick() {
    if (!this.synced) return;
    const t = now() - this.shift();
    const { lines } = this;
    const i = lineAt(lines, t);
    if (i !== this.active) {
      this.active = i;
      this.nodes.forEach((n, k) => {
        n.className = `line${lines[k].text ? '' : ' gap'}${k === i ? ' now' : k === i - 1 ? ' prev' : k < i ? ' past' : k === i + 1 ? ' next' : ''}`;
        if (k === i) n.setAttribute('aria-current', 'true'); else n.removeAttribute('aria-current');
      });
      this.center(true);
    }
    const line = lines[i];
    if (line?.words) {
      const sp = this.nodes[i].children;
      line.words.forEach((w, k) => {
        const end = line.words[k + 1]?.t ?? lines[i + 1]?.t ?? w.t;
        const p = end > w.t ? (t - w.t) / (end - w.t) : t >= w.t ? 1 : 0;
        sp[k].style.setProperty('--p', `${Math.max(0, Math.min(1, p)) * 100}%`);
      });
    }
    // จุดนับถอยหลังก่อนเข้าร้อง ใช้เวลาจริงของบรรทัดถัดไป เฉพาะช่วงดนตรีที่ยาวพอ
    const nx = lines[i + 1];
    const quiet = i < 0 || !lines[i].text;
    const wait = nx?.text && quiet && nx.t - (i < 0 ? 0 : lines[i].t) > 4 ? nx.t - t : 0;
    const c = wait > 0 && wait <= 3 ? Math.ceil(wait) : 0;
    if (c !== this.count) {
      this.count = c;
      for (const n of $$('[data-count]', this.root)) delete n.dataset.count;
      if (c) this.nodes[i + 1].dataset.count = '•'.repeat(c);
    }
  }
  center(smooth) {
    if (!this.synced) return;
    const n = this.nodes[Math.max(0, this.active)];
    if (!n) return;
    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.root.scrollTo({ top: n.offsetTop - (this.root.clientHeight - n.offsetHeight) * 0.45, behavior: smooth && !calm ? 'smooth' : 'instant' });
  }
}

// ---------- อ่านไฟล์ ----------
async function readFile(file) {
  if (!/\.(lrc|txt)$/i.test(file.name)) throw userError('ใช้ได้เฉพาะไฟล์ .lrc หรือ .txt');
  if (file.size > 1048576) throw userError('ไฟล์เนื้อเพลงใหญ่เกิน 1 MB');
  const text = decodeText(await file.arrayBuffer());
  const r = parseLrc(text);
  if (/\0/.test(text) || (r.bad.length && !r.timed) || !r.lines.some((l) => l.text)) throw userError(r.bad.length ? `ไฟล์ LRC นี้มีเวลาไม่ถูกต้อง (บรรทัด ${r.bad.slice(0, 5).join(', ')}) รูปแบบที่ถูกคือ [00:10.00] เนื้อเพลง` : 'ไม่พบเนื้อเพลงในไฟล์นี้');
  return r;
}

// ---------- หน้าแก้ไขเนื้อเพลง ----------
let ed = null; // { id, lines:[{key,t,text,words}], type, sel, dirty, preview, history }
let keySeq = 0;
const withKeys = (lines) => lines.map((l) => ({ ...l, key: ++keySeq }));

export const editorView = {
  title: () => 'แก้ไขเนื้อเพลง',
  dirty: () => !!ed?.dirty,
  discard: () => { if (ed) ed.dirty = false; },
  render(root, id) {
    const song = songs.get(id);
    if (!song) { location.replace('#/library'); return null; }
    ed = { id, lines: withKeys(song.lyrics), type: song.lyricsType === 'lrc' ? 'lrc' : 'manual', sel: 0, dirty: false, preview: false, taps: [] };
    ed.sel = Math.max(0, ed.lines.findIndex((l) => l.text && l.t === null));
    root.innerHTML = `<div class="editor${song.kind === 'file' ? ' audio' : ''}">
      <div class="ed-side"><div class="yt-slot" aria-label="วิดีโอ YouTube"></div>
        <div class="ed-play"><button class="icon-btn" data-action="ed-nudge" data-by="-3" aria-label="ถอย 3 วินาที">${icon('back3')}</button><button class="round" data-action="play-toggle" id="ed-pp"></button><button class="icon-btn" data-action="ed-nudge" data-by="3" aria-label="ไปข้างหน้า 3 วินาที">${icon('fwd3')}</button><output id="ed-now">00:00.00</output><button class="btn small primary" data-action="ed-save" id="ed-save">บันทึก</button></div>
        <p class="ed-issue" id="ed-issue" hidden></p>
        <div class="ed-live"><div class="lyrics" id="ed-live"></div><p class="hint" id="ed-live-note">เมื่อตั้งเวลาครบทุกบรรทัด ตัวอย่างที่เลื่อนตามวิดีโอจะขึ้นตรงนี้</p></div></div>
      <div class="ed-main"><header class="ed-head"><a class="back" href="#/karaoke">${icon('back')}<span><b>${esc(song.title)}</b></span></a><small id="ed-count"></small></header>
        <div class="chips scroll ed-tools"><button class="chip" data-action="ed-import">${icon('upload')}นำเข้า LRC</button><button class="chip" data-action="ed-paste">${icon('paste')}วางเนื้อเพลง</button><button class="chip" data-action="ed-add">${icon('plus')}เพิ่มบรรทัด</button><button class="chip" data-action="ed-preview" id="ed-pv" aria-pressed="false">${icon('lyrics')}ดูตัวอย่าง</button><button class="chip" data-action="ed-export">${icon('download')}ส่งออก LRC</button><button class="chip" data-action="ed-clear">${icon('trash')}ล้างทั้งหมด</button></div>
        <div class="ed-body"><ol class="ed-list" id="ed-list"></ol><div class="lyrics" id="ed-lyrics" hidden></div><div id="ed-empty"></div></div>
        <footer class="ed-tap" id="ed-tapbar"><button class="icon-btn" data-action="ed-undo" id="ed-undo" aria-label="ย้อนการตั้งเวลาล่าสุด">${icon('undo')}</button><button class="btn primary" id="ed-hit"></button></footer></div></div>`;
    const list = $('#ed-list', root), hit = $('#ed-hit', root);
    const view = new LyricsView($('#ed-lyrics', root), () => offsetOf(id));

    list.addEventListener('focusin', (e) => { const li = e.target.closest('li'); if (li && e.target.matches('input')) select(+li.dataset.i, false); });
    list.addEventListener('input', (e) => {
      const l = ed.lines[+e.target.closest('li').dataset.i];
      l.text = e.target.value; delete l.words; // เวลารายคำใช้ไม่ได้แล้วเมื่อแก้ข้อความ
      ed.dirty = true; paintBar();
    });
    list.addEventListener('keydown', (e) => {
      if (!e.target.matches('input') || e.isComposing) return;
      const i = +e.target.closest('li').dataset.i;
      if (e.key === 'Enter') { e.preventDefault(); insert(i + 1); } else if (e.key === 'Backspace' && !e.target.value && ed.lines.length > 1) { e.preventDefault(); removeLine(i); }
    });
    sortable(list, (a, b) => { ed.lines = moved(ed.lines, a, b); ed.sel = b; touch(); });
    hit.addEventListener('pointerdown', (e) => { e.preventDefault(); tap(); }); // เร็วกว่า click
    hit.addEventListener('keydown', (e) => { if ((e.key === 'Enter' || e.key === ' ') && !e.repeat) { e.preventDefault(); tap(); } });

    const paintPlay = () => {
      const b = $('#ed-pp', root);
      b.innerHTML = player.loading ? '<i class="spin"></i>' : icon(player.playing ? 'pause' : 'play');
      b.setAttribute('aria-label', player.playing ? 'พัก' : 'เล่น');
      const n = $('#ed-issue', root);
      n.hidden = !yt.error;
      if (yt.error) n.textContent = 'วิดีโอเล่นไม่ได้ตอนนี้ แต่ยังแก้ข้อความและพิมพ์เวลาเองได้';
    };
    ed.view = view;
    ed.live = new LyricsView($('#ed-live', root), () => offsetOf(id));
    const live = ed.live;
    ed.root = root;
    paintAll(); paintPlay();
    const offs = [on('player:state', paintPlay), onFrame(() => { const n = $('#ed-now', root), t = formatStamp(now()); if (n.textContent !== t) n.textContent = t; }), watchSlot($('.yt-slot', root), root)];
    player.focus(id).catch(reportError);
    return () => { offs.forEach((f) => f()); view.destroy(); live.destroy(); ed = null; };
  },
};

const rowHTML = (l, i) => `<li data-i="${i}" class="${i === ed.sel ? 'sel' : ''}${late(i) ? ' late' : ''}"><button class="stamp${l.t === null ? ' none' : ''}" data-action="ed-time" data-i="${i}" aria-label="เวลาบรรทัดที่ ${i + 1}">${l.t === null ? 'ตั้งเวลา' : formatStamp(l.t)}</button><input value="${esc(l.text)}" maxlength="500" aria-label="เนื้อเพลงบรรทัดที่ ${i + 1}" placeholder="ช่วงดนตรี (เว้นว่างได้)" enterkeyhint="next" autocomplete="off"><button class="icon-btn" data-action="ed-del" data-i="${i}" aria-label="ลบบรรทัดที่ ${i + 1}">${icon('close')}</button><span class="order"><button class="icon-btn" data-action="ed-move" data-i="${i}" data-by="-1" ${i ? '' : 'disabled'} aria-label="เลื่อนขึ้น">${icon('up')}</button><button class="icon-btn" data-action="ed-move" data-i="${i}" data-by="1" ${i < ed.lines.length - 1 ? '' : 'disabled'} aria-label="เลื่อนลง">${icon('down')}</button></span><span class="grip" aria-hidden="true">${icon('grip')}</span></li>`;
/** เวลาย้อนกว่าบรรทัดก่อนหน้า */
function late(i) {
  const t = ed.lines[i].t;
  if (t === null) return false;
  for (let k = i - 1; k >= 0; k--) if (ed.lines[k].t !== null) return ed.lines[k].t > t;
  return false;
}
function paintAll() {
  const r = ed.root, has = ed.lines.length > 0;
  $('#ed-list', r).innerHTML = ed.lines.map(rowHTML).join('');
  $('#ed-list', r).hidden = ed.preview;
  $('#ed-lyrics', r).hidden = !ed.preview;
  $('#ed-pv', r).setAttribute('aria-pressed', ed.preview);
  $('#ed-empty', r).innerHTML = has ? '' : empty('lyrics', 'ยังไม่มีเนื้อเพลง', 'นำเข้าไฟล์ LRC ที่มีเวลาอยู่แล้ว หรือวางเนื้อเพลงธรรมดาแล้วแตะจับเวลาตามวิดีโอ', '<div class="row wrap center"><button class="btn primary" data-action="ed-import">นำเข้า LRC</button><button class="btn" data-action="ed-paste">วางเนื้อเพลง</button><button class="btn" data-action="ed-add">พิมพ์ทีละบรรทัด</button></div>');
  if (ed.preview) ed.view.setLines(ed.lines);
  paintBar();
}
function paintBar() {
  const r = ed.root, sung = ed.lines.filter((l) => l.text), done = sung.filter((l) => l.t !== null).length;
  $('#ed-count', r).textContent = sung.length ? `ตั้งเวลาแล้ว ${done} จาก ${sung.length} บรรทัด${ed.dirty ? ' (ยังไม่บันทึก)' : ''}` : '';
  $('#ed-save', r).disabled = !ed.dirty;
  $('#ed-tapbar', r).hidden = !ed.lines.length || ed.preview;
  $('#ed-undo', r).disabled = !ed.taps.length;
  // ตัวอย่างสดบนจอกว้าง
  const ready = lyricsState(ed.lines) === 'synced', sig = ready ? JSON.stringify(ed.lines) : '';
  if (ed.sig !== sig) { ed.sig = sig; ed.live.setLines(ready ? ed.lines : []); $('#ed-live-note', r).hidden = ready; }
  const l = ed.lines[ed.sel], b = $('#ed-hit', r);
  b.disabled = !l;
  b.innerHTML = l ? `<span>แตะเมื่อเริ่มร้อง<b>${esc(l.text || 'ช่วงดนตรี')}</b></span>` : 'ครบทุกบรรทัดแล้ว';
}
function select(i, scroll = true) {
  ed.sel = i;
  $$('#ed-list li', ed.root).forEach((n, k) => n.classList.toggle('sel', k === i));
  if (scroll) $$('#ed-list li', ed.root)[i]?.scrollIntoView({ block: 'center' });
  paintBar();
}
function touch() { ed.dirty = true; paintAll(); }
function insert(at) {
  ed.lines.splice(at, 0, { key: ++keySeq, t: null, text: '' });
  ed.sel = at; ed.preview = false; ed.taps = [];
  touch();
  $$('#ed-list input', ed.root)[at]?.focus();
}
function removeLine(i) {
  ed.lines.splice(i, 1);
  ed.taps = [];
  ed.sel = Math.min(ed.sel, ed.lines.length - 1);
  touch();
  $$('#ed-list input', ed.root)[Math.max(0, i - 1)]?.focus();
}
/** เวลาที่บันทึก = เวลาวิดีโอหักค่า offset เพื่อให้ขึ้นจอตรงกับจังหวะที่แตะพอดี */
const songNow = () => Math.max(0, Math.round((now() - offsetOf(ed.id)) * 100) / 100);
function setTime(i, t) {
  const l = ed.lines[i];
  if (l.words && t !== null && l.t !== null) l.words = l.words.map((w) => ({ ...w, t: Math.max(0, w.t + t - l.t) })); else delete l.words;
  l.t = t;
  ed.dirty = true;
  $$('#ed-list li', ed.root).forEach((n, k) => {
    n.classList.toggle('late', late(k));
    if (k === i) { const b = $('.stamp', n); b.textContent = t === null ? 'ตั้งเวลา' : formatStamp(t); b.classList.toggle('none', t === null); }
  });
  paintBar();
}
function tap() {
  if (!ed.lines[ed.sel]) return;
  if (yt.state !== S.PLAYING) return toast('กดเล่นก่อน แล้วแตะตามจังหวะร้อง', 'info');
  ed.taps.push([ed.sel, ed.lines[ed.sel].t]);
  setTime(ed.sel, songNow());
  select(ed.sel + 1);
}
async function replaceAll(lines, type) {
  if (ed.lines.some((l) => l.text) && !await confirmDialog({ title: 'แทนที่เนื้อเพลงเดิม?', text: 'เนื้อเพลงและเวลาที่มีอยู่ในหน้านี้จะถูกแทนที่', ok: 'แทนที่', danger: true })) return false;
  ed.lines = withKeys(lines);
  ed.type = type; ed.preview = false; ed.taps = [];
  ed.sel = Math.max(0, ed.lines.findIndex((l) => l.text && l.t === null));
  touch();
  return true;
}
function applyParsed(r, type) {
  return replaceAll(r.lines, type).then((ok) => {
    if (!ok) return;
    const n = r.lines.filter((l) => l.text).length;
    if (r.bad.length) toast(`อ่านได้ ${n} บรรทัด ข้ามเวลาที่ไม่ถูกต้องในบรรทัด ${r.bad.slice(0, 5).join(', ')}`, 'error');
    else if (r.timed) toast(`อ่านได้ ${n} บรรทัดพร้อมเวลา กดบันทึกเพื่อใช้`);
    else toast(`อ่านได้ ${n} บรรทัด แต่ยังไม่มีเวลา กดเล่นแล้วแตะตามจังหวะ`, 'info');
    const artist = r.meta.ar, s = songs.get(ed.id);
    if (artist && !s.artist) updateSong(ed.id, { artist }).catch(reportError);
  });
}

register({
  'lyrics-edit': (el) => { el.closest('dialog')?.close(); location.hash = '#/lyrics/' + el.dataset.id; },
  'lyrics-seek': (el) => player.seek(Math.max(0, Number(el.dataset.t) + offsetOf(ed?.id ?? player.id) + 0.01)),
  'ed-nudge': (el) => player.seek(player.time + Number(el.dataset.by)),
  'ed-add': () => insert(ed.lines.length && ed.sel >= 0 && ed.sel < ed.lines.length ? ed.sel + 1 : ed.lines.length),
  'ed-del': (el) => removeLine(+el.dataset.i),
  'ed-move': (el) => { const i = +el.dataset.i, to = i + Number(el.dataset.by); ed.lines = moved(ed.lines, i, to); ed.sel = to; touch(); },
  'ed-import': async () => {
    const [f] = await pickFiles(); // ไม่ใส่ accept เพราะ Android มักไม่รู้จัก .lrc แล้วทำให้เลือกไม่ได้
    if (f) await applyParsed(await readFile(f), 'lrc');
  },
  'ed-paste': () => {
    const d = openDialog({
      title: 'วางเนื้อเพลง', cls: 'tall', body: '<textarea class="lyrics-text" aria-label="เนื้อเพลง" spellcheck="false" placeholder="วางเนื้อเพลงที่นี่ หนึ่งบรรทัดต่อหนึ่งท่อน\nถ้าเป็นแบบ LRC ที่มี [00:10.00] แอปจะอ่านเวลาให้ด้วย"></textarea>',
      footer: '<button class="btn" data-action="dialog-close">ยกเลิก</button><button class="btn primary" id="paste-ok">ใช้เนื้อเพลงนี้</button>',
    });
    $('textarea', d).focus();
    $('#paste-ok', d).addEventListener('click', () => {
      const r = parseLrc($('textarea', d).value);
      if (!r.lines.some((l) => l.text)) return toast('ยังไม่มีเนื้อเพลงในช่อง', 'error');
      d.close();
      applyParsed(r, 'manual').catch(reportError);
    });
  },
  'ed-preview': () => {
    if (!ed.preview && lyricsState(ed.lines) === 'none') return toast('ยังไม่มีเนื้อเพลงให้ดู', 'info');
    ed.preview = !ed.preview;
    paintAll();
    if (ed.preview && lyricsState(ed.lines) !== 'synced') toast('ตั้งเวลาให้ครบทุกบรรทัดก่อน เนื้อเพลงจึงจะเลื่อนตามวิดีโอ', 'info');
  },
  'ed-undo': () => {
    const [i, t] = ed.taps.pop();
    setTime(i, t);
    select(i);
    player.seek(Math.max(0, ed.lines.slice(0, i).reduce((m, l) => Math.max(m, l.t ?? 0), 0) + offsetOf(ed.id) - 1));
  },
  'ed-export': () => {
    const s = songs.get(ed.id), lines = ed.lines.filter((l) => l.text || l.t !== null);
    if (!lines.length) return toast('ยังไม่มีเนื้อเพลงให้ส่งออก', 'info');
    const timed = lyricsState(lines) === 'synced';
    download(new Blob([timed ? toLrc({ ...s, lyrics: lines }) : lines.map((l) => l.text).join('\n') + '\n'], { type: 'text/plain;charset=utf-8' }), `${s.title}.${timed ? 'lrc' : 'txt'}`);
    toast(timed ? 'ส่งไฟล์ LRC ไปที่ดาวน์โหลดแล้ว' : 'ยังตั้งเวลาไม่ครบ จึงส่งออกเป็นไฟล์ข้อความ .txt', timed ? 'ok' : 'info');
  },
  'ed-clear': async () => {
    if (!ed.lines.length) return;
    if (await confirmDialog({ title: 'ล้างเนื้อเพลงทั้งหมด?', text: 'ทุกบรรทัดในหน้านี้จะหายไป เนื้อเพลงที่บันทึกไว้จะหายเมื่อกดบันทึก', ok: 'ล้างทั้งหมด', danger: true })) { ed.lines = []; ed.sel = 0; ed.taps = []; ed.preview = false; touch(); }
  },
  'ed-save': async () => {
    let lines = ed.lines.filter((l) => l.text || l.t !== null).map(({ key, ...l }) => l);
    const st = lyricsState(lines);
    if (lines.some((l, i) => i && l.t !== null && lines[i - 1].t !== null && l.t < lines[i - 1].t)) {
      if (!await confirmDialog({ title: 'เวลาบางบรรทัดสลับกัน', text: 'บรรทัดที่เวลาเป็นสีแดงอยู่ก่อนบรรทัดด้านบน ให้เรียงบรรทัดใหม่ตามเวลาแล้วบันทึกเลยไหม', ok: 'เรียงแล้วบันทึก' })) return;
      if (st === 'synced') lines = lines.filter((l) => l.t !== null).sort((a, b) => a.t - b.t);
      else return toast('ตั้งเวลาให้ครบทุกบรรทัดก่อน หรือแก้เวลาที่เป็นสีแดง', 'error');
    }
    await updateSong(ed.id, { lyrics: lines, lyricsType: ed.type });
    ed.dirty = false; ed.taps = [];
    ed.lines = withKeys(songs.get(ed.id).lyrics);
    paintAll();
    toast({ none: 'บันทึกแล้ว เพลงนี้ไม่มีเนื้อเพลง', synced: 'บันทึกแล้ว เนื้อเพลงพร้อมซิงก์ในห้องร้อง', partial: 'บันทึกแล้ว ยังตั้งเวลาไม่ครบ จึงยังไม่เลื่อนตามเพลง', untimed: 'บันทึกแล้ว ยังไม่มีเวลา จึงยังไม่เลื่อนตามเพลง' }[st], st === 'synced' ? 'ok' : 'info');
  },
  'ed-time': (el) => {
    const i = +el.dataset.i;
    select(i, false);
    const l = ed.lines[i];
    const d = openDialog({
      title: `เวลาบรรทัดที่ ${i + 1}`, cls: 'small',
      body: `<p class="lead">${esc(l.text || 'ช่วงดนตรี')}</p><form id="time-form"><label class="field"><span>นาที:วินาที เช่น 01:23.50</span><input name="t" inputmode="decimal" autocomplete="off" value="${l.t === null ? '' : formatStamp(l.t)}" placeholder="00:00.00"></label></form>
      <div class="row wrap"><button class="btn small" id="t-now">ใช้เวลาตอนนี้</button><button class="btn small" data-by="-0.1">−0.1 วิ</button><button class="btn small" data-by="0.1">+0.1 วิ</button><button class="btn small" id="t-play">เล่นจากตรงนี้</button><button class="btn small" id="t-none">ล้างเวลา</button></div>`,
      footer: '<button class="btn" data-action="dialog-close">ยกเลิก</button><button class="btn primary" form="time-form">ตั้งเวลา</button>',
    });
    const inp = $('input', d), val = () => readStamp(inp.value);
    $('#t-now', d).addEventListener('click', () => { inp.value = formatStamp(songNow()); });
    $('#t-none', d).addEventListener('click', () => { setTime(i, null); d.close(); });
    $('#t-play', d).addEventListener('click', () => { const t = val(); if (t === null) return toast('ใส่เวลาก่อน', 'info'); player.seek(t + offsetOf(ed.id)); player.play(); });
    for (const b of $$('[data-by]', d)) b.addEventListener('click', () => { inp.value = formatStamp(Math.max(0, (val() ?? songNow()) + Number(b.dataset.by))); });
    $('form', d).addEventListener('submit', (e) => {
      e.preventDefault();
      const t = val();
      if (t === null) return toast('รูปแบบเวลาไม่ถูกต้อง ใช้แบบ 01:23.50', 'error');
      setTime(i, t);
      d.close();
    });
  },
});
addEventListener('beforeunload', (e) => { if (ed?.dirty) e.preventDefault(); });
