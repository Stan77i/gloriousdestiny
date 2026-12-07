import { act, fireEvent, render, screen } from '@testing-library/react'
import { BoutonVisite } from './BoutonVisite'
import { lireProgression } from './progression'
import type { Visite } from './types'

const visite: Visite = {
  id: 'essai',
  version: 1,
  titre: 'Essai',
  etapes: [
    { id: 'a', titre: 'Première', texte: 'Texte A', cibles: ['#cible-a'] },
    { id: 'b', titre: 'Absente', texte: 'Texte B', cibles: ['#inexistante'] },
    { id: 'c', titre: 'Réservée', texte: 'Texte C', cibles: ['#cible-a'], roles: [] },
    { id: 'z', titre: 'Fin', texte: 'Texte Z' },
  ],
}

function Page({ role }: { role: 'ventes' | 'owner' }) {
  return (
    <>
      <button id="cible-a">Cible</button>
      <BoutonVisite visite={visite} role={role} userId="u1" automatique={false} />
    </>
  )
}

beforeEach(() => {
  localStorage.clear()
  // Absente de jsdom.
  Element.prototype.scrollIntoView = () => undefined
  // jsdom ne calcule pas de mise en page : tout élément a une taille.
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({
    top: 10,
    bottom: 50,
    left: 10,
    right: 110,
    width: 100,
    height: 40,
    x: 10,
    y: 10,
    toJSON: () => ({}),
  })
})
afterEach(() => {
  vi.restoreAllMocks()
})

describe('BoutonVisite', () => {
  it('montre seulement les étapes disponibles pour ce rôle, puis note la fin', () => {
    render(<Page role="ventes" />)
    fireEvent.click(screen.getByRole('button', { name: 'Visite guidée' }))
    expect(screen.getByRole('dialog', { name: 'Première' })).toBeInTheDocument()
    expect(screen.getByText(/1/, { selector: '.chiffres' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /Suivant/ }))
    expect(screen.getByRole('dialog', { name: 'Fin' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Terminer' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(lireProgression('u1')['essai']?.issue).toBe('terminee')
  })

  it('la propriétaire voit aussi l’étape réservée ; Échap ferme et note « passée »', () => {
    render(<Page role="owner" />)
    fireEvent.click(screen.getByRole('button', { name: 'Visite guidée' }))
    fireEvent.keyDown(window, { key: 'ArrowRight' })
    expect(screen.getByRole('dialog', { name: 'Réservée' })).toBeInTheDocument()
    fireEvent.keyDown(window, { key: 'ArrowLeft' })
    expect(screen.getByRole('dialog', { name: 'Première' })).toBeInTheDocument()
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(lireProgression('u1')['essai']?.issue).toBe('passee')
  })

  it('se propose d’elle-même une seule fois', () => {
    vi.useFakeTimers()
    const { unmount } = render(
      <>
        <button id="cible-a">Cible</button>
        <BoutonVisite visite={visite} role="ventes" userId="u1" />
      </>,
    )
    act(() => {
      vi.advanceTimersByTime(1000)
    })
    expect(screen.getByRole('dialog', { name: 'Première' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Fermer la visite' }))
    unmount()
    render(
      <>
        <button id="cible-a">Cible</button>
        <BoutonVisite visite={visite} role="ventes" userId="u1" />
      </>,
    )
    act(() => {
      vi.advanceTimersByTime(1000)
    })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    vi.useRealTimers()
  })
})
