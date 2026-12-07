import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { NotificationsProvider } from '@/components/feedback/notifications/NotificationsProvider'
import type { Campagne } from '@/domain/marketing'
import type * as ServiceMarketing from '@/services/marketing.service'
import { PageAdminMarketing } from './PageAdminMarketing'

const service = vi.hoisted(() => ({
  listerCampagnes: vi.fn<() => Promise<Campagne[]>>(),
  etatMoteurPush: vi.fn(),
  audienceMarketing: vi.fn<() => Promise<number>>(),
  enregistrerCampagne: vi.fn<() => Promise<string>>(),
  programmerCampagne: vi.fn<() => Promise<void>>(),
  deprogrammerCampagne: vi.fn<() => Promise<void>>(),
  annulerCampagne: vi.fn<() => Promise<void>>(),
}))
vi.mock('@/services/marketing.service', async (original) => ({
  ...(await original<typeof ServiceMarketing>()),
  ...service,
}))
vi.mock('@/services/contenus.service', async (original) => ({
  ...(await original<object>()),
  listerContenusAdmin: vi.fn(() => Promise.resolve([])),
}))
vi.mock('@/services/catalogue.service', () => ({
  listerProduits: vi.fn(() => Promise.resolve([])),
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

function campagne(n: number, partiel: Partial<Campagne> = {}): Campagne {
  return {
    id: `00000000-0000-4000-8000-00000000000${String(n)}`,
    nom: `Campagne ${String(n)}`,
    titre: `Titre ${String(n)}`,
    message: 'Nouvelle collection disponible au salon.',
    lien: '/perruques',
    image_contenu_id: null,
    image_fichier: null,
    categorie: 'nouveautes',
    audience: 'abonnees',
    roles_cibles: [],
    statut: 'brouillon',
    envoi_prevu_at: null,
    envoyee_at: null,
    created_at: '2026-12-01T09:00:00Z',
    audience_actuelle: 12,
    envois: {
      destinataires: 0,
      en_attente: 0,
      envoye: 0,
      echec: 0,
      expire: 0,
      limite: 0,
      revoque: 0,
    },
    ...partiel,
  }
}

function rendre() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <NotificationsProvider>
        <MemoryRouter>
          <PageAdminMarketing />
        </MemoryRouter>
      </NotificationsProvider>
    </QueryClientProvider>,
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  service.etatMoteurPush.mockResolvedValue({
    actif: false,
    dernier_passage_at: null,
    envoi_actif: false,
  })
  service.audienceMarketing.mockResolvedValue(7)
  service.listerCampagnes.mockResolvedValue([
    campagne(1),
    campagne(2, {
      statut: 'programmee',
      envoi_prevu_at: '2026-12-10T09:00:00Z',
      audience_actuelle: 4,
    }),
    campagne(3, {
      statut: 'envoyee',
      envoyee_at: '2026-11-20T10:00:00Z',
      audience_actuelle: null,
      envois: {
        destinataires: 5,
        en_attente: 0,
        envoye: 3,
        echec: 1,
        expire: 1,
        limite: 0,
        revoque: 0,
      },
    }),
  ])
})

describe('PageAdminMarketing', () => {
  it('affiche les campagnes avec des chiffres réels et signale que l’envoi est inactif', async () => {
    rendre()
    expect(await screen.findByText('Campagne 1')).toBeInTheDocument()
    expect(screen.getByText('Envoi Push non activé')).toBeInTheDocument()
    expect(screen.getByText('12')).toBeInTheDocument()
    expect(screen.getByText('5')).toBeInTheDocument()
    expect(
      screen.getByText('3 reçue(s) par le service push · 1 échec(s) · 1 appareil(s) désabonné(s)'),
    ).toBeInTheDocument()
  })

  it('filtre par statut', async () => {
    rendre()
    await screen.findByText('Campagne 1')
    fireEvent.click(screen.getByRole('button', { name: 'Envoyée' }))
    expect(screen.queryByText('Campagne 1')).not.toBeInTheDocument()
    expect(screen.getByText('Campagne 3')).toBeInTheDocument()
  })

  it('remet une campagne programmée en brouillon', async () => {
    service.deprogrammerCampagne.mockResolvedValue()
    rendre()
    fireEvent.click(await screen.findByRole('button', { name: 'Remettre en brouillon' }))
    await waitFor(() => {
      expect(service.deprogrammerCampagne).toHaveBeenCalledWith(campagne(2).id, expect.anything())
    })
  })

  it('demande confirmation avant d’annuler', async () => {
    service.annulerCampagne.mockResolvedValue()
    rendre()
    fireEvent.click(await screen.findByRole('button', { name: 'Annuler Campagne 1' }))
    expect(service.annulerCampagne).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Annuler la campagne' }))
    await waitFor(() => {
      expect(service.annulerCampagne).toHaveBeenCalledWith(campagne(1).id, expect.anything())
    })
  })

  it('n’offre aucune action de modification sur une campagne envoyée', async () => {
    rendre()
    await screen.findByText('Campagne 3')
    expect(screen.queryByRole('button', { name: 'Modifier Campagne 3' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Annuler Campagne 3' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Voir Campagne 3' })).toBeInTheDocument()
  })

  it('crée un brouillon avec l’audience réelle et l’aperçu', async () => {
    service.enregistrerCampagne.mockResolvedValue(campagne(9).id)
    rendre()
    fireEvent.click(await screen.findByRole('button', { name: 'Nouvelle campagne' }))
    const dialogue = await screen.findByRole('dialog', { name: 'Nouvelle campagne' })
    fireEvent.change(within(dialogue).getByLabelText(/Nom interne/), {
      target: { value: 'Arrivage décembre' },
    })
    fireEvent.change(within(dialogue).getByLabelText(/Titre de la notification/), {
      target: { value: 'Nouvelles perruques' },
    })
    fireEvent.change(within(dialogue).getByLabelText(/Message/), {
      target: { value: 'Découvrez l’arrivage au salon.' },
    })
    expect(await within(dialogue).findByText('7')).toBeInTheDocument()
    expect(within(dialogue).getAllByText('Nouvelles perruques').length).toBeGreaterThan(0)
    fireEvent.click(within(dialogue).getByRole('button', { name: 'Enregistrer en brouillon' }))
    await waitFor(() => {
      expect(service.enregistrerCampagne).toHaveBeenCalledWith(null, {
        nom: 'Arrivage décembre',
        titre: 'Nouvelles perruques',
        message: 'Découvrez l’arrivage au salon.',
        lien: '/',
        categorie: 'nouveautes',
        audience: 'abonnees',
        rolesCibles: [],
        imageContenuId: null,
      })
    })
  })

  it('refuse un formulaire incomplet sans appeler la base', async () => {
    rendre()
    fireEvent.click(await screen.findByRole('button', { name: 'Nouvelle campagne' }))
    const dialogue = await screen.findByRole('dialog', { name: 'Nouvelle campagne' })
    fireEvent.click(within(dialogue).getByRole('button', { name: 'Enregistrer en brouillon' }))
    expect(await within(dialogue).findAllByText('Au moins 3 caractères')).toHaveLength(3)
    expect(service.enregistrerCampagne).not.toHaveBeenCalled()
  })

  it('refuse une heure d’envoi de nuit avant tout appel', async () => {
    rendre()
    fireEvent.click(await screen.findByRole('button', { name: 'Programmer' }))
    const dialogue = await screen.findByRole('dialog', { name: 'Programmer l’envoi' })
    fireEvent.change(within(dialogue).getByLabelText(/Heure/), { target: { value: '23:00' } })
    fireEvent.click(within(dialogue).getByRole('button', { name: 'Programmer' }))
    expect(await within(dialogue).findByText(/Pas d’envoi entre 21 h et 8 h/)).toBeInTheDocument()
    expect(service.programmerCampagne).not.toHaveBeenCalled()
  })
})
