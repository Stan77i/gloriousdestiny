import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import type { ArticleCaisse } from '@/domain/caisse'
import { CLE_PANIER } from '@/features/ventes/panierCaisse'
import { PageAdminVendre } from './PageAdminVendre'

const service = vi.hoisted(() => ({
  catalogueCaisse: vi.fn<() => Promise<ArticleCaisse[]>>(),
}))
vi.mock('@/services/caisse.service', () => service)

// jsdom ne dessine pas <dialog> : ouverture et fermeture simulées.
Object.assign(HTMLDialogElement.prototype, {
  showModal(this: HTMLDialogElement) {
    this.open = true
  },
  close(this: HTMLDialogElement) {
    this.open = false
  },
})

function article(partiel: Partial<ArticleCaisse>): ArticleCaisse {
  return {
    varianteId: 'v0',
    produit: 'Article',
    libelle: '',
    sku: '',
    categorie: '',
    prix: 1_000,
    prixBase: 1_000,
    reductionPromo: null,
    disponible: 5,
    enInventaire: false,
    ...partiel,
  }
}

const CATALOGUE: ArticleCaisse[] = [
  article({
    varianteId: 'v1',
    produit: 'Lace Glue',
    libelle: '38 ml',
    prix: 9_500,
    prixBase: 9_500,
    disponible: 2,
  }),
  article({
    varianteId: 'v2',
    produit: 'Crème hydratante',
    libelle: '50 ml',
    prix: 8_000,
    prixBase: 10_000,
    reductionPromo: 20,
    disponible: 4,
  }),
  article({
    varianteId: 'v3',
    produit: 'Perruque Body Wave',
    libelle: '22 pouces',
    prix: 85_000,
    enInventaire: true,
  }),
  article({ varianteId: 'v4', produit: 'Cils Mink', prix: 6_000, disponible: 0 }),
]

function rendre() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <PageAdminVendre />
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

/** Le panier de l'ordinateur (toujours dans la page, masqué en CSS sur téléphone). */
const panierLateral = () => screen.getByRole('complementary', { name: 'Panier' })
const carte = (nom: RegExp) => screen.getByRole('button', { name: nom })

beforeEach(() => {
  sessionStorage.clear()
  service.catalogueCaisse.mockReset()
  service.catalogueCaisse.mockResolvedValue(CATALOGUE)
})

describe('écran Vendre : catalogue', () => {
  it('affiche les articles avec le prix de la base, la promotion et le stock', async () => {
    rendre()
    const glue = await screen.findByRole('button', { name: /Lace Glue/ })
    expect(within(glue).getByText('9 500 FCFA')).toBeInTheDocument()
    expect(within(glue).getByText('2 disponibles')).toBeInTheDocument()

    const creme = carte(/Crème hydratante/)
    expect(within(creme).getByText('8 000 FCFA')).toBeInTheDocument()
    expect(within(creme).getByText('10 000 FCFA')).toHaveClass('line-through')
    expect(within(creme).getByText('−20 %')).toBeInTheDocument()
    expect(screen.getByText('4 articles')).toBeInTheDocument()
  })

  it('signale « En inventaire » et « Épuisé » et refuse ces articles', async () => {
    rendre()
    const perruque = await screen.findByRole('button', { name: /Perruque Body Wave/ })
    expect(perruque).toBeDisabled()
    expect(within(perruque).getByText('En inventaire')).toBeInTheDocument()
    expect(perruque).toHaveAccessibleDescription(/comptez cet article/)

    const cils = carte(/Cils Mink/)
    expect(cils).toBeDisabled()
    expect(within(cils).getByText('Épuisé')).toBeInTheDocument()

    fireEvent.click(perruque)
    fireEvent.click(cils)
    expect(within(panierLateral()).getByText('Panier vide')).toBeInTheDocument()
  })

  it('cherche instantanément par nom, sans accent ni ordre', async () => {
    rendre()
    await screen.findByRole('button', { name: /Lace Glue/ })
    fireEvent.change(screen.getByRole('searchbox', { name: 'Rechercher un article' }), {
      target: { value: 'creme' },
    })
    await waitFor(() => {
      expect(screen.queryByRole('button', { name: /Lace Glue/ })).not.toBeInTheDocument()
    })
    expect(carte(/Crème hydratante/)).toBeInTheDocument()

    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'shampoing' } })
    expect(await screen.findByText('Aucun article trouvé')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Effacer la recherche' }))
    expect(await screen.findByRole('button', { name: /Lace Glue/ })).toBeInTheDocument()
  })

  it('garde le panier si le catalogue ne se charge pas', async () => {
    sessionStorage.setItem(
      CLE_PANIER,
      JSON.stringify([
        { varianteId: 'v1', nom: 'Lace Glue · 38 ml', prix: 9_500, quantite: 1, disponible: 2 },
      ]),
    )
    service.catalogueCaisse.mockRejectedValue(new Error('réseau'))
    rendre()
    expect(await screen.findByRole('alert')).toHaveTextContent('Le panier est conservé')
    expect(within(panierLateral()).getByText('Lace Glue · 38 ml')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Réessayer' })).toBeInTheDocument()
  })
})

