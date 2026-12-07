import { ReceiptText, ShoppingBag } from 'lucide-react'
import { Link } from 'react-router'
import { CHEMINS } from '@/app/router/chemins'
import { classesBouton } from '@/components/ui/classesBouton'
import { EtatVide } from '@/components/ui/Etats'
import { useTitreDocument } from '@/hooks/useTitreDocument'

/** Vente au comptoir (lot 2.4). Le catalogue et le panier arrivent à l'étape 2. */
export function PageAdminVendre() {
  useTitreDocument('Vendre')
  return (
    <section className="flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <h1 className="text-[28px] font-semibold">Vendre</h1>
        <Link
          to={CHEMINS.adminVentes}
          className={classesBouton('secondaire', 'normal', 'no-underline')}
        >
          <ReceiptText aria-hidden="true" />
          Ventes
        </Link>
      </div>
      <EtatVide titre="Caisse en préparation" icone={<ShoppingBag />}>
        L’écran de vente arrive à la prochaine étape.
      </EtatVide>
    </section>
  )
}
