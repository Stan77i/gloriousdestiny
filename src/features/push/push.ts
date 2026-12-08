import { CATEGORIES_MARKETING, type CategorieMarketing } from '@/domain/marketing'
import { estInstallee, estIphone } from '@/features/app/installation'
import { versErreurApp } from '@/lib/errors/versErreurApp'
import * as service from '@/services/push.service'
import { estNonInstalle } from '@/services/marketing.service'

/**
 * Parcours d'abonnement aux notifications Web Push (visiteuses et équipe).
 * Règles :
 * - l'autorisation du navigateur n'est demandée qu'après un geste volontaire (« Activer ») ;
 * - un refus du navigateur est respecté : on explique seulement comment changer d'avis ;
 * - iPhone : les notifications n'existent que dans l'application installée sur l'écran
 *   d'accueil (iOS 16.4 ou plus récent) ;
 * - l'abonnement est enregistré sur l'appareil (visiteuse) ou sur le compte (équipe), et peut
 *   être retiré au même endroit ; un abonnement perdu ou renouvelé est resynchronisé.
 */
export type Cible = 'public' | 'equipe'

export type EtatPush =
  | { etat: 'iphone-a-installer' }
  | { etat: 'non-supporte' }
  | { etat: 'indisponible' }
  | { etat: 'non-configure' }
  | { etat: 'refuse' }
  | { etat: 'inactif'; cle: string; expire: boolean }
  | { etat: 'actif'; cle: string; sujets: CategorieMarketing[] }

type Memoire = { endpoint: string; sujets?: CategorieMarketing[] }

/** Accès au navigateur et à la base, remplaçables dans les tests. */
export type Environnement = {
  iphoneNonInstalle: () => boolean
  supporte: () => boolean
  permission: () => NotificationPermission
  demanderPermission: () => Promise<NotificationPermission>
  enregistrement: () => Promise<Pick<ServiceWorkerRegistration, 'pushManager'> | null>
  lire: (cle: string) => string | null
  ecrire: (cle: string, valeur: string | null) => void
  cles: () => string[]
  service: typeof service
}

export const environnementNavigateur: Environnement = {
  iphoneNonInstalle: () => estIphone() && !estInstallee(),
  supporte: () =>
    typeof window !== 'undefined' &&
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window,
  permission: () => Notification.permission,
  demanderPermission: () => Notification.requestPermission(),
  enregistrement: async () => {
    // Pas de service worker en développement : on n'attend pas indéfiniment.
    const pret = navigator.serviceWorker.ready
    const delai = new Promise<null>((r) => {
      setTimeout(() => {
        r(null)
      }, 4000)
    })
    return Promise.race([pret, delai])
  },
  lire: (cle) => {
    try {
      return localStorage.getItem(cle)
    } catch {
      return null
    }
  },
  ecrire: (cle, valeur) => {
    try {
      if (valeur === null) localStorage.removeItem(cle)
      else localStorage.setItem(cle, valeur)
    } catch {
      /* stockage indisponible (navigation privée) */
    }
  },
  cles: () => {
    try {
      return Object.keys(localStorage)
    } catch {
      return []
    }
  },
  service,
}

const cleMemoire = (cible: Cible, userId?: string) =>
  cible === 'public' ? 'gd-push:public' : `gd-push:equipe:${userId ?? ''}`
export const CLE_NON_MERCI = 'gd-push:non-merci'

let synchronisationSilencieuse: Promise<boolean> | null = null

function lireMemoire(env: Environnement, cle: string): Memoire | null {
  try {
    const v = JSON.parse(env.lire(cle) ?? 'null') as Memoire | null
    return v && typeof v.endpoint === 'string' ? v : null
  } catch {
    return null
  }
}

/**
 * Certains navigateurs mobiles renvoient encore du base64 classique dans
 * PushSubscription.toJSON(). La base attend la variante URL-safe.
 */
function versBase64Url(valeur: string): string {
  return valeur.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '')
}

/** Clé publique VAPID (base64url) → octets attendus par pushManager.subscribe. */
export function octetsCle(base64url: string): Uint8Array<ArrayBuffer> {
  const b64 = (base64url + '='.repeat((4 - (base64url.length % 4)) % 4))
    .replace(/-/g, '+')
    .replace(/_/g, '/')
  const brut = atob(b64)
  const octets = new Uint8Array(new ArrayBuffer(brut.length))
  for (let i = 0; i < brut.length; i++) octets[i] = brut.charCodeAt(i)
  return octets
}

