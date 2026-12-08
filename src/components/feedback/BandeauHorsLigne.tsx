import { useEnLigne } from '@/hooks/useEnLigne'

/** Bandeau affiché quand le réseau est coupé. */
export function BandeauHorsLigne() {
  const enLigne = useEnLigne()
  if (enLigne) return null
  return (
    <div
      role="status"
      aria-live="polite"
      className="bg-or px-4 py-2 text-center text-sm font-semibold text-sur-or"
    >
      Vous êtes hors ligne. Les dépenses, réceptions fournisseur et versements seront synchronisés
      au retour du réseau. Les commandes et réservations exigent une connexion.
    </div>
  )
}
