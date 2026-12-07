import { aProposer, etapesDisponibles, placerBulle } from './moteur'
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
  it('reste dans l’écran horizontalement', () => {
    const { left } = placerBulle({ top: 10, bottom: 50, left: 370, width: 20 }, bulle, ecran)
    expect(left).toBe(38)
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
