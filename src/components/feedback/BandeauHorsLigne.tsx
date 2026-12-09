import { useEnLigne } from '@/hooks/useEnLigne'

/** Bandeau affiché quand le réseau est coupé. */
export function BandeauHorsLigne() {
  const enLigne = useEnLigne()
  if (enLigne) return null
  return (
    <div
      role="status"
      aria-live="polite"
      className="bandeau-systeme bg-or px-3 py-2 text-center text-sm font-semibold text-sur-or"
    >
      <span className="mx-auto block max-w-[40rem] text-balance">
        Vous êtes hors ligne. Les dépenses, réceptions fournisseur et versements seront synchronisés
        au retour du réseau. Les commandes et réservations exigent une connexion.
      </span>
    </div>
  )
}
