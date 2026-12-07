import { useMemo, useRef, useState } from 'react'
import { ArrowLeft, ClipboardCheck, LockOpen, PackageCheck, Search } from 'lucide-react'
import { Link } from 'react-router'
import { useNotifications } from '@/components/feedback/notifications/useNotifications'
import { Alerte } from '@/components/ui/Alerte'
import { Badge } from '@/components/ui/Badge'
import { Bouton } from '@/components/ui/Bouton'
import { Squelette } from '@/components/ui/Chargeur'
import { Champ, Saisie } from '@/components/ui/Champs'
import { EtatErreur, EtatVide } from '@/components/ui/Etats'
import { Modale } from '@/components/ui/Modale'
import { NavPilules } from '@/components/ui/Navigation'
import { Panneau } from '@/components/ui/Panneau'
import {
  lireCout,
  lireQuantite,
  progression,
  verifierSaisieInventaire,
} from '@/domain/inventaireOuverture'
import {
  useCloturerInventaire,
  useInventaireOuverture,
  useOuvrirInventaire,
  useRouvrirInventaire,
  useSaisirInventaire,
} from '@/features/stock-admin/inventaireOuverture'
import { useTitreDocument } from '@/hooks/useTitreDocument'
import { versErreurApp } from '@/lib/errors/versErreurApp'
import { formaterDateHeure } from '@/lib/format/date'
import { formaterFcfa } from '@/lib/format/montant'
import type { EtatInventaire, LigneInventaire } from '@/services/inventaireOuverture.service'

const nomArticle = (l: { produit: string; libelle: string }) =>
  l.libelle && l.libelle !== 'Format standard' ? `${l.produit} · ${l.libelle}` : l.produit

/** Une clé par contenu saisi : un double clic ou un renvoi réseau n'enregistre qu'une fois. */
function useCleParSaisie() {
  const derniere = useRef<{ saisie: string; cle: string } | null>(null)
  return (saisie: string) => {
    if (derniere.current?.saisie !== saisie) {
      derniere.current = { saisie, cle: crypto.randomUUID() }
    }
    return derniere.current.cle
  }
}

// ---------------------------------------------------------------------------
// Avant la séance : contrôles et démarrage
// ---------------------------------------------------------------------------

