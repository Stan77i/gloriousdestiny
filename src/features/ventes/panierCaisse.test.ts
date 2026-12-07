import { act, renderHook } from '@testing-library/react'
import type { ArticleCaisse } from '@/domain/caisse'
import {
  actualiserPanier,
  CLE_PANIER,
  enregistrerPanier,
  lirePanierEnregistre,
  usePanierCaisse,
} from './panierCaisse'

function article(partiel: Partial<ArticleCaisse> = {}): ArticleCaisse {
  return {
    varianteId: 'v1',
    produit: 'Lace Glue',
    libelle: '38 ml',
    sku: 'GLUE-38',
    categorie: 'Colles',
    prix: 9_500,
    prixBase: 9_500,
    reductionPromo: null,
    disponible: 3,
    enInventaire: false,
    ...partiel,
  }
}

beforeEach(() => {
  sessionStorage.clear()
})

describe('panier de la caisse : stockage', () => {
  it('relit le panier enregistré', () => {
    enregistrerPanier([
      { varianteId: 'v1', nom: 'Lace Glue · 38 ml', prix: 9_500, quantite: 2, disponible: 3 },
    ])
    expect(lirePanierEnregistre()).toEqual([
      { varianteId: 'v1', nom: 'Lace Glue · 38 ml', prix: 9_500, quantite: 2, disponible: 3 },
    ])
  })

  it('ignore un contenu illisible ou mal formé', () => {
    sessionStorage.setItem(CLE_PANIER, '{pas du json')
    expect(lirePanierEnregistre()).toEqual([])
    sessionStorage.setItem(CLE_PANIER, JSON.stringify([{ varianteId: 'v1', quantite: -2 }]))
    expect(lirePanierEnregistre()).toEqual([])
    sessionStorage.setItem(CLE_PANIER, JSON.stringify({ lignes: [] }))
    expect(lirePanierEnregistre()).toEqual([])
  })

  it('garde une seule ligne par article', () => {
    const l = { varianteId: 'v1', nom: 'A', prix: 100, quantite: 1, disponible: 5 }
    sessionStorage.setItem(CLE_PANIER, JSON.stringify([l, { ...l, quantite: 4 }]))
    expect(lirePanierEnregistre()).toEqual([l])
  })

  it('efface le stockage quand le panier est vide', () => {
    enregistrerPanier([{ varianteId: 'v1', nom: 'A', prix: 100, quantite: 1, disponible: 5 }])
    enregistrerPanier([])
    expect(sessionStorage.getItem(CLE_PANIER)).toBeNull()
  })
})

describe('panier de la caisse : mise à jour par le catalogue', () => {
  const ligne = {
    varianteId: 'v1',
    nom: 'Lace Glue · 38 ml',
    prix: 9_500,
    quantite: 2,
    disponible: 3,
  }

  it('rend le même panier si rien ne change', () => {
    const panier = [ligne]
    expect(actualiserPanier(panier, [article()])).toBe(panier)
  })

  it('reprend le prix du jour et le disponible renvoyés par la base', () => {
    const maj = actualiserPanier(
      [ligne],
      [article({ prix: 8_000, reductionPromo: 15, disponible: 1 })],
    )
    expect(maj).toEqual([{ ...ligne, prix: 8_000, disponible: 1 }])
  })

  it('met à 0 le disponible d’un article en inventaire, épuisé ou retiré, sans le retirer', () => {
    expect(actualiserPanier([ligne], [article({ enInventaire: true })])).toEqual([
      { ...ligne, disponible: 0 },
    ])
    expect(actualiserPanier([ligne], [article({ disponible: 0 })])).toEqual([
      { ...ligne, disponible: 0 },
    ])
    expect(actualiserPanier([ligne], [])).toEqual([{ ...ligne, disponible: 0 }])
  })
})

describe('usePanierCaisse', () => {
  it('ajoute, borne au disponible, retire et vide, en enregistrant chaque geste', () => {
    const { result } = renderHook(() => usePanierCaisse())
    const a = article({ disponible: 2 })
    act(() => {
      result.current.ajouter(a)
      result.current.ajouter(a)
      result.current.ajouter(a)
    })
    expect(result.current.lignes).toEqual([
      { varianteId: 'v1', nom: 'Lace Glue · 38 ml', prix: 9_500, quantite: 2, disponible: 2 },
    ])
    expect(lirePanierEnregistre()).toEqual(result.current.lignes)

    act(() => {
      result.current.changer('v1', 50)
    })
    expect(result.current.lignes[0]?.quantite).toBe(2)
    act(() => {
      result.current.changer('v1', 1)
    })
    expect(result.current.lignes[0]?.quantite).toBe(1)

    act(() => {
      result.current.retirer('v1')
    })
    expect(result.current.lignes).toEqual([])
    expect(sessionStorage.getItem(CLE_PANIER)).toBeNull()

    act(() => {
      result.current.ajouter(a)
      result.current.vider()
    })
    expect(result.current.lignes).toEqual([])
  })

  it('refuse un article en inventaire ou épuisé', () => {
    const { result } = renderHook(() => usePanierCaisse())
    act(() => {
      result.current.ajouter(article({ enInventaire: true }))
      result.current.ajouter(article({ varianteId: 'v2', disponible: 0 }))
    })
    expect(result.current.lignes).toEqual([])
  })

  it('retrouve le panier après un rechargement', () => {
    const premier = renderHook(() => usePanierCaisse())
    act(() => {
      premier.result.current.ajouter(article())
      premier.result.current.ajouter(article({ varianteId: 'v2', produit: 'Cils', libelle: '' }))
    })
    premier.unmount()
    const second = renderHook(() => usePanierCaisse())
    expect(second.result.current.lignes.map((l) => [l.nom, l.quantite])).toEqual([
      ['Lace Glue · 38 ml', 1],
      ['Cils', 1],
    ])
  })
})
