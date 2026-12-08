import { useState, type SyntheticEvent } from 'react'
import { ReceiptText } from 'lucide-react'
import { Bouton } from '@/components/ui/Bouton'
import { EtatErreur, EtatVide } from '@/components/ui/Etats'
import { Panneau } from '@/components/ui/Panneau'
import { useAuth } from '@/features/auth/useAuth'
import { enregistrerDepense } from '@/services/depenses.service'
import { useDepenseReferentiels } from '@/features/depenses/requetes'
import { useTitreDocument } from '@/hooks/useTitreDocument'

const CLASSE_CHAMP =
  'min-h-12 w-full rounded-champ border border-filet-champ bg-carte px-4 text-[15px] text-encre focus:border-encre focus:outline-none focus:ring-4 focus:ring-or/25'

function aujourdHui(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Douala' }).format(new Date())
}

export function PageAdminDepenses() {
  useTitreDocument('Dépenses')
  const auth = useAuth()
  const referentiels = useDepenseReferentiels()
  const [montant, setMontant] = useState('')
  const [categorie, setCategorie] = useState('')
  const [date, setDate] = useState(aujourdHui)
  const [mode, setMode] = useState('')
  const [description, setDescription] = useState('')
  const [erreur, setErreur] = useState<string | null>(null)
  const [confirmation, setConfirmation] = useState<string | null>(null)
  const [envoi, setEnvoi] = useState(false)

  const categories = referentiels.categories.data ?? []
  const modes = referentiels.modes.data ?? []
  const pret = Boolean(montant && Number(montant) > 0 && categorie && date && mode)
  const compteId = auth.statut === 'connecte' ? auth.session.user.id : null
  const libelleMode = modes.find((m) => m.code === mode)?.libelle ?? mode

  async function soumettre(event: SyntheticEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!compteId || !pret) return
    setErreur(null)
    setConfirmation(null)
    setEnvoi(true)
    try {
      const resultat = await enregistrerDepense({
        compteId,
        montantFcfa: Number(montant),
        categorie,
        dateDepense: date,
        mode,
        description,
      })
      setConfirmation(
        resultat.statut === 'en_attente'
          ? 'Dépense conservée sur cet appareil. Elle sera envoyée dès le retour du réseau.'
          : 'Dépense enregistrée. Elle est maintenant prise en compte par le serveur.',
      )
      setMontant('')
      setDescription('')
    } catch (cause) {
      setErreur(cause instanceof Error ? cause.message : 'Impossible d’enregistrer la dépense.')
    } finally {
      setEnvoi(false)
    }
  }

  if (referentiels.error)
    return (
      <EtatErreur
        message="Les catégories et modes de paiement ne sont pas accessibles."
        onReessayer={() => void referentiels.refetch()}
      />
    )
  if (referentiels.isLoading)
    return <div className="p-6 text-encre-3">Chargement des catégories…</div>
  if (categories.length === 0 || modes.length === 0) {
    return (
      <EtatVide titre="Référentiels incomplets">
        Aucune catégorie ou aucun mode de paiement actif n’est disponible.
      </EtatVide>
    )
  }

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6 p-4 sm:p-6">
      <header>
        <p className="text-sm font-medium tracking-[0.18em] text-or-texte uppercase">Finances</p>
        <h1 className="mt-2 text-2xl font-semibold text-encre">Ajouter une dépense</h1>
        <p className="mt-2 max-w-xl text-sm leading-relaxed text-encre-3">
          Enregistrez une dépense réelle de l’activité. Les achats de marchandises restent des
          réceptions de stock.
        </p>
      </header>
      <Panneau
        titre="Nouvelle dépense"
        sousTitre="Les champs marqués d’un astérisque sont obligatoires."
      >
        <form
          className="grid gap-5"
          onSubmit={(event) => {
            void soumettre(event)
          }}
        >
          <label className="grid gap-2 text-sm font-medium text-encre">
            Montant (FCFA) *
            <input
              className={CLASSE_CHAMP}
              inputMode="numeric"
              min="1"
              step="1"
              required
              type="number"
              value={montant}
              onChange={(e) => {
                setMontant(e.target.value)
              }}
            />
          </label>
          <div className="grid gap-5 sm:grid-cols-2">
            <label className="grid gap-2 text-sm font-medium text-encre">
              Catégorie *
              <select
                className={CLASSE_CHAMP}
                required
                value={categorie}
                onChange={(e) => {
                  setCategorie(e.target.value)
                }}
              >
                <option value="">Choisir une catégorie</option>
                {categories.map((item) => (
                  <option key={item.code} value={item.code}>
                    {item.libelle}
                  </option>
                ))}
              </select>
            </label>
            <label className="grid gap-2 text-sm font-medium text-encre">
              Date *
              <input
                className={CLASSE_CHAMP}
                required
                type="date"
                value={date}
                onChange={(e) => {
                  setDate(e.target.value)
                }}
              />
            </label>
          </div>
          <label className="grid gap-2 text-sm font-medium text-encre">
            Mode de paiement *
            <select
              className={CLASSE_CHAMP}
              required
              value={mode}
              onChange={(e) => {
                setMode(e.target.value)
              }}
            >
              <option value="">Choisir un mode</option>
              {modes.map((item) => (
                <option key={item.code} value={item.code}>
                  {item.libelle}
                </option>
              ))}
            </select>
          </label>
          <label className="grid gap-2 text-sm font-medium text-encre">
            Description <span className="font-normal text-encre-3">(facultative)</span>
            <textarea
              className={`${CLASSE_CHAMP} min-h-24 resize-y`}
              maxLength={300}
              value={description}
              onChange={(e) => {
                setDescription(e.target.value)
              }}
            />
          </label>
          {erreur && (
            <p
              role="alert"
              className="rounded-xl border border-danger/30 bg-danger/10 p-3 text-sm text-danger"
            >
              {erreur}
            </p>
          )}
          {confirmation && (
            <p
              role="status"
              className="rounded-xl border border-succes/30 bg-succes/10 p-3 text-sm text-succes"
            >
              {confirmation}
            </p>
          )}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-filet pt-4">
            <p className="text-xs text-encre-3">Mode sélectionné : {libelleMode || '—'}</p>
            <Bouton disabled={!pret || envoi} type="submit">
              {envoi ? 'Enregistrement…' : 'Enregistrer la dépense'}
            </Bouton>
          </div>
        </form>
      </Panneau>
      <p className="flex items-center gap-2 text-xs text-encre-3">
        <ReceiptText className="size-4" /> Une annulation future devra rester motivée et tracée ;
        aucune dépense n’est supprimée.
      </p>
    </div>
  )
}
