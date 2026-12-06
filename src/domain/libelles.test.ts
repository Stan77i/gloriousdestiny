import { describe, expect, it } from 'vitest'
import { TYPE_MOUVEMENT } from '@/features/stock-admin/libelles'
import { MODE_PAIEMENT, STATUT_PAIEMENT } from './libelles'
import { MODES_PAIEMENT, STATUTS_PAIEMENT, TYPES_MOUVEMENT } from './statuts'

/** Chaque valeur autorisée par la base a un libellé : un journal ou une commande ne s'affiche jamais à moitié. */
describe('libellés des valeurs de la base', () => {
  it('nomme chaque statut de paiement, dont le paiement partiel', () => {
    for (const s of STATUTS_PAIEMENT) expect(STATUT_PAIEMENT[s].libelle).toBeTruthy()
    expect(STATUT_PAIEMENT.partiel.libelle).toBe('Payée en partie')
  })
  it('nomme chaque mode de paiement', () => {
    for (const m of MODES_PAIEMENT) expect(MODE_PAIEMENT[m]).toBeTruthy()
  })
  it('nomme chaque type de mouvement de stock, dont la vente en boutique', () => {
    for (const t of TYPES_MOUVEMENT) expect(TYPE_MOUVEMENT[t].libelle).toBeTruthy()
    expect(TYPE_MOUVEMENT.vente_comptoir.libelle).toBe('Vente boutique')
  })
})
