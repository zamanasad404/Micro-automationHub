const CACHE_NAME = 'novare-hub-v2';
const ASSETS = [
  './',
  './index.html',
  './styles.css',
  './app.js',
  './crypto.js',
  './db.js',
  './api.js',
  './manifest.webmanifest',
  './assets/icons/icon-192.png',
  './assets/icons/icon-512.png'
];
self.addEventListener('install', (e)=>{ e.waitUntil(caches.open(CACHE_NAME).then(c=>c.addAll(ASSETS))); self.skipWaiting(); });
self.addEventListener('activate', (e)=>{ e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k!==CACHE_NAME).map(k=>caches.delete(k))))); self.clients.claim(); });
self.addEventListener('fetch', (e)=>{
  const req=e.request; if(req.method!=='GET') return;
  e.respondWith(
    caches.match(req).then(cached=>{
      const fetchPromise = fetch(req).then(networkRes=>{
        try{ const url=new URL(req.url); if(url.origin===location.origin && networkRes.ok){ const copy=networkRes.clone(); caches.open(CACHE_NAME).then(c=>c.put(req, copy)); } }catch(e){}
        return networkRes;
      }).catch(()=> cached);
      return cached || fetchPromise;
    })
  );
});