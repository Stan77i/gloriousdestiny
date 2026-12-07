import { bilanCampagne, gestesCampagne, schemaSaisieCampagne, type Campagne } from './marketing'

const base: Campagne = {
  id: '00000000-0000-4000-8000-000000000001',
  titre: 'Nouveautés',
  message: 'Les nouvelles perruques sont là',
  lien: '/perruques',
  statut: 'brouillon',
  envoi_prevu_at: null,
  created_at: '2026-12-07T10:00:00Z',
  envois: { en_attente: 0, envoye: 0, echec: 0, expire: 0 },
}

describe('saisie de campagne', () => {
  it('accepte une page du site, refuse l’espace équipe et les autres domaines', () => {
    expect(schemaSaisieCampagne.safeParse({ ...base }).success).toBe(true)
    expect(schemaSaisieCampagne.safeParse({ ...base, lien: '/admin/stock' }).success).toBe(false)
    expect(schemaSaisieCampagne.safeParse({ ...base, lien: 'https://x.y' }).success).toBe(false)
    expect(schemaSaisieCampagne.safeParse({ ...base, titre: 'x'.repeat(61) }).success).toBe(false)
  })
})

describe('gestes', () => {
  it('brouillon : modifier, programmer, annuler', () => {
    expect(gestesCampagne(base)).toEqual({
      modifier: true,
      programmer: true,
      deprogrammer: false,
      annuler: true,
    })
  })
  it('programmée : retour en brouillon tant que rien n’est parti', () => {
    const c = { ...base, statut: 'programmee' as const, envoi_prevu_at: '2026-12-08T10:00:00Z' }
    expect(gestesCampagne(c).deprogrammer).toBe(true)
    expect(gestesCampagne({ ...c, envois: { ...c.envois, envoye: 1 } }).deprogrammer).toBe(false)
  })
  it('annulée : plus aucun geste', () => {
    expect(Object.values(gestesCampagne({ ...base, statut: 'annulee' }))).not.toContain(true)
  })
})

describe('bilan', () => {
  it('rien tant qu’aucun envoi n’existe ; sinon les chiffres réels', () => {
    expect(bilanCampagne(base)).toBeNull()
    expect(
      bilanCampagne({ ...base, envois: { en_attente: 0, envoye: 3, echec: 1, expire: 0 } }),
    ).toBe('3 reçue(s) par le service push · 1 échec(s)')
  })
})
