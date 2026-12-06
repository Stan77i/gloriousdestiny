import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { annoterCliente, detailCliente, listerClientes } from '@/services/clientes.service'
import {
  actionsCommande,
  compterCommandes,
  detailCommande,
  listerCommandes,
  messageWhatsappCommande,
  type StatutCommande,
} from '@/services/commandes.service'
import {
  annulerVersement,
  enregistrerVersement,
  etatVersements,
  listerModesActifs,
  type NouveauVersement,
} from '@/services/versements.service'

/** Requêtes de l'administration. Les commandes se rafraîchissent seules (file « À confirmer »). */

export function useCommandes(filtre: { statut: StatutCommande | null; recherche: string }) {
  return useQuery({
    queryKey: ['admin', 'commandes', filtre],
    queryFn: () => listerCommandes(filtre),
    refetchInterval: 60_000,
  })
}

export function useCompteurs() {
  return useQuery({
    queryKey: ['admin', 'compteurs'],
    queryFn: compterCommandes,
    refetchInterval: 60_000,
  })
}

export function useCommande(id: string) {
  return useQuery({ queryKey: ['admin', 'commande', id], queryFn: () => detailCommande(id) })
}

export function useMessageWhatsapp(id: string) {
  return useQuery({
    queryKey: ['admin', 'message-whatsapp', id],
    queryFn: () => messageWhatsappCommande(id),
    staleTime: Infinity,
  })
}

export function useCommandesCliente(clienteId: string) {
  return useQuery({
    queryKey: ['admin', 'commandes', 'cliente', clienteId],
    queryFn: () => listerCommandes({ clienteId }),
  })
}

export function useClientes(recherche: string) {
  return useQuery({
    queryKey: ['admin', 'clientes', recherche],
    queryFn: () => listerClientes(recherche),
  })
}

export function useCliente(id: string) {
  return useQuery({ queryKey: ['admin', 'cliente', id], queryFn: () => detailCliente(id) })
}

/** Après toute action, on relit la commande, les listes, les compteurs et la disponibilité publique. */
function useInvalider() {
  const client = useQueryClient()
  return () =>
    Promise.all([
      client.invalidateQueries({ queryKey: ['admin'] }),
      client.invalidateQueries({ queryKey: ['disponibilites'] }),
    ])
}

type Action =
  | { type: 'confirmer' }
  | { type: 'annuler'; motif: string }
  | { type: 'expedier' }
  | { type: 'livrer' }
  | { type: 'annoter'; notes: string }

export function useActionCommande(id: string) {
  const invalider = useInvalider()
  return useMutation({
    mutationFn: (a: Action) => {
      switch (a.type) {
        case 'confirmer':
          return actionsCommande.confirmer(id)
        case 'annuler':
          return actionsCommande.annuler(id, a.motif)
        case 'expedier':
          return actionsCommande.expedier(id)
        case 'livrer':
          return actionsCommande.livrer(id)
        case 'annoter':
          return actionsCommande.annoter(id, a.notes)
      }
    },
    onSettled: invalider,
  })
}

export function useAnnoterCliente(id: string) {
  const invalider = useInvalider()
  return useMutation({
    mutationFn: (notes: string) => annoterCliente(id, notes),
    onSettled: invalider,
  })
}

/** Versements reçus d'une commande : dû, reçu, solde, trop-perçu, liste (calculés par la base). */
export function useVersements(commandeId: string) {
  return useQuery({
    queryKey: ['admin', 'versements', commandeId],
    queryFn: () => etatVersements(commandeId),
  })
}

/** Modes de paiement actifs (table modes_paiement), relus au plus toutes les 5 minutes. */
export function useModesActifs() {
  return useQuery({
    queryKey: ['admin', 'modes-paiement'],
    queryFn: listerModesActifs,
    staleTime: 5 * 60_000,
  })
}

type ActionVersement =
  | ({ type: 'enregistrer' } & Omit<NouveauVersement, 'commandeId'>)
  | { type: 'annuler'; id: string; motif: string; cle: string }

/** Enregistrer ou annuler un versement, puis relire la commande, ses versements et les listes. */
export function useActionVersement(commandeId: string) {
  const invalider = useInvalider()
  return useMutation({
    mutationFn: (a: ActionVersement) =>
      a.type === 'enregistrer'
        ? enregistrerVersement({ ...a, commandeId })
        : annulerVersement(a.id, a.motif, a.cle),
    onSettled: invalider,
  })
}
