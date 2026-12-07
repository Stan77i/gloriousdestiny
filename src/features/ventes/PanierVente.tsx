import { ShoppingBag, Trash2 } from 'lucide-react'
import { Bouton } from '@/components/ui/Bouton'
import { EtatVide } from '@/components/ui/Etats'
import { SelecteurQuantite } from '@/components/ui/SelecteurQuantite'
import { calculerPanier, nombreArticles, SANS_REMISE } from '@/domain/caisse'
import { formaterFcfa } from '@/lib/format/montant'
import type { PanierCaisse } from './panierCaisse'

/** Contenu du panier de la caisse : lignes, quantités, retrait, sous-total. */
export function PanierVente({
  panier,
  onEncaisser,
}: {
  panier: PanierCaisse
  /** Ouvre l'encaissement (absent : pas de bouton). */
  onEncaisser?: () => void
}) {
  const { lignes } = panier
  if (lignes.length === 0) {
    return (
      <EtatVide titre="Panier vide" icone={<ShoppingBag />}>
        Touchez un article pour l’ajouter.
      </EtatVide>
    )
  }
  const { sousTotal } = calculerPanier(lignes, SANS_REMISE)
  const n = nombreArticles(lignes)

  return (
    <div className="flex flex-col gap-4">
      <ul className="flex flex-col divide-y divide-filet">
        {lignes.map((l) => {
          const depasse = l.quantite > l.disponible
          return (
            <li key={l.varianteId} className="flex flex-col gap-2 py-3 first:pt-0">
              <div className="flex items-start justify-between gap-3">
                <p className="min-w-0 text-[15px] leading-snug font-medium break-words">{l.nom}</p>
                <p className="chiffres shrink-0 text-[15px] font-semibold">
                  {formaterFcfa(l.prix * l.quantite)}
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <SelecteurQuantite
                  libelle={`Quantité de ${l.nom}`}
                  valeur={l.quantite}
                  min={1}
                  max={Math.max(l.quantite, l.disponible)}
                  onChange={(q) => {
                    panier.changer(l.varianteId, q)
                  }}
                />
                <span className="chiffres text-[13px] text-encre-3">
                  {formaterFcfa(l.prix)} l’unité
                </span>
                <button
                  type="button"
                  aria-label={`Retirer ${l.nom}`}
                  onClick={() => {
                    panier.retirer(l.varianteId)
                  }}
                  className="grid size-11 place-items-center rounded-full text-encre-3 transition-colors hover:bg-danger/10 hover:text-danger [&_svg]:size-[18px]"
                >
                  <Trash2 />
                </button>
              </div>
              {(depasse || l.disponible === 0) && (
                <p role="alert" className="text-[13px] font-medium text-danger">
                  {l.disponible === 0
                    ? 'Plus disponible à la vente : retirez cet article.'
                    : `Plus que ${String(l.disponible)} disponible${l.disponible > 1 ? 's' : ''} : réduisez la quantité.`}
                </p>
              )}
            </li>
          )
        })}
      </ul>

      <div className="flex items-baseline justify-between gap-3 border-t border-filet pt-4">
        <span className="text-[15px] text-encre-2">
          Sous-total · {n} article{n > 1 ? 's' : ''}
        </span>
        <span className="chiffres text-[22px] font-semibold">{formaterFcfa(sousTotal)}</span>
      </div>
      <p className="text-[13px] text-encre-3">
        Prix du jour, promotions comprises. La base recalcule tout à l’enregistrement.
      </p>
      {onEncaisser && (
        <Bouton taille="grand" onClick={onEncaisser}>
          Encaisser · {formaterFcfa(sousTotal)}
        </Bouton>
      )}
      <Bouton
        variante="fantome"
        className="self-start"
        onClick={() => {
          panier.vider()
        }}
      >
        Vider le panier
      </Bouton>
    </div>
  )
}
