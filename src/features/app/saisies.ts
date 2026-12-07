/**
 * Détection des saisies en cours, sans rien changer aux formulaires existants (lot 2.2).
 *
 * Chaque champ que l'utilisatrice modifie est retenu. Tant qu'il est encore affiché et qu'il
 * contient quelque chose, recharger la page le viderait : c'est une saisie en cours.
 * Quand le formulaire disparaît (modale fermée après enregistrement, autre écran), le champ
 * n'est plus affiché et ne compte plus. Un formulaire laissé ouvert compte toujours : c'est
 * volontairement prudent (la mise à jour attend alors le geste « Mettre à jour »).
 *
 * Non comptés : champs de recherche et zones marquées `data-sans-operation` (rien à perdre).
 */

type Champ = HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement

const TYPES_IGNORES = new Set(['search', 'button', 'submit', 'reset', 'hidden', 'image'])

function estChampSuivi(cible: EventTarget | null): cible is Champ {
  if (!(
    cible instanceof HTMLInputElement ||
    cible instanceof HTMLTextAreaElement ||
    cible instanceof HTMLSelectElement
  )) {
    return false
  }
  if (cible instanceof HTMLInputElement && TYPES_IGNORES.has(cible.type)) return false
  return cible.closest('[data-sans-operation]') === null
}

/** Le champ garde-t-il quelque chose qu'un rechargement ferait perdre ? */
function contientSaisie(champ: Champ): boolean {
  if (!champ.isConnected) return false
  if (champ instanceof HTMLSelectElement) return true
  if (champ instanceof HTMLInputElement && (champ.type === 'checkbox' || champ.type === 'radio')) {
    return true
  }
  if (champ instanceof HTMLInputElement && champ.type === 'file') {
    return (champ.files?.length ?? 0) > 0
  }
  return champ.value.trim() !== ''
}

/**
 * Commence à suivre les saisies du document. Renvoie :
 * - `saisieEnCours()` : vrai si un champ modifié est encore affiché et rempli ;
 * - `arreter()` : retire les écouteurs.
 */
export function suivreSaisies(
  doc: Document,
  surChangement: () => void = () => undefined,
): { saisieEnCours: () => boolean; arreter: () => void } {
  const touches = new Set<Champ>()

  const noter = (e: Event) => {
    if (!estChampSuivi(e.target)) return
    touches.add(e.target)
    surChangement()
  }
  doc.addEventListener('input', noter, true)
  doc.addEventListener('change', noter, true)

  return {
    saisieEnCours: () => {
      let enCours = false
      for (const champ of touches) {
        if (!champ.isConnected) touches.delete(champ)
        else if (contientSaisie(champ)) enCours = true
      }
      return enCours
    },
    arreter: () => {
      doc.removeEventListener('input', noter, true)
      doc.removeEventListener('change', noter, true)
      touches.clear()
    },
  }
}
