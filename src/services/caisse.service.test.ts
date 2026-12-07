import { assemblerCatalogue, plafondRemise, PLAFOND_REMISE_DEFAUT } from './caisse.service'

const parametre: { data: unknown; error: unknown } = { data: null, error: null }
vi.mock('@/services/supabase/client', () => ({
  supabase: () => ({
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

const ligne = (id: string, x: Record<string, unknown> = {}) => ({
  variante_id: id,
  produit: 'Lace Glue',
  libelle: '38 ml',
  sku: 'LG-38',
  categorie: 'Produits',
  prix_fcfa: 10_000,
  disponible: 4,
  ...x,
})

describe('catalogue de la caisse', () => {
  it('prix du jour : promotion appliquée, prix de base conservé', () => {
    const [a] = assemblerCatalogue(
      [ligne(A)],
      new Map([[A, { prixBase: 10_000, prixPromo: 8_000, reduction: 20 }]]),
      [],
    )
    expect(a).toMatchObject({ prix: 8_000, prixBase: 10_000, reductionPromo: 20 })
  })

  it('sans promotion (ou promotion plus chère) : prix de base', () => {
    const r = assemblerCatalogue(
      [ligne(A), ligne(B, { produit: 'Cils' })],
      new Map([[B, { prixBase: 10_000, prixPromo: 12_000, reduction: 0 }]]),
      [],
    )
    expect(r.map((a) => [a.prix, a.reductionPromo])).toEqual([
      [10_000, null],
      [10_000, null],
    ])
  })

  it('articles pas encore comptés par l’inventaire d’ouverture : signalés', () => {
    const r = assemblerCatalogue([ligne(A), ligne(B)], new Map(), [B])
    expect(r.find((a) => a.varianteId === B)?.enInventaire).toBe(true)
    expect(r.find((a) => a.varianteId === A)?.enInventaire).toBe(false)
  })

  it('tri par produit puis format ; disponible jamais négatif ; ligne illisible écartée', () => {
    const r = assemblerCatalogue(
      [
        ligne(A, { produit: 'Perruque', libelle: '22 pouces' }),
        ligne(B, { produit: 'Perruque', libelle: '18 pouces', disponible: -2 }),
        ligne(C, { produit: 'Cils', libelle: null, sku: null }),
        { variante_id: null, produit: null },
      ],
      new Map(),
      [],
    )
    expect(r.map((a) => `${a.produit} ${a.libelle}`.trim())).toEqual([
      'Cils',
      'Perruque 18 pouces',
      'Perruque 22 pouces',
    ])
    expect(r[1]?.disponible).toBe(0)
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
