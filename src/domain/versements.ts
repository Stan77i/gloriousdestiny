/**
 * Règles d'affichage et de saisie des versements reçus (lot 2.0).
 * Elles évitent un aller-retour inutile ; la base reste seule juge (mêmes règles côté SQL).
 */

export type SensVersement = 'encaissement' | 'remboursement'

export type Bornes = { min: number; max: number }

type EtatMontants = { solde: number; recu: number; tropPercu: number }

/**
 * Montants acceptables.
 * - Versement reçu : de 1 FCFA au reste à recevoir.
 * - Remboursement : au moins le trop-perçu (sinon il resterait de l'argent en trop), au plus l'argent reçu.
 */
export function bornesVersement(etat: EtatMontants, sens: SensVersement): Bornes {
  if (sens === 'encaissement') return { min: 1, max: etat.solde }
  return { min: Math.max(etat.tropPercu, 1), max: etat.recu }
}

/** Montant proposé à l'ouverture : le reste à recevoir, ou le trop-perçu à rendre. */
export function montantPropose(etat: EtatMontants, sens: SensVersement): number | null {
  const v = sens === 'encaissement' ? etat.solde : etat.tropPercu
  return v > 0 ? v : null
}

/** Lit un montant saisi (« 20 000 », « 20000 ») ; null si ce n'est pas un entier positif. */
export function lireMontant(saisie: string): number | null {
  const net = saisie.replace(/[\s\u00a0\u202f]/g, '')
  if (!/^\d{1,10}$/.test(net)) return null
  const n = Number.parseInt(net, 10)
  return n > 0 ? n : null
}

export type SaisieVersement = {
  sens: SensVersement
  montant: string
  mode: string
  reference: string
}

export type ErreursVersement = { montant?: string; mode?: string; reference?: string }

/** Contrôle de la saisie ; renvoie les erreurs à afficher sous chaque champ (objet vide : saisie valide). */
export function verifierVersement(
  s: SaisieVersement,
  etat: EtatMontants,
  modes: readonly { code: string; exigeReference: boolean }[],
  formater: (n: number) => string,
): ErreursVersement {
  const erreurs: ErreursVersement = {}
  const mode = modes.find((m) => m.code === s.mode)
  if (!mode) erreurs.mode = 'Choisissez un mode de paiement.'
  const montant = lireMontant(s.montant)
  const { min, max } = bornesVersement(etat, s.sens)
  if (montant === null) erreurs.montant = 'Indiquez un montant en FCFA (nombre entier).'
  else if (max < 1) {
    erreurs.montant =
      s.sens === 'encaissement' ? 'Rien ne reste à recevoir.' : 'Aucun argent reçu à rendre.'
  } else if (montant > max) {
    erreurs.montant =
      s.sens === 'encaissement'
        ? `Au plus ${formater(max)} : c’est ce qui reste à recevoir.`
        : `Au plus ${formater(max)} : c’est l’argent reçu.`
  } else if (montant < min) {
    erreurs.montant = `Au moins ${formater(min)} : c’est le trop-perçu à rendre.`
  }
  if (s.sens === 'encaissement' && mode?.exigeReference && s.reference.trim() === '') {
    erreurs.reference = 'Référence obligatoire pour ce mode (numéro reçu par SMS).'
  }
  if (s.reference.trim().length > 80)
    erreurs.reference = 'Référence trop longue (80 caractères au plus).'
  return erreurs
}
