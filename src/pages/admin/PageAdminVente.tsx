import { ArrowLeft, ReceiptText } from 'lucide-react'
import { Link } from 'react-router'
import { CHEMINS } from '@/app/router/chemins'
import { classesBouton } from '@/components/ui/classesBouton'
import { EtatVide } from '@/components/ui/Etats'
import { useTitreDocument } from '@/hooks/useTitreDocument'

/** Détail d'une vente (lot 2.4). Le contenu arrive à l'étape 5. */
export function PageAdminVente() {
  useTitreDocument('Vente')
  return (
    <section className="flex flex-col gap-6">
      <Link
        to={CHEMINS.adminVentes}
        className={classesBouton('fantome', 'normal', 'self-start no-underline')}
      >
        <ArrowLeft aria-hidden="true" />
        Toutes les ventes
      </Link>
      <h1 className="text-[28px] font-semibold">Vente</h1>
      <EtatVide titre="Détail en préparation" icone={<ReceiptText />}>
        Le détail de la vente arrive à une prochaine étape.
      </EtatVide>
    </section>
  )
}
