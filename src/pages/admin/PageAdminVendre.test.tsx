import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import type { ArticleCaisse } from '@/domain/caisse'
import type { Role } from '@/domain/roles'
import { AuthContext, type ValeurAuth } from '@/features/auth/AuthContext'
import { CLE_PANIER } from '@/features/ventes/panierCaisse'
import type * as ServiceCaisse from '@/services/caisse.service'
import type { ClienteCaisse } from '@/services/caisse.service'
import type { NouvelleVente, Vente } from '@/services/ventes.service'
import type { ModeVersement } from '@/services/versements.service'
import { PageAdminVendre } from './PageAdminVendre'

const service = vi.hoisted(() => ({
  catalogueCaisse: vi.fn<() => Promise<ArticleCaisse[]>>(),
  plafondRemise: vi.fn(() => Promise.resolve(20)),
  chercherClientesCaisse: vi.fn<(t: string) => Promise<ClienteCaisse[]>>(() => Promise.resolve([])),
}))
vi.mock('@/services/caisse.service', async (original) => ({
  ...(await original<typeof ServiceCaisse>()),
  ...service,
}))

const ventes = vi.hoisted(() => ({
  enregistrerVente: vi.fn<(v: NouvelleVente, cle: string) => Promise<Vente>>(),
  venteParCle: vi.fn<(cle: string) => Promise<Vente | null>>(() => Promise.resolve(null)),
  recuVente: vi.fn<(id: string) => Promise<string>>(() =>
    Promise.resolve('GLORIOUS DESTINY\nReçu VTE-2612-0001'),
  ),
}))
vi.mock('@/services/ventes.service', () => ventes)

const MODES: ModeVersement[] = [
  { code: 'especes', libelle: 'Espèces', exigeReference: false },
  { code: 'wave', libelle: 'Wave', exigeReference: false },
  { code: 'om', libelle: 'Orange Money', exigeReference: true },
]
vi.mock('@/services/versements.service', () => ({
  listerModesActifs: vi.fn(() => Promise.resolve(MODES)),
}))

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
  article({ varianteId: 'v5', produit: 'Bonnet satin', prix: 3_500, disponible: 10 }),
]

