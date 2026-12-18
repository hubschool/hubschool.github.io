// 학교 활동 모음집: 앱처럼 설치할 수 있게 하는 서비스 워커.
// 이 사이트(같은 주소)의 파일만 "인터넷 먼저, 안 되면 저장해 둔 것" 방식으로 다룹니다. Supabase 같은 다른 주소는 건드리지 않습니다.
// 2026-12-18: 휴대폰 사진첩·카메라에서 '공유 → 학교 활동 모음집'으로 보낸 파일을 받아 IndexedDB(hub-share)에 넣고 사이트로 넘깁니다.
const C = 'hub-v2';
self.addEventListener('install', e => { self.skipWaiting(); e.waitUntil(caches.open(C).then(c => c.addAll(['./', './index.html', './manifest.webmanifest', './icon.svg', './icon-192.png'])).catch(() => { })); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== C).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
const shareDB = () => new Promise((res, rej) => { const q = indexedDB.open('hub-share', 1); q.onupgradeneeded = () => q.result.createObjectStore('s'); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); });
async function shareIn(r) {
  try {
    const fd = await r.formData(), fs = fd.getAll('files').filter(f => f && typeof f !== 'string' && f.size);
    if (fs.length) { const db = await shareDB(); await new Promise((res, rej) => { const tx = db.transaction('s', 'readwrite'); tx.objectStore('s').put(fs.map(f => ({ name: f.name, type: f.type, blob: f })), 'p'); tx.oncomplete = res; tx.onerror = () => rej(tx.error); }); }
  } catch (e) { }
  return Response.redirect('./?shared=1', 303);
}
self.addEventListener('fetch', e => {
  const r = e.request, u = new URL(r.url);
  if (r.method === 'POST' && u.origin === location.origin && u.searchParams.has('share')) { e.respondWith(shareIn(r)); return; }
  if (r.method !== 'GET') return;
  if (u.origin !== location.origin) return;
  e.respondWith(fetch(r).then(res => { if (res.ok && res.type === 'basic') { const cp = res.clone(); caches.open(C).then(c => c.put(r, cp)); } return res; })
    .catch(() => caches.match(r).then(m => m || (r.mode === 'navigate' ? caches.match('./index.html') : Response.error()))));
});
