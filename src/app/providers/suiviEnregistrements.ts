import type { QueryClient } from '@tanstack/react-query'
import { ajouterSource, signalerChangementOperations } from '@/features/app/operations'

/**
 * Enregistrements en cours (useMutation) : comptés comme opérations en cours (lot 2.2) ;
 * une nouvelle version de l'application attend qu'ils soient terminés.
 */
export function suivreEnregistrements(client: QueryClient): () => void {
  const retirer = ajouterSource(() => client.isMutating() > 0)
  const desabonner = client.getMutationCache().subscribe(() => {
    signalerChangementOperations()
  })
  return () => {
    desabonner()
    retirer()
  }
}
