import {
  aProposer,
  etapesDisponibles,
  placerBulle,
  positionDefilement,
  trouverCible,
  visitePourChemin,
} from './moteur'
import { PAGES_ADMIN } from './visites/visitesPages'
import type { Visite } from './types'
import { VISITE_ADMIN } from './visites/visiteAdmin'

const visite: Visite = {
  id: 'v',
  version: 2,
  titre: 'Test',
  etapes: [
    { id: 'intro', titre: 'Intro', texte: '…' },
    { id: 'stock', titre: 'Stock', texte: '…', cibles: ['#stock'], roles: ['stock'] },
    { id: 'cat', titre: 'Catalogue', texte: '…', cibles: ['#cat'], roles: [] },
    { id: 'notif', titre: 'Notifs', texte: '…', cibles: ['#notif'] },
  ],
}
const tout = () => true

describe('etapesDisponibles', () => {
  it('garde les étapes ouvertes au rôle', () => {
    expect(etapesDisponibles(visite, 'stock', tout).map((e) => e.id)).toEqual([
      'intro',
      'stock',
      'notif',
    ])
    expect(etapesDisponibles(visite, 'ventes', tout).map((e) => e.id)).toEqual(['intro', 'notif'])
  })

  it('owner et admin voient tout', () => {
    expect(etapesDisponibles(visite, 'owner', tout)).toHaveLength(4)
    expect(etapesDisponibles(visite, 'admin', tout)).toHaveLength(4)
  })

  it('saute les étapes dont l’élément est absent de l’écran', () => {
    const ids = etapesDisponibles(visite, 'owner', (e) => e.id !== 'cat').map((e) => e.id)
    expect(ids).toEqual(['intro', 'stock', 'notif'])
  })

  it('rien si aucune cible réelle n’existe, ou sans personne connectée', () => {
    expect(etapesDisponibles(visite, 'owner', () => false)).toEqual([])
    expect(etapesDisponibles(visite, null, tout)).toEqual([])
  })
})

describe('aProposer', () => {
  it('jamais vue ou vue dans une version plus ancienne', () => {
    expect(aProposer(visite, {})).toBe(true)
    expect(aProposer(visite, { v: { issue: 'passee', version: 1, le: '' } })).toBe(true)
    expect(aProposer(visite, { v: { issue: 'terminee', version: 2, le: '' } })).toBe(false)
  })
})

describe('placerBulle', () => {
  const ecran = { largeur: 390, hauteur: 800 }
  const bulle = { largeur: 340, hauteur: 200 }
  it('centrée sans cible', () => {
    expect(placerBulle(null, bulle, ecran)).toEqual({ top: 300, left: 25 })
  })
  it('sous la cible si la place le permet, sinon au-dessus', () => {
    expect(placerBulle({ top: 10, bottom: 50, left: 0, width: 40 }, bulle, ecran).top).toBe(62)
    expect(placerBulle({ top: 700, bottom: 760, left: 0, width: 40 }, bulle, ecran).top).toBe(488)
  })
  it('cible trop haute : bulle posée en bas de l’écran', () => {
    expect(placerBulle({ top: 88, bottom: 900, left: 0, width: 390 }, bulle, ecran).top).toBe(588)
  })
  it('reste dans l’écran horizontalement', () => {
    const { left } = placerBulle({ top: 10, bottom: 50, left: 370, width: 20 }, bulle, ecran)
    expect(left).toBe(38)
  })
})

describe('positionDefilement', () => {
  it('ne bouge pas une cible bien placée', () => {
    expect(positionDefilement({ top: 100, bottom: 150 }, 200, 800)).toBe(0)
  })
  it('amène en haut une cible trop haute', () => {
    expect(positionDefilement({ top: 400, bottom: 1100 }, 200, 800)).toBe(312)
  })
  it('une cible cachée par la barre d’onglets est remontée', () => {
    expect(positionDefilement({ top: 760, bottom: 800 }, 150, 844, 96)).toBeGreaterThan(0)
    expect(positionDefilement({ top: 760, bottom: 800 }, 150, 844, 0)).toBe(0)
  })
  it('ramène une cible hors écran', () => {
    expect(positionDefilement({ top: 1200, bottom: 1250 }, 200, 800)).toBeGreaterThan(0)
  })
})

describe('VISITE_ADMIN', () => {
  it('identifiants uniques et textes renseignés', () => {
    const ids = VISITE_ADMIN.etapes.map((e) => e.id)
    expect(new Set(ids).size).toBe(ids.length)
    for (const e of VISITE_ADMIN.etapes) {
      expect(e.titre.length).toBeGreaterThan(0)
      expect(e.texte.length).toBeGreaterThan(0)
    }
  })
})

describe('trouverCible par texte', () => {
  beforeEach(() => {
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({
      top: 0,
      bottom: 10,
      left: 0,
      right: 10,
      width: 10,
      height: 10,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    })
  })
  afterEach(() => {
    vi.restoreAllMocks()
    document.body.innerHTML = ''
  })
  it('vise le conteneur proche du titre exact', () => {
    document.body.innerHTML =
      '<section id="s"><h2>Pouls des ventes</h2></section><h2>Pouls des ventes du mois</h2>'
    const el = trouverCible({
      id: 'x',
      titre: '',
      texte: '',
      cibles: [{ texte: 'Pouls  des ventes', dans: 'h2', proche: 'section' }],
    })
    expect(el?.id).toBe('s')
  })
  it('rien si le texte est absent', () => {
    document.body.innerHTML = '<h2>Autre</h2>'
    expect(trouverCible({ id: 'x', titre: '', texte: '', cibles: [{ texte: 'Pouls' }] })).toBeNull()
  })
})

describe('visitePourChemin', () => {
  it('choisit la visite de la page, sinon la visite principale', () => {
    expect(visitePourChemin(VISITE_ADMIN, '/admin/stock').id).toBe('admin-stock')
    expect(visitePourChemin(VISITE_ADMIN, '/admin/commandes/abc').id).toBe('admin-commande-detail')
    expect(visitePourChemin(VISITE_ADMIN, '/admin').id).toBe(VISITE_ADMIN.id)
    expect(visitePourChemin(VISITE_ADMIN, '/admin/clientes').id).toBe(VISITE_ADMIN.id)
  })
  it('toutes les visites ont des identifiants d’étapes uniques', () => {
    for (const { visite } of PAGES_ADMIN) {
      const ids = visite.etapes.map((e) => e.id)
      expect(new Set(ids).size).toBe(ids.length)
    }
  })
})