function Preparation({ etat }: { etat: EtatInventaire }) {
  const { notifier } = useNotifications()
  const ouvrir = useOuvrirInventaire()
  const cle = useRef(crypto.randomUUID())
  // Un double clic part avant le nouveau rendu : ce drapeau bloque le second envoi (la clé suffit côté base).
  const enVol = useRef(false)
  const [confirmation, setConfirmation] = useState(false)
  const [erreur, setErreur] = useState<string | null>(null)
  const c = etat.controles
  const unites = etat.lignes.reduce((s, l) => s + l.physique, 0)
  const aRemettre = etat.lignes.filter((l) => l.physique > 0).length
  const bloque = c.commandesATraiter > 0 || c.reservations > 0 || c.emplacementsSecondaires > 0

  const controles = [
    {
      libelle: 'Commandes à traiter (nouvelles ou confirmées)',
      valeur: c.commandesATraiter,
      aide: 'À confirmer, expédier ou annuler avant de commencer.',
    },
    {
      libelle: 'Unités réservées par des commandes',
      valeur: c.reservations,
      aide: 'Une réservation empêcherait la remise à zéro.',
    },
    {
      libelle: 'Articles rangés hors de l’emplacement principal',
      valeur: c.emplacementsSecondaires,
      aide: 'À regrouper d’abord dans l’emplacement principal.',
    },
  ]

  return (
    <div className="flex flex-col gap-5">
      <Panneau
        titre="Avant de commencer"
        sousTitre="L’inventaire se fait en une seule séance, téléphone en main, devant le stock."
      >
        <ol className="flex list-decimal flex-col gap-2 pl-5 text-sm leading-relaxed text-encre-2">
          <li>
            Le stock actuel ({unites} unités sur {etat.lignes.length} articles) est{' '}
            <strong className="text-encre">provisoire et non fiable</strong>. Au démarrage, chaque
            article est remis à 0 par un mouvement de stock motivé ; l’historique est conservé.
          </li>
          <li>
            Vous comptez ensuite chaque article et saisissez la quantité réelle (0 si aucun). Le
            coût d’achat est facultatif : laissé vide, il reste « coût inconnu ».
          </li>
          <li>
            Tant qu’un article n’est pas compté, il s’affiche <strong>« Épuisé »</strong> sur le
            site et ne peut pas être commandé, ni en ligne ni par WhatsApp. Il redevient commandable
            dès que sa quantité est enregistrée.
          </li>
        </ol>
      </Panneau>

      <Panneau titre="Vérifications">
        <ul className="flex flex-col divide-y divide-filet">
          {controles.map((k) => (
            <li key={k.libelle} className="flex items-start justify-between gap-3 py-3">
              <div className="min-w-0">
                <p className="text-sm font-medium text-encre">{k.libelle}</p>
                {k.valeur > 0 && <p className="text-[13px] text-encre-3">{k.aide}</p>}
              </div>
              <Badge ton={k.valeur > 0 ? 'danger' : 'succes'}>
                {k.valeur > 0 ? `${k.valeur} à régler` : 'Aucun'}
              </Badge>
            </li>
          ))}
        </ul>
        {erreur && (
          <Alerte ton="danger" titre="Démarrage impossible" className="mt-4">
            {erreur}
          </Alerte>
        )}
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <Bouton
            icone={<ClipboardCheck />}
            disabled={bloque || etat.lignes.length === 0}
            onClick={() => {
              setErreur(null)
              setConfirmation(true)
            }}
          >
            Démarrer l’inventaire
          </Bouton>
          {bloque && (
            <p className="text-[13px] text-encre-3">Réglez d’abord les points ci-dessus.</p>
          )}
        </div>
      </Panneau>

      <Modale
        ouverte={confirmation}
        onFermer={() => {
          setConfirmation(false)
        }}
        titre="Démarrer l’inventaire d’ouverture ?"
        description={`${aRemettre} article(s) seront remis à 0. Le site les affichera « Épuisé » jusqu’à leur comptage.`}
        pied={
          <>
            <Bouton
              variante="secondaire"
              onClick={() => {
                setConfirmation(false)
              }}
            >
              Annuler
            </Bouton>
            <Bouton
              enCours={ouvrir.isPending}
              onClick={() => {
                if (enVol.current) return
                enVol.current = true
                ouvrir.mutate(cle.current, {
                  onSettled: () => {
                    enVol.current = false
                  },
                  onSuccess: () => {
                    setConfirmation(false)
                    notifier('Inventaire démarré : le stock provisoire est remis à zéro.', 'succes')
                  },
                  onError: (e) => {
                    setConfirmation(false)
                    setErreur(versErreurApp(e).message)
                  },
                })
              }}
            >
              Remettre à zéro et commencer
            </Bouton>
          </>
        }
      >
        <p className="text-sm leading-relaxed text-encre-2">
          Motif enregistré pour chaque article : « Remise à zéro du stock provisoire avant
          inventaire physique réel ». Les anciens mouvements ne sont ni modifiés ni supprimés.
          Prévoyez de compter tout le stock dans la foulée.
        </p>
      </Modale>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Pendant la séance : une ligne par article
// ---------------------------------------------------------------------------

function LigneArticle({ ligne, ferme }: { ligne: LigneInventaire; ferme: boolean }) {
  const { notifier } = useNotifications()
  const saisir = useSaisirInventaire()
  const cleDe = useCleParSaisie()
  const [edition, setEdition] = useState(false)
  const [quantite, setQuantite] = useState('')
  const [cout, setCout] = useState('')
  const [tente, setTente] = useState(false)
  const [erreurServeur, setErreurServeur] = useState<string | null>(null)
  const ouvert = !ferme && (!ligne.inventorie || edition)
  // Stock modifié depuis le comptage (vente, perte, réception) : la base refuse d'écraser ces mouvements.
  const aBouge =
    ligne.inventorie && ligne.quantiteComptee !== null && ligne.physique !== ligne.quantiteComptee
  const erreurs = verifierSaisieInventaire({ quantite, cout }, ligne.reserve)

  const commencerModification = () => {
    setQuantite(String(ligne.quantiteComptee ?? ''))
    setCout(ligne.coutUnitaire === null ? '' : String(ligne.coutUnitaire))
    setTente(false)
    setErreurServeur(null)
    setEdition(true)
  }

  const enregistrer = () => {
    setTente(true)
    setErreurServeur(null)
    const q = lireQuantite(quantite)
    const c = lireCout(cout)
    if (Object.keys(erreurs).length > 0 || q === null || c === null) return
    saisir.mutate(
      {
        varianteId: ligne.varianteId,
        quantite: q,
        coutUnitaire: c === 'inconnu' ? undefined : c,
        cle: cleDe(`${ligne.varianteId}|${q}|${c}`),
      },
      {
        onSuccess: () => {
          setEdition(false)
          setQuantite('')
          setCout('')
          setTente(false)
          notifier(`${nomArticle(ligne)} : ${q} compté(s).`, 'succes')
        },
        onError: (e) => {
          setErreurServeur(versErreurApp(e).message)
        },
      },
    )
  }

  return (
    <li className="flex flex-col gap-3 rounded-panneau bg-carte p-4 shadow-panneau sm:p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[15px] font-semibold text-encre">{ligne.produit}</p>
          <p className="text-[13px] text-encre-3">
            {ligne.libelle} · <span className="chiffres">{ligne.sku}</span>
            {!ligne.publie && ' · non publié'}
          </p>
        </div>
        <Badge ton={ligne.inventorie ? 'succes' : 'alerte'}>
          {ligne.inventorie ? 'Inventorié' : 'À inventorier'}
        </Badge>
      </div>

      <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-[13px] sm:grid-cols-4">
        <div>
          <dt className="text-encre-3">Ancien stock provisoire</dt>
          <dd className="text-encre-2">
            <span className="chiffres line-through decoration-encre-3">
              {ligne.stockProvisoire}
            </span>{' '}
            <span className="text-encre-3">(non fiable)</span>
          </dd>
        </div>
        <div>
          <dt className="text-encre-3">Quantité comptée</dt>
          <dd className="chiffres font-semibold text-encre">{ligne.quantiteComptee ?? '—'}</dd>
        </div>
        <div>
          <dt className="text-encre-3">Coût d’achat unitaire</dt>
          <dd className="text-encre-2">
            {ligne.coutUnitaire !== null ? formaterFcfa(ligne.coutUnitaire) : 'Coût inconnu'}
          </dd>
        </div>
        {ligne.reserve > 0 && (
          <div>
            <dt className="text-encre-3">Réservé / disponible</dt>
            <dd className="chiffres text-encre-2">
              {ligne.reserve} / {ligne.disponible}
            </dd>
          </div>
        )}
      </dl>

      {ligne.inventorie && ligne.compteLe && !ouvert && (
        <p className="text-[12px] text-encre-3">
          Compté le {formaterDateHeure(ligne.compteLe)}
          {ligne.comptePar ? ` par ${ligne.comptePar}` : ''}
          {ligne.saisies > 1 ? ` · ${ligne.saisies} saisies` : ''}
        </p>
      )}

      {ouvert && (
        <form
          noValidate
          className="flex flex-col gap-3 sm:flex-row sm:items-start"
          onSubmit={(e) => {
            e.preventDefault()
            enregistrer()
          }}
        >
          <Champ
            libelle="Quantité comptée"
            obligatoire
            className="sm:w-44"
            erreur={tente ? erreurs.quantite : undefined}
          >
            {(a) => (
              <Saisie
                {...a}
                inputMode="numeric"
                autoComplete="off"
                placeholder="0 si aucun"
                value={quantite}
                onChange={(e) => {
                  setQuantite(e.target.value)
                }}
              />
            )}
          </Champ>
          <Champ
            libelle="Coût d’achat unitaire (FCFA)"
            className="sm:w-56"
            erreur={tente ? erreurs.cout : undefined}
            aide="Facultatif. Vide : coût inconnu. Jamais le prix de vente."
          >
            {(a) => (
              <Saisie
                {...a}
                inputMode="numeric"
                autoComplete="off"
                placeholder="Coût inconnu"
                value={cout}
                onChange={(e) => {
                  setCout(e.target.value)
                }}
              />
            )}
          </Champ>
          <div className="flex gap-2 sm:pt-[26px]">
            <Bouton type="submit" enCours={saisir.isPending}>
              Enregistrer
            </Bouton>
            {edition && (
              <Bouton
                variante="secondaire"
                onClick={() => {
                  setEdition(false)
                }}
              >
                Annuler
              </Bouton>
            )}
          </div>
        </form>
      )}
      {erreurServeur && (
        <Alerte ton="danger" titre="Non enregistré">
          {erreurServeur}
        </Alerte>
      )}

      {aBouge && !ouvert && (
        <p className="text-[13px] text-encre-2">
          Stock actuel : <span className="chiffres font-semibold">{ligne.physique}</span> en rayon
          (mouvements depuis le comptage). Corrections depuis l’écran Stock.
        </p>
      )}
      {ligne.inventorie && !ouvert && !ferme && !aBouge && (
        <Bouton
          variante="secondaire"
          taille="petit"
          className="self-start"
          onClick={commencerModification}
        >
          Modifier
        </Bouton>
      )}
    </li>
  )
}

type Filtre = 'tous' | 'a_inventorier' | 'inventories'

function Seance({ etat }: { etat: EtatInventaire }) {
  const { notifier } = useNotifications()
  const cloturer = useCloturerInventaire()
  const rouvrir = useRouvrirInventaire()
  const [reouverture, setReouverture] = useState(false)
  const [motif, setMotif] = useState('')
  const motifValide = motif.trim().length >= 5 && motif.trim().length <= 300
  const [filtre, setFiltre] = useState<Filtre>('a_inventorier')
  const [recherche, setRecherche] = useState('')
  const [erreur, setErreur] = useState<string | null>(null)
  const p = progression(etat.lignes)
  const ferme = etat.etat === 'cloture'

  const visibles = useMemo(() => {
    const r = recherche.trim().toLowerCase()
    return etat.lignes.filter(
      (l) =>
        (filtre === 'tous' || (filtre === 'a_inventorier' ? !l.inventorie : l.inventorie)) &&
        (!r || `${l.produit} ${l.libelle} ${l.sku}`.toLowerCase().includes(r)),
    )
  }, [etat.lignes, filtre, recherche])

  const sansCout = etat.lignes.filter((l) => l.inventorie && !l.coutConnu).length

  return (
    <div className="flex flex-col gap-5">
      <Panneau>
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-[13px] font-medium text-encre-2">Articles inventoriés</p>
            <p className="chiffres text-[34px] leading-none font-semibold text-encre">
              {p.faits}/{p.total}
            </p>
          </div>
          <p className="text-[13px] text-encre-3">
            {etat.ouvertLe && `Démarré le ${formaterDateHeure(etat.ouvertLe)}`}
            {etat.ouvertPar ? ` par ${etat.ouvertPar}` : ''}
            {etat.unitesProvisoires !== null &&
              ` · ${etat.unitesProvisoires} unités provisoires remises à 0`}
          </p>
        </div>
        <div
          role="progressbar"
          aria-label="Progression de l’inventaire"
          aria-valuemin={0}
          aria-valuemax={p.total}
          aria-valuenow={p.faits}
          className="mt-4 h-2 w-full overflow-hidden rounded-full bg-carte-3"
        >
          <div className="h-full rounded-full bg-or" style={{ width: `${p.pourcent}%` }} />
        </div>
        {etat.reouvertures > 0 && etat.motifReouverture && (
          <p className="mt-3 text-[13px] text-encre-3">
            Rouvert {etat.reouvertures} fois · dernier motif : « {etat.motifReouverture} »
          </p>
        )}
        {sansCout > 0 && (
          <p className="mt-3 text-[13px] text-encre-3">
            {sansCout} article(s) compté(s) sans coût d’achat : coût inconnu, marge non calculée.
          </p>
        )}
      </Panneau>

      {ferme ? (
        <Alerte
          ton="succes"
          titre="Inventaire clôturé"
          actions={
            <Bouton
              variante="secondaire"
              taille="petit"
              icone={<LockOpen />}
              onClick={() => {
                setErreur(null)
                setReouverture(true)
              }}
            >
              Rouvrir pour corriger
            </Bouton>
          }
        >
          {etat.clotureLe && `Clôturé le ${formaterDateHeure(etat.clotureLe)}. `}
          Le stock suit maintenant l’écran Stock habituel.
        </Alerte>
      ) : (
        p.restant > 0 && (
          <Alerte ton="alerte" titre={`${p.restant} article(s) à compter`}>
            Ils s’affichent « Épuisé » sur le site et ne peuvent pas être commandés tant que leur
            quantité n’est pas enregistrée.
          </Alerte>
        )
      )}

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <NavPilules
          libelle="Filtrer les articles"
          actif={filtre}
          onChoisir={(id) => {
            setFiltre(id as Filtre)
          }}
          elements={[
            { id: 'a_inventorier', libelle: 'À inventorier', compteur: p.restant },
            { id: 'inventories', libelle: 'Inventoriés', compteur: p.faits },
            { id: 'tous', libelle: 'Tous' },
          ]}
        />
        <label className="relative sm:w-72">
          <span className="sr-only">Rechercher un article</span>
          <Search
            aria-hidden="true"
            className="pointer-events-none absolute top-1/2 left-4 size-4 -translate-y-1/2 text-encre-3"
          />
          <Saisie
            type="search"
            className="pl-10"
            placeholder="Produit, format ou SKU"
            value={recherche}
            onChange={(e) => {
              setRecherche(e.target.value)
            }}
          />
        </label>
      </div>

      {visibles.length === 0 ? (
        <EtatVide
          titre={filtre === 'a_inventorier' && !recherche ? 'Tout est compté' : 'Aucun article'}
        >
          {filtre === 'a_inventorier' && !recherche
            ? 'Chaque article a sa quantité réelle.'
            : 'Aucun article ne correspond.'}
        </EtatVide>
      ) : (
        <ul className="flex flex-col gap-3">
          {visibles.map((l) => (
            <LigneArticle key={l.varianteId} ligne={l} ferme={ferme} />
          ))}
        </ul>
      )}

      {erreur && (
        <Alerte ton="danger" titre="Action impossible">
          {erreur}
        </Alerte>
      )}

      {!ferme && (
        <Panneau
          titre="Clôturer l’inventaire"
          sousTitre="Possible quand tous les articles sont comptés. Vous pourrez rouvrir pour corriger."
        >
          <Bouton
            icone={<PackageCheck />}
            disabled={p.restant > 0}
            enCours={cloturer.isPending}
            onClick={() => {
              setErreur(null)
              cloturer.mutate(undefined, {
                onSuccess: () => {
                  notifier('Inventaire d’ouverture clôturé.', 'succes')
                },
                onError: (e) => {
                  setErreur(versErreurApp(e).message)
                },
              })
            }}
          >
            {p.restant > 0 ? `Clôturer (${p.restant} restant)` : 'Clôturer l’inventaire'}
          </Bouton>
        </Panneau>
      )}

      <Modale
        ouverte={reouverture}
        onFermer={() => {
          setReouverture(false)
        }}
        titre="Rouvrir l’inventaire ?"
        description="Chaque correction restera tracée (mouvement de stock motivé et saisie journalisée)."
        pied={
          <>
            <Bouton
              variante="secondaire"
              onClick={() => {
                setReouverture(false)
              }}
            >
              Annuler
            </Bouton>
            <Bouton
              disabled={!motifValide}
              enCours={rouvrir.isPending}
              onClick={() => {
                rouvrir.mutate(motif.trim(), {
                  onSuccess: () => {
                    setReouverture(false)
                    setMotif('')
                    notifier(
                      'Inventaire rouvert : corrections possibles, toutes tracées.',
                      'succes',
                    )
                  },
                  onError: (e) => {
                    setReouverture(false)
                    setErreur(versErreurApp(e).message)
                  },
                })
              }}
            >
              Rouvrir
            </Bouton>
          </>
        }
      >
        <Champ
          libelle="Motif de la réouverture"
          obligatoire
          aide="5 caractères au moins. Exemple : erreur de comptage sur la lace glue."
        >
          {(a) => (
            <Saisie
              {...a}
              maxLength={300}
              value={motif}
              onChange={(e) => {
                setMotif(e.target.value)
              }}
            />
          )}
        </Champ>
        <p className="mt-3 text-[13px] text-encre-3">
          Un article dont le stock a bougé depuis son comptage (vente, perte, réception) ne se
          corrige plus ici, mais depuis l’écran Stock.
        </p>
      </Modale>
    </div>
  )
}

export function PageAdminInventaireOuverture() {
  useTitreDocument('Inventaire d’ouverture')
  const inventaire = useInventaireOuverture()

  return (
    <section className="flex flex-col gap-6">
      <Link
        to="/admin/stock"
        className="inline-flex min-h-11 items-center gap-2 self-start text-sm text-encre-3 no-underline hover:text-encre [&_svg]:size-4"
      >
        <ArrowLeft aria-hidden="true" />
        Stock
      </Link>
      <header>
        <h1 className="text-[28px] font-semibold">Inventaire d’ouverture</h1>
        <p className="mt-1 max-w-2xl text-sm text-encre-3">
          Remplace le stock provisoire par les quantités réellement comptées. Aucune quantité ni
          aucun coût n’est déduit : ce qui n’est pas saisi reste « à inventorier » ou « coût inconnu
          ».
        </p>
      </header>
      {inventaire.isError ? (
        <EtatErreur
          message={versErreurApp(inventaire.error).message}
          onReessayer={() => void inventaire.refetch()}
        />
      ) : inventaire.isPending ? (
        <div className="flex flex-col gap-3">
          {Array.from({ length: 4 }, (_, i) => (
            <Squelette key={i} className="h-28 w-full" />
          ))}
        </div>
      ) : inventaire.data.etat === 'a_preparer' ? (
        <Preparation etat={inventaire.data} />
      ) : (
        <Seance etat={inventaire.data} />
      )}
    </section>
  )
}
