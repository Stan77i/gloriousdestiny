import type { EtatVisite, IssueVisite, Progression } from './types'

/**
 * Progression des visites, mémorisée sur l'appareil et par personne (identifiant du compte) :
 * deux membres de l'équipe sur la même tablette ont chacune leur propre parcours.
 * Rien n'est envoyé au serveur ; si le stockage est indisponible, la visite reste proposée.
 */
const PREFIXE = 'gd-visites:'
const EVENEMENT = 'gd-visites'

function cle(userId: string) {
  return `${PREFIXE}${userId}`
}

function valide(v: unknown): v is EtatVisite {
  if (typeof v !== 'object' || v === null) return false
  const e = v as Record<string, unknown>
  return (
    (e['issue'] === 'terminee' || e['issue'] === 'passee') &&
    typeof e['version'] === 'number' &&
    typeof e['le'] === 'string'
  )
}

/** Lit la chaîne mémorisée ; toute entrée abîmée est ignorée. */
export function analyserProgression(brut: string | null): Progression {
  try {
    if (!brut) return {}
    const objet: unknown = JSON.parse(brut)
    if (typeof objet !== 'object' || objet === null) return {}
    return Object.fromEntries(Object.entries(objet).filter(([, v]) => valide(v)))
  } catch {
    return {}
  }
}

export function lireProgression(userId: string): Progression {
  try {
    return analyserProgression(localStorage.getItem(cle(userId)))
  } catch {
    return {}
  }
}

function ecrire(userId: string, p: Progression) {
  try {
    localStorage.setItem(cle(userId), JSON.stringify(p))
    window.dispatchEvent(new Event(EVENEMENT))
  } catch {
    // stockage indisponible : rien à faire
  }
}

export function noterVisite(
  userId: string,
  visiteId: string,
  version: number,
  issue: IssueVisite,
  maintenant = new Date(),
) {
  ecrire(userId, {
    ...lireProgression(userId),
    [visiteId]: { issue, version, le: maintenant.toISOString() },
  })
}

/** Geste inverse : la visite redevient « jamais vue » et sera reproposée. */
export function oublierVisite(userId: string, visiteId: string) {
  const p = lireProgression(userId)
  if (!(visiteId in p)) return
  ecrire(userId, Object.fromEntries(Object.entries(p).filter(([id]) => id !== visiteId)))
}

/** Instantané brut (chaîne) pour useSyncExternalStore : stable tant que rien ne change. */
export function instantaneProgression(userId: string): string {
  try {
    return localStorage.getItem(cle(userId)) ?? ''
  } catch {
    return ''
  }
}

export function abonnerProgression(rappel: () => void) {
  window.addEventListener(EVENEMENT, rappel)
  window.addEventListener('storage', rappel)
  return () => {
    window.removeEventListener(EVENEMENT, rappel)
    window.removeEventListener('storage', rappel)
  }
}
