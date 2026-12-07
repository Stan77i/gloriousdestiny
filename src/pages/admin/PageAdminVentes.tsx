import { useEffect, useState } from 'react'
import { ChevronLeft, ChevronRight, Plus, ReceiptText, Search, X } from 'lucide-react'
import { Link, useSearchParams } from 'react-router'
import { CHEMINS } from '@/app/router/chemins'
import { Badge } from '@/components/ui/Badge'
import { Bouton } from '@/components/ui/Bouton'
import { Squelette } from '@/components/ui/Chargeur'
import { Selection } from '@/components/ui/Champs'
import { classesBouton } from '@/components/ui/classesBouton'
import { EtatErreur, EtatVide } from '@/components/ui/Etats'
import { peut } from '@/domain/roles'
import { useAuth } from '@/features/auth/useAuth'
import {
  ecrireFiltres,
  lireFiltres,
  PERIODES,
  STATUTS,
  versFiltresService,
  type FiltresListe,
} from '@/features/ventes/filtresVentes'
import { situationVente } from '@/features/ventes/recu'
import { useListeVentes } from '@/features/ventes/requetes'
import { useTitreDocument } from '@/hooks/useTitreDocument'
import { cx } from '@/lib/cx'
import { versErreurApp } from '@/lib/errors/versErreurApp'
import { formaterDateHeure, jourSalon } from '@/lib/format/date'
import { formaterFcfa } from '@/lib/format/montant'
import type { VenteListe } from '@/services/ventes.service'

function Montant({
  libelle,
  valeur,
  ton,
}: {
  libelle: string
  valeur: string
  ton?: string | undefined
}) {
  return (
    <div className="flex flex-col">
      <dt className="text-[12px] text-encre-3">{libelle}</dt>
      <dd className={cx('chiffres text-[14px] font-semibold text-encre', ton)}>{valeur}</dd>
    </div>
  )
}

function CarteVente({ v }: { v: VenteListe }) {
  const situation = situationVente(v)
  return (
    <li>
      <Link
        to={CHEMINS.adminVente(v.id)}
        aria-label={`Vente ${v.reference}, ${v.nomCliente ?? 'cliente de passage'}`}
        className="flex flex-col gap-3 rounded-[20px] bg-carte p-4 no-underline shadow-[inset_0_0_0_1px_var(--color-filet)] transition-colors hover:bg-carte-2 md:flex-row md:items-center md:justify-between"
      >
        <div className="flex min-w-0 flex-col gap-0.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-semibold text-encre">{v.reference}</span>
            <Badge ton={situation.ton}>{situation.libelle}</Badge>
          </div>
          <span className="text-[13px] text-encre-3">
            {formaterDateHeure(v.date)} · {v.nbLignes} article{v.nbLignes > 1 ? 's' : ''}
          </span>
          <span className="truncate text-[14px] text-encre-2">
            {v.nomCliente ?? 'Cliente de passage'}
          </span>
        </div>
        <dl className="grid grid-cols-3 gap-3 md:w-[22rem] md:shrink-0">
          <Montant
            libelle="Montant"
            valeur={formaterFcfa(v.annulee ? v.total : v.du)}
            ton={v.annulee ? 'line-through text-encre-3' : undefined}
          />
          <Montant libelle="Encaissé" valeur={formaterFcfa(v.encaisse)} />
          <Montant
            libelle="Reste"
            valeur={formaterFcfa(v.reste)}
            ton={v.reste > 0 ? 'text-alerte' : undefined}
          />
        </dl>
      </Link>
    </li>
  )
}

