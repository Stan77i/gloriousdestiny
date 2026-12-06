import { bornesVersement, lireMontant, montantPropose, verifierVersement } from './versements'

const fcfa = (n: number) => `${n} FCFA`
const modes = [
  { code: 'especes', exigeReference: false },
  { code: 'wave', exigeReference: true },
]
// Commande de 50 000 FCFA : 20 000 déjà reçus.
const partielle = { solde: 30000, recu: 20000, tropPercu: 0 }
// Commande annulée après 50 000 reçus : tout est à rendre.
const annulee = { solde: 0, recu: 50000, tropPercu: 50000 }

describe('montants des versements', () => {
  it('borne un versement reçu au reste à recevoir', () => {
    expect(bornesVersement(partielle, 'encaissement')).toEqual({ min: 1, max: 30000 })
    expect(montantPropose(partielle, 'encaissement')).toBe(30000)
  })
  it('borne un remboursement entre le trop-perçu et l’argent reçu', () => {
    expect(bornesVersement(annulee, 'remboursement')).toEqual({ min: 50000, max: 50000 })
    expect(montantPropose(annulee, 'remboursement')).toBe(50000)
    expect(montantPropose(partielle, 'remboursement')).toBeNull()
  })
  it('lit les montants saisis avec ou sans espaces', () => {
    expect(lireMontant('20 000')).toBe(20000)
    expect(lireMontant('20\u202f000')).toBe(20000)
    expect(lireMontant('20000')).toBe(20000)
    expect(lireMontant('0')).toBeNull()
    expect(lireMontant('-5')).toBeNull()
    expect(lireMontant('12,5')).toBeNull()
    expect(lireMontant('20.000')).toBeNull()
    expect(lireMontant('')).toBeNull()
  })
})

describe('saisie d’un versement', () => {
  const base = { sens: 'encaissement' as const, mode: 'especes', reference: '' }
  it('accepte 20 000 puis 30 000 sur 50 000', () => {
    expect(
      verifierVersement({ ...base, montant: '20000' }, { ...partielle, solde: 50000 }, modes, fcfa),
    ).toEqual({})
    expect(verifierVersement({ ...base, montant: '30000' }, partielle, modes, fcfa)).toEqual({})
  })
  it('refuse un dépassement du reste à recevoir', () => {
    expect(
      verifierVersement({ ...base, montant: '60000' }, partielle, modes, fcfa).montant,
    ).toContain('30000 FCFA')
  })
  it('exige la référence pour Wave, pas pour les espèces', () => {
    expect(
      verifierVersement({ ...base, mode: 'wave', montant: '1000' }, partielle, modes, fcfa)
        .reference,
    ).toBeDefined()
    expect(
      verifierVersement(
        { ...base, mode: 'wave', montant: '1000', reference: 'WV-1' },
        partielle,
        modes,
        fcfa,
      ),
    ).toEqual({})
  })
  it('refuse un mode absent de la liste des modes actifs', () => {
    expect(
      verifierVersement({ ...base, mode: 'mobile_money', montant: '1000' }, partielle, modes, fcfa)
        .mode,
    ).toBeDefined()
  })
  it('impose de rendre au moins le trop-perçu', () => {
    const r = { sens: 'remboursement' as const, mode: 'wave', reference: '' }
    expect(verifierVersement({ ...r, montant: '20000' }, annulee, modes, fcfa).montant).toContain(
      'trop-perçu',
    )
    expect(verifierVersement({ ...r, montant: '50000' }, annulee, modes, fcfa)).toEqual({})
  })
  it('signale qu’il ne reste rien à recevoir', () => {
    expect(verifierVersement({ ...base, montant: '1' }, annulee, modes, fcfa).montant).toBe(
      'Rien ne reste à recevoir.',
    )
  })
})
