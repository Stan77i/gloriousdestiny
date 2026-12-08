import { useEffect, useRef, useState } from 'react'
import { RefreshCw } from 'lucide-react'
import { Bouton } from '@/components/ui/Bouton'
import { useNotifications } from '@/components/feedback/notifications/useNotifications'
import { useOperationEnCours } from '@/features/app/operations'
import { appliquerMiseAJour, reporterMiseAJour, useMiseAJour } from '@/features/app/installation'
import { jouer, vibrer } from '@/features/sons/sons'

/**
 * « Nouvelle version prête : Mettre à jour » (lot 2.2).
 * La mise à jour n'est jamais imposée : elle attend le geste, ou que l'application passe en
 * arrière-plan sans aucune opération en cours. « Plus tard » est le geste inverse : le bandeau
 * revient au prochain retour dans l'application.
 * Saisie en cours : le premier toucher prévient qu'elle serait perdue, le second confirme.
 */
export function BandeauMiseAJour({
  etat,
  operation,
  surAppliquer = appliquerMiseAJour,
  surReporter = reporterMiseAJour,
}: {
  /** Injectés pour les tests ; par défaut, l'état réel de l'application. */
  etat?: { prete: boolean; masquee: boolean } | undefined
  operation?: boolean | undefined
  surAppliquer?: () => void
  surReporter?: () => void
}) {
  const reel = useMiseAJour()
  const operationReelle = useOperationEnCours()
  const { notifier } = useNotifications()
  const [confirmation, setConfirmation] = useState(false)
  const { prete, masquee } = etat ?? reel
  const enCours = operation ?? operationReelle

  const signalDejaJoue = useRef(false)
  useEffect(() => {
    if (prete && !masquee && !signalDejaJoue.current) {
      signalDejaJoue.current = true
      jouer('mise-a-jour')
      vibrer([24, 70, 34, 70, 48])
      notifier(
        'Une nouvelle version de l’application est prête. Touchez « Mettre à jour » pour l’installer.',
        'info',
      )
    }
    if (!prete || masquee) signalDejaJoue.current = false
  }, [masquee, notifier, prete])

  if (!prete || masquee) return null

  const avertir = confirmation && enCours

  return (
    <div
      role="status"
      aria-live="polite"
      data-sans-operation
      className="fixed inset-x-3 top-[calc(0.5rem+var(--zone-haut))] z-[60] mx-auto flex max-w-xl flex-wrap items-center gap-x-3 gap-y-2 rounded-[20px] bg-carte p-3 pl-4 shadow-flottant sm:flex-nowrap"
    >
      <span
        aria-hidden="true"
        className="hidden size-9 shrink-0 place-items-center rounded-full bg-or text-sur-or sm:grid [&_svg]:size-4"
      >
        <RefreshCw />
      </span>
      <p className="min-w-0 flex-1 text-sm leading-snug text-encre">
        {avertir ? (
          <>
            <span className="font-semibold">Une saisie est en cours.</span> Elle sera perdue si vous
            mettez à jour maintenant.
          </>
        ) : (
          <>
            <span className="font-semibold">Nouvelle version prête</span>
            {enCours && (
              <span className="block text-encre-3">
                Elle s’installera après votre saisie en cours.
              </span>
            )}
          </>
        )}
      </p>
      <div className="flex shrink-0 gap-2">
        <Bouton
          variante="fantome"
          taille="petit"
          className="min-h-11"
          onClick={() => {
            setConfirmation(false)
            surReporter()
          }}
        >
          Plus tard
        </Bouton>
        <Bouton
          variante="principal"
          taille="petit"
          className="min-h-11"
          onClick={() => {
            if (enCours && !confirmation) {
              setConfirmation(true)
              return
            }
            surAppliquer()
          }}
        >
          {avertir ? 'Mettre à jour quand même' : 'Mettre à jour'}
        </Bouton>
      </div>
    </div>
  )
}
