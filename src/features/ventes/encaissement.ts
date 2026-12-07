import {
  calculerPanier,
  monnaieARendre,
  PAIEMENTS_MAX,
  resteAPayer,
  totalPaye,
  type ClienteVente,
  type LignePanierCaisse,
  type Remise,
  type SaisiePaiement,
  type TotauxPanier,
} from '@/domain/caisse'
import { lireMontant } from '@/domain/versements'
import type { NouvelleVente } from '@/services/ventes.service'

/**
 * Saisie de l'encaissement (étape 3 de la caisse). Fonctions pures autour de domain/caisse.ts :
 * elles préparent l'affichage et le corps envoyé, la base recalcule et valide tout.
 */
export const ESPECES = 'especes'

/** Paiement saisi. `auto` : le montant suit le total à payer tant qu'on ne l'a pas modifié. */
export type PaiementSaisi = {
  mode: string
  montant: number | null
  reference: string
  auto: boolean
}

export type ModeCaisseAffiche = { code: string; libelle: string; exigeReference: boolean }

/** Premier paiement proposé : espèces au montant total, sinon le premier mode actif. */
export function paiementInitial(modes: readonly ModeCaisseAffiche[]): PaiementSaisi {
  const mode = modes.find((m) => m.code === ESPECES)?.code ?? modes[0]?.code ?? ''
  return { mode, montant: null, reference: '', auto: true }
}

/** Montant effectif d'un paiement (le montant automatique vaut ce qu'il reste à payer). */
export function montantsEffectifs(paiements: readonly PaiementSaisi[], total: number): number[] {
  const fixes = paiements.reduce((s, p) => s + (p.auto ? 0 : (p.montant ?? 0)), 0)
  return paiements.map((p) => (p.auto ? Math.max(0, total - fixes) : (p.montant ?? 0)))
}

/** Forme attendue par domain/caisse.ts (montants en texte, comme une saisie). */
export function versSaisiesPaiement(
  paiements: readonly PaiementSaisi[],
  total: number,
): SaisiePaiement[] {
  const montants = montantsEffectifs(paiements, total)
  return paiements.map((p, i) => ({
    mode: p.mode,
    montant: montants[i] ? String(montants[i]) : '',
    reference: p.reference,
  }))
}

export function peutAjouterPaiement(paiements: readonly PaiementSaisi[]): boolean {
  return paiements.length < PAIEMENTS_MAX
}

export type Bilan = {
  totaux: TotauxPanier
  encaisse: number
  reste: number
  /** Espèces encaissées (ce qui entre dans la caisse). */
  especes: number
  /** Monnaie à rendre, si la cliente a donné plus que les espèces encaissées. */
  monnaie: number
  /** Espèces données insuffisantes : ce qui manque. */
  manque: number
}

export function bilanEncaissement(
  panier: readonly LignePanierCaisse[],
  remise: Remise,
  paiements: readonly PaiementSaisi[],
  especesDonnees: number | null,
): Bilan {
  const totaux = calculerPanier(panier, remise)
  const saisies = versSaisiesPaiement(paiements, totaux.total)
  const especes = saisies
    .filter((p) => p.mode === ESPECES)
    .reduce((s, p) => s + (lireMontant(p.montant) ?? 0), 0)
  const donne = especesDonnees ?? especes
  return {
    totaux,
    encaisse: totalPaye(saisies),
    reste: resteAPayer(totaux.total, saisies),
    especes,
    monnaie: monnaieARendre(donne, especes),
    manque: Math.max(0, especes - donne),
  }
}

/**
 * Corps de la vente. Ni prix ni total : seulement les articles, les quantités, la remise en FCFA
 * (calculée par domain/caisse.ts, revérifiée par la base), la cliente et les paiements.
 * Un paiement à 0 (tout réglé par les autres) n'est pas envoyé.
 */
export function construireVente(
  panier: readonly LignePanierCaisse[],
  bilan: Pick<Bilan, 'totaux'>,
  cliente: ClienteVente,
  paiements: readonly PaiementSaisi[],
): NouvelleVente {
  const saisies = versSaisiesPaiement(paiements, bilan.totaux.total)
  return {
    lignes: panier.map((l) => ({ varianteId: l.varianteId, quantite: l.quantite })),
    remise: bilan.totaux.remise,
    cliente,
    paiements: saisies.flatMap((p) => {
      const montant = lireMontant(p.montant)
      return montant === null
        ? []
        : [{ mode: p.mode, montant, reference: p.reference.trim() || undefined }]
    }),
  }
}
