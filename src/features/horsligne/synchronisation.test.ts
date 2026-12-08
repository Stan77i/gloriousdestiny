import { ajouterOperation, listerOperations, reinitialiserStockageMemoire } from './stockage'
import { enregistrerExecuteur, synchroniserCompte } from './synchronisation'

describe('synchronisation hors ligne', () => {
  beforeEach(() => {
    reinitialiserStockageMemoire()
  })

  it('traite dans l’ordre et ne mélange pas les comptes', async () => {
    const ordre: string[] = []
    const retirer = enregistrerExecuteur('test', (charge) => {
      ordre.push(String(charge['numero']))
      return Promise.resolve({ ok: true })
    })
    await ajouterOperation({
      id: 'a-00000001',
      compteId: 'compte-a',
      type: 'test',
      charge: { numero: 1 },
      creeLe: '2026-01-01T00:00:00Z',
      tentatives: 0,
      statut: 'en_attente',
    })
    await ajouterOperation({
      id: 'a-00000002',
      compteId: 'compte-a',
      type: 'test',
      charge: { numero: 2 },
      creeLe: '2026-01-01T00:00:01Z',
      tentatives: 0,
      statut: 'en_attente',
    })
    await ajouterOperation({
      id: 'b-00000001',
      compteId: 'compte-b',
      type: 'test',
      charge: { numero: 9 },
      creeLe: '2026-01-01T00:00:00Z',
      tentatives: 0,
      statut: 'en_attente',
    })

    const resultat = await synchroniserCompte('compte-a')
    retirer()

    expect(ordre).toEqual(['1', '2'])
    expect(resultat.every((operation) => operation.compteId === 'compte-a')).toBe(true)
    expect(resultat.map((operation) => operation.statut)).toEqual(['confirmee', 'confirmee'])
    expect((await listerOperations('compte-b'))[0]?.statut).toBe('en_attente')
  })

  it('marque une erreur métier comme refusée et conserve le motif', async () => {
    const retirer = enregistrerExecuteur('refus', () => {
      return Promise.reject(new Error('VALIDATION: catégorie'))
    })
    await ajouterOperation({
      id: 'r-00000001',
      compteId: 'compte-a',
      type: 'refus',
      charge: {},
      creeLe: '2026-01-01T00:00:00Z',
      tentatives: 0,
      statut: 'en_attente',
    })

    const [operation] = await synchroniserCompte('compte-a')
    retirer()

    expect(operation?.statut).toBe('refusee')
    expect(operation?.erreur).toContain('VALIDATION')
  })

  it('ne lance pas deux fois une opération lors de déclencheurs simultanés', async () => {
    let executions = 0
    let liberer!: () => void
    const bloque = new Promise<void>((resolve) => {
      liberer = resolve
    })
    const retirer = enregistrerExecuteur('lent', async () => {
      executions += 1
      await bloque
    })
    await ajouterOperation({
      id: 'l-00000001',
      compteId: 'compte-a',
      type: 'lent',
      charge: {},
      creeLe: '2026-01-01T00:00:00Z',
      tentatives: 0,
      statut: 'en_attente',
    })

    const premier = synchroniserCompte('compte-a')
    const second = synchroniserCompte('compte-a')
    liberer()
    await Promise.all([premier, second])
    retirer()

    expect(executions).toBe(1)
    expect((await listerOperations('compte-a'))[0]?.statut).toBe('confirmee')
  })
})
