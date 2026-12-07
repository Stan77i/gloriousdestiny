import { z } from 'zod'
import { ROLES, type Role } from './roles'

/**
 * Campagnes marketing (supabase/migrations/20261210090000_marketing_campagnes.sql, préparée,
 * non appliquée). Miroir des règles SQL pour guider la saisie ; la base décide toujours.
 * « Envoyée » n'existe que par destinataire et seulement sur une réponse 201 du service push.
 */
export const STATUTS_CAMPAGNE = ['brouillon', 'programmee', 'envoyee', 'annulee'] as const
export type StatutCampagne = (typeof STATUTS_CAMPAGNE)[number]

export const LIBELLE_STATUT_CAMPAGNE: Record<StatutCampagne, string> = {
  brouillon: 'Brouillon',
  programmee: 'Programmée',
  envoyee: 'Envoyée',
  annulee: 'Annulée',
}

/** Catégories : la visiteuse choisit celles qu'elle accepte ; elle n'est visée que par elles. */
export const CATEGORIES_MARKETING = ['actualites', 'nouveautes', 'offres', 'conseils'] as const
export type CategorieMarketing = (typeof CATEGORIES_MARKETING)[number]

export const LIBELLE_CATEGORIE: Record<CategorieMarketing, string> = {
  actualites: 'Actualités et annonces',
  nouveautes: 'Nouveautés',
  offres: 'Promotions et offres',
  conseils: 'Conseils et informations utiles',
}

/** Ce que la personne reçoit, dit simplement avant qu'elle choisisse (parcours d'abonnement). */
export const AIDE_CATEGORIE: Record<CategorieMarketing, string> = {
  actualites: 'Horaires, fermetures exceptionnelles, événements du salon.',
  nouveautes: 'Arrivages de perruques, cils et produits.',
  offres: 'Promotions réelles, jamais inventées.',
  conseils: 'Entretien, pose, astuces pour garder votre perruque belle.',
}

export const AUDIENCES = ['abonnees', 'equipe'] as const
export type Audience = (typeof AUDIENCES)[number]

export const LIBELLE_AUDIENCE: Record<Audience, string> = {
  abonnees: 'Abonnées aux notifications',
  equipe: 'Équipe',
}

export const AIDE_AUDIENCE: Record<Audience, string> = {
  abonnees:
    'Visiteuses qui ont accepté les notifications de cette catégorie sur leur appareil. Personne d’autre n’est compté.',
  equipe:
    'Membres actifs de l’équipe qui ont activé l’alerte du navigateur. Choisissez des rôles, ou aucun pour tout le personnel.',
}

/** Pages publiques proposées comme destination (la base n'accepte qu'une page du site public). */
export const DESTINATIONS_FIXES = [
  { lien: '/', libelle: 'Accueil' },
  { lien: '/catalogue', libelle: 'Boutique' },
  { lien: '/perruques', libelle: 'Perruques' },
  { lien: '/cils', libelle: 'Cils' },
  { lien: '/prestations', libelle: 'Prestations' },
  { lien: '/rendez-vous', libelle: 'Prendre rendez-vous' },
  { lien: '/contact', libelle: 'Contact' },
] as const

export const REGLES_PROGRAMMATION = {
  delaiMinMinutes: 5,
  horizonJours: 60,
  heureDebut: 8,
  heureFin: 21,
  espacementHeures: 20,
} as const

const lienPublic = z
  .string()
  .trim()
  .regex(/^\/[a-z0-9/_-]*$/, 'Une page du site, par exemple /perruques')
  .refine((l) => !l.startsWith('/admin'), 'Pas de lien vers l’espace équipe')

export const schemaSaisieCampagne = z
  .object({
    nom: z.string().trim().min(3, 'Au moins 3 caractères').max(80, '80 caractères au plus'),
    titre: z
      .string()
      .trim()
      .min(3, 'Au moins 3 caractères')
      .max(60, 'Le titre d’une notification tient en 60 caractères'),
    message: z.string().trim().min(3, 'Au moins 3 caractères').max(180, '180 caractères au plus'),
    lien: lienPublic,
    categorie: z.enum(CATEGORIES_MARKETING),
    audience: z.enum(AUDIENCES),
    rolesCibles: z.array(z.enum(ROLES)),
    imageContenuId: z.uuid().nullable(),
  })
  .refine((s) => s.audience === 'equipe' || s.rolesCibles.length === 0, {
    message: 'Les rôles ne concernent que l’audience « Équipe »',
    path: ['rolesCibles'],
  })
export type SaisieCampagne = z.infer<typeof schemaSaisieCampagne>

