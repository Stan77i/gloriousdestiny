import type { LignePanierCaisse } from '@/domain/caisse'
import {
  bilanEncaissement,
  construireVente,
  montantsEffectifs,
  paiementInitial,
  peutAjouterPaiement,
  type PaiementSaisi,
} from './encaissement'

const panier: LignePanierCaisse[] = [
  { varianteId: 'v1', nom: 'A', prix: 9_500, quantite: 2, disponible: 5 },
  { varianteId: 'v2', nom: 'B', prix: 3_000, quantite: 1, disponible: 5 },
]
const auto = (mode = 'especes'): PaiementSaisi => ({
  mode,
  montant: null,
  reference: '',
  auto: true,
})
const fixe = (montant: number, mode = 'especes', reference = ''): PaiementSaisi => ({
  mode,
  montant,
  reference,
  auto: false,
})
const MODES = [
  { code: 'wave', libelle: 'Wave', exigeReference: false },
  { code: 'especes', libelle: 'Espèces', exigeReference: false },
]

describe('encaissement : paiement proposé', () => {
  it('propose les espèces, sinon le premier mode actif', () => {
    expect(paiementInitial(MODES)).toEqual(auto('especes'))
    expect(paiementInitial(MODES.slice(0, 1))).toEqual(auto('wave'))
  })

  it('le paiement automatique prend ce qui reste après les montants saisis', () => {
    expect(montantsEffectifs([auto()], 22_000)).toEqual([22_000])
    expect(montantsEffectifs([fixe(10_000), auto('wave')], 22_000)).toEqual([10_000, 12_000])
    expect(montantsEffectifs([fixe(30_000), auto('wave')], 22_000)).toEqual([30_000, 0])
  })

  it('au plus 5 paiements', () => {
    expect(peutAjouterPaiement(Array.from({ length: 4 }, () => auto()))).toBe(true)
    expect(peutAjouterPaiement(Array.from({ length: 5 }, () => auto()))).toBe(false)
  })
})

describe('encaissement : bilan', () => {
  it('total, remise en FCFA ou en %, encaissé, reste', () => {
    const b = bilanEncaissement(panier, { type: 'fcfa', valeur: 2_000 }, [fixe(15_000)], null)
    expect(b.totaux).toMatchObject({ sousTotal: 22_000, remise: 2_000, total: 20_000 })
    expect(b.encaisse).toBe(15_000)
    expect(b.reste).toBe(5_000)

    const p = bilanEncaissement(panier, { type: 'pourcent', valeur: 10 }, [auto()], null)
    expect(p.totaux).toMatchObject({ remise: 2_200, total: 19_800 })
    expect(p.encaisse).toBe(19_800)
    expect(p.reste).toBe(0)
  })

  it('monnaie à rendre sur les seules espèces, et ce qui manque', () => {
    const b = bilanEncaissement(
      panier,
      { type: 'fcfa', valeur: 0 },
      [fixe(12_000), auto('wave')],
      20_000,
    )
    expect(b.especes).toBe(12_000)
    expect(b.monnaie).toBe(8_000)
    expect(b.manque).toBe(0)
    const court = bilanEncaissement(panier, { type: 'fcfa', valeur: 0 }, [auto()], 20_000)
    expect(court.monnaie).toBe(0)
    expect(court.manque).toBe(2_000)
    // Sans montant donné : pas de monnaie.
    expect(bilanEncaissement(panier, { type: 'fcfa', valeur: 0 }, [auto()], null).monnaie).toBe(0)
  })

  it('vente à crédit : rien d’encaissé', () => {
    const b = bilanEncaissement(panier, { type: 'fcfa', valeur: 0 }, [], null)
    expect(b.encaisse).toBe(0)
    expect(b.reste).toBe(22_000)
  })
})

describe('encaissement : corps envoyé', () => {
  it('n’envoie ni prix ni total : articles, quantités, remise, cliente, paiements', () => {
    const b = bilanEncaissement(panier, { type: 'pourcent', valeur: 5 }, [], null)
    const v = construireVente(panier, b, { type: 'libre', nom: 'Awa' }, [
      fixe(10_000, 'especes'),
      fixe(5_000, 'om', ' OM-77 '),
    ])
    expect(v).toEqual({
      lignes: [
        { varianteId: 'v1', quantite: 2 },
        { varianteId: 'v2', quantite: 1 },
      ],
      remise: 1_100,
      cliente: { type: 'libre', nom: 'Awa' },
      paiements: [
        { mode: 'especes', montant: 10_000, reference: undefined },
        { mode: 'om', montant: 5_000, reference: 'OM-77' },
      ],
    })
    expect(JSON.stringify(v)).not.toMatch(/prix|total/)
  })
})
