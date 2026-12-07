import {
  creerMiseAJour,
  DELAI_SECOURS,
  MESSAGE_ACTIVER,
  type ConteneurSW,
  type EnregistrementSW,
  type TravailleurSW,
} from './miseAJour'

const VERSION_PAGE = '100'

class FauxTravailleur implements TravailleurSW {
  state = 'installing'
  messages: unknown[] = []
  private ecouteurs: (() => void)[] = []
  scriptURL: string
  constructor(scriptURL: string) {
    this.scriptURL = scriptURL
  }
  postMessage(m: unknown) {
    this.messages.push(m)
  }
  addEventListener(_t: 'statechange', f: () => void) {
    this.ecouteurs.push(f)
  }
  passerA(etat: string) {
    this.state = etat
    this.ecouteurs.forEach((f) => {
      f()
    })
  }
}

class FauxEnregistrement implements EnregistrementSW {
  waiting: TravailleurSW | null = null
  installing: TravailleurSW | null = null
  verifications = 0
  private surNouveau: (() => void)[] = []
  update() {
    this.verifications += 1
    return Promise.resolve()
  }
  addEventListener(_t: 'updatefound', f: () => void) {
    this.surNouveau.push(f)
  }
  /** Une nouvelle publication est trouvée, s'installe et attend. */
  nouvelleVersion(version: string) {
    const t = new FauxTravailleur(`/sw.js?v=${version}`)
    this.installing = t
    this.surNouveau.forEach((f) => {
      f()
    })
    this.installing = null
    this.waiting = t
    t.passerA('installed')
    return t
  }
}

function monter(options: { controleur?: boolean; operation?: boolean } = {}) {
  const enregistrement = new FauxEnregistrement()
  const inscrits: string[] = []
  const publication = { version: VERSION_PAGE as string | null }
  const ecouteursRelais: (() => void)[] = []
  const ecouteursVisibilite: (() => void)[] = []
  const abonnesOperations: (() => void)[] = []
  const differes: (() => void)[] = []
  const etat = {
    operation: options.operation ?? false,
    rechargements: 0,
  }
  const conteneur: ConteneurSW = {
    controller: options.controleur === false ? null : {},
    register: (url) => {
      inscrits.push(url)
      // Inscription d'une autre version : le navigateur l'installe, elle attend.
      const v = new URL(url, 'https://x.invalid/').searchParams.get('v')
      if (inscrits.length > 1 && v) enregistrement.nouvelleVersion(v)
      return Promise.resolve(enregistrement)
    },
    addEventListener: (_t, f) => {
      ecouteursRelais.push(f)
    },
  }
  const doc = {
    visibilityState: 'visible' as DocumentVisibilityState,
    addEventListener: (_t: 'visibilitychange', f: () => void) => {
      ecouteursVisibilite.push(f)
    },
  }
  const gestionnaire = creerMiseAJour({
    conteneur,
    doc,
    version: VERSION_PAGE,
    urlScript: (v) => `/sw.js?v=${v}`,
    lireVersionPubliee: () => Promise.resolve(publication.version),
    recharger: () => {
      etat.rechargements += 1
    },
    operationEnCours: () => etat.operation,
    abonnerOperations: (f) => {
      abonnesOperations.push(f)
      return () => undefined
    },
    repeter: () => undefined,
    differer: (f) => {
      differes.push(f)
    },
  })
  return {
    gestionnaire,
    enregistrement,
    etat,
    inscrits,
    publication,
    /** La nouvelle version prend le relais (controllerchange). */
    relais: () => {
      ecouteursRelais.forEach((f) => {
        f()
      })
    },
    visibilite: (v: DocumentVisibilityState) => {
      doc.visibilityState = v
      ecouteursVisibilite.forEach((f) => {
        f()
      })
    },
    finOperation: () => {
      etat.operation = false
      abonnesOperations.forEach((f) => {
        f()
      })
    },
    executerDifferes: () => {
      differes.forEach((f) => {
        f()
      })
    },
  }
}

