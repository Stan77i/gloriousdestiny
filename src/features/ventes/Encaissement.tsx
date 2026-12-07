import { useDeferredValue, useState, type ReactNode } from 'react'
import { CircleCheck, Plus, Search, Trash2, TriangleAlert, UserRound } from 'lucide-react'
import { Link } from 'react-router'
import { CHEMINS } from '@/app/router/chemins'
import { Alerte } from '@/components/ui/Alerte'
import { Badge } from '@/components/ui/Badge'
import { Bouton } from '@/components/ui/Bouton'
import { ChampMontant } from '@/components/ui/ChampMontant'
import { Champ, Saisie, Selection } from '@/components/ui/Champs'
import { Chargeur } from '@/components/ui/Chargeur'
import { classesBouton } from '@/components/ui/classesBouton'
import { OptionsIndicatif } from '@/components/ui/OptionsIndicatif'
import {
  aDesErreurs,
  remiseMaximale,
  verifierVente,
  type ClienteVente,
  type ErreursVente,
  type Remise,
} from '@/domain/caisse'
import { STATUT_PAIEMENT } from '@/domain/libelles'
import { peut, type Role } from '@/domain/roles'
import { useModesActifs } from '@/features/commandes-admin/requetes'
import { cx } from '@/lib/cx'
import { formaterDateHeure } from '@/lib/format/date'
import { formaterFcfa } from '@/lib/format/montant'
import {
  longueurAttendue,
  normaliserTelephone,
  PAYS_TELEPHONE,
  type Indicatif,
} from '@/lib/format/telephone'
import { PLAFOND_REMISE_DEFAUT, type ClienteCaisse } from '@/services/caisse.service'
import {
  bilanEncaissement,
  construireVente,
  ESPECES,
  montantsEffectifs,
  paiementInitial,
  peutAjouterPaiement,
  versSaisiesPaiement,
  type PaiementSaisi,
} from './encaissement'
import type { PanierCaisse } from './panierCaisse'
import { useClientesCaisse, usePlafondRemise } from './requetes'
import type { useEnvoiVente } from './useEnvoiVente'

type Envoi = ReturnType<typeof useEnvoiVente>
type ModeCliente = ClienteVente['type']

const CHOIX_CLIENTE: { mode: ModeCliente; libelle: string }[] = [
  { mode: 'aucune', libelle: 'Sans cliente' },
  { mode: 'existante', libelle: 'Cliente enregistrée' },
  { mode: 'nouvelle', libelle: 'Nouvelle cliente' },
  { mode: 'libre', libelle: 'Nom seulement' },
]

/** Boutons à choix unique (remise en FCFA ou en %, type de cliente). */
function Choix<T extends string>({
  libelle,
  options,
  valeur,
  onChange,
}: {
  libelle: string
  options: { valeur: T; libelle: string }[]
  valeur: T
  onChange: (v: T) => void
}) {
  return (
    <div role="group" aria-label={libelle} className="flex flex-wrap gap-2">
      {options.map((o) => (
        <button
          key={o.valeur}
          type="button"
          aria-pressed={valeur === o.valeur}
          onClick={() => {
            onChange(o.valeur)
          }}
          className={cx(
            'min-h-11 rounded-full px-4 text-sm font-medium transition-colors',
            valeur === o.valeur
              ? 'bg-encre text-fond'
              : 'bg-carte-2 text-encre-2 shadow-[inset_0_0_0_1px_var(--color-filet-fort)] hover:text-encre',
          )}
        >
          {o.libelle}
        </button>
      ))}
    </div>
  )
}

function Section({ titre, children }: { titre: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-3 border-b border-filet pb-5">
      <h3 className="text-[15px] font-semibold">{titre}</h3>
      {children}
    </section>
  )
}

function Ligne({
  libelle,
  valeur,
  fort = false,
  ton,
}: {
  libelle: string
  valeur: string
  fort?: boolean
  ton?: 'alerte' | 'succes'
}) {
  return (
    <div
      className={cx(
        'flex items-baseline justify-between gap-3',
        fort ? 'text-[17px] font-semibold' : 'text-[15px]',
        ton === 'alerte' && 'text-alerte',
        ton === 'succes' && 'text-succes',
      )}
    >
      <dt>{libelle}</dt>
      <dd className="chiffres">{valeur}</dd>
    </div>
  )
}

