import type { Role } from '@/domain/roles'

/**
 * Visite guidée : une suite d'étapes, chacune attachée (ou non) à un élément réel de l'écran.
 * Une étape dont l'élément n'existe pas, ou n'est pas visible pour la personne connectée,
 * est sautée : la visite ne montre jamais une fonction absente ou interdite à ce rôle.
 */
export type Etape = {
  id: string
  titre: string
  texte: string
  /**
   * Sélecteurs CSS essayés dans l'ordre ; le premier élément VISIBLE est mis en lumière.
   * Absent : étape d'introduction ou de conclusion, centrée à l'écran.
   */
  cibles?: readonly string[]
  /** Rôles qui voient l'étape (null ou absent : tout le personnel). Même règle que aRole. */
  roles?: readonly Role[] | null
}

export type Visite = {
  id: string
  /** À augmenter quand le contenu change beaucoup : la visite est alors reproposée. */
  version: number
  titre: string
  etapes: readonly Etape[]
}

/** Ce qui est mémorisé par personne et par visite. */
export type IssueVisite = 'terminee' | 'passee'
export type EtatVisite = { issue: IssueVisite; version: number; le: string }
export type Progression = Record<string, EtatVisite>
