import CODE from '../../../public/sw-push.js?raw'

/**
 * Le vrai fichier public/sw-push.js, exécuté avec un faux service worker : réception, doublon,
 * ouverture de la bonne page, application déjà ouverte, renouvellement d'abonnement.
 */
const RACINE = 'https://gd.example/boutique/'

type Ecouteur = (e: unknown) => void
type Page = {
  url: string
  focused: boolean
  visibilityState: string
  postMessage: ReturnType<typeof vi.fn>
  focus: ReturnType<typeof vi.fn>
}

function page(url: string, focused = false): Page {
  return {
    url,
    focused,
    visibilityState: focused ? 'visible' : 'hidden',
    postMessage: vi.fn(),
    focus: vi.fn(),
  }
}

function faux(pages: Page[] = []) {
  const ecouteurs: Record<string, Ecouteur> = {}
  const memoire = new Map<string, Response>()
  const sw = {
    location: new URL(`${RACINE}sw.js?v=42`),
    addEventListener: (type: string, f: Ecouteur) => {
      ecouteurs[type] = f
    },
    registration: {
      showNotification: vi.fn(() => Promise.resolve()),
      pushManager: {
        subscribe: vi.fn(() => Promise.resolve({ endpoint: 'https://fcm.googleapis.com/n' })),
      },
    },
    clients: {
      matchAll: vi.fn(() => Promise.resolve(pages)),
      openWindow: vi.fn(() => Promise.resolve(null)),
    },
    caches: {
      open: vi.fn((nom: string) => {
        expect(nom).toBe('gd-42-push')
        return Promise.resolve({
          match: (k: string) => Promise.resolve(memoire.get(k)),
          put: (k: string, r: Response) => {
            memoire.set(k, r)
            return Promise.resolve()
          },
        })
      }),
    },
  }
  // Exécute le vrai fichier du service worker (script classique chargé par importScripts).
  // eslint-disable-next-line @typescript-eslint/no-implied-eval
  const executer = new Function('self', CODE) as (s: unknown) => void
  executer(sw)
  async function declencher(type: string, e: object) {
    let attente: Promise<unknown> = Promise.resolve()
    ecouteurs[type]?.({
      ...e,
      waitUntil: (p: Promise<unknown>) => {
        attente = p
      },
    })
    await attente
  }
  return { sw, declencher }
}

const CAMPAGNE = '00000000-0000-4000-8000-000000000001'
const message = (d: unknown) => ({ data: { json: () => d } })