/**
 * Encaissement de la vente : remise, cliente, paiements, puis confirmation. Les montants affichés
 * viennent de domain/caisse.ts ; seuls les articles, les quantités, la remise en FCFA, la cliente
 * et les paiements partent à la base, qui recalcule et valide tout.
 */
export function Encaissement({
  panier,
  role,
  envoi,
  onNouvelleVente,
}: {
  panier: PanierCaisse
  role: Role | null
  envoi: Envoi
  onNouvelleVente: () => void
}) {
  const modes = useModesActifs()
  const plafondLu = usePlafondRemise()
  const plafond = plafondLu.data ?? PLAFOND_REMISE_DEFAUT
  const remiseLibre = peut(role, 'ventes.remise_libre')
  const creerCliente = peut(role, 'clientes.creer')

  const [typeRemise, setTypeRemise] = useState<Remise['type']>('fcfa')
  const [valeurRemise, setValeurRemise] = useState<number | null>(null)
  const [modeCliente, setModeCliente] = useState<ModeCliente>('aucune')
  const [clienteChoisie, setClienteChoisie] = useState<ClienteCaisse | null>(null)
  const [rechercheCliente, setRechercheCliente] = useState('')
  const [nomCliente, setNomCliente] = useState('')
  const [telephone, setTelephone] = useState('')
  const [indicatif, setIndicatif] = useState<Indicatif>('+237')
  // null : pas encore touché, le paiement proposé (espèces au total) s'applique.
  const [paiementsSaisis, setPaiementsSaisis] = useState<PaiementSaisi[] | null>(null)
  const [especesDonnees, setEspecesDonnees] = useState<number | null>(null)
  const [tente, setTente] = useState(false)
  // Monnaie calculée au moment de l'envoi (le panier est vidé après la réussite).
  const [monnaieEnvoyee, setMonnaieEnvoyee] = useState(0)

  const listeModes = modes.data
  const paiements = paiementsSaisis ?? (listeModes?.length ? [paiementInitial(listeModes)] : [])
  const setPaiements = (liste: PaiementSaisi[]) => {
    setPaiementsSaisis(liste)
  }

  const remise: Remise = { type: typeRemise, valeur: valeurRemise ?? 0 }
  const bilan = bilanEncaissement(panier.lignes, remise, paiements, especesDonnees)
  const { totaux } = bilan
  const effectifs = montantsEffectifs(paiements, totaux.total)

  const telephoneNormalise = normaliserTelephone(telephone, indicatif)
  const cliente: ClienteVente =
    modeCliente === 'existante'
      ? clienteChoisie
        ? { type: 'existante', id: clienteChoisie.id }
        : { type: 'aucune' }
      : modeCliente === 'nouvelle'
        ? { type: 'nouvelle', nom: nomCliente, telephone: telephoneNormalise ?? telephone }
        : modeCliente === 'libre'
          ? { type: 'libre', nom: nomCliente }
          : { type: 'aucune' }

  const erreurs: ErreursVente = verifierVente({
    panier: panier.lignes,
    totaux,
    plafondPourcent: plafond,
    remiseLibre,
    paiements: versSaisiesPaiement(paiements, totaux.total),
    modes: listeModes ?? [],
    cliente,
    formater: formaterFcfa,
  })
  if (modeCliente === 'existante' && !clienteChoisie) {
    erreurs.cliente = 'Choisissez la cliente dans la liste, ou un autre choix.'
  } else if (modeCliente === 'nouvelle' && telephone.trim() && !telephoneNormalise) {
    erreurs.cliente = `Numéro invalide : ${longueurAttendue(indicatif)} attendus après ${indicatif}.`
  }
  const bloque = aDesErreurs(erreurs)
  const montrer = tente || envoi.etat.phase === 'incertain'

  const enCours = envoi.etat.phase === 'envoi'
  const incertain = envoi.etat.phase === 'incertain'

  function confirmer() {
    setTente(true)
    if (bloque || enCours) return
    const vente = construireVente(panier.lignes, bilan, cliente, paiements)
    setMonnaieEnvoyee(bilan.monnaie)
    if (incertain) void envoi.verifierPuisRenvoyer(vente)
    else void envoi.envoyer(vente)
  }

  function modifierPaiement(i: number, maj: Partial<PaiementSaisi>) {
    setPaiements(paiements.map((p, j) => (j === i ? { ...p, ...maj } : p)))
  }

  function ajouterPaiement() {
    if (!listeModes || !peutAjouterPaiement(paiements)) return
    // Les montants déjà proposés sont figés ; le nouveau paiement prend ce qui reste.
    const figes = paiements.map((p, i) => ({ ...p, montant: effectifs[i] ?? 0, auto: false }))
    const utilises = new Set(paiements.map((p) => p.mode))
    const mode =
      listeModes.find((m) => m.code !== ESPECES && !utilises.has(m.code))?.code ??
      listeModes[0]?.code ??
      ''
    setPaiements([...figes, { mode, montant: null, reference: '', auto: true }])
  }

  if (envoi.etat.phase === 'reussie') {
    const { vente, dejaEnregistree } = envoi.etat
    const statut = STATUT_PAIEMENT[vente.statutPaiement]
    return (
      <div className="flex flex-col gap-5">
        <div className="flex items-start gap-3">
          <CircleCheck aria-hidden="true" className="mt-0.5 size-7 shrink-0 text-succes" />
          <div>
            <p className="text-[19px] font-semibold" role="status">
              Vente enregistrée
            </p>
            <p className="text-[15px] text-encre-2">
              {vente.reference} · {formaterDateHeure(vente.date)}
            </p>
          </div>
        </div>
        {dejaEnregistree && (
          <Alerte ton="info" titre="Vente déjà enregistrée">
            Elle avait été enregistrée avant la coupure : elle n’est comptée qu’une fois. Voici ce
            que la base a gardé.
          </Alerte>
        )}
        <dl className="flex flex-col gap-2 rounded-[20px] bg-carte-2 p-4">
          <Ligne libelle="Total" valeur={formaterFcfa(vente.total)} fort />
          {vente.remise > 0 && (
            <Ligne libelle="Remise" valeur={`− ${formaterFcfa(vente.remise)}`} />
          )}
          <Ligne libelle="Encaissé" valeur={formaterFcfa(vente.encaisse)} />
          <Ligne
            libelle="Reste à payer"
            valeur={formaterFcfa(vente.reste)}
            {...(vente.reste > 0 ? { ton: 'alerte' as const } : {})}
          />
          {!dejaEnregistree && monnaieEnvoyee > 0 && (
            <Ligne
              libelle="Monnaie à rendre"
              valeur={formaterFcfa(monnaieEnvoyee)}
              fort
              ton="succes"
            />
          )}
        </dl>
        <p>
          <Badge ton={statut.ton}>{statut.libelle}</Badge>
        </p>
        <div className="flex flex-wrap gap-3">
          <Bouton onClick={onNouvelleVente}>Nouvelle vente</Bouton>
          <Link
            to={CHEMINS.adminVente(vente.id)}
            className={classesBouton('secondaire', 'normal', 'no-underline')}
          >
            Voir la vente
          </Link>
        </div>
      </div>
    )
  }

  if (panier.lignes.length === 0) {
    return <p className="text-[15px] text-encre-2">Le panier est vide : ajoutez un article.</p>
  }

  return (
    <form
      noValidate
      className="flex flex-col gap-5"
      onSubmit={(e) => {
        e.preventDefault()
        confirmer()
      }}
    >
      {envoi.etat.phase === 'saisie' && envoi.etat.erreur && (
        <Alerte ton="danger" titre="Vente refusée">
          {envoi.etat.erreur}
        </Alerte>
      )}
      {envoi.etat.phase === 'incertain' && (
        <Alerte ton="alerte" titre="Résultat incertain">
          {envoi.etat.message}
        </Alerte>
      )}

      <Section titre="Remise">
        <Choix
          libelle="Type de remise"
          valeur={typeRemise}
          onChange={(t) => {
            setTypeRemise(t)
            setValeurRemise(null)
          }}
          options={[
            { valeur: 'fcfa', libelle: 'En FCFA' },
            { valeur: 'pourcent', libelle: 'En %' },
          ]}
        />
        {typeRemise === 'fcfa' ? (
          <ChampMontant
            libelle="Remise"
            valeur={valeurRemise}
            surChangement={setValeurRemise}
            erreur={montrer ? erreurs.remise : undefined}
            aide={
              remiseLibre
                ? 'Remise libre (propriétaire, administration).'
                : `Jusqu’à ${String(plafond)} % sans autorisation, soit ${formaterFcfa(remiseMaximale(totaux.sousTotal, plafond))} au plus.`
            }
          />
        ) : (
          <Champ
            libelle="Remise en %"
            erreur={montrer ? erreurs.remise : undefined}
            aide={
              remiseLibre
                ? `Remise libre. Soit ${formaterFcfa(totaux.remise)}.`
                : `Jusqu’à ${String(plafond)} % sans autorisation. Soit ${formaterFcfa(totaux.remise)}.`
            }
          >
            {(attributs) => (
              <Saisie
                {...attributs}
                type="text"
                inputMode="numeric"
                autoComplete="off"
                value={valeurRemise === null ? '' : String(valeurRemise)}
                onChange={(e) => {
                  const chiffres = e.target.value.replace(/\D/g, '').slice(0, 3)
                  setValeurRemise(chiffres ? Math.min(100, Number(chiffres)) : null)
                }}
              />
            )}
          </Champ>
        )}
      </Section>

      <Section titre="Cliente (facultatif)">
        <Choix
          libelle="Cliente de la vente"
          valeur={modeCliente}
          onChange={setModeCliente}
          options={CHOIX_CLIENTE.filter((c) => c.mode !== 'nouvelle' || creerCliente).map((c) => ({
            valeur: c.mode,
            libelle: c.libelle,
          }))}
        />
        {modeCliente === 'existante' && (
          <ChoixClienteExistante
            choisie={clienteChoisie}
            onChoisir={setClienteChoisie}
            recherche={rechercheCliente}
            onRecherche={setRechercheCliente}
          />
        )}
        {(modeCliente === 'nouvelle' || modeCliente === 'libre') && (
          <Champ libelle="Nom de la cliente" obligatoire={modeCliente === 'nouvelle'}>
            {(attributs) => (
              <Saisie
                {...attributs}
                autoComplete="off"
                maxLength={120}
                value={nomCliente}
                onChange={(e) => {
                  setNomCliente(e.target.value)
                }}
              />
            )}
          </Champ>
        )}
        {modeCliente === 'nouvelle' && (
          <div className="grid grid-cols-[minmax(0,9rem)_minmax(0,1fr)] gap-2">
            <Champ libelle="Indicatif">
              {(attributs) => (
                <Selection
                  {...attributs}
                  value={indicatif}
                  onChange={(e) => {
                    setIndicatif(e.target.value as Indicatif)
                  }}
                >
                  <OptionsIndicatif />
                </Selection>
              )}
            </Champ>
            <Champ libelle="Téléphone" obligatoire>
              {(attributs) => (
                <Saisie
                  {...attributs}
                  type="tel"
                  inputMode="tel"
                  autoComplete="off"
                  placeholder={PAYS_TELEPHONE[indicatif].exemple}
                  value={telephone}
                  onChange={(e) => {
                    setTelephone(e.target.value)
                  }}
                />
              )}
            </Champ>
          </div>
        )}
        {montrer && erreurs.cliente && (
          <p role="alert" className="text-[13px] text-danger">
            {erreurs.cliente}
          </p>
        )}
      </Section>

      <Section titre="Paiement">
        {modes.isPending ? (
          <Chargeur libelle="Chargement des modes de paiement" />
        ) : modes.isError || !listeModes?.length ? (
          <Alerte ton="danger" titre="Modes de paiement indisponibles">
            Les modes de paiement n’ont pas pu être chargés.{' '}
            <button type="button" className="underline" onClick={() => void modes.refetch()}>
              Réessayer
            </button>
          </Alerte>
        ) : (
          <>
            {paiements.length === 0 && (
              <p className="text-[15px] text-encre-2">
                Aucun paiement : la vente sera entièrement à crédit.
              </p>
            )}
            <ul className="flex flex-col gap-4">
              {paiements.map((p, i) => {
                const mode = listeModes.find((m) => m.code === p.mode)
                const err = montrer ? erreurs.lignesPaiement?.[i] : undefined
                const montant = effectifs[i] ?? 0
                return (
                  <li
                    key={i}
                    aria-label={`Paiement ${String(i + 1)}`}
                    className="flex flex-col gap-2 rounded-[18px] bg-carte-2 p-3"
                  >
                    <div className="grid grid-cols-[minmax(0,1fr)_auto] items-end gap-2">
                      <Champ libelle={`Mode du paiement ${String(i + 1)}`} erreur={err?.mode}>
                        {(attributs) => (
                          <Selection
                            {...attributs}
                            value={p.mode}
                            onChange={(e) => {
                              modifierPaiement(i, { mode: e.target.value })
                            }}
                          >
                            {!mode && <option value="">Choisir…</option>}
                            {listeModes.map((m) => (
                              <option key={m.code} value={m.code}>
                                {m.libelle}
                              </option>
                            ))}
                          </Selection>
                        )}
                      </Champ>
                      <button
                        type="button"
                        aria-label={`Retirer le paiement ${String(i + 1)}`}
                        onClick={() => {
                          setPaiements(paiements.filter((_, j) => j !== i))
                        }}
                        className="grid size-12 place-items-center rounded-full text-encre-3 hover:bg-danger/10 hover:text-danger [&_svg]:size-[18px]"
                      >
                        <Trash2 />
                      </button>
                    </div>
                    <ChampMontant
                      libelle={`Montant du paiement ${String(i + 1)}`}
                      valeur={p.auto ? montant : p.montant}
                      surChangement={(n) => {
                        modifierPaiement(i, { montant: n, auto: false })
                      }}
                      erreur={err?.montant}
                      aide={p.auto ? 'Reste à payer, ajusté automatiquement.' : undefined}
                    />
                    {(mode?.exigeReference || p.mode !== ESPECES) && (
                      <Champ
                        libelle={mode?.exigeReference ? 'Référence' : 'Référence (facultatif)'}
                        obligatoire={mode?.exigeReference ?? false}
                        erreur={err?.reference}
                      >
                        {(attributs) => (
                          <Saisie
                            {...attributs}
                            autoComplete="off"
                            maxLength={80}
                            value={p.reference}
                            onChange={(e) => {
                              modifierPaiement(i, { reference: e.target.value })
                            }}
                          />
                        )}
                      </Champ>
                    )}
                  </li>
                )
              })}
            </ul>
            {peutAjouterPaiement(paiements) && (
              <Bouton
                variante="secondaire"
                icone={<Plus aria-hidden="true" />}
                onClick={ajouterPaiement}
              >
                Ajouter un paiement
              </Bouton>
            )}
            {montrer && erreurs.paiements && (
              <p role="alert" className="text-[13px] text-danger">
                {erreurs.paiements}
              </p>
            )}
            {bilan.especes > 0 && (
              <ChampMontant
                libelle="Espèces données par la cliente (facultatif)"
                valeur={especesDonnees}
                surChangement={setEspecesDonnees}
                aide="Pour calculer la monnaie à rendre."
              />
            )}
          </>
        )}
      </Section>

      <dl aria-label="Récapitulatif" className="flex flex-col gap-2">
        <Ligne libelle="Sous-total" valeur={formaterFcfa(totaux.sousTotal)} />
        {totaux.remise > 0 && (
          <Ligne
            libelle={`Remise (${String(totaux.remisePourcent).replace('.', ',')} %)`}
            valeur={`− ${formaterFcfa(totaux.remise)}`}
          />
        )}
        <Ligne libelle="Total à payer" valeur={formaterFcfa(totaux.total)} fort />
        <Ligne libelle="Encaissé maintenant" valeur={formaterFcfa(bilan.encaisse)} />
        <Ligne
          libelle="Reste à payer"
          valeur={formaterFcfa(bilan.reste)}
          {...(bilan.reste > 0 ? { ton: 'alerte' as const } : {})}
        />
        {bilan.monnaie > 0 && (
          <Ligne
            libelle="Monnaie à rendre"
            valeur={formaterFcfa(bilan.monnaie)}
            fort
            ton="succes"
          />
        )}
        {bilan.manque > 0 && (
          <p className="flex items-center gap-2 text-[13px] text-alerte">
            <TriangleAlert aria-hidden="true" className="size-4" />
            Il manque {formaterFcfa(bilan.manque)} d’espèces.
          </p>
        )}
      </dl>
      {bilan.reste > 0 && (
        <p className="text-[13px] text-encre-2">
          Vente non soldée : la cliente devra {formaterFcfa(bilan.reste)}.
        </p>
      )}

      <div className="sticky -bottom-5 -mx-1 -mb-5 flex flex-col gap-2 bg-carte px-1 pt-2 pb-5">
        <p aria-hidden="true" className="chiffres text-center text-[13px] text-encre-2">
          {bilan.reste > 0
            ? `Encaissé ${formaterFcfa(bilan.encaisse)} · reste ${formaterFcfa(bilan.reste)}`
            : bilan.monnaie > 0
              ? `Payé en totalité · monnaie ${formaterFcfa(bilan.monnaie)}`
              : 'Payé en totalité'}
        </p>
        <Bouton type="submit" taille="grand" enCours={enCours} disabled={enCours}>
          {incertain
            ? 'Vérifier et réessayer'
            : `Confirmer la vente · ${formaterFcfa(totaux.total)}`}
        </Bouton>
        {montrer && bloque && (
          <p role="alert" className="text-center text-[13px] text-danger">
            {erreurs.panier ?? 'Corrigez les champs signalés.'}
          </p>
        )}
      </div>
    </form>
  )
}

