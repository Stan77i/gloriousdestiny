import { useEffect, useState } from 'react'
import { BellOff, BellRing } from 'lucide-react'
import { Alerte } from '@/components/ui/Alerte'
import { Bouton } from '@/components/ui/Bouton'
import { CATEGORIES_MARKETING, type CategorieMarketing } from '@/domain/marketing'
import { useAuth } from '@/features/auth/useAuth'
import { messageErreurMarketing } from '@/services/marketing.service'
import { EVENEMENT_PUSH } from './ecoute'
import { activer, desactiver, lireEtat, type Cible, type EtatPush } from './push'

/**
 * Notifications sur cet appareil : l'activation marketing est globale et les sujets sont activés
 * par défaut. Un refus du navigateur est respecté et la désactivation reste disponible ensuite.
 */
export function PanneauPush({ cible, userId }: { cible: Cible; userId?: string }) {
  const [etat, setEtat] = useState<EtatPush | null>(null)
  const choix: CategorieMarketing[] = cible === 'public' ? [...CATEGORIES_MARKETING] : []
  const [erreur, setErreur] = useState<string | null>(null)
  const [enCours, setEnCours] = useState(false)

  useEffect(() => {
    let vivant = true
    const relire = () => {
      lireEtat(cible, userId)
        .then((e) => {
          if (!vivant) return
          setEtat(e)
        })
        .catch((e: unknown) => {
          if (!vivant) return
          setErreur(messageErreurMarketing(e))
          setEtat({ etat: 'indisponible' })
        })
    }
    relire()
    window.addEventListener(EVENEMENT_PUSH, relire)
    return () => {
      vivant = false
      window.removeEventListener(EVENEMENT_PUSH, relire)
    }
  }, [cible, userId])

  function geste(action: () => Promise<EtatPush>) {
    setErreur(null)
    setEnCours(true)
    action()
      .then((e) => {
        setEtat(e)
      })
      .catch((e: unknown) => {
        setErreur(messageErreurMarketing(e))
      })
      .finally(() => {
        setEnCours(false)
      })
  }

  const titre = cible === 'public' ? 'Notifications sur ce téléphone' : 'Alertes sur cet appareil'
  const intro =
    cible === 'public'
      ? 'Recevez les messages de Glorious Destiny même quand l’application est fermée. Toutes les actualités, nouveautés, offres et conseils sont inclus. Vous pouvez arrêter à tout moment, ici même.'
      : 'Recevez les alertes de l’équipe et les messages de la direction même quand l’application est fermée.'

  let corps
  if (etat === null) {
    corps = <p className="text-[13px] text-encre-3">Vérification de cet appareil…</p>
  } else if (etat.etat === 'iphone-a-installer') {
    corps = (
      <Alerte ton="info" titre="Sur iPhone, installez d’abord l’application">
        Les notifications n’arrivent que dans l’application installée : dans Safari, touchez
        Partager puis « Sur l’écran d’accueil », et ouvrez Glorious Destiny depuis son icône (iOS
        16.4 ou plus récent).
      </Alerte>
    )
  } else if (etat.etat === 'non-supporte') {
    corps = (
      <p className="text-[13px] leading-relaxed text-encre-3">
        Ce navigateur ne permet pas de recevoir des notifications. Essayez Chrome, Edge, Firefox ou
        Safari à jour.
      </p>
    )
  } else if (etat.etat === 'indisponible') {
    corps = (
      <p className="text-[13px] leading-relaxed text-encre-3">
        Les notifications ne sont pas disponibles dans cette fenêtre (navigation privée ou version
        de démonstration).
      </p>
    )
  } else if (etat.etat === 'non-configure') {
    corps = (
      <p className="text-[13px] leading-relaxed text-encre-3">
        Les notifications ne sont pas encore ouvertes. Elles seront proposées ici dès leur mise en
        service.
      </p>
    )
  } else if (etat.etat === 'refuse') {
    corps = (
      <Alerte ton="alerte" titre="Notifications bloquées pour ce site">
        Vous les avez refusées dans le navigateur. Pour changer d’avis : réglages du site (cadenas à
        côté de l’adresse), ou Réglages du téléphone, puis Notifications.
      </Alerte>
    )
  } else if (etat.etat === 'actif') {
    const cle = etat.cle
    corps = (
      <div className="flex flex-col gap-3">
        <p className="flex items-center gap-2 text-[14px] font-semibold text-succes [&_svg]:size-4">
          <BellRing aria-hidden="true" />
          Activées sur cet appareil
        </p>
        <div className="flex flex-wrap gap-2">
          <Bouton
            taille="petit"
            variante="secondaire"
            icone={<BellOff />}
            enCours={enCours}
            onClick={() => {
              geste(() => desactiver(cible, cle, userId))
            }}
          >
            Désactiver les notifications
          </Bouton>
        </div>
      </div>
    )
  } else {
    const cle = etat.cle
    corps = (
      <div className="flex flex-col gap-3">
        {etat.expire && (
          <Alerte ton="info" titre="Notifications non activées sur ce téléphone">
            Appuyez sur « Activer les notifications » pour les réactiver.
          </Alerte>
        )}
        <p className="text-[14px] leading-relaxed text-encre-2">{intro}</p>
        <div className="flex flex-wrap gap-2">
          <Bouton
            taille="petit"
            variante="or"
            icone={<BellRing />}
            enCours={enCours}
            onClick={() => {
              geste(() => activer(cible, cle, choix, userId))
            }}
          >
            Activer les notifications
          </Bouton>
        </div>
        <p className="text-[12px] leading-relaxed text-encre-3">
          Votre téléphone vous demandera ensuite votre accord. Aucune donnée personnelle n’est
          enregistrée : seulement l’adresse technique de cet appareil
          {cible === 'public' ? ' et vos préférences marketing.' : ', liée à votre compte.'}
        </p>
      </div>
    )
  }

  return (
    <section className="flex flex-col gap-3" aria-label={titre}>
      <h3 className="text-[15px] font-semibold text-encre">{titre}</h3>
      {erreur && <Alerte ton="danger" titre={erreur} />}
      {corps}
    </section>
  )
}

/** Équipe : abonnement rattaché au compte connecté. */
export function PanneauPushEquipe() {
  const auth = useAuth()
  if (auth.statut !== 'connecte' || !auth.profil) return null
  return <PanneauPush cible="equipe" userId={auth.profil.id} />
}
