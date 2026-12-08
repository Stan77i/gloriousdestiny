import { fireEvent, render, screen } from '@testing-library/react'
import type { ReactNode } from 'react'
import { NotificationsProvider } from '@/components/feedback/notifications/NotificationsProvider'
import { BandeauMiseAJour } from './BandeauMiseAJour'

const PRETE = { prete: true, masquee: false }

function rendre(ui: ReactNode) {
  return render(<NotificationsProvider>{ui}</NotificationsProvider>)
}

describe('bandeau « Nouvelle version prête » (lot 2.2)', () => {
  it('rien tant qu’aucune version n’est prête, ni après « Plus tard »', () => {
    const { rerender } = rendre(<BandeauMiseAJour etat={{ prete: false, masquee: false }} />)
    expect(screen.queryByRole('status')).toBeNull()
    rerender(
      <NotificationsProvider>
        <BandeauMiseAJour etat={{ prete: true, masquee: true }} />
      </NotificationsProvider>,
    )
    expect(screen.queryByRole('status')).toBeNull()
  })

  it('sans opération : « Mettre à jour » s’applique au premier toucher', () => {
    const appliquer = vi.fn()
    rendre(<BandeauMiseAJour etat={PRETE} operation={false} surAppliquer={appliquer} />)
    expect(screen.getByText('Nouvelle version prête')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Mettre à jour' }))
    expect(appliquer).toHaveBeenCalledTimes(1)
  })

  it('saisie en cours : prévient d’abord, n’applique qu’au second toucher', () => {
    const appliquer = vi.fn()
    rendre(<BandeauMiseAJour etat={PRETE} operation surAppliquer={appliquer} />)
    expect(screen.getByText(/s’installera après votre saisie en cours/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Mettre à jour' }))
    expect(appliquer).not.toHaveBeenCalled()
    expect(screen.getByText(/Elle sera perdue/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Mettre à jour quand même' }))
    expect(appliquer).toHaveBeenCalledTimes(1)
  })

  it('« Plus tard » reporte la mise à jour', () => {
    const reporter = vi.fn()
    rendre(<BandeauMiseAJour etat={PRETE} operation={false} surReporter={reporter} />)
    fireEvent.click(screen.getByRole('button', { name: 'Plus tard' }))
    expect(reporter).toHaveBeenCalledTimes(1)
  })

  it('le bandeau lui-même n’est jamais compté comme une saisie', () => {
    rendre(<BandeauMiseAJour etat={PRETE} operation={false} />)
    expect(screen.getAllByRole('status')[0]).toHaveAttribute('data-sans-operation')
  })
})
