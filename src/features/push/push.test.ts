import { ErreurApp } from '@/lib/errors/ErreurApp'
import { MODULE_NON_INSTALLE } from '@/services/marketing.service'
import type * as Service from '@/services/push.service'
import {
  activer,
  activerSiAutorise,
  desactiver,
  lireEtat,
  modifierSujets,
  octetsCle,
  type Environnement,
} from './push'

const CLE =
  'BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFgDzkrxZJjSgSnfckjBJuBkr3qBUYIHBQFLXYp5Nksh8U'
const ADRESSE = 'https://fcm.googleapis.com/fcm/send/appareil-1'

function abonnement(endpoint = ADRESSE, cle = octetsCle(CLE)) {
  return {
    endpoint,
    options: { applicationServerKey: cle.buffer },
    toJSON: () => ({ endpoint, keys: { p256dh: 'p'.repeat(87), auth: 'a'.repeat(22) } }),
    unsubscribe: vi.fn(() => Promise.resolve(true)),
  }
}

function env(partiel: Partial<Environnement> = {}, etat: { abonnement?: unknown } = {}) {
  const stock = new Map<string, string>()
  let courant: unknown = etat.abonnement ?? null
  const service = {
    clePushPublique: vi.fn(() => Promise.resolve(CLE as string | null)),
    abonnerPushPublic: vi.fn(() => Promise.resolve()),
    desabonnerPushPublic: vi.fn(() => Promise.resolve()),
    etatPushPublic: vi.fn(() => Promise.resolve(null as string[] | null)),
    enregistrerPushEquipe: vi.fn(() => Promise.resolve()),
    revoquerPushEquipe: vi.fn(() => Promise.resolve()),
    etatPushEquipe: vi.fn(() => Promise.resolve(false)),
  }
  const pushManager = {
    getSubscription: vi.fn(() => Promise.resolve(courant)),
    subscribe: vi.fn(() => {
      courant = abonnement()
      return Promise.resolve(courant)
    }),
  }
  const e: Environnement = {
    iphoneNonInstalle: () => false,
    supporte: () => true,
    permission: () => 'granted',
    demanderPermission: vi.fn(() => Promise.resolve('granted' as NotificationPermission)),
    enregistrement: () => Promise.resolve({ pushManager } as unknown as ServiceWorkerRegistration),
    lire: (k) => stock.get(k) ?? null,
    ecrire: (k, v) => {
      if (v === null) stock.delete(k)
      else stock.set(k, v)
    },
    cles: () => [...stock.keys()],
    service: service as unknown as typeof Service,
    ...partiel,
  }
  return { e, service, pushManager, stock }
}

describe('lireEtat', () => {
  it('iPhone hors application installée : on explique l’installation', async () => {
    const { e } = env({ iphoneNonInstalle: () => true })
    expect(await lireEtat('public', undefined, e)).toEqual({ etat: 'iphone-a-installer' })
  })

  it('refus du navigateur : respecté, rien n’est redemandé', async () => {
    const { e, service } = env({ permission: () => 'denied' })
    expect(await lireEtat('public', undefined, e)).toEqual({ etat: 'refuse' })
    expect(service.clePushPublique).not.toHaveBeenCalled()
  })

  it('module non installé ou serveur jamais passé : non proposé', async () => {
    const { e, service } = env()
    service.clePushPublique.mockRejectedValueOnce(new ErreurApp('introuvable', MODULE_NON_INSTALLE))
    expect(await lireEtat('public', undefined, e)).toEqual({ etat: 'non-configure' })
    service.clePushPublique.mockResolvedValueOnce(null)
    expect(await lireEtat('public', undefined, e)).toEqual({ etat: 'non-configure' })
  })

  it('abonnement actif : catégories relues dans la base', async () => {
    const { e, service } = env({}, { abonnement: abonnement() })
    service.etatPushPublic.mockResolvedValue(['nouveautes'])
    expect(await lireEtat('public', undefined, e)).toEqual({
      etat: 'actif',
      cle: CLE,
      sujets: ['nouveautes'],
    })
  })

  it('abonnement perdu par le navigateur : retiré de la base, à réactiver', async () => {
    const { e, service, stock } = env()
    stock.set('gd-push:public', JSON.stringify({ endpoint: ADRESSE, sujets: ['offres'] }))
    expect(await lireEtat('public', undefined, e)).toEqual({
      etat: 'inactif',
      cle: CLE,
      expire: true,
    })
    expect(service.desabonnerPushPublic).toHaveBeenCalledWith(ADRESSE)
    expect(stock.has('gd-push:public')).toBe(false)
  })

  it('expiré côté service push (410) : signalé comme expiré', async () => {
    const { e, stock } = env({}, { abonnement: abonnement() })
    stock.set('gd-push:public', JSON.stringify({ endpoint: ADRESSE, sujets: ['offres'] }))
    expect(await lireEtat('public', undefined, e)).toEqual({
      etat: 'inactif',
      cle: CLE,
      expire: true,
    })
  })

  it('abonnement renouvelé par le navigateur : nouvelle adresse enregistrée, ancienne retirée', async () => {
    const nouvelle = 'https://fcm.googleapis.com/fcm/send/appareil-2'
    const { e, service, stock } = env({}, { abonnement: abonnement(nouvelle) })
    stock.set('gd-push:public', JSON.stringify({ endpoint: ADRESSE, sujets: ['offres'] }))
    service.etatPushPublic.mockResolvedValue(['offres'])
    expect(await lireEtat('public', undefined, e)).toMatchObject({
      etat: 'actif',
      sujets: ['offres'],
    })
    expect(service.abonnerPushPublic).toHaveBeenCalledWith(
      expect.objectContaining({ endpoint: nouvelle }),
      ['offres'],
    )
    expect(service.desabonnerPushPublic).toHaveBeenCalledWith(ADRESSE)
  })
})

