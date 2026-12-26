// เครื่องมือ UI กลาง: ภาษา, escape, toast, dialog, event delegation, ตัวลากเรียงลำดับ
import { icon } from './icons.js';

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export function time(sec) {
  if (!Number.isFinite(sec) || sec < 0) sec = 0;
  sec = Math.floor(sec);
  const h = Math.floor(sec / 3600), m = Math.floor(sec / 60) % 60, s = String(sec % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`;
}
export function bytes(n) {
  if (!n) return '0 MB';
  const u = ['B', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.min(u.length - 1, Math.floor(Math.log(n) / Math.log(1024)));
  return `${(n / 1024 ** i).toFixed(i > 2 ? 1 : 0)} ${u[i]}`;
}
export const date = (ms) =>
  new Date(ms).toLocaleString('th-TH', { day: 'numeric', month: 'short', year: '2-digit', hour: '2-digit', minute: '2-digit' });

// ---------- Event delegation ----------
// ปุ่มใด ๆ ใช้ data-action="ชื่อ" / data-input / data-change / data-submit แล้วลงทะเบียนฟังก์ชันที่นี่
const handlers = {};
export const register = (map) => Object.assign(handlers, map);
export function installDelegation() {
  const run = (attr, e) => {
    const t = e.target.closest?.(`[data-${attr}]`);
    if (!t || t.disabled) return;
    const fn = handlers[t.dataset[attr]];
    if (!fn) return console.error('ไม่พบ action', t.dataset[attr]);
    if (attr === 'submit') e.preventDefault();
    Promise.resolve().then(() => fn(t, e)).catch(reportError);
  };
  // click ต้องเรียกทันที เพื่อคงสิทธิ์ user activation (เล่นเสียง/ไมค์/เต็มจอ)
  document.addEventListener('click', (e) => {
    const t = e.target.closest?.('[data-action]');
    if (!t || t.disabled) return;
    const fn = handlers[t.dataset.action];
    if (!fn) return console.error('ไม่พบ action', t.dataset.action);
    try { Promise.resolve(fn(t, e)).catch(reportError); } catch (err) { reportError(err); }
  });
  for (const a of ['input', 'change', 'submit']) document.addEventListener(a, (e) => run(a, e));
}

export function errorText(err) {
  const map = {
    quota: 'พื้นที่จัดเก็บไม่พอ ลบข้อมูลที่ไม่ใช้ในเครื่องแล้วลองใหม่',
    unavailable: 'เบราว์เซอร์นี้ไม่ยอมให้เปิดฐานข้อมูล ปิดโหมดไม่ระบุตัวตนแล้วลองใหม่',
    blocked: 'แอปเปิดอยู่ในแท็บอื่น ปิดแท็บนั้นแล้วโหลดหน้านี้ใหม่',
    invalid: 'ข้อมูลไม่ถูกต้อง จึงไม่ได้บันทึก',
    duplicate: 'มีวิดีโอนี้ในคลังแล้ว',
    failed: 'บันทึกข้อมูลไม่สำเร็จ ลองอีกครั้ง',
  };
  return map[err?.code] ?? err?.userMessage ?? 'เกิดข้อผิดพลาด: ' + (err?.message ?? err);
}
/** ข้อผิดพลาดที่มีข้อความสำหรับผู้ใช้อยู่แล้ว */
export function userError(msg) { const e = new Error(msg); e.userMessage = msg; return e; }
export function reportError(err) {
  if (!err?.userMessage && !err?.code) console.error(err);
  toast(errorText(err), 'error');
}

// ---------- Toast (อายุคุมด้วย CSS animation ไม่ใช้ setTimeout) ----------
export function toast(msg, kind = 'ok') {
  const box = $('#toasts');
  const n = document.createElement('div');
  n.className = `toast ${kind}`;
  n.setAttribute('role', kind === 'error' ? 'alert' : 'status');
  n.innerHTML = `${icon(kind === 'error' ? 'alert' : kind === 'info' ? 'info' : 'check')}<span>${esc(msg)}</span>`;
  n.addEventListener('animationend', (e) => { if (e.animationName === 'toast-life') { n.remove(); if (!box.children.length) box.hidePopover?.(); } });
  for (const old of [...box.children]) if (old.textContent === n.textContent) old.remove();
  while (box.children.length > 1) box.firstChild.remove();
  box.append(n);
  // popover ทำให้ toast อยู่เหนือ dialog เสมอ
  if (box.showPopover) { if (box.matches(':popover-open')) box.hidePopover(); box.showPopover(); }
}

// ---------- Dialog ----------
export function openDialog({ title, body, footer = '', cls = '', onClose, dismissable = true }) {
  const d = document.createElement('dialog');
  d.className = `sheet ${cls}`;
  const id = 'dlg-' + Math.random().toString(36).slice(2);
  d.setAttribute('aria-labelledby', id);
  d.innerHTML = `<header><h2 id="${id}">${esc(title)}</h2>${dismissable ? `<button class="icon-btn" data-action="dialog-close" aria-label="${'ปิด'}">${icon('close')}</button>` : ''}</header>
    <div class="sheet-body">${body}</div>${footer ? `<footer>${footer}</footer>` : ''}`;
  d.addEventListener('cancel', (e) => { if (!dismissable) e.preventDefault(); });
  d.addEventListener('click', (e) => { if (dismissable && e.target === d) d.close(); });
  d.addEventListener('close', () => { d.remove(); onClose?.(d.returnValue); });
  document.body.append(d);
  d.showModal();
  return d;
}
register({ 'dialog-close': (el) => el.closest('dialog').close() });

export const confirmDialog = ({ title, text, ok, danger }) => new Promise((resolve) => {
  const d = openDialog({
    title, cls: 'small', body: `<p>${esc(text)}</p>`,
    footer: `<button class="btn" value="no">${'ยกเลิก'}</button><button class="btn ${danger ? 'danger' : 'primary'}" value="yes">${esc(ok)}</button>`,
    onClose: (v) => resolve(v === 'yes'),
  });
  d.querySelector('footer').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) d.close(b.value); });
});

export const promptDialog = ({ title, label, value = '', ok }) => new Promise((resolve) => {
  let result = null;
  const d = openDialog({
    title, cls: 'small',
    body: `<form id="prompt-form"><label class="field"><span>${esc(label)}</span><input name="v" maxlength="120" required autocomplete="off" value="${esc(value)}"></label></form>`,
    footer: `<button class="btn" data-action="dialog-close">${'ยกเลิก'}</button><button class="btn primary" form="prompt-form">${esc(ok)}</button>`,
    onClose: () => resolve(result),
  });
  const input = $('input', d);
  input.select();
  $('form', d).addEventListener('submit', (e) => {
    e.preventDefault();
    if (!input.value.trim()) return;
    result = input.value.trim();
    d.close();
  });
});

/** เปิดตัวเลือกไฟล์ของระบบ */
export function pickFiles({ accept = '', multiple = false } = {}) {
  return new Promise((resolve) => {
    const i = document.createElement('input');
    i.type = 'file'; i.accept = accept; i.multiple = multiple; i.hidden = true;
    i.dataset.picker = '1';
    const done = (f) => { i.remove(); resolve(f); };
    i.addEventListener('change', () => done([...i.files]));
    i.addEventListener('cancel', () => done([]));
    document.body.append(i);
    i.click();
  });
}

// ดาวน์โหลด: คืน URL ก่อนหน้าเมื่อเริ่มไฟล์ใหม่ หรือเมื่อออกจากหน้า
let lastDownload = null;
export function download(blob, name) {
  if (lastDownload) URL.revokeObjectURL(lastDownload);
  lastDownload = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = lastDownload;
  a.download = name.replace(/[\\/:*?"<>|\x00-\x1f]/g, '_').slice(0, 120);
  document.body.append(a);
  a.click();
  a.remove();
}

export const empty = (ic, title, text, action = '') =>
  `<div class="empty">${icon(ic)}<h3>${title}</h3><p>${text}</p>${action}</div>`;

// ---------- ภาพหน้าปก ----------
// ภาพจาก YouTube วางบนลายลำแสงที่คำนวณจากรหัสวิดีโอ ถ้าออฟไลน์หรือภาพหายจะเห็นลำแสงแทน
function hash(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; }
export function cover(song, cls = '') {
  const h = hash(song.videoId);
  const hue = 214 + ((h >>> 9) % 86);
  let beams = '';
  for (let i = 0; i < 4; i++) {
    const v = (h >>> (i * 6)) & 63;
    const x = 14 + v * 2.2, top = 40 + ((v * 7) % 90);
    beams += `<path d="M${top} -4 L${x - 14} 96 L${x + 20} 96 Z" fill="hsl(${hue + i * 11} 85% ${58 + i * 5}%)" opacity="${0.22 + i * 0.09}"/>`;
  }
  return `<span class="cover ${cls}"><svg viewBox="0 0 160 90" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><rect width="160" height="90" fill="hsl(${hue} 45% 13%)"/>${beams}</svg>${song.thumbnail ? `<img src="${esc(song.thumbnail)}" alt="" loading="lazy" decoding="async" referrerpolicy="strict-origin-when-cross-origin">` : ''}</span>`;
}
document.addEventListener('error', (e) => { if (e.target.matches?.('.cover img')) e.target.remove(); }, true);

/** วาดรายการยาวทีละช่วง ลดภาระเมื่อคลังเพลงใหญ่ */
export function lazyList(ul, items, renderItem, chunk = 60) {
  let i = 0;
  const end = document.createElement('li');
  end.className = 'list-end';
  end.setAttribute('aria-hidden', 'true');
  ul.replaceChildren(end);
  const more = () => {
    end.insertAdjacentHTML('beforebegin', items.slice(i, i + chunk).map(renderItem).join(''));
    i += chunk;
    if (i >= items.length) { io.disconnect(); end.remove(); }
  };
  const io = new IntersectionObserver((e) => { if (e.some((x) => x.isIntersecting)) { more(); if (end.isConnected) { io.unobserve(end); io.observe(end); } } }, { rootMargin: '600px' });
  more();
  if (end.isConnected) io.observe(end);
  return () => io.disconnect();
}

/** ลากที่จับเพื่อเรียงลำดับ (เมาส์และนิ้ว) เรียก onMove(from, to) เมื่อปล่อย */
export function sortable(list, onMove) {
  list.addEventListener('pointerdown', (e) => {
    const handle = e.target.closest('.grip');
    if (!handle) return;
    e.preventDefault();
    const row = handle.closest('li');
    const rows = [...list.children];
    const from = rows.indexOf(row);
    const h = row.offsetHeight + (parseFloat(getComputedStyle(list).rowGap) || 0);
    const y0 = e.clientY;
    let to = from;
    handle.setPointerCapture(e.pointerId);
    row.classList.add('dragging');
    const move = (ev) => {
      const dy = ev.clientY - y0;
      row.style.transform = `translateY(${dy}px)`;
      to = Math.max(0, Math.min(rows.length - 1, from + Math.round(dy / h)));
      rows.forEach((r, i) => {
        if (r === row) return;
        const s = i > from && i <= to ? -h : i < from && i >= to ? h : 0;
        r.style.transform = s ? `translateY(${s}px)` : '';
      });
    };
    const finish = (commit) => {
      handle.removeEventListener('pointermove', move);
      handle.removeEventListener('pointerup', up);
      handle.removeEventListener('pointercancel', cancel);
      rows.forEach((r) => { r.style.transform = ''; });
      row.classList.remove('dragging');
      if (commit && to !== from) onMove(from, to);
    };
    const up = () => finish(true), cancel = () => finish(false);
    handle.addEventListener('pointermove', move);
    handle.addEventListener('pointerup', up);
    handle.addEventListener('pointercancel', cancel);
  });
}
export function moved(arr, from, to) {
  const a = [...arr];
  a.splice(to, 0, ...a.splice(from, 1));
  return a;
}

/** แถบเลื่อนพร้อมชื่อและค่า */
export const slider = ({ id, label, min, max, step, value, fmt, input, change = '', data = '' }) =>
  `<label class="slider"><span>${label}</span><output>${fmt(value)}</output><input type="range" id="${id}" min="${min}" max="${max}" step="${step}" value="${value}" data-input="${input}" ${change ? `data-change="${change}"` : ''} ${data} style="--v:${((value - min) / (max - min)) * 100}%"></label>`;
export function paintRange(el) {
  el.style.setProperty('--v', `${((el.value - el.min) / ((el.max - el.min) || 1)) * 100}%`);
}
export const toggle = ({ label, hint = '', on, action, data = '' }) =>
  `<button class="toggle" role="switch" aria-checked="${!!on}" data-action="${action}" ${data}><span>${label}${hint ? `<small>${hint}</small>` : ''}</span><i></i></button>`;
