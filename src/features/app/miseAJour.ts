/**
 * Mises à jour de l'application (lot 2.2) : une nouvelle version ne recharge JAMAIS la page
 * pendant une saisie ou un enregistrement.
 *
 * Fonctionnement :
 * - le service worker d'une nouvelle publication s'installe puis ATTEND (public/sw.js) ;
 * - l'application affiche « Nouvelle version prête : Mettre à jour » ;
 * - « Mettre à jour » active la nouvelle version puis recharge la page ;
 * - sans geste, la mise à jour ne s'applique seule que si l'application est en arrière-plan
 *   ET qu'aucune opération n'est en cours (voir operations.ts) ;
 * - « Plus tard » masque le bandeau jusqu'au prochain retour dans l'application.
 *
 * Toutes les dépendances du navigateur sont injectées : le comportement est testé sans navigateur.
 */

export type TravailleurSW = {
  state: string
  scriptURL: string
  postMessage: (message: unknown) => void
  addEventListener: (type: 'statechange', f: () => void) => void
}

export type EnregistrementSW = {
  waiting: TravailleurSW | null
  installing: TravailleurSW | null
  update: () => Promise<unknown>
  addEventListener: (type: 'updatefound', f: () => void) => void
}

export type ConteneurSW = {
  controller: unknown
  register: (url: string, options: { updateViaCache: 'none' }) => Promise<EnregistrementSW>
  addEventListener: (type: 'controllerchange', f: () => void) => void
}

export type DependancesMiseAJour = {
  conteneur: ConteneurSW
  doc: {
    visibilityState: DocumentVisibilityState
    addEventListener: (type: 'visibilitychange', f: () => void) => void
  }
  /** Numéro de la version affichée (le service worker porte le même dans `?v=`). */
  version: string
  /** Adresse du service worker d'une version donnée (`sw.js?v=<version>`). */
  urlScript: (version: string) => string
  /** Numéro de la dernière publication (version.json), null si illisible (hors ligne…). */
  lireVersionPubliee: () => Promise<string | null>
  recharger: () => void
  operationEnCours: () => boolean
  abonnerOperations: (f: () => void) => () => void
  /** setInterval / setTimeout injectés (tests). */
  repeter: (f: () => void, ms: number) => void
  differer: (f: () => void, ms: number) => void
}

export type EtatMiseAJour = {
  /** Une nouvelle version est prête à remplacer celle affichée. */
  prete: boolean
  /** « Plus tard » : bandeau masqué jusqu'au prochain retour dans l'application. */
  masquee: boolean
}

/** Message compris par public/sw.js : la version en attente prend le relais. */
export const MESSAGE_ACTIVER = { type: 'GD_ACTIVER' } as const

/** Vérification d'une nouvelle publication : au retour dans l'application et toutes les 15 min. */
export const INTERVALLE_VERIFICATION = 15 * 60_000
/** Si la nouvelle version ne prend pas le relais à temps, la page est rechargée quand même. */
export const DELAI_SECOURS = 4_000

export type GestionnaireMiseAJour = {
  demarrer: () => Promise<void>
  etat: () => EtatMiseAJour
  abonner: (f: () => void) => () => void
  /** Geste « Mettre à jour » : active la nouvelle version et recharge. */
  appliquer: () => void
  /** Geste « Plus tard ». */
  reporter: () => void
  /** Recherche immédiate d'une nouvelle publication (ex. après un écran introuvable). */
  verifier: () => void
}

function versionDe(url: string): string | null {
  try {
    return new URL(url, 'https://x.invalid/').searchParams.get('v')
  } catch {
    return null
  }
}

