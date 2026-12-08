import { beforeEach, describe, expect, it, vi } from 'vitest'
import { listerOperations, reinitialiserStockageMemoire } from '@/features/horsligne/stockage'
import { enregistrerDepense } from './depenses.service'

vi.mock('@/services/supabase/client', () => ({
  supabase: vi.fn(),
}))

describe('service Dépenses hors ligne', () => {
  beforeEach(() => {
    reinitialiserStockageMemoire()
    Object.defineProperty(navigator, 'onLine', { configurable: true, value: false })
  })

  it('met en file une dépense sans la déclarer confirmée', async () => {
    const resultat = await enregistrerDepense({
      compteId: 'compte-a',
      cleIdempotence: 'depense-cle-1',
      montantFcfa: 12500,
      categorie: 'loyer',
      dateDepense: '2026-12-08',
      mode: 'especes',
      description: 'Test hors ligne',
    })

    expect(resultat).toEqual({ statut: 'en_attente', cleIdempotence: 'depense-cle-1' })
    expect((await listerOperations('compte-a')).map((operation) => operation.statut)).toEqual([
      'en_attente',
    ])
  })

  it('réutilise la clé et remplace l’opération au lieu de créer un doublon', async () => {
    const depense = {
      compteId: 'compte-a',
      cleIdempotence: 'depense-cle-2',
      montantFcfa: 5000,
      categorie: 'fournitures',
      dateDepense: '2026-12-08',
      mode: 'especes',
    }

    await enregistrerDepense(depense)
    await enregistrerDepense({ ...depense, montantFcfa: 6000 })

    const operations = await listerOperations('compte-a')
    expect(operations).toHaveLength(1)
    expect(operations[0]?.charge['montant_fcfa']).toBe(6000)
  })
})
