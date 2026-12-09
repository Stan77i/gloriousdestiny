import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  FILTRES_JOURNAL_VIDES,
  ecouterJournal,
  libelleActionJournal,
  lireJournal,
  marquerJournalConsulte,
} from './audit.service'

const { rpc, channel, on, subscribe, removeChannel } = vi.hoisted(() => {
  const channel = { on: vi.fn(), subscribe: vi.fn() }
  return {
    rpc: vi.fn(),
    channel,
    on: channel.on,
    subscribe: channel.subscribe,
    removeChannel: vi.fn(),
  }
})
vi.mock('@/services/supabase/client', () => ({
  supabase: () => ({ rpc, channel: vi.fn(() => channel), removeChannel }),
}))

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
    on.mockReset().mockReturnValue(channel)
    subscribe.mockReset().mockReturnValue(channel)
    removeChannel.mockReset()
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
    await marquerJournalConsulte({ source: 'agenda', evenementId: '7' })
    expect(rpc).toHaveBeenCalledWith('journal_marquer_consulte', {
      p_source: 'agenda',
      p_evenement_id: '7',
    })
  })

  it('rejette les dates impossibles, les périodes inversées et les recherches trop longues avant la RPC', async () => {
    await expect(lireJournal({ ...FILTRES_JOURNAL_VIDES, du: '2026-02-30' })).rejects.toThrow(
      'date invalide',
    )
    await expect(
      lireJournal({ ...FILTRES_JOURNAL_VIDES, du: '2026-12-10', au: '2026-12-09' }),
    ).rejects.toThrow('période invalide')
    await expect(
      lireJournal({ ...FILTRES_JOURNAL_VIDES, recherche: 'x'.repeat(201) }),
    ).rejects.toThrow('recherche trop longue')
    expect(rpc).not.toHaveBeenCalled()
  })

  it('accepte les événements de l’historique spécialisé agenda', async () => {
    rpc.mockResolvedValue({
      data: {
        ...reponse,
        evenements: [
          { ...reponse.evenements[0], source: 'agenda', module: 'agenda', entite: 'rendez_vous' },
        ],
      },
      error: null,
    })
    const resultat = await lireJournal(FILTRES_JOURNAL_VIDES)
    expect(resultat.evenements[0]?.source).toBe('agenda')
  })

  it('invalide le journal après souscription et erreur Realtime, puis se désabonne', () => {
    const onChangement = vi.fn()
    const seDesabonner = ecouterJournal(onChangement)
    expect(on).toHaveBeenCalledTimes(4)
    const callback = subscribe.mock.calls[0]?.[0] as (status: string) => void
    callback('SUBSCRIBED')
    callback('CHANNEL_ERROR')
    expect(onChangement).toHaveBeenCalledTimes(2)
    seDesabonner()
    expect(removeChannel).toHaveBeenCalledWith(channel)
  })

  it('donne un libellé lisible aux mouvements connus', () => {
    expect(libelleActionJournal('correction')).toBe('Correction de stock')
    expect(libelleActionJournal('changement_special')).toBe('changement special')
  })
})
