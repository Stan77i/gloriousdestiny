import { cheminInterne } from './ecoute'

describe('cheminInterne', () => {
  const o = 'https://gd.example'
  it('garde le chemin interne, sans le sous-dossier du site', () => {
    expect(cheminInterne('https://gd.example/boutique/perruques?x=1#a', '/boutique/', o)).toBe(
      '/perruques?x=1#a',
    )
    expect(cheminInterne('https://gd.example/boutique/', '/boutique/', o)).toBe('/')
    expect(cheminInterne('https://gd.example/cils', '/', o)).toBe('/cils')
  })
  it('refuse un autre domaine ou hors du site', () => {
    expect(cheminInterne('https://attaque.example/cils', '/', o)).toBeNull()
    expect(cheminInterne('https://gd.example/autre/cils', '/boutique/', o)).toBeNull()
    expect(cheminInterne(42, '/', o)).toBeNull()
  })
})