describe('écran Vendre : panier', () => {
  it('ajoute d’une touche, une seule ligne par article, jamais au-delà du stock', async () => {
    rendre()
    const glue = await screen.findByRole('button', { name: /Lace Glue/ })
    fireEvent.click(glue)
    fireEvent.click(glue)
    const panier = panierLateral()
    expect(within(panier).getAllByText('Lace Glue · 38 ml')).toHaveLength(1)
    expect(
      within(panier).getByRole('group', { name: 'Quantité de Lace Glue · 38 ml' }),
    ).toHaveTextContent('2')
    expect(glue).toBeDisabled()
    expect(within(glue).getByText('Tout le stock est dans le panier.')).toBeInTheDocument()
    expect(
      within(panier).getByText('19 000 FCFA', { selector: '.text-\\[22px\\]' }),
    ).toBeInTheDocument()
  })

  it('change la quantité et retire un article', async () => {
    rendre()
    fireEvent.click(await screen.findByRole('button', { name: /Crème hydratante/ }))
    const panier = panierLateral()
    const quantite = within(panier).getByRole('group', { name: /Quantité de Crème/ })
    const plus = within(quantite).getByRole('button', { name: 'Augmenter la quantité' })
    fireEvent.click(plus)
    fireEvent.click(plus)
    fireEvent.click(plus)
    expect(quantite).toHaveTextContent('4')
    expect(plus).toBeDisabled()
    fireEvent.click(within(quantite).getByRole('button', { name: 'Diminuer la quantité' }))
    expect(quantite).toHaveTextContent('3')
    expect(within(panier).getByText('Sous-total · 3 articles')).toBeInTheDocument()

    fireEvent.click(within(panier).getByRole('button', { name: /Retirer Crème/ }))
    expect(within(panier).getByText('Panier vide')).toBeInTheDocument()
    expect(sessionStorage.getItem(CLE_PANIER)).toBeNull()
  })

  it('conserve le panier après un rechargement de la page', async () => {
    const premier = rendre()
    fireEvent.click(await screen.findByRole('button', { name: /Lace Glue/ }))
    fireEvent.click(carte(/Crème hydratante/))
    premier.unmount()

    rendre()
    const panier = panierLateral()
    expect(within(panier).getByText('Lace Glue · 38 ml')).toBeInTheDocument()
    expect(within(panier).getByText('Crème hydratante · 50 ml')).toBeInTheDocument()
    expect(within(panier).getByText('Sous-total · 2 articles')).toBeInTheDocument()
  })

  it('signale une ligne devenue invendable sans la retirer', async () => {
    sessionStorage.setItem(
      CLE_PANIER,
      JSON.stringify([
        { varianteId: 'v4', nom: 'Cils Mink', prix: 6_000, quantite: 1, disponible: 3 },
      ]),
    )
    rendre()
    expect(
      await within(panierLateral()).findByText('Plus disponible à la vente : retirez cet article.'),
    ).toBeInTheDocument()
    expect(within(panierLateral()).getByText('Cils Mink')).toBeInTheDocument()
  })

  it('ouvre le panier depuis la barre du total (téléphone)', async () => {
    rendre()
    fireEvent.click(await screen.findByRole('button', { name: /Lace Glue/ }))
    const barre = screen.getByRole('button', { name: /^Panier · 1 article/ })
    expect(barre).toHaveTextContent('9 500 FCFA')
    fireEvent.click(barre)
    const feuille = await screen.findByRole('dialog', { name: 'Panier' })
    expect(within(feuille).getByText('Lace Glue · 38 ml')).toBeInTheDocument()
  })
})
