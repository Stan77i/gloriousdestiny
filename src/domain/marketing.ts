import { z } from 'zod'

/**
 * Campagnes marketing (supabase/migrations/20261220090000_marketing_campagnes.sql, préparée,
 * non appliquée). Miroir des contraintes SQL pour valider avant l'appel ; la base décide.
 * « Envoyée » n'existe que par destinataire et seulement sur une réponse 201 du service push.
 */
export const STATUTS_CAMPAGNE = ['brouillon', 'programmee', 'annulee'] as const
export type StatutCampagne = (typeof STATUTS_CAMPAGNE)[number]

export const LIBELLE_STATUT_CAMPAGNE: Record<StatutCampagne, string> = {
  brouillon: 'Brouillon',
  programmee: 'Programmée',
  annulee: 'Annulée',
}

export const schemaSaisieCampagne = z.object({
  titre: z
    .string()
    .trim()
    .min(3, 'Au moins 3 caractères')
    .max(60, 'Le titre d’une notification tient en 60 caractères'),
  message: z.string().trim().min(3, 'Au moins 3 caractères').max(180, '180 caractères au plus'),
  lien: z
    .string()
    .trim()
    .regex(/^\/[a-z0-9/_-]*$/, 'Une page du site, par exemple /perruques')
    .refine((l) => !l.startsWith('/admin'), 'Pas de lien vers l’espace équipe'),
})
export type SaisieCampagne = z.infer<typeof schemaSaisieCampagne>

const compteur = z.number().int().nonnegative()
export const schemaCampagne = z.object({
  id: z.uuid(),
  titre: z.string(),
  message: z.string(),
  lien: z.string(),
  statut: z.enum(STATUTS_CAMPAGNE),
  envoi_prevu_at: z.string().nullable(),
  created_at: z.string(),
  envois: z.object({ en_attente: compteur, envoye: compteur, echec: compteur, expire: compteur }),
})
export type Campagne = z.infer<typeof schemaCampagne>

/** Gestes permis, chacun avec son inverse au même endroit. */
export function gestesCampagne(c: Campagne): {
  modifier: boolean
  programmer: boolean
  deprogrammer: boolean
  annuler: boolean
} {
  const commence = c.envois.envoye + c.envois.echec + c.envois.expire > 0
  return {
    modifier: c.statut === 'brouillon',
    programmer: c.statut === 'brouillon',
    deprogrammer: c.statut === 'programmee' && !commence,
    annuler: c.statut !== 'annulee',
  }
}

/** Bilan affichable : uniquement des chiffres réels, aucun taux estimé. */
export function bilanCampagne(c: Campagne): string | null {
  const { envoye, echec, expire, en_attente } = c.envois
  if (envoye + echec + expire + en_attente === 0) return null
  const parties = [`${String(envoye)} reçue(s) par le service push`]
  if (en_attente > 0) parties.push(`${String(en_attente)} en attente`)
  if (echec > 0) parties.push(`${String(echec)} échec(s)`)
  if (expire > 0) parties.push(`${String(expire)} appareil(s) désabonné(s)`)
  return parties.join(' · ')
}
