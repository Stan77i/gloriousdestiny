import { QueryClient } from '@tanstack/react-query'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DUREE_CACHE_MS, reinitialiserStockageMemoire, sauvegarderLecture } from './stockage'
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
})
