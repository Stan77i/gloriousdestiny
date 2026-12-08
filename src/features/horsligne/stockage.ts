export type StatutOperation = 'en_attente' | 'en_cours' | 'confirmee' | 'refusee' | 'a_reessayer'

export type OperationHorsLigne = {
  id: string
  compteId: string
  type: string
  charge: Record<string, unknown>
  creeLe: string
  tentatives: number
  statut: StatutOperation
  resultat?: unknown
  erreur?: string
}

type EntreeCache = {
  cle: string
  compteId: string
  valeur: unknown
  actualiseLe: string
}

export type LecturePersistante = {
  cle: string
  valeur: unknown
  actualiseLe: string
}

type BaseLocale = {
  cache: EntreeCache
  operations: OperationHorsLigne
}

const NOM_BASE = 'gd-cache'
const VERSION = 1
export const DUREE_CACHE_MS = 24 * 60 * 60 * 1000
let memoire = new Map<string, BaseLocale[keyof BaseLocale]>()

function cleMemoire(store: keyof BaseLocale, cle: string): string {
  return `${store}:${cle}`
}

function ouvrir(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null)
  return new Promise<IDBDatabase | null>((resolve, reject) => {
    const requete = indexedDB.open(NOM_BASE, VERSION)
    requete.onupgradeneeded = () => {
      const db = requete.result
      if (!db.objectStoreNames.contains('cache')) db.createObjectStore('cache', { keyPath: 'cle' })
      if (!db.objectStoreNames.contains('operations'))
        db.createObjectStore('operations', { keyPath: 'id' })
    }
    requete.onsuccess = () => {
      resolve(requete.result)
    }
    requete.onerror = () => {
      reject(requete.error ?? new Error('IndexedDB indisponible'))
    }
  }).catch(() => null)
}

async function lire<T extends keyof BaseLocale>(
  store: T,
  cle: string,
): Promise<BaseLocale[T] | undefined> {
  const db = await ouvrir()
  if (!db) return memoire.get(cleMemoire(store, cle)) as BaseLocale[T] | undefined
  return new Promise((resolve) => {
    const requete = db.transaction(store, 'readonly').objectStore(store).get(cle)
    requete.onsuccess = () => {
      resolve(requete.result as BaseLocale[T] | undefined)
    }
    requete.onerror = () => {
      resolve(undefined)
    }
  })
}

async function ecrire<T extends keyof BaseLocale>(store: T, valeur: BaseLocale[T]): Promise<void> {
  const cle = store === 'cache' ? (valeur as EntreeCache).cle : (valeur as OperationHorsLigne).id
  const db = await ouvrir()
  if (!db) {
    memoire.set(cleMemoire(store, cle), valeur)
    return
  }
  await new Promise<void>((resolve) => {
    const requete = db.transaction(store, 'readwrite').objectStore(store).put(valeur)
    requete.onsuccess = () => {
      resolve()
    }
    requete.onerror = () => {
      resolve()
    }
  })
}

async function supprimer(store: keyof BaseLocale, cle: string): Promise<void> {
  const db = await ouvrir()
  if (!db) {
    memoire.delete(cleMemoire(store, cle))
    return
  }
  await new Promise<void>((resolve) => {
    const requete = db.transaction(store, 'readwrite').objectStore(store).delete(cle)
    requete.onsuccess = () => {
      resolve()
    }
    requete.onerror = () => {
      resolve()
    }
  })
}

async function toutes(store: keyof BaseLocale): Promise<Array<EntreeCache | OperationHorsLigne>> {
  const db = await ouvrir()
  if (!db) {
    return [...memoire.entries()]
      .filter(([cle]) => cle.startsWith(`${store}:`))
      .map(([, valeur]) => valeur)
  }
  return new Promise((resolve) => {
    const requete = db.transaction(store, 'readonly').objectStore(store).getAll()
    requete.onsuccess = () => {
      resolve(requete.result as Array<EntreeCache | OperationHorsLigne>)
    }
    requete.onerror = () => {
      resolve([])
    }
  })
}

export async function sauvegarderLecture(
  compteId: string,
  cle: string,
  valeur: unknown,
): Promise<void> {
  await ecrire('cache', {
    cle: `${compteId}:${cle}`,
    compteId,
    valeur,
    actualiseLe: new Date().toISOString(),
  })
}

export async function lireLecture(
  compteId: string,
  cle: string,
): Promise<{ valeur: unknown; actualiseLe: string } | undefined> {
  const entree = await lire('cache', `${compteId}:${cle}`)
  if (entree && Date.now() - new Date(entree.actualiseLe).getTime() > DUREE_CACHE_MS) {
    await supprimer('cache', entree.cle)
    return undefined
  }
  return entree ? { valeur: entree.valeur, actualiseLe: entree.actualiseLe } : undefined
}

export async function listerLectures(compteId: string): Promise<LecturePersistante[]> {
  const entrees = ((await toutes('cache')) as EntreeCache[]).filter(
    (entree) => entree.compteId === compteId,
  )
  const valides: LecturePersistante[] = []
  for (const entree of entrees) {
    if (Date.now() - new Date(entree.actualiseLe).getTime() > DUREE_CACHE_MS) {
      await supprimer('cache', entree.cle)
      continue
    }
    valides.push({
      cle: entree.cle.slice(`${compteId}:`.length),
      valeur: entree.valeur,
      actualiseLe: entree.actualiseLe,
    })
  }
  return valides
}

export async function ajouterOperation(operation: OperationHorsLigne): Promise<void> {
  await ecrire('operations', operation)
}

export async function listerOperations(compteId: string): Promise<OperationHorsLigne[]> {
  return ((await toutes('operations')) as OperationHorsLigne[])
    .filter((operation) => operation.compteId === compteId)
    .sort((a, b) => a.creeLe.localeCompare(b.creeLe))
}

export async function modifierOperation(operation: OperationHorsLigne): Promise<void> {
  await ecrire('operations', operation)
}

/** Efface les lectures persistées sans perdre les opérations qui attendent encore le serveur. */
export async function viderCacheCompte(compteId: string): Promise<void> {
  const cache = (await toutes('cache')) as EntreeCache[]
  await Promise.all(
    cache.filter((e) => e.compteId === compteId).map((e) => supprimer('cache', e.cle)),
  )
}

/** Efface volontairement toutes les données locales d’un compte, y compris ses opérations. */
export async function viderCompte(compteId: string): Promise<void> {
  const operations = (await toutes('operations')) as OperationHorsLigne[]
  await Promise.all([
    viderCacheCompte(compteId),
    ...operations.filter((e) => e.compteId === compteId).map((e) => supprimer('operations', e.id)),
  ])
}

export function reinitialiserStockageMemoire(): void {
  memoire = new Map()
}
