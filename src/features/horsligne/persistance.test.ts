import { QueryClient } from '@tanstack/react-query'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  ajouterOperation,
  DUREE_CACHE_MS,
  listerOperations,
  reinitialiserStockageMemoire,
  sauvegarderLecture,
  viderCacheCompte,
} from './stockage'
import { restaurerCache } from './persistance'

describe('persistance du cache hors ligne', () => {
  beforeEach(() => {
    reinitialiserStockageMemoire()
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-08T10:00:00Z'))
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('restaure une clé admin imbriquée autorisée', async () => {
    const client = new QueryClient()
    await sauvegarderLecture('compte-a', 'query:["admin","commandes",{"statut":"a_faire"}]', {
      lignes: ['commande-1'],
    })

    await restaurerCache('compte-a', client)

    expect(client.getQueryData(['admin', 'commandes', { statut: 'a_faire' }])).toEqual({
      lignes: ['commande-1'],
    })
  })

  it('ignore et nettoie une lecture expirée', async () => {
    const client = new QueryClient()
    await sauvegarderLecture('compte-a', 'query:["catalogue"]', { produits: [] })
    vi.advanceTimersByTime(DUREE_CACHE_MS + 1)

    await restaurerCache('compte-a', client)

    expect(client.getQueryData(['catalogue'])).toBeUndefined()
  })

  it('efface le cache à la déconnexion sans perdre une opération en attente', async () => {
    await sauvegarderLecture('compte-a', 'query:["catalogue"]', { produits: [] })
    await ajouterOperation({
      id: 'op-00000001',
      compteId: 'compte-a',
      type: 'depense',
      charge: { montant_fcfa: 1000 },
      creeLe: '2026-12-08T10:00:00Z',
      tentatives: 0,
      statut: 'en_attente',
    })

    await viderCacheCompte('compte-a')

    expect((await listerOperations('compte-a'))[0]?.statut).toBe('en_attente')
  })
})
