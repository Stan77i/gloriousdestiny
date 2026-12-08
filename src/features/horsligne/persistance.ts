import type { QueryClient } from '@tanstack/react-query'
import { lireLecture, sauvegarderLecture } from './stockage'

const PREFIXE = 'query:'

function autorisee(cle: readonly unknown[]): boolean {
  const texte = typeof cle[0] === 'string' ? cle[0] : ''
  return ['catalogue', 'produits', 'stock', 'disponibilites', 'admin', 'rendez-vous'].some((p) =>
    texte.includes(p),
  )
}

function identifiant(cle: readonly unknown[]): string {
  return `${PREFIXE}${JSON.stringify(cle)}`
}

export async function restaurerCache(compteId: string, client: QueryClient): Promise<void> {
  const candidats = [
    ['catalogue'],
    ['produits'],
    ['stock'],
    ['disponibilites'],
    ['admin'],
    ['rendez-vous'],
  ]
  await Promise.all(
    candidats.map(async (cle) => {
      const entree = await lireLecture(compteId, identifiant(cle))
      if (entree) client.setQueryData(cle, entree.valeur)
    }),
  )
}

export function installerPersistanceCache(compteId: string, client: QueryClient): () => void {
  let attente: number | undefined
  const enregistrer = () => {
    if (attente !== undefined) window.clearTimeout(attente)
    attente = window.setTimeout(() => {
      for (const requete of client.getQueryCache().getAll()) {
        if (!autorisee(requete.queryKey) || requete.state.data === undefined) continue
        void sauvegarderLecture(compteId, identifiant(requete.queryKey), requete.state.data)
      }
    }, 300)
  }
  const retirer = client.getQueryCache().subscribe(enregistrer)
  enregistrer()
  return () => {
    retirer()
    if (attente !== undefined) window.clearTimeout(attente)
  }
}
