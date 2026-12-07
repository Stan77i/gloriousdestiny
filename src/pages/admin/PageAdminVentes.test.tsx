import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import type { Role } from '@/domain/roles'
import { AuthContext, type ValeurAuth } from '@/features/auth/AuthContext'
import { ErreurApp } from '@/lib/errors/ErreurApp'
import type { FiltresVentes, VenteListe } from '@/services/ventes.service'
import { PageAdminVentes } from './PageAdminVentes'

type Resultat = { ventes: VenteListe[]; total: number; parPage: number }
const service = vi.hoisted(() => ({
  listerVentes: vi.fn<(f: FiltresVentes) => Promise<Resultat>>(),
}))
vi.mock('@/services/ventes.service', () => service)

function venteListe(p: Partial<VenteListe> = {}): VenteListe {
  return {
    id: '0b6f5a52-1d2e-4c1a-9a51-6f1c2a3b4d5e',
    reference: 'VTE-2612-0007',
    annulee: false,
    statutPaiement: 'partiel',
    date: '2026-12-07T10:00:00Z',
    total: 30_000,
    du: 30_000,
    encaisse: 10_000,
    reste: 20_000,
    nomCliente: 'Awa Traoré',
    clienteId: null,
    nbLignes: 2,
    ...p,
  }
}

function rendre(role: Role = 'ventes', adresse = '/admin/ventes') {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const auth: ValeurAuth = {
    statut: 'connecte',
    session: { user: { id: 'u1' } } as unknown as Extract<
      ValeurAuth,
      { statut: 'connecte' }
    >['session'],
    profil: { id: 'u1', nom: 'Awa', role },
    seConnecter: vi.fn(),
    seDeconnecter: vi.fn(),
  }
  const routeur = createMemoryRouter(
    [
      { path: '/admin/ventes', element: <PageAdminVentes /> },
      { path: '/admin/ventes/:id', element: <h1>Détail</h1> },
      { path: '/admin/vendre', element: <h1>Vendre</h1> },
    ],
    { initialEntries: [adresse] },
  )
  render(
    <QueryClientProvider client={client}>
      <AuthContext value={auth}>
        <RouterProvider router={routeur} />
      </AuthContext>
    </QueryClientProvider>,
  )
  return routeur
}

const dernierFiltre = () => service.listerVentes.mock.lastCall?.[0]

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-12-07T15:00:00Z'))
  service.listerVentes.mockReset()
  service.listerVentes.mockResolvedValue({ ventes: [venteListe()], total: 1, parPage: 50 })
})
afterEach(() => {
  vi.useRealTimers()
})

