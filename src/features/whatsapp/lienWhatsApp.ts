import type { ParametresPublics } from '@/services/parametres.service'

/**
 * Lien vers la boutique sur WhatsApp.
 * - Avec le numéro (paramètre `whatsapp_numero`) : wa.me/<numéro>?text=<message pré-rempli>.
 * - Avec seulement le lien court (`wa.me/message/…`) : WhatsApp n'accepte pas de texte ;
 *   le lien s'ouvre sans message (voir ARCHITECTURE.md, section H).
 */
export function lienWhatsApp(
  parametres: Pick<ParametresPublics, 'whatsapp_numero' | 'whatsapp_lien'> | undefined,
  message?: string,
): { url: string; preRempli: boolean } | null {
  if (!parametres) return null
  if (parametres.whatsapp_numero) {
    const numero = parametres.whatsapp_numero.replace(/^\+/, '')
    const texte = message ? `?text=${encodeURIComponent(message)}` : ''
    return { url: `https://wa.me/${numero}${texte}`, preRempli: Boolean(message) }
  }
  if (parametres.whatsapp_lien) return { url: parametres.whatsapp_lien, preRempli: false }
  return null
}

/**
 * Lien pour écrire À LA CLIENTE (reçu d'une vente au comptoir), et non à la boutique.
 * - Téléphone connu (format international, ex. « +237690000001 ») : la conversation avec elle
 *   s'ouvre, message pré-rempli.
 * - Sans téléphone (ou numéro illisible) : WhatsApp demande de choisir le contact.
 */
export function lienWhatsAppCliente(telephone: string | null | undefined, message: string): string {
  const numero = /^\+[1-9]\d{7,14}$/.test(telephone?.trim() ?? '')
    ? (telephone ?? '').trim().slice(1)
    : ''
  return `https://wa.me/${numero}?text=${encodeURIComponent(message)}`
}