const compteur = z.number().int().nonnegative()
export const schemaCampagne = z.object({
  id: z.uuid(),
  nom: z.string(),
  titre: z.string(),
  message: z.string(),
  lien: z.string(),
  image_contenu_id: z.uuid().nullable(),
  image_fichier: z.string().nullable(),
  categorie: z.enum(CATEGORIES_MARKETING),
  audience: z.enum(AUDIENCES),
  roles_cibles: z.array(z.enum(ROLES)),
  statut: z.enum(STATUTS_CAMPAGNE),
  envoi_prevu_at: z.string().nullable(),
  envoyee_at: z.string().nullable(),
  created_at: z.string(),
  /** Appareils consentants maintenant (brouillon, programmée) ; null ensuite. */
  audience_actuelle: compteur.nullable(),
  envois: z.object({
    destinataires: compteur,
    en_attente: compteur,
    envoye: compteur,
    echec: compteur,
    expire: compteur,
    limite: compteur,
    /** Consentement retiré entre la préparation et l'envoi : rien n'est parti. */
    revoque: compteur.default(0),
  }),
})
export type Campagne = z.infer<typeof schemaCampagne>

export const schemaEtatMoteur = z.object({
  actif: z.boolean(),
  dernier_passage_at: z.string().nullable(),
  envoi_actif: z.boolean(),
})
export type EtatMoteur = z.infer<typeof schemaEtatMoteur>

export function versSaisie(c: Campagne): SaisieCampagne {
  return {
    nom: c.nom,
    titre: c.titre,
    message: c.message,
    lien: c.lien,
    categorie: c.categorie,
    audience: c.audience,
    rolesCibles: c.roles_cibles,
    imageContenuId: c.image_contenu_id,
  }
}

export const SAISIE_VIDE: SaisieCampagne = {
  nom: '',
  titre: '',
  message: '',
  lien: '/',
  categorie: 'nouveautes',
  audience: 'abonnees',
  rolesCibles: [],
  imageContenuId: null,
}

/** Gestes permis, chacun avec son inverse au même endroit. */
export function gestesCampagne(c: Campagne): {
  modifier: boolean
  programmer: boolean
  deprogrammer: boolean
  annuler: boolean
} {
  const commence = c.envois.destinataires > 0
  return {
    modifier: c.statut === 'brouillon',
    programmer: c.statut === 'brouillon',
    deprogrammer: c.statut === 'programmee' && !commence,
    annuler: c.statut === 'brouillon' || (c.statut === 'programmee' && !commence),
  }
}

/** Nombre de destinataires affichable : figé si l'envoi a commencé, sinon audience actuelle. */
export function destinataires(c: Campagne): { valeur: number; nature: 'figes' | 'actuels' } | null {
  if (c.envois.destinataires > 0) return { valeur: c.envois.destinataires, nature: 'figes' }
  if (c.audience_actuelle !== null) return { valeur: c.audience_actuelle, nature: 'actuels' }
  return null
}

/** Bilan affichable : uniquement des chiffres réels, aucun taux estimé. */
export function bilanCampagne(c: Campagne): string | null {
  const { envoye, echec, expire, en_attente, limite, revoque, destinataires: total } = c.envois
  if (total === 0) return null
  const parties = [`${String(envoye)} reçue(s) par le service push`]
  if (en_attente > 0) parties.push(`${String(en_attente)} en attente`)
  if (echec > 0) parties.push(`${String(echec)} échec(s)`)
  if (expire > 0) parties.push(`${String(expire)} appareil(s) désabonné(s)`)
  if (limite > 0) parties.push(`${String(limite)} non envoyée(s) : déjà un message dans les 20 h`)
  if (revoque > 0) parties.push(`${String(revoque)} désabonné(s) avant l’envoi`)
  return parties.join(' · ')
}

/** Heure (0-23) d'un instant à l'heure du salon. */
function heureSalon(instant: Date): number {
  const partie = new Intl.DateTimeFormat('en-GB', {
    hour: 'numeric',
    hourCycle: 'h23',
    timeZone: 'Africa/Douala',
  })
    .formatToParts(instant)
    .find((p) => p.type === 'hour')
  return Number(partie?.value ?? Number.NaN)
}

/** Contrôle d'une date d'envoi avant l'appel (la base revérifie, y compris l'espacement). */
export function verifierDateEnvoi(instant: Date, maintenant = new Date()): string | null {
  const r = REGLES_PROGRAMMATION
  if (Number.isNaN(instant.getTime())) return 'Date ou heure invalide'
  if (instant.getTime() < maintenant.getTime() + r.delaiMinMinutes * 60_000)
    return `Choisissez un moment au moins ${String(r.delaiMinMinutes)} minutes plus tard`
  if (instant.getTime() > maintenant.getTime() + r.horizonJours * 86_400_000)
    return `Programmation limitée à ${String(r.horizonJours)} jours`
  const h = heureSalon(instant)
  if (Number.isNaN(h) || h < r.heureDebut || h >= r.heureFin)
    return `Pas d’envoi entre ${String(r.heureFin)} h et ${String(r.heureDebut)} h (heure du salon)`
  return null
}

export function libelleRoles(roles: readonly Role[], libelles: Record<Role, string>): string {
  return roles.length === 0 ? 'Tout le personnel' : roles.map((r) => libelles[r]).join(', ')
}
