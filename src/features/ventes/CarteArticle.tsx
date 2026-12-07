import { Plus } from 'lucide-react'
import { Badge } from '@/components/ui/Badge'
import { MESSAGES_INDISPONIBLE, raisonIndisponible, type ArticleCaisse } from '@/domain/caisse'
import { cx } from '@/lib/cx'
import { formaterFcfa } from '@/lib/format/montant'

/**
 * Article de la caisse : une touche l'ajoute au panier. Prix et promotion tels que la base
 * les facture (articles_caisse). Indisponible : la raison est écrite, la carte ne réagit pas.
 */
export function CarteArticle({
  article,
  dansPanier,
  onAjouter,
}: {
  article: ArticleCaisse
  /** Quantité déjà dans le panier. */
  dansPanier: number
  onAjouter: (article: ArticleCaisse) => void
}) {
  const raison = raisonIndisponible(article)
  const complet = !raison && dansPanier >= article.disponible
  const bloque = raison !== null || complet
  const idEtat = `etat-${article.varianteId}`

  return (
    <li>
      <button
        type="button"
        disabled={bloque}
        aria-describedby={idEtat}
        onClick={() => {
          onAjouter(article)
        }}
        className={cx(
          'group relative flex h-full min-h-28 w-full flex-col gap-2 rounded-[20px] bg-carte p-4 text-left shadow-panneau transition-[transform,box-shadow] duration-200',
          'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-or',
          bloque
            ? 'cursor-not-allowed opacity-70'
            : 'hover:-translate-y-px hover:shadow-flottant active:translate-y-px',
          dansPanier > 0 && 'ring-2 ring-or',
        )}
      >
        <span className="flex items-start gap-3">
          <span className="min-w-0 flex-1">
            <span className="block text-[15px] leading-snug font-semibold break-words text-encre">
              {article.produit}
            </span>
            {article.libelle && (
              <span className="mt-0.5 block text-[13px] text-encre-3">{article.libelle}</span>
            )}
          </span>
          {!bloque && (
            <span
              aria-hidden="true"
              className="grid size-9 shrink-0 place-items-center rounded-full bg-encre text-fond transition-transform group-active:scale-95 [&_svg]:size-4"
            >
              <Plus />
            </span>
          )}
        </span>

        <span className="mt-auto flex flex-wrap items-baseline gap-x-2 gap-y-1">
          <span className="chiffres text-[17px] font-semibold text-encre">
            {formaterFcfa(article.prix)}
          </span>
          {article.reductionPromo !== null && (
            <>
              <span className="chiffres text-[13px] text-encre-3 line-through">
                <span className="sr-only">au lieu de </span>
                {formaterFcfa(article.prixBase)}
              </span>
              <Badge ton="or" point={false}>
                −{article.reductionPromo} %
              </Badge>
            </>
          )}
        </span>

        <span id={idEtat} className="flex flex-wrap items-center gap-2 text-[13px]">
          {raison === 'inventaire' && <Badge ton="alerte">En inventaire</Badge>}
          {raison === 'epuise' && <Badge ton="danger">Épuisé</Badge>}
          {!raison && (
            <span className="text-encre-3">
              {article.disponible} disponible{article.disponible > 1 ? 's' : ''}
            </span>
          )}
          {dansPanier > 0 && <Badge ton="or">{dansPanier} dans le panier</Badge>}
          {complet && <span className="text-encre-3">Tout le stock est dans le panier.</span>}
          {raison && <span className="sr-only">{MESSAGES_INDISPONIBLE[raison]}</span>}
        </span>
      </button>
    </li>
  )
}
