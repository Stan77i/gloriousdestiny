import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { NotificationsProvider } from '@/components/feedback/notifications/NotificationsProvider'
import type { Role } from '@/domain/roles'
import { AuthContext, type ValeurAuth } from '@/features/auth/AuthContext'
import { ErreurApp } from '@/lib/errors/ErreurApp'
import type {
  AnnulationVente,
  PaiementComplementaire,
  RetourVente,
  Vente,
} from '@/services/ventes.service'
import type { ModeVersement } from '@/services/versements.service'
import { ligneTest, paiementTest, venteTest } from '@/test/ventes'
import { PageAdminVente } from './PageAdminVente'

const service = vi.hoisted(() => ({
  obtenirVente: vi.fn<(id: string) => Promise<Vente>>(),
  recuVente: vi.fn<(id: string) => Promise<string>>(),
  ajouterPaiementVente: vi.fn<(p: PaiementComplementaire) => Promise<Vente>>(),
  annulerVente: vi.fn<(a: AnnulationVente) => Promise<Vente>>(),
  retournerVente: vi.fn<(r: RetourVente) => Promise<Vente>>(),
  annulerPaiementVente: vi.fn<(id: string, motif: string, cle: string) => Promise<Vente>>(),
}))
vi.mock('@/services/ventes.service', () => service)

const MODES: ModeVersement[] = [
  { code: 'especes', libelle: 'Espèces', exigeReference: false },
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

const ID = venteTest().id
/** Vente du jour, payée en partie : 10 000 reçus sur 30 000. */
const PARTIELLE = venteTest({
  encaisse: 10_000,
  reste: 20_000,
  statutPaiement: 'partiel',
  paiements: [paiementTest({ montant: 10_000 })],
})

function rendre(role: Role = 'owner') {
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
      { path: '/admin/ventes/:id', element: <PageAdminVente /> },
      { path: '/admin/ventes', element: <h1>Ventes</h1> },
    ],
    { initialEntries: [`/admin/ventes/${ID}`] },
  )
  render(
    <QueryClientProvider client={client}>
      <AuthContext value={auth}>
        <NotificationsProvider>
          <RouterProvider router={routeur} />
        </NotificationsProvider>
      </AuthContext>
    </QueryClientProvider>,
  )
}

const recu = () => screen.findByRole('article', { name: 'Reçu VTE-2612-0007' })
const fenetre = (nom: RegExp | string) => within(screen.getByRole('dialog', { name: nom }))

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-12-07T15:00:00Z'))
  for (const f of Object.values(service)) f.mockReset()
  service.recuVente.mockResolvedValue('Reçu VTE-2612-0007')
})
afterEach(() => {
  vi.useRealTimers()
})

