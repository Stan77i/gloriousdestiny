import { createBrowserRouter } from 'react-router'
import { RouterProvider } from 'react-router/dom'
import { useEffect } from 'react'
import { BandeauMiseAJour } from '@/components/feedback/BandeauMiseAJour'
import { ecouterServiceWorker } from '@/features/push/ecoute'
import { activerSiAutorise } from '@/features/push/push'
import { Fournisseurs } from './providers/Fournisseurs'
import { routes } from './router/routes'

// basename : le site peut être servi dans un sous-dossier (GitHub Pages).
const routeur = createBrowserRouter(routes, { basename: import.meta.env.BASE_URL })

// Toucher d'une notification alors que l'application est ouverte : elle change de page elle-même.
ecouterServiceWorker((chemin) => void routeur.navigate(chemin))

export function App() {
  useEffect(() => {
    void activerSiAutorise()
  }, [])

  return (
    <Fournisseurs>
      {/* Nouvelle version prête : proposée partout (site, application, espace équipe). */}
      <BandeauMiseAJour />
      <RouterProvider router={routeur} />
    </Fournisseurs>
  )
}
