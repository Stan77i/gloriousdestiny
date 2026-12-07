import type { ArticleCaisse } from '@/domain/caisse'
import { filtrerArticles, normaliserRecherche } from './rechercheCaisse'

const base: Omit<ArticleCaisse, 'varianteId' | 'produit' | 'libelle' | 'sku'> = {
  categorie: '',
  prix: 1_000,
  prixBase: 1_000,
  reductionPromo: null,
  disponible: 1,
  enInventaire: false,
}
const articles: ArticleCaisse[] = [
  { ...base, varianteId: 'a', produit: 'Crème hydratante', libelle: '50 ml', sku: 'CR-50' },
  { ...base, varianteId: 'b', produit: 'Lace Glue', libelle: '38 ml', sku: 'GLUE-38' },
  { ...base, varianteId: 'c', produit: 'Perruque Body Wave', libelle: '22 pouces', sku: 'BW-22' },
]

describe('recherche de la caisse', () => {
  it('ignore la casse, les accents et les espaces', () => {
    expect(normaliserRecherche('  CRÈME   Hydratante ')).toBe('creme hydratante')
    expect(filtrerArticles(articles, 'creme').map((a) => a.varianteId)).toEqual(['a'])
  })

  it('cherche tous les mots, dans n’importe quel ordre, dans le produit et le format', () => {
    expect(filtrerArticles(articles, 'wave 22').map((a) => a.varianteId)).toEqual(['c'])
    expect(filtrerArticles(articles, 'ml').map((a) => a.varianteId)).toEqual(['a', 'b'])
    expect(filtrerArticles(articles, 'glue 50')).toEqual([])
  })

  it('trouve aussi la référence de l’étiquette', () => {
    expect(filtrerArticles(articles, 'glue-38').map((a) => a.varianteId)).toEqual(['b'])
  })

  it('rend tout le catalogue sans recherche', () => {
    expect(filtrerArticles(articles, '   ')).toBe(articles)
  })
})
