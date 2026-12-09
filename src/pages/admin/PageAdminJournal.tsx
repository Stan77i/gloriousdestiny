import { useEffect, useState } from 'react'
import { ChevronLeft, ChevronRight, Search } from 'lucide-react'
import { Alerte } from '@/components/ui/Alerte'
import { Bouton } from '@/components/ui/Bouton'
import { Squelette } from '@/components/ui/Chargeur'
import {
  LIBELLES_MODULE_JOURNAL,
  libelleActionJournal,
  MODULES_JOURNAL,
  type EvenementJournal,
  type ModuleJournal,
} from '@/services/audit.service'
import {
  useJournal,
  useJournalTempsReel,
  useMarquerJournalConsulte,
} from '@/features/audit/requetes'
import { useTitreDocument } from '@/hooks/useTitreDocument'
import { versErreurApp } from '@/lib/errors/versErreurApp'
import { formaterDateHeure } from '@/lib/format/date'
import { cx } from '@/lib/cx'
import { FILTRES_JOURNAL_VIDES, type FiltresJournal } from '@/services/audit.service'

const VUES = [
  { id: 'nouvelles', nom: 'Nouvelles modifications' },
  { id: 'consultees', nom: 'Modifications consultées' },
  { id: 'complet', nom: 'Historique complet' },
] as const

function valeur(valeur: unknown): string {
  if (valeur === null || valeur === undefined) return '—'
  if (typeof valeur === 'string') return valeur
  if (typeof valeur === 'number' || typeof valeur === 'boolean') return String(valeur)
  return JSON.stringify(valeur)
}

function valeursEvenement(e: EvenementJournal) {
  const avant = e.avant && typeof e.avant === 'object' && !Array.isArray(e.avant) ? e.avant : {}
  const apres = e.apres && typeof e.apres === 'object' && !Array.isArray(e.apres) ? e.apres : {}
  const champs = [...new Set([...Object.keys(avant), ...Object.keys(apres)])].filter(
    (cle) => JSON.stringify(avant[cle]) !== JSON.stringify(apres[cle]),
  )
  if (champs.length === 0)
    return <p className="text-sm text-encre-3">Aucune valeur détaillée disponible.</p>
  return (
    <dl className="grid gap-3">
      {champs.map((cle) => (
        <div
          key={cle}
          className="grid gap-1 rounded-xl bg-carte-2 p-3 sm:grid-cols-[minmax(8rem,0.7fr)_1fr_1fr]"
        >
          <dt className="text-[13px] font-semibold text-encre">{cle.replaceAll('_', ' ')}</dt>
          <dd className="min-w-0 text-[13px] break-words text-encre-2">
            <span className="mr-1 text-encre-3">Avant :</span>
            {valeur(avant[cle])}
          </dd>
          <dd className="min-w-0 text-[13px] break-words text-encre-2">
            <span className="mr-1 text-encre-3">Après :</span>
            {valeur(apres[cle])}
          </dd>
        </div>
      ))}
    </dl>
  )
}

function auteur(e: EvenementJournal): string {
  if (e.auteur_nom) return e.auteur_nom
  if (e.origine === 'systeme') return 'Système'
  return 'Auteur non identifié'
}

function CarteEvenement({ evenement }: { evenement: EvenementJournal }) {
  const marquer = useMarquerJournalConsulte()
  const consulte = evenement.lu_at !== null
  return (
    <li className="rounded-[20px] bg-carte p-4 shadow-[inset_0_0_0_1px_var(--color-filet)]">
      <details
        onToggle={(event) => {
          if (event.currentTarget.open && !consulte && !marquer.isPending) {
            marquer.mutate({ source: evenement.source, evenementId: evenement.evenement_id })
          }
        }}
      >
        <summary className="flex cursor-pointer list-none flex-wrap items-start gap-3">
          <span
            aria-hidden="true"
            className={cx('mt-2 size-2 shrink-0 rounded-full', consulte ? 'bg-carte-3' : 'bg-or')}
          />
          <span className="min-w-0 flex-1">
            <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <span className="font-semibold text-encre">
                {LIBELLES_MODULE_JOURNAL[evenement.module as ModuleJournal]}
              </span>
              <span className="text-[13px] text-encre-3">
                · {evenement.entite.replaceAll('_', ' ')}
                {evenement.entite_id ? ` · ${evenement.entite_id}` : ''}
              </span>
            </span>
            <span className="mt-1 block text-[14px] text-encre-2">
              {auteur(evenement)} · {libelleActionJournal(evenement.action)} ·{' '}
              {evenement.origine === 'indeterminee'
                ? 'origine historique indéterminée'
                : evenement.origine === 'systeme'
                  ? 'automatique'
                  : 'action humaine'}
            </span>
            <span className="mt-1 block text-[12px] text-encre-3">
              {formaterDateHeure(evenement.created_at)}
            </span>
          </span>
        </summary>
        <div className="mt-4 border-t border-filet pt-4">{valeursEvenement(evenement)}</div>
      </details>
    </li>
  )
}