/** Ventes au comptoir : du jour par défaut, recherche, période, statut, pages de 50. */
export function PageAdminVentes() {
  useTitreDocument('Ventes')
  const auth = useAuth()
  const role = auth.statut === 'connecte' ? (auth.profil?.role ?? null) : null
  const [params, setParams] = useSearchParams()
  // Filtres tenus dans l'état de la page (mis à jour aussitôt), recopiés dans l'adresse :
  // deux gestes rapides ne s'écrasent pas, et le retour depuis une vente les retrouve.
  const [filtres, setFiltres] = useState(() => lireFiltres(params))
  const [saisie, setSaisie] = useState(filtres.recherche)
  const liste = useListeVentes(versFiltresService(filtres, jourSalon(new Date())))

  useEffect(() => {
    setParams(ecrireFiltres(filtres), { replace: true })
  }, [filtres, setParams])

  function appliquer(changement: Partial<FiltresListe>) {
    setFiltres((f) => ({ ...f, page: 1, ...changement }))
  }

  // Recherche appliquée 300 ms après la frappe.
  const recherche = saisie.trim()
  useEffect(() => {
    if (recherche === filtres.recherche) return
    const minuteur = setTimeout(() => {
      setFiltres((f) => ({ ...f, page: 1, recherche }))
    }, 300)
    return () => {
      clearTimeout(minuteur)
    }
  }, [recherche, filtres.recherche])

  const pages = liste.data ? Math.max(1, Math.ceil(liste.data.total / liste.data.parPage)) : 1

  return (
    <section className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-[28px] font-semibold">Ventes</h1>
        {peut(role, 'ventes.enregistrer') && (
          <Link
            to={CHEMINS.adminVendre}
            className={classesBouton('principal', 'normal', 'no-underline')}
          >
            <Plus aria-hidden="true" />
            Nouvelle vente
          </Link>
        )}
      </div>

      <div className="flex flex-col gap-3">
        <div className="relative">
          <Search
            aria-hidden="true"
            className="pointer-events-none absolute top-1/2 left-4 size-4 -translate-y-1/2 text-encre-3"
          />
          <input
            type="search"
            aria-label="Rechercher une vente"
            placeholder="Référence, nom ou téléphone"
            autoComplete="off"
            maxLength={60}
            value={saisie}
            onChange={(e) => {
              setSaisie(e.target.value)
            }}
            className="min-h-12 w-full rounded-full border border-filet-fort bg-carte pr-12 pl-11 text-[15px] text-encre outline-none placeholder:text-encre-3 focus-visible:ring-2 focus-visible:ring-or"
          />
          {saisie && (
            <button
              type="button"
              aria-label="Effacer la recherche"
              className="absolute top-1/2 right-1 grid size-11 -translate-y-1/2 place-items-center rounded-full text-encre-3 hover:text-encre"
              onClick={() => {
                setSaisie('')
                appliquer({ recherche: '' })
              }}
            >
              <X aria-hidden="true" className="size-4" />
            </button>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div
            role="group"
            aria-label="Période"
            className="-mx-1 flex max-w-full gap-1 overflow-x-auto px-1"
          >
            {PERIODES.map((p) => (
              <button
                key={p.id}
                type="button"
                aria-pressed={filtres.periode === p.id}
                onClick={() => {
                  appliquer({ periode: p.id })
                }}
                className={cx(
                  'min-h-11 shrink-0 rounded-full px-3 text-[14px] font-medium whitespace-nowrap transition-colors',
                  filtres.periode === p.id
                    ? 'bg-encre text-fond'
                    : 'bg-carte-2 text-encre-2 hover:text-encre',
                )}
              >
                {p.libelle}
              </button>
            ))}
          </div>
          <label className="flex items-center gap-2 text-[14px] text-encre-2">
            <span className="sr-only">Statut</span>
            <Selection
              aria-label="Statut"
              value={filtres.statut}
              onChange={(e) => {
                appliquer({ statut: e.target.value as FiltresListe['statut'] })
              }}
            >
              {STATUTS.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.libelle}
                </option>
              ))}
            </Selection>
          </label>
        </div>
      </div>

      {liste.isPending ? (
        <div aria-label="Chargement des ventes" className="flex flex-col gap-3">
          <Squelette className="h-24" />
          <Squelette className="h-24" />
          <Squelette className="h-24" />
        </div>
      ) : liste.isError ? (
        <EtatErreur
          message={versErreurApp(liste.error).message}
          onReessayer={() => void liste.refetch()}
        />
      ) : liste.data.ventes.length === 0 ? (
        <EtatVide titre="Aucune vente" icone={<ReceiptText />}>
          {filtres.recherche || filtres.statut !== 'toutes'
            ? 'Aucune vente ne correspond à ces filtres.'
            : filtres.periode === 'jour'
              ? 'Aucune vente aujourd’hui pour l’instant.'
              : 'Aucune vente sur cette période.'}
        </EtatVide>
      ) : (
        <>
          <p className="text-[13px] text-encre-3" aria-live="polite">
            {liste.data.total} vente{liste.data.total > 1 ? 's' : ''}
            {pages > 1 && ` · page ${String(filtres.page)} sur ${String(pages)}`}
          </p>
          <ul
            aria-label="Liste des ventes"
            className={cx('flex flex-col gap-3', liste.isPlaceholderData && 'opacity-60')}
          >
            {liste.data.ventes.map((v) => (
              <CarteVente key={v.id} v={v} />
            ))}
          </ul>
          {pages > 1 && (
            <nav aria-label="Pages" className="flex items-center justify-between gap-3">
              <Bouton
                variante="secondaire"
                icone={<ChevronLeft aria-hidden="true" />}
                disabled={filtres.page <= 1}
                onClick={() => {
                  appliquer({ page: filtres.page - 1 })
                }}
              >
                Précédentes
              </Bouton>
              <Bouton
                variante="secondaire"
                disabled={filtres.page >= pages}
                onClick={() => {
                  appliquer({ page: filtres.page + 1 })
                }}
              >
                Suivantes
                <ChevronRight aria-hidden="true" />
              </Bouton>
            </nav>
          )}
        </>
      )}
    </section>
  )
}
