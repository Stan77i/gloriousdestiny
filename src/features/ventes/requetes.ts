import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  catalogueCaisse,
  chercherClientesCaisse,
  plafondRemise,
  termeRechercheCliente,
} from '@/services/caisse.service'
import { versErreurApp } from '@/lib/errors/versErreurApp'
import {
  ajouterPaiementVente,
  annulerPaiementVente,
  annulerVente,
  listerVentes,
  obtenirVente,
  recuVente,
  retournerVente,
  type AnnulationVente,
  type FiltresVentes,
  type PaiementComplementaire,
  type RetourVente,
  type Vente,
} from '@/services/ventes.service'
import { venteAActualiser } from './correctionsVente'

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

/** Liste des ventes filtrée ; la page précédente reste affichée pendant la lecture suivante. */
export function useListeVentes(filtres: FiltresVentes) {
  return useQuery({
    queryKey: ['admin', 'ventes', 'liste', filtres],
    queryFn: () => listerVentes(filtres),
    placeholderData: keepPreviousData,
    staleTime: 15_000,
  })
}

export type OperationVente =
  | ({ type: 'paiement' } & PaiementComplementaire)
  | ({ type: 'annulation' } & AnnulationVente)
  | ({ type: 'retour' } & RetourVente)
  | { type: 'annuler_paiement'; paiementId: string; motif: string; cle: string }

function executer(op: OperationVente): Promise<Vente> {
  switch (op.type) {
    case 'paiement':
      return ajouterPaiementVente(op)
    case 'annulation':
      return annulerVente(op)
    case 'retour':
      return retournerVente(op)
    case 'annuler_paiement':
      return annulerPaiementVente(op.paiementId, op.motif, op.cle)
  }
}

/**
 * Corrections d'une vente (paiement, annulation, retour, paiement annulé). La vente renvoyée
 * par la base remplace aussitôt le détail ; liste, texte du reçu et catalogue (stock) sont relus.
 */
export function useCorrectionVente(id: string) {
  const client = useQueryClient()
  return useMutation({
    mutationFn: executer,
    onSuccess: (vente) => {
      client.setQueryData(['admin', 'ventes', id], vente)
      void client.invalidateQueries({ queryKey: ['admin', 'ventes', 'liste'] })
      void client.invalidateQueries({ queryKey: ['admin', 'ventes', id, 'recu'] })
      void client.invalidateQueries({ queryKey: ['admin', 'caisse', 'articles'] })
    },
    onError: (e) => {
      if (venteAActualiser(versErreurApp(e))) {
        void client.invalidateQueries({ queryKey: ['admin', 'ventes', id], exact: true })
      }
    },
  })
}
