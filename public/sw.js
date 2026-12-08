/* Glorious Destiny : service worker de l'application (PWA).
 * - Pages : réseau d'abord, la dernière page connue hors connexion.
 * - Fichiers du site (assets/, icônes, polices) : cache d'abord (noms versionnés par Vite).
 * - Données (Supabase, autre domaine) : jamais mises en cache ici, toujours fraîches.
 * - Nouvelle version (lot 2.2) : elle s'installe puis ATTEND. Elle ne prend le relais que sur
 *   demande de la page (message GD_ACTIVER : geste « Mettre à jour », ou application en
 *   arrière-plan sans opération en cours), ou quand plus aucune page ne l'utilise.
 *   Jamais de rechargement imposé pendant une saisie (src/features/app/miseAJour.ts). */
const VERSION = `gd-${new URL(self.location.href).searchParams.get('v') ?? '1'}`
const PAGES = `${VERSION}-pages`
const FICHIERS = `${VERSION}-fichiers`
const RACINE = new URL('./', self.location).href
const HORS_LIGNE = new URL('offline.html', self.location).href
const ADMIN = new URL('admin', self.location).pathname.replace(/\/$/, '')

// Notifications Web Push (chantier tutoriels & notifications) : fichier séparé, public/sw-push.js.
// En cas d'échec de chargement, le cache et les mises à jour continuent de fonctionner.
try {
  importScripts(`sw-push.js?v=${encodeURIComponent(VERSION)}`)
} catch {
  /* notifications indisponibles sur cette version */
}

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches
      .open(PAGES)
      .then((c) =>
        Promise.all([
          c.add(RACINE).catch(() => undefined),
          c.add(HORS_LIGNE).catch(() => undefined),
        ]),
      )
      .catch(() => undefined),
  )
})

self.addEventListener('message', (e) => {
  if (e.data && e.data.type === 'GD_ACTIVER') self.skipWaiting()
})

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((cles) =>
        Promise.all(cles.filter((k) => !k.startsWith(VERSION)).map((k) => caches.delete(k))),
      )
      .then(() => self.clients.claim()),
  )
})

self.addEventListener('fetch', (e) => {
  const req = e.request
  if (req.method !== 'GET') return
  const url = new URL(req.url)
  if (url.origin !== self.location.origin) return

  if (req.mode === 'navigate') {
    // L’espace équipe ne doit jamais devenir une réponse de secours persistante.
    // Ses données restent toujours servies par le réseau et l’écran offline est neutre.
    const estAdmin = url.pathname === ADMIN || url.pathname.startsWith(`${ADMIN}/`)
    e.respondWith(
      fetch(req)
        .then((rep) => {
          if (rep.ok && !estAdmin) {
            const copie = rep.clone()
            caches.open(PAGES).then((c) => c.put(req, copie))
          }
          return rep
        })
        .catch(() =>
          caches
            .match(estAdmin ? HORS_LIGNE : req)
            .then(
              (r) => r || caches.match(RACINE).then((racine) => racine || caches.match(HORS_LIGNE)),
            ),
        ),
    )
    return
  }

  if (/\/(assets|icones)\//.test(url.pathname) || url.pathname.endsWith('.webmanifest')) {
    e.respondWith(
      caches.match(req).then(
        (r) =>
          r ||
          fetch(req).then((rep) => {
            if (rep.ok) {
              const copie = rep.clone()
              caches.open(FICHIERS).then((c) => c.put(req, copie))
            }
            return rep
          }),
      ),
    )
  }
})
