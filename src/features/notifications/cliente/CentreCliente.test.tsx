import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { CentreCliente } from './CentreCliente'

const mocks = vi.hoisted(() => ({
  naviguer: vi.fn(),
  marquerLues: vi.fn(),
  marquerServeur: vi.fn(),
  activerAlerte: vi.fn(),
  useNotifications: vi.fn(),
}))

vi.mock('react-router', () => ({ useNavigate: () => mocks.naviguer }))
vi.mock('./memoire', () => ({
  TYPES_CLIENTE: ['commande', 'rdv', 'stock', 'nouveaute', 'panier'],
  basculerType: vi.fn(),
  marquerLues: mocks.marquerLues,
  toutOublier: vi.fn(),
}))
vi.mock('../navigateur', () => ({
  activerAlerteNavigateur: mocks.activerAlerte,
  alerteNavigateurActive: () => false,
}))
vi.mock('./useNotificationsCliente', () => ({ useNotificationsCliente: mocks.useNotifications }))
vi.mock('@/services/notificationsCliente.service', () => ({
  marquerNotificationsClienteLues: mocks.marquerServeur,
}))

describe('CentreCliente', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    HTMLDialogElement.prototype.showModal = function () {
      this.open = true
    }
    HTMLDialogElement.prototype.close = function () {
      this.open = false
    }
    mocks.useNotifications.mockReturnValue({
      toutes: [
        {
          cle: 'serveur:12',
          type: 'commande',
          titre: 'Commande confirmée',
          corps: 'Commande CMD-12 confirmée.',
          lien: '/commande/CMD-12',
          date: '2026-12-10T10:00:00.000Z',
          persistante: true,
          id: 12,
          lue: false,
        },
      ],
      nonLues: [
        {
          cle: 'serveur:12',
          type: 'commande',
          titre: 'Commande confirmée',
          corps: 'Commande CMD-12 confirmée.',
          lien: '/commande/CMD-12',
          date: '2026-12-10T10:00:00.000Z',
          persistante: true,
          id: 12,
          lue: false,
        },
      ],
      etat: {
        suivis: [
          { type: 'commande', reference: 'CMD-12', telephone: '+237690000000', ajouteLe: '' },
        ],
        alertes: [],
        lues: [],
        coupes: [],
        premiereVisite: '2026-12-01T00:00:00.000Z',
      },
    })
  })

  it('affiche et marque comme lue une notification serveur', async () => {
    render(<CentreCliente />)
    fireEvent.click(screen.getByRole('button', { name: /notifications, 1 non lue/i }))
    expect(await screen.findByText('Commande confirmée')).toBeInTheDocument()

    fireEvent.click(screen.getByText('Commande confirmée'))

    expect(mocks.marquerLues).toHaveBeenCalledWith(['serveur:12'])
    expect(mocks.marquerServeur).toHaveBeenCalledWith('+237690000000', [12])
    expect(mocks.naviguer).toHaveBeenCalledWith('/commande/CMD-12')
  })
})
