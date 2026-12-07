import type { ReactNode } from 'react'
import { ArrowRight, ClipboardCheck, Inbox, PackagePlus, Plus, Rows3, Tags } from 'lucide-react'
import { Link } from 'react-router'
import { aRole, type Role } from '@/domain/roles'
import { useInventaireEnCours } from '@/features/inventaire/useInventaireEnCours'
import { useArticlesACompter } from '@/features/stock-admin/inventaireOuverture'
import { cx } from '@/lib/cx'

type Acces = {
  vers: string
  titre: string
  aide: string
  icone: ReactNode
  /** Mis en avant (fond or) : l'opération du moment. */
  urgent?: boolean
}

function Tuile({ a }: { a: Acces }) {
  return (
    <li>
      <Link
        to={a.vers}
        className={cx(
          'group flex h-full min-h-[84px] items-start gap-3 rounded-[20px] p-4 no-underline transition-[background-color,box-shadow,transform] duration-200 hover:-translate-y-px motion-reduce:hover:translate-y-0',
          a.urgent
            ? 'degrade-or text-sur-or shadow-or'
            : 'bg-carte text-encre shadow-panneau hover:bg-carte-2',
        )}
      >
        <span
          aria-hidden="true"
          className={cx(
            'grid size-10 shrink-0 place-items-center rounded-full [&_svg]:size-[18px]',
            a.urgent ? 'bg-sur-or/10' : 'bg-carte-3 text-encre-2',
          )}
        >
          {a.icone}
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-1.5 text-[15px] leading-snug font-semibold">
            {a.titre}
            <ArrowRight
              aria-hidden="true"
              className="size-4 shrink-0 opacity-60 transition-transform group-hover:translate-x-0.5"
            />
          </span>
          <span
            className={cx(
              'mt-0.5 block text-[13px] leading-snug',
              a.urgent ? 'opacity-85' : 'text-encre-3',
            )}
          >
            {a.aide}
          </span>
        </span>
      </Link>
    </li>
  )
}

/** Compteur « à compter » (lu seulement par les rôles qui ont accès au stock). */
function useRestantACompter(actif: boolean) {
  const enCours = useInventaireEnCours()
  const aCompter = useArticlesACompter()
  if (!actif || enCours.data !== true) return null
  return aCompter.data?.size ?? null
}

/**
 * Accès rapides de l'espace équipe : les opérations courantes, visibles dès l'arrivée, selon le
 * rôle (mêmes règles que les menus : la base refuse de toute façon ce qui n'est pas permis).
 */
export function AccesRapides({ role }: { role: Role | null }) {
  const stock = aRole(role, ['stock'])
  const direction = aRole(role, [])
  const restant = useRestantACompter(direction)
  const liste: Acces[] = []

  if (direction && restant !== null) {
    liste.push({
      vers: '/admin/stock/ouverture',
      titre: 'Inventaire d’ouverture',
      aide:
        restant > 0
          ? `${String(restant)} article${restant > 1 ? 's' : ''} à compter : saisissez les quantités réelles`
          : 'Tous les articles sont comptés : vous pouvez clôturer',
      icone: <ClipboardCheck />,
      urgent: true,
    })
  }
  if (stock) {
    liste.push(
      {
        vers: '/admin/stock?vue=inventaire&action=nouveau-produit',
        titre: 'Ajouter un produit',
        aide: 'Nom, catégorie, prix et quantité de départ',
        icone: <Plus />,
      },
      {
        vers: '/admin/stock?vue=inventaire',
        titre: 'Produits et quantités',
        aide: 'Retrouver un article, corriger une quantité, ajouter un format',
        icone: <Rows3 />,
      },
      {
        vers: '/admin/stock?vue=inventaire&action=reception',
        titre: 'Réception de marchandise',
        aide: 'Enregistrer une livraison du fournisseur',
        icone: <PackagePlus />,
      },
    )
  }
  if (direction) {
    liste.push({
      vers: '/admin/catalogue',
      titre: 'Prix et visibilité',
      aide: 'Modifier un prix, publier ou masquer un produit',
      icone: <Tags />,
    })
  }
  if (aRole(role, ['ventes', 'logistique'])) {
    liste.push({
      vers: '/admin/commandes',
      titre: 'Commandes',
      aide: 'Confirmer, expédier, encaisser',
      icone: <Inbox />,
    })
  }
  if (liste.length === 0) return null

  return (
    <section aria-labelledby="acces-rapides">
      <h2 id="acces-rapides" className="mb-3 text-[17px] font-semibold">
        Que voulez-vous faire ?
      </h2>
      <ul className="grid gap-2.5 sm:grid-cols-2 xl:grid-cols-3">
        {liste.map((a) => (
          <Tuile key={a.vers} a={a} />
        ))}
      </ul>
    </section>
  )
}
