import {
  cleVenteEnCours,
  cleVenteExistante,
  envoyerAvecCleVente,
  oublierCleVente,
} from './cleVente'

describe('clé d’idempotence de la vente en cours', () => {
  beforeEach(() => {
    oublierCleVente()
    sessionStorage.clear()
  })

  it('la même clé tant que la vente n’a pas abouti (rechargement compris)', () => {
    const cle = cleVenteEnCours()
    expect(cle).toMatch(/^comptoir-[0-9a-f-]{36}$/)
    expect(cleVenteEnCours()).toBe(cle)
    expect(sessionStorage.getItem('gd-vente-en-cours')).toBe(cle)
  })

  it('échec : la clé est conservée, le renvoi réutilise la même', async () => {
    const cles: string[] = []
    const envoi = vi.fn((cle: string) => {
      cles.push(cle)
      return Promise.reject(new Error('réseau'))
    })
    await expect(envoyerAvecCleVente(envoi)).rejects.toThrow('réseau')
    await expect(envoyerAvecCleVente(envoi)).rejects.toThrow('réseau')
    expect(cles[0]).toBe(cles[1])
    expect(sessionStorage.getItem('gd-vente-en-cours')).toBe(cles[0])
  })

  it('réussite : la clé est effacée, la vente suivante en reçoit une nouvelle', async () => {
    const premiere = await envoyerAvecCleVente((cle) => Promise.resolve(cle))
    expect(sessionStorage.getItem('gd-vente-en-cours')).toBeNull()
    const seconde = await envoyerAvecCleVente((cle) => Promise.resolve(cle))
    expect(seconde).not.toBe(premiere)
  })

  it('« Nouvelle vente » : la clé est abandonnée', () => {
    const cle = cleVenteEnCours()
    oublierCleVente()
    expect(cleVenteEnCours()).not.toBe(cle)
  })

  it('lit la clé en attente sans en créer', () => {
    expect(cleVenteExistante()).toBeNull()
    expect(sessionStorage.getItem('gd-vente-en-cours')).toBeNull()
    const cle = cleVenteEnCours()
    expect(cleVenteExistante()).toBe(cle)
    oublierCleVente()
    expect(cleVenteExistante()).toBeNull()
  })
})
