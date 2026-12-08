import { beforeEach, describe, expect, it, vi } from 'vitest'
import { listerOperations, reinitialiserStockageMemoire } from '@/features/horsligne/stockage'
import { operationsStock } from './stock.service'

vi.mock('@/services/supabase/client', () => ({
  supabase: vi.fn(),
}))

describe('réceptions hors ligne', () => {
  beforeEach(() => {
    reinitialiserStockageMemoire()
    Object.defineProperty(navigator, 'onLine', { configurable: true, value: false })
  })

  it('conserve une réception et sa clé jusqu’au retour du réseau', async () => {
    const resultat = await operationsStock.receptionner({
      compteId: 'compte-a',
      cle: 'reception-cle-1',
      fournisseurId: null,
      referenceFournisseur: 'BL-1',
      lignes: [{ varianteId: 'variante-1', quantite: 3, coutUnitaire: null }],
    })

    expect(resultat).toEqual({ statut: 'en_attente', cleIdempotence: 'reception-cle-1' })
    expect((await listerOperations('compte-a'))[0]).toMatchObject({
      type: 'reception',
      statut: 'en_attente',
      charge: { cle_idempotence: 'reception-cle-1' },
    })
  })
})
