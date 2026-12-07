import { useCallback, useState } from 'react'
import { z } from 'zod'
import {
  ajouterAuPanier,
  changerQuantite,
  LIGNES_MAX,
  nomArticle,
  QUANTITE_MAX,
  raisonIndisponible,
  retirerDuPanier,
  type ArticleCaisse,
  type LignePanierCaisse,
} from '@/domain/caisse'

/**
 * Panier de la caisse, gardé dans sessionStorage à chaque geste : un rechargement, une erreur
 * ou une coupure ne le perdent pas. Il n'est vidé que par un geste (« Vider ») ou, à l'étape 3,
 * par une vente réussie. Tous les calculs passent par domain/caisse.ts ; le prix d'une ligne est
 * celui que renvoie la base (articles_caisse), jamais recalculé ici.
 */
export const CLE_PANIER = 'gd-caisse-panier'

const schemaLigne = z.object({
  varianteId: z.string().min(1),
  nom: z.string(),
  prix: z.number().int().nonnegative(),
  quantite: z.number().int().min(1).max(QUANTITE_MAX),
  disponible: z.number().int().nonnegative(),
})

/** Relit le panier enregistré ; illisible ou absent : panier vide. */
export function lirePanierEnregistre(): LignePanierCaisse[] {
  try {
    const brut = sessionStorage.getItem(CLE_PANIER)
    if (!brut) return []
    const lu = z.array(schemaLigne).max(LIGNES_MAX).safeParse(JSON.parse(brut))
    if (!lu.success) return []
    // Une ligne par article, comme l'exige la base.
    const vus = new Set<string>()
    return lu.data.filter((l) => {
      if (vus.has(l.varianteId)) return false
      vus.add(l.varianteId)
      return true
    })
  } catch {
    return []
  }
}

export function enregistrerPanier(panier: readonly LignePanierCaisse[]): void {
  try {
    if (panier.length === 0) sessionStorage.removeItem(CLE_PANIER)
    else sessionStorage.setItem(CLE_PANIER, JSON.stringify(panier))
  } catch {
    // Stockage indisponible (navigation privée) : le panier vit le temps de la page.
  }
}

/**
 * Remet le panier à jour avec le dernier catalogue lu : prix du jour, nom, disponible.
 * Un article devenu invendable (inventaire, épuisé, retiré du catalogue) garde sa ligne avec
 * un disponible de 0 : la caisse le signale et rien n'est retiré sans geste.
 * Renvoie le même tableau si rien ne change (pas de rendu inutile).
 */
export function actualiserPanier(
  panier: readonly LignePanierCaisse[],
  articles: readonly ArticleCaisse[],
): readonly LignePanierCaisse[] {
  const parId = new Map(articles.map((a) => [a.varianteId, a]))
  const suivant = panier.map((l): LignePanierCaisse => {
    const a = parId.get(l.varianteId)
    return a
      ? {
          ...l,
          nom: nomArticle(a),
          prix: a.prix,
          disponible: raisonIndisponible(a) ? 0 : a.disponible,
        }
      : { ...l, disponible: 0 }
  })
  const change = panier.some((l, i) => {
    const m = suivant[i]
    return !m || m.nom !== l.nom || m.prix !== l.prix || m.disponible !== l.disponible
  })
  return change ? suivant : panier
}

export type PanierCaisse = {
  lignes: readonly LignePanierCaisse[]
  ajouter: (article: ArticleCaisse) => void
  changer: (varianteId: string, quantite: number) => void
  retirer: (varianteId: string) => void
  vider: () => void
  actualiser: (articles: readonly ArticleCaisse[]) => void
}

export function usePanierCaisse(): PanierCaisse {
  const [lignes, setLignes] = useState<readonly LignePanierCaisse[]>(lirePanierEnregistre)

  const modifier = useCallback(
    (f: (p: readonly LignePanierCaisse[]) => readonly LignePanierCaisse[]) => {
      setLignes((p) => {
        const suivant = f(p)
        if (suivant !== p) enregistrerPanier(suivant)
        return suivant
      })
    },
    [],
  )

  return {
    lignes,
    ajouter: useCallback(
      (a) => {
        modifier((p) => ajouterAuPanier(p, a))
      },
      [modifier],
    ),
    changer: useCallback(
      (id, q) => {
        modifier((p) => changerQuantite(p, id, q))
      },
      [modifier],
    ),
    retirer: useCallback(
      (id) => {
        modifier((p) => retirerDuPanier(p, id))
      },
      [modifier],
    ),
    vider: useCallback(() => {
      modifier(() => [])
    }, [modifier]),
    actualiser: useCallback(
      (articles) => {
        modifier((p) => actualiserPanier(p, articles))
      },
      [modifier],
    ),
  }
}
