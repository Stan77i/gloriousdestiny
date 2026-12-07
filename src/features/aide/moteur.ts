import { aRole, type Role } from '@/domain/roles'
import type { Cible, Etape, Progression, Visite } from './types'

/** Un élément compte comme visible s'il occupe une place à l'écran (pas display:none). */
export function estVisible(el: Element): boolean {
  const r = el.getBoundingClientRect()
  if (r.width <= 0 || r.height <= 0) return false
  const style = window.getComputedStyle(el)
  return style.visibility !== 'hidden' && style.display !== 'none'
}

const ELEMENTS_TEXTE = 'h1, h2, h3, button, a, [role="tab"], label, span'

function normaliser(t: string | null): string {
  return (t ?? '').replace(/\s+/g, ' ').trim()
}

function candidats(cible: Cible, racine: ParentNode): Element[] {
  if (typeof cible === 'string') return [...racine.querySelectorAll(cible)]
  const attendu = normaliser(cible.texte)
  return [...racine.querySelectorAll(cible.dans ?? ELEMENTS_TEXTE)]
    .filter((el) => normaliser(el.textContent) === attendu)
    .map((el) => (cible.proche ? (el.closest(cible.proche) ?? el) : el))
}

/** Premier élément visible correspondant aux cibles de l'étape (null : étape centrée). */
export function trouverCible(etape: Etape, racine: ParentNode = document): Element | null {
  for (const cible of etape.cibles ?? []) {
    for (const el of candidats(cible, racine)) {
      if (estVisible(el)) return el
    }
  }
  return null
}

/** Visite de la page affichée, sinon la visite principale. */
export function visitePourChemin(visite: Visite, chemin: string): Visite {
  return visite.pages?.find((p) => p.chemin.test(chemin))?.visite ?? visite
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

/**
 * Position de la bulle : sous la cible si la place le permet, sinon au-dessus ; si la cible est
 * trop haute pour l'un et l'autre (grand panneau sur téléphone), la bulle se pose en bas de
 * l'écran et la cible a été amenée en haut (voir positionDefilement).
 */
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
  const dessus = cible.top - marge - bulle.hauteur
  const top =
    dessous + bulle.hauteur <= ecran.hauteur - marge
      ? dessous
      : dessus >= marge
        ? dessus
        : Math.max(marge, ecran.hauteur - bulle.hauteur - marge)
  const centre = cible.left + cible.width / 2 - bulle.largeur / 2
  const left = Math.min(
    Math.max(marge, centre),
    Math.max(marge, ecran.largeur - bulle.largeur - marge),
  )
  return { top, left }
}

/** Hauteur réservée en haut (barre collée de l'espace équipe sur téléphone). */
export const RESERVE_HAUT = 88

/**
 * Hauteur réservée en bas : la barre d'onglets du téléphone et de la tablette (même seuil et
 * même hauteur que --barre-onglets dans index.css, 5,25 rem + marge), 0 sur ordinateur.
 */
export function reserveBas(largeurEcran: number): number {
  return largeurEcran < 1024 ? 96 : 0
}

/**
 * Défilement à appliquer (en px, relatif) pour montrer la cible avec la bulle, entre la barre
 * du haut et la barre d'onglets : une cible qui tient avec la bulle est centrée dans l'espace
 * libre ; une cible trop haute est amenée en haut. 0 si elle est déjà bien placée.
 */
export function positionDefilement(
  cible: { top: number; bottom: number },
  hauteurBulle: number,
  hauteurEcran: number,
  bas = 0,
  marge = 12,
): number {
  const hauteur = cible.bottom - cible.top
  const libre = hauteurEcran - RESERVE_HAUT - bas
  if (hauteur > libre - hauteurBulle - marge * 3) {
    return Math.abs(cible.top - RESERVE_HAUT) < 4 ? 0 : cible.top - RESERVE_HAUT
  }
  const visible = cible.top >= RESERVE_HAUT && cible.bottom <= hauteurEcran - bas - marge
  const place =
    hauteurEcran - cible.bottom >= hauteurBulle + marge * 2 ||
    cible.top - RESERVE_HAUT >= hauteurBulle + marge * 2
  if (visible && place) return 0
  return cible.top - (RESERVE_HAUT + (libre - hauteur - hauteurBulle - marge) / 2)
}
