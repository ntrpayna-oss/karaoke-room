// เพลงจากไฟล์ในเครื่อง: นำเข้าไฟล์ และมิกเซอร์ (ลดเสียงร้อง คีย์ ความเร็ว EQ เอฟเฟกต์)
import * as engine from './audio-engine.js';
import { songs, settings, setSetting, updateSong, addFileSong, attachAudio, hasAudio } from './store.js';
import { storageEstimate, requestPersistence } from './database.js';
import { readTags, nameFromFile, baseName } from './tags.js';
import { parseLrc, decodeText } from './lrc-parser.js';
import { player } from './player.js';
import { $, $$, esc, register, toast, openDialog, pickFiles, slider, paintRange, errorText, userError } from './ui.js';
import { icon } from './icons.js';

const AUDIO = /\.(mp3|wav|m4a|mp4|ogg|oga|opus|aac|flac|webm)$/i, LYRIC = /\.(lrc|txt)$/i;

/** ลายนิ้วมือไฟล์: ขนาด + แฮชต้น/กลาง/ท้าย ใช้ตรวจไฟล์ซ้ำ */
async function fingerprint(file) {
  const N = 65536;
  let a = 2166136261, b = 5381;
  for (const at of new Set([0, Math.max(0, (file.size >> 1) - N / 2), Math.max(0, file.size - N)])) {
    for (const x of new Uint8Array(await file.slice(at, at + N).arrayBuffer())) { a = Math.imul(a ^ x, 16777619); b = (Math.imul(b, 33) + x) | 0; }
  }
  return `${file.size}-${(a >>> 0).toString(36)}${(b >>> 0).toString(36)}`;
}
/** ให้เบราว์เซอร์ลองเปิดไฟล์จริง เพื่อรู้ความยาวและยืนยันว่าเล่นได้ */
const probe = (file) => new Promise((resolve, reject) => {
  const a = new Audio(), url = URL.createObjectURL(file);
  const done = (fn, v) => { a.onloadedmetadata = a.onerror = null; a.removeAttribute('src'); a.load(); URL.revokeObjectURL(url); fn(v); };
  a.preload = 'metadata';
  a.onloadedmetadata = () => done(resolve, Number.isFinite(a.duration) ? a.duration : 0);
  a.onerror = () => done(reject, userError('เบราว์เซอร์เล่นไฟล์นี้ไม่ได้'));
  a.src = url;
});
/** ย่อปกจากแท็กเป็นภาพเล็ก 16:9 */
async function smallCover(blob) {
  const b = await createImageBitmap(blob), c = document.createElement('canvas');
  c.width = 320; c.height = 180;
  const k = Math.max(320 / b.width, 180 / b.height);
  c.getContext('2d').drawImage(b, (320 - b.width * k) / 2, (180 - b.height * k) / 2, b.width * k, b.height * k);
  b.close();
  return c.toDataURL('image/jpeg', 0.8);
}