describe('public/sw-push.js', () => {
  it('affiche titre, message, image et identité Glorious Destiny', async () => {
    const { sw, declencher } = faux()
    await declencher(
      'push',
      message({
        type: 'campagne',
        campagne: CAMPAGNE,
        titre: 'Nouvelles perruques',
        message: 'Arrivage au salon',
        url: `${RACINE}perruques`,
        image: 'https://projet.supabase.co/storage/v1/object/public/contenus/a.webp',
      }),
    )
    expect(sw.registration.showNotification).toHaveBeenCalledWith('Nouvelles perruques', {
      body: 'Arrivage au salon',
      icon: `${RACINE}icones/icone-192.png`,
      badge: `${RACINE}icones/badge-96.png`,
      tag: `gd-campagne-${CAMPAGNE}`,
      renotify: false,
      lang: 'fr',
      dir: 'ltr',
      timestamp: expect.any(Number) as number,
      data: { url: `${RACINE}perruques`, campagne: CAMPAGNE, categorie: null },
      image: 'https://projet.supabase.co/storage/v1/object/public/contenus/a.webp',
    })
  })

  it('affiche toujours une notification, même pour un message illisible', async () => {
    const { sw, declencher } = faux()
    await declencher('push', {
      data: {
        json: () => {
          throw new Error('pas du JSON')
        },
      },
    })
    expect(sw.registration.showNotification).toHaveBeenCalledWith(
      'Glorious Destiny',
      expect.objectContaining({
        body: 'Vous avez un nouveau message.',
        data: expect.objectContaining({ url: RACINE }) as object,
      }),
    )
  })

  it('refuse une destination hors du site et une image non sécurisée', async () => {
    const { sw, declencher } = faux()
    await declencher(
      'push',
      message({
        campagne: CAMPAGNE,
        titre: 'T',
        message: 'M',
        url: 'https://attaque.example/',
        image: 'http://x/y.png',
      }),
    )
    const options = (
      sw.registration.showNotification.mock.calls[0] as unknown as [
        string,
        { data: { url: string }; image?: string },
      ]
    )[1]
    expect(options.data.url).toBe(RACINE)
    expect(options.image).toBeUndefined()
  })

  it('ne fait sonner une même campagne qu’une fois', async () => {
    const { sw, declencher } = faux()
    const d = message({ campagne: CAMPAGNE, titre: 'T', message: 'M', url: RACINE })
    await declencher('push', d)
    await declencher('push', d)
    const appels = sw.registration.showNotification.mock.calls as unknown as [
      string,
      { silent?: boolean; tag: string },
    ][]
    expect(appels).toHaveLength(2)
    expect(appels[0]?.[1].silent).toBeUndefined()
    expect(appels[1]?.[1].silent).toBe(true)
    expect(appels[1]?.[1].tag).toBe(appels[0]?.[1].tag)
  })

  it('prévient l’application ouverte de la réception', async () => {
    const ouverte = page(`${RACINE}catalogue`, true)
    const { declencher } = faux([ouverte, page('https://autre.example/')])
    await declencher(
      'push',
      message({ campagne: CAMPAGNE, titre: 'T', message: 'M', url: `${RACINE}cils` }),
    )
    expect(ouverte.postMessage).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'GD_PUSH_RECU', url: `${RACINE}cils`, campagne: CAMPAGNE }),
    )
  })

  it('au toucher, application fermée : ouvre la bonne page', async () => {
    const { sw, declencher } = faux()
    const close = vi.fn()
    await declencher('notificationclick', {
      notification: { close, data: { url: `${RACINE}perruques` } },
    })
    expect(close).toHaveBeenCalled()
    expect(sw.clients.openWindow).toHaveBeenCalledWith(`${RACINE}perruques`)
  })

  it('au toucher, application ouverte : elle change de page elle-même', async () => {
    const ouverte = page(`${RACINE}catalogue`, true)
    const { sw, declencher } = faux([ouverte])
    await declencher('notificationclick', {
      notification: { close: vi.fn(), data: { url: `${RACINE}perruques` } },
    })
    expect(ouverte.postMessage).toHaveBeenCalledWith({
      type: 'GD_OUVRIR',
      url: `${RACINE}perruques`,
    })
    expect(ouverte.focus).toHaveBeenCalled()
    expect(sw.clients.openWindow).not.toHaveBeenCalled()
  })

  it('au toucher, page déjà affichée : simple mise au premier plan', async () => {
    const meme = page(`${RACINE}perruques`)
    const { declencher } = faux([page(`${RACINE}catalogue`, true), meme])
    await declencher('notificationclick', {
      notification: { close: vi.fn(), data: { url: `${RACINE}perruques` } },
    })
    expect(meme.focus).toHaveBeenCalled()
    expect(meme.postMessage).not.toHaveBeenCalled()
  })

  it('renouvellement d’abonnement : réabonne avec la même clé et prévient l’application', async () => {
    const ouverte = page(RACINE, true)
    const { sw, declencher } = faux([ouverte])
    const cle = new Uint8Array([1, 2, 3])
    await declencher('pushsubscriptionchange', {
      oldSubscription: { options: { applicationServerKey: cle } },
    })
    expect(sw.registration.pushManager.subscribe).toHaveBeenCalledWith({
      userVisibleOnly: true,
      applicationServerKey: cle,
    })
    expect(ouverte.postMessage).toHaveBeenCalledWith({ type: 'GD_ABONNEMENT_CHANGE' })
  })
})
