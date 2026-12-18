// Servicio local sin señal con limpieza automática de versiones anteriores.
const VERSION = 'como-pago-v3'
const ARCHIVOS = ['./', './index.html', './styles.css?v=3', './calc.js?v=3', './app.js?v=3', './manifest.webmanifest', './icono.svg']

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(VERSION).then(cache => cache.addAll(ARCHIVOS)).then(() => self.skipWaiting())
  )
})

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== VERSION).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  )
})

self.addEventListener('fetch', event => {
  const req = event.request
  if (req.method !== 'GET') return
  const url = new URL(req.url)
  if (url.origin !== self.location.origin) return

  event.respondWith(
    fetch(req, { cache: 'no-cache' })
      .then(res => {
        if (res.ok) {
          const copia = res.clone()
          caches.open(VERSION).then(c => c.put(req, copia))
        }
        return res
      })
      .catch(() => caches.match(req).then(m => m || caches.match('./index.html')))
  )
})