function rendre(role: Role = 'ventes') {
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
  return render(
    <QueryClientProvider client={client}>
      <AuthContext value={auth}>
        <MemoryRouter>
          <PageAdminVendre />
        </MemoryRouter>
      </AuthContext>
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
  ventes.enregistrerVente.mockReset()
  ventes.venteParCle.mockReset()
  ventes.venteParCle.mockResolvedValue(null)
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
    expect(screen.getByText('5 articles')).toBeInTheDocument()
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

// ---------------------------------------------------------------------------
// Étape 3 : encaissement
// ---------------------------------------------------------------------------
import { ErreurApp } from '@/lib/errors/ErreurApp'

function vente(partiel: Partial<Vente> = {}): Vente {
  return {
    id: '0b6f5a52-1d2e-4c1a-9a51-6f1c2a3b4d5e',
    reference: 'VTE-2612-0001',
    canal: 'comptoir',
    annulee: false,
    cliente: null,
    nomClientLibre: null,
    date: '2026-12-07T10:00:00Z',
    sousTotal: 21_000,
    remise: 0,
    total: 21_000,
    retourne: 0,
    du: 21_000,
    encaisse: 21_000,
    reste: 0,
    statutPaiement: 'paye',
    note: null,
    motifAnnulation: null,
    annuleeLe: null,
    lignes: [],
    paiements: [],
    ...partiel,
  }
}

const CLE_VENTE = 'gd-vente-en-cours'
const encaissement = () => screen.getByRole('dialog', { name: /Encaissement|Vente enregistrée/ })
const confirmer = () =>
  within(encaissement()).getByRole('button', {
    name: /(Confirmer la vente|Vérifier et réessayer)/,
  })

/** Ajoute des articles (une touche chacun) puis ouvre l'encaissement. */
async function remplirEtOuvrir(noms: RegExp[]) {
  for (const nom of noms) fireEvent.click(await screen.findByRole('button', { name: nom }))
  fireEvent.click(within(panierLateral()).getByRole('button', { name: /^Encaisser/ }))
  // Le paiement proposé (espèces au total) apparaît dès que les modes sont lus.
  await within(encaissement()).findByLabelText('Montant du paiement 1')
}

/** Montant affiché sans les espaces de milliers. */
const chiffres = (el: HTMLElement) => (el as HTMLInputElement).value.replace(/\D/g, '')

describe('encaissement : parcours', () => {
  it('vend 3 produits en 5 touches : espèces au total, rien d’autre envoyé que les articles', async () => {
    ventes.enregistrerVente.mockResolvedValue(vente())
    rendre()
    await remplirEtOuvrir([/^Lace Glue/, /^Crème hydratante/, /^Bonnet satin/])
    expect(chiffres(within(encaissement()).getByLabelText('Montant du paiement 1'))).toBe('21000')
    fireEvent.click(confirmer())

    expect(
      await within(encaissement()).findByText('Vente enregistrée', { selector: 'p' }),
    ).toBeInTheDocument()
    expect(ventes.enregistrerVente).toHaveBeenCalledTimes(1)
    const [corps, cle] = ventes.enregistrerVente.mock.calls[0] ?? []
    expect(corps).toEqual({
      lignes: [
        { varianteId: 'v1', quantite: 1 },
        { varianteId: 'v2', quantite: 1 },
        { varianteId: 'v5', quantite: 1 },
      ],
      remise: 0,
      cliente: { type: 'aucune' },
      paiements: [{ mode: 'especes', montant: 21_000, reference: undefined }],
    })
    expect(cle).toMatch(/^comptoir-/)
    // Panier vidé seulement après la réponse de la base ; la clé est oubliée.
    expect(sessionStorage.getItem(CLE_PANIER)).toBeNull()
    expect(sessionStorage.getItem(CLE_VENTE)).toBeNull()
    expect(within(panierLateral()).getByText('Panier vide')).toBeInTheDocument()
    expect(within(encaissement()).getByText(/VTE-2612-0001/)).toBeInTheDocument()

    fireEvent.click(within(encaissement()).getByRole('button', { name: 'Nouvelle vente' }))
    // Fenêtre fermée, saisie remise à zéro pour la vente suivante.
    expect(document.querySelector<HTMLDialogElement>('dialog[open]')).toBeNull()
  })

  it('n’envoie qu’une vente malgré un double clic, bouton bloqué pendant l’envoi', async () => {
    let repondre: (v: Vente) => void = () => undefined
    ventes.enregistrerVente.mockImplementation(
      () =>
        new Promise<Vente>((r) => {
          repondre = r
        }),
    )
    rendre()
    await remplirEtOuvrir([/^Lace Glue/])
    const bouton = confirmer()
    fireEvent.click(bouton)
    fireEvent.click(bouton)
    fireEvent.click(bouton)
    await waitFor(() => {
      expect(confirmer()).toBeDisabled()
    })
    expect(ventes.enregistrerVente).toHaveBeenCalledTimes(1)
    // Pendant l'envoi, le panier est toujours là.
    expect(within(panierLateral()).getByText('Lace Glue · 38 ml')).toBeInTheDocument()
    repondre(vente({ total: 9_500 }))
    expect(
      await within(encaissement()).findByText('Vente enregistrée', { selector: 'p' }),
    ).toBeInTheDocument()
  })

  it('calcule la monnaie à rendre sur les espèces données', async () => {
    rendre()
    await remplirEtOuvrir([/^Lace Glue/])
    fireEvent.change(within(encaissement()).getByLabelText(/Espèces données/), {
      target: { value: '20000' },
    })
    expect(within(encaissement()).getByText('Monnaie à rendre').nextSibling).toHaveTextContent(
      /10\s?500 FCFA/,
    )
  })
})

describe('encaissement : paiements', () => {
  it('paiement partiel : exige le nom de la cliente, puis envoie le reste dû', async () => {
    ventes.enregistrerVente.mockResolvedValue(
      vente({ encaisse: 5_000, reste: 4_500, statutPaiement: 'partiel' }),
    )
    rendre()
    await remplirEtOuvrir([/^Lace Glue/])
    const e = within(encaissement())
    fireEvent.change(e.getByLabelText('Montant du paiement 1'), { target: { value: '5000' } })
    expect(e.getByText('Reste à payer').nextSibling).toHaveTextContent(/4\s?500 FCFA/)
    fireEvent.click(confirmer())
    expect(await e.findByText(/indiquez le nom de la cliente/)).toBeInTheDocument()
    expect(ventes.enregistrerVente).not.toHaveBeenCalled()

    fireEvent.click(e.getByRole('button', { name: 'Nom seulement' }))
    fireEvent.change(e.getByLabelText(/Nom de la cliente/), { target: { value: 'Mme Ekane' } })
    fireEvent.click(confirmer())
    await waitFor(() => {
      expect(ventes.enregistrerVente).toHaveBeenCalledTimes(1)
    })
    expect(ventes.enregistrerVente.mock.calls[0]?.[0]).toMatchObject({
      cliente: { type: 'libre', nom: 'Mme Ekane' },
      paiements: [{ mode: 'especes', montant: 5_000 }],
    })
    expect(await e.findByText('Payée en partie')).toBeInTheDocument()
  })

  it('après la vente, affiche le reçu de la base et son partage WhatsApp', async () => {
    ventes.enregistrerVente.mockResolvedValue(
      vente({
        nomClientLibre: 'Mme Ekane',
        encaisse: 5_000,
        reste: 16_000,
        statutPaiement: 'partiel',
        lignes: [
          {
            id: 'l1',
            position: 1,
            type: 'produit',
            varianteId: 'v1',
            serviceId: null,
            nom: 'Lace Glue · 38 ml',
            quantite: 2,
            prixCatalogue: 10_500,
            prixUnitaire: 10_500,
            totalLigne: 21_000,
            remiseRepartie: 0,
            net: 21_000,
            quantiteRetournee: 0,
          },
        ],
        paiements: [
          {
            id: 'p1',
            sens: 'encaissement',
            mode: 'especes',
            modeLibelle: 'Espèces',
            montant: 5_000,
            reference: null,
            recuLe: '2026-12-07T10:00:00Z',
            annule: false,
            motifAnnulation: null,
          },
        ],
      }),
    )
    rendre()
    await remplirEtOuvrir([/^Lace Glue/])
    const e = within(encaissement())
    fireEvent.click(e.getByRole('button', { name: 'Nom seulement' }))
    fireEvent.change(e.getByLabelText(/Nom de la cliente/), { target: { value: 'Mme Ekane' } })
    fireEvent.change(e.getByLabelText('Montant du paiement 1'), { target: { value: '5000' } })
    fireEvent.click(confirmer())
    const recu = within(await e.findByRole('article', { name: 'Reçu VTE-2612-0001' }))
    expect(recu.getByText('Cliente : Mme Ekane')).toBeInTheDocument()
    expect(recu.getByText('Reste à payer').nextSibling).toHaveTextContent(/16\s?000 FCFA/)
    const lien = await e.findByRole('link', { name: /Envoyer par WhatsApp/ })
    expect(lien.getAttribute('href')).toContain(encodeURIComponent('Reçu VTE-2612-0001'))
    expect(ventes.recuVente).toHaveBeenCalledWith(vente().id)
  })

  it('plusieurs paiements : le nouveau prend le reste ; référence exigée selon le mode', async () => {
    ventes.enregistrerVente.mockResolvedValue(vente())
    rendre()
    await remplirEtOuvrir([/^Lace Glue/, /^Crème hydratante/])
    const e = within(encaissement())
    fireEvent.change(e.getByLabelText('Montant du paiement 1'), { target: { value: '10000' } })
    fireEvent.click(e.getByRole('button', { name: 'Ajouter un paiement' }))
    expect(chiffres(e.getByLabelText('Montant du paiement 2'))).toBe('7500')
    expect(e.getByLabelText<HTMLSelectElement>('Mode du paiement 2').value).toBe('wave')

    fireEvent.change(e.getByLabelText('Mode du paiement 2'), { target: { value: 'om' } })
    fireEvent.click(confirmer())
    expect(await e.findByText(/Référence obligatoire/)).toBeInTheDocument()
    expect(ventes.enregistrerVente).not.toHaveBeenCalled()

    fireEvent.change(e.getByLabelText(/^Référence/), { target: { value: 'OM12345' } })
    fireEvent.click(confirmer())
    await waitFor(() => {
      expect(ventes.enregistrerVente).toHaveBeenCalledTimes(1)
    })
    expect(ventes.enregistrerVente.mock.calls[0]?.[0].paiements).toEqual([
      { mode: 'especes', montant: 10_000, reference: undefined },
      { mode: 'om', montant: 7_500, reference: 'OM12345' },
    ])
  })

  it('refuse un total payé supérieur au montant de la vente', async () => {
    rendre()
    await remplirEtOuvrir([/^Lace Glue/])
    const e = within(encaissement())
    fireEvent.change(e.getByLabelText('Montant du paiement 1'), { target: { value: '12000' } })
    fireEvent.click(confirmer())
    expect(await e.findByText(/dépasse le montant de la vente/)).toBeInTheDocument()
    expect(ventes.enregistrerVente).not.toHaveBeenCalled()
  })

  it('limite à 5 paiements', async () => {
    rendre()
    await remplirEtOuvrir([/^Lace Glue/])
    const e = within(encaissement())
    for (let i = 0; i < 4; i++)
      fireEvent.click(e.getByRole('button', { name: 'Ajouter un paiement' }))
    expect(e.getByLabelText('Montant du paiement 5')).toBeInTheDocument()
    expect(e.queryByRole('button', { name: 'Ajouter un paiement' })).toBeNull()
  })
})

describe('encaissement : remise et permissions', () => {
  it('vendeuse : remise plafonnée à 20 %', async () => {
    rendre('ventes')
    await remplirEtOuvrir([/^Lace Glue/])
    const e = within(encaissement())
    expect(e.getByText(/Jusqu’à 20 % sans autorisation/)).toBeInTheDocument()
    fireEvent.click(e.getByRole('button', { name: 'En %' }))
    fireEvent.change(e.getByLabelText('Remise en %'), { target: { value: '30' } })
    fireEvent.click(confirmer())
    expect(await e.findByText(/seule la propriétaire ou l’administration/)).toBeInTheDocument()
    expect(ventes.enregistrerVente).not.toHaveBeenCalled()

    fireEvent.change(e.getByLabelText('Remise en %'), { target: { value: '10' } })
    // Le paiement proposé suit le total après remise.
    expect(chiffres(e.getByLabelText('Montant du paiement 1'))).toBe('8550')
  })

  it('propriétaire : remise libre, envoyée en FCFA', async () => {
    ventes.enregistrerVente.mockResolvedValue(vente())
    rendre('owner')
    await remplirEtOuvrir([/^Lace Glue/])
    const e = within(encaissement())
    expect(e.getByText(/Remise libre/)).toBeInTheDocument()
    fireEvent.change(e.getByLabelText('Remise'), { target: { value: '5000' } })
    fireEvent.click(confirmer())
    await waitFor(() => {
      expect(ventes.enregistrerVente).toHaveBeenCalledTimes(1)
    })
    expect(ventes.enregistrerVente.mock.calls[0]?.[0]).toMatchObject({
      remise: 5_000,
      paiements: [{ mode: 'especes', montant: 4_500 }],
    })
  })
})

describe('encaissement : cliente', () => {
  it('cherche et choisit une cliente enregistrée', async () => {
    service.chercherClientesCaisse.mockResolvedValue([
      { id: '11111111-1111-4111-8111-111111111111', nom: 'Awa Ndiaye', telephone: '+237690000001' },
    ])
    ventes.enregistrerVente.mockResolvedValue(vente())
    rendre()
    await remplirEtOuvrir([/^Lace Glue/])
    const e = within(encaissement())
    fireEvent.click(e.getByRole('button', { name: 'Cliente enregistrée' }))
    fireEvent.change(e.getByLabelText(/Rechercher une cliente/), { target: { value: 'awa' } })
    fireEvent.click(await e.findByRole('button', { name: /Awa Ndiaye/ }))
    expect(service.chercherClientesCaisse).toHaveBeenCalledWith('awa')
    fireEvent.click(confirmer())
    await waitFor(() => {
      expect(ventes.enregistrerVente).toHaveBeenCalledTimes(1)
    })
    expect(ventes.enregistrerVente.mock.calls[0]?.[0].cliente).toEqual({
      type: 'existante',
      id: '11111111-1111-4111-8111-111111111111',
    })
  })

  it('nouvelle cliente : téléphone vérifié et envoyé au format international', async () => {
    ventes.enregistrerVente.mockResolvedValue(vente())
    rendre()
    await remplirEtOuvrir([/^Lace Glue/])
    const e = within(encaissement())
    fireEvent.click(e.getByRole('button', { name: 'Nouvelle cliente' }))
    fireEvent.change(e.getByLabelText(/Nom de la cliente/), { target: { value: 'Grace Mbah' } })
    fireEvent.change(e.getByLabelText(/^Téléphone/), { target: { value: '6900' } })
    fireEvent.click(confirmer())
    expect(await e.findByText(/Numéro invalide/)).toBeInTheDocument()
    expect(ventes.enregistrerVente).not.toHaveBeenCalled()

    fireEvent.change(e.getByLabelText(/^Téléphone/), { target: { value: '6 90 00 00 02' } })
    fireEvent.click(confirmer())
    await waitFor(() => {
      expect(ventes.enregistrerVente).toHaveBeenCalledTimes(1)
    })
    expect(ventes.enregistrerVente.mock.calls[0]?.[0].cliente).toEqual({
      type: 'nouvelle',
      nom: 'Grace Mbah',
      telephone: '+237690000002',
    })
  })
})

describe('encaissement : erreurs', () => {
  it('stock devenu insuffisant : message précis, panier et saisie gardés, catalogue relu', async () => {
    ventes.enregistrerVente.mockRejectedValue(
      new ErreurApp(
        'stock_insuffisant',
        'STOCK_INSUFFISANT: Lace Glue · 38 ml : 2 demandé(s), 1 disponible(s)',
      ),
    )
    rendre()
    await remplirEtOuvrir([/^Lace Glue/, /^Lace Glue/])
    const e = within(encaissement())
    fireEvent.change(e.getByLabelText('Montant du paiement 1'), { target: { value: '15000' } })
    const lectures = service.catalogueCaisse.mock.calls.length
    fireEvent.click(e.getByRole('button', { name: 'Nom seulement' }))
    fireEvent.change(e.getByLabelText(/Nom de la cliente/), { target: { value: 'Mme Ekane' } })
    fireEvent.click(confirmer())
    expect(
      await e.findByText(/Stock insuffisant pour Lace Glue · 38 ml : 1 disponible, 2 demandés/),
    ).toBeInTheDocument()
    expect(within(panierLateral()).getByText('Lace Glue · 38 ml')).toBeInTheDocument()
    expect(chiffres(e.getByLabelText('Montant du paiement 1'))).toBe('15000')
    expect(e.getByLabelText<HTMLInputElement>(/Nom de la cliente/).value).toBe('Mme Ekane')
    await waitFor(() => {
      expect(service.catalogueCaisse.mock.calls.length).toBeGreaterThan(lectures)
    })
  })

  it('article passé en inventaire et mode désactivé : refus expliqués', async () => {
    ventes.enregistrerVente
      .mockRejectedValueOnce(new ErreurApp('article_en_inventaire', 'ARTICLE_EN_INVENTAIRE'))
      .mockRejectedValueOnce(new ErreurApp('validation', 'VALIDATION: mode_paiement'))
    rendre()
    await remplirEtOuvrir([/^Lace Glue/])
    fireEvent.click(confirmer())
    expect(
      await within(encaissement()).findByText(/pas encore compté par l'inventaire/),
    ).toBeInTheDocument()
    fireEvent.click(confirmer())
    expect(await within(encaissement()).findByText(/n’est plus accepté/)).toBeInTheDocument()
    // Refus certains : même clé réutilisée, rien n'a été enregistré.
    const cles = ventes.enregistrerVente.mock.calls.map((c) => c[1])
    expect(new Set(cles).size).toBe(1)
    expect(within(panierLateral()).getByText('Lace Glue · 38 ml')).toBeInTheDocument()
  })

  it('remise refusée par la base : message clair, rien perdu', async () => {
    ventes.enregistrerVente.mockRejectedValue(
      new ErreurApp('remise_plafond', 'VALIDATION: remise au-delà'),
    )
    rendre()
    await remplirEtOuvrir([/^Lace Glue/])
    fireEvent.click(confirmer())
    expect(await within(encaissement()).findByText(/Remise trop élevée/)).toBeInTheDocument()
    expect(sessionStorage.getItem(CLE_PANIER)).not.toBeNull()
  })

  it('coupure : résultat incertain, la vente trouvée par sa clé fait foi (jamais renvoyée)', async () => {
    ventes.enregistrerVente.mockRejectedValue(new ErreurApp('reseau', 'Failed to fetch'))
    rendre()
    await remplirEtOuvrir([/^Lace Glue/])
    fireEvent.click(confirmer())
    expect(await within(encaissement()).findByText('Résultat incertain')).toBeInTheDocument()
    expect(within(panierLateral()).getByText('Lace Glue · 38 ml')).toBeInTheDocument()
    const cle = ventes.enregistrerVente.mock.calls[0]?.[1]

    ventes.venteParCle.mockResolvedValue(vente({ total: 9_500 }))
    fireEvent.click(confirmer())
    expect(await within(encaissement()).findByText('Vente déjà enregistrée')).toBeInTheDocument()
    expect(ventes.venteParCle).toHaveBeenCalledWith(cle)
    expect(ventes.enregistrerVente).toHaveBeenCalledTimes(1)
    expect(sessionStorage.getItem(CLE_PANIER)).toBeNull()
  })

  it('coupure puis vente introuvable : renvoi avec la même clé', async () => {
    ventes.enregistrerVente
      .mockRejectedValueOnce(new ErreurApp('reseau', 'Failed to fetch'))
      .mockResolvedValueOnce(vente({ total: 9_500 }))
    rendre()
    await remplirEtOuvrir([/^Lace Glue/])
    fireEvent.click(confirmer())
    await within(encaissement()).findByText('Résultat incertain')
    fireEvent.click(confirmer())
    expect(
      await within(encaissement()).findByText('Vente enregistrée', { selector: 'p' }),
    ).toBeInTheDocument()
    expect(ventes.venteParCle).toHaveBeenCalledTimes(1)
    const [premier, second] = ventes.enregistrerVente.mock.calls
    expect(second?.[1]).toBe(premier?.[1])
  })

  it('vérification impossible (toujours hors ligne) : rien n’est renvoyé', async () => {
    ventes.enregistrerVente.mockRejectedValue(new ErreurApp('reseau', 'Failed to fetch'))
    rendre()
    await remplirEtOuvrir([/^Lace Glue/])
    fireEvent.click(confirmer())
    await within(encaissement()).findByText('Résultat incertain')
    ventes.venteParCle.mockRejectedValue(new ErreurApp('reseau'))
    fireEvent.click(confirmer())
    await waitFor(() => {
      expect(ventes.venteParCle).toHaveBeenCalledTimes(1)
    })
    expect(await within(encaissement()).findByText('Résultat incertain')).toBeInTheDocument()
    expect(ventes.enregistrerVente).toHaveBeenCalledTimes(1)
  })

  it('page rouverte après une coupure : la vente enregistrée est retrouvée et le panier vidé', async () => {
    sessionStorage.setItem(CLE_VENTE, 'comptoir-cle-precedente')
    sessionStorage.setItem(
      CLE_PANIER,
      JSON.stringify([
        { varianteId: 'v1', nom: 'Lace Glue · 38 ml', prix: 9_500, quantite: 1, disponible: 2 },
      ]),
    )
    ventes.venteParCle.mockResolvedValue(vente({ total: 9_500 }))
    rendre()
    expect(await screen.findByText('Vente déjà enregistrée')).toBeInTheDocument()
    expect(ventes.venteParCle).toHaveBeenCalledWith('comptoir-cle-precedente')
    expect(within(panierLateral()).getByText('Panier vide')).toBeInTheDocument()
    expect(ventes.enregistrerVente).not.toHaveBeenCalled()
  })
})
