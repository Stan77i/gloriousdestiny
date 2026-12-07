import { useRef, useState } from 'react'
import { Ban, HandCoins, Undo2 } from 'lucide-react'
import { useNotifications } from '@/components/feedback/notifications/useNotifications'
import { Alerte } from '@/components/ui/Alerte'
import { Bouton } from '@/components/ui/Bouton'
import { ChampMontant } from '@/components/ui/ChampMontant'
import { CaseACocher, Champ, Saisie, Selection, ZoneTexte } from '@/components/ui/Champs'
import { Modale } from '@/components/ui/Modale'
import { SelecteurQuantite } from '@/components/ui/SelecteurQuantite'
import type { Role } from '@/domain/roles'
import { useModesActifs } from '@/features/commandes-admin/requetes'
import { cx } from '@/lib/cx'
import { versErreurApp } from '@/lib/errors/versErreurApp'
import { formaterDateHeure } from '@/lib/format/date'
import { formaterFcfa } from '@/lib/format/montant'
import type { ModeVersement } from '@/services/versements.service'
import type { PaiementVente, Vente } from '@/services/ventes.service'
import { droitsVente, lignesRetournables, messageCorrection } from './correctionsVente'
import { useCorrectionVente, type OperationVente } from './requetes'

/**
 * Envoi d'une correction : un seul envoi à la fois (verrou synchrone en plus du bouton
 * bloqué), et une clé d'idempotence par fenêtre ouverte. Après une coupure, le nouvel essai
 * reprend la même clé : la base rend l'opération déjà faite au lieu de la refaire.
 */
function useEnvoiCorrection(venteId: string) {
  const mutation = useCorrectionVente(venteId)
  const verrou = useRef(false)
  const [erreur, setErreur] = useState<string | null>(null)
  function envoyer(op: OperationVente, surSucces: (v: Vente) => void) {
    if (verrou.current) return
    verrou.current = true
    setErreur(null)
    mutation.mutate(op, {
      onSuccess: surSucces,
      onError: (e) => {
        setErreur(messageCorrection(versErreurApp(e)))
      },
      onSettled: () => {
        verrou.current = false
      },
    })
  }
  return { envoyer, enCours: mutation.isPending, erreur }
}

function cleNeuve(prefixe: string) {
  return `${prefixe}-${crypto.randomUUID()}`
}