describe('liste des ventes', () => {
  it('ventes du jour par défaut : référence, cliente, montant, encaissé, reste', async () => {
    rendre()
    const carte = await screen.findByRole('link', { name: /Vente VTE-2612-0007/ })
    expect(dernierFiltre()).toEqual({ du: '2026-12-07', au: '2026-12-07', page: 0 })
    expect(carte).toHaveAttribute('href', '/admin/ventes/0b6f5a52-1d2e-4c1a-9a51-6f1c2a3b4d5e')
    const c = within(carte)
    expect(c.getByText('Awa Traoré')).toBeInTheDocument()
    expect(c.getByText('Payée en partie')).toBeInTheDocument()
    expect(c.getByText('Montant').nextSibling).toHaveTextContent(/30\s?000 FCFA/)
    expect(c.getByText('Encaissé').nextSibling).toHaveTextContent(/10\s?000 FCFA/)
    expect(c.getByText('Reste').nextSibling).toHaveTextContent(/20\s?000 FCFA/)
    expect(screen.getByRole('button', { name: 'Aujourd’hui' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
  })

  it('cliente de passage, vente annulée, vente à crédit', async () => {
    service.listerVentes.mockResolvedValue({
      ventes: [
        venteListe({
          id: 'a',
          reference: 'VTE-1',
          nomCliente: null,
          statutPaiement: 'paye',
          reste: 0,
          encaisse: 30_000,
        }),
        venteListe({ id: 'b', reference: 'VTE-2', annulee: true, du: 0, reste: 0, encaisse: 0 }),
        venteListe({
          id: 'c',
          reference: 'VTE-3',
          statutPaiement: 'non_paye',
          encaisse: 0,
          reste: 30_000,
        }),
      ],
      total: 3,
      parPage: 50,
    })
    rendre()
    expect(
      await screen.findByRole('link', { name: /VTE-1, cliente de passage/ }),
    ).toBeInTheDocument()
    expect(
      within(screen.getByRole('link', { name: /VTE-2,/ })).getByText('Vente annulée'),
    ).toBeInTheDocument()
    expect(
      within(screen.getByRole('link', { name: /VTE-3,/ })).getByText('À crédit'),
    ).toBeInTheDocument()
  })

  it('filtres de période et de statut, gardés dans l’adresse', async () => {
    const routeur = rendre()
    await screen.findByRole('link', { name: /VTE-2612-0007/ })
    fireEvent.click(screen.getByRole('button', { name: '7 jours' }))
    await waitFor(() => {
      expect(dernierFiltre()).toEqual({ du: '2026-12-01', au: '2026-12-07', page: 0 })
    })
    fireEvent.change(screen.getByRole('combobox', { name: 'Statut' }), {
      target: { value: 'reste' },
    })
    await waitFor(() => {
      expect(dernierFiltre()).toMatchObject({ resteAPayer: true })
    })
    expect(routeur.state.location.search).toBe('?periode=7j&statut=reste')
  })

  it('recherche par référence, nom ou téléphone (après la frappe), filtres gardés', async () => {
    const routeur = rendre('ventes', '/admin/ventes?periode=30j&statut=annulees')
    await screen.findByRole('link', { name: /VTE-2612-0007/ })
    fireEvent.change(screen.getByRole('searchbox', { name: 'Rechercher une vente' }), {
      target: { value: '0701' },
    })
    await waitFor(() => {
      expect(dernierFiltre()).toMatchObject({ recherche: '0701', statut: 'annulee' })
    })
    expect(routeur.state.location.search).toBe('?periode=30j&statut=annulees&q=0701')
  })

  it('pagination : pages de 50', async () => {
    service.listerVentes.mockResolvedValue({ ventes: [venteListe()], total: 120, parPage: 50 })
    rendre()
    expect(await screen.findByText(/120 ventes · page 1 sur 3/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Précédentes/ })).toBeDisabled()
    fireEvent.click(screen.getByRole('button', { name: /Suivantes/ }))
    await waitFor(() => {
      expect(dernierFiltre()).toMatchObject({ page: 1 })
    })
    expect(await screen.findByText(/page 2 sur 3/)).toBeInTheDocument()
  })

  it('liste vide et erreur de chargement', async () => {
    service.listerVentes.mockResolvedValueOnce({ ventes: [], total: 0, parPage: 50 })
    rendre()
    expect(await screen.findByText('Aucune vente aujourd’hui pour l’instant.')).toBeInTheDocument()
  })

  it('erreur de chargement : message et réessai', async () => {
    service.listerVentes.mockRejectedValueOnce(new ErreurApp('reseau'))
    rendre()
    fireEvent.click(await screen.findByRole('button', { name: 'Réessayer' }))
    expect(await screen.findByRole('link', { name: /VTE-2612-0007/ })).toBeInTheDocument()
  })

  it.each<[Role, boolean]>([
    ['owner', true],
    ['admin', true],
    ['ventes', true],
  ])('rôle %s : bouton « Nouvelle vente » %s', async (role, visible) => {
    rendre(role)
    await screen.findByRole('link', { name: /VTE-2612-0007/ })
    expect(Boolean(screen.queryByRole('link', { name: 'Nouvelle vente' }))).toBe(visible)
  })
})
