import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import { BandeauInventaire, TEXTE_BANDEAU_INVENTAIRE } from './BandeauInventaire'

const service = vi.hoisted(() => ({ inventaireEnCours: vi.fn<() => Promise<boolean>>() }))
vi.mock('@/services/inventaireOuverture.service', () => service)

function afficher() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <BandeauInventaire />
    </QueryClientProvider>,
  )
}

describe('bandeau public d’inventaire', () => {
  it('s’affiche pendant une séance', async () => {
    service.inventaireEnCours.mockResolvedValue(true)
    afficher()
    expect(await screen.findByRole('status')).toHaveTextContent(TEXTE_BANDEAU_INVENTAIRE)
    expect(TEXTE_BANDEAU_INVENTAIRE).toBe(
      'Inventaire en cours : certains articles peuvent être temporairement indisponibles. Merci de votre compréhension.',
    )
  })

  it('disparaît quand la séance est clôturée', async () => {
    service.inventaireEnCours.mockResolvedValueOnce(true).mockResolvedValue(false)
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    render(
      <QueryClientProvider client={client}>
        <BandeauInventaire />
      </QueryClientProvider>,
    )
    expect(await screen.findByRole('status')).toBeInTheDocument()
    await client.invalidateQueries({ queryKey: ['inventaire-en-cours'] })
    await vi.waitFor(() => {
      expect(screen.queryByRole('status')).not.toBeInTheDocument()
    })
  })

  it('reste absent si l’information est indisponible (site inchangé)', async () => {
    service.inventaireEnCours.mockRejectedValue(new Error('réseau'))
    afficher()
    await new Promise((r) => setTimeout(r, 20))
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })
})