export function PageAdminJournal() {
  useTitreDocument('Historique des modifications')
  const [filtres, setFiltres] = useState<FiltresJournal>(FILTRES_JOURNAL_VIDES)
  const [saisieRecherche, setSaisieRecherche] = useState('')
  useEffect(() => {
    const recherche = saisieRecherche.trim()
    if (recherche === filtres.recherche) return
    const minuteur = setTimeout(() => {
      setFiltres((actuels) => ({ ...actuels, recherche, page: 1 }))
    }, 300)
    return () => {
      clearTimeout(minuteur)
    }
  }, [saisieRecherche, filtres.recherche])
  useJournalTempsReel()
  const requete = useJournal(filtres)
  const resultats = requete.data
  const pages = resultats ? Math.max(1, Math.ceil(resultats.total / resultats.limite)) : 1
  const pageCourante = resultats?.page ?? filtres.page

  function modifier(changement: Partial<FiltresJournal>) {
    setFiltres((actuels) => ({ ...actuels, ...changement, page: 1 }))
  }

  return (
    <section className="flex flex-col gap-5">
      <header className="flex flex-col gap-1">
        <h1 className="text-[28px] font-semibold">Historique des modifications</h1>
        <p className="max-w-3xl text-sm leading-relaxed text-encre-2">
          Journal métier append-only et mouvements de stock. Les consultations sont personnelles et
          ne retirent jamais les événements de l’historique.
        </p>
      </header>

      <div className="flex flex-wrap gap-2" role="tablist" aria-label="Vue de l’historique">
        {VUES.map((vue) => (
          <button
            key={vue.id}
            type="button"
            role="tab"
            aria-selected={filtres.vue === vue.id}
            onClick={() => {
              modifier({ vue: vue.id })
            }}
            className={cx(
              'min-h-11 rounded-full px-4 text-sm font-medium transition-colors',
              filtres.vue === vue.id
                ? 'bg-encre text-fond'
                : 'bg-carte text-encre-2 hover:bg-carte-2',
            )}
          >
            {vue.nom}
          </button>
        ))}
      </div>

      <div className="grid gap-3 rounded-[20px] bg-carte p-4 shadow-panneau sm:grid-cols-2 xl:grid-cols-5">
        <label className="relative sm:col-span-2 xl:col-span-2">
          <span className="sr-only">Rechercher dans l’historique</span>
          <Search
            aria-hidden="true"
            className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-encre-3"
          />
          <input
            type="search"
            value={saisieRecherche}
            onChange={(event) => {
              setSaisieRecherche(event.target.value)
            }}
            placeholder="Rechercher auteur, élément ou valeur"
            className="min-h-11 w-full rounded-xl border border-filet bg-fond pr-3 pl-10 text-sm text-encre outline-none focus:border-or"
          />
        </label>
        <label className="flex flex-col gap-1 text-xs text-encre-3">
          Module
          <select
            value={filtres.module}
            onChange={(event) => {
              modifier({ module: event.target.value as FiltresJournal['module'] })
            }}
            className="min-h-11 rounded-xl border border-filet bg-fond px-3 text-sm text-encre"
          >
            <option value="">Tous les modules</option>
            {MODULES_JOURNAL.map((module) => (
              <option key={module} value={module}>
                {LIBELLES_MODULE_JOURNAL[module]}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-xs text-encre-3">
          Auteur
          <select
            value={filtres.auteur}
            onChange={(event) => {
              modifier({ auteur: event.target.value })
            }}
            className="min-h-11 rounded-xl border border-filet bg-fond px-3 text-sm text-encre"
          >
            <option value="">Tous les auteurs</option>
            {(resultats?.auteurs ?? []).map((a) => (
              <option key={a.id} value={a.id}>
                {a.nom}
              </option>
            ))}
          </select>
        </label>
        <div className="grid grid-cols-2 gap-2">
          <label className="flex flex-col gap-1 text-xs text-encre-3">
            Du
            <input
              type="date"
              value={filtres.du}
              onChange={(event) => {
                modifier({ du: event.target.value })
              }}
              className="min-h-11 min-w-0 rounded-xl border border-filet bg-fond px-2 text-sm text-encre"
            />
          </label>
          <label className="flex flex-col gap-1 text-xs text-encre-3">
            Au
            <input
              type="date"
              value={filtres.au}
              onChange={(event) => {
                modifier({ au: event.target.value })
              }}
              className="min-h-11 min-w-0 rounded-xl border border-filet bg-fond px-2 text-sm text-encre"
            />
          </label>
        </div>
      </div>

      {requete.isError ? (
        <Alerte ton="danger" titre={versErreurApp(requete.error).message} />
      ) : requete.isPending || !resultats ? (
        <Squelette className="h-52 w-full" />
      ) : resultats.evenements.length === 0 ? (
        <div className="rounded-[20px] bg-carte p-6 text-sm text-encre-3 shadow-panneau">
          Aucun événement ne correspond à ces filtres.
        </div>
      ) : (
        <>
          <p className="text-sm text-encre-3">
            {resultats.total.toLocaleString('fr-FR')} événement{resultats.total === 1 ? '' : 's'} ·
            page {resultats.page} sur {pages}
          </p>
          <ul className="flex flex-col gap-3">
            {resultats.evenements.map((evenement) => (
              <CarteEvenement
                key={`${evenement.source}:${evenement.evenement_id}`}
                evenement={evenement}
              />
            ))}
          </ul>
          <nav
            aria-label="Pagination de l’historique"
            className="flex items-center justify-center gap-3"
          >
            <Bouton
              variante="secondaire"
              icone={<ChevronLeft />}
              disabled={pageCourante <= 1}
              onClick={() => {
                setFiltres((f) => ({ ...f, page: Math.max(1, pageCourante - 1) }))
              }}
            >
              Précédent
            </Bouton>
            <span className="text-sm text-encre-3">
              {pageCourante} / {pages}
            </span>
            <Bouton
              variante="secondaire"
              icone={<ChevronRight />}
              disabled={resultats.page >= pages}
              onClick={() => {
                setFiltres((f) => ({ ...f, page: Math.min(pages, pageCourante + 1) }))
              }}
            >
              Suivant
            </Bouton>
          </nav>
        </>
      )}
    </section>
  )
}
