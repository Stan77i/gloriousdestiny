import { useState } from 'react'
import { BellOff, CalendarClock, Eye, Megaphone, Pencil, Plus, Undo2, X } from 'lucide-react'
import { useNotifications } from '@/components/feedback/notifications/useNotifications'
import { Alerte } from '@/components/ui/Alerte'
import { Badge, type TonBadge } from '@/components/ui/Badge'
import { Bouton, BoutonIcone } from '@/components/ui/Bouton'
import { EtatChargement, EtatErreur, EtatVide } from '@/components/ui/Etats'
import { Modale } from '@/components/ui/Modale'
import { NavPilules } from '@/components/ui/Navigation'
import { Tableau, type Colonne } from '@/components/ui/Tableau'
import {
  bilanCampagne,
  destinataires,
  gestesCampagne,
  LIBELLE_AUDIENCE,
  LIBELLE_CATEGORIE,
  LIBELLE_STATUT_CAMPAGNE,
  libelleRoles,
  STATUTS_CAMPAGNE,
  type Campagne,
  type StatutCampagne,
} from '@/domain/marketing'
import { LIBELLES_ROLES } from '@/domain/roles'
import { ApercuNotification } from '@/features/marketing/ApercuNotification'
import { FormulaireCampagne } from '@/features/marketing/FormulaireCampagne'
import { ModaleProgrammation } from '@/features/marketing/ModaleProgrammation'
import {
  useAnnulerCampagne,
  useCampagnes,
  useDeprogrammerCampagne,
  useEtatMoteur,
} from '@/features/marketing/requetes'
import { useTitreDocument } from '@/hooks/useTitreDocument'
import { formaterDate, formaterDateHeure } from '@/lib/format/date'
import { urlContenu } from '@/services/contenus.service'
import { estNonInstalle, messageErreurMarketing } from '@/services/marketing.service'

const TON_STATUT: Record<StatutCampagne, TonBadge> = {
  brouillon: 'neutre',
  programmee: 'info',
  envoyee: 'succes',
  annulee: 'alerte',
}

type Filtre = StatutCampagne | 'toutes'

function CelluleDestinataires({ c }: { c: Campagne }) {
  const d = destinataires(c)
  if (!d) return <span className="text-encre-3">—</span>
  return (
    <span className="flex flex-col sm:items-end">
      <span className="font-semibold tabular-nums">{d.valeur}</span>
      <span className="text-[12px] text-encre-3">
        {d.nature === 'figes' ? 'appareils visés à l’envoi' : 'consentants aujourd’hui'}
      </span>
    </span>
  )
}

/** Bandeau d'état de l'envoi : on dit clairement que rien ne part tant que le serveur manque. */
function BandeauEnvoi() {
  const etat = useEtatMoteur()
  if (etat.isPending) return null
  if (etat.isError) {
    if (estNonInstalle(etat.error))
      return (
        <Alerte ton="alerte" titre="Envoi Push non activé">
          Le module marketing n’est pas encore installé sur la base de données. Les campagnes ne
          peuvent pas encore être enregistrées, et aucune notification n’est envoyée.
        </Alerte>
      )
    return <Alerte ton="danger" titre={messageErreurMarketing(etat.error)} />
  }
  if (etat.data.actif && etat.data.envoi_actif)
    return (
      <Alerte ton="succes" titre="Envoi Push en service">
        {etat.data.dernier_passage_at &&
          `Dernier passage de la fonction serveur : ${formaterDateHeure(etat.data.dernier_passage_at)}.`}
      </Alerte>
    )
  return (
    <Alerte ton="alerte" titre="Envoi Push non activé">
      La fonction serveur d’envoi n’est pas en service : les campagnes peuvent être préparées et
      programmées, mais aucune notification ne part. Rien n’est simulé.
    </Alerte>
  )
}

