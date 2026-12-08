import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { createMemoryRouter } from 'react-router'
import { RouterProvider } from 'react-router/dom'
import { estErreurChargementModule } from '@/lib/errors/chargementModule'
import { PageErreurRoute } from './PageErreurRoute'

const installation = vi.hoisted(() => ({
  appliquerMiseAJour: vi.fn(),
  verifierMiseAJour: vi.fn(),
}))
vi.mock('@/features/app/installation', () => installation)

function routeurEchouant(erreur: Error) {
  return createMemoryRouter(
    [
      {
        path: '/',
        errorElement: <PageErreurRoute />,
        lazy: () => Promise.reject(erreur),
      },
    ],
    { initialEntries: ['/'] },
  )
}

describe('écran qui n’a pas pu être chargé (lot 2.2)', () => {
  beforeEach(() => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
  })
  afterEach(() => {
    vi.restoreAllMocks()
    installation.appliquerMiseAJour.mockClear()
    installation.verifierMiseAJour.mockClear()
  })

  it.each([
    'Failed to fetch dynamically imported module: https://x/assets/PageAdminStock-a1.js',
    'error loading dynamically imported module: https://x/assets/a.js',
    'Importing a module script failed.',
    'Unable to preload CSS for /assets/a.css',
  ])('reconnaît « %s »', (message) => {
    expect(estErreurChargementModule(new TypeError(message))).toBe(true)
  })

  it('ne confond pas les autres erreurs', () => {
    expect(estErreurChargementModule(new TypeError('Failed to fetch'))).toBe(false)
    expect(estErreurChargementModule({ message: 'ACCES_REFUSE' })).toBe(false)
    expect(estErreurChargementModule(null)).toBe(false)
  })

  it('propose de recharger l’application et cherche aussitôt la nouvelle version', async () => {
    render(
      <RouterProvider
        router={routeurEchouant(
          new TypeError('Failed to fetch dynamically imported module: /assets/x.js'),
        )}
      />,
    )
    expect(await screen.findByText('Cet écran n’a pas pu s’ouvrir.')).toBeInTheDocument()
    expect(screen.getByText(/nouvelle version de l’application a été publiée/)).toBeInTheDocument()
    await waitFor(() => {
      expect(installation.verifierMiseAJour).toHaveBeenCalled()
    })
    fireEvent.click(screen.getByRole('button', { name: 'Recharger l’application' }))
    expect(installation.appliquerMiseAJour).toHaveBeenCalledTimes(1)
  })

  it('autre erreur : message habituel, inchangé', async () => {
    render(<RouterProvider router={routeurEchouant(new Error('ACCES_REFUSE'))} />)
    expect(await screen.findByText('Un problème est survenu.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Recharger la page' })).toBeInTheDocument()
    expect(installation.verifierMiseAJour).not.toHaveBeenCalled()
  })
})
