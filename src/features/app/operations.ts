import { useEffect, useSyncExternalStore } from 'react'

/**
 * Indicateur global « opération en cours » (lot 2.2).
 *
 * Une nouvelle version de l'application ne doit jamais recharger la page pendant qu'une personne
 * saisit ou enregistre quelque chose. Ce registre répond à une seule question :
 * « recharger maintenant ferait-il perdre quelque chose ? ». Trois sources :
 *   1. les opérations déclarées par le code (`debuterOperation`, `useOperation`) : vente en cours…
 *   2. des sources branchées au démarrage (`ajouterSource`) : enregistrements TanStack Query
 *      en cours, champs remplis par l'utilisatrice (voir saisies.ts) ;
 *   3. rien d'autre : en cas de doute, une source répond « oui » (on ne recharge pas).
 */

type Source = () => boolean

let compteur = 0
const sources = new Set<Source>()
const abonnes = new Set<() => void>()

/** Prévient les abonnés qu'une source a peut-être changé (fin d'enregistrement, saisie…). */
export function signalerChangementOperations(): void {
  abonnes.forEach((f) => {
    f()
  })
}

/** Déclare une opération ; la fonction renvoyée la termine (un second appel est sans effet). */
export function debuterOperation(): () => void {
  compteur += 1
  signalerChangementOperations()
  let terminee = false
  return () => {
    if (terminee) return
    terminee = true
    compteur -= 1
    signalerChangementOperations()
  }
}

/** Branche une source interrogée à chaque décision ; la fonction renvoyée la débranche. */
export function ajouterSource(source: Source): () => void {
  sources.add(source)
  signalerChangementOperations()
  return () => {
    sources.delete(source)
    signalerChangementOperations()
  }
}

/** Vrai si recharger maintenant risquerait de faire perdre une saisie ou un enregistrement. */
export function operationEnCours(): boolean {
  if (compteur > 0) return true
  for (const source of sources) {
    try {
      if (source()) return true
    } catch {
      // Source illisible : prudence, on considère qu'une opération est en cours.
      return true
    }
  }
  return false
}

export function abonnerOperations(f: () => void): () => void {
  abonnes.add(f)
  return () => {
    abonnes.delete(f)
  }
}

/** Déclare une opération tant que `actif` est vrai (ex. panier de caisse non vide). */
export function useOperation(actif: boolean): void {
  useEffect(() => {
    if (!actif) return
    return debuterOperation()
  }, [actif])
}

/** État courant, pour l'affichage (bandeau de mise à jour). */
export function useOperationEnCours(): boolean {
  return useSyncExternalStore(abonnerOperations, operationEnCours, () => false)
}

/** Réservé aux tests : remet le registre à zéro. */
export function reinitialiserOperations(): void {
  compteur = 0
  sources.clear()
  abonnes.clear()
}
