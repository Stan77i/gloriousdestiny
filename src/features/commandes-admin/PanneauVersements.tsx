import { useRef, useState } from 'react'
import { ArrowDownLeft, ArrowUpRight, Undo2 } from 'lucide-react'
import { useNotifications } from '@/components/feedback/notifications/useNotifications'
import { Alerte } from '@/components/ui/Alerte'
import { Badge } from '@/components/ui/Badge'
import { Bouton } from '@/components/ui/Bouton'
import { Champ, Saisie, Selection, ZoneTexte } from '@/components/ui/Champs'
import { Modale } from '@/components/ui/Modale'
import { Panneau } from '@/components/ui/Panneau'
import {
  bornesVersement,
  lireMontant,
  montantPropose,
  verifierVersement,
  type SensVersement,
} from '@/domain/versements'
import {
  useActionVersement,
  useModesActifs,
  useVersements,
} from '@/features/commandes-admin/requetes'
import { cx } from '@/lib/cx'
import { versErreurApp } from '@/lib/errors/versErreurApp'
import { formaterDateHeure } from '@/lib/format/date'
import { formaterFcfa } from '@/lib/format/montant'
import type { EtatVersements, ModeVersement, Versement } from '@/services/versements.service'

/**
 * Une clé d'idempotence par saisie : la même tant que rien ne change (double clic, renvoi après
 * une coupure réseau → un seul versement), une nouvelle dès que la saisie est modifiée.
 */
function useCleParSaisie() {
  const derniere = useRef<{ saisie: string; cle: string } | null>(null)
  return (saisie: string) => {
    if (derniere.current?.saisie !== saisie) {
      derniere.current = { saisie, cle: crypto.randomUUID() }
    }
    return derniere.current.cle
  }
}

const TEXTES: Record<
  SensVersement,
  { titre: string; description: string; bouton: string; succes: string }
> = {
  encaissement: {
    titre: 'Enregistrer un versement reçu',
    description:
      'Argent déjà reçu par l’entreprise (espèces, Wave, Orange Money…). Rien n’est prélevé à la cliente.',
    bouton: 'Enregistrer le versement',
    succes: 'Versement reçu enregistré.',
  },
  remboursement: {
    titre: 'Enregistrer un remboursement',
    description: 'Argent rendu à la cliente par l’entreprise, hors application.',
    bouton: 'Enregistrer le remboursement',
    succes: 'Remboursement enregistré.',
  },
}

