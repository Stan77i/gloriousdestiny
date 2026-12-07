import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { NotificationsProvider } from '@/components/feedback/notifications/NotificationsProvider'
import { ErreurApp } from '@/lib/errors/ErreurApp'
import type {
  EtatInventaire,
  LigneInventaire,
  SaisieInventaire,
} from '@/services/inventaireOuverture.service'
import { PageAdminInventaireOuverture } from './PageAdminInventaireOuverture'

const service = vi.hoisted(() => ({
  chargerInventaire: vi.fn<() => Promise<EtatInventaire>>(),
  ouvrirInventaire: vi.fn<(cle: string) => Promise<EtatInventaire>>(),
  saisirInventaire: vi.fn<(s: SaisieInventaire) => Promise<LigneInventaire>>(),
  cloturerInventaire: vi.fn<() => Promise<EtatInventaire>>(),
  rouvrirInventaire: vi.fn<(motif: string) => Promise<EtatInventaire>>(),
}))
vi.mock('@/services/inventaireOuverture.service', () => service)

// jsdom ne dessine pas <dialog> : ouverture et fermeture simulées.
Object.assign(HTMLDialogElement.prototype, {
  showModal(this: HTMLDialogElement) {
    this.open = true
  },
  close(this: HTMLDialogElement) {
    this.open = false
  },
})

function ligne(n: number, partiel: Partial<LigneInventaire> = {}): LigneInventaire {
  return {
    varianteId: `00000000-0000-4000-8000-00000000000${n}`,
    produit: `Perruque ${n}`,
    libelle: '60 cm',
    sku: `GD-${n}`,
    publie: true,
    stockProvisoire: 40,
    physique: 0,
    reserve: 0,
    disponible: 0,
    quantiteComptee: null,
    compteLe: null,
    comptePar: null,
    inventorie: false,
    coutConnu: false,
    coutUnitaire: null,
    saisies: 0,
    ...partiel,
  }
}

function etat(partiel: Partial<EtatInventaire> = {}): EtatInventaire {
  return {
    etat: 'en_cours',
    ouvertLe: '2026-12-08T09:00:00Z',
    ouvertPar: 'Propriétaire',
    clotureLe: null,
    reouvertures: 0,
    motifReouverture: null,
    unitesProvisoires: 80,
    controles: { reservations: 0, commandesATraiter: 0, emplacementsSecondaires: 0 },
    lignes: [
      ligne(1),
      ligne(2, { quantiteComptee: 5, inventorie: true, physique: 5, disponible: 5 }),
    ],
    ...partiel,
  }
}

function afficher() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <NotificationsProvider>
        <MemoryRouter>
          <PageAdminInventaireOuverture />
        </MemoryRouter>
      </NotificationsProvider>
    </QueryClientProvider>,
  )
}

beforeEach(() => {
  for (const f of Object.values(service)) f.mockReset()
})

describe('préparation', () => {
  it('bloque le démarrage tant qu’une commande est à traiter', async () => {
    service.chargerInventaire.mockResolvedValue(
      etat({
        etat: 'a_preparer',
        controles: { reservations: 0, commandesATraiter: 2, emplacementsSecondaires: 0 },
        lignes: [ligne(1, { physique: 40 })],
      }),
    )
    afficher()
    expect(await screen.findByText('2 à régler')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Démarrer l’inventaire/ })).toBeDisabled()
  })

  it('demande confirmation puis démarre une seule fois', async () => {
    service.chargerInventaire.mockResolvedValue(
      etat({ etat: 'a_preparer', lignes: [ligne(1, { physique: 40 })] }),
    )
    service.ouvrirInventaire.mockResolvedValue(etat())
    afficher()
    fireEvent.click(await screen.findByRole('button', { name: /Démarrer l’inventaire/ }))
    expect(service.ouvrirInventaire).not.toHaveBeenCalled()
    const confirmer = screen.getByRole('button', { name: 'Remettre à zéro et commencer' })
    fireEvent.click(confirmer)
    await waitFor(() => {
      expect(service.ouvrirInventaire).toHaveBeenCalledTimes(1)
    })
  })
})

