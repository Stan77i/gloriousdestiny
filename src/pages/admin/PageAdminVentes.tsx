import { ReceiptText } from 'lucide-react'
import { EtatVide } from '@/components/ui/Etats'
import { useTitreDocument } from '@/hooks/useTitreDocument'

/** Ventes au comptoir (lot 2.4). La liste arrive à l'étape 5. */
export function PageAdminVentes() {
  useTitreDocument('Ventes')
  return (
    <section className="flex flex-col gap-6">
      <h1 className="text-[28px] font-semibold">Ventes</h1>
      <EtatVide titre="Liste en préparation" icone={<ReceiptText />}>
        La liste des ventes arrive à une prochaine étape.
      </EtatVide>
    </section>
  )
}
