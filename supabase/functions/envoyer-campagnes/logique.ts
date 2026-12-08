/**
 * Logique pure de la fonction d'envoi des campagnes (aucun accès réseau ici) : configuration,
 * autorisation de l'appel, composition du message, lecture de la réponse du service push.
 * Testée par Vitest (logique.test.ts) ; utilisée par index.ts (Deno, Supabase Edge Functions).
 */

/** Limites d'un passage : protège contre un envoi massif accidentel et le dépassement de durée. */
export const LIMITES = {
  campagnesParPassage: 5,
  envoisParPassage: 1000,
  tailleLot: 100,
  parallele: 10,
  dureeMaxMs: 50_000,
  ttlSecondes: 24 * 3600,
} as const

export type Config = {
  supabaseUrl: string
  cleService: string
  secretAppel: string
  vapidPublique: string
  vapidPrivee: string
  vapidSujet: string
  urlSite: string
  /** Interrupteur : seul « non » coupe l'envoi ; l'activation est le comportement standard. */
  envoiActif: boolean
}

const OBLIGATOIRES = [
  'SUPABASE_URL',
  'SUPABASE_SERVICE_ROLE_KEY',
  'MARKETING_SECRET_APPEL',
  'VAPID_PUBLIC_KEY',
  'VAPID_PRIVATE_KEY',
  'VAPID_SUBJECT',
  'SITE_URL',
] as const

/** Lit la configuration ; en cas de manque, renvoie seulement les NOMS manquants (jamais de valeur). */
export function lireConfig(
  lire: (nom: string) => string | undefined,
): { ok: true; config: Config } | { ok: false; manquants: string[] } {
  const v = (nom: string) => lire(nom)?.trim() ?? ''
  const manquants: string[] = OBLIGATOIRES.filter((n) => v(n) === '')
  if (v('VAPID_PUBLIC_KEY') !== '' && !/^[A-Za-z0-9_-]{80,100}$/.test(v('VAPID_PUBLIC_KEY')))
    manquants.push('VAPID_PUBLIC_KEY (format)')
  if (v('VAPID_SUBJECT') !== '' && !/^(mailto:|https:\/\/)/.test(v('VAPID_SUBJECT')))
    manquants.push('VAPID_SUBJECT (mailto: ou https://)')
  if (v('SITE_URL') !== '' && !/^https:\/\//.test(v('SITE_URL'))) manquants.push('SITE_URL (https)')
  if (v('MARKETING_SECRET_APPEL') !== '' && v('MARKETING_SECRET_APPEL').length < 32)
    manquants.push('MARKETING_SECRET_APPEL (32 caractères au moins)')
  if (manquants.length > 0) return { ok: false, manquants }
  return {
    ok: true,
    config: {
      supabaseUrl: v('SUPABASE_URL').replace(/\/+$/, ''),
      cleService: v('SUPABASE_SERVICE_ROLE_KEY'),
      secretAppel: v('MARKETING_SECRET_APPEL'),
      vapidPublique: v('VAPID_PUBLIC_KEY'),
      vapidPrivee: v('VAPID_PRIVATE_KEY'),
      vapidSujet: v('VAPID_SUBJECT'),
      urlSite: v('SITE_URL').replace(/\/+$/, ''),
      envoiActif: v('MARKETING_ENVOI_ACTIF') !== 'non',
    },
  }
}

/** Comparaison en temps constant (pas d'indice sur le secret par la durée de réponse). */
export function egaliteSure(a: string, b: string): boolean {
  const ea = new TextEncoder().encode(a)
  const eb = new TextEncoder().encode(b)
  let diff = ea.length ^ eb.length
  for (let i = 0; i < Math.max(ea.length, eb.length); i++) diff |= (ea[i] ?? 0) ^ (eb[i] ?? 0)
  return diff === 0
}

/** Seul l'ordonnanceur (tâche planifiée) connaît le secret d'appel ; jamais le navigateur. */
export function appelAutorise(methode: string, entete: string | null, secret: string): boolean {
  return methode === 'POST' && entete !== null && egaliteSure(entete, secret)
}

export type Campagne = {
  id: string
  titre: string
  message: string
  lien: string
  categorie: string
  image_fichier: string | null
}

/** Valide le contenu reçu de la base avant tout envoi (défense en profondeur). */
export function validerCampagne(c: unknown): Campagne | null {
  if (typeof c !== 'object' || c === null) return null
  const o = c as Record<string, unknown>
  const texte = (k: string, min: number, max: number) =>
    typeof o[k] === 'string' && o[k].trim().length >= min && o[k].length <= max
  if (!texte('id', 36, 36) || !texte('titre', 3, 60) || !texte('message', 3, 180)) return null
  if (
    typeof o['lien'] !== 'string' ||
    !/^\/[a-z0-9/_-]*$/.test(o['lien']) ||
    o['lien'].startsWith('/admin')
  )
    return null
  if (!['actualites', 'nouveautes', 'offres', 'conseils'].includes(String(o['categorie'])))
    return null
  const image = o['image_fichier']
  if (
    image !== null &&
    image !== undefined &&
    (typeof image !== 'string' || !/^[a-z0-9/_.-]{3,200}$/.test(image))
  )
    return null
  return {
    id: String(o['id']),
    titre: String(o['titre']),
    message: String(o['message']),
    lien: o['lien'],
    categorie: String(o['categorie']),
    image_fichier: typeof image === 'string' ? image : null,
  }
}

/** Charge utile du message (lue par le service worker du site). Taille bornée par le service push. */
export function construireMessage(
  c: Campagne,
  config: Pick<Config, 'urlSite' | 'supabaseUrl'>,
): string {
  const corps = {
    type: 'campagne',
    campagne: c.id,
    categorie: c.categorie,
    titre: c.titre,
    message: c.message,
    url: `${config.urlSite}${c.lien}`,
    image: c.image_fichier
      ? `${config.supabaseUrl}/storage/v1/object/public/contenus/${c.image_fichier}`
      : null,
  }
  const json = JSON.stringify(corps)
  if (new TextEncoder().encode(json).length > 3000)
    throw new Error('Message trop long pour le push')
  return json
}

/**
 * Adresse d'abonnement acceptée : un service push de navigateur (Google, Mozilla, Apple,
 * Microsoft), en https. Même règle que private.endpoint_push_autorise en base : le serveur ne
 * contacte jamais une adresse choisie par un tiers.
 */
export function endpointAutorise(endpoint: string): boolean {
  if (endpoint.length > 1000) return false
  return /^https:\/\/(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|([a-z0-9-]+\.)*push\.apple\.com|[a-z0-9-]+\.notify\.windows\.com)\//.test(
    endpoint,
  )
}

/** Code HTTP renvoyé par le service push (null : erreur réseau) → ce qui est noté en base. */
export function lireCodeErreur(erreur: unknown): number | null {
  if (typeof erreur === 'object' && erreur !== null && 'statusCode' in erreur) {
    const code = erreur.statusCode
    return typeof code === 'number' ? code : null
  }
  return null
}
