import {
  bilanCampagne,
  destinataires,
  gestesCampagne,
  schemaSaisieCampagne,
  verifierDateEnvoi,
  versSaisie,
  type Campagne,
} from './marketing'

const base: Campagne = {
  id: '00000000-0000-4000-8000-000000000001',
  nom: 'Arrivage',
  titre: 'Nouveautés',
  message: 'Les nouvelles perruques sont là',
  lien: '/perruques',
  image_contenu_id: null,
  image_fichier: null,
  categorie: 'nouveautes',
  audience: 'abonnees',
  roles_cibles: [],
  statut: 'brouillon',
  envoi_prevu_at: null,
  envoyee_at: null,
  created_at: '2026-12-07T10:00:00Z',
  audience_actuelle: 3,
  envois: {
    destinataires: 0,
    en_attente: 0,
    envoye: 0,
    echec: 0,
    expire: 0,
    limite: 0,
    revoque: 0,
  },
}

describe('saisie de campagne', () => {
  it('accepte une page du site, refuse l’espace équipe et les autres domaines', () => {
    const s = versSaisie(base)
    expect(schemaSaisieCampagne.safeParse(s).success).toBe(true)
    expect(schemaSaisieCampagne.safeParse({ ...s, lien: '/admin/stock' }).success).toBe(false)
    expect(schemaSaisieCampagne.safeParse({ ...s, lien: 'https://x.y' }).success).toBe(false)
    expect(schemaSaisieCampagne.safeParse({ ...s, titre: 'x'.repeat(61) }).success).toBe(false)
  })
  it('rôles seulement pour l’audience équipe', () => {
    const s = versSaisie(base)
    expect(schemaSaisieCampagne.safeParse({ ...s, rolesCibles: ['ventes'] }).success).toBe(false)
    expect(
      schemaSaisieCampagne.safeParse({ ...s, audience: 'equipe', rolesCibles: ['ventes'] }).success,
    ).toBe(true)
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
  it('programmée : retour en brouillon et annulation tant que rien n’est parti', () => {
    const c = { ...base, statut: 'programmee' as const, envoi_prevu_at: '2026-12-08T10:00:00Z' }
    expect(gestesCampagne(c)).toMatchObject({ deprogrammer: true, annuler: true, modifier: false })
    const commence = { ...c, envois: { ...c.envois, destinataires: 2, en_attente: 2 } }
    expect(gestesCampagne(commence)).toMatchObject({ deprogrammer: false, annuler: false })
  })
  it('envoyée ou annulée : plus aucun geste', () => {
    expect(Object.values(gestesCampagne({ ...base, statut: 'annulee' }))).not.toContain(true)
    expect(Object.values(gestesCampagne({ ...base, statut: 'envoyee' }))).not.toContain(true)
  })
})

describe('destinataires et bilan', () => {
  it('audience actuelle avant l’envoi, nombre figé ensuite', () => {
    expect(destinataires(base)).toEqual({ valeur: 3, nature: 'actuels' })
    const envoyee: Campagne = {
      ...base,
      statut: 'envoyee',
      audience_actuelle: null,
      envois: {
        destinataires: 4,
        en_attente: 0,
        envoye: 3,
        echec: 1,
        expire: 0,
        limite: 0,
        revoque: 0,
      },
    }
    expect(destinataires(envoyee)).toEqual({ valeur: 4, nature: 'figes' })
    expect(bilanCampagne(envoyee)).toBe('3 reçue(s) par le service push · 1 échec(s)')
    expect(bilanCampagne(base)).toBeNull()
  })
})

describe('date d’envoi', () => {
  const maintenant = new Date('2026-12-07T10:00:00Z') // 11 h au salon
  it('refuse le passé proche, la nuit et au-delà de 60 jours', () => {
    expect(verifierDateEnvoi(new Date('2026-12-07T10:02:00Z'), maintenant)).toMatch(/5 minutes/)
    expect(verifierDateEnvoi(new Date('2026-12-07T21:00:00Z'), maintenant)).toMatch(/21 h/)
    expect(verifierDateEnvoi(new Date('2026-12-08T06:30:00Z'), maintenant)).toMatch(/21 h/)
    expect(verifierDateEnvoi(new Date('2027-03-01T10:00:00Z'), maintenant)).toMatch(/60 jours/)
  })
  it('accepte un envoi en journée', () => {
    expect(verifierDateEnvoi(new Date('2026-12-08T09:00:00Z'), maintenant)).toBeNull()
  })
})
