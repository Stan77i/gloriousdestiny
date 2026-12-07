import { useState } from 'react'
import { useNotifications } from '@/components/feedback/notifications/useNotifications'
import { Alerte } from '@/components/ui/Alerte'
import { Bouton } from '@/components/ui/Bouton'
import { Champ, Saisie } from '@/components/ui/Champs'
import { Modale } from '@/components/ui/Modale'
import { REGLES_PROGRAMMATION, verifierDateEnvoi, type Campagne } from '@/domain/marketing'
import { decalerJour, formaterDateHeure, instantSalon, jourSalon } from '@/lib/format/date'
import { messageErreurMarketing } from '@/services/marketing.service'
import { useProgrammerCampagne } from './requetes'

const R = REGLES_PROGRAMMATION

/** Choix du moment d'envoi, à l'heure du salon. La base revérifie tout, espacement compris. */
export function ModaleProgrammation({
  campagne,
  envoiActif,
  onFermer,
}: {
  campagne: Campagne
  envoiActif: boolean
  onFermer: () => void
}) {
  const { notifier } = useNotifications()
  const programmer = useProgrammerCampagne()
  const aujourdhui = jourSalon(new Date())
  const [jour, setJour] = useState(decalerJour(aujourdhui, 1))
  const [heure, setHeure] = useState('10:00')
  const [erreur, setErreur] = useState<string | null>(null)

  function valider() {
    const instant = new Date(instantSalon(jour, heure))
    const refus = verifierDateEnvoi(instant)
    if (refus) {
      setErreur(refus)
      return
    }
    setErreur(null)
    programmer.mutate(
      { id: campagne.id, envoi: instant },
      {
        onSuccess: () => {
          notifier(
            `Campagne programmée pour le ${formaterDateHeure(instant.toISOString())}.`,
            'succes',
          )
          onFermer()
        },
      },
    )
  }

  const message = erreur ?? (programmer.isError ? messageErreurMarketing(programmer.error) : null)
  return (
    <Modale
      ouverte
      onFermer={onFermer}
      titre="Programmer l’envoi"
      description={`« ${campagne.nom} » : heure du salon (Douala). Envoi entre ${String(R.heureDebut)} h et ${String(R.heureFin)} h, au plus ${String(R.horizonJours)} jours à l’avance, ${String(R.espacementHeures)} h au moins entre deux campagnes de la même audience.`}
      pied={
        <>
          <Bouton variante="fantome" onClick={onFermer}>
            Garder en brouillon
          </Bouton>
          <Bouton variante="or" enCours={programmer.isPending} onClick={valider}>
            Programmer
          </Bouton>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        {message && <Alerte ton="danger" titre={message} />}
        {!envoiActif && (
          <Alerte ton="alerte" titre="L’envoi Push n’est pas encore activé">
            La campagne restera programmée sans partir tant que la fonction serveur n’est pas en
            service. Vous pourrez la remettre en brouillon ou l’annuler.
          </Alerte>
        )}
        <div className="grid gap-4 sm:grid-cols-2">
          <Champ libelle="Jour" obligatoire>
            {(a) => (
              <Saisie
                {...a}
                type="date"
                value={jour}
                min={aujourdhui}
                max={decalerJour(aujourdhui, R.horizonJours)}
                onChange={(e) => {
                  setJour(e.target.value)
                }}
              />
            )}
          </Champ>
          <Champ libelle="Heure" obligatoire>
            {(a) => (
              <Saisie
                {...a}
                type="time"
                step={300}
                value={heure}
                min={`${String(R.heureDebut).padStart(2, '0')}:00`}
                max={`${String(R.heureFin - 1)}:55`}
                onChange={(e) => {
                  setHeure(e.target.value)
                }}
              />
            )}
          </Champ>
        </div>
      </div>
    </Modale>
  )
}
