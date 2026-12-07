import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { ArrowLeft, ArrowRight, X } from 'lucide-react'
import { Bouton, BoutonIcone } from '@/components/ui/Bouton'
import { useMouvementReduit } from '@/hooks/useMouvementReduit'
import { placerBulle, positionDefilement, reserveBas, trouverCible } from './moteur'
import type { Etape, IssueVisite } from './types'

type Props = {
  titre: string
  etapes: readonly Etape[]
  /** Appelé une seule fois : 'terminee' (dernière étape validée) ou 'passee' (fermeture). */
  onFin: (issue: IssueVisite) => void
}

type Cadre = { top: number; left: number; width: number; height: number; bottom: number }
const MARGE_CIBLE = 6

/**
 * Calque de visite guidée : met en lumière l'élément de l'étape et affiche une bulle
 * (Précédent / Suivant / Fermer). Clavier : flèches pour naviguer, Échap pour fermer.
 * La page reste intacte : on ne déplace ni ne modifie aucun élément, on le désigne seulement.
 */
export function VisiteGuidee({ titre, etapes, onFin }: Props) {
  const [index, setIndex] = useState(0)
  const [cadre, setCadre] = useState<Cadre | null>(null)
  const [pos, setPos] = useState({ top: 0, left: 0 })
  const bulle = useRef<HTMLDivElement>(null)
  const reduit = useMouvementReduit()
  const idTitre = useId()
  const idTexte = useId()
  const fini = useRef(false)
  const etape = etapes[index]
  const derniere = index === etapes.length - 1

  const finir = useCallback(
    (issue: IssueVisite) => {
      if (fini.current) return
      fini.current = true
      onFin(issue)
    },
    [onFin],
  )

  const mesurer = useCallback(() => {
    if (!etape) return
    const el = trouverCible(etape)
    const r = el?.getBoundingClientRect()
    const c = r
      ? {
          top: r.top - MARGE_CIBLE,
          left: r.left - MARGE_CIBLE,
          width: r.width + MARGE_CIBLE * 2,
          height: r.height + MARGE_CIBLE * 2,
          bottom: r.bottom + MARGE_CIBLE,
        }
      : null
    setCadre(c)
    const b = bulle.current?.getBoundingClientRect()
    setPos(
      placerBulle(
        c,
        { largeur: b?.width ?? 320, hauteur: b?.height ?? 180 },
        { largeur: window.innerWidth, hauteur: window.innerHeight },
      ),
    )
  }, [etape])

  // Amener la cible à l'écran à chaque étape, puis mesurer (à l'image suivante).
  useLayoutEffect(() => {
    if (!etape) return
    const el = trouverCible(etape)
    if (el) {
      const r = el.getBoundingClientRect()
      const dy = positionDefilement(
        r,
        bulle.current?.getBoundingClientRect().height ?? 200,
        window.innerHeight,
        reserveBas(window.innerWidth),
      )
      if (dy !== 0) window.scrollBy({ top: dy, behavior: reduit ? 'auto' : 'smooth' })
    }
    bulle.current?.focus({ preventScroll: true })
    const image = requestAnimationFrame(mesurer)
    return () => {
      cancelAnimationFrame(image)
    }
  }, [etape, mesurer, reduit])

  useEffect(() => {
    let image = 0
    const planifier = () => {
      cancelAnimationFrame(image)
      image = requestAnimationFrame(mesurer)
    }
    window.addEventListener('resize', planifier)
    window.addEventListener('scroll', planifier, true)
    // La hauteur de la bulle change avec le texte de l'étape : se replacer aussitôt.
    const taille = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(planifier)
    if (bulle.current) taille?.observe(bulle.current)
    return () => {
      taille?.disconnect()
      cancelAnimationFrame(image)
      window.removeEventListener('resize', planifier)
      window.removeEventListener('scroll', planifier, true)
    }
  }, [mesurer])

  const suivant = useCallback(() => {
    if (derniere) finir('terminee')
    else setIndex((i) => i + 1)
  }, [derniere, finir])
  const precedent = useCallback(() => {
    setIndex((i) => Math.max(0, i - 1))
  }, [])

  useEffect(() => {
    const touche = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        finir('passee')
      } else if (e.key === 'ArrowRight') suivant()
      else if (e.key === 'ArrowLeft') precedent()
    }
    window.addEventListener('keydown', touche)
    return () => {
      window.removeEventListener('keydown', touche)
    }
  }, [finir, suivant, precedent])

  if (!etape) return null
  const transition = reduit ? '' : 'transition-all duration-300 ease-out'

  return createPortal(
    <div className="fixed inset-0 z-[90]" data-visite-guidee="">
      {/* Voile : clic en dehors = rien (on ne ferme pas par accident) */}
      {cadre ? (
        <div
          aria-hidden="true"
          className={`pointer-events-none fixed rounded-[16px] shadow-[0_0_0_9999px_rgb(0_0_0/0.55)] ring-2 ring-or ${transition}`}
          style={{ top: cadre.top, left: cadre.left, width: cadre.width, height: cadre.height }}
        />
      ) : (
        <div aria-hidden="true" className="fixed inset-0 bg-black/55" />
      )}
      <div
        ref={bulle}
        role="dialog"
        aria-modal="true"
        aria-labelledby={idTitre}
        aria-describedby={idTexte}
        tabIndex={-1}
        className={`fixed w-[min(340px,calc(100vw-24px))] rounded-[22px] bg-carte p-5 text-encre shadow-flottant outline-none ${transition}`}
        style={{ top: pos.top, left: pos.left }}
      >
        <div className="flex items-start gap-3">
          <div className="min-w-0 flex-1">
            <p className="text-[11px] font-semibold tracking-[0.12em] text-encre-3 uppercase">
              {titre} · <span className="chiffres">{index + 1}</span> /{' '}
              <span className="chiffres">{etapes.length}</span>
            </p>
            <h2 id={idTitre} className="mt-1.5 text-[17px] leading-snug font-semibold">
              {etape.titre}
            </h2>
          </div>
          <BoutonIcone
            libelle="Fermer la visite"
            variante="fantome"
            className="-mt-2 -mr-2"
            onClick={() => {
              finir('passee')
            }}
          >
            <X />
          </BoutonIcone>
        </div>
        <p id={idTexte} className="mt-2 text-[15px] leading-relaxed text-encre-2">
          {etape.texte}
        </p>
        <div className="mt-4 flex items-center justify-between gap-2">
          {index > 0 ? (
            <Bouton variante="fantome" taille="petit" icone={<ArrowLeft />} onClick={precedent}>
              Précédent
            </Bouton>
          ) : (
            <span />
          )}
          <Bouton taille="petit" onClick={suivant}>
            {derniere ? 'Terminer' : 'Suivant'}
            {!derniere && <ArrowRight className="size-4" />}
          </Bouton>
        </div>
      </div>
    </div>,
    document.body,
  )
}
