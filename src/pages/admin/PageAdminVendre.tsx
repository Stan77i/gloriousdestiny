import { useCallback, useDeferredValue, useEffect, useMemo, useState } from 'react'
import { ReceiptText, Search, ShoppingBag, X } from 'lucide-react'
import { Link } from 'react-router'
import { CHEMINS } from '@/app/router/chemins'
import { classesBouton } from '@/components/ui/classesBouton'
import { Squelette } from '@/components/ui/Chargeur'
import { Saisie } from '@/components/ui/Champs'
import { EtatErreur, EtatVide } from '@/components/ui/Etats'
import { Modale } from '@/components/ui/Modale'
import { calculerPanier, nombreArticles, SANS_REMISE } from '@/domain/caisse'
import { useAuth } from '@/features/auth/useAuth'
import { CarteArticle } from '@/features/ventes/CarteArticle'
import { Encaissement } from '@/features/ventes/Encaissement'
import { PanierVente } from '@/features/ventes/PanierVente'
import { usePanierCaisse } from '@/features/ventes/panierCaisse'
import { filtrerArticles } from '@/features/ventes/rechercheCaisse'
import { useCatalogueCaisse } from '@/features/ventes/requetes'
import { useEnvoiVente } from '@/features/ventes/useEnvoiVente'
import { useTitreDocument } from '@/hooks/useTitreDocument'
import { versErreurApp } from '@/lib/errors/versErreurApp'
import { formaterFcfa } from '@/lib/format/montant'

/**
 * Vente au comptoir (lot 2.4). Catalogue de la base (articles_caisse) et panier gardé dans
 * sessionStorage. Ordinateur : catalogue et panier côte à côte. Téléphone : catalogue, et le
 * panier dans une feuille ouverte depuis la barre du total.
 */