let busy = false;
export async function importFiles(files) {
  if (busy || !files.length) return;
  const audio = files.filter((f) => AUDIO.test(f.name) || /^audio\//.test(f.type)), lyrics = files.filter((f) => LYRIC.test(f.name) && !audio.includes(f));
  if (!audio.length && !lyrics.length) return toast('เลือกไฟล์เพลง เช่น MP3, M4A หรือ WAV', 'error');
  busy = true;
  const added = [], bad = [];
  let again = 0, back = 0, matched = 0;
  const d = openDialog({ title: 'กำลังเพิ่มไฟล์เพลง', cls: 'small', dismissable: false, body: `<p id="imp-n" class="ellipsis"></p><progress max="${audio.length || 1}" value="0"></progress>` });
  try {
    requestPersistence();
    for (const [i, f] of audio.entries()) {
      $('#imp-n', d).textContent = f.name;
      try {
        const fp = await fingerprint(f), same = [...songs.values()].find((s) => s.fingerprint === fp);
        if (same && await hasAudio(same)) { again++; continue; }
        const est = await storageEstimate();
        if (est?.quota && est.free < f.size * 1.05) throw Object.assign(new Error(), { code: 'quota' });
        const duration = await probe(f);
        if (same) { await attachAudio(same, f); back++; continue; } // เพลงที่กู้คืนมาแต่ยังไม่มีไฟล์
        const t = await readTags(f), n = nameFromFile(f.name);
        const thumbnail = t.cover ? await smallCover(t.cover).catch(() => '') : '';
        added.push(await addFileSong({ title: t.title || n.title, artist: t.artist || n.artist || '', duration, thumbnail, fingerprint: fp, fileName: f.name }, f));
      } catch (e) { bad.push([f.name, errorText(e)]); if (e.code === 'quota') break; } finally { $('progress', d).value = i + 1; }
    }
    for (const f of lyrics) {
      try {
        const r = parseLrc(decodeText(await f.arrayBuffer())), key = baseName(f.name).toLowerCase();
        const hit = [...songs.values()].filter((s) => s.kind === 'file' && baseName(s.fileName).toLowerCase() === key);
        if (!hit.length) { bad.push([f.name, 'ไม่มีเพลงที่ชื่อไฟล์ตรงกัน เพิ่มเองได้ที่ปุ่มดินสอในห้องร้อง']); continue; }
        if (!r.lines.some((l) => l.text)) { bad.push([f.name, 'ไม่พบเนื้อเพลงในไฟล์']); continue; }
        for (const s of hit) { await updateSong(s.id, { lyrics: r.lines, lyricsType: 'lrc' }); matched++; }
      } catch (e) { bad.push([f.name, errorText(e)]); }
    }
  } finally { busy = false; d.close(); }
  const msg = [added.length && `เพิ่ม ${added.length} เพลง`, back && `คืนไฟล์ให้ ${back} เพลง`, matched && `ใส่เนื้อเพลง ${matched} เพลง`, again && `มีอยู่แล้ว ${again} เพลง`].filter(Boolean).join(', ');
  if (bad.length) {
    openDialog({ title: 'บางไฟล์เพิ่มไม่ได้', cls: 'small', body: `${msg ? `<p>${msg}</p>` : ''}<ul class="issues">${bad.map(([a, b]) => `<li><b>${esc(a)}</b><small>${esc(b)}</small></li>`).join('')}</ul>`, footer: '<button class="btn primary" data-action="dialog-close">ตกลง</button>' });
  } else if (msg) toast(msg, added.length || back || matched ? 'ok' : 'info');
  if (added.length === 1 && !bad.length) { location.hash = '#/karaoke'; await player.playNow(added[0].id); } else if (added.length) location.hash = '#/library';
}

// ---------- มิกเซอร์ ----------
const PRESETS = {
  normal: ['ปกติ', [0, 0, 0, 0, 0]], bass: ['เบสแน่น', [7, 0, 1, 0, 0]], soft: ['นุ่ม', [3, 0, -4, 0, 0.1]],
  clear: ['ใส', [-2, 1, 5, 0, 0]], concert: ['คอนเสิร์ต', [4, 0, 2, 0.08, 0.38]], hall: ['ก้อง', [0, 0, 0, 0.3, 0.6]],
};
const KEYS = ['bass', 'mid', 'treble', 'echo', 'reverb'];
const db = (v) => `${v > 0 ? '+' : ''}${v} dB`, pct = (v) => `${Math.round(v * 100)}%`, x = (v) => `${v.toFixed(2)}×`;
const step = (v) => `${v > 0 ? '+' : ''}${v}`;
function mixerBody() {
  const s = player.song, m = settings.mix;
  const f = (k, label, min, max, st, fmt) => slider({ id: 'mx-' + k, label, min, max, step: st, value: m[k], fmt, input: 'mix', change: 'mix-save', data: `data-k="${k}"` });
  const on = Object.entries(PRESETS).find(([, [, v]]) => KEYS.every((k, i) => m[k] === v[i]))?.[0];
  return `<div class="mixer">
    <button class="toggle big" role="switch" aria-checked="${s.vocalCut}" data-action="mix-cut"><span>ตัดเสียงร้อง<small>ได้ผลดีกับเพลงสเตอริโอ บางเพลงอาจเหลือเสียงร้องบ้าง</small></span><i></i></button>
    ${engine.support.pitch ? `<div class="stepper"><span>คีย์เพลง<small>ทีละครึ่งเสียง</small></span><button class="icon-btn" data-action="mix-key" data-by="-1" aria-label="ลดคีย์">${icon('down')}</button><output>${step(s.key)}</output><button class="icon-btn" data-action="mix-key" data-by="1" aria-label="เพิ่มคีย์">${icon('up')}</button><button class="btn small" data-action="mix-key" data-by="0">รีเซ็ต</button></div>` : '<p class="hint">เบราว์เซอร์นี้เปลี่ยนคีย์ไม่ได้</p>'}
    ${slider({ id: 'mx-speed', label: 'ความเร็ว (คีย์ไม่เปลี่ยน)', min: 0.5, max: 1.5, step: 0.05, value: player.speed, fmt: x, input: 'mix-speed' })}
    <h3>โทนเสียง</h3><div class="chips">${Object.entries(PRESETS).map(([k, [n]]) => `<button class="chip" data-action="mix-preset" data-k="${k}" aria-pressed="${on === k}">${n}</button>`).join('')}</div>
    <div class="faders">${f('bass', 'เบส', -12, 12, 1, db)}${f('mid', 'กลาง', -12, 12, 1, db)}${f('treble', 'แหลม', -12, 12, 1, db)}${f('echo', 'เอคโค่', 0, 1, 0.01, pct)}${f('reverb', 'เสียงก้อง', 0, 1, 0.01, pct)}</div></div>`;
}
const repaint = () => { for (const n of $$('.live-mix')) if (player.song?.kind === 'file') n.innerHTML = mixerBody(); };
const show = (el, t) => { paintRange(el); el.parentElement.querySelector('output').textContent = t; };

register({
  'file-add': async (el) => {
    const f = await pickFiles({ multiple: true, accept: 'audio/*,.mp3,.wav,.m4a,.mp4,.ogg,.aac,.opus,.flac,.lrc,.txt' });
    if (!f.length) return;
    el.closest('dialog')?.close();
    await importFiles(f);
  },
  'k-mixer': () => {
    if (!engine.support.mixer) return toast('เบราว์เซอร์นี้ปรับเสียงไม่ได้ ใช้ Chrome เวอร์ชันล่าสุด', 'error');
    openDialog({ title: 'ปรับเสียง', cls: 'glass', body: `<div class="live-mix">${mixerBody()}</div>` });
  },
  'mix-cut': async (el) => {
    const on = !player.song.vocalCut;
    await engine.wake();
    engine.setCut(on);
    el.setAttribute('aria-checked', on);
    await updateSong(player.id, { vocalCut: on }, { quiet: true });
  },
  'mix-key': async (el) => {
    const by = +el.dataset.by, v = by ? Math.max(-6, Math.min(6, player.song.key + by)) : 0;
    await engine.wake();
    await engine.setKey(v);
    await updateSong(player.id, { key: v }, { quiet: true });
    repaint();
  },
  'mix-speed': (el) => { player.speed = +el.value; engine.setSpeed(player.speed); show(el, x(+el.value)); },
  mix: (el) => {
    const k = el.dataset.k;
    settings.mix = { ...settings.mix, [k]: +el.value };
    engine.applyMix();
    show(el, (k === 'echo' || k === 'reverb' ? pct : db)(+el.value));
    for (const c of $$('.live-mix .chip')) c.setAttribute('aria-pressed', 'false');
  },
  'mix-save': () => setSetting('mix', settings.mix),
  'mix-preset': async (el) => {
    settings.mix = Object.fromEntries(KEYS.map((k, i) => [k, PRESETS[el.dataset.k][1][i]]));
    engine.applyMix();
    repaint();
    await setSetting('mix', settings.mix);
  },
});
