import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import type { Role } from '@/domain/roles'
import { AccesRapides } from './AccesRapides'

const inventaire = vi.hoisted(() => ({
  inventaireEnCours: vi.fn(() => Promise.resolve(true)),
  articlesACompter: vi.fn(() => Promise.resolve(['v1', 'v2', 'v3'])),
}))
vi.mock('@/services/inventaireOuverture.service', () => inventaire)

function afficher(role: Role) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <AccesRapides role={role} />
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

const lien = (nom: RegExp) => screen.queryByRole('link', { name: nom })

describe('accès rapides de l’espace équipe', () => {
  it('propriétaire : inventaire en cours mis en avant, produits, prix, commandes', async () => {
    afficher('owner')
    expect(await screen.findByText(/3 articles à compter/)).toBeInTheDocument()
    expect(lien(/Inventaire d’ouverture/)).toHaveAttribute('href', '/admin/stock/ouverture')
    expect(lien(/Ajouter un produit/)).toHaveAttribute(
      'href',
      '/admin/stock?vue=inventaire&action=nouveau-produit',
    )
    expect(lien(/Produits et quantités/)).toBeInTheDocument()
    expect(lien(/Prix et visibilité/)).toBeInTheDocument()
    expect(lien(/Commandes/)).toBeInTheDocument()
  })

  it('rôle stock : les produits, sans inventaire d’ouverture ni prix', () => {
    afficher('stock')
    expect(lien(/Ajouter un produit/)).toBeInTheDocument()
    expect(lien(/Inventaire d’ouverture/)).not.toBeInTheDocument()
    expect(lien(/Prix et visibilité/)).not.toBeInTheDocument()
    expect(lien(/Commandes/)).not.toBeInTheDocument()
  })

  it('rôle ventes : les commandes seulement', () => {
    afficher('ventes')
    expect(lien(/Commandes/)).toBeInTheDocument()
    expect(lien(/Ajouter un produit/)).not.toBeInTheDocument()
  })
})
