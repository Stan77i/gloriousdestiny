import {
  aDesErreurs,
  ajouterAuPanier,
  calculerPanier,
  changerQuantite,
  lireStockInsuffisant,
  monnaieARendre,
  raisonIndisponible,
  remiseAutorisee,
  remiseEnFcfa,
  remiseMaximale,
  resteAPayer,
  retirerDuPanier,
  SANS_REMISE,
  verifierVente,
  type ArticleCaisse,
  type ClienteVente,
  type LignePanierCaisse,
  type Remise,
  type SaisiePaiement,
} from './caisse'

const article = (x: Partial<ArticleCaisse> = {}): ArticleCaisse => ({
  varianteId: 'v1',
  produit: 'Lace Glue',
  libelle: '38 ml',
  sku: 'LG-38',
  categorie: 'Produits',
  prix: 10_000,
  prixBase: 10_000,
  reductionPromo: null,
  disponible: 3,
  enInventaire: false,
  ...x,
})

const formater = (n: number) => `${String(n)} FCFA`
const MODES = [
  { code: 'especes', exigeReference: false },
  { code: 'wave', exigeReference: true },
]
const especes = (montant: string): SaisiePaiement => ({ mode: 'especes', montant, reference: '' })

function controle(o: {
  panier?: LignePanierCaisse[]
  remise?: Remise
  plafond?: number
  remiseLibre?: boolean
  paiements?: SaisiePaiement[]
  cliente?: ClienteVente
}) {
  const panier = o.panier ?? ajouterAuPanier([], article())
  return verifierVente({
    panier,
    totaux: calculerPanier(panier, o.remise ?? SANS_REMISE),
    plafondPourcent: o.plafond ?? 20,
    remiseLibre: o.remiseLibre ?? false,
    paiements: o.paiements ?? [especes('10000')],
    modes: MODES,
    cliente: o.cliente ?? { type: 'aucune' },
    formater,
  })
}

describe('panier de caisse', () => {
  it('ajoute une ligne par article, puis augmente sa quantité', () => {
    let p = ajouterAuPanier([], article())
    p = ajouterAuPanier(p, article())
    expect(p).toEqual([
      { varianteId: 'v1', nom: 'Lace Glue · 38 ml', prix: 10_000, quantite: 2, disponible: 3 },
    ])
  })

  it('ne dépasse jamais le disponible', () => {
    let p: LignePanierCaisse[] = []
    for (let i = 0; i < 5; i++) p = ajouterAuPanier(p, article())
    expect(p[0]?.quantite).toBe(3)
    expect(changerQuantite(p, 'v1', 99)[0]?.quantite).toBe(3)
  })

  it('refuse un article en cours d’inventaire ou épuisé', () => {
    expect(raisonIndisponible(article({ enInventaire: true }))).toBe('inventaire')
    expect(raisonIndisponible(article({ disponible: 0 }))).toBe('epuise')
    expect(ajouterAuPanier([], article({ enInventaire: true }))).toEqual([])
    expect(ajouterAuPanier([], article({ disponible: 0 }))).toEqual([])
  })

  it('quantité 0 ou retrait : la ligne disparaît (geste inverse de l’ajout)', () => {
    const p = ajouterAuPanier([], article())
    expect(changerQuantite(p, 'v1', 0)).toEqual([])
    expect(retirerDuPanier(p, 'v1')).toEqual([])
  })

  it('prix du jour : la promotion est appliquée', () => {
    const p = ajouterAuPanier([], article({ prix: 8_000, prixBase: 10_000, reductionPromo: 20 }))
    expect(calculerPanier(p, SANS_REMISE).total).toBe(8_000)
  })
})

describe('remise globale', () => {
  const p = changerQuantite(ajouterAuPanier([], article()), 'v1', 3) // 30 000 FCFA

  it('en FCFA ou en %, bornée au sous-total', () => {
    expect(remiseEnFcfa({ type: 'fcfa', valeur: 5_000 }, 30_000)).toBe(5_000)
    expect(remiseEnFcfa({ type: 'pourcent', valeur: 10 }, 30_000)).toBe(3_000)
    expect(remiseEnFcfa({ type: 'fcfa', valeur: 50_000 }, 30_000)).toBe(30_000)
    expect(remiseEnFcfa({ type: 'pourcent', valeur: 150 }, 30_000)).toBe(30_000)
    expect(remiseEnFcfa({ type: 'fcfa', valeur: -10 }, 30_000)).toBe(0)
  })

  it('en %, arrondie à l’inférieur : jamais plus que le pourcentage annoncé', () => {
    expect(remiseEnFcfa({ type: 'pourcent', valeur: 20 }, 9_999)).toBe(1_999)
  })

  it('totaux', () => {
    expect(calculerPanier(p, { type: 'pourcent', valeur: 10 })).toEqual({
      sousTotal: 30_000,
      remise: 3_000,
      total: 27_000,
      remisePourcent: 10,
    })
  })

  it('plafond de 20 % : 19 % et 20 % passent, 21 % est refusé à la vendeuse', () => {
    const t = (pc: number) => calculerPanier(p, { type: 'pourcent', valeur: pc })
    expect(remiseAutorisee(t(19), 20, false)).toBe(true)
    expect(remiseAutorisee(t(20), 20, false)).toBe(true)
    expect(remiseAutorisee(t(21), 20, false)).toBe(false)
  })

  it('21 % accepté pour la propriétaire ou l’administration (remise libre)', () => {
    expect(remiseAutorisee(calculerPanier(p, { type: 'pourcent', valeur: 21 }), 20, true)).toBe(
      true,
    )
  })

  it('même calcul que la base, au franc près', () => {
    // 6 000 sur 30 000 = 20 % exactement : accepté ; 6 001 : refusé.
    expect(remiseAutorisee({ sousTotal: 30_000, total: 24_000 }, 20, false)).toBe(true)
    expect(remiseAutorisee({ sousTotal: 30_000, total: 23_999 }, 20, false)).toBe(false)
    expect(remiseMaximale(30_000, 20)).toBe(6_000)
  })
})