function versAbonnement(s: PushSubscription): service.AbonnementNavigateur {
  const j = s.toJSON()
  const p256dh = j.keys?.['p256dh']
  const auth = j.keys?.['auth']
  if (!j.endpoint || !p256dh || !auth) throw new Error('Abonnement du navigateur incomplet')
  return { endpoint: j.endpoint, p256dh: versBase64Url(p256dh), auth: versBase64Url(auth) }
}

function estAbonnementInvalide(erreur: unknown): boolean {
  const a = versErreurApp(erreur)
  return a.detail === 'Abonnement du navigateur invalide'
}

async function enregistrerSurServeur(
  env: Environnement,
  cible: Cible,
  a: service.AbonnementNavigateur,
  sujets: CategorieMarketing[],
) {
  if (cible === 'public') await env.service.abonnerPushPublic(a, sujets)
  else await env.service.enregistrerPushEquipe(a)
}

async function retirerSurServeur(env: Environnement, cible: Cible, endpoint: string) {
  if (cible === 'public') await env.service.desabonnerPushPublic(endpoint)
  else await env.service.revoquerPushEquipe(endpoint)
}

/**
 * État réel de cet appareil, en relisant le navigateur ET la base. Resynchronise au passage :
 * abonnement renouvelé par le navigateur (nouvelle adresse) ou perdu (désinstallation,
 * nettoyage, expiration côté service push).
 */
export async function lireEtat(
  cible: Cible,
  userId?: string,
  env: Environnement = environnementNavigateur,
): Promise<EtatPush> {
  if (env.iphoneNonInstalle()) return { etat: 'iphone-a-installer' }
  if (!env.supporte()) return { etat: 'non-supporte' }
  if (env.permission() === 'denied') return { etat: 'refuse' }
  let cle: string | null
  try {
    cle = await env.service.clePushPublique()
  } catch (e) {
    if (estNonInstalle(e)) return { etat: 'non-configure' }
    throw e
  }
  if (!cle) return { etat: 'non-configure' }
  const reg = await env.enregistrement()
  if (!reg) return { etat: 'indisponible' }

  const cleM = cleMemoire(cible, userId)
  const memoire = lireMemoire(env, cleM)
  const abonnement = await reg.pushManager.getSubscription()

  if (!abonnement || env.permission() !== 'granted') {
    if (memoire) {
      // Abonnement perdu : la base cesse de le compter tout de suite.
      await retirerSurServeur(env, cible, memoire.endpoint).catch(() => undefined)
      env.ecrire(cleM, null)
    }
    return { etat: 'inactif', cle, expire: memoire !== null }
  }

  const a = versAbonnement(abonnement)
  if (memoire && memoire.endpoint !== a.endpoint) {
    // Renouvelé par le navigateur : même consentement, nouvelle adresse.
    await enregistrerSurServeur(env, cible, a, memoire.sujets ?? [])
    await retirerSurServeur(env, cible, memoire.endpoint).catch(() => undefined)
    env.ecrire(cleM, JSON.stringify({ ...memoire, endpoint: a.endpoint }))
  }

  if (cible === 'public') {
    const sujets = await env.service.etatPushPublic(a.endpoint)
    if (sujets && sujets.length > 0) {
      env.ecrire(cleM, JSON.stringify({ endpoint: a.endpoint, sujets }))
      return { etat: 'actif', cle, sujets }
    }
  } else if (await env.service.etatPushEquipe(a.endpoint)) {
    env.ecrire(cleM, JSON.stringify({ endpoint: a.endpoint }))
    return { etat: 'actif', cle, sujets: [] }
  }
  // Révoqué côté base (désabonnement, 404/410) : à réactiver.
  if (memoire) env.ecrire(cleM, null)
  return { etat: 'inactif', cle, expire: memoire !== null }
}

/**
 * Geste « Activer » : DOIT être appelé directement depuis le toucher (iPhone l'exige).
 * La demande d'autorisation part en premier, avant tout autre traitement.
 */