describe('activer, modifier, désactiver', () => {
  it('active silencieusement avec une permission déjà accordée, sans redemander', async () => {
    const { e, service, pushManager, stock } = env()
    await expect(activerSiAutorise(e)).resolves.toBe(true)
    expect(e.demanderPermission).not.toHaveBeenCalled()
    expect(pushManager.subscribe).toHaveBeenCalled()
    expect(service.abonnerPushPublic).toHaveBeenCalledWith(
      expect.anything(),
      expect.arrayContaining(['actualites', 'conseils', 'nouveautes', 'offres']),
    )
    expect(stock.has('gd-push:public')).toBe(true)
  })

  it('demande l’autorisation en premier, puis abonne avec la clé du serveur et les catégories', async () => {
    const { e, service, pushManager } = env({ permission: () => 'default' })
    const r = await activer('public', CLE, ['nouveautes', 'conseils'], undefined, e)
    expect(e.demanderPermission).toHaveBeenCalled()
    expect(pushManager.subscribe).toHaveBeenCalledWith({
      userVisibleOnly: true,
      applicationServerKey: octetsCle(CLE),
    })
    expect(service.abonnerPushPublic).toHaveBeenCalledWith(
      { endpoint: ADRESSE, p256dh: 'p'.repeat(87), auth: 'a'.repeat(22) },
      ['nouveautes', 'conseils'],
    )
    expect(r).toEqual({ etat: 'actif', cle: CLE, sujets: ['nouveautes', 'conseils'] })
  })

  it('refus dans la fenêtre du navigateur : aucun abonnement', async () => {
    const { e, service, pushManager } = env({
      permission: () => 'default',
      demanderPermission: () => Promise.resolve('denied'),
    })
    expect(await activer('public', CLE, ['offres'], undefined, e)).toEqual({ etat: 'refuse' })
    expect(pushManager.subscribe).not.toHaveBeenCalled()
    expect(service.abonnerPushPublic).not.toHaveBeenCalled()
  })

  it('fenêtre fermée sans répondre : rien, on pourra redemander', async () => {
    const { e, pushManager } = env({
      permission: () => 'default',
      demanderPermission: () => Promise.resolve('default'),
    })
    expect(await activer('public', CLE, ['offres'], undefined, e)).toEqual({
      etat: 'inactif',
      cle: CLE,
      expire: false,
    })
    expect(pushManager.subscribe).not.toHaveBeenCalled()
  })

  it('clé du serveur changée : l’ancien abonnement est remplacé', async () => {
    const ancien = abonnement(ADRESSE, new Uint8Array([9, 9, 9]))
    const { e, pushManager } = env({}, { abonnement: ancien })
    await activer('public', CLE, ['offres'], undefined, e)
    expect(ancien.unsubscribe).toHaveBeenCalled()
    expect(pushManager.subscribe).toHaveBeenCalled()
  })

  it('recrée une fois un abonnement existant rejeté comme invalide par le serveur', async () => {
    const ancien = abonnement()
    const { e, service, pushManager } = env({}, { abonnement: ancien })
    service.abonnerPushPublic.mockRejectedValueOnce(
      new ErreurApp('validation', 'Abonnement du navigateur invalide'),
    )

    await expect(activer('public', CLE, ['offres'], undefined, e)).resolves.toMatchObject({
      etat: 'actif',
    })
    expect(ancien.unsubscribe).toHaveBeenCalledTimes(1)
    expect(pushManager.subscribe).toHaveBeenCalledTimes(1)
    expect(service.abonnerPushPublic).toHaveBeenCalledTimes(2)
  })

  it('équipe : abonnement rattaché au compte', async () => {
    const { e, service, stock } = env()
    expect(await activer('equipe', CLE, [], 'u1', e)).toEqual({
      etat: 'actif',
      cle: CLE,
      sujets: [],
    })
    expect(service.enregistrerPushEquipe).toHaveBeenCalled()
    expect(service.abonnerPushPublic).not.toHaveBeenCalled()
    expect(stock.has('gd-push:equipe:u1')).toBe(true)
  })

  it('changer de catégories sans redemander l’autorisation', async () => {
    const { e, service } = env({}, { abonnement: abonnement() })
    expect(await modifierSujets(CLE, ['actualites'], e)).toEqual({
      etat: 'actif',
      cle: CLE,
      sujets: ['actualites'],
    })
    expect(e.demanderPermission).not.toHaveBeenCalled()
    expect(service.abonnerPushPublic).toHaveBeenCalledWith(expect.anything(), ['actualites'])
  })

  it('désactiver : retiré de la base, puis du navigateur', async () => {
    const ab = abonnement()
    const { e, service } = env({}, { abonnement: ab })
    expect(await desactiver('public', CLE, undefined, e)).toEqual({
      etat: 'inactif',
      cle: CLE,
      expire: false,
    })
    expect(service.desabonnerPushPublic).toHaveBeenCalledWith(ADRESSE)
    expect(ab.unsubscribe).toHaveBeenCalled()
  })

  it('désactiver côté visiteuse garde l’abonnement du navigateur utilisé par l’équipe', async () => {
    const ab = abonnement()
    const { e, stock } = env({}, { abonnement: ab })
    stock.set('gd-push:equipe:u1', JSON.stringify({ endpoint: ADRESSE }))
    await desactiver('public', CLE, undefined, e)
    expect(ab.unsubscribe).not.toHaveBeenCalled()
  })
})

describe('octetsCle', () => {
  it('décode une clé VAPID publique (65 octets, point non compressé)', () => {
    const o = octetsCle(CLE)
    expect(o).toHaveLength(65)
    expect(o[0]).toBe(4)
  })
})
