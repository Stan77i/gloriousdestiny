import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import type { ReactNode } from 'react'
import { ErreurApp } from '@/lib/errors/ErreurApp'
import { ligneTest, paiementTest, venteTest } from '@/test/ventes'
import { clienteDuRecu, situationVente } from './recu'
import { ActionsRecu, RecuVente } from './RecuVente'

const service = vi.hoisted(() => ({
  recuVente: vi.fn<(id: string) => Promise<string>>(),
}))
vi.mock('@/services/ventes.service', () => service)

const TEXTE = 'GLORIOUS DESTINY\nReçu VTE-2612-0007\nTotal : 30 000 FCFA'

function avecRequetes(enfant: ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(<QueryClientProvider client={client}>{enfant}</QueryClientProvider>)
}

const montant = (libelle: string) =>
  screen.getByText(libelle).nextSibling?.textContent?.replace(/\s/g, '')

beforeEach(() => {
  service.recuVente.mockReset()
  service.recuVente.mockResolvedValue(TEXTE)
})

describe('situation de la vente', () => {
  it('lit le statut de la base : payée, en partie, à crédit, annulée', () => {
    expect(situationVente(venteTest()).libelle).toBe('Payée')
    expect(
      situationVente(venteTest({ statutPaiement: 'partiel', encaisse: 10_000, reste: 20_000 }))
        .libelle,
    ).toBe('Payée en partie')
    expect(
      situationVente(venteTest({ statutPaiement: 'non_paye', encaisse: 0, reste: 30_000 })),
    ).toEqual({ libelle: 'À crédit', ton: 'alerte' })
    expect(situationVente(venteTest({ annulee: true })).libelle).toBe('Vente annulée')
  })

  it('nomme la cliente : fiche, sinon nom libre', () => {
    expect(clienteDuRecu(venteTest())).toBeNull()
    expect(clienteDuRecu(venteTest({ nomClientLibre: 'Awa' }))).toBe('Awa')
    expect(
      clienteDuRecu(
        venteTest({
          cliente: { id: 'c', nom: 'Mme Kouassi', telephone: null },
          nomClientLibre: 'x',
        }),
      ),
    ).toBe('Mme Kouassi')
  })
})

describe('reçu visuel', () => {
  it('affiche exactement les montants renvoyés par la base', () => {
    // Montants volontairement « faux » : le reçu ne doit rien recalculer.
    render(
      <RecuVente
        vente={venteTest({
          sousTotal: 30_000,
          remise: 3_000,
          du: 27_000,
          encaisse: 12_345,
          reste: 14_655,
          statutPaiement: 'partiel',
          nomClientLibre: 'Awa',
          lignes: [ligneTest({ prixCatalogue: 18_000 })],
          paiements: [
            paiementTest({ montant: 12_345, mode: 'wave', modeLibelle: 'Wave', reference: 'W-1' }),
            paiementTest({ id: 'p2', montant: 9_999, annule: true }),
          ],
        })}
      />,
    )
    const recu = screen.getByRole('article', { name: 'Reçu VTE-2612-0007' })
    expect(within(recu).getByText('Perruque Body Wave · 22 pouces')).toBeInTheDocument()
    expect(within(recu).getByText(/2 × 15\s?000 FCFA/)).toBeInTheDocument()
    expect(within(recu).getByText(/18\s?000 FCFA/)).toHaveClass('line-through')
    expect(montant('Sous-total')).toBe('30000FCFA')
    expect(montant('Remise')).toBe('−3000FCFA')
    expect(montant('Total')).toBe('27000FCFA')
    expect(montant('Encaissé')).toBe('12345FCFA')
    expect(montant('Reste à payer')).toBe('14655FCFA')
    expect(within(recu).getByText('Payé (Wave) · W-1')).toBeInTheDocument()
    // Le paiement annulé n'apparaît pas.
    expect(within(recu).queryByText(/9\s?999/)).not.toBeInTheDocument()
    expect(within(recu).getByText('Payée en partie')).toBeInTheDocument()
    expect(within(recu).getByText('Cliente : Awa')).toBeInTheDocument()
  })

  it('vente à crédit : aucun paiement, tout reste dû', () => {
    render(
      <RecuVente
        vente={venteTest({
          encaisse: 0,
          reste: 30_000,
          statutPaiement: 'non_paye',
          paiements: [],
        })}
      />,
    )
    expect(screen.getByText('À crédit')).toBeInTheDocument()
    expect(screen.getByText('Aucun paiement reçu.')).toBeInTheDocument()
    expect(montant('Reste à payer')).toBe('30000FCFA')
    expect(screen.queryByText('Sous-total')).not.toBeInTheDocument()
  })

  it("n'affiche aucun coût d'achat", () => {
    render(<RecuVente vente={venteTest()} />)
    expect(screen.queryByText(/co[uû]t|achat|marge/i)).not.toBeInTheDocument()
  })
})

