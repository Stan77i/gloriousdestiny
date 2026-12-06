import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { NotificationsProvider } from '@/components/feedback/notifications/NotificationsProvider'
import type { EtatVersements } from '@/services/versements.service'
import { PanneauVersements } from './PanneauVersements'

const service = vi.hoisted(() => ({
  etatVersements: vi.fn<(id: string) => Promise<EtatVersements>>(),
  listerModesActifs: vi.fn(() =>
    Promise.resolve([
      { code: 'especes', libelle: 'Espèces', exigeReference: false },
      { code: 'wave', libelle: 'Wave', exigeReference: true },
    ]),
  ),
  enregistrerVersement: vi.fn<(v: unknown) => Promise<void>>(),
  annulerVersement: vi.fn(() => Promise.resolve()),
}))
vi.mock('@/services/versements.service', () => service)

// jsdom ne dessine pas <dialog> : ouverture et fermeture simulées.
Object.assign(HTMLDialogElement.prototype, {
  showModal(this: HTMLDialogElement) {
    this.open = true
  },
  close(this: HTMLDialogElement) {
    this.open = false
  },
})

const ID = '11111111-1111-4111-8111-111111111111'
function etat(partiel: Partial<EtatVersements> = {}): EtatVersements {
  return {
    commandeId: ID,
    statut: 'livree',
    statutPaiement: 'partiel',
    total: 50000,
    retourne: 0,
    du: 50000,
    encaisse: 20000,
    rembourse: 0,
    recu: 20000,
    solde: 30000,
    tropPercu: 0,
    peutEncaisser: true,
    peutRembourser: false,
    peutAnnuler: false,
    versements: [
      {
        id: '22222222-2222-4222-8222-222222222222',
        sens: 'encaissement',
        montant: 20000,
        mode: 'wave',
        modeLibelle: 'Wave',
        reference: 'WV-TX-0001',
        recuLe: '2026-12-06T10:00:00Z',
        annule: false,
        motifAnnulation: null,
        auteur: 'Vendeuse',
      },
    ],
    ...partiel,
  }
}

function afficher() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <NotificationsProvider>
        <PanneauVersements commandeId={ID} />
      </NotificationsProvider>
    </QueryClientProvider>,
  )
}

beforeEach(() => {
  service.etatVersements.mockReset()
  service.enregistrerVersement.mockReset()
})

describe('panneau des versements', () => {
  it('affiche le dû, le reçu, le reste et l’historique, sans parler de paiement en ligne', async () => {
    service.etatVersements.mockResolvedValue(etat())
    const { container } = afficher()
    expect(await screen.findByText('Montant dû')).toBeInTheDocument()
    expect(screen.getByText('Reste à recevoir').nextSibling).toHaveTextContent('30')
    expect(screen.getByText(/Réf\. WV-TX-0001/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Enregistrer un versement reçu/ })).toBeVisible()
    expect(screen.queryByRole('button', { name: /remboursement/i })).toBeNull()
    expect(container.textContent).not.toMatch(/payer|paiement en ligne|carte bancaire/i)
  })

  it('exige la référence Wave, puis n’enregistre qu’un versement malgré le double clic', async () => {
    service.etatVersements.mockResolvedValue(etat())
    let terminer: () => void = () => undefined
    service.enregistrerVersement.mockImplementation(
      () =>
        new Promise<void>((r) => {
          terminer = r
        }),
    )
    afficher()
    fireEvent.click(await screen.findByRole('button', { name: /Enregistrer un versement reçu/ }))
    const modale = within(await screen.findByRole('dialog'))
    expect(modale.getByLabelText(/Montant reçu/)).toHaveValue('30000')
    await waitFor(() => {
      expect(modale.getByRole('option', { name: 'Wave' })).toBeInTheDocument()
    })
    fireEvent.change(modale.getByLabelText(/^Mode/), { target: { value: 'wave' } })
    fireEvent.click(modale.getByRole('button', { name: 'Enregistrer le versement' }))
    expect(await modale.findByText(/Référence obligatoire/)).toBeInTheDocument()
    expect(service.enregistrerVersement).not.toHaveBeenCalled()

    fireEvent.change(modale.getByLabelText(/Référence de la transaction/), {
      target: { value: ' WV-TX-0002 ' },
    })
    const bouton = modale.getByRole('button', { name: 'Enregistrer le versement' })
    fireEvent.click(bouton)
    fireEvent.click(bouton)
    await waitFor(() => {
      expect(service.enregistrerVersement).toHaveBeenCalledTimes(1)
    })
    expect(service.enregistrerVersement).toHaveBeenCalledWith(
      expect.objectContaining({
        commandeId: ID,
        sens: 'encaissement',
        montant: 30000,
        mode: 'wave',
        reference: 'WV-TX-0002',
        cle: expect.stringMatching(/^[0-9a-f-]{36}$/) as unknown as string,
      }),
    )
    terminer()
  })

  it('refuse un montant supérieur au reste à recevoir sans appeler la base', async () => {
    service.etatVersements.mockResolvedValue(etat())
    afficher()
    fireEvent.click(await screen.findByRole('button', { name: /Enregistrer un versement reçu/ }))
    const modale = within(await screen.findByRole('dialog'))
    fireEvent.change(modale.getByLabelText(/Montant reçu/), { target: { value: '60 000' } })
    fireEvent.click(modale.getByRole('button', { name: 'Enregistrer le versement' }))
    expect(await modale.findByText(/c’est ce qui reste à recevoir/)).toBeInTheDocument()
    expect(service.enregistrerVersement).not.toHaveBeenCalled()
  })

  it('signale le trop-perçu ; seule la direction voit le remboursement', async () => {
    const annulee = etat({
      statut: 'annulee',
      statutPaiement: 'paye',
      du: 0,
      recu: 50000,
      solde: 0,
      tropPercu: 50000,
      peutEncaisser: false,
    })
    service.etatVersements.mockResolvedValue(annulee)
    const { unmount } = afficher()
    expect(await screen.findByText(/Trop-perçu à rembourser : 50/)).toBeInTheDocument()
    expect(screen.getByText(/Seules la propriétaire et l’administration/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Enregistrer/ })).toBeNull()
    unmount()

    service.etatVersements.mockResolvedValue({
      ...annulee,
      peutRembourser: true,
      peutAnnuler: true,
    })
    afficher()
    fireEvent.click(await screen.findByRole('button', { name: /Enregistrer un remboursement/ }))
    const modale = within(await screen.findByRole('dialog'))
    expect(modale.getByLabelText(/Montant rendu/)).toHaveValue('50000')
    expect(screen.getAllByRole('button', { name: 'Annuler' }).length).toBeGreaterThan(0)
  })

  it('affiche le chargement puis une erreur lisible avec « Réessayer »', async () => {
    service.etatVersements.mockRejectedValue({ message: 'ACCES_REFUSE', code: '42501' })
    afficher()
    expect(screen.getByText('Chargement des versements…')).toBeInTheDocument()
    expect(await screen.findByText(/pas l'autorisation/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Réessayer' })).toBeInTheDocument()
  })
})
