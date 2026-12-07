import { useEffect } from 'react'
import { isRouteErrorResponse, useRouteError } from 'react-router'
import { Bouton } from '@/components/ui/Bouton'
import { appliquerMiseAJour, verifierMiseAJour } from '@/features/app/installation'
import { estErreurChargementModule } from '@/lib/errors/chargementModule'
import { versErreurApp } from '@/lib/errors/versErreurApp'
import { PageIntrouvable } from './PageIntrouvable'

/** Erreur inattendue pendant le rendu ou le chargement d'une route. */
export function PageErreurRoute() {
  const erreur = useRouteError()
  const chargement = estErreurChargementModule(erreur)

  // Écran introuvable : une nouvelle publication est probable, on la cherche tout de suite
  // pour que « Recharger » installe directement la nouvelle version.
  useEffect(() => {
    if (chargement) verifierMiseAJour()
  }, [chargement])

  if (isRouteErrorResponse(erreur) && erreur.status === 404) return <PageIntrouvable />

  console.error(erreur)

  if (chargement) {
    const enLigne = typeof navigator === 'undefined' || navigator.onLine
    return (
      <main className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center gap-5 px-4 text-center">
        <h1 className="titre-affiche text-[40px] text-encre">Cet écran n’a pas pu s’ouvrir.</h1>
        <p className="text-sm leading-relaxed text-encre-2">
          {enLigne
            ? 'Une nouvelle version de l’application a été publiée depuis son ouverture. Rechargez pour l’obtenir : rien de ce qui a été enregistré n’est perdu.'
            : 'La connexion semble coupée. Rechargez dès le retour du réseau : rien de ce qui a été enregistré n’est perdu.'}
        </p>
        <Bouton
          onClick={() => {
            appliquerMiseAJour()
          }}
        >
          Recharger l’application
        </Bouton>
      </main>
    )
  }

  const message = versErreurApp(erreur).message

  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center gap-5 px-4 text-center">
      <h1 className="titre-affiche text-[40px] text-encre">Un problème est survenu.</h1>
      <p className="text-sm leading-relaxed text-encre-2">{message}</p>
      <Bouton
        variante="secondaire"
        onClick={() => {
          window.location.reload()
        }}
      >
        Recharger la page
      </Bouton>
    </main>
  )
}
