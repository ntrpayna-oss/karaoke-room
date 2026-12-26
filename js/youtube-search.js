// ค้นหาเพลงใน YouTube จากในแอป ด้วย YouTube Data API v3 ทางการ (ฟรี ใช้ API key ของผู้ใช้เอง)
// key เก็บในเครื่องนี้เท่านั้น ไม่อยู่ในโค้ด ไม่อยู่ในไฟล์สำรอง และส่งไปที่ Google ที่เดียว
import { addSong, findByVideo } from './store.js';
import { player } from './player.js';
import { on, emit } from './events.js';
import { openAdd, linkForm } from './youtube-import.js';
import { $, esc, time, cover, register, toast, empty, userError, confirmDialog } from './ui.js';
import { icon } from './icons.js';

const API = 'https://www.googleapis.com/youtube/v3/';
const LS = 'karaoke-room:yt-search';
const read = () => { try { return JSON.parse(localStorage.getItem(LS)) ?? {}; } catch { return {}; } };
const save = (patch) => { try { localStorage.setItem(LS, JSON.stringify({ ...read(), ...patch })); } catch { throw userError('เบราว์เซอร์ไม่ยอมให้บันทึก ปิดโหมดไม่ระบุตัวตนแล้วลองใหม่'); } };
export const hasKey = () => !!read().key;
export const forgetSearch = () => { try { localStorage.removeItem(LS); } catch { /* - */ } cache.clear(); };

const REASON = {
  key: 'API key ไม่ถูกต้อง คัดลอกใหม่ทั้งหมดแล้วลองอีกครั้ง',
  referrer: 'API key นี้ไม่อนุญาตให้ใช้กับเว็บนี้ แก้ข้อจำกัด “เว็บไซต์” ของ key ให้ตรงกับที่อยู่ของแอป',
  disabled: 'ยังไม่ได้เปิด YouTube Data API v3 ในโปรเจกต์ของ key นี้ กดเปิดใช้แล้วรอ 2-3 นาที',
  quota: 'ค้นหาครบโควตาฟรีของวันนี้แล้ว ใช้ได้อีกครั้งราวบ่าย 2-3 โมง ระหว่างนี้วางลิงก์ได้ตามปกติ',
  network: 'ค้นหาไม่ได้ ตรวจอินเทอร์เน็ตแล้วลองใหม่',
};
async function call(path, params, key = read().key) {
  let r;
  try {
    r = await fetch(`${API}${path}?${new URLSearchParams({ ...params, key })}`, { credentials: 'omit', signal: AbortSignal.timeout(15000) });
  } catch { throw userError(REASON.network); }
  if (r.ok) return r.json();
  const e = (await r.json().catch(() => null))?.error;
  const why = JSON.stringify([e?.status, e?.message, e?.errors, e?.details]);
  const code = /quota|rateLimit|RESOURCE_EXHAUSTED/i.test(why) || r.status === 429 ? 'quota'
    : /REFERRER|referer/i.test(why) ? 'referrer'
      : /accessNotConfigured|SERVICE_DISABLED|has not been used/i.test(why) ? 'disabled'
        : /API.?key|API_KEY/i.test(why) ? 'key' : null;
  throw Object.assign(userError(REASON[code] ?? `YouTube ตอบกลับด้วยข้อผิดพลาด ${r.status} ลองใหม่อีกครั้ง`), { reason: code });
}

const plain = (html) => { const t = document.createElement('textarea'); t.innerHTML = html ?? ''; return t.value; }; // API ส่งชื่อมาแบบ &amp;
const seconds = (iso) => { const m = /^P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/.exec(iso ?? ''); return m ? (+m[1] || 0) * 86400 + (+m[2] || 0) * 3600 + (+m[3] || 0) * 60 + (+m[4] || 0) : 0; };

const cache = new Map(); // คำค้นเดิมไม่เสียโควตาซ้ำ
async function search(q, page = '') {
  const id = `${q}|${page}`;
  if (cache.has(id)) return cache.get(id);
  // ขอเฉพาะคลิปที่เจ้าของอนุญาตให้เล่นนอก YouTube
  const r = await call('search', { part: 'snippet', type: 'video', q, maxResults: 25, videoEmbeddable: 'true', videoSyndicated: 'true', relevanceLanguage: 'th', regionCode: 'TH', safeSearch: 'moderate', ...(page && { pageToken: page }) });
  const items = (r.items ?? []).filter((x) => /^[\w-]{11}$/.test(x.id?.videoId)).map((x) => ({
    videoId: x.id.videoId, title: plain(x.snippet.title), channel: plain(x.snippet.channelTitle),
    thumbnail: x.snippet.thumbnails?.high?.url ?? x.snippet.thumbnails?.medium?.url ?? `https://i.ytimg.com/vi/${x.id.videoId}/hqdefault.jpg`, duration: 0,
  }));
  if (items.length) {
    try {
      const v = await call('videos', { part: 'contentDetails', id: items.map((x) => x.videoId).join(',') });
      const len = new Map((v.items ?? []).map((x) => [x.id, seconds(x.contentDetails?.duration)]));
      for (const x of items) x.duration = len.get(x.videoId) ?? 0;
    } catch { /* ไม่มีความยาวก็ยังใช้ผลค้นหาได้ */ }
  }
  const out = { items, next: r.nextPageToken ?? '' };
  cache.set(id, out);
  return out;
}

