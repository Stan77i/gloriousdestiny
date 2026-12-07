import { z } from 'zod'
import type { ArticleCaisse } from '@/domain/caisse'
import { versErreurApp } from '@/lib/errors/versErreurApp'
import { promotionsEnCours, type Promo } from '@/services/catalogue.service'
import { articlesACompter } from '@/services/inventaireOuverture.service'
import { supabase } from '@/services/supabase/client'

/**
 * Catalogue de la caisse (Phase 2) : articles vendables, prix du jour, disponible, et articles
 * bloqués par l'inventaire d'ouverture. Lectures seulement ; aucune migration.
 *
 * Prix affiché : prix de base (vue_stock), remplacé par le prix promotionnel s'il y en a un
 * (promotions_en_cours). Limite connue : promotions_en_cours ne couvre que les produits publiés ;
 * pour un produit non publié en promotion, la base appliquera le prix promotionnel alors que la
 * caisse affiche le prix normal. Le reçu (prix calculés par la base) fait foi.
 */

const schemaStock = z.object({
  variante_id: z.uuid(),
  produit: z.string(),
  libelle: z.string().nullable(),
  sku: z.string().nullable(),
  categorie: z.string().nullable(),
  prix_fcfa: z.number().int(),
  disponible: z.number().int(),
})

/**
 * Assemble les trois lectures (fonction pure, testée). Une ligne illisible est écartée plutôt que
 * de bloquer toute la caisse : l'article n'apparaît simplement pas.
 */
export function assemblerCatalogue(
  stock: readonly unknown[],
  promos: ReadonlyMap<string, Pick<Promo, 'prixBase' | 'prixPromo' | 'reduction'>>,
  aCompter: readonly string[],
): ArticleCaisse[] {
  const bloques = new Set(aCompter)
  return stock
    .flatMap((brut) => {
      const lu = schemaStock.safeParse(brut)
      return lu.success ? [lu.data] : []
    })
    .map((l) => {
      const promo = promos.get(l.variante_id)
      const enPromo = promo !== undefined && promo.prixPromo < l.prix_fcfa
      return {
        varianteId: l.variante_id,
        produit: l.produit,
        libelle: l.libelle ?? '',
        sku: l.sku ?? '',
        categorie: l.categorie ?? '',
        prix: enPromo ? promo.prixPromo : l.prix_fcfa,
        prixBase: l.prix_fcfa,
        reductionPromo: enPromo ? promo.reduction : null,
        disponible: Math.max(0, l.disponible),
        enInventaire: bloques.has(l.variante_id),
      }
    })
    .sort(
      (a, b) =>
        a.produit.localeCompare(b.produit, 'fr') || a.libelle.localeCompare(b.libelle, 'fr'),
    )
}

export async function catalogueCaisse(): Promise<ArticleCaisse[]> {
  const [stock, promos, aCompter] = await Promise.all([
    supabase()
      .from('vue_stock')
      .select('variante_id, produit, libelle, sku, categorie, prix_fcfa, disponible')
      .then(({ data, error }) => {
        if (error) throw versErreurApp(error)
        return data
      }),
    promotionsEnCours(),
    articlesACompter(),
  ])
  return assemblerCatalogue(stock, promos, aCompter)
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