describe('saisie', () => {
  it('affiche la progression, l’ancien stock provisoire et le coût inconnu', async () => {
    service.chargerInventaire.mockResolvedValue(etat())
    afficher()
    expect(await screen.findByText('1/2')).toBeInTheDocument()
    expect(screen.getByText('Perruque 1')).toBeInTheDocument()
    expect(screen.getByText('Ancien stock provisoire')).toBeInTheDocument()
    // Coût jamais déduit : le champ reste vide, « Coût inconnu ».
    expect(screen.getByPlaceholderText('Coût inconnu')).toHaveValue('')
    // Aucune quantité proposée : jamais le stock provisoire.
    expect(screen.getByLabelText(/Quantité comptée/)).toHaveValue('')
  })

  it('enregistre sans coût : rien n’est inventé', async () => {
    service.chargerInventaire.mockResolvedValue(etat())
    service.saisirInventaire.mockResolvedValue(ligne(1, { quantiteComptee: 0, inventorie: true }))
    afficher()
    fireEvent.change(await screen.findByLabelText(/Quantité comptée/), { target: { value: '0' } })
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }))
    await waitFor(() => {
      expect(service.saisirInventaire).toHaveBeenCalledTimes(1)
    })
    const appel = service.saisirInventaire.mock.calls[0]?.[0]
    expect(appel?.quantite).toBe(0)
    expect(appel?.coutUnitaire).toBeUndefined()
  })

  it('regroupe les formats sous leur produit et garde la ligne comptée avec sa confirmation', async () => {
    const lignes = [
      ligne(1, { produit: 'Braid Gel', libelle: '250 ml' }),
      ligne(3, { produit: 'Braid Gel', libelle: '500 ml' }),
    ]
    service.chargerInventaire.mockResolvedValueOnce(etat({ lignes })).mockResolvedValue(
      etat({
        lignes: [
          { ...lignes[0]!, quantiteComptee: 12, inventorie: true, physique: 12 },
          lignes[1]!,
        ],
      }),
    )
    service.saisirInventaire.mockResolvedValue(
      ligne(1, { produit: 'Braid Gel', libelle: '250 ml', quantiteComptee: 12, inventorie: true }),
    )
    afficher()
    // Le produit une fois, ses deux formats dessous.
    expect(await screen.findByRole('heading', { name: 'Braid Gel' })).toBeInTheDocument()
    expect(screen.getByText('0 sur 2 formats comptés')).toBeInTheDocument()
    const formulaire = screen.getByRole('form', { name: 'Comptage de Braid Gel · 250 ml' })
    fireEvent.change(within(formulaire).getByLabelText(/Quantité comptée/), {
      target: { value: '12' },
    })
    fireEvent.click(within(formulaire).getByRole('button', { name: 'Enregistrer' }))
    // Toujours affichée dans « À inventorier », avec la confirmation.
    expect(await screen.findByText(/Enregistré : 12 unités/)).toBeInTheDocument()
    expect(await screen.findByText('1 sur 2 formats comptés')).toBeInTheDocument()
  })

  it('réutilise la même clé pour un double envoi identique', async () => {
    service.chargerInventaire.mockResolvedValue(etat())
    service.saisirInventaire.mockRejectedValue(new ErreurApp('reseau'))
    afficher()
    fireEvent.change(await screen.findByLabelText(/Quantité comptée/), { target: { value: '8' } })
    fireEvent.change(screen.getByLabelText(/Coût d’achat unitaire/), { target: { value: '2500' } })
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }))
    await screen.findByText('Non enregistré')
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }))
    await waitFor(() => {
      expect(service.saisirInventaire).toHaveBeenCalledTimes(2)
    })
    const [a, b] = service.saisirInventaire.mock.calls.map((c) => c[0])
    expect(a?.cle).toBe(b?.cle)
    expect(a?.coutUnitaire).toBe(2500)
  })

  it('refuse une quantité vide ou négative sans appeler la base', async () => {
    service.chargerInventaire.mockResolvedValue(etat())
    afficher()
    fireEvent.change(await screen.findByLabelText(/Quantité comptée/), { target: { value: '-2' } })
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }))
    expect(await screen.findByText('Nombre entier de 0 à 100 000.')).toBeInTheDocument()
    expect(service.saisirInventaire).not.toHaveBeenCalled()
  })
})

describe('cohérence', () => {
  it('ne propose plus de modifier un article dont le stock a bougé depuis son comptage', async () => {
    service.chargerInventaire.mockResolvedValue(
      etat({
        lignes: [
          ligne(1),
          ligne(2, { quantiteComptee: 5, inventorie: true, physique: 3, disponible: 3 }),
        ],
      }),
    )
    afficher()
    fireEvent.click(await screen.findByRole('button', { name: /^Inventoriés/ }))
    expect(await screen.findByText(/mouvements depuis le comptage/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Modifier' })).not.toBeInTheDocument()
  })

  it('affiche le refus de la base quand le stock a bougé', async () => {
    service.chargerInventaire.mockResolvedValue(etat())
    service.saisirInventaire.mockRejectedValue(new ErreurApp('mouvements_posterieurs'))
    afficher()
    fireEvent.change(await screen.findByLabelText(/Quantité comptée/), { target: { value: '4' } })
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }))
    expect(await screen.findByText(/a bougé depuis son comptage/)).toBeInTheDocument()
  })
})

describe('clôture', () => {
  it('reste impossible tant qu’un article n’est pas compté', async () => {
    service.chargerInventaire.mockResolvedValue(etat())
    afficher()
    expect(await screen.findByRole('button', { name: 'Clôturer (1 restant)' })).toBeDisabled()
  })

  it('exige un motif pour rouvrir, au même endroit', async () => {
    service.chargerInventaire.mockResolvedValue(
      etat({
        etat: 'cloture',
        clotureLe: '2026-12-08T11:00:00Z',
        lignes: [ligne(2, { quantiteComptee: 5, inventorie: true })],
      }),
    )
    service.rouvrirInventaire.mockResolvedValue(etat())
    afficher()
    const alerte = (await screen.findByText('Inventaire clôturé')).closest('[role]')
    if (!(alerte instanceof HTMLElement)) throw new Error('alerte absente')
    expect(screen.queryByLabelText(/Quantité comptée/)).not.toBeInTheDocument()
    fireEvent.click(within(alerte).getByRole('button', { name: /Rouvrir/ }))
    const modale = screen.getByRole('dialog')
    const bouton = within(modale).getByRole('button', { name: 'Rouvrir' })
    expect(bouton).toBeDisabled()
    fireEvent.change(within(modale).getByLabelText(/Motif de la réouverture/), {
      target: { value: 'Erreur de comptage sur la lace glue' },
    })
    fireEvent.click(bouton)
    await waitFor(() => {
      expect(service.rouvrirInventaire).toHaveBeenCalledWith('Erreur de comptage sur la lace glue')
    })
  })
})
