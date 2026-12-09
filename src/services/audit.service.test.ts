import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  FILTRES_JOURNAL_VIDES,
  libelleActionJournal,
  lireJournal,
  marquerJournalConsulte,
} from './audit.service'

const { rpc } = vi.hoisted(() => ({ rpc: vi.fn() }))
vi.mock('@/services/supabase/client', () => ({ supabase: () => ({ rpc }) }))

const reponse = {
  total: 1,
  page: 1,
  limite: 30,
  evenements: [
    {
      source: 'audit',
      evenement_id: '42',
      action: 'update',
      module: 'catalogue',
      entite: 'produits',
      entite_id: 'produit-1',
      auteur_id: 'user-1',
      auteur_nom: 'Membre test',
      origine: 'humaine',
      avant: { prix_fcfa: 2500 },
      apres: { prix_fcfa: 3000 },
      created_at: '2026-12-09T09:00:00Z',
      lu_at: null,
    },
  ],
  auteurs: [{ id: 'user-1', nom: 'Membre test' }],
}

describe('service du journal centralisé', () => {
  beforeEach(() => {
    rpc.mockReset()
  })

  it('envoie les filtres à la RPC et valide les snapshots retournés', async () => {
    rpc.mockResolvedValue({ data: reponse, error: null })
    const resultat = await lireJournal({
      ...FILTRES_JOURNAL_VIDES,
      vue: 'complet',
      module: 'catalogue',
      auteur: 'user-1',
      du: '2026-12-01',
      au: '2026-12-09',
      recherche: 'prix',
      page: 2,
    })

    expect(rpc).toHaveBeenCalledWith('journal_centralise', {
      p_vue: 'complet',
      p_module: 'catalogue',
      p_auteur: 'user-1',
      p_du: '2026-12-01',
      p_au: '2026-12-09',
      p_recherche: 'prix',
      p_page: 2,
      p_limite: 30,
    })
    expect(resultat.evenements[0]?.avant).toEqual({ prix_fcfa: 2500 })
    expect(resultat.evenements[0]?.apres).toEqual({ prix_fcfa: 3000 })
  })

  it('persiste le statut consulté via la RPC séparée', async () => {
    rpc.mockResolvedValue({ data: null, error: null })
    await marquerJournalConsulte({ source: 'stock', evenementId: '7' })
    expect(rpc).toHaveBeenCalledWith('journal_marquer_consulte', {
      p_source: 'stock',
      p_evenement_id: '7',
    })
  })

  it('donne un libellé lisible aux mouvements connus', () => {
    expect(libelleActionJournal('correction')).toBe('Correction de stock')
    expect(libelleActionJournal('changement_special')).toBe('changement special')
  })
})
