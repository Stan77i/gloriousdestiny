import { useInventaireEnCours } from '@/features/inventaire/useInventaireEnCours'

/**
 * Bandeau public pendant l'inventaire d'ouverture (lot 2.1). Il apparaît et disparaît seul selon la base
 * (relu chaque minute et au retour sur l'onglet). Il ne change ni le parcours, ni les prix, ni le lien WhatsApp.
 */
export const TEXTE_BANDEAU_INVENTAIRE =
  'Inventaire en cours : certains articles peuvent être temporairement indisponibles. Merci de votre compréhension.'

export function BandeauInventaire() {
  const enCours = useInventaireEnCours()
  if (enCours.data !== true) return null
  return (
    <div
      role="status"
      className="bandeau-systeme border-b border-filet bg-carte-2 px-3 py-2 text-center text-[13px] leading-snug text-encre-2"
    >
      <span className="mx-auto block max-w-[34rem] text-balance">{TEXTE_BANDEAU_INVENTAIRE}</span>
    </div>
  )
}
