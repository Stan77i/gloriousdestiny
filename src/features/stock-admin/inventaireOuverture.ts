import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  articlesACompter,
  chargerInventaire,
  cloturerInventaire,
  ouvrirInventaire,
  rouvrirInventaire,
  saisirInventaire,
  type SaisieInventaire,
} from '@/services/inventaireOuverture.service'

const CLE = ['admin', 'inventaire-ouverture'] as const

/** Articles encore à compter (tous les rôles du personnel) : bloqués sur l'écran Stock habituel. */
export function useArticlesACompter() {
  return useQuery({
    queryKey: [...CLE, 'a-compter'],
    queryFn: articlesACompter,
    refetchInterval: 20_000,
    select: (ids) => new Set(ids),
  })
}

export function useInventaireOuverture() {
  return useQuery({ queryKey: CLE, queryFn: chargerInventaire, refetchInterval: 30_000 })
}

/** Après chaque écriture : stock, catalogue public et disponibilités sont relus (comme l'écran Stock). */
function useInvalider() {
  const client = useQueryClient()
  return () =>
    Promise.all([
      client.invalidateQueries({ queryKey: ['admin'] }),
      client.invalidateQueries({ queryKey: ['disponibilites'] }),
      client.invalidateQueries({ queryKey: ['produits'] }),
      client.invalidateQueries({ queryKey: ['produit'] }),
      client.invalidateQueries({ queryKey: ['inventaire-en-cours'] }),
    ])
}

export function useOuvrirInventaire() {
  const invalider = useInvalider()
  return useMutation({ mutationFn: ouvrirInventaire, onSettled: invalider })
}

export function useSaisirInventaire() {
  const invalider = useInvalider()
  return useMutation({
    mutationFn: (s: SaisieInventaire) => saisirInventaire(s),
    onSettled: invalider,
  })
}

export function useCloturerInventaire() {
  const invalider = useInvalider()
  return useMutation({ mutationFn: cloturerInventaire, onSettled: invalider })
}

export function useRouvrirInventaire() {
  const invalider = useInvalider()
  return useMutation({
    mutationFn: (motif: string) => rouvrirInventaire(motif),
    onSettled: invalider,
  })
}
