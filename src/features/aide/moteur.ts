import { aRole, type Role } from '@/domain/roles'
import type { Etape, Progression, Visite } from './types'

/** Un élément compte comme visible s'il occupe une place à l'écran (pas display:none). */
export function estVisible(el: Element): boolean {
  const r = el.getBoundingClientRect()
  if (r.width <= 0 || r.height <= 0) return false
  const style = window.getComputedStyle(el)
  return style.visibility !== 'hidden' && style.display !== 'none'
}

/** Premier élément visible correspondant aux sélecteurs de l'étape (null : étape centrée). */
export function trouverCible(etape: Etape, racine: ParentNode = document): Element | null {
  for (const selecteur of etape.cibles ?? []) {
    for (const el of racine.querySelectorAll(selecteur)) {
      if (estVisible(el)) return el
    }
  }
  return null
}

export function autoriseePourRole(etape: Etape, role: Role | null): boolean {
  if (role === null) return false
  if (etape.roles === undefined || etape.roles === null) return true
  return aRole(role, etape.roles)
}

/**
 * Étapes réellement montrables maintenant : autorisées pour le rôle ET, si elles visent un
 * élément, cet élément est présent et visible. Une visite sans aucune étape ciblée disponible
 * se réduit à rien (on ne présente pas un écran vide).
 */
export function etapesDisponibles(
  visite: Visite,
  role: Role | null,
  existe: (e: Etape) => boolean = (e) => trouverCible(e) !== null,
): Etape[] {
  const retenues = visite.etapes.filter(
    (e) => autoriseePourRole(e, role) && (e.cibles === undefined || existe(e)),
  )
  return retenues.some((e) => e.cibles !== undefined) ? retenues : []
}

/** La visite est à proposer d'elle-même : jamais vue, ou vue dans une version plus ancienne. */
export function aProposer(visite: Visite, progression: Progression): boolean {
  const etat = progression[visite.id]
  return etat === undefined || etat.version < visite.version
}

/** Position de la bulle : sous la cible si la place le permet, sinon au-dessus. */
export function placerBulle(
  cible: { top: number; bottom: number; left: number; width: number } | null,
  bulle: { largeur: number; hauteur: number },
  ecran: { largeur: number; hauteur: number },
  marge = 12,
): { top: number; left: number } {
  if (cible === null) {
    return {
      top: Math.max(marge, (ecran.hauteur - bulle.hauteur) / 2),
      left: Math.max(marge, (ecran.largeur - bulle.largeur) / 2),
    }
  }
  const dessous = cible.bottom + marge
  const top =
    dessous + bulle.hauteur <= ecran.hauteur - marge
      ? dessous
      : Math.max(marge, cible.top - marge - bulle.hauteur)
  const centre = cible.left + cible.width / 2 - bulle.largeur / 2
  const left = Math.min(
    Math.max(marge, centre),
    Math.max(marge, ecran.largeur - bulle.largeur - marge),
  )
  return { top, left }
}
