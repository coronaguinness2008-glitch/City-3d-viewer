// Cache the app shell and the subdirectory-relative Vite module graph on
// first install. Never replace an offline-ready release with a partial one.
const root = new URL('./',self.location.href)
const cacheName = 'akari-' + root.pathname + '-__BUILD_HASH__'
self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(cacheName)
    await cache.addAll(['./','./index.html','./icon.svg','./manifest.webmanifest',
      './wasm/city_core.js','./wasm/city_core.wasm',/* VITE_ASSETS */])
    await self.skipWaiting()
  })())
})
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const name of await caches.keys())
      if (name.startsWith('akari-' + root.pathname + '-') && name !== cacheName) await caches.delete(name)
    await self.clients.claim()
  })())
})
self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET' || !event.request.url.startsWith(root.href)) return
  event.respondWith((async () => {
    const cache = await caches.open(cacheName)
    // Only this version's same-origin, immutable precache is queried. The
    // preview server adds Vary: Origin, while module requests and cache.addAll
    // send different Origin headers for these identical static files.
    const saved = await cache.match(event.request,{ignoreSearch:true,ignoreVary:true})
    return saved || fetch(event.request)
  })())
})
