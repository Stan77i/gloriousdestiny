import { z } from 'zod'
import { schemaCampagne, type Campagne, type SaisieCampagne } from '@/domain/marketing'
import { versErreurApp } from '@/lib/errors/versErreurApp'
import { supabase } from '@/services/supabase/client'

/**
 * Campagnes marketing. Ces fonctions n'existent en base qu'une fois la migration
 * 20261220090000_marketing_campagnes.sql appliquée (pas encore le cas) : tant que ce n'est pas
 * fait, chaque appel échoue franchement, rien n'est simulé. Les RPC ne sont pas encore dans
 * src/types/database.ts (à régénérer après application), d'où l'appel non typé ci-dessous.
 */
type Rpc = (
  nom: string,
  args?: Record<string, unknown>,
) => ReturnType<ReturnType<typeof supabase>['rpc']>
const rpc: Rpc = (nom, args) => (supabase().rpc as unknown as Rpc)(nom, args)

export async function listerCampagnes(): Promise<Campagne[]> {
  const { data, error } = await rpc('campagnes_marketing_liste')
  if (error) throw versErreurApp(error)
  return z.array(schemaCampagne).parse(data)
}

export async function audiencePush(): Promise<number> {
  const { data, error } = await rpc('audience_push_publique')
  if (error) throw versErreurApp(error)
  return z.number().int().nonnegative().parse(data)
}

export async function enregistrerCampagne(id: string | null, s: SaisieCampagne): Promise<string> {
  const { data, error } = await rpc('enregistrer_campagne', {
    p_id: id,
    p_titre: s.titre,
    p_message: s.message,
    p_lien: s.lien,
  })
  if (error) throw versErreurApp(error)
  return z.uuid().parse(data)
}

export async function programmerCampagne(id: string, envoiPrevu: Date): Promise<void> {
  const { error } = await rpc('programmer_campagne', {
    p_id: id,
    p_envoi_prevu_at: envoiPrevu.toISOString(),
  })
  if (error) throw versErreurApp(error)
}

export async function deprogrammerCampagne(id: string): Promise<void> {
  const { error } = await rpc('deprogrammer_campagne', { p_id: id })
  if (error) throw versErreurApp(error)
}

export async function annulerCampagne(id: string): Promise<void> {
  const { error } = await rpc('annuler_campagne', { p_id: id })
  if (error) throw versErreurApp(error)
}
