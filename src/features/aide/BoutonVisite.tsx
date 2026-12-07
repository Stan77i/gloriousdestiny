import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import { CircleHelp } from 'lucide-react'
import { BoutonIcone } from '@/components/ui/Bouton'
import type { Role } from '@/domain/roles'
import { aProposer, etapesDisponibles } from './moteur'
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

const DELAI_AUTO_MS = 800

/**
 * Bouton « ? » qui lance (ou relance) une visite guidée. Geste inverse au même endroit : la
 * croix de la bulle ferme la visite. À la première venue, la visite se lance d'elle-même une
 * seule fois ; fermée ou terminée, elle ne revient que sur demande (ou si sa version change).
 */
export function BoutonVisite({ visite, role, userId, automatique = true, className }: Props) {
  const brut = useSyncExternalStore(
    abonnerProgression,
    () => instantaneProgression(userId),
    () => '',
  )
  const progression = useMemo(() => analyserProgression(brut), [brut])
  const [etapes, setEtapes] = useState<Etape[] | null>(null)

  const lancer = useCallback(() => {
    const dispo = etapesDisponibles(visite, role)
    if (dispo.length > 0) setEtapes(dispo)
  }, [visite, role])

  useEffect(() => {
    if (!automatique || role === null || !aProposer(visite, progression)) return
    const minuterie = window.setTimeout(lancer, DELAI_AUTO_MS)
    return () => {
      window.clearTimeout(minuterie)
    }
  }, [automatique, role, visite, progression, lancer])

  const finir = useCallback(
    (issue: IssueVisite) => {
      noterVisite(userId, visite.id, visite.version, issue)
      setEtapes(null)
    },
    [userId, visite],
  )

  if (role === null) return null
  return (
    <>
      <BoutonIcone
        libelle="Visite guidée"
        className={className}
        aria-expanded={etapes !== null}
        onClick={lancer}
      >
        <CircleHelp />
      </BoutonIcone>
      {etapes && <VisiteGuidee titre={visite.titre} etapes={etapes} onFin={finir} />}
    </>
  )
}
