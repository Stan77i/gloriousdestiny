import type { ArticleCaisse } from '@/domain/caisse'

/** Minuscules, sans accents ni espaces superflus : « Crème » trouve « creme ». */
export function normaliserRecherche(texte: string): string {
  return texte.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim()
}

/**
 * Articles dont le nom (produit et format) contient tous les mots tapés, dans n'importe quel
 * ordre. La référence (SKU) est aussi cherchée, pour la lecture d'une étiquette.
 */
export function filtrerArticles(
  articles: readonly ArticleCaisse[],
  recherche: string,
): readonly ArticleCaisse[] {
  const mots = normaliserRecherche(recherche).split(' ').filter(Boolean)
  if (mots.length === 0) return articles
  return articles.filter((a) => {
    const texte = normaliserRecherche(`${a.produit} ${a.libelle} ${a.sku}`)
    return mots.every((m) => texte.includes(m))
  })
}
