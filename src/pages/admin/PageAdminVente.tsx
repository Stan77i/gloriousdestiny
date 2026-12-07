import { ArrowLeft, ReceiptText } from 'lucide-react'
import { Link, useParams } from 'react-router'
import { CHEMINS } from '@/app/router/chemins'
import { classesBouton } from '@/components/ui/classesBouton'
import { Squelette } from '@/components/ui/Chargeur'
import { EtatErreur, EtatVide } from '@/components/ui/Etats'
import { useAuth } from '@/features/auth/useAuth'
import { GestionVente } from '@/features/ventes/GestionVente'
import { ActionsRecu, RecuVente } from '@/features/ventes/RecuVente'
import { useVente } from '@/features/ventes/requetes'
import { useTitreDocument } from '@/hooks/useTitreDocument'
import { versErreurApp } from '@/lib/errors/versErreurApp'

/**
 * Détail d'une vente : son reçu, tel que la base le renvoie (obtenir_vente), et son suivi
 * (encaisser le reste, retour, annulation, paiements) selon le rôle.
 */
export function PageAdminVente() {
  const { id = '' } = useParams()
  const vente = useVente(id)
  const auth = useAuth()
  const role = auth.statut === 'connecte' ? (auth.profil?.role ?? null) : null
  useTitreDocument(vente.data ? `Vente ${vente.data.reference}` : 'Vente')

  return (
    <section className="flex flex-col gap-6">
      <Link
        to={CHEMINS.adminVentes}
        className={classesBouton('fantome', 'normal', 'recu-actions self-start no-underline')}
      >
        <ArrowLeft aria-hidden="true" />
        Toutes les ventes
      </Link>
      <div className="flex flex-col gap-1">
        <h1 className="text-[28px] font-semibold">Vente</h1>
        {vente.data && <p className="text-[15px] text-encre-2">{vente.data.reference}</p>}
      </div>

      {vente.isPending ? (
        <div aria-label="Chargement de la vente" className="flex max-w-md flex-col gap-3">
          <Squelette className="h-24" />
          <Squelette className="h-64" />
        </div>
      ) : vente.isError ? (
        versErreurApp(vente.error).code === 'introuvable' ? (
          <EtatVide titre="Vente introuvable" icone={<ReceiptText />}>
            Cette vente n'existe pas ou n'est plus accessible.
          </EtatVide>
        ) : (
          <EtatErreur
            message={versErreurApp(vente.error).message}
            onReessayer={() => void vente.refetch()}
          />
        )
      ) : (
        <div className="grid gap-6 lg:grid-cols-[minmax(0,28rem)_minmax(0,1fr)] lg:items-start">
          <div className="flex flex-col gap-4">
            <RecuVente vente={vente.data} />
            <ActionsRecu vente={vente.data} />
          </div>
          <GestionVente vente={vente.data} role={role} />
        </div>
      )}
    </section>
  )
}