function ChoixMode({
  libelle,
  modes,
  valeur,
  onChange,
  aide,
}: {
  libelle: string
  modes: ModeVersement[]
  valeur: string
  onChange: (mode: string) => void
  aide?: string
}) {
  return (
    <Champ libelle={libelle} obligatoire aide={aide}>
      {(a) => (
        <Selection
          {...a}
          value={valeur}
          onChange={(e) => {
            onChange(e.target.value)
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
  )
}

function modeParDefaut(modes: ModeVersement[] | undefined): string {
  return modes?.find((m) => m.code === 'especes')?.code ?? modes?.[0]?.code ?? ''
}

function Motif({
  valeur,
  onChange,
  exemple,
}: {
  valeur: string
  onChange: (v: string) => void
  exemple: string
}) {
  return (
    <Champ libelle="Motif" obligatoire aide="Gardé dans l’historique de la vente.">
      {(a) => (
        <ZoneTexte
          {...a}
          value={valeur}
          maxLength={300}
          placeholder={exemple}
          onChange={(e) => {
            onChange(e.target.value)
          }}
        />
      )}
    </Champ>
  )
}

// ---------------------------------------------------------------------------
// Encaisser le reste
// ---------------------------------------------------------------------------
function ModaleEncaisser({ vente, onFermer }: { vente: Vente; onFermer: () => void }) {
  const { notifier } = useNotifications()
  const modes = useModesActifs()
  const envoi = useEnvoiCorrection(vente.id)
  const [cle] = useState(() => cleNeuve('paiement'))
  const [mode, setMode] = useState<string | null>(null)
  const [montant, setMontant] = useState<number | null>(vente.reste)
  const [reference, setReference] = useState('')
  const [tente, setTente] = useState(false)
  const modeChoisi = mode ?? modeParDefaut(modes.data)
  const exige = modes.data?.find((m) => m.code === modeChoisi)?.exigeReference ?? false

  const erreurMontant =
    montant === null || montant <= 0
      ? 'Indiquez le montant reçu.'
      : montant > vente.reste
        ? `Au plus ${formaterFcfa(vente.reste)} : c’est le reste à payer.`
        : undefined
  const erreurReference =
    exige && reference.trim() === '' ? 'Référence obligatoire pour ce mode.' : undefined

  function valider() {
    setTente(true)
    if (erreurMontant || erreurReference || montant === null || !modeChoisi) return
    envoi.envoyer(
      {
        type: 'paiement',
        venteId: vente.id,
        montant,
        mode: modeChoisi,
        reference: reference.trim() || undefined,
        cle,
      },
      (v) => {
        notifier(
          v.reste > 0
            ? `Paiement enregistré. Reste à payer : ${formaterFcfa(v.reste)}.`
            : 'Paiement enregistré. La vente est soldée.',
          'succes',
        )
        onFermer()
      },
    )
  }

  return (
    <Modale
      ouverte
      onFermer={onFermer}
      titre="Encaisser le reste"
      description={`Vente ${vente.reference} · reste à payer : ${formaterFcfa(vente.reste)}.`}
      pied={
        <>
          <Bouton variante="fantome" onClick={onFermer}>
            Fermer
          </Bouton>
          <Bouton enCours={envoi.enCours} disabled={!modes.data} onClick={valider}>
            Enregistrer le paiement
          </Bouton>
        </>
      }
    >
      <div className="flex flex-col gap-5">
        {modes.isError ? (
          <Alerte ton="danger" titre="Modes de paiement indisponibles">
            Vérifiez la connexion, puis rouvrez cette fenêtre.
          </Alerte>
        ) : (
          <ChoixMode
            libelle="Mode"
            modes={modes.data ?? []}
            valeur={modeChoisi}
            onChange={setMode}
          />
        )}
        <ChampMontant
          libelle="Montant reçu"
          obligatoire
          valeur={montant}
          surChangement={setMontant}
          erreur={tente ? erreurMontant : undefined}
          aide="Un paiement à la fois : enregistrez-en un autre ensuite s’il en reste."
        />
        <Champ
          libelle="Référence de la transaction"
          obligatoire={exige}
          erreur={tente ? erreurReference : undefined}
          aide={exige ? 'Numéro reçu par SMS.' : 'Facultative.'}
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
        {envoi.erreur && <Alerte ton="danger" titre={envoi.erreur} />}
      </div>
    </Modale>
  )
}

// ---------------------------------------------------------------------------
// Annulation
// ---------------------------------------------------------------------------
function ModaleAnnuler({ vente, onFermer }: { vente: Vente; onFermer: () => void }) {
  const { notifier } = useNotifications()
  const modes = useModesActifs()
  const envoi = useEnvoiCorrection(vente.id)
  const [cle] = useState(() => cleNeuve('annulation'))
  const [motif, setMotif] = useState('')
  const [mode, setMode] = useState<string | null>(null)
  const aRendre = vente.encaisse > 0
  const modeChoisi = mode ?? modeParDefaut(modes.data)

  function valider() {
    if (motif.trim().length < 3) return
    envoi.envoyer(
      {
        type: 'annulation',
        id: vente.id,
        motif,
        cle,
        modeRemboursement: aRendre ? modeChoisi : undefined,
      },
      () => {
        notifier(
          aRendre
            ? `Vente annulée. ${formaterFcfa(vente.encaisse)} à rendre à la cliente.`
            : 'Vente annulée.',
          'succes',
        )
        onFermer()
      },
    )
  }

  return (
    <Modale
      ouverte
      onFermer={onFermer}
      titre="Annuler la vente ?"
      description={`Vente ${vente.reference}. Les articles reviennent en stock. La vente reste visible, marquée annulée.`}
      pied={
        <>
          <Bouton variante="fantome" onClick={onFermer}>
            Garder la vente
          </Bouton>
          <Bouton
            variante="danger"
            enCours={envoi.enCours}
            disabled={motif.trim().length < 3 || (aRendre && !modeChoisi)}
            onClick={valider}
          >
            Annuler la vente
          </Bouton>
        </>
      }
    >
      <div className="flex flex-col gap-5">
        <Motif
          valeur={motif}
          onChange={setMotif}
          exemple="Ex. : erreur de saisie, cliente a renoncé"
        />
        {aRendre && (
          <>
            <p className="chiffres rounded-[12px] bg-carte-2 px-4 py-3 text-sm">
              Argent reçu, à rendre à la cliente : <strong>{formaterFcfa(vente.encaisse)}</strong>
            </p>
            <ChoixMode
              libelle="Rendu en"
              modes={modes.data ?? []}
              valeur={modeChoisi}
              onChange={setMode}
            />
          </>
        )}
        {envoi.erreur && <Alerte ton="danger" titre={envoi.erreur} />}
      </div>
    </Modale>
  )
}

// ---------------------------------------------------------------------------
// Retour d'articles
// ---------------------------------------------------------------------------
type SaisieRetour = Record<string, { quantite: number; stock: boolean }>

function ModaleRetour({ vente, onFermer }: { vente: Vente; onFermer: () => void }) {
  const { notifier } = useNotifications()
  const modes = useModesActifs()
  const envoi = useEnvoiCorrection(vente.id)
  const [cle] = useState(() => cleNeuve('retour'))
  const [motif, setMotif] = useState('')
  const [mode, setMode] = useState<string | null>(null)
  const [saisie, setSaisie] = useState<SaisieRetour>({})
  const lignes = lignesRetournables(vente)
  const modeChoisi = mode ?? modeParDefaut(modes.data)
  const choisies = lignes
    .map((l) => ({ l, s: saisie[l.id] ?? { quantite: 0, stock: l.type === 'produit' } }))
    .filter(({ s }) => s.quantite > 0)
  const pret =
    choisies.length > 0 && motif.trim().length >= 3 && (vente.encaisse === 0 || modeChoisi !== '')

  function changer(
    id: string,
    valeur: Partial<{ quantite: number; stock: boolean }>,
    stockDefaut: boolean,
  ) {
    setSaisie((s) => ({
      ...s,
      [id]: { quantite: s[id]?.quantite ?? 0, stock: s[id]?.stock ?? stockDefaut, ...valeur },
    }))
  }

  function valider() {
    if (!pret) return
    envoi.envoyer(
      {
        type: 'retour',
        venteId: vente.id,
        motif,
        cle,
        modeRemboursement: vente.encaisse > 0 ? modeChoisi : undefined,
        lignes: choisies.map(({ l, s }) => ({
          ligneId: l.id,
          quantite: s.quantite,
          remisEnStock: l.type === 'produit' && s.stock,
        })),
      },
      (v) => {
        const rendu = vente.encaisse - v.encaisse
        notifier(
          rendu > 0
            ? `Retour enregistré. ${formaterFcfa(rendu)} à rendre à la cliente.`
            : 'Retour enregistré.',
          'succes',
        )
        onFermer()
      },
    )
  }

  return (
    <Modale
      ouverte
      onFermer={onFermer}
      forme="tiroir"
      titre="Retour d’articles"
      description={`Vente ${vente.reference}. Choisissez les quantités rapportées. La base calcule la valeur du retour et l’argent éventuel à rendre.`}
      pied={
        <>
          <Bouton variante="fantome" onClick={onFermer}>
            Fermer
          </Bouton>
          <Bouton enCours={envoi.enCours} disabled={!pret} onClick={valider}>
            Enregistrer le retour
          </Bouton>
        </>
      }
    >
      <div className="flex flex-col gap-5">
        <ul aria-label="Articles à retourner" className="flex flex-col gap-3">
          {lignes.map((l) => {
            const s = saisie[l.id] ?? { quantite: 0, stock: l.type === 'produit' }
            const restant = l.quantite - l.quantiteRetournee
            return (
              <li key={l.id} className="flex flex-col gap-2 rounded-[16px] bg-carte-2 p-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-medium break-words text-encre">{l.nom}</p>
                    <p className="chiffres text-[13px] text-encre-3">
                      {restant} sur {l.quantite} · {formaterFcfa(l.prixUnitaire)} l’unité
                    </p>
                  </div>
                  <SelecteurQuantite
                    libelle={`Quantité retournée : ${l.nom}`}
                    valeur={s.quantite}
                    min={0}
                    max={restant}
                    onChange={(q) => {
                      changer(l.id, { quantite: q }, l.type === 'produit')
                    }}
                  />
                </div>
                {l.type === 'produit' && s.quantite > 0 && (
                  <CaseACocher
                    libelle="Remettre en stock (article revendable)"
                    checked={s.stock}
                    onChange={(e) => {
                      changer(l.id, { stock: e.target.checked }, true)
                    }}
                  />
                )}
              </li>
            )
          })}
        </ul>
        <Motif
          valeur={motif}
          onChange={setMotif}
          exemple="Ex. : taille ne convient pas, produit abîmé"
        />
        {vente.encaisse > 0 && (
          <ChoixMode
            libelle="Argent rendu en"
            modes={modes.data ?? []}
            valeur={modeChoisi}
            onChange={setMode}
            aide="Utilisé seulement si le retour oblige à rendre de l’argent déjà reçu."
          />
        )}
        {envoi.erreur && <Alerte ton="danger" titre={envoi.erreur} />}
      </div>
    </Modale>
  )
}

// ---------------------------------------------------------------------------
// Paiement annulé (erreur de saisie)
// ---------------------------------------------------------------------------
function ModaleAnnulerPaiement({
  vente,
  paiement,
  onFermer,
}: {
  vente: Vente
  paiement: PaiementVente
  onFermer: () => void
}) {
  const { notifier } = useNotifications()
  const envoi = useEnvoiCorrection(vente.id)
  const [cle] = useState(() => cleNeuve('annul-paiement'))
  const [motif, setMotif] = useState('')
  return (
    <Modale
      ouverte
      onFermer={onFermer}
      titre="Annuler ce paiement ?"
      description={`${formaterFcfa(paiement.montant)} · ${paiement.modeLibelle}. Pour une erreur de saisie : la ligne reste visible, barrée, avec le motif.`}
      pied={
        <>
          <Bouton variante="fantome" onClick={onFermer}>
            Garder
          </Bouton>
          <Bouton
            variante="danger"
            enCours={envoi.enCours}
            disabled={motif.trim().length < 3}
            onClick={() => {
              envoi.envoyer(
                { type: 'annuler_paiement', paiementId: paiement.id, motif, cle },
                () => {
                  notifier('Paiement annulé.', 'succes')
                  onFermer()
                },
              )
            }}
          >
            Annuler le paiement
          </Bouton>
        </>
      }
    >
      <div className="flex flex-col gap-5">
        <Motif valeur={motif} onChange={setMotif} exemple="Ex. : montant mal saisi" />
        {envoi.erreur && <Alerte ton="danger" titre={envoi.erreur} />}
      </div>
    </Modale>
  )
}

// ---------------------------------------------------------------------------
// Panneau de gestion
// ---------------------------------------------------------------------------
type Fenetre =
  | { type: 'encaisser' }
  | { type: 'annuler' }
  | { type: 'retour' }
  | { type: 'paiement'; paiement: PaiementVente }

/**
 * Suivi d'une vente : encaisser le reste, retour, annulation, paiements. Chaque bouton n'apparaît
 * que si le rôle y a droit ; la base reste seule juge et renvoie la vente à jour.
 */
export function GestionVente({ vente, role }: { vente: Vente; role: Role | null }) {
  const droits = droitsVente(role, vente)
  const [fenetre, setFenetre] = useState<Fenetre | null>(null)
  const fermer = () => {
    setFenetre(null)
  }

  return (
    <div className="recu-actions flex flex-col gap-5">
      {vente.annulee && (
        <Alerte ton="danger" titre="Vente annulée">
          {vente.annuleeLe && `Le ${formaterDateHeure(vente.annuleeLe)}. `}
          {vente.motifAnnulation && `Motif : ${vente.motifAnnulation}`}
        </Alerte>
      )}

      {(droits.encaisser || droits.retourner || droits.annuler) && (
        <div className="flex flex-wrap gap-2">
          {droits.encaisser && (
            <Bouton
              icone={<HandCoins aria-hidden="true" />}
              onClick={() => {
                setFenetre({ type: 'encaisser' })
              }}
            >
              Encaisser le reste · {formaterFcfa(vente.reste)}
            </Bouton>
          )}
          {droits.retourner && (
            <Bouton
              variante="secondaire"
              icone={<Undo2 aria-hidden="true" />}
              onClick={() => {
                setFenetre({ type: 'retour' })
              }}
            >
              Retour d’articles
            </Bouton>
          )}
          {droits.annuler && (
            <Bouton
              variante="fantome"
              className="text-danger"
              icone={<Ban aria-hidden="true" />}
              onClick={() => {
                setFenetre({ type: 'annuler' })
              }}
            >
              Annuler la vente
            </Bouton>
          )}
        </div>
      )}
      {droits.correctionReservee && (
        <p className="text-[13px] text-encre-3">
          Après le jour de la vente, seule la propriétaire peut l’annuler ou enregistrer un retour.
        </p>
      )}

      {vente.paiements.length > 0 && (
        <section aria-labelledby="titre-paiements" className="flex flex-col gap-2">
          <h2 id="titre-paiements" className="text-[17px] font-semibold">
            Paiements
          </h2>
          <ul className="flex flex-col gap-2">
            {vente.paiements.map((p) => (
              <li
                key={p.id}
                className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-[16px] bg-carte-2 px-4 py-2"
              >
                <div className={cx('min-w-0 text-[14px]', p.annule && 'text-encre-3')}>
                  <p className={cx('chiffres', p.annule && 'line-through')}>
                    {p.sens === 'encaissement' ? 'Reçu' : 'Rendu'} · {formaterFcfa(p.montant)} ·{' '}
                    {p.modeLibelle}
                    {p.reference ? ` · ${p.reference}` : ''}
                  </p>
                  <p className="text-[12px] text-encre-3">
                    {formaterDateHeure(p.recuLe)}
                    {p.annule && ` · annulé${p.motifAnnulation ? ` : ${p.motifAnnulation}` : ''}`}
                  </p>
                </div>
                {droits.annulerPaiement && !p.annule && (
                  <Bouton
                    variante="fantome"
                    aria-label={`Annuler le paiement de ${formaterFcfa(p.montant)} (${p.modeLibelle})`}
                    onClick={() => {
                      setFenetre({ type: 'paiement', paiement: p })
                    }}
                  >
                    Annuler
                  </Bouton>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      {fenetre?.type === 'encaisser' && <ModaleEncaisser vente={vente} onFermer={fermer} />}
      {fenetre?.type === 'annuler' && <ModaleAnnuler vente={vente} onFermer={fermer} />}
      {fenetre?.type === 'retour' && <ModaleRetour vente={vente} onFermer={fermer} />}
      {fenetre?.type === 'paiement' && (
        <ModaleAnnulerPaiement vente={vente} paiement={fenetre.paiement} onFermer={fermer} />
      )}
    </div>
  )
}