// ---------- หน้าค้นหา ----------
const st = { q: '', items: [], next: '', busy: false, error: '', run: 0 };
const withWord = () => read().karaoke !== false;
const fullQuery = () => (withWord() && !/คาราโอเกะ|karaoke/i.test(st.q) ? `${st.q} คาราโอเกะ` : st.q);
const outside = () => `https://www.youtube.com/results?search_query=${encodeURIComponent(st.q ? fullQuery() : 'คาราโอเกะ')}`;

async function run(more = false) {
  const my = ++st.run;
  if (!more) { st.items = []; st.next = ''; }
  st.busy = true; st.error = '';
  emit('search');
  try {
    const r = await search(fullQuery(), more ? st.next : '');
    if (my !== st.run) return;
    const seen = new Set(st.items.map((x) => x.videoId));
    st.items = [...st.items, ...r.items.filter((x) => !seen.has(x.videoId))];
    st.next = r.next;
  } catch (e) {
    if (my !== st.run) return;
    st.error = e.userMessage ?? String(e.message);
  }
  st.busy = false;
  emit('search');
}

const row = (x, i) => `<li class="song"><button class="song-main" data-action="yt-sing" data-i="${i}">${cover(x)}<span class="song-text two"><b>${esc(x.title)}</b><small>${esc(x.channel)}</small></span></button>
  ${x.duration ? `<span class="song-time">${time(x.duration)}</span>` : ''}
  <button class="icon-btn" data-action="yt-queue" data-i="${i}" aria-label="ต่อคิว ${esc(x.title)}" title="ต่อคิว">${icon('queue')}</button>
  <button class="icon-btn" data-action="yt-keep" data-i="${i}" ${findByVideo(x.videoId) ? 'disabled' : ''} aria-label="เก็บลงคลัง ${esc(x.title)}" title="เก็บลงคลัง">${icon(findByVideo(x.videoId) ? 'check' : 'plus')}</button></li>`;

const setupHTML = () => {
  const a = (u, t) => `<a href="${u}" target="_blank" rel="noopener">${t}</a>`;
  return `<section class="set setup"><h2>เปิดระบบค้นหา ทำครั้งเดียว ฟรี</h2><div>
    <p class="hint">YouTube ให้แอปค้นหาได้เมื่อมีกุญแจ (API key) ของเจ้าของแอป สร้างได้ด้วยบัญชี Google ของคุณ</p>
    <ol class="steps">
      <li>เปิดหน้า ${a('https://console.cloud.google.com/apis/library/youtube.googleapis.com', 'YouTube Data API v3')} เข้าสู่ระบบ สร้างโปรเจกต์ใหม่ถ้าระบบถาม แล้วกด <b>เปิดใช้ (Enable)</b></li>
      <li>เปิดหน้า ${a('https://console.cloud.google.com/apis/credentials', 'ข้อมูลเข้าสู่ระบบ (Credentials)')} กด <b>สร้างข้อมูลเข้าสู่ระบบ → คีย์ API</b></li>
      <li>จำกัดคีย์ให้ใช้ได้เฉพาะแอปนี้: เลือก <b>เว็บไซต์</b> แล้วใส่<br><button class="copy" data-action="yt-copy" data-v="${esc(location.origin)}/*"><code>${esc(location.origin)}/*</code>${icon('paste')}<span class="sr">คัดลอก</span></button><br>และจำกัด API เป็น <b>YouTube Data API v3</b></li>
      <li>คัดลอกคีย์มาวางที่นี่</li></ol>
    <form class="link-form" data-submit="yt-key"><label class="link-box">${icon('settings')}<input type="password" name="key" autocomplete="off" spellcheck="false" placeholder="วาง API key" aria-label="API key" required></label><button class="btn primary">ใช้คีย์นี้</button></form>
    <p class="hint">คีย์เก็บในเครื่องนี้เท่านั้น อย่าส่งให้ใครหรือวางในแชต</p></div></section>
    <div class="row wrap"><a class="btn" href="${esc(outside())}" target="_blank" rel="noopener">${icon('external')}ค้นในแอป YouTube แทน</a></div>
    <p class="hint">ถ้าติดตั้งแอปนี้ไว้ที่หน้าจอหลักแล้ว เจอเพลงใน YouTube ให้กด แชร์ → KARAOKE ไม่ต้องคัดลอกลิงก์</p>`;
};

