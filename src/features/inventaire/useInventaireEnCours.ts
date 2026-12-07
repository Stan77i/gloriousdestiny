import { useQuery } from '@tanstack/react-query'
import { inventaireEnCours } from '@/services/inventaireOuverture.service'

/** Séance d'inventaire d'ouverture en cours ? (indicateur public, aucune autre donnée). */
export function useInventaireEnCours() {
  return useQuery({
    queryKey: ['inventaire-en-cours'],
    queryFn: inventaireEnCours,
    staleTime: 30_000,
    refetchInterval: 60_000,
    retry: false,
  })
}
