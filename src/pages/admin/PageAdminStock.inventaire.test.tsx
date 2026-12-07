import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { NotificationsProvider } from '@/components/feedback/notifications/NotificationsProvider'
import { AuthContext, type EtatAuth, type ValeurAuth } from '@/features/auth/AuthContext'
import type { Role } from '@/domain/roles'
import type { LigneStock } from '@/services/stock.service'
import { PageAdminStock } from './PageAdminStock'

function ligne(id: string, produit: string): LigneStock {
  return {
    varianteId: id,
    produitId: `p-${id}`,
    produit,
    libelle: 'Format standard',
    sku: `SKU-${id}`,
    categorie: 'produits',
    publie: true,
    seuilAlerte: 2,
    delaiApproJours: null,
    stockSecuriteJours: null,
    physique: 6,
    reserve: 0,
    disponible: 6,
    statut: 'disponible',
    misAJourLe: null,
    categorieId: 'c1',
    prix: 5000,
    vendus: 0,
    vendus30j: 0,
    modifieLe: null,
    modifiePar: null,
    modifiableJusqua: '2099-01-01T00:00:00Z',
    verrouille: false,
    secondesRestantes: 300,
  }
}

vi.mock('@/services/stock.service', () => ({
  listerStock: vi.fn(() =>
    Promise.resolve([
      { ...ligne('v1', 'Lace Glue'), physique: 0, disponible: 0, statut: 'epuise' },
      ligne('v2', 'Spray fixant'),
    ]),
  ),
  listerCategories: vi.fn(() => Promise.resolve([])),
  listerDeverrouillages: vi.fn(() => Promise.resolve([])),
  listerReglages: vi.fn(() => Promise.resolve([])),
  listerMouvements: vi.fn(() => Promise.resolve([])),
  listerFournisseurs: vi.fn(() => Promise.resolve([])),
  listerReceptions: vi.fn(() => Promise.resolve([])),
  chargerTableauStock: vi.fn(() => new Promise(() => undefined)),
  enregistrerFournisseur: vi.fn(),
  operationsStock: {},
}))
// Séance en cours : v1 (Lace Glue) n'est pas encore compté, v2 l'est.
vi.mock('@/services/inventaireOuverture.service', () => ({
  articlesACompter: vi.fn(() => Promise.resolve(['v1'])),
}))

// jsdom ne dessine pas <dialog>.
Object.assign(HTMLDialogElement.prototype, {
  showModal(this: HTMLDialogElement) {
    this.open = true
  },
  close(this: HTMLDialogElement) {
    this.open = false
  },
})

function afficher(role: Role) {
  const etat: EtatAuth = {
    statut: 'connecte',
    session: { user: { id: 'u1' } } as unknown as Extract<
      EtatAuth,
      { statut: 'connecte' }
    >['session'],
    profil: { id: 'u1', nom: 'Démo', role, actif: true } as never,
  }
  const auth: ValeurAuth = { ...etat, seConnecter: vi.fn(), seDeconnecter: vi.fn() }
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <AuthContext value={auth}>
        <NotificationsProvider>
          <MemoryRouter initialEntries={['/admin/stock?vue=inventaire']}>
            <PageAdminStock />
          </MemoryRouter>
        </NotificationsProvider>
      </AuthContext>
    </QueryClientProvider>,
  )
}

describe('écran Stock pendant l’inventaire d’ouverture', () => {
  it('bloque les modifications des articles non comptés, pas des autres (compte stock)', async () => {
    afficher('stock')
    expect(await screen.findByText('Inventaire d’ouverture en cours')).toBeInTheDocument()
    expect(screen.getAllByText('En cours d’inventaire').length).toBeGreaterThan(0)
    for (const nom of ['Réception de Lace Glue', 'Comptage de Lace Glue']) {
      for (const b of screen.getAllByRole('button', { name: nom })) expect(b).toBeDisabled()
    }
    for (const b of screen.getAllByRole('button', { name: 'Comptage de Spray fixant' }))
      expect(b).toBeEnabled()
    for (const b of screen.getAllByRole('button', { name: 'Réception de Spray fixant' }))
      expect(b).toBeEnabled()
    // Le bouton menant à l'écran d'inventaire n'est pas proposé au rôle stock.
    expect(screen.queryByRole('link', { name: 'Inventaire d’ouverture' })).not.toBeInTheDocument()
  })

  it('remplace la modification de quantité par le message explicatif dans la fiche', async () => {
    afficher('owner')
    const gerer = await screen.findAllByRole('button', { name: 'Gérer Lace Glue' })
    const premier = gerer[0]
    if (!premier) throw new Error('bouton absent')
    fireEvent.click(premier)
    const fiche = await screen.findByRole('dialog')
    expect(within(fiche).getByText('Article en cours d’inventaire.')).toBeInTheDocument()
    expect(
      within(fiche).getByText('Effectuez les modifications depuis l’écran Inventaire d’ouverture.'),
    ).toBeInTheDocument()
    expect(within(fiche).queryByRole('button', { name: 'Perte ou casse' })).not.toBeInTheDocument()
  })
})
