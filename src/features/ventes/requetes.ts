import { useQuery } from '@tanstack/react-query'
import {
  catalogueCaisse,
  chercherClientesCaisse,
  plafondRemise,
  termeRechercheCliente,
} from '@/services/caisse.service'
import { obtenirVente, recuVente } from '@/services/ventes.service'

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

/** Plafond de remise sans autorisation (paramètre remise_max_pourcent). */
export function usePlafondRemise() {
  return useQuery({
    queryKey: ['admin', 'caisse', 'plafond-remise'],
    queryFn: plafondRemise,
    staleTime: 5 * 60_000,
  })
}

/** Clientes pour la caisse : nom et téléphone, quelques résultats (2 caractères au moins). */
export function useClientesCaisse(texte: string) {
  const terme = termeRechercheCliente(texte)
  return useQuery({
    queryKey: ['admin', 'caisse', 'clientes', terme],
    queryFn: () => chercherClientesCaisse(terme),
    enabled: terme.length >= 2,
    staleTime: 30_000,
  })
}

/** Une vente, telle que la base la résume (obtenir_vente). */
export function useVente(id: string) {
  return useQuery({
    queryKey: ['admin', 'ventes', id],
    queryFn: () => obtenirVente(id),
    enabled: id !== '',
  })
}

/** Texte du reçu rédigé par la base (recu_vente), pour WhatsApp et la copie. */
export function useTexteRecu(id: string) {
  return useQuery({
    queryKey: ['admin', 'ventes', id, 'recu'],
    queryFn: () => recuVente(id),
    enabled: id !== '',
    staleTime: 60_000,
  })
}