/** Recherche d'une cliente enregistrée : nom ou téléphone, quelques résultats. */
function ChoixClienteExistante({
  choisie,
  onChoisir,
  recherche,
  onRecherche,
}: {
  choisie: ClienteCaisse | null
  onChoisir: (c: ClienteCaisse | null) => void
  recherche: string
  onRecherche: (t: string) => void
}) {
  const differee = useDeferredValue(recherche)
  const resultats = useClientesCaisse(differee)

  if (choisie) {
    return (
      <div className="flex items-center gap-3 rounded-[18px] bg-carte-2 p-3">
        <UserRound aria-hidden="true" className="size-5 shrink-0 text-encre-3" />
        <p className="min-w-0 flex-1 leading-tight">
          <span className="block font-semibold break-words">{choisie.nom}</span>
          {choisie.telephone && (
            <span className="text-[13px] text-encre-3">{choisie.telephone}</span>
          )}
        </p>
        <Bouton
          variante="fantome"
          onClick={() => {
            onChoisir(null)
          }}
        >
          Changer
        </Bouton>
      </div>
    )
  }

  const terme = differee.trim()
  return (
    <div className="flex flex-col gap-2">
      <div className="relative">
        <label htmlFor="recherche-cliente" className="sr-only">
          Rechercher une cliente par nom ou téléphone
        </label>
        <Search
          aria-hidden="true"
          className="pointer-events-none absolute top-1/2 left-4 size-[18px] -translate-y-1/2 text-encre-3"
        />
        <Saisie
          id="recherche-cliente"
          type="search"
          autoComplete="off"
          placeholder="Nom ou téléphone"
          value={recherche}
          onChange={(e) => {
            onRecherche(e.target.value)
          }}
          className="pl-11"
        />
      </div>
      {terme.length < 2 ? (
        <p className="text-[13px] text-encre-3">Tapez au moins 2 lettres ou chiffres.</p>
      ) : resultats.isPending ? (
        <Chargeur taille="petit" libelle="Recherche des clientes" />
      ) : resultats.isError ? (
        <p className="text-[13px] text-danger">
          Recherche impossible pour le moment. Vous pouvez choisir « Nom seulement ».
        </p>
      ) : resultats.data.length === 0 ? (
        <p className="text-[13px] text-encre-3">Aucune cliente trouvée.</p>
      ) : (
        <ul aria-label="Clientes trouvées" className="flex flex-col gap-1">
          {resultats.data.map((c) => (
            <li key={c.id}>
              <button
                type="button"
                onClick={() => {
                  onChoisir(c)
                }}
                className="flex min-h-12 w-full items-center justify-between gap-3 rounded-[14px] px-3 text-left hover:bg-carte-2"
              >
                <span className="font-medium break-words">{c.nom}</span>
                {c.telephone && (
                  <span className="chiffres shrink-0 text-[13px] text-encre-3">{c.telephone}</span>
                )}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
