import {
  chercherClientesCaisse,
  CLIENTES_CAISSE_MAX,
  termeRechercheCliente,
} from './caisse.service'

const requete = vi.hoisted(() => {
  const r = {
    select: vi.fn(),
    is: vi.fn(),
    or: vi.fn(),
    order: vi.fn(),
    limit: vi.fn(),
  }
  for (const m of [r.select, r.is, r.or, r.order]) m.mockImplementation(() => r)
  r.limit.mockImplementation(() =>
    Promise.resolve({
      data: [
        { id: '11111111-1111-4111-8111-111111111111', nom: 'Awa', telephone: '+237690000001' },
        { id: 'pas-un-uuid', nom: 'Illisible', telephone: null },
      ],
      error: null,
    }),
  )
  return r
})
const from = vi.hoisted(() => vi.fn(() => requete))
vi.mock('@/services/supabase/client', () => ({ supabase: () => ({ from }) }))

describe('recherche de clientes de la caisse', () => {
  it('nettoie le texte des caractères de filtre', () => {
    expect(termeRechercheCliente(' Awa, (Ndiaye)%* ')).toBe('Awa Ndiaye')
  })

  it('ne lit rien en dessous de 2 caractères', async () => {
    expect(await chercherClientesCaisse('a')).toEqual([])
    expect(from).not.toHaveBeenCalled()
  })

  it('ne lit que le nom et le téléphone, quelques fiches, par nom ou téléphone', async () => {
    const r = await chercherClientesCaisse('69 00')
    expect(from).toHaveBeenCalledWith('clientes')
    expect(requete.select).toHaveBeenCalledWith('id, nom, telephone')
    expect(requete.is).toHaveBeenCalledWith('fusionnee_dans', null)
    expect(requete.or).toHaveBeenCalledWith('nom.ilike.%69 00%,telephone.ilike.%6900%')
    expect(requete.limit).toHaveBeenCalledWith(CLIENTES_CAISSE_MAX)
    expect(r).toEqual([
      { id: '11111111-1111-4111-8111-111111111111', nom: 'Awa', telephone: '+237690000001' },
    ])
  })

  it('cherche le nom seul quand il n’y a pas de chiffres', async () => {
    await chercherClientesCaisse('Ekane')
    expect(requete.or).toHaveBeenLastCalledWith('nom.ilike.%Ekane%')
  })
})