export function PageAdminVendre() {
  useTitreDocument('Vendre')
  const catalogue = useCatalogueCaisse()
  const panier = usePanierCaisse()
  const [recherche, setRecherche] = useState('')
  const rechercheDifferee = useDeferredValue(recherche)
  const [panierOuvert, setPanierOuvert] = useState(false)
  const [encaissementOuvert, setEncaissementOuvert] = useState(false)
  // Change à chaque nouvelle vente : la saisie de l'encaissement repart de zéro.
  const [numeroVente, setNumeroVente] = useState(0)
  const auth = useAuth()
  const role = auth.statut === 'connecte' ? (auth.profil?.role ?? null) : null

  const { vider } = panier
  const surReussite = useCallback(() => {
    vider()
    setPanierOuvert(false)
    setEncaissementOuvert(true)
  }, [vider])
  const envoi = useEnvoiVente({
    surReussite,
    panierNonVide: panier.lignes.length > 0,
    compteId: auth.statut === 'connecte' ? auth.session.user.id : '',
  })

  function encaisser() {
    setPanierOuvert(false)
    setEncaissementOuvert(true)
  }
  function nouvelleVente() {
    envoi.recommencer()
    setNumeroVente((n) => n + 1)
    setEncaissementOuvert(false)
  }

  const { actualiser } = panier
  useEffect(() => {
    if (catalogue.data) actualiser(catalogue.data)
  }, [catalogue.data, actualiser])

  const articles = useMemo(
    () => filtrerArticles(catalogue.data ?? [], rechercheDifferee),
    [catalogue.data, rechercheDifferee],
  )
  const quantites = useMemo(
    () => new Map(panier.lignes.map((l) => [l.varianteId, l.quantite])),
    [panier.lignes],
  )
  const n = nombreArticles(panier.lignes)
  const { sousTotal } = calculerPanier(panier.lignes, SANS_REMISE)

  return (
    <section className={n > 0 ? 'flex flex-col gap-5 pb-20 lg:pb-0' : 'flex flex-col gap-5'}>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <h1 className="text-[28px] font-semibold">Vendre</h1>
        <Link
          to={CHEMINS.adminVentes}
          className={classesBouton('secondaire', 'normal', 'no-underline')}
        >
          <ReceiptText aria-hidden="true" />
          Ventes
        </Link>
      </div>

      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_380px] xl:grid-cols-[minmax(0,1fr)_420px]">
        <div className="flex min-w-0 flex-col gap-4">
          <div className="relative">
            <label htmlFor="recherche-caisse" className="sr-only">
              Rechercher un article
            </label>
            <Search
              aria-hidden="true"
              className="pointer-events-none absolute top-1/2 left-4 size-[18px] -translate-y-1/2 text-encre-3"
            />
            <Saisie
              id="recherche-caisse"
              type="search"
              inputMode="search"
              enterKeyHint="search"
              autoComplete="off"
              placeholder="Rechercher un article"
              value={recherche}
              onChange={(e) => {
                setRecherche(e.target.value)
              }}
              className="pr-12 pl-11"
            />
            {recherche && (
              <button
                type="button"
                aria-label="Effacer la recherche"
                onClick={() => {
                  setRecherche('')
                }}
                className="absolute top-1/2 right-1 grid size-11 -translate-y-1/2 place-items-center rounded-full text-encre-3 hover:text-encre [&_svg]:size-[18px]"
              >
                <X />
              </button>
            )}
          </div>

          {catalogue.isPending ? (
            <ul
              aria-label="Chargement des articles"
              className="grid gap-3 sm:grid-cols-2 2xl:grid-cols-3"
            >
              {Array.from({ length: 6 }, (_, i) => (
                <li key={i}>
                  <Squelette className="h-32 rounded-[20px]" />
                </li>
              ))}
            </ul>
          ) : catalogue.isError ? (
            <EtatErreur
              message={`Le catalogue n’a pas pu être chargé. ${versErreurApp(catalogue.error).message} Le panier est conservé.`}
              onReessayer={() => void catalogue.refetch()}
            />
          ) : articles.length === 0 ? (
            <EtatVide titre={recherche ? 'Aucun article trouvé' : 'Aucun article à vendre'}>
              {recherche
                ? `Rien ne correspond à « ${recherche} ».`
                : 'Le catalogue de la caisse est vide.'}
            </EtatVide>
          ) : (
            <>
              <p className="text-[13px] text-encre-3" aria-live="polite">
                {articles.length} article{articles.length > 1 ? 's' : ''}
              </p>
              <ul className="grid gap-3 sm:grid-cols-2 2xl:grid-cols-3">
                {articles.map((a) => (
                  <CarteArticle
                    key={a.varianteId}
                    article={a}
                    dansPanier={quantites.get(a.varianteId) ?? 0}
                    onAjouter={panier.ajouter}
                  />
                ))}
              </ul>
            </>
          )}
        </div>

        {/* Ordinateur : panier toujours visible. */}
        <aside
          aria-label="Panier"
          className="sticky top-5 hidden rounded-panneau bg-carte p-5 shadow-panneau lg:block"
        >
          <h2 className="mb-4 text-[17px] font-semibold">Panier</h2>
          <PanierVente panier={panier} onEncaisser={encaisser} />
        </aside>
      </div>

      {/* Téléphone : barre du total au-dessus des onglets : le panier, et « Encaisser ». */}
      {n > 0 && (
        <div className="fixed inset-x-3 bottom-[calc(5.5rem+var(--zone-bas))] z-30 flex gap-2 lg:hidden">
          <button
            type="button"
            onClick={() => {
              setPanierOuvert(true)
            }}
            className="flex min-h-14 min-w-0 flex-1 items-center gap-3 rounded-[20px] bg-carte px-4 text-left text-encre shadow-flottant"
          >
            <ShoppingBag aria-hidden="true" className="size-5 shrink-0" />
            <span className="min-w-0 flex-1 leading-tight">
              <span className="block text-[13px] text-encre-3">
                Panier · {n} article{n > 1 ? 's' : ''}
              </span>
              <span className="chiffres block text-[16px] font-semibold">
                {formaterFcfa(sousTotal)}
              </span>
            </span>
          </button>
          <button
            type="button"
            onClick={encaisser}
            className="min-h-14 shrink-0 rounded-[20px] bg-encre px-5 text-[15px] font-semibold text-fond shadow-flottant"
          >
            Encaisser
          </button>
        </div>
      )}
      <Modale
        ouverte={panierOuvert}
        forme="feuille"
        titre="Panier"
        onFermer={() => {
          setPanierOuvert(false)
        }}
      >
        <PanierVente panier={panier} onEncaisser={encaisser} />
      </Modale>
      <Modale
        ouverte={encaissementOuvert}
        forme="tiroir"
        titre="Encaissement"
        onFermer={() => {
          if (envoi.etat.phase === 'reussie') nouvelleVente()
          else setEncaissementOuvert(false)
        }}
      >
        <Encaissement
          key={numeroVente}
          panier={panier}
          role={role}
          envoi={envoi}
          onNouvelleVente={nouvelleVente}
        />
      </Modale>
    </section>
  )
}