describe('détail d’une vente : reçu', () => {
  it('affiche le reçu de la vente lue en base, avec WhatsApp et impression', async () => {
    service.obtenirVente.mockResolvedValue(
      venteTest({ encaisse: 0, reste: 30_000, statutPaiement: 'non_paye', paiements: [] }),
    )
    rendre()
    const r = await recu()
    expect(service.obtenirVente).toHaveBeenCalledWith(ID)
    expect(within(r).getByText('À crédit')).toBeInTheDocument()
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
    fireEvent.click(within(alerte).getByRole('button', { name: 'Réessayer' }))
    expect(await screen.findByRole('article', { name: /Reçu/ })).toBeInTheDocument()
  })

  it('vente introuvable', async () => {
    service.obtenirVente.mockRejectedValue(new ErreurApp('introuvable'))
    rendre()
    expect(await screen.findByText('Vente introuvable')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Réessayer' })).not.toBeInTheDocument()
  })
})

describe('détail d’une vente : actions selon le rôle', () => {
  const actions = () => ({
    encaisser: screen.queryByRole('button', { name: /Encaisser le reste/ }),
    retour: screen.queryByRole('button', { name: /Retour d’articles/ }),
    annuler: screen.queryByRole('button', { name: /Annuler la vente/ }),
    annulerPaiement: screen.queryByRole('button', { name: /Annuler le paiement de/ }),
  })

  it.each<[Role, boolean]>([
    ['owner', true],
    ['admin', true],
    ['ventes', false],
  ])(
    'vente du jour, rôle %s : encaisser, retour, annuler ; paiement annulable : %s',
    async (role, paiement) => {
      service.obtenirVente.mockResolvedValue(PARTIELLE)
      rendre(role)
      await recu()
      const a = actions()
      expect(a.encaisser).toHaveTextContent(/20\s?000 FCFA/)
      expect(a.retour).toBeInTheDocument()
      expect(a.annuler).toBeInTheDocument()
      expect(Boolean(a.annulerPaiement)).toBe(paiement)
    },
  )

  it('vente de la veille : la vendeuse ne peut plus la corriger, la propriétaire si', async () => {
    service.obtenirVente.mockResolvedValue({ ...PARTIELLE, date: '2026-12-06T10:00:00Z' })
    rendre('ventes')
    await recu()
    expect(actions().retour).not.toBeInTheDocument()
    expect(actions().annuler).not.toBeInTheDocument()
    expect(actions().encaisser).toBeInTheDocument()
    expect(screen.getByText(/seule la propriétaire peut l’annuler/)).toBeInTheDocument()
  })

  it('vente de la veille, propriétaire : correction possible', async () => {
    service.obtenirVente.mockResolvedValue({ ...PARTIELLE, date: '2026-12-06T10:00:00Z' })
    rendre('owner')
    await recu()
    expect(actions().annuler).toBeInTheDocument()
    expect(actions().retour).toBeInTheDocument()
  })

  it('vente soldée : pas de « Encaisser le reste » ; vente annulée : aucune action', async () => {
    service.obtenirVente.mockResolvedValue(venteTest())
    rendre('owner')
    await recu()
    expect(actions().encaisser).not.toBeInTheDocument()
    expect(actions().annuler).toBeInTheDocument()
  })

  it('vente annulée : motif affiché, aucune action', async () => {
    service.obtenirVente.mockResolvedValue(
      venteTest({
        annulee: true,
        du: 0,
        reste: 0,
        motifAnnulation: 'Erreur de saisie',
        annuleeLe: '2026-12-07T11:00:00Z',
      }),
    )
    rendre('owner')
    await recu()
    expect(screen.getByText(/Motif : Erreur de saisie/)).toBeInTheDocument()
    expect(Object.values(actions()).every((b) => b === null)).toBe(true)
  })
})

describe('détail d’une vente : opérations', () => {
  it('encaisse le reste : un seul envoi malgré le double clic, reçu actualisé', async () => {
    service.obtenirVente.mockResolvedValue(PARTIELLE)
    let repondre: (v: Vente) => void = () => undefined
    service.ajouterPaiementVente.mockImplementation(
      () =>
        new Promise((r) => {
          repondre = r
        }),
    )
    rendre('ventes')
    await recu()
    fireEvent.click(screen.getByRole('button', { name: /Encaisser le reste/ }))
    const f = fenetre('Encaisser le reste')
    await waitFor(() => {
      expect(f.getByRole('button', { name: 'Enregistrer le paiement' })).toBeEnabled()
    })
    const bouton = f.getByRole('button', { name: 'Enregistrer le paiement' })
    fireEvent.click(bouton)
    fireEvent.click(bouton)
    await waitFor(() => {
      expect(service.ajouterPaiementVente).toHaveBeenCalled()
    })
    fireEvent.click(bouton)
    expect(service.ajouterPaiementVente).toHaveBeenCalledTimes(1)
    expect(service.ajouterPaiementVente.mock.calls[0]?.[0]).toMatchObject({
      venteId: ID,
      montant: 20_000,
      mode: 'especes',
    })
    repondre(
      venteTest({
        paiements: [paiementTest({ montant: 10_000 }), paiementTest({ id: 'p2', montant: 20_000 })],
      }),
    )
    expect(await screen.findByText('Paiement enregistré. La vente est soldée.')).toBeInTheDocument()
    expect(within(await recu()).getByText('Payée')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Encaisser le reste/ })).not.toBeInTheDocument()
  })

  it('refuse un montant supérieur au reste et exige la référence du mode', async () => {
    service.obtenirVente.mockResolvedValue(PARTIELLE)
    rendre('ventes')
    await recu()
    fireEvent.click(screen.getByRole('button', { name: /Encaisser le reste/ }))
    const f = fenetre('Encaisser le reste')
    await waitFor(() => {
      expect(f.getByRole('button', { name: 'Enregistrer le paiement' })).toBeEnabled()
    })
    fireEvent.change(f.getByLabelText(/Montant reçu/), { target: { value: '25000' } })
    fireEvent.change(f.getByLabelText(/^Mode/), { target: { value: 'om' } })
    fireEvent.click(f.getByRole('button', { name: 'Enregistrer le paiement' }))
    expect(f.getByText(/c’est le reste à payer/)).toBeInTheDocument()
    expect(f.getByText('Référence obligatoire pour ce mode.')).toBeInTheDocument()
    expect(service.ajouterPaiementVente).not.toHaveBeenCalled()
  })

  it('après une coupure, le nouvel essai garde la même clé', async () => {
    service.obtenirVente.mockResolvedValue(PARTIELLE)
    service.ajouterPaiementVente
      .mockRejectedValueOnce(new ErreurApp('reseau'))
      .mockResolvedValueOnce(venteTest())
    rendre('ventes')
    await recu()
    fireEvent.click(screen.getByRole('button', { name: /Encaisser le reste/ }))
    const f = fenetre('Encaisser le reste')
    await waitFor(() => {
      expect(f.getByRole('button', { name: 'Enregistrer le paiement' })).toBeEnabled()
    })
    fireEvent.click(f.getByRole('button', { name: 'Enregistrer le paiement' }))
    expect(await f.findByText(/Connexion impossible/)).toBeInTheDocument()
    fireEvent.click(f.getByRole('button', { name: 'Enregistrer le paiement' }))
    await waitFor(() => {
      expect(service.ajouterPaiementVente).toHaveBeenCalledTimes(2)
    })
    const [premier, second] = service.ajouterPaiementVente.mock.calls
    expect(second?.[0].cle).toBe(premier?.[0].cle)
  })

  it('annule la vente avec motif et mode de remboursement', async () => {
    service.obtenirVente.mockResolvedValue(PARTIELLE)
    service.annulerVente.mockResolvedValue({
      ...PARTIELLE,
      annulee: true,
      du: 0,
      reste: 0,
      encaisse: 0,
      motifAnnulation: 'Cliente a renoncé',
    })
    rendre('ventes')
    await recu()
    fireEvent.click(screen.getByRole('button', { name: /Annuler la vente/ }))
    const f = fenetre('Annuler la vente ?')
    expect(f.getByText(/à rendre à la cliente/)).toHaveTextContent(/10\s?000 FCFA/)
    const confirmer = f.getByRole('button', { name: 'Annuler la vente' })
    expect(confirmer).toBeDisabled()
    fireEvent.change(f.getByLabelText(/Motif/), { target: { value: 'Cliente a renoncé' } })
    await waitFor(() => {
      expect(confirmer).toBeEnabled()
    })
    fireEvent.click(confirmer)
    await waitFor(() => {
      expect(service.annulerVente).toHaveBeenCalledTimes(1)
    })
    expect(service.annulerVente.mock.calls[0]?.[0]).toMatchObject({
      id: ID,
      motif: 'Cliente a renoncé',
      modeRemboursement: 'especes',
    })
    expect(await screen.findByText(/Vente annulée\. 10\s?000 FCFA à rendre/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Retour d’articles/ })).not.toBeInTheDocument()
  })

  it('affiche le refus de la base (correction après le jour de la vente)', async () => {
    service.obtenirVente.mockResolvedValue(venteTest())
    service.annulerVente.mockRejectedValue(
      new ErreurApp(
        'acces_refuse',
        'ACCES_REFUSE: après le jour de la vente, seule la propriétaire peut la corriger',
      ),
    )
    rendre('ventes')
    await recu()
    fireEvent.click(screen.getByRole('button', { name: /Annuler la vente/ }))
    const f = fenetre('Annuler la vente ?')
    fireEvent.change(f.getByLabelText(/Motif/), { target: { value: 'Erreur' } })
    await waitFor(() => {
      expect(f.getByRole('button', { name: 'Annuler la vente' })).toBeEnabled()
    })
    fireEvent.click(f.getByRole('button', { name: 'Annuler la vente' }))
    expect(
      await f.findByText(
        'Après le jour de la vente, seule la propriétaire peut l’annuler ou la corriger.',
      ),
    ).toBeInTheDocument()
  })

  it('retour : quantités choisies, remise en stock au choix, remboursement par la base', async () => {
    service.obtenirVente.mockResolvedValue(
      venteTest({
        lignes: [
          ligneTest(),
          ligneTest({ id: 'l2', nom: 'Lace Glue · 38 ml', quantite: 1, quantiteRetournee: 1 }),
        ],
      }),
    )
    service.retournerVente.mockResolvedValue(
      venteTest({ retourne: 15_000, du: 15_000, encaisse: 15_000 }),
    )
    rendre('ventes')
    await recu()
    fireEvent.click(screen.getByRole('button', { name: /Retour d’articles/ }))
    const f = fenetre('Retour d’articles')
    // La ligne déjà entièrement retournée n'est pas proposée.
    expect(f.queryByText('Lace Glue · 38 ml')).not.toBeInTheDocument()
    const groupe = within(f.getByRole('group', { name: /Quantité retournée : Perruque/ }))
    fireEvent.click(groupe.getByRole('button', { name: 'Augmenter la quantité' }))
    fireEvent.click(f.getByLabelText(/Remettre en stock/))
    fireEvent.change(f.getByLabelText(/Motif/), { target: { value: 'Taille ne convient pas' } })
    await waitFor(() => {
      expect(f.getByRole('button', { name: 'Enregistrer le retour' })).toBeEnabled()
    })
    fireEvent.click(f.getByRole('button', { name: 'Enregistrer le retour' }))
    await waitFor(() => {
      expect(service.retournerVente).toHaveBeenCalledTimes(1)
    })
    expect(service.retournerVente.mock.calls[0]?.[0]).toMatchObject({
      venteId: ID,
      motif: 'Taille ne convient pas',
      modeRemboursement: 'especes',
      lignes: [{ ligneId: 'l1', quantite: 1, remisEnStock: false }],
    })
    expect(
      await screen.findByText(/Retour enregistré\. 15\s?000 FCFA à rendre/),
    ).toBeInTheDocument()
  })

  it('annule un paiement saisi par erreur (propriétaire)', async () => {
    service.obtenirVente.mockResolvedValue(PARTIELLE)
    service.annulerPaiementVente.mockResolvedValue(
      venteTest({
        encaisse: 0,
        reste: 30_000,
        statutPaiement: 'non_paye',
        paiements: [paiementTest({ montant: 10_000, annule: true, motifAnnulation: 'Doublon' })],
      }),
    )
    rendre('owner')
    await recu()
    fireEvent.click(screen.getByRole('button', { name: /Annuler le paiement de/ }))
    const f = fenetre('Annuler ce paiement ?')
    fireEvent.change(f.getByLabelText(/Motif/), { target: { value: 'Doublon' } })
    fireEvent.click(f.getByRole('button', { name: 'Annuler le paiement' }))
    await waitFor(() => {
      expect(service.annulerPaiementVente).toHaveBeenCalledWith('p1', 'Doublon', expect.any(String))
    })
    expect(await screen.findByText(/annulé : Doublon/)).toBeInTheDocument()
    expect(within(await recu()).getByText('À crédit')).toBeInTheDocument()
  })
})
