/* Glorious Destiny : réception des notifications Web Push.
 * Chargé par sw.js (importScripts) : fichier séparé pour ne pas mêler la réception des
 * notifications au cache et aux mises à jour de l'application (lot 2.2).
 *
 * - push : affiche TOUJOURS une notification (exigence des navigateurs, Safari en tête : un
 *   message reçu sans notification fait perdre l'abonnement). Nom, icône et badge de la marque ;
 *   titre, message, image facultative. Une même campagne ne sonne qu'une fois (même étiquette,
 *   et une seconde réception est silencieuse). Les pages ouvertes sont prévenues.
 * - notificationclick : ouvre la bonne page de CE site (jamais un autre domaine). Application
 *   déjà ouverte : elle change de page elle-même, sans rechargement ; sinon nouvelle fenêtre.
 * - pushsubscriptionchange : le navigateur a renouvelé l'abonnement ; on se réabonne avec la
 *   même clé et l'application met l'adresse à jour à sa prochaine ouverture.
 * Aucune clé secrète ici : seul le serveur signe les messages (clé VAPID privée). */
;(function (sw) {
  var RACINE = new URL('./', sw.location).href
  var ORIGINE = new URL(RACINE).origin
  var NOM = 'Glorious Destiny'
  var ICONE = RACINE + 'icones/icone-192.png'
  var BADGE = RACINE + 'icones/badge-96.png'
  // Préfixe de version de sw.js : la mémoire des campagnes reçues survit au nettoyage des caches.
  var MEMOIRE = 'gd-' + (new URL(sw.location.href).searchParams.get('v') || '1') + '-push'

  function texte(v, max) {
    return typeof v === 'string' ? v.trim().slice(0, max) : ''
  }

  /** Une page de ce site (dans la portée de l'application), sinon l'accueil. */
  function destination(url) {
    try {
      var u = new URL(typeof url === 'string' ? url : '', RACINE)
      if (u.origin === ORIGINE && u.href.indexOf(RACINE) === 0) return u.href
    } catch (e) {
      /* adresse illisible : accueil */
    }
    return RACINE
  }

  function lire(event) {
    try {
      var d = event.data ? event.data.json() : null
      return d && typeof d === 'object' ? d : null
    } catch (e) {
      return null
    }
  }

  /** Notification à afficher pour un message reçu (message vide ou illisible : générique). */
  function composer(d) {
    d = d || {}
    var campagne =
      typeof d.campagne === 'string' && /^[0-9a-f-]{36}$/.test(d.campagne) ? d.campagne : null
    var image = typeof d.image === 'string' && /^https:\/\//.test(d.image) ? d.image : null
    var options = {
      body: texte(d.message, 240) || 'Vous avez un nouveau message.',
      icon: ICONE,
      badge: BADGE,
      tag: campagne ? 'gd-campagne-' + campagne : texte(d.tag, 64) || 'gd-message',
      renotify: false,
      lang: 'fr',
      dir: 'ltr',
      timestamp: Date.now(),
      data: {
        url: destination(d.url),
        campagne: campagne,
        categorie: texte(d.categorie, 32) || null,
      },
    }
    if (image) options.image = image
    return { titre: texte(d.titre, 80) || NOM, options: options }
  }

  /** Vrai si cette campagne a déjà été reçue par cet appareil (renvoi après coupure réseau). */
  function dejaRecue(campagne) {
    if (!campagne || !sw.caches) return Promise.resolve(false)
    var cle = RACINE + '__gd-push/' + campagne
    return sw.caches
      .open(MEMOIRE)
      .then(function (c) {
        return c.match(cle).then(function (r) {
          if (r) return true
          return c.put(cle, new Response('1')).then(function () {
            return false
          })
        })
      })
      .catch(function () {
        return false
      })
  }

  function pages() {
    return sw.clients
      .matchAll({ type: 'window', includeUncontrolled: true })
      .then(function (liste) {
        return liste.filter(function (p) {
          return p.url.indexOf(RACINE) === 0
        })
      })
  }

  sw.addEventListener('push', function (event) {
    var n = composer(lire(event))
    event.waitUntil(
      dejaRecue(n.options.data.campagne)
        .then(function (deja) {
          // Doublon : même étiquette (remplace la précédente) et sans son ni vibration.
          if (deja) n.options.silent = true
          return sw.registration.showNotification(n.titre, n.options)
        })
        .then(pages)
        .then(function (liste) {
          liste.forEach(function (p) {
            p.postMessage({
              type: 'GD_PUSH_RECU',
              titre: n.titre,
              message: n.options.body,
              url: n.options.data.url,
              campagne: n.options.data.campagne,
            })
          })
        }),
    )
  })

  /** Ouvre une page du site : déjà affichée → premier plan ; application ouverte → elle change
   * de page elle-même ; sinon nouvelle fenêtre. */
  function ouvrir(url) {
    url = destination(url)
    return pages().then(function (liste) {
      var exacte = liste.find(function (p) {
        return p.url === url
      })
      if (exacte) return exacte.focus()
      var page =
        liste.find(function (p) {
          return p.focused || p.visibilityState === 'visible'
        }) || liste[0]
      if (page) {
        page.postMessage({ type: 'GD_OUVRIR', url: url })
        return page.focus()
      }
      return sw.clients.openWindow(url)
    })
  }

  sw.addEventListener('notificationclick', function (event) {
    event.notification.close()
    event.waitUntil(ouvrir(event.notification.data && event.notification.data.url))
  })

  sw.addEventListener('pushsubscriptionchange', function (event) {
    var ancien = event.oldSubscription || null
    var cle = ancien && ancien.options ? ancien.options.applicationServerKey : null
    var nouveau = event.newSubscription
      ? Promise.resolve(event.newSubscription)
      : cle
        ? sw.registration.pushManager
            .subscribe({ userVisibleOnly: true, applicationServerKey: cle })
            .catch(function () {
              return null
            })
        : Promise.resolve(null)
    event.waitUntil(
      nouveau.then(function () {
        return pages().then(function (liste) {
          liste.forEach(function (p) {
            p.postMessage({ type: 'GD_ABONNEMENT_CHANGE' })
          })
        })
      }),
    )
  })

  // Exposé pour les tests uniquement (aucun effet dans le navigateur).
  sw.__gdPush = { composer: composer, destination: destination, ouvrir: ouvrir }
})(self)
