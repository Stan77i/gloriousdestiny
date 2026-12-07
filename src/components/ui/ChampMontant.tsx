import { useLayoutEffect, useRef, type InputHTMLAttributes } from 'react'
import { cx } from '@/lib/cx'
import { chiffresMontant, formaterSaisieMontant } from '@/lib/format/saisieMontant'
import { Champ, Saisie } from './Champs'

type Props = Omit<
  InputHTMLAttributes<HTMLInputElement>,
  'value' | 'onChange' | 'type' | 'inputMode' | 'children'
> & {
  libelle: string
  /** Montant en FCFA, null si le champ est vide. */
  valeur: number | null
  surChangement: (montant: number | null) => void
  aide?: string | undefined
  erreur?: string | undefined
  obligatoire?: boolean
}

/**
 * Montant en FCFA : clavier numérique du téléphone, séparateur de milliers pendant la saisie,
 * « FCFA » affiché à droite. Toujours un entier ; 0 est accepté (la règle métier décide).
 */
export function ChampMontant({
  libelle,
  valeur,
  surChangement,
  aide,
  erreur,
  obligatoire,
  className,
  ...props
}: Props) {
  const ref = useRef<HTMLInputElement>(null)
  // Nombre de chiffres avant le curseur, pour le replacer après le reformatage.
  const curseur = useRef<number | null>(null)
  const affiche = formaterSaisieMontant(valeur === null ? '' : String(valeur))

  useLayoutEffect(() => {
    const champ = ref.current
    if (!champ || curseur.current === null || document.activeElement !== champ) return
    let restants = curseur.current
    let position = 0
    while (position < affiche.length && restants > 0) {
      if (/\d/.test(affiche.charAt(position))) restants -= 1
      position += 1
    }
    champ.setSelectionRange(position, position)
    curseur.current = null
  }, [affiche])

  return (
    <Champ libelle={libelle} aide={aide} erreur={erreur} obligatoire={obligatoire ?? false}>
      {(attributs) => (
        <div className="relative">
          <Saisie
            {...attributs}
            {...props}
            ref={ref}
            type="text"
            inputMode="numeric"
            autoComplete="off"
            enterKeyHint="done"
            value={affiche}
            className={cx('pr-16 tabular-nums', className)}
            onChange={(e) => {
              const brut = e.target.value
              const avant = brut.slice(0, e.target.selectionStart ?? brut.length)
              curseur.current = chiffresMontant(avant).length
              const chiffres = chiffresMontant(brut)
              surChangement(chiffres ? Number(chiffres) : null)
            }}
          />
          <span
            aria-hidden="true"
            className="pointer-events-none absolute top-1/2 right-4 -translate-y-1/2 text-[13px] font-semibold text-encre-3"
          >
            FCFA
          </span>
        </div>
      )}
    </Champ>
  )
}
