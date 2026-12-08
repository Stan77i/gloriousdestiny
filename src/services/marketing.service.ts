import { z } from 'zod'
import {
  schemaCampagne,
  schemaEtatMoteur,
  type Audience,
  type Campagne,
  type CategorieMarketing,
  type EtatMoteur,
  type SaisieCampagne,
} from '@/domain/marketing'
import type { Role } from '@/domain/roles'
import { ErreurApp } from '@/lib/errors/ErreurApp'
import { versErreurApp } from '@/lib/errors/versErreurApp'
import { supabase } from '@/services/supabase/client'

/**
 * Campagnes marketing. Les fonctions SQL n'existent qu'une fois la migration
 * 20261210090000_marketing_campagnes.sql appliquée (pas encore le cas) : en attendant, chaque
 * appel échoue franchement avec MODULE_NON_INSTALLE, rien n'est simulé. Les RPC ne sont pas
 * encore dans src/types/database.ts (à régénérer après application), d'où l'appel non typé.
 */
export const MODULE_NON_INSTALLE = 'MODULE_NON_INSTALLE'

type ErreurBrute = { code?: string; message?: string } | null
type Rpc = (
  nom: string,
  args?: Record<string, unknown>,
) => PromiseLike<{ data: unknown; error: ErreurBrute }>

function rpc(nom: string, args?: Record<string, unknown>) {
  return (supabase().rpc as unknown as Rpc)(nom, args)
}

/** Refus explicites de la base (22023) : leur message est écrit pour l'équipe, on le garde. */
function erreur(e: NonNullable<ErreurBrute>): ErreurApp {
  if (e.code === 'PGRST202' || /could not find the function/i.test(e.message ?? ''))
    return new ErreurApp('introuvable', MODULE_NON_INSTALLE, { cause: e })
  if (e.code === '22023' && e.message) return new ErreurApp('validation', e.message, { cause: e })
  return versErreurApp(e)
}

/** Message à afficher pour une erreur du module marketing. */
export function messageErreurMarketing(e: unknown): string {
  const a = versErreurApp(e)
  if (a.detail === MODULE_NON_INSTALLE)
    return 'Le module marketing n’est pas encore installé sur la base de données (migration à appliquer).'
  if (a.detail === 'Abonnement du navigateur invalide')
    return 'Les notifications ne sont pas activées sur ce téléphone. Appuyez sur « Activer les notifications » pour recommencer.'
  if (a.code === 'validation' && a.detail && !a.detail.includes('violates')) return a.detail
  return a.message
}

export function estNonInstalle(e: unknown): boolean {
  return versErreurApp(e).detail === MODULE_NON_INSTALLE
}

async function appeler<T>(nom: string, schema: z.ZodType<T>, args?: Record<string, unknown>) {
  const { data, error } = await rpc(nom, args)
  if (error) throw erreur(error)
  return schema.parse(data)
}

export function listerCampagnes(): Promise<Campagne[]> {
  return appeler('campagnes_marketing_liste', z.array(schemaCampagne))
}

export function etatMoteurPush(): Promise<EtatMoteur> {
  return appeler('etat_moteur_push', schemaEtatMoteur)
}

export function audienceMarketing(
  categorie: CategorieMarketing,
  audience: Audience,
  roles: readonly Role[],
): Promise<number> {
  return appeler('audience_marketing', z.number().int().nonnegative(), {
    p_categorie: categorie,
    p_audience: audience,
    p_roles: roles,
  })
}

export function enregistrerCampagne(id: string | null, s: SaisieCampagne): Promise<string> {
  return appeler('enregistrer_campagne', z.uuid(), {
    p_id: id,
    p: {
      nom: s.nom,
      titre: s.titre,
      message: s.message,
      lien: s.lien,
      categorie: s.categorie,
      audience: s.audience,
      roles_cibles: s.audience === 'equipe' ? s.rolesCibles : [],
      image_contenu_id: s.imageContenuId,
    },
  })
}

export async function programmerCampagne(id: string, envoiPrevu: Date): Promise<void> {
  await appeler('programmer_campagne', z.unknown(), {
    p_id: id,
    p_envoi_prevu_at: envoiPrevu.toISOString(),
  })
}

export async function deprogrammerCampagne(id: string): Promise<void> {
  await appeler('deprogrammer_campagne', z.unknown(), { p_id: id })
}

export async function annulerCampagne(id: string): Promise<void> {
  await appeler('annuler_campagne', z.unknown(), { p_id: id })
}
