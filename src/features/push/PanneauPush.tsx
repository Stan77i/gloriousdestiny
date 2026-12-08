import { useEffect, useState } from 'react'
import { BellOff, BellRing } from 'lucide-react'
import { Alerte } from '@/components/ui/Alerte'
import { Bouton } from '@/components/ui/Bouton'
import { CaseACocher } from '@/components/ui/Champs'
import {
  AIDE_CATEGORIE,
  CATEGORIES_MARKETING,
  LIBELLE_CATEGORIE,
  type CategorieMarketing,
} from '@/domain/marketing'
import { useAuth } from '@/features/auth/useAuth'
import { messageErreurMarketing } from '@/services/marketing.service'
import { EVENEMENT_PUSH } from './ecoute'
import {
  activer,
  CLE_NON_MERCI,
  desactiver,
  environnementNavigateur,
  lireEtat,
  modifierSujets,
  type Cible,
  type EtatPush,
} from './push'

const egaux = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && a.every((x) => b.includes(x))

function Categories({
  choix,
  onChoix,
  desactive,
}: {
  choix: CategorieMarketing[]
  onChoix: (c: CategorieMarketing[]) => void
  desactive: boolean
}) {
  return (
    <fieldset className="flex flex-col">
      <legend className="mb-1 text-[13px] font-semibold text-encre-2">Je veux recevoir</legend>
      {CATEGORIES_MARKETING.map((c) => (
        <CaseACocher
          key={c}
          disabled={desactive}
          checked={choix.includes(c)}
          onChange={(e) => {
            onChoix(e.target.checked ? [...choix, c] : choix.filter((x) => x !== c))
          }}
          libelle={
            <span className="flex flex-col py-1">
              <span className="font-semibold text-encre">{LIBELLE_CATEGORIE[c]}</span>
              <span className="text-[13px] leading-snug text-encre-3">{AIDE_CATEGORIE[c]}</span>
            </span>
          }
        />
      ))}
    </fieldset>
  )
}

/**
 * Notifications sur cet appareil : expliquer, puis demander l'autorisation au seul toucher de
 * « Activer » ; choisir ses catégories ; se désabonner au même endroit. Un refus du navigateur
 * est respecté (on dit seulement où changer d'avis).
 */
export function PanneauPush({ cible, userId }: { cible: Cible; userId?: string }) {
  const [etat, setEtat] = useState<EtatPush | null>(null)
  const [choix, setChoix] = useState<CategorieMarketing[]>(() =>
    cible === 'public' ? [...CATEGORIES_MARKETING] : [],
  )
  const [erreur, setErreur] = useState<string | null>(null)
  const [enCours, setEnCours] = useState(false)
  const [nonMerci, setNonMerci] = useState(
    () => cible === 'public' && environnementNavigateur.lire(CLE_NON_MERCI) === 'oui',
  )

  useEffect(() => {
    let vivant = true
    const relire = () => {
      lireEtat(cible, userId)
        .then((e) => {
          if (!vivant) return
          setEtat(e)
          if (e.etat === 'actif') setChoix(e.sujets)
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
        if (e.etat === 'actif') setChoix(e.sujets)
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
      ? 'Recevez nos annonces même quand Glorious Destiny est fermé. Vous choisissez les sujets, vous pouvez arrêter à tout moment, ici même. Jamais la nuit, jamais plus d’un message par jour.'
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
        {cible === 'public' && <Categories choix={choix} onChoix={setChoix} desactive={enCours} />}
        <div className="flex flex-wrap gap-2">
          {cible === 'public' && !egaux(choix, etat.sujets) && (
            <Bouton
              taille="petit"
              disabled={choix.length === 0}
              enCours={enCours}
              onClick={() => {
                geste(() => modifierSujets(cle, choix))
              }}
            >
              Enregistrer mes choix
            </Bouton>
          )}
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
  } else if (nonMerci) {
    corps = (
      <div className="flex flex-wrap items-center gap-2 text-[13px] text-encre-3">
        <span>Vous ne recevez pas de notifications.</span>
        <Bouton
          taille="petit"
          variante="fantome"
          onClick={() => {
            environnementNavigateur.ecrire(CLE_NON_MERCI, null)
            setNonMerci(false)
          }}
        >
          Changer d’avis
        </Bouton>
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
        {cible === 'public' && <Categories choix={choix} onChoix={setChoix} desactive={enCours} />}
        <div className="flex flex-wrap gap-2">
          <Bouton
            taille="petit"
            variante="or"
            icone={<BellRing />}
            disabled={cible === 'public' && choix.length === 0}
            enCours={enCours}
            onClick={() => {
              geste(() => activer(cible, cle, choix, userId))
            }}
          >
            Activer les notifications
          </Bouton>
          {cible === 'public' && (
            <Bouton
              taille="petit"
              variante="fantome"
              disabled={enCours}
              onClick={() => {
                environnementNavigateur.ecrire(CLE_NON_MERCI, 'oui')
                setNonMerci(true)
              }}
            >
              Non merci
            </Bouton>
          )}
        </div>
        <p className="text-[12px] leading-relaxed text-encre-3">
          Votre téléphone vous demandera ensuite votre accord. Aucune donnée personnelle n’est
          enregistrée : seulement l’adresse technique de cet appareil
          {cible === 'public' ? ' et vos choix.' : ', liée à votre compte.'}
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
