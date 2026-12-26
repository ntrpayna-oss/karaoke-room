// เก็บเฉพาะโครงแอป (HTML/CSS/JS/ฟอนต์/ไอคอน) ไว้ใช้ออฟไลน์
// ไม่แคชสิ่งใดจาก YouTube: วิดีโอและภาพปกต้องใช้อินเทอร์เน็ตเสมอ
// เมื่อแก้โค้ด ให้เปลี่ยนเลข VERSION ผู้ใช้จะเห็นปุ่ม "อัปเดต"
const VERSION = '3.0.0';
const CACHE = 'karaoke-room-' + VERSION;
const SHELL = [
  './', './index.html', './manifest.json', './css/style.css', './css/responsive.css',
  ...['app', 'audio-engine', 'avatar', 'concert-stage', 'stage3d', 'hero3d', 'stage-sound', 'vendor/three', 'file-player', 'file-songs', 'pitch-worklet', 'tags', 'backup', 'database', 'events', 'icons', 'karaoke-room', 'music-library', 'player', 'playlist', 'settings', 'store', 'ui', 'youtube-import', 'youtube-player'].map((n) => `./js/${n}.js`),
  ...['anuphan-thai-wght', 'anuphan-latin-wght', 'bai-jamjuree-thai-600', 'bai-jamjuree-latin-600', 'bai-jamjuree-thai-700', 'bai-jamjuree-latin-700'].map((n) => `./assets/fonts/${n}-normal.woff2`),
  './assets/icons/icon.svg', './assets/icons/icon-180.png', './assets/icons/icon-192.png', './assets/icons/icon-512.png', './assets/icons/icon-maskable-512.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL.map((u) => new Request(u, { cache: 'reload' })))));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith('karaoke-room-') && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('message', (e) => { if (e.data === 'skip-waiting') self.skipWaiting(); });
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  if (e.request.mode === 'navigate') {
    e.respondWith(caches.open(CACHE).then((c) => c.match('./index.html')).then((r) => r ?? fetch(e.request)));
    return;
  }
  e.respondWith(caches.open(CACHE).then((c) => c.match(e.request, { ignoreSearch: true })).then((r) => r ?? fetch(e.request)));
});
