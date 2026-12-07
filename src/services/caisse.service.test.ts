import { ErreurApp } from '@/lib/errors/ErreurApp'
import {
  catalogueCaisse,
  lireArticlesCaisse,
  plafondRemise,
  PLAFOND_REMISE_DEFAUT,
} from './caisse.service'

const parametre: { data: unknown; error: unknown } = { data: null, error: null }
const rpc: { nom: string; data: unknown; error: unknown } = { nom: '', data: [], error: null }
vi.mock('@/services/supabase/client', () => ({
  supabase: () => ({
    rpc: (nom: string) => {
      rpc.nom = nom
      return Promise.resolve({ data: rpc.data, error: rpc.error })
    },
    from: () => {
      const b = {
        select: () => b,
        eq: () => b,
        maybeSingle: () => Promise.resolve(parametre),
      }
      return b
    },
  }),
}))

const A = '11111111-1111-4111-8111-111111111111'
const B = '22222222-2222-4222-8222-222222222222'
const C = '33333333-3333-4333-8333-333333333333'

// Ligne telle que la renvoie articles_caisse().
const ligne = (id: string, x: Record<string, unknown> = {}) => ({
  variante_id: id,
  produit: 'Lace Glue',
  libelle: '38 ml',
  sku: 'LG-38',
  categorie: 'Produits',
  publie: true,
  prix_base_fcfa: 10_000,
  prix_fcfa: 10_000,
  reduction_pct: null,
  promotion_libelle: null,
  promotion_fin: null,
  disponible: 4,
  en_inventaire: false,
  ...x,
})

describe('catalogue de la caisse (articles_caisse)', () => {
  it('prix affiché = prix calculé par la base, promotion comprise', () => {
    const [a] = lireArticlesCaisse([ligne(A, { prix_fcfa: 8_000, reduction_pct: 20 })])
    expect(a).toMatchObject({ prix: 8_000, prixBase: 10_000, reductionPromo: 20 })
  })

  it('produit non publié en promotion : même prix que celui facturé', () => {
    const [a] = lireArticlesCaisse([
      ligne(A, { publie: false, prix_fcfa: 8_000, reduction_pct: 20 }),
    ])
    expect(a?.prix).toBe(8_000)
  })

  it('sans promotion : prix de base, aucune réduction affichée', () => {
    const [a] = lireArticlesCaisse([ligne(A)])
    expect(a).toMatchObject({ prix: 10_000, prixBase: 10_000, reductionPromo: null })
  })

  it('articles pas encore comptés par l’inventaire d’ouverture : signalés par la base', () => {
    const r = lireArticlesCaisse([ligne(A), ligne(B, { en_inventaire: true })])
    expect(r.find((a) => a.varianteId === B)?.enInventaire).toBe(true)
    expect(r.find((a) => a.varianteId === A)?.enInventaire).toBe(false)
  })

  it('tri par produit puis format ; disponible jamais négatif ; ligne illisible écartée', () => {
    const r = lireArticlesCaisse([
      ligne(A, { produit: 'Perruque', libelle: '22 pouces' }),
      ligne(B, { produit: 'Perruque', libelle: '18 pouces', disponible: -2 }),
      ligne(C, { produit: 'Cils', libelle: null, sku: null, categorie: null }),
      { variante_id: null, produit: null },
      ligne(A, { prix_fcfa: '8000' }),
    ])
    expect(r.map((a) => `${a.produit} ${a.libelle}`.trim())).toEqual([
      'Cils',
      'Perruque 18 pouces',
      'Perruque 22 pouces',
    ])
    expect(r[1]?.disponible).toBe(0)
  })

  it('catalogueCaisse appelle articles_caisse et traduit un refus', async () => {
    rpc.data = [ligne(A)]
    rpc.error = null
    await expect(catalogueCaisse()).resolves.toHaveLength(1)
    expect(rpc.nom).toBe('articles_caisse')

    rpc.data = null
    rpc.error = { code: '42501', message: 'ACCES_REFUSE' }
    await expect(catalogueCaisse()).rejects.toBeInstanceOf(ErreurApp)
  })
})

describe('plafond de remise', () => {
  it('lit le paramètre remise_max_pourcent', async () => {
    parametre.data = { valeur: 15 }
    await expect(plafondRemise()).resolves.toBe(15)
  })

  it('paramètre absent ou invalide : 20 % (valeur de la base par défaut)', async () => {
    parametre.data = null
    await expect(plafondRemise()).resolves.toBe(PLAFOND_REMISE_DEFAUT)
    parametre.data = { valeur: 'beaucoup' }
    await expect(plafondRemise()).resolves.toBe(20)
  })
})