describe('mise à jour de l’application (lot 2.2)', () => {
  it('nouvelle version, application au premier plan : bandeau, aucun rechargement', async () => {
    const m = monter()
    await m.gestionnaire.demarrer()
    const t = m.enregistrement.nouvelleVersion('200')
    expect(m.gestionnaire.etat()).toEqual({ prete: true, masquee: false })
    expect(m.etat.rechargements).toBe(0)
    expect(t.messages).toEqual([])
  })

  it('« Mettre à jour » : la version en attente prend le relais, puis la page se recharge une fois', async () => {
    const m = monter()
    await m.gestionnaire.demarrer()
    const t = m.enregistrement.nouvelleVersion('200')
    m.gestionnaire.appliquer()
    expect(t.messages).toEqual([MESSAGE_ACTIVER])
    expect(m.etat.rechargements).toBe(0)
    m.relais()
    expect(m.etat.rechargements).toBe(1)
    m.executerDifferes() // le secours ne recharge pas une seconde fois
    expect(m.etat.rechargements).toBe(1)
  })

  it('« Mettre à jour » : secours si la relève tarde', async () => {
    const m = monter()
    await m.gestionnaire.demarrer()
    m.enregistrement.nouvelleVersion('200')
    m.gestionnaire.appliquer()
    m.executerDifferes()
    expect(m.etat.rechargements).toBe(1)
    expect(DELAI_SECOURS).toBeGreaterThan(0)
  })

  it('opération en cours + arrière-plan : jamais de rechargement automatique', async () => {
    const m = monter({ operation: true })
    await m.gestionnaire.demarrer()
    const t = m.enregistrement.nouvelleVersion('200')
    m.visibilite('hidden')
    expect(t.messages).toEqual([])
    expect(m.etat.rechargements).toBe(0)
    m.visibilite('visible')
    expect(m.gestionnaire.etat().prete).toBe(true)
  })

  it('aucune opération + arrière-plan : mise à jour appliquée seule', async () => {
    const m = monter()
    await m.gestionnaire.demarrer()
    const t = m.enregistrement.nouvelleVersion('200')
    m.visibilite('hidden')
    expect(t.messages).toEqual([MESSAGE_ACTIVER])
    m.relais()
    expect(m.etat.rechargements).toBe(1)
  })

  it('nouvelle version trouvée pendant que l’application est déjà en arrière-plan et inactive', async () => {
    const m = monter()
    await m.gestionnaire.demarrer()
    m.visibilite('hidden')
    const t = m.enregistrement.nouvelleVersion('200')
    expect(t.messages).toEqual([MESSAGE_ACTIVER])
  })

  it('opération terminée alors que l’application est en arrière-plan : la mise à jour suit', async () => {
    const m = monter({ operation: true })
    await m.gestionnaire.demarrer()
    const t = m.enregistrement.nouvelleVersion('200')
    m.visibilite('hidden')
    expect(t.messages).toEqual([])
    m.finOperation()
    expect(t.messages).toEqual([MESSAGE_ACTIVER])
  })

  it('opération terminée au premier plan : on attend toujours le geste ou l’arrière-plan', async () => {
    const m = monter({ operation: true })
    await m.gestionnaire.demarrer()
    const t = m.enregistrement.nouvelleVersion('200')
    m.finOperation()
    expect(t.messages).toEqual([])
    expect(m.etat.rechargements).toBe(0)
  })

  it('nouvelle version activée depuis un autre onglet : bandeau, pas de rechargement imposé', async () => {
    const m = monter({ operation: true })
    await m.gestionnaire.demarrer()
    m.relais()
    expect(m.gestionnaire.etat().prete).toBe(true)
    expect(m.etat.rechargements).toBe(0)
    m.gestionnaire.appliquer() // plus rien en attente : simple rechargement
    expect(m.etat.rechargements).toBe(1)
  })

  it('première visite (aucun service worker avant) : ni bandeau ni rechargement', async () => {
    const m = monter({ controleur: false })
    await m.gestionnaire.demarrer()
    m.enregistrement.nouvelleVersion('200')
    m.relais()
    expect(m.gestionnaire.etat().prete).toBe(false)
    expect(m.etat.rechargements).toBe(0)
  })

  it('page déjà à la nouvelle version (servie par l’ancien service worker) : relève silencieuse', async () => {
    const m = monter()
    await m.gestionnaire.demarrer()
    const t = m.enregistrement.nouvelleVersion(VERSION_PAGE)
    expect(t.messages).toEqual([MESSAGE_ACTIVER])
    m.relais()
    expect(m.gestionnaire.etat().prete).toBe(false)
    expect(m.etat.rechargements).toBe(0)
  })

  it('version déjà en attente au démarrage : proposée aussitôt', async () => {
    const m = monter()
    const t = new FauxTravailleur('/sw.js?v=200')
    t.state = 'installed'
    m.enregistrement.waiting = t
    await m.gestionnaire.demarrer()
    expect(m.gestionnaire.etat().prete).toBe(true)
  })

  it('« Plus tard » masque le bandeau jusqu’au prochain retour dans l’application', async () => {
    const m = monter({ operation: true })
    await m.gestionnaire.demarrer()
    m.enregistrement.nouvelleVersion('200')
    m.gestionnaire.reporter()
    expect(m.gestionnaire.etat()).toEqual({ prete: true, masquee: true })
    m.visibilite('hidden')
    m.visibilite('visible')
    expect(m.gestionnaire.etat()).toEqual({ prete: true, masquee: false })
  })

  it('retour dans l’application : recherche d’une nouvelle publication', async () => {
    const m = monter()
    await m.gestionnaire.demarrer()
    m.visibilite('hidden')
    m.visibilite('visible')
    expect(m.enregistrement.verifications).toBe(1)
    m.gestionnaire.verifier()
    expect(m.enregistrement.verifications).toBe(2)
  })

  it('page restée ouverte : une nouvelle publication (version.json) est installée puis proposée', async () => {
    const m = monter()
    await m.gestionnaire.demarrer()
    m.gestionnaire.verifier()
    await Promise.resolve()
    expect(m.inscrits).toEqual(['/sw.js?v=100']) // même version publiée : rien à faire
    m.publication.version = '200'
    m.gestionnaire.verifier()
    await new Promise((r) => setTimeout(r, 0))
    expect(m.inscrits).toEqual(['/sw.js?v=100', '/sw.js?v=200'])
    expect(m.gestionnaire.etat().prete).toBe(true)
    expect(m.etat.rechargements).toBe(0)
    m.gestionnaire.verifier() // déjà demandée : pas de seconde inscription
    await new Promise((r) => setTimeout(r, 0))
    expect(m.inscrits).toHaveLength(2)
  })

  it('version.json illisible (hors ligne) : rien ne change', async () => {
    const m = monter()
    m.publication.version = null
    await m.gestionnaire.demarrer()
    m.gestionnaire.verifier()
    await new Promise((r) => setTimeout(r, 0))
    expect(m.inscrits).toHaveLength(1)
    expect(m.gestionnaire.etat().prete).toBe(false)
  })

  it('prévient les abonnés quand l’état change', async () => {
    const m = monter()
    const f = vi.fn()
    m.gestionnaire.abonner(f)
    await m.gestionnaire.demarrer()
    m.enregistrement.nouvelleVersion('200')
    expect(f).toHaveBeenCalledTimes(1)
  })
})
