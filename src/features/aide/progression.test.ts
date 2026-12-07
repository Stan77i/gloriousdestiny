import { lireProgression, noterVisite, oublierVisite } from './progression'

beforeEach(() => {
  localStorage.clear()
})

describe('progression des visites', () => {
  it('propre à chaque personne', () => {
    noterVisite('a', 'admin', 1, 'terminee', new Date('2026-12-07T10:00:00Z'))
    expect(lireProgression('a')).toEqual({
      admin: { issue: 'terminee', version: 1, le: '2026-12-07T10:00:00.000Z' },
    })
    expect(lireProgression('b')).toEqual({})
  })

  it('oublier = geste inverse', () => {
    noterVisite('a', 'admin', 1, 'passee')
    oublierVisite('a', 'admin')
    expect(lireProgression('a')).toEqual({})
  })

  it('ignore une mémoire abîmée', () => {
    localStorage.setItem('gd-visites:a', '{"admin":{"issue":"bizarre"},"x":3}')
    expect(lireProgression('a')).toEqual({})
    localStorage.setItem('gd-visites:a', 'pas du json')
    expect(lireProgression('a')).toEqual({})
  })
})