function Fiche({ c, onFermer }: { c: Campagne; onFermer: () => void }) {
  const bilan = bilanCampagne(c)
  const d = destinataires(c)
  return (
    <Modale
      ouverte
      forme="tiroir"
      onFermer={onFermer}
      titre={c.nom}
      description={`${LIBELLE_STATUT_CAMPAGNE[c.statut]} · créée le ${formaterDate(c.created_at)}`}
    >
      <div className="flex flex-col gap-5 text-sm">
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2">
          <dt className="text-encre-3">Catégorie</dt>
          <dd>{LIBELLE_CATEGORIE[c.categorie]}</dd>
          <dt className="text-encre-3">Audience</dt>
          <dd>
            {LIBELLE_AUDIENCE[c.audience]}
            {c.audience === 'equipe' && ` (${libelleRoles(c.roles_cibles, LIBELLES_ROLES)})`}
          </dd>
          <dt className="text-encre-3">Page</dt>
          <dd className="break-all">{c.lien}</dd>
          {c.envoi_prevu_at && (
            <>
              <dt className="text-encre-3">Envoi prévu</dt>
              <dd>{formaterDateHeure(c.envoi_prevu_at)}</dd>
            </>
          )}
          {c.envoyee_at && (
            <>
              <dt className="text-encre-3">Envoi terminé</dt>
              <dd>{formaterDateHeure(c.envoyee_at)}</dd>
            </>
          )}
          <dt className="text-encre-3">Destinataires</dt>
          <dd>
            {d
              ? `${String(d.valeur)} ${d.nature === 'figes' ? 'appareils visés à l’envoi' : 'appareils consentants aujourd’hui'}`
              : '—'}
          </dd>
          <dt className="text-encre-3">Résultats</dt>
          <dd>{bilan ?? 'Aucun envoi pour le moment.'}</dd>
        </dl>
        <ApercuNotification
          titre={c.titre}
          message={c.message}
          image={c.image_fichier ? urlContenu(c.image_fichier) : null}
          destination={c.lien}
        />
      </div>
    </Modale>
  )
}

