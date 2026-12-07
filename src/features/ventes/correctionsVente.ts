import { peut, type Role } from '@/domain/roles'
import type { ErreurApp } from '@/lib/errors/ErreurApp'
import { jourSalon } from '@/lib/format/date'
import type { LigneVente, Vente } from '@/services/ventes.service'

/**
 * Actions proposées sur une vente, selon le rôle : copie des règles de la base
 * (private.controler_correction_vente, ajouter_paiement, annuler_paiement). Sert uniquement à
 * masquer un bouton : la base refuse de toute façon.
 */
export type DroitsVente = {
  /** « Encaisser le reste » : paiements.enregistrer, vente validée non soldée. */
  encaisser: boolean
  /** Annulation : le jour de la vente (ventes.enregistrer), ensuite propriétaire seule. */
  annuler: boolean
  /** Retour d'articles : mêmes règles que l'annulation, s'il reste des articles à retourner. */
  retourner: boolean
  /** Annuler un paiement saisi par erreur : propriétaire et administration. */
  annulerPaiement: boolean
  /** La vente n'est plus corrigeable par ce rôle (jour passé) : on l'explique. */
  correctionReservee: boolean
}

export function lignesRetournables(vente: Pick<Vente, 'lignes'>): LigneVente[] {
  return vente.lignes.filter((l) => l.quantite > l.quantiteRetournee)
}

export function droitsVente(
  role: Role | null,
  vente: Pick<Vente, 'annulee' | 'date' | 'reste' | 'lignes'>,
  aujourdhui: string = jourSalon(new Date()),
): DroitsVente {
  if (vente.annulee) {
    return {
      encaisser: false,
      annuler: false,
      retourner: false,
      annulerPaiement: false,
      correctionReservee: false,
    }
  }
  const memeJour = jourSalon(vente.date) === aujourdhui
  const corrige =
    peut(role, 'ventes.annuler_tardive') || (peut(role, 'ventes.enregistrer') && memeJour)
  return {
    encaisser: vente.reste > 0 && peut(role, 'paiements.enregistrer'),
    annuler: corrige,
    retourner: corrige && lignesRetournables(vente).length > 0,
    annulerPaiement: peut(role, 'paiements.annuler'),
    correctionReservee: !corrige && peut(role, 'ventes.enregistrer'),
  }
}

/** Message d'un refus de la base pour une correction de vente. */
export function messageCorrection(erreur: ErreurApp): string {
  const detail = erreur.detail ?? ''
  if (erreur.code === 'acces_refuse' && detail.includes('après le jour')) {
    return 'Après le jour de la vente, seule la propriétaire peut l’annuler ou la corriger.'
  }
  if (erreur.code === 'transition') {
    return 'Cette vente a changé entre-temps (déjà annulée, ou paiement déjà annulé). Le détail a été actualisé.'
  }
  if (erreur.code === 'validation') {
    if (detail.startsWith('VALIDATION: mode de remboursement')) {
      return 'Choisissez comment l’argent est rendu à la cliente.'
    }
    if (detail.startsWith('VALIDATION: quantite retournee')) {
      return 'Quantité impossible : elle dépasse ce qui reste de cet article. Le détail a été actualisé.'
    }
    if (detail.startsWith('VALIDATION: motif')) return 'Indiquez un motif (3 caractères au moins).'
    if (detail.startsWith('VALIDATION: mode_paiement')) {
      return 'Ce mode de paiement n’est plus accepté. Choisissez-en un autre.'
    }
  }
  if (erreur.code === 'conflit') return 'Cette opération a déjà été enregistrée.'
  return erreur.message
}

/** Refus qui signifient que la vente affichée n'est plus à jour : on la relit. */
export function venteAActualiser(erreur: ErreurApp): boolean {
  return (
    erreur.code === 'transition' ||
    erreur.code === 'montant_depasse' ||
    (erreur.code === 'validation' && (erreur.detail ?? '').startsWith('VALIDATION: quantite'))
  )
}