function ModaleVersement({
  sens,
  etat,
  modes,
  compteId,
  onFermer,
}: {
  sens: SensVersement
  etat: EtatVersements
  modes: ModeVersement[]
  compteId: string
  onFermer: () => void
}) {
  const action = useActionVersement(etat.commandeId)
  const { notifier } = useNotifications()
  const cleDe = useCleParSaisie()
  const propose = montantPropose(etat, sens)
  const [mode, setMode] = useState(
    () => modes.find((m) => m.code === 'especes')?.code ?? modes[0]?.code ?? '',
  )
  const [montant, setMontant] = useState(propose === null ? '' : String(propose))
  const [reference, setReference] = useState('')
  const [tente, setTente] = useState(false)
  const [erreurServeur, setErreurServeur] = useState<string | null>(null)
  const textes = TEXTES[sens]
  const choisi = modes.find((m) => m.code === mode)
  const referenceObligatoire = sens === 'encaissement' && (choisi?.exigeReference ?? false)
  const erreurs = verifierVersement({ sens, montant, mode, reference }, etat, modes, formaterFcfa)
  const { min, max } = bornesVersement(etat, sens)

  function valider() {
    setTente(true)
    setErreurServeur(null)
    const valeur = lireMontant(montant)
    if (Object.keys(erreurs).length > 0 || valeur === null || action.isPending) return
    const ref = reference.trim()
    action.mutate(
      {
        type: 'enregistrer',
        compteId,
        sens,
        montant: valeur,
        mode,
        reference: ref || undefined,
        cle: cleDe([sens, mode, valeur, ref].join('|')),
      },
      {
        onSuccess: (resultat) => {
          const enAttente =
            typeof resultat === 'object' &&
            resultat !== null &&
            'statut' in resultat &&
            resultat.statut === 'en_attente'
          notifier(
            enAttente
              ? `${textes.succes} Mise en attente jusqu'au retour du réseau.`
              : textes.succes,
            'succes',
          )
          onFermer()
        },
        onError: (e) => {
          setErreurServeur(versErreurApp(e).message)
        },
      },
    )
  }

  return (
    <Modale
      ouverte
      onFermer={onFermer}
      titre={textes.titre}
      description={textes.description}
      pied={
        <>
          <Bouton variante="fantome" onClick={onFermer}>
            Fermer
          </Bouton>
          <Bouton
            variante={sens === 'remboursement' ? 'danger' : 'principal'}
            enCours={action.isPending}
            onClick={valider}
          >
            {textes.bouton}
          </Bouton>
        </>
      }
    >
      <div className="flex flex-col gap-5">
        <p className="chiffres rounded-[12px] bg-carte-2 px-4 py-3 text-sm">
          {sens === 'encaissement' ? (
            <>
              Reste à recevoir : <strong>{formaterFcfa(etat.solde)}</strong>
            </>
          ) : (
            <>
              À rendre : <strong>{formaterFcfa(etat.tropPercu)}</strong> · argent reçu :{' '}
              {formaterFcfa(etat.recu)}
            </>
          )}
        </p>
        <Champ libelle="Mode" obligatoire erreur={tente ? erreurs.mode : undefined}>
          {(a) => (
            <Selection
              {...a}
              value={mode}
              onChange={(e) => {
                setMode(e.target.value)
              }}
            >
              {modes.map((m) => (
                <option key={m.code} value={m.code}>
                  {m.libelle}
                </option>
              ))}
            </Selection>
          )}
        </Champ>
        <Champ
          libelle={sens === 'encaissement' ? 'Montant reçu (FCFA)' : 'Montant rendu (FCFA)'}
          obligatoire
          erreur={tente || lireMontant(montant) !== null ? erreurs.montant : undefined}
          aide={
            max >= min
              ? min === max
                ? `Exactement ${formaterFcfa(max)}.`
                : `De ${formaterFcfa(min)} à ${formaterFcfa(max)}.`
              : undefined
          }
        >
          {(a) => (
            <Saisie
              {...a}
              inputMode="numeric"
              autoComplete="off"
              value={montant}
              onChange={(e) => {
                setMontant(e.target.value)
              }}
            />
          )}
        </Champ>
        <Champ
          libelle="Référence de la transaction"
          obligatoire={referenceObligatoire}
          erreur={tente ? erreurs.reference : undefined}
          aide={
            referenceObligatoire
              ? 'Numéro reçu par SMS. Une même référence ne peut servir qu’une fois.'
              : 'Facultative.'
          }
        >
          {(a) => (
            <Saisie
              {...a}
              autoComplete="off"
              maxLength={80}
              value={reference}
              onChange={(e) => {
                setReference(e.target.value)
              }}
            />
          )}
        </Champ>
        {erreurServeur && <Alerte ton="danger" titre={erreurServeur} />}
      </div>
    </Modale>
  )
}

