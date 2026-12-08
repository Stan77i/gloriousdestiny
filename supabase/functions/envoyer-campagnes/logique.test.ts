import {
  appelAutorise,
  construireMessage,
  egaliteSure,
  endpointAutorise,
  lireCodeErreur,
  lireConfig,
  validerCampagne,
} from './logique'

const ENV: Record<string, string> = {
  SUPABASE_URL: 'https://projet-test.supabase.co/',
  SUPABASE_SERVICE_ROLE_KEY: 'cle-service-de-test',
  MARKETING_SECRET_APPEL: 'x'.repeat(40),
  VAPID_PUBLIC_KEY: 'B'.repeat(87),
  VAPID_PRIVATE_KEY: 'cle-privee-de-test',
  VAPID_SUBJECT: 'mailto:contact@example.com',
  SITE_URL: 'https://exemple.test/site/',
}

describe('configuration', () => {
  it('envoi actif par défaut, arrêt explicite et URLs normalisées', () => {
    const r = lireConfig((n) => ENV[n])
    expect(r.ok).toBe(true)
    if (r.ok) {
      expect(r.config.envoiActif).toBe(true)
      expect(r.config.urlSite).toBe('https://exemple.test/site')
      expect(r.config.supabaseUrl).toBe('https://projet-test.supabase.co')
    }
    const coupe = lireConfig((n) => (n === 'MARKETING_ENVOI_ACTIF' ? 'non' : ENV[n]))
    expect(coupe.ok && coupe.config.envoiActif).toBe(false)
  })
  it('liste les noms manquants, jamais les valeurs', () => {
    const r = lireConfig((n) => (n === 'VAPID_PRIVATE_KEY' ? undefined : ENV[n]))
    expect(r).toEqual({ ok: false, manquants: ['VAPID_PRIVATE_KEY'] })
    const court = lireConfig((n) => (n === 'MARKETING_SECRET_APPEL' ? 'court' : ENV[n]))
    expect(court.ok).toBe(false)
    expect(JSON.stringify(court)).not.toContain('cle-service-de-test')
  })
})

describe('autorisation', () => {
  it('POST avec le bon secret seulement', () => {
    const s = 'x'.repeat(40)
    expect(appelAutorise('POST', s, s)).toBe(true)
    expect(appelAutorise('GET', s, s)).toBe(false)
    expect(appelAutorise('POST', null, s)).toBe(false)
    expect(appelAutorise('POST', 'x'.repeat(39), s)).toBe(false)
    expect(egaliteSure('abc', 'abd')).toBe(false)
  })
})

describe('campagne', () => {
  const ok = {
    id: '00000000-0000-4000-8000-000000000001',
    titre: 'Nouveautés',
    message: 'Les nouvelles perruques sont là',
    lien: '/perruques',
    categorie: 'nouveautes',
    image_fichier: 'photos/a.webp',
  }
  it('refuse un lien hors du site public ou une catégorie inconnue', () => {
    expect(validerCampagne(ok)).not.toBeNull()
    expect(validerCampagne({ ...ok, lien: '/admin/stock' })).toBeNull()
    expect(validerCampagne({ ...ok, lien: 'https://x.y' })).toBeNull()
    expect(validerCampagne({ ...ok, categorie: 'autre' })).toBeNull()
    expect(validerCampagne(null)).toBeNull()
  })
  it('compose un message avec adresses absolues', () => {
    const c = validerCampagne(ok)!
    const m = JSON.parse(
      construireMessage(c, {
        urlSite: 'https://exemple.test/site',
        supabaseUrl: 'https://projet-test.supabase.co',
      }),
    ) as Record<string, unknown>
    expect(m['url']).toBe('https://exemple.test/site/perruques')
    expect(m['image']).toBe(
      'https://projet-test.supabase.co/storage/v1/object/public/contenus/photos/a.webp',
    )
  })
})

describe('réponse du service push', () => {
  it('lit le code HTTP, null si erreur réseau', () => {
    expect(lireCodeErreur({ statusCode: 410 })).toBe(410)
    expect(lireCodeErreur(new Error('réseau'))).toBeNull()
  })
})

describe('endpointAutorise', () => {
  it('accepte les services push des navigateurs', () => {
    expect(endpointAutorise('https://fcm.googleapis.com/fcm/send/abc')).toBe(true)
    expect(endpointAutorise('https://updates.push.services.mozilla.com/wpush/v2/x')).toBe(true)
    expect(endpointAutorise('https://web.push.apple.com/QGx')).toBe(true)
    expect(endpointAutorise('https://wns2-par02p.notify.windows.com/w/?token=x')).toBe(true)
  })
  it('refuse toute autre adresse (le serveur ne l’appelle jamais)', () => {
    expect(endpointAutorise('https://attaque.example/x')).toBe(false)
    expect(endpointAutorise('https://fcm.googleapis.com.attaque.example/x')).toBe(false)
    expect(endpointAutorise('http://fcm.googleapis.com/fcm/send/abc')).toBe(false)
    expect(endpointAutorise('https://169.254.169.254/latest')).toBe(false)
    expect(endpointAutorise(`https://fcm.googleapis.com/${'a'.repeat(1000)}`)).toBe(false)
  })
})
