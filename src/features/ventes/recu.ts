import type { TonBadge } from '@/components/ui/Badge'
import { STATUT_PAIEMENT } from '@/domain/libelles'
import type { Vente } from '@/services/ventes.service'

/**
 * Situation de la vente pour le reçu, lue sur ce que renvoie la base (statut, dû, encaissé,
 * reste) : rien n'est recalculé ici.
 */
export function situationVente(v: Pick<Vente, 'annulee' | 'statutPaiement' | 'du' | 'encaisse'>): {
  libelle: string
  ton: TonBadge
} {
  if (v.annulee) return { libelle: 'Vente annulée', ton: 'danger' }
  if (v.statutPaiement === 'non_paye' && v.du > 0 && v.encaisse === 0) {
    return { libelle: 'À crédit', ton: 'alerte' }
  }
  return STATUT_PAIEMENT[v.statutPaiement]
}

/** Nom affiché de la cliente : fiche enregistrée, sinon nom libre, sinon null. */
export function clienteDuRecu(v: Pick<Vente, 'cliente' | 'nomClientLibre'>): string | null {
  return v.cliente?.nom ?? v.nomClientLibre
}