function ModaleAnnulationVersement({
  versement,
  commandeId,
  onFermer,
}: {
  versement: Versement
  commandeId: string
  onFermer: () => void
}) {
  const action = useActionVersement(commandeId)
  const { notifier } = useNotifications()
  const [cle] = useState(() => crypto.randomUUID())
  const [motif, setMotif] = useState('')
  const [erreur, setErreur] = useState<string | null>(null)
  const nature = versement.sens === 'encaissement' ? 'versement' : 'remboursement'
  return (
    <Modale
      ouverte
      onFermer={onFermer}
      titre={`Annuler ce ${nature} ?`}
      description={`${formaterFcfa(versement.montant)} · ${versement.modeLibelle}. Pour une erreur de saisie : la ligne reste visible, barrée, avec le motif.`}
      pied={
        <>
          <Bouton variante="fantome" onClick={onFermer}>
            Garder
          </Bouton>
          <Bouton
            variante="danger"
            enCours={action.isPending}
            disabled={motif.trim().length < 3}
            onClick={() => {
              setErreur(null)
              action.mutate(
                { type: 'annuler', id: versement.id, motif: motif.trim(), cle },
                {
                  onSuccess: () => {
                    notifier(
                      `${nature === 'versement' ? 'Versement' : 'Remboursement'} annulé.`,
                      'succes',
                    )
                    onFermer()
                  },
                  onError: (e) => {
                    setErreur(versErreurApp(e).message)
                  },
                },
              )
            }}
          >
            Annuler le {nature}
          </Bouton>
        </>
      }
    >
      <div className="flex flex-col gap-5">
        <Champ libelle="Motif" obligatoire aide="Visible dans la liste des versements.">
          {(a) => (
            <ZoneTexte
              {...a}
              value={motif}
              onChange={(e) => {
                setMotif(e.target.value)
              }}
              placeholder="Ex. : montant mal saisi, enregistré sur la mauvaise commande"
            />
          )}
        </Champ>
        {erreur && <Alerte ton="danger" titre={erreur} />}
      </div>
    </Modale>
  )
}

function LigneVersement({
  v,
  peutAnnuler,
  onAnnuler,
}: {
  v: Versement
  peutAnnuler: boolean
  onAnnuler: () => void
}) {
  const recu = v.sens === 'encaissement'
  return (
    <li className="flex items-start gap-3 py-3">
      <span
        aria-hidden="true"
        className={cx(
          'mt-0.5 grid size-8 shrink-0 place-items-center rounded-full [&_svg]:size-4',
          recu ? 'bg-succes/12 text-succes' : 'bg-danger/12 text-danger',
          v.annule && 'opacity-50',
        )}
      >
        {recu ? <ArrowDownLeft /> : <ArrowUpRight />}
      </span>
      <div className="min-w-0 flex-1">
        <p
          className={cx('flex flex-wrap items-center gap-x-2 text-sm', v.annule && 'text-encre-3')}
        >
          <span className="font-semibold">{recu ? 'Versement reçu' : 'Remboursement'}</span>
          <span className={cx('chiffres', v.annule && 'line-through')}>
            {recu ? '' : '− '}
            {formaterFcfa(v.montant)}
          </span>
          {v.annule && <Badge ton="neutre">Annulé</Badge>}
        </p>
        <p className="chiffres mt-0.5 text-[13px] break-words text-encre-3">
          {v.modeLibelle}
          {v.reference && ` · Réf. ${v.reference}`} · {formaterDateHeure(v.recuLe)}
          {v.auteur && ` · ${v.auteur}`}
        </p>
        {v.annule && v.motifAnnulation && (
          <p className="mt-0.5 text-[13px] text-encre-2">Motif : {v.motifAnnulation}</p>
        )}
      </div>
      {peutAnnuler && !v.annule && (
        <Bouton taille="petit" variante="fantome" icone={<Undo2 />} onClick={onAnnuler}>
          Annuler
        </Bouton>
      )}
    </li>
  )
}

/**
 * Versements d'une commande en ligne : dû, reçu, reste, trop-perçu et historique.
 * Les boutons proposés dépendent des droits vérifiés par la base (peut_encaisser…).
 */