export async function activer(
  cible: Cible,
  cle: string,
  sujets: CategorieMarketing[],
  userId?: string,
  env: Environnement = environnementNavigateur,
): Promise<EtatPush> {
  const permission = env.permission() === 'granted' ? 'granted' : await env.demanderPermission()
  if (permission === 'denied') return { etat: 'refuse' }
  if (permission !== 'granted') return { etat: 'inactif', cle, expire: false }
  const reg = await env.enregistrement()
  if (!reg) return { etat: 'indisponible' }

  const cleServeur = octetsCle(cle)
  let abonnement = await reg.pushManager.getSubscription()
  const memeCle =
    abonnement?.options.applicationServerKey &&
    new Uint8Array(abonnement.options.applicationServerKey).join() === cleServeur.join()
  if (abonnement && !memeCle) {
    // Clé du serveur changée : l'ancien abonnement ne peut plus rien recevoir.
    await abonnement.unsubscribe()
    abonnement = null
  }
  abonnement ??= await reg.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: cleServeur,
  })
  let a = versAbonnement(abonnement)
  try {
    await enregistrerSurServeur(env, cible, a, sujets)
  } catch (e) {
    // Safari et certains navigateurs peuvent conserver un abonnement ancien après un
    // renouvellement de clé VAPID. Le serveur le refuse alors. Recréer une seule fois
    // permet de récupérer l'appareil sans demander à la personne de vider Safari.
    if (!estAbonnementInvalide(e)) throw e
    await abonnement.unsubscribe()
    abonnement = await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: cleServeur,
    })
    a = versAbonnement(abonnement)
    await enregistrerSurServeur(env, cible, a, sujets)
  }
  env.ecrire(
    cleMemoire(cible, userId),
    JSON.stringify(
      cible === 'public' ? { endpoint: a.endpoint, sujets } : { endpoint: a.endpoint },
    ),
  )
  if (cible === 'public') env.ecrire(CLE_NON_MERCI, null)
  return { etat: 'actif', cle, sujets: cible === 'public' ? sujets : [] }
}

/**
 * Active le Push public sans afficher de nouvelle demande de permission.
 * Une permission déjà accordée est le seul cas où le navigateur autorise une activation
 * automatique. Le choix explicite « Désactiver » est respecté jusqu'à une réactivation manuelle.
 */
export function activerSiAutorise(env: Environnement = environnementNavigateur): Promise<boolean> {
  synchronisationSilencieuse ??= (async () => {
    if (env.iphoneNonInstalle() || !env.supporte() || env.permission() !== 'granted') return false
    if (env.lire(CLE_NON_MERCI) === '1') return false
    let cle: string | null
    try {
      cle = await env.service.clePushPublique()
    } catch (e) {
      if (estNonInstalle(e)) return false
      return false
    }
    if (!cle) return false
    const reg = await env.enregistrement()
    if (!reg) return false
    const memoire = lireMemoire(env, cleMemoire('public'))
    const sujets = memoire?.sujets?.length ? memoire.sujets : [...CATEGORIES_MARKETING]
    let abonnement = await reg.pushManager.getSubscription()
    const cleServeur = octetsCle(cle)
    const memeCle =
      abonnement?.options.applicationServerKey &&
      new Uint8Array(abonnement.options.applicationServerKey).join() === cleServeur.join()
    if (abonnement && !memeCle) {
      await abonnement.unsubscribe()
      abonnement = null
    }
    abonnement ??= await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: cleServeur,
    })
    const a = versAbonnement(abonnement)
    await enregistrerSurServeur(env, 'public', a, sujets)
    env.ecrire(cleMemoire('public'), JSON.stringify({ endpoint: a.endpoint, sujets }))
    return true
  })().catch(() => false)
  return synchronisationSilencieuse
}

/** Changer de catégories sans redemander l'autorisation (visiteuse déjà abonnée). */
export async function modifierSujets(
  cle: string,
  sujets: CategorieMarketing[],
  env: Environnement = environnementNavigateur,
): Promise<EtatPush> {
  const reg = await env.enregistrement()
  const abonnement = await reg?.pushManager.getSubscription()
  if (!abonnement) return { etat: 'inactif', cle, expire: true }
  const a = versAbonnement(abonnement)
  await env.service.abonnerPushPublic(a, sujets)
  env.ecrire(cleMemoire('public'), JSON.stringify({ endpoint: a.endpoint, sujets }))
  return { etat: 'actif', cle, sujets }
}

/**
 * Geste inverse « Désactiver » : retiré de la base d'abord (plus aucun envoi), puis du
 * navigateur si l'autre usage (visiteuse ou équipe) ne s'en sert pas sur cet appareil.
 */
export async function desactiver(
  cible: Cible,
  cle: string,
  userId?: string,
  env: Environnement = environnementNavigateur,
): Promise<EtatPush> {
  const reg = await env.enregistrement()
  const abonnement = await reg?.pushManager.getSubscription()
  const memoire = lireMemoire(env, cleMemoire(cible, userId))
  const endpoint = abonnement?.endpoint ?? memoire?.endpoint
  if (endpoint) await retirerSurServeur(env, cible, endpoint)
  env.ecrire(cleMemoire(cible, userId), null)
  if (cible === 'public') env.ecrire(CLE_NON_MERCI, '1')
  const autre =
    cible === 'public'
      ? env.cles().some((k) => k.startsWith('gd-push:equipe:'))
      : env.lire(cleMemoire('public')) !== null
  if (abonnement && !autre) await abonnement.unsubscribe()
  return { etat: 'inactif', cle, expire: false }
}
