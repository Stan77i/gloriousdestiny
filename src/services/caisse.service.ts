import { z } from 'zod'
import type { ArticleCaisse } from '@/domain/caisse'
import { versErreurApp } from '@/lib/errors/versErreurApp'
import { supabase } from '@/services/supabase/client'

/**
 * Catalogue de la caisse : une seule lecture, la fonction articles_caisse() de la base.
 * Le prix affiché y est calculé par la fonction même qu'utilise enregistrer_vente : la caisse
 * affiche toujours le prix facturé, promotion comprise, que le produit soit publié ou non.
 * La base signale aussi les articles pas encore comptés par l'inventaire d'ouverture.
 */

const schemaArticle = z.object({
  variante_id: z.uuid(),
  produit: z.string(),
  libelle: z.string().nullable(),
  sku: z.string().nullable(),
  categorie: z.string().nullable(),
  prix_base_fcfa: z.number().int().nonnegative(),
  prix_fcfa: z.number().int().nonnegative(),
  reduction_pct: z.number().int().nullable(),
  disponible: z.number().int(),
  en_inventaire: z.boolean(),
})

/**
 * Convertit la réponse de articles_caisse() (fonction pure, testée). Une ligne illisible est
 * écartée plutôt que de bloquer toute la caisse : l'article n'apparaît simplement pas.
 */
export function lireArticlesCaisse(lignes: readonly unknown[]): ArticleCaisse[] {
  return lignes
    .flatMap((brut) => {
      const lu = schemaArticle.safeParse(brut)
      return lu.success ? [lu.data] : []
    })
    .map((l) => ({
      varianteId: l.variante_id,
      produit: l.produit,
      libelle: l.libelle ?? '',
      sku: l.sku ?? '',
      categorie: l.categorie ?? '',
      prix: l.prix_fcfa,
      prixBase: l.prix_base_fcfa,
      reductionPromo: l.prix_fcfa < l.prix_base_fcfa ? l.reduction_pct : null,
      disponible: Math.max(0, l.disponible),
      enInventaire: l.en_inventaire,
    }))
    .sort(
      (a, b) =>
        a.produit.localeCompare(b.produit, 'fr') || a.libelle.localeCompare(b.libelle, 'fr'),
    )
}

export async function catalogueCaisse(): Promise<ArticleCaisse[]> {
  const { data, error } = await supabase().rpc('articles_caisse')
  if (error) throw versErreurApp(error)
  return lireArticlesCaisse(data)
}

// ---------------------------------------------------------------------------
// Cliente de la vente : lecture légère (nom et téléphone seulement, quelques résultats).
// ---------------------------------------------------------------------------
export const CLIENTES_CAISSE_MAX = 8

export type ClienteCaisse = { id: string; nom: string; telephone: string | null }

const schemaClienteCaisse = z.object({
  id: z.uuid(),
  nom: z.string(),
  telephone: z.string().nullable(),
})

/** Texte de recherche sans les caractères qui ont un sens dans un filtre PostgREST. */
export function termeRechercheCliente(texte: string): string {
  return texte
    .replace(/[,()*%\\:"']/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 60)
}

/** Clientes dont le nom ou le téléphone contient le texte (2 caractères au moins). */
export async function chercherClientesCaisse(texte: string): Promise<ClienteCaisse[]> {
  const terme = termeRechercheCliente(texte)
  if (terme.length < 2) return []
  const chiffres = terme.replace(/\D/g, '')
  const conditions = [`nom.ilike.%${terme}%`]
  if (chiffres.length >= 2) conditions.push(`telephone.ilike.%${chiffres}%`)
  const { data, error } = await supabase()
    .from('clientes')
    .select('id, nom, telephone')
    .is('fusionnee_dans', null)
    .or(conditions.join(','))
    .order('nom')
    .limit(CLIENTES_CAISSE_MAX)
  if (error) throw versErreurApp(error)
  return (data as unknown[]).flatMap((brut) => {
    const lu = schemaClienteCaisse.safeParse(brut)
    return lu.success ? [lu.data] : []
  })
}

/** Remise maximale sans autorisation, en % (paramètre remise_max_pourcent, 20 par défaut). */
export const PLAFOND_REMISE_DEFAUT = 20

export async function plafondRemise(): Promise<number> {
  const { data, error } = await supabase()
    .from('parametres')
    .select('valeur')
    .eq('cle', 'remise_max_pourcent')
    .maybeSingle()
  if (error) throw versErreurApp(error)
  const v = z.number().int().min(0).max(100).safeParse(data?.valeur)
  return v.success ? v.data : PLAFOND_REMISE_DEFAUT
}