describe('contrôle avant confirmation', () => {
  it('vente simple, espèces, montant exact : rien à signaler', () => {
    expect(aDesErreurs(controle({}))).toBe(false)
  })

  it('panier vide', () => {
    expect(controle({ panier: [], paiements: [] }).panier).toBeDefined()
  })

  it('remise au-delà du plafond : message clair avec le maximum', () => {
    const e = controle({ remise: { type: 'pourcent', valeur: 21 }, paiements: [especes('7900')] })
    expect(e.remise).toContain('au plus 2000 FCFA')
    expect(
      controle({
        remise: { type: 'pourcent', valeur: 21 },
        paiements: [especes('7900')],
        remiseLibre: true,
      }).remise,
    ).toBeUndefined()
  })

  it('total payé supérieur au total : refusé', () => {
    expect(controle({ paiements: [especes('6000'), especes('5000')] }).paiements).toContain(
      '10000 FCFA',
    )
  })

  it('vente à crédit sans nom : refusée ; avec un nom libre ou une cliente : acceptée', () => {
    const credit = [especes('4000')]
    expect(controle({ paiements: credit }).cliente).toContain('nom de la cliente')
    expect(controle({ paiements: [] }).cliente).toBeDefined()
    expect(
      controle({ paiements: credit, cliente: { type: 'libre', nom: ' ' } }).cliente,
    ).toBeDefined()
    expect(
      aDesErreurs(controle({ paiements: credit, cliente: { type: 'libre', nom: 'Awa' } })),
    ).toBe(false)
    expect(
      aDesErreurs(controle({ paiements: credit, cliente: { type: 'existante', id: 'c1' } })),
    ).toBe(false)
  })

  it('nouvelle cliente : nom et téléphone obligatoires', () => {
    expect(
      controle({ cliente: { type: 'nouvelle', nom: 'Awa', telephone: '' } }).cliente,
    ).toBeDefined()
    expect(
      aDesErreurs(controle({ cliente: { type: 'nouvelle', nom: 'Awa', telephone: '690000001' } })),
    ).toBe(false)
  })

  it('paiements : mode, montant entier, référence exigée par le mode, 5 au plus', () => {
    const e = controle({
      paiements: [
        { mode: '', montant: '1000', reference: '' },
        { mode: 'especes', montant: '10,5', reference: '' },
        { mode: 'wave', montant: '1000', reference: '' },
      ],
      cliente: { type: 'libre', nom: 'Awa' },
    })
    expect(e.lignesPaiement?.[0]?.mode).toBeDefined()
    expect(e.lignesPaiement?.[1]?.montant).toBeDefined()
    expect(e.lignesPaiement?.[2]?.reference).toBeDefined()
    expect(controle({ paiements: Array.from({ length: 6 }, () => especes('1')) }).paiements).toBe(
      'Au plus 5 paiements.',
    )
  })

  it('quantité au-delà du disponible connu', () => {
    const p = [{ varianteId: 'v1', nom: 'x', prix: 1000, quantite: 4, disponible: 3 }]
    expect(controle({ panier: p, paiements: [especes('4000')] }).panier).toBeDefined()
  })
})

describe('paiement', () => {
  it('reste à payer et monnaie à rendre', () => {
    expect(resteAPayer(10_000, [especes('4 000'), especes('1000')])).toBe(5_000)
    expect(resteAPayer(10_000, [especes('12000')])).toBe(0)
    expect(monnaieARendre(10_000, 8_500)).toBe(1_500)
    expect(monnaieARendre(5_000, 8_500)).toBe(0)
  })
})

describe('refus de la base', () => {
  it('lit le détail d’un stock insuffisant', () => {
    expect(
      lireStockInsuffisant('STOCK_INSUFFISANT: Lace Glue · 38 ml : 3 demandé(s), 1 disponible(s)'),
    ).toEqual({ article: 'Lace Glue · 38 ml', demande: 3, disponible: 1 })
    expect(lireStockInsuffisant('STOCK_INSUFFISANT: variante x')).toBeNull()
    expect(lireStockInsuffisant(undefined)).toBeNull()
  })
})
