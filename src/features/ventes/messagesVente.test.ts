import { ErreurApp, MESSAGES } from '@/lib/errors/ErreurApp'
import { versErreurApp } from '@/lib/errors/versErreurApp'
import { messageRefusVente, resultatIncertain } from './messagesVente'

const refus = (message: string, code = 'P0001') =>
  messageRefusVente(versErreurApp({ message, code }))

describe('message de refus d’une vente', () => {
  it('stock insuffisant : nomme l’article et son disponible', () => {
    expect(refus('STOCK_INSUFFISANT: Lace Glue · 38 ml : 3 demandé(s), 1 disponible(s)')).toBe(
      'Stock insuffisant pour Lace Glue · 38 ml : 1 disponible, 3 demandés. Ajustez la quantité.',
    )
    expect(refus('STOCK_INSUFFISANT: Cils : 2 demandé(s), 0 disponible(s)')).toContain(
      '0 disponible, 2 demandés',
    )
    expect(refus('STOCK_INSUFFISANT: variante x')).toBe(MESSAGES.stock_insuffisant)
  })

  it('article en cours d’inventaire : explique quoi faire', () => {
    expect(refus("ARTICLE_EN_INVENTAIRE: article en cours d'inventaire")).toContain(
      "pas encore compté par l'inventaire d'ouverture",
    )
  })

  it('remise au-delà du plafond', () => {
    expect(refus('VALIDATION: remise au-delà de 20 % (autorisation)', '22023')).toBe(
      MESSAGES.remise_plafond,
    )
  })

  it('autres refus : message générique, jamais le détail technique', () => {
    expect(messageRefusVente(new ErreurApp('reseau', 'Failed to fetch'))).toBe(MESSAGES.reseau)
  })
})

describe('refus certain ou résultat incertain', () => {
  it('mode de paiement désactivé : message dédié', () => {
    expect(refus('VALIDATION: mode_paiement', '22023')).toMatch(/n’est plus accepté/)
  })

  it('réseau et erreur inattendue : incertain ; refus de la base : certain', () => {
    expect(resultatIncertain(versErreurApp(new TypeError('Failed to fetch')))).toBe(true)
    expect(resultatIncertain(new ErreurApp('inconnue'))).toBe(true)
    for (const m of [
      'STOCK_INSUFFISANT: x : 2 demandé(s), 1 disponible(s)',
      'ARTICLE_EN_INVENTAIRE',
      'VALIDATION: remise au-delà du plafond',
      'VALIDATION: reference_paiement',
      'ACCES_REFUSE',
    ]) {
      expect(resultatIncertain(versErreurApp({ message: m, code: 'P0001' }))).toBe(false)
    }
  })
})