export function PanneauVersements({
  commandeId,
  compteId = '',
}: {
  commandeId: string
  compteId?: string
}) {
  const etat = useVersements(commandeId)
  const modes = useModesActifs()
  const [modale, setModale] = useState<SensVersement | null>(null)
  const [aAnnuler, setAAnnuler] = useState<Versement | null>(null)

  const sousTitre = 'Argent reçu hors application, enregistré par l’équipe'
  if (etat.isPending) {
    return (
      <Panneau titre="Versements" sousTitre={sousTitre}>
        <p className="text-sm text-encre-3">Chargement des versements…</p>
      </Panneau>
    )
  }
  if (etat.isError) {
    return (
      <Panneau titre="Versements" sousTitre={sousTitre}>
        <Alerte
          ton="danger"
          titre={versErreurApp(etat.error).message}
          actions={
            <Bouton taille="petit" variante="secondaire" onClick={() => void etat.refetch()}>
              Réessayer
            </Bouton>
          }
        />
      </Panneau>
    )
  }
  const e = etat.data
  const modesPrets = modes.data && modes.data.length > 0

  return (
    <Panneau titre="Versements" sousTitre={sousTitre}>
      <dl className="grid gap-2 text-sm sm:grid-cols-3 sm:gap-3">
        {(
          [
            ['Montant dû', e.du, false],
            ['Reçu', e.recu, false],
            ['Reste à recevoir', e.solde, e.solde > 0],
          ] as const
        ).map(([libelle, montant, enAttente]) => (
          <div
            key={libelle}
            className={cx(
              'flex items-baseline justify-between gap-3 rounded-[12px] px-3 py-2.5 sm:block',
              enAttente ? 'bg-alerte/12' : 'bg-carte-2',
            )}
          >
            <dt className="text-[13px] text-encre-3">{libelle}</dt>
            <dd className="chiffres font-semibold sm:mt-0.5">{formaterFcfa(montant)}</dd>
          </div>
        ))}
      </dl>
      {(e.retourne > 0 || e.statut === 'annulee') && (
        <p className="chiffres mt-2 text-[13px] text-encre-3">
          {e.statut === 'annulee'
            ? `Commande annulée : plus rien n’est dû (total d’origine ${formaterFcfa(e.total)}).`
            : `Total ${formaterFcfa(e.total)} − articles retournés ${formaterFcfa(e.retourne)}.`}
        </p>
      )}

      {e.tropPercu > 0 && (
        <Alerte
          ton="danger"
          className="mt-4"
          titre={`Trop-perçu à rembourser : ${formaterFcfa(e.tropPercu)}`}
        >
          {e.statut === 'annulee'
            ? 'La commande a été annulée après réception d’argent.'
            : 'Des articles ont été retournés après réception d’argent.'}{' '}
          {e.peutRembourser
            ? 'Rendez cette somme à la cliente, puis enregistrez le remboursement.'
            : 'Seules la propriétaire et l’administration peuvent enregistrer le remboursement.'}
        </Alerte>
      )}

      {e.versements.length > 0 ? (
        <ul className="mt-3 divide-y divide-filet">
          {e.versements.map((v) => (
            <LigneVersement
              key={v.id}
              v={v}
              peutAnnuler={e.peutAnnuler}
              onAnnuler={() => {
                setAAnnuler(v)
              }}
            />
          ))}
        </ul>
      ) : (
        <p className="mt-4 text-sm text-encre-3">Aucun versement enregistré.</p>
      )}

      {(e.peutEncaisser || e.peutRembourser) && (
        <div className="mt-4 flex flex-wrap gap-2">
          {e.peutEncaisser && (
            <Bouton
              taille="petit"
              icone={<ArrowDownLeft />}
              disabled={!modesPrets}
              onClick={() => {
                setModale('encaissement')
              }}
            >
              Enregistrer un versement reçu
            </Bouton>
          )}
          {e.peutRembourser && (
            <Bouton
              taille="petit"
              variante={e.tropPercu > 0 ? 'danger' : 'secondaire'}
              icone={<ArrowUpRight />}
              disabled={!modesPrets}
              onClick={() => {
                setModale('remboursement')
              }}
            >
              Enregistrer un remboursement
            </Bouton>
          )}
        </div>
      )}
      {modes.isError && (
        <p className="mt-2 text-[13px] text-danger">
          Modes de paiement indisponibles : {versErreurApp(modes.error).message}
        </p>
      )}

      {modale && modes.data && (
        <ModaleVersement
          sens={modale}
          etat={e}
          modes={modes.data}
          compteId={compteId}
          onFermer={() => {
            setModale(null)
          }}
        />
      )}
      {aAnnuler && (
        <ModaleAnnulationVersement
          versement={aAnnuler}
          commandeId={commandeId}
          onFermer={() => {
            setAAnnuler(null)
          }}
        />
      )}
    </Panneau>
  )
}
