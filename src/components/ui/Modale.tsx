import { useEffect, useId, useRef, type ReactNode } from 'react'
import { X } from 'lucide-react'
import { cx } from '@/lib/cx'
import { BoutonIcone } from './Bouton'

type Props = {
  ouverte: boolean
  onFermer: () => void
  titre: string
  description?: string
  children: ReactNode
  pied?: ReactNode
  /**
   * `centre` : décision ou confirmation. `tiroir` : panneau latéral (détail, formulaire long).
   * `feuille` : feuille qui monte du bas sur téléphone (aperçu, comme dans une application),
   * fenêtre centrée sur ordinateur.
   */
  forme?: 'centre' | 'tiroir' | 'feuille'
  /** Masque l'en-tête (titre visible pour les lecteurs d'écran seulement). */
  sansEntete?: boolean
}

/**
 * Fenêtre modale sur l'élément natif <dialog> : piège du focus, touche Échap,
 * retour du focus et fond inerte fournis par le navigateur.
 * À réserver aux tâches qui exigent une interruption.
 */
export function Modale({
  ouverte,
  onFermer,
  titre,
  description,
  children,
  pied,
  forme = 'centre',
  sansEntete = false,
}: Props) {
  const ref = useRef<HTMLDialogElement>(null)
  const id = useId()

  useEffect(() => {
    const dialogue = ref.current
    if (!dialogue) return
    if (ouverte && !dialogue.open) dialogue.showModal()
    if (!ouverte && dialogue.open) dialogue.close()
  }, [ouverte])

  return (
    <dialog
      ref={ref}
      aria-labelledby={`${id}-titre`}
      aria-describedby={description ? `${id}-description` : undefined}
      onClose={onFermer}
      onClick={(e) => {
        // Clic sur le fond (hors du contenu) : fermeture.
        if (e.target === e.currentTarget) onFermer()
      }}
      className={cx(
        'm-0 bg-carte p-0 text-encre shadow-flottant backdrop:transition-opacity open:flex',
        forme === 'centre' &&
          'inset-x-4 top-1/2 mx-auto max-h-[85dvh] w-[calc(100%-2rem)] max-w-lg -translate-y-1/2 rounded-panneau transition-[opacity,translate] duration-300 ease-(--ease-sortie) starting:open:translate-y-[-46%] starting:open:opacity-0',
        forme === 'feuille' &&
          'inset-x-0 top-auto bottom-0 max-h-[92dvh] w-full max-w-none rounded-t-[28px] transition-[opacity,translate] duration-300 ease-(--ease-sortie) md:inset-x-4 md:top-1/2 md:bottom-auto md:mx-auto md:max-h-[88dvh] md:w-[calc(100%-2rem)] md:max-w-3xl md:-translate-y-1/2 md:rounded-panneau starting:open:translate-y-16 starting:open:opacity-0',
        forme === 'tiroir' &&
          'inset-y-0 right-0 left-auto h-dvh max-h-none w-full max-w-md rounded-l-panneau transition-[opacity,translate] duration-300 ease-(--ease-sortie) starting:open:translate-x-8 starting:open:opacity-0',
      )}
    >
      {/* Tiroir : toute la hauteur, l'en-tête reste visible et seul le contenu défile. */}
      <div className={cx('flex max-h-[inherit] w-full flex-col', forme === 'tiroir' && 'h-full')}>
        <header
          className={cx(
            'flex shrink-0 items-start justify-between gap-4 border-b border-filet px-6 py-5',
            // iPhone, app installée : le titre et « Fermer » restent sous la barre d'état.
            forme === 'tiroir' && 'pt-[calc(1.25rem+var(--zone-haut))]',
            sansEntete && 'sr-only',
          )}
        >
          <div>
            <h2 id={`${id}-titre`} className="text-[21px] font-semibold tracking-[-0.02em]">
              {titre}
            </h2>
            {description && (
              <p id={`${id}-description`} className="mt-1 text-sm text-encre-3">
                {description}
              </p>
            )}
          </div>
          <BoutonIcone
            libelle="Fermer"
            variante="fantome"
            onClick={onFermer}
            className="-mt-2 -mr-3"
          >
            <X />
          </BoutonIcone>
        </header>
        <div
          className={cx(
            'min-h-0 flex-1 overflow-y-auto overscroll-contain text-sm leading-relaxed text-encre-2',
            !sansEntete && 'px-6 py-5',
            // Sans pied, le bas du contenu reste au-dessus de la zone du geste d'accueil.
            !pied && forme !== 'centre' && 'pb-[calc(1.25rem+var(--zone-bas))]',
          )}
        >
          {children}
        </div>
        {pied && (
          <footer
            className={cx(
              'flex shrink-0 flex-wrap justify-end gap-3 border-t border-filet px-6 py-4',
              forme !== 'centre' && 'pb-[calc(1rem+var(--zone-bas))]',
            )}
          >
            {pied}
          </footer>
        )}
      </div>
    </dialog>
  )
}
