import { useQuery } from '@tanstack/react-query'
import { catalogueCaisse } from '@/services/caisse.service'

/**
 * Catalogue de la caisse, relu toutes les 30 s et au retour sur l'onglet : le stock vendu en
 * ligne ou à un autre poste, une promotion qui commence ou un article compté apparaissent seuls.
 */
export function useCatalogueCaisse() {
  return useQuery({
    queryKey: ['admin', 'caisse', 'articles'],
    queryFn: catalogueCaisse,
    refetchInterval: 30_000,
  })
}