export const searchView = {
  title: () => 'ค้นหาใน YouTube',
  render(root) {
    root.innerHTML = `<header class="page-head"><h1>${this.title()}</h1></header>${linkForm('search')}<div id="yt-out" aria-live="polite"></div>`;
    $('.link-form input', root).value = st.q;
    const out = $('#yt-out', root);
    const paint = () => {
      if (!hasKey()) { out.innerHTML = setupHTML(); return; }
      const chip = `<div class="chips"><button class="chip" data-action="yt-word" aria-pressed="${withWord()}">เติมคำว่า “คาราโอเกะ” ให้</button></div>`;
      const again = `<a class="btn" href="${esc(outside())}" target="_blank" rel="noopener">${icon('external')}ค้นในแอป YouTube แทน</a>`;
      out.innerHTML = chip + (st.items.length ? `<p class="count">ผลการค้นหาจาก YouTube แตะเพื่อร้องเลย</p><ul class="songs results">${st.items.map(row).join('')}</ul>` : '')
        + (st.busy ? '<div class="loading"><i class="spin"></i><p>กำลังค้นหา</p></div>'
          : st.error ? `<div class="notice warn">${icon('alert')}<span>${esc(st.error)}</span></div><div class="row wrap"><button class="btn" data-action="yt-again">ลองใหม่</button>${again}</div>`
            : st.items.length ? (st.next ? '<div class="row center more"><button class="btn" data-action="yt-more">ดูเพิ่ม</button></div>' : '')
              : st.q ? empty('search', 'ไม่พบคลิปที่เล่นในแอปได้', 'ลองพิมพ์ชื่อเพลงกับชื่อนักร้อง หรือปิดการเติมคำว่า “คาราโอเกะ”', again)
                : empty('search', 'อยากร้องเพลงอะไร', 'พิมพ์ชื่อเพลงหรือชื่อนักร้อง แล้วกดค้นหา'))
        + '<p class="hint yt-terms">ใช้ YouTube API Services ภายใต้<a href="https://www.youtube.com/t/terms" target="_blank" rel="noopener">ข้อกำหนดของ YouTube</a>และ<a href="https://policies.google.com/privacy" target="_blank" rel="noopener">นโยบายความเป็นส่วนตัวของ Google</a></p>';
    };
    paint();
    const offs = [on('search', () => { paint(); $('.link-form input', root).value = st.q; }), on('songs', paint)];
    return () => offs.forEach((f) => f());
  },
};

const keep = async (x) => findByVideo(x.videoId) ?? addSong({ videoId: x.videoId, title: x.title, thumbnail: x.thumbnail, duration: x.duration });

/** ช่องเดียวรับได้ทั้งชื่อเพลงและลิงก์ */
export function submitQuery(text) {
  const q = text.trim();
  if (!q) { toast('พิมพ์ชื่อเพลงหรือวางลิงก์ก่อน', 'info'); return false; }
  if (/https?:\/\/|\b[\w-]+\.(com|be|co|net|org|tv)\//i.test(q)) return openAdd(q);
  st.q = q.slice(0, 150);
  if (location.hash !== '#/search') location.hash = '#/search';
  if (hasKey()) run(); else emit('search');
  return false;
}

register({
  'add-open': () => { location.hash = '#/search'; },
  'yt-sing': async (el) => { const s = await keep(st.items[+el.dataset.i]); location.hash = '#/karaoke'; await player.playNow(s.id); },
  'yt-queue': async (el) => { const s = await keep(st.items[+el.dataset.i]); await player.enqueue([s.id]); toast('ต่อคิวแล้ว'); },
  'yt-keep': async (el) => { await keep(st.items[+el.dataset.i]); toast('เก็บลงคลังแล้ว'); },
  'yt-more': () => run(true),
  'yt-again': () => run(st.items.length > 0),
  'yt-word': () => { save({ karaoke: !withWord() }); if (st.q) run(); else emit('search'); },
  'yt-copy': async (el) => { await navigator.clipboard.writeText(el.dataset.v); toast('คัดลอกแล้ว'); },
  'yt-key': async (form) => {
    const key = form.elements.key.value.trim(), b = $('.btn', form);
    b.disabled = true;
    try {
      await call('videos', { part: 'id', id: 'M7lc1UVf-VE' }, key); // ลองจริงก่อนบันทึก ใช้โควตา 1 หน่วย
      save({ key });
      toast('ค้นหาพร้อมใช้แล้ว');
      emit('key');
      if (st.q) run(); else emit('search');
    } finally { b.disabled = false; }
  },
  'yt-key-remove': async () => {
    if (!await confirmDialog({ title: 'เอา API key ออก?', text: 'ค้นหาในแอปจะใช้ไม่ได้จนกว่าจะใส่คีย์ใหม่ คลังเพลงยังอยู่ครบ', ok: 'เอาออก', danger: true })) return;
    save({ key: '' }); cache.clear(); st.items = [];
    emit('key'); toast('เอาคีย์ออกแล้ว');
  },
});