describe('actions du reçu', () => {
  it('WhatsApp : texte de recu_vente, envoyé au numéro de la cliente', async () => {
    avecRequetes(
      <ActionsRecu
        vente={venteTest({ cliente: { id: 'c', nom: 'Awa', telephone: '+2250701020304' } })}
      />,
    )
    const lien = await screen.findByRole('link', { name: /Envoyer par WhatsApp/ })
    expect(lien).toHaveAttribute(
      'href',
      `https://wa.me/2250701020304?text=${encodeURIComponent(TEXTE)}`,
    )
    expect(service.recuVente).toHaveBeenCalledWith(venteTest().id)
  })

  it('WhatsApp sans numéro : le destinataire se choisit dans WhatsApp', async () => {
    avecRequetes(<ActionsRecu vente={venteTest()} />)
    const lien = await screen.findByRole('link', { name: /Envoyer par WhatsApp/ })
    expect(lien.getAttribute('href')).toMatch(/^https:\/\/wa\.me\/\?text=/)
  })

  it('texte indisponible : message, réessai, impression toujours possible', async () => {
    service.recuVente.mockRejectedValueOnce(new ErreurApp('reseau', 'Connexion perdue.'))
    avecRequetes(<ActionsRecu vente={venteTest()} />)
    expect(await screen.findByText('Texte du reçu indisponible')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Envoyer par WhatsApp/ })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Imprimer' })).toBeEnabled()
    fireEvent.click(screen.getByRole('button', { name: 'Réessayer' }))
    expect(await screen.findByRole('link', { name: /Envoyer par WhatsApp/ })).toBeInTheDocument()
  })

  it('imprime, et explique un échec d’impression', async () => {
    const print = vi.spyOn(window, 'print').mockImplementation(() => undefined)
    avecRequetes(<ActionsRecu vente={venteTest()} />)
    fireEvent.click(screen.getByRole('button', { name: 'Imprimer' }))
    expect(print).toHaveBeenCalledTimes(1)
    print.mockImplementation(() => {
      throw new Error('bloqué')
    })
    fireEvent.click(screen.getByRole('button', { name: 'Imprimer' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(/Impression impossible/)
    print.mockRestore()
  })

  it('copie le texte, et explique un échec de copie', async () => {
    const writeText = vi.fn<(t: string) => Promise<void>>(() => Promise.resolve())
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
    avecRequetes(<ActionsRecu vente={venteTest()} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Copier le texte' }))
    await waitFor(() => {
      expect(writeText).toHaveBeenCalledWith(TEXTE)
    })
    expect(await screen.findByRole('status')).toHaveTextContent('Texte du reçu copié.')
    writeText.mockRejectedValueOnce(new Error('refus'))
    fireEvent.click(screen.getByRole('button', { name: 'Copier le texte' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(/Copie impossible/)
  })
})
