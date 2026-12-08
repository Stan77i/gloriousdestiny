import { beforeEach, describe, expect, it, vi } from 'vitest'
import { listerOperations, reinitialiserStockageMemoire } from '@/features/horsligne/stockage'
import { enregistrerVersement } from './versements.service'

vi.mock('@/services/supabase/client', () => ({
  supabase: vi.fn(),
}))

describe('versements hors ligne', () => {
  beforeEach(() => {
    reinitialiserStockageMemoire()
    Object.defineProperty(navigator, 'onLine', { configurable: true, value: false })
  })

  it('conserve un versement et sa clé jusqu’au retour du réseau', async () => {
    const resultat = await enregistrerVersement({
      compteId: 'compte-a',
      commandeId: 'commande-1',
      sens: 'encaissement',
      montant: 5000,
      mode: 'especes',
      cle: 'versement-cle-1',
    })

    expect(resultat).toEqual({ statut: 'en_attente', cleIdempotence: 'versement-cle-1' })
    expect((await listerOperations('compte-a'))[0]).toMatchObject({
      type: 'versement',
      statut: 'en_attente',
      charge: { commande_id: 'commande-1', cle_idempotence: 'versement-cle-1' },
    })
  })
})
