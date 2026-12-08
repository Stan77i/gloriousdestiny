import { z } from 'zod'
import { versErreurApp } from '@/lib/errors/versErreurApp'
import { supabase } from '@/services/supabase/client'
import { ajouterOperation } from '@/features/horsligne/stockage'
import { enregistrerExecuteur } from '@/features/horsligne/synchronisation'
import { listerModesActifs, type ModeVersement } from './versements.service'

const schemaCategorie = z.object({ code: z.string(), libelle: z.string(), ordre: z.number().int() })
const schemaDepense = z.object({
  id: z.uuid(),
  categorie: z.string(),
  montant_fcfa: z.number().int(),
  date_depense: z.string(),
  mode: z.string(),
  description: z.string().nullable(),
  statut: z.string(),
  cle_idempotence: z.string(),
  created_at: z.string(),
})

export type CategorieDepense = z.infer<typeof schemaCategorie>
export type Depense = z.infer<typeof schemaDepense>
export type NouvelleDepense = {
  compteId: string
  cleIdempotence?: string
  montantFcfa: number
  categorie: string
  dateDepense: string
  mode: string
  description?: string
}
export type DepenseEnAttente = { statut: 'en_attente'; cleIdempotence: string }

export async function listerCategoriesDepenses(): Promise<CategorieDepense[]> {
  const { data, error } = await supabase()
    .from('categories_depenses')
    .select('code, libelle, ordre')
    .eq('actif', true)
    .order('ordre')
  if (error) throw versErreurApp(error)
  return z.array(schemaCategorie).parse(data)
}

export async function listerModesDepense(): Promise<ModeVersement[]> {
  return listerModesActifs()
}

function chargeDepense(depense: NouvelleDepense, cleIdempotence: string): Record<string, unknown> {
  return {
    montant_fcfa: depense.montantFcfa,
    categorie: depense.categorie,
    date_depense: depense.dateDepense,
    mode: depense.mode,
    description: depense.description?.trim() || undefined,
    cle_idempotence: cleIdempotence,
  }
}

export async function executerDepense(charge: Record<string, unknown>): Promise<Depense> {
  const { data, error } = await supabase().rpc('enregistrer_depense', {
    p_depense: charge as never,
  })
  if (error) throw versErreurApp(error)
  return schemaDepense.parse(data)
}

enregistrerExecuteur('depense', executerDepense)

export async function enregistrerDepense(
  depense: NouvelleDepense,
): Promise<Depense | DepenseEnAttente> {
  const cleIdempotence = depense.cleIdempotence ?? crypto.randomUUID()
  const charge = chargeDepense(depense, cleIdempotence)
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    await ajouterOperation({
      id: cleIdempotence,
      compteId: depense.compteId,
      type: 'depense',
      charge,
      creeLe: new Date().toISOString(),
      tentatives: 0,
      statut: 'en_attente',
    })
    return { statut: 'en_attente', cleIdempotence }
  }
  return executerDepense(charge)
}
