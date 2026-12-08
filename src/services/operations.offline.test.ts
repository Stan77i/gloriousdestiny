import { beforeEach, describe, expect, it, vi } from 'vitest'
import { listerOperations, reinitialiserStockageMemoire } from '@/features/horsligne/stockage'
import { creerCommande } from './commandes.service'
import { demanderPrestation } from './prestations.service'
import { reserverRendezVous } from './rendezvous.service'
import { operationsStock } from './stock.service'
import { enregistrerVente } from './ventes.service'

vi.mock('@/services/supabase/client', () => ({
  supabase: vi.fn(),
}))

describe('opérations métier idempotentes hors ligne', () => {
  beforeEach(() => {
    reinitialiserStockageMemoire()
    Object.defineProperty(navigator, 'onLine', { configurable: true, value: false })
  })

  it('met en file une commande publique avec son payload et sa clé', async () => {
    const resultat = await creerCommande(
      {
        cleIdempotence: 'commande-cle-1',
        cliente: { nom: 'Awa', telephone: '+237600000000' },
        adresse: { villeId: 1, quartier: 'Bonapriso', pointDeRepere: 'Marché' },
        lignes: [{ varianteId: 'variante-1', quantite: 2 }],
      },
      'public',
    )
    expect(resultat).toEqual({ statut: 'en_attente', cleIdempotence: 'commande-cle-1' })
    expect(await listerOperations('public')).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: 'commande-cle-1', type: 'commande', statut: 'en_attente' }),
      ]),
    )
  })

  it('met en file une vente et conserve l’isolation entre comptes', async () => {
    const resultat = await enregistrerVente(
      {
        lignes: [{ varianteId: 'variante-1', quantite: 1 }],
        remise: 0,
        cliente: { type: 'aucune' },
        paiements: [{ mode: 'especes', montant: 5000 }],
      },
      'vente-cle-1',
      'compte-a',
    )
    expect(resultat).toEqual({ statut: 'en_attente', cleIdempotence: 'vente-cle-1' })
    expect((await listerOperations('compte-a')).map((o) => o.id)).toContain('vente-cle-1')
    expect(await listerOperations('compte-b')).toEqual([])
  })

  it('met en file une demande de prestation et un rendez-vous publics', async () => {
    const prestation = await demanderPrestation({
      cleIdempotence: 'prestation-cle-1',
      service: 'pose',
      nom: 'Awa',
      telephone: '+237600000000',
      date: '2026-12-10',
      heure: '10:00',
    })
    const rendezVous = await reserverRendezVous({
      cleIdempotence: 'rdv-cle-1',
      serviceId: 'service-1',
      debut: '2026-12-10T10:00:00+01:00',
      cliente: { nom: 'Awa', telephone: '+237600000000' },
    })
    expect(prestation).toEqual({ statut: 'en_attente', cleIdempotence: 'prestation-cle-1' })
    expect(rendezVous).toEqual({ statut: 'en_attente', cleIdempotence: 'rdv-cle-1' })
    expect((await listerOperations('public')).map((o) => o.type)).toEqual(
      expect.arrayContaining(['prestation', 'rendez_vous']),
    )
  })

  it('met en file les ajustements, pertes et inventaires stock', async () => {
    await operationsStock.ajuster('variante-1', 2, 'Correction', 'stock-aj-1', true, 'compte-a')
    await operationsStock.perte('variante-1', 1, 'Casse', 'stock-perte-1', 'compte-a')
    await operationsStock.inventaire('variante-1', 4, 'Comptage', 'stock-inv-1', 'compte-a')
    expect((await listerOperations('compte-a')).map((o) => o.type)).toEqual(
      expect.arrayContaining(['stock_ajustement', 'stock_perte', 'stock_inventaire']),
    )
  })
})
