/**
 * Règles de saisie de l'inventaire d'ouverture (lot 2.1).
 * Elles évitent un aller-retour inutile ; la base reste seule juge (mêmes bornes côté SQL).
 * Rien n'est jamais déduit : une quantité vide reste « à inventorier », un coût vide reste « coût inconnu ».
 */

export const QUANTITE_MAX = 100_000
export const COUT_MAX = 100_000_000

const net = (saisie: string) => saisie.replace(/[\s\u00a0\u202f]/g, '')

/** Quantité réellement comptée : entier de 0 à 100 000 ; null si la saisie n'en est pas un. */
export function lireQuantite(saisie: string): number | null {
  const s = net(saisie)
  if (!/^\d{1,6}$/.test(s)) return null
  const n = Number.parseInt(s, 10)
  return n <= QUANTITE_MAX ? n : null
}

/**
 * Coût d'achat unitaire facultatif.
 * - vide : `inconnu` (aucun coût n'est enregistré, jamais le prix de vente) ;
 * - entier de 0 à 100 000 000 FCFA : le coût ;
 * - autre chose : invalide.
 */
export function lireCout(saisie: string): number | 'inconnu' | null {
  const s = net(saisie)
  if (s === '') return 'inconnu'
  if (!/^\d{1,9}$/.test(s)) return null
  const n = Number.parseInt(s, 10)
  return n <= COUT_MAX ? n : null
}

export type ErreursSaisieInventaire = { quantite?: string; cout?: string }

/** Contrôle d'une ligne ; objet vide : saisie valide. */
export function verifierSaisieInventaire(
  s: { quantite: string; cout: string },
  reserve: number,
): ErreursSaisieInventaire {
  const erreurs: ErreursSaisieInventaire = {}
  const q = lireQuantite(s.quantite)
  if (net(s.quantite) === '') erreurs.quantite = 'Indiquez la quantité comptée (0 si aucune).'
  else if (q === null) erreurs.quantite = 'Nombre entier de 0 à 100 000.'
  else if (q < reserve)
    erreurs.quantite = `Au moins ${reserve} : ${reserve} unité(s) déjà réservée(s) par des commandes.`
  if (lireCout(s.cout) === null)
    erreurs.cout = 'Coût en FCFA, nombre entier ; laissez vide si inconnu.'
  return erreurs
}

/** Progression « x/24 » et pourcentage arrondi vers le bas (100 % seulement quand tout est compté). */
export function progression(lignes: readonly { quantiteComptee: number | null }[]) {
  const total = lignes.length
  const faits = lignes.filter((l) => l.quantiteComptee !== null).length
  return {
    faits,
    total,
    restant: total - faits,
    pourcent: total ? Math.floor((faits * 100) / total) : 0,
  }
}
