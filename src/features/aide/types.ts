import type { Role } from '@/domain/roles'

/**
 * Visite guidée : une suite d'étapes, chacune attachée (ou non) à un élément réel de l'écran.
 * Une étape dont l'élément n'existe pas, ou n'est pas visible pour la personne connectée,
 * est sautée : la visite ne montre jamais une fonction absente ou interdite à ce rôle.
 */
/**
 * Cible d'une étape : un sélecteur CSS, ou un texte visible (titre, bouton, onglet…) avec,
 * au besoin, le conteneur à mettre en lumière (`proche`, ex. 'section'). Viser un texte évite
 * d'ajouter des attributs dans les pages des autres chantiers.
 */
export type Cible = string | { texte: string; dans?: string; proche?: string }

export type Etape = {
  id: string
  titre: string
  texte: string
  /**
   * Sélecteurs CSS essayés dans l'ordre ; le premier élément VISIBLE est mis en lumière.
   * Absent : étape d'introduction ou de conclusion, centrée à l'écran.
   */
  cibles?: readonly Cible[]
  /** Rôles qui voient l'étape (null ou absent : tout le personnel). Même règle que aRole. */
  roles?: readonly Role[] | null
}

export type Visite = {
  id: string
  /** À augmenter quand le contenu change beaucoup : la visite est alors reproposée. */
  version: number
  titre: string
  etapes: readonly Etape[]
  /**
   * Visites propres à une page (chemin sans le préfixe du site). Le bouton « ? » lance celle de
   * la page affichée ; ailleurs, la visite principale.
   */
  pages?: readonly { chemin: RegExp; visite: Visite }[]
}

/** Ce qui est mémorisé par personne et par visite. */
export type IssueVisite = 'terminee' | 'passee'
export type EtatVisite = { issue: IssueVisite; version: number; le: string }
export type Progression = Record<string, EtatVisite>
