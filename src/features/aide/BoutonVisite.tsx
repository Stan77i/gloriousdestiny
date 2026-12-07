import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import { CircleHelp } from 'lucide-react'
import { useLocation } from 'react-router'
import { BoutonIcone } from '@/components/ui/Bouton'
import type { Role } from '@/domain/roles'
import { cx } from '@/lib/cx'
import { aProposer, etapesDisponibles, visitePourChemin } from './moteur'
import {
  abonnerProgression,
  analyserProgression,
  instantaneProgression,
  noterVisite,
} from './progression'
import type { Etape, IssueVisite, Visite } from './types'
import { VisiteGuidee } from './VisiteGuidee'

type Props = {
  visite: Visite
  role: Role | null
  /** Identifiant du compte : la progression est propre à chaque personne. */
  userId: string
  /** Proposer la visite d'elle-même à la première venue (défaut : oui). */
  automatique?: boolean
  className?: string
}

/**
 * Essais de proposition automatique : laisse aux données de la page le temps d'arriver (une
 * étape sans cible est sautée ; une visite sans aucune cible n'est pas montrée).
 */
const ESSAIS_AUTO_MS = [1500, 4000, 8000]

/**
 * Bouton « ? » qui lance (ou relance) la visite de la page affichée, sinon la visite
 * principale. Geste inverse au même endroit : la croix de la bulle ferme la visite.
 * Première venue : la visite principale se propose une fois d'elle-même ; ensuite, la visite
 * d'une page se propose une fois à la première ouverture de cette page. Fermée ou terminée,
 * une visite ne revient que sur demande (ou si sa version change).
 */
export function BoutonVisite({ visite, role, userId, automatique = true, className }: Props) {
  const brut = useSyncExternalStore(
    abonnerProgression,
    () => instantaneProgression(userId),
    () => '',
  )
  const progression = useMemo(() => analyserProgression(brut), [brut])
  const { pathname } = useLocation()
  const visitePage = visitePourChemin(visite, pathname)
  const [enCours, setEnCours] = useState<{ visite: Visite; etapes: Etape[] } | null>(null)

  const lancer = useCallback(
    (v: Visite) => {
      const etapes = etapesDisponibles(v, role)
      if (etapes.length > 0) setEnCours({ visite: v, etapes })
    },
    [role],
  )

  useEffect(() => {
    if (!automatique || role === null || enCours) return
    const aLancer = aProposer(visite, progression)
      ? visite
      : visitePage !== visite && aProposer(visitePage, progression)
        ? visitePage
        : null
    if (!aLancer) return
    const minuteries = ESSAIS_AUTO_MS.map((delai) =>
      window.setTimeout(() => {
        const etapes = etapesDisponibles(aLancer, role)
        if (etapes.length > 0) {
          minuteries.forEach((m) => {
            window.clearTimeout(m)
          })
          setEnCours({ visite: aLancer, etapes })
        }
      }, delai),
    )
    return () => {
      minuteries.forEach((m) => {
        window.clearTimeout(m)
      })
    }
  }, [automatique, role, visite, visitePage, progression, lancer, enCours])

  const finir = useCallback(
    (issue: IssueVisite) => {
      if (enCours) noterVisite(userId, enCours.visite.id, enCours.visite.version, issue)
      setEnCours(null)
    },
    [userId, enCours],
  )

  if (role === null) return null
  return (
    <>
      {/* Téléphone : la barre du haut est déjà pleine (elle tient tout juste à 360 px), le
          bouton flotte au-dessus de la barre d'onglets ; à partir de 640 px, il rejoint la barre. */}
      <BoutonIcone
        libelle="Visite guidée"
        className={cx(
          'max-sm:fixed max-sm:right-4 max-sm:bottom-[calc(var(--barre-onglets)+0.75rem)] max-sm:z-30 max-sm:size-10 max-sm:shadow-flottant',
          className,
        )}
        aria-expanded={enCours !== null}
        onClick={() => {
          lancer(visitePage)
        }}
      >
        <CircleHelp />
      </BoutonIcone>
      {enCours && (
        <VisiteGuidee
          key={enCours.visite.id}
          titre={enCours.visite.titre}
          etapes={enCours.etapes}
          onFin={finir}
        />
      )}
    </>
  )
}
