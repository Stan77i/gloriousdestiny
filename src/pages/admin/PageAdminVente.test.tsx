import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, within } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { ErreurApp } from '@/lib/errors/ErreurApp'
import type { Vente } from '@/services/ventes.service'
import { venteTest } from '@/test/ventes'
import { PageAdminVente } from './PageAdminVente'

const service = vi.hoisted(() => ({
  obtenirVente: vi.fn<(id: string) => Promise<Vente>>(),
  recuVente: vi.fn<(id: string) => Promise<string>>(),
}))
vi.mock('@/services/ventes.service', () => service)

const ID = venteTest().id

function rendre() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const routeur = createMemoryRouter(
    [
      { path: '/admin/ventes/:id', element: <PageAdminVente /> },
      { path: '/admin/ventes', element: <h1>Ventes</h1> },
    ],
    { initialEntries: [`/admin/ventes/${ID}`] },
  )
  render(
    <QueryClientProvider client={client}>
      <RouterProvider router={routeur} />
    </QueryClientProvider>,
  )
}

beforeEach(() => {
  service.obtenirVente.mockReset()
  service.recuVente.mockReset()
  service.recuVente.mockResolvedValue('Reçu VTE-2612-0007')
})

describe('détail d’une vente : reçu', () => {
  it('affiche le reçu de la vente lue en base, avec WhatsApp et impression', async () => {
    service.obtenirVente.mockResolvedValue(
      venteTest({ encaisse: 0, reste: 30_000, statutPaiement: 'non_paye', paiements: [] }),
    )
    rendre()
    const recu = await screen.findByRole('article', { name: 'Reçu VTE-2612-0007' })
    expect(service.obtenirVente).toHaveBeenCalledWith(ID)
    expect(within(recu).getByText('À crédit')).toBeInTheDocument()
    expect(await screen.findByRole('link', { name: /Envoyer par WhatsApp/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Imprimer' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Toutes les ventes/ })).toHaveAttribute(
      'href',
      '/admin/ventes',
    )
  })

  it('le reçu reste visible si son texte WhatsApp ne se charge pas', async () => {
    service.obtenirVente.mockResolvedValue(venteTest())
    service.recuVente.mockRejectedValue(new ErreurApp('reseau'))
    rendre()
    expect(await screen.findByText('Texte du reçu indisponible')).toBeInTheDocument()
    expect(screen.getByRole('article', { name: 'Reçu VTE-2612-0007' })).toBeInTheDocument()
  })

  it('erreur de chargement : message et réessai', async () => {
    service.obtenirVente.mockRejectedValueOnce(new ErreurApp('reseau'))
    service.obtenirVente.mockResolvedValueOnce(venteTest())
    rendre()
    const alerte = await screen.findByRole('alert')
    within(alerte).getByRole('button', { name: 'Réessayer' }).click()
    expect(await screen.findByRole('article', { name: /Reçu/ })).toBeInTheDocument()
  })

  it('vente introuvable', async () => {
    service.obtenirVente.mockRejectedValue(new ErreurApp('introuvable'))
    rendre()
    expect(await screen.findByText('Vente introuvable')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Réessayer' })).not.toBeInTheDocument()
  })
})
