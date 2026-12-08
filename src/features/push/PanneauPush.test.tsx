import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import type * as Push from './push'
import { PanneauPush } from './PanneauPush'

const push = vi.hoisted(() => ({
  lireEtat: vi.fn(),
  activer: vi.fn(),
  desactiver: vi.fn(),
  modifierSujets: vi.fn(),
}))
vi.mock('./push', async (original) => ({ ...(await original<typeof Push>()), ...push }))

const CLE = 'cle-publique'

beforeEach(() => {
  vi.clearAllMocks()
  localStorage.clear()
})

describe('PanneauPush', () => {
  it('présélectionne le marketing et n’active qu’après le toucher d’autorisation', async () => {
    push.lireEtat.mockResolvedValue({ etat: 'inactif', cle: CLE, expire: false })
    push.activer.mockResolvedValue({
      etat: 'actif',
      cle: CLE,
      sujets: ['actualites', 'nouveautes', 'offres', 'conseils'],
    })
    render(<PanneauPush cible="public" />)
    const bouton = await screen.findByRole('button', { name: 'Activer les notifications' })
    expect(screen.getByText(/Vous choisissez les sujets/)).toBeInTheDocument()
    expect(bouton).not.toBeDisabled()
    expect(push.activer).not.toHaveBeenCalled()
    fireEvent.click(bouton)
    expect(push.activer).toHaveBeenCalledWith(
      'public',
      CLE,
      ['actualites', 'nouveautes', 'offres', 'conseils'],
      undefined,
    )
    expect(await screen.findByText('Activées sur cet appareil')).toBeInTheDocument()
  })

  it('« Non merci » : plus rien n’est proposé, sauf « Changer d’avis »', async () => {
    push.lireEtat.mockResolvedValue({ etat: 'inactif', cle: CLE, expire: false })
    render(<PanneauPush cible="public" />)
    fireEvent.click(await screen.findByRole('button', { name: 'Non merci' }))
    expect(
      screen.queryByRole('button', { name: 'Activer les notifications' }),
    ).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Changer d’avis' }))
    expect(screen.getByRole('button', { name: 'Activer les notifications' })).toBeInTheDocument()
  })

  it('refus du navigateur : on dit où changer d’avis, sans bouton pour forcer', async () => {
    push.lireEtat.mockResolvedValue({ etat: 'refuse' })
    render(<PanneauPush cible="public" />)
    expect(await screen.findByText('Notifications bloquées pour ce site')).toBeInTheDocument()
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })

  it('iPhone : explique l’installation sur l’écran d’accueil', async () => {
    push.lireEtat.mockResolvedValue({ etat: 'iphone-a-installer' })
    render(<PanneauPush cible="public" />)
    expect(
      await screen.findByText('Sur iPhone, installez d’abord l’application'),
    ).toBeInTheDocument()
  })

  it('abonné : modifier ses catégories, ou se désabonner au même endroit', async () => {
    push.lireEtat.mockResolvedValue({ etat: 'actif', cle: CLE, sujets: ['offres'] })
    push.modifierSujets.mockResolvedValue({
      etat: 'actif',
      cle: CLE,
      sujets: ['offres', 'conseils'],
    })
    push.desactiver.mockResolvedValue({ etat: 'inactif', cle: CLE, expire: false })
    render(<PanneauPush cible="public" />)
    expect(await screen.findByRole('checkbox', { name: /Promotions et offres/ })).toBeChecked()
    fireEvent.click(screen.getByRole('checkbox', { name: /Conseils/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer mes choix' }))
    expect(push.modifierSujets).toHaveBeenCalledWith(CLE, ['offres', 'conseils'])
    await waitFor(() => {
      expect(
        screen.queryByRole('button', { name: 'Enregistrer mes choix' }),
      ).not.toBeInTheDocument()
    })
    fireEvent.click(screen.getByRole('button', { name: 'Désactiver les notifications' }))
    expect(push.desactiver).toHaveBeenCalledWith('public', CLE, undefined)
    expect(
      await screen.findByRole('button', { name: 'Activer les notifications' }),
    ).toBeInTheDocument()
  })

  it('notifications non activées : invite à réactiver', async () => {
    push.lireEtat.mockResolvedValue({ etat: 'inactif', cle: CLE, expire: true })
    render(<PanneauPush cible="public" />)
    expect(
      await screen.findByText('Notifications non activées sur ce téléphone'),
    ).toBeInTheDocument()
  })

  it('remplace le refus technique par un message clair', async () => {
    push.lireEtat.mockResolvedValue({ etat: 'inactif', cle: CLE, expire: false })
    push.activer.mockRejectedValue({
      code: '22023',
      message: 'Abonnement du navigateur invalide',
    })
    render(<PanneauPush cible="public" />)
    fireEvent.click(await screen.findByRole('checkbox', { name: /Promotions et offres/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Activer les notifications' }))
    expect(
      await screen.findByText(/Les notifications ne sont pas activées sur ce téléphone/),
    ).toBeInTheDocument()
  })

  it('équipe : pas de catégories, abonnement du compte', async () => {
    push.lireEtat.mockResolvedValue({ etat: 'inactif', cle: CLE, expire: false })
    push.activer.mockResolvedValue({ etat: 'actif', cle: CLE, sujets: [] })
    render(<PanneauPush cible="equipe" userId="u1" />)
    const bouton = await screen.findByRole('button', { name: 'Activer les notifications' })
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument()
    fireEvent.click(bouton)
    expect(push.activer).toHaveBeenCalledWith('equipe', CLE, [], 'u1')
  })
})
