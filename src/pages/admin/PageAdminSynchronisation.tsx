import { useEffect, useState } from 'react'
import { RefreshCw } from 'lucide-react'
import { Bouton } from '@/components/ui/Bouton'
import { EtatVide } from '@/components/ui/Etats'
import { useAuth } from '@/features/auth/useAuth'
import { listerOperations, type OperationHorsLigne } from '@/features/horsligne/stockage'
import { synchroniserCompte } from '@/features/horsligne/synchronisation'
import { useTitreDocument } from '@/hooks/useTitreDocument'

const LIBELLES: Record<OperationHorsLigne['statut'], string> = {
  en_attente: 'En attente',
  en_cours: 'En cours',
  confirmee: 'Confirmée par le serveur',
  refusee: 'Refusée',
  a_reessayer: 'À réessayer',
}

export function PageAdminSynchronisation() {
  useTitreDocument('Opérations en attente')
  const auth = useAuth()
  const [operations, setOperations] = useState<OperationHorsLigne[]>([])
  const [enCours, setEnCours] = useState(false)
  const compteId = auth.statut === 'connecte' ? auth.session.user.id : null

  async function synchroniser() {
    if (!compteId) return
    setEnCours(true)
    try {
      setOperations(await synchroniserCompte(compteId))
    } finally {
      setEnCours(false)
    }
  }

  useEffect(() => {
    const chargement = window.setTimeout(() => {
      if (compteId) {
        void listerOperations(compteId).then((resultat) => {
          setOperations(resultat)
        })
      }
    }, 0)
    return () => {
      window.clearTimeout(chargement)
    }
  }, [compteId])

  const visibles = operations.filter((operation) => operation.statut !== 'confirmee')
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6 p-4 sm:p-6">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-sm font-medium tracking-[0.18em] text-or-texte uppercase">
            Hors connexion
          </p>
          <h1 className="mt-2 text-2xl font-semibold text-encre">Opérations en attente</h1>
          <p className="mt-2 text-sm leading-relaxed text-encre-3">
            Une opération est confirmée uniquement après la réponse du serveur.
          </p>
        </div>
        <Bouton
          variante="secondaire"
          icone={<RefreshCw />}
          onClick={() => void synchroniser()}
          enCours={enCours}
        >
          Synchroniser
        </Bouton>
      </header>
      {visibles.length === 0 ? (
        <EtatVide titre="Aucune opération en attente">
          Les saisies hors ligne confirmées ne sont plus affichées ici.
        </EtatVide>
      ) : (
        <div className="grid gap-3">
          {visibles.map((operation) => (
            <article
              key={operation.id}
              className="rounded-2xl border border-filet bg-carte p-4 shadow-panneau"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-medium text-encre">{operation.type}</h2>
                <span className="rounded-full bg-carte-2 px-3 py-1 text-xs font-medium text-encre-2">
                  {LIBELLES[operation.statut]}
                </span>
              </div>
              <p className="mt-2 text-xs text-encre-3">
                Créée le {new Date(operation.creeLe).toLocaleString('fr-FR')}
              </p>
              {operation.erreur && <p className="mt-3 text-sm text-danger">{operation.erreur}</p>}
            </article>
          ))}
        </div>
      )}
    </div>
  )
}
