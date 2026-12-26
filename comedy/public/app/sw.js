// Comedy tracker service worker. Hand-written; scope is the /app/ folder it is served from.
//  - Serves the app shell offline: network-first for page loads, cache-first for hashed assets.
//  - Never touches Supabase or any other cross-origin request.
//  - Receives "Share to Comedy tracker" POSTs (a static host can't), stashes them in IndexedDB
//    under 'pending-share', and redirects into the app. Shares that arrive within half an hour of
//    one still waiting (the link, then the transcript) are kept together under 'earlier'. Keep DB_NAME/STORE/KEY in step with
//    src/app/lib/sharedStore.ts.
const VERSION = 'v1'
const SHELL_CACHE = `comedy-shell-${VERSION}`
const ASSET_CACHE = `comedy-assets-${VERSION}`
const SHELL_URLS = ['./', './manifest.webmanifest', './icons/icon-192.png', './icons/icon-512.png']
const DB_NAME = 'comedy-tracker'
const STORE = 'kv'
const KEY = 'pending-share'
const JOIN_WINDOW_MS = 30 * 60 * 1000

self.addEventListener('install', event => {
  event.waitUntil(caches.open(SHELL_CACHE).then(cache => cache.addAll(SHELL_URLS)).then(() => self.skipWaiting()))
})

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const name of await caches.keys()) {
      if (name.startsWith('comedy-') && name !== SHELL_CACHE && name !== ASSET_CACHE) await caches.delete(name)
    }
    await self.clients.claim()
  })())
})

function openDatabase() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1)
    request.onupgradeneeded = () => request.result.createObjectStore(STORE)
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

async function loadPendingShare() {
  const database = await openDatabase()
  try {
    return await new Promise((resolve, reject) => {
      const request = database.transaction(STORE, 'readonly').objectStore(STORE).get(KEY)
      request.onsuccess = () => resolve(request.result ?? null)
      request.onerror = () => reject(request.error)
    })
  } finally { database.close() }
}

async function storePendingShare(value) {
  const database = await openDatabase()
  await new Promise((resolve, reject) => {
    const transaction = database.transaction(STORE, 'readwrite')
    transaction.objectStore(STORE).put(value, KEY)
    transaction.oncomplete = resolve
    transaction.onerror = () => reject(transaction.error)
  })
  database.close()
}

async function handleShareTarget(request) {
  const destination = new URL('./#/log?shared=1', self.registration.scope).href
  try {
    const form = await request.formData()
    const text = field => (typeof form.get(field) === 'string' ? form.get(field) : '')
    const share = {
      title: text('title'), text: text('text'), url: text('url'),
      files: form.getAll('files').filter(entry => typeof entry !== 'string'),
      receivedAt: Date.now(),
    }
    let waiting = null
    try { waiting = await loadPendingShare() } catch (error) { console.warn('Could not read the waiting share', error) }
    if (waiting && share.receivedAt - waiting.receivedAt < JOIN_WINDOW_MS) {
      const { earlier = [], ...previous } = waiting
      share.earlier = [...earlier, previous]
    }
    await storePendingShare(share)
  } catch (error) {
    console.error('Could not store shared item', error)
  }
  return Response.redirect(destination, 303)
}

self.addEventListener('fetch', event => {
  const { request } = event
  const url = new URL(request.url)
  if (url.origin !== self.location.origin) return // Supabase and everything else cross-origin: network only.
  if (request.method === 'POST' && url.pathname.endsWith('/share-target')) {
    event.respondWith(handleShareTarget(request))
    return
  }
  if (request.method !== 'GET') return

  if (request.mode === 'navigate') {
    event.respondWith((async () => {
      try {
        // GitHub Pages lets browsers reuse a page for 10 minutes, which would hide a new version.
        const response = await fetch(request, { cache: 'no-cache' })
        if (response.ok) (await caches.open(SHELL_CACHE)).put(self.registration.scope, response.clone())
        return response
      } catch {
        const cached = await caches.match(self.registration.scope, { ignoreSearch: true })
        return cached || new Response('You are offline.', { status: 503, headers: { 'Content-Type': 'text/plain' } })
      }
    })())
    return
  }

  if (url.pathname.includes('/assets/')) { // Hashed file names: safe to cache forever.
    event.respondWith((async () => {
      const cached = await caches.match(request)
      if (cached) return cached
      const response = await fetch(request)
      if (response.ok) (await caches.open(ASSET_CACHE)).put(request, response.clone())
      return response
    })())
    return
  }

  if (SHELL_URLS.some(path => new URL(path, self.registration.scope).href === url.href)) {
    event.respondWith(fetch(request).catch(() => caches.match(request)))
  }
})
