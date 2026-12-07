/** Saisie d'un montant en FCFA (ChampMontant) : chiffres seuls, séparateur de milliers. */

/** Plus grand montant saisissable : 10 chiffres, comme lireMontant (domain/versements). */
const CHIFFRES_MAX = 10
const separateur = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 0 })

/** « 20000 » → « 20 000 » (espace fine insécable, comme formaterFcfa). Vide → « ». */
export function formaterSaisieMontant(chiffres: string): string {
  return chiffres ? separateur.format(Number(chiffres)) : ''
}

/** Ne garde que les chiffres (10 au plus), sans zéro en tête. */
export function chiffresMontant(saisie: string): string {
  return saisie
    .replace(/\D/g, '')
    .replace(/^0+(?=\d)/, '')
    .slice(0, CHIFFRES_MAX)
}