export function creerMiseAJour(d: DependancesMiseAJour): GestionnaireMiseAJour {
  let enregistrement: EnregistrementSW | null = null
  let etat: EtatMiseAJour = { prete: false, masquee: false }
  let demandee = false
  let rechargee = false
  let activationSilencieuse = false
  // Première visite : le premier service worker prend la main sans qu'il y ait rien à recharger.
  const avaitControleur = d.conteneur.controller != null
  const abonnes = new Set<() => void>()

  const changer = (suivant: EtatMiseAJour) => {
    if (suivant.prete === etat.prete && suivant.masquee === etat.masquee) return
    etat = suivant
    abonnes.forEach((f) => {
      f()
    })
  }

  const recharger = () => {
    if (rechargee) return
    rechargee = true
    d.recharger()
  }

  const tenterAutomatique = () => {
    if (!etat.prete || demandee) return
    if (d.doc.visibilityState !== 'hidden') return
    if (d.operationEnCours()) return
    appliquer()
  }

  const marquerPrete = () => {
    if (!etat.prete) changer({ prete: true, masquee: false })
    tenterAutomatique()
  }

  const surInstallee = (t: TravailleurSW) => {
    // Sans contrôleur, rien n'est affiché par une ancienne version : rien à proposer.
    if (d.conteneur.controller == null) return
    if (versionDe(t.scriptURL) === d.version) {
      // La page affichée est DÉJÀ cette version (chargée par l'ancien service worker) :
      // la relève se fait en silence, sans bandeau ni rechargement.
      activationSilencieuse = true
      t.postMessage(MESSAGE_ACTIVER)
      return
    }
    marquerPrete()
  }

  const surveiller = (t: TravailleurSW) => {
    if (t.state === 'installed') {
      surInstallee(t)
      return
    }
    t.addEventListener('statechange', () => {
      if (t.state === 'installed') surInstallee(t)
    })
  }

  function appliquer() {
    demandee = true
    const enAttente = enregistrement?.waiting ?? null
    if (enAttente) {
      // Le rechargement suit la relève (controllerchange) ; secours si elle tarde.
      enAttente.postMessage(MESSAGE_ACTIVER)
      d.differer(recharger, DELAI_SECOURS)
    } else {
      // Nouvelle version déjà active (activée depuis un autre onglet) : il suffit de recharger.
      recharger()
    }
  }

  // La page ne connaît que l'adresse de SON service worker (sw.js?v=<sa version>), dont le contenu
  // ne change pas d'une publication à l'autre : update() seul ne voit donc rien. version.json donne
  // le numéro publié ; s'il diffère, le service worker de cette version est installé (il attend).
  let versionDemandee: string | null = null
  const verifier = () => {
    if (!enregistrement) return
    void enregistrement.update().catch(() => undefined)
    void d
      .lireVersionPubliee()
      .then((publiee) => {
        if (!publiee || publiee === d.version || publiee === versionDemandee) return
        versionDemandee = publiee
        return d.conteneur.register(d.urlScript(publiee), { updateViaCache: 'none' })
      })
      .catch(() => {
        versionDemandee = null
      })
  }

  return {
    async demarrer() {
      d.conteneur.addEventListener('controllerchange', () => {
        if (!avaitControleur) return
        if (activationSilencieuse) {
          activationSilencieuse = false
          return
        }
        if (demandee) {
          recharger()
          return
        }
        // Nouvelle version activée ailleurs (autre onglet) : la page affichée est périmée,
        // mais on ne recharge pas sous les doigts de l'utilisatrice.
        marquerPrete()
      })
      d.doc.addEventListener('visibilitychange', () => {
        if (d.doc.visibilityState === 'visible') {
          if (etat.masquee) changer({ ...etat, masquee: false })
          verifier()
        } else {
          tenterAutomatique()
        }
      })
      d.abonnerOperations(tenterAutomatique)

      enregistrement = await d.conteneur.register(d.urlScript(d.version), {
        updateViaCache: 'none',
      })
      if (enregistrement.waiting) surveiller(enregistrement.waiting)
      enregistrement.addEventListener('updatefound', () => {
        const nouveau = enregistrement?.installing
        if (nouveau) surveiller(nouveau)
      })
      d.repeter(() => {
        if (d.doc.visibilityState === 'visible') verifier()
      }, INTERVALLE_VERIFICATION)
    },
    etat: () => etat,
    abonner(f) {
      abonnes.add(f)
      return () => {
        abonnes.delete(f)
      }
    },
    appliquer,
    reporter() {
      if (etat.prete) changer({ prete: true, masquee: true })
    },
    verifier,
  }
}
