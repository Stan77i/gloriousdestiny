import { z } from 'zod'
import { CATEGORIES_MARKETING, type CategorieMarketing } from '@/domain/marketing'
import { ErreurApp } from '@/lib/errors/ErreurApp'
import { versErreurApp } from '@/lib/errors/versErreurApp'
import { MODULE_NON_INSTALLE } from '@/services/marketing.service'
import { supabase } from '@/services/supabase/client'

/**
 * Abonnements Web Push côté base.
 * - Visiteuses (sans compte) : un appareil = une adresse d'abonnement, avec les catégories
 *   acceptées (migration 20261210090000_marketing_campagnes.sql, pas encore appliquée).
 * - Équipe : abonnement rattaché au compte connecté (enregistrer_abonnement_push, existant).
 * Seule la clé VAPID PUBLIQUE transite ici ; la clé privée reste sur le serveur.
 */
export type AbonnementNavigateur = { endpoint: string; p256dh: string; auth: string }

type ErreurBrute = { code?: string; message?: string } | null
type Rpc = (
  nom: string,
  args?: Record<string, unknown>,
) => PromiseLike<{ data: unknown; error: ErreurBrute }>

function erreur(e: NonNullable<ErreurBrute>): ErreurApp {
  if (e.code === 'PGRST202' || /could not find the function/i.test(e.message ?? ''))
    return new ErreurApp('introuvable', MODULE_NON_INSTALLE, { cause: e })
  if (e.code === '22023' && e.message) return new ErreurApp('validation', e.message, { cause: e })
  return versErreurApp(e)
}

async function appeler<T>(nom: string, schema: z.ZodType<T>, args?: Record<string, unknown>) {
  const { data, error } = await (supabase().rpc as unknown as Rpc)(nom, args)
  if (error) throw erreur(error)
  return schema.parse(data)
}

/** Clé publique posée par la fonction serveur (null tant qu'elle n'est pas en service). */
export function clePushPublique(): Promise<string | null> {
  return appeler('cle_push_publique', z.string().nullable())
}

export function abonnerPushPublic(
  a: AbonnementNavigateur,
  sujets: readonly CategorieMarketing[],
): Promise<unknown> {
  return appeler('abonner_push_public', z.unknown(), {
    p_endpoint: a.endpoint,
    p_p256dh: a.p256dh,
    p_auth: a.auth,
    p_sujets: sujets,
    p_consentement: true,
  })
}

export function desabonnerPushPublic(endpoint: string): Promise<unknown> {
  return appeler('desabonner_push_public', z.unknown(), { p_endpoint: endpoint })
}

/** Catégories actives de cet appareil côté base (null : pas ou plus abonné). */
export function etatPushPublic(endpoint: string): Promise<CategorieMarketing[] | null> {
  return appeler('etat_push_public', z.array(z.enum(CATEGORIES_MARKETING)).nullable(), {
    p_endpoint: endpoint,
  })
}

export async function enregistrerPushEquipe(a: AbonnementNavigateur): Promise<void> {
  const { error } = await supabase().rpc('enregistrer_abonnement_push', {
    p_endpoint: a.endpoint,
    p_p256dh: a.p256dh,
    p_auth: a.auth,
    p_user_agent: navigator.userAgent.slice(0, 300),
  })
  if (error) throw erreur(error)
}

export function revoquerPushEquipe(endpoint: string): Promise<unknown> {
  return appeler('revoquer_abonnement_push', z.unknown(), { p_endpoint: endpoint })
}

/** Vrai si cet appareil est abonné pour le compte connecté (lecture limitée à ses lignes). */
export async function etatPushEquipe(endpoint: string): Promise<boolean> {
  const { data, error } = await supabase()
    .from('abonnements_push')
    .select('id')
    .eq('endpoint', endpoint)
    .is('revoque_at', null)
    .limit(1)
  if (error) throw erreur(error)
  return data.length > 0
}
