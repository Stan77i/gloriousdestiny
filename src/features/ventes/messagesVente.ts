import { lireStockInsuffisant } from '@/domain/caisse'
import { MESSAGES, type ErreurApp } from '@/lib/errors/ErreurApp'

/**
 * Message affiché quand la base refuse une vente. Plus précis que le message générique quand
 * le refus le permet : l'article manquant et son disponible, l'article en inventaire.
 */
export function messageRefusVente(erreur: ErreurApp): string {
  if (erreur.code === 'stock_insuffisant') {
    const s = lireStockInsuffisant(erreur.detail)
    if (s) {
      return `Stock insuffisant pour ${s.article} : ${String(s.disponible)} disponible${
        s.disponible > 1 ? 's' : ''
      }, ${String(s.demande)} demandé${s.demande > 1 ? 's' : ''}. Ajustez la quantité.`
    }
    return MESSAGES.stock_insuffisant
  }
  if (erreur.code === 'article_en_inventaire') {
    return "Un article de la vente n'est pas encore compté par l'inventaire d'ouverture. Comptez-le dans l'écran Inventaire d'ouverture, puis recommencez la vente."
  }
  return erreur.message
}
