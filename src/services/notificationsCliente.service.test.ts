import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  lireNotificationsCliente,
  marquerNotificationsClienteLues,
  versNotifCliente,
} from './notificationsCliente.service'
import { supabase } from '@/services/supabase/client'

vi.mock('@/services/supabase/client', () => ({ supabase: vi.fn() }))

const rpc = vi.fn()

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(supabase).mockReturnValue({ rpc } as never)
})

describe('notifications clientes persistantes', () => {
  it('convertit une notification serveur sans inventer de données', () => {
    const notification = versNotifCliente({
      id: 42,
      type: 'rendez_vous',
      categorie: 'transactionnelle',
      priorite: 'haute',
      titre: 'Rendez-vous confirmé',
      corps: 'Votre rendez-vous est confirmé.',
      lien: '/rendez-vous/RDV-42',
      donnees: { reference: 'RDV-42' },
      created_at: '2026-12-10T10:00:00.000Z',
      lu_at: null,
    })

    expect(notification).toMatchObject({
      cle: 'serveur:42',
      type: 'rdv',
      titre: 'Rendez-vous confirmé',
      lien: '/rendez-vous/RDV-42',
      lue: false,
      id: 42,
    })
  })

  it('lit et valide la réponse RPC', async () => {
    rpc.mockResolvedValueOnce({
      data: [
        {
          id: 7,
          type: 'commande',
          categorie: 'transactionnelle',
          priorite: 'haute',
          titre: 'Commande confirmée',
          corps: 'Commande CMD-7 confirmée.',
          lien: '/commande/CMD-7',
          donnees: { reference: 'CMD-7' },
          created_at: '2026-12-10T10:00:00.000Z',
          lu_at: '2026-12-10T11:00:00.000Z',
        },
      ],
      error: null,
    })

    await expect(lireNotificationsCliente('+237690000000', 20)).resolves.toEqual([
      expect.objectContaining({ cle: 'serveur:7', lue: true, type: 'commande' }),
    ])
    expect(rpc).toHaveBeenCalledWith('notifications_clientes_lire', {
      p_telephone: '+237690000000',
      p_limite: 20,
    })
  })

  it('marque uniquement les identifiants demandés', async () => {
    rpc.mockResolvedValueOnce({ data: null, error: null })

    await marquerNotificationsClienteLues('+237690000000', [3, 8])

    expect(rpc).toHaveBeenCalledWith('notifications_clientes_marquer_lues', {
      p_telephone: '+237690000000',
      p_ids: [3, 8],
    })
  })
})