/** Campagnes marketing (owner, admin) : préparer, programmer, déprogrammer, annuler, consulter. */
export function PageAdminMarketing() {
  useTitreDocument('Marketing')
  const campagnes = useCampagnes()
  const etat = useEtatMoteur()
  const deprogrammer = useDeprogrammerCampagne()
  const annuler = useAnnulerCampagne()
  const { notifier } = useNotifications()
  const [filtre, setFiltre] = useState<Filtre>('toutes')
  const [edition, setEdition] = useState<Campagne | 'nouvelle' | null>(null)
  const [aProgrammer, setAProgrammer] = useState<Campagne | null>(null)
  const [aAnnuler, setAAnnuler] = useState<Campagne | null>(null)
  const [aVoir, setAVoir] = useState<Campagne | null>(null)

  const nonInstalle = campagnes.isError && estNonInstalle(campagnes.error)
  const toutes = campagnes.data ?? []
  const liste = toutes.filter((c) => filtre === 'toutes' || c.statut === filtre)
  const envoiActif = Boolean(etat.data?.actif && etat.data.envoi_actif)

  const colonnes: Colonne<Campagne>[] = [
    {
      id: 'campagne',
      entete: 'Campagne',
      cellule: (c) => (
        <span className="flex min-w-0 flex-col">
          <span className="font-semibold">{c.nom}</span>
          <span className="truncate text-[13px] text-encre-3">{c.titre}</span>
        </span>
      ),
    },
    {
      id: 'statut',
      entete: 'Statut',
      cellule: (c) => <Badge ton={TON_STATUT[c.statut]}>{LIBELLE_STATUT_CAMPAGNE[c.statut]}</Badge>,
    },
    {
      id: 'creee',
      entete: 'Créée le',
      secondaire: true,
      cellule: (c) => <span className="sm:whitespace-nowrap">{formaterDate(c.created_at)}</span>,
    },
    {
      id: 'envoi',
      entete: 'Envoi',
      cellule: (c) =>
        c.envoyee_at ? (
          formaterDateHeure(c.envoyee_at)
        ) : c.envoi_prevu_at ? (
          formaterDateHeure(c.envoi_prevu_at)
        ) : (
          <span className="text-encre-3">Non programmé</span>
        ),
    },
    {
      id: 'destinataires',
      entete: 'Destinataires',
      numerique: true,
      cellule: (c) => <CelluleDestinataires c={c} />,
    },
    {
      id: 'resultats',
      entete: 'Résultats',
      secondaire: true,
      cellule: (c) => <span className="text-[13px] text-encre-2">{bilanCampagne(c) ?? '—'}</span>,
    },
    {
      id: 'actions',
      entete: 'Actions',
      pleineLargeur: true,
      cellule: (c) => {
        const g = gestesCampagne(c)
        return (
          <span className="flex flex-wrap justify-end gap-2">
            {g.programmer && (
              <Bouton
                taille="petit"
                icone={<CalendarClock />}
                onClick={() => {
                  setAProgrammer(c)
                }}
              >
                Programmer
              </Bouton>
            )}
            {g.deprogrammer && (
              <Bouton
                taille="petit"
                variante="secondaire"
                icone={<Undo2 />}
                enCours={deprogrammer.isPending && deprogrammer.variables === c.id}
                onClick={() => {
                  deprogrammer.mutate(c.id, {
                    onSuccess: () => {
                      notifier('Campagne remise en brouillon.', 'succes')
                    },
                    onError: (e) => {
                      notifier(messageErreurMarketing(e), 'erreur')
                    },
                  })
                }}
              >
                Remettre en brouillon
              </Bouton>
            )}
            {g.modifier && (
              <BoutonIcone
                libelle={`Modifier ${c.nom}`}
                variante="secondaire"
                onClick={() => {
                  setEdition(c)
                }}
              >
                <Pencil />
              </BoutonIcone>
            )}
            <BoutonIcone
              libelle={`Voir ${c.nom}`}
              variante="secondaire"
              onClick={() => {
                setAVoir(c)
              }}
            >
              <Eye />
            </BoutonIcone>
            {g.annuler && (
              <BoutonIcone
                libelle={`Annuler ${c.nom}`}
                variante="fantome"
                onClick={() => {
                  setAAnnuler(c)
                }}
              >
                <X />
              </BoutonIcone>
            )}
          </span>
        )
      },
    },
  ]

  return (
    <section className="flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[28px] font-semibold">Marketing</h1>
          <p className="text-sm text-encre-3">
            Notifications aux personnes qui les ont acceptées. Aucun chiffre n’est estimé : seuls
            les appareils consentants sont comptés.
          </p>
        </div>
        <Bouton
          variante="or"
          icone={<Plus />}
          disabled={nonInstalle}
          onClick={() => {
            setEdition('nouvelle')
          }}
        >
          Nouvelle campagne
        </Bouton>
      </div>
      <BandeauEnvoi />
      <NavPilules
        libelle="Statut des campagnes"
        elements={[
          { id: 'toutes', libelle: 'Toutes' },
          ...STATUTS_CAMPAGNE.map((s) => ({ id: s, libelle: LIBELLE_STATUT_CAMPAGNE[s] })),
        ]}
        actif={filtre}
        onChoisir={(id) => {
          setFiltre(id as Filtre)
        }}
      />
      {nonInstalle ? (
        <div className="rounded-panneau bg-carte shadow-panneau">
          <EtatVide titre="Module marketing non installé" icone={<BellOff />}>
            La migration des campagnes n’est pas encore appliquée à la base de données. Rien n’est
            affiché tant qu’elle ne l’est pas.
          </EtatVide>
        </div>
      ) : campagnes.isError ? (
        <EtatErreur
          message={messageErreurMarketing(campagnes.error)}
          onReessayer={() => void campagnes.refetch()}
        />
      ) : campagnes.isPending ? (
        <EtatChargement libelle="Chargement des campagnes…" />
      ) : (
        <Tableau
          legende="Campagnes marketing"
          colonnes={colonnes}
          lignes={liste}
          cle={(c) => c.id}
          vide={
            <div className="rounded-panneau bg-carte shadow-panneau">
              <EtatVide titre="Aucune campagne" icone={<Megaphone />}>
                {filtre === 'toutes'
                  ? 'Préparez une première campagne : elle reste en brouillon jusqu’à sa programmation.'
                  : `Aucune campagne « ${LIBELLE_STATUT_CAMPAGNE[filtre]} ».`}
              </EtatVide>
            </div>
          }
        />
      )}
      {edition && (
        <FormulaireCampagne
          key={edition === 'nouvelle' ? 'nouvelle' : edition.id}
          initial={edition === 'nouvelle' ? null : edition}
          onFermer={() => {
            setEdition(null)
          }}
        />
      )}
      {aProgrammer && (
        <ModaleProgrammation
          campagne={aProgrammer}
          envoiActif={envoiActif}
          onFermer={() => {
            setAProgrammer(null)
          }}
        />
      )}
      {aVoir && (
        <Fiche
          c={aVoir}
          onFermer={() => {
            setAVoir(null)
          }}
        />
      )}
      <Modale
        ouverte={aAnnuler !== null}
        onFermer={() => {
          setAAnnuler(null)
        }}
        titre="Annuler cette campagne ?"
        description="Elle ne partira pas et reste dans l’historique, en lecture seule. Pour la retravailler, remettez-la plutôt en brouillon."
        pied={
          <>
            <Bouton
              variante="fantome"
              onClick={() => {
                setAAnnuler(null)
              }}
            >
              Garder
            </Bouton>
            <Bouton
              variante="danger"
              enCours={annuler.isPending}
              onClick={() => {
                if (!aAnnuler) return
                annuler.mutate(aAnnuler.id, {
                  onSuccess: () => {
                    notifier('Campagne annulée.', 'succes')
                    setAAnnuler(null)
                  },
                  onError: (e) => {
                    notifier(messageErreurMarketing(e), 'erreur')
                  },
                })
              }}
            >
              Annuler la campagne
            </Bouton>
          </>
        }
      >
        {aAnnuler && <p className="text-sm font-semibold">{aAnnuler.nom}</p>}
      </Modale>
    </section>
  )
}
