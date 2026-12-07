import {
  lireCout,
  lireQuantite,
  progression,
  verifierSaisieInventaire,
} from './inventaireOuverture'

describe('quantité comptée', () => {
  it('accepte 0 et les entiers jusqu’à 100 000', () => {
    expect(lireQuantite('0')).toBe(0)
    expect(lireQuantite('12')).toBe(12)
    expect(lireQuantite('1 200')).toBe(1200)
    expect(lireQuantite('100000')).toBe(100000)
  })
  it('refuse le vide, le négatif, le décimal et le trop grand', () => {
    expect(lireQuantite('')).toBeNull()
    expect(lireQuantite('-1')).toBeNull()
    expect(lireQuantite('2,5')).toBeNull()
    expect(lireQuantite('100001')).toBeNull()
    expect(lireQuantite('douze')).toBeNull()
  })
})

describe('coût d’achat facultatif', () => {
  it('laisse le coût inconnu quand le champ est vide : rien n’est inventé', () => {
    expect(lireCout('')).toBe('inconnu')
    expect(lireCout('   ')).toBe('inconnu')
  })
  it('lit un coût en FCFA', () => {
    expect(lireCout('2 500')).toBe(2500)
    expect(lireCout('0')).toBe(0)
  })
  it('refuse un coût invalide', () => {
    expect(lireCout('-5')).toBeNull()
    expect(lireCout('12.5')).toBeNull()
    expect(lireCout('1000000000')).toBeNull()
  })
})

describe('vérification d’une ligne', () => {
  it('exige une quantité, accepte l’absence de coût', () => {
    expect(verifierSaisieInventaire({ quantite: '', cout: '' }, 0).quantite).toMatch(/quantité/)
    expect(verifierSaisieInventaire({ quantite: '0', cout: '' }, 0)).toEqual({})
    expect(verifierSaisieInventaire({ quantite: '8', cout: '3000' }, 0)).toEqual({})
  })
  it('refuse une quantité inférieure aux unités réservées', () => {
    expect(verifierSaisieInventaire({ quantite: '2', cout: '' }, 3).quantite).toMatch(/Au moins 3/)
  })
  it('signale un coût invalide', () => {
    expect(verifierSaisieInventaire({ quantite: '1', cout: 'abc' }, 0).cout).toMatch(
      /vide si inconnu/,
    )
  })
})

describe('progression', () => {
  it('compte les lignes inventoriées', () => {
    const l = [{ quantiteComptee: 0 }, { quantiteComptee: null }, { quantiteComptee: 5 }]
    expect(progression(l)).toEqual({ faits: 2, total: 3, restant: 1, pourcent: 66 })
    expect(progression([])).toEqual({ faits: 0, total: 0, restant: 0, pourcent: 0 })
  })
})
