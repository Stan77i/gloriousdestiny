import type { LigneVente, PaiementVente, Vente } from '@/services/ventes.service'

/** Données de test : une vente telle qu'obtenir_vente la renvoie. */
export function venteTest(partiel: Partial<Vente> = {}): Vente {
  return {
    id: '0b6f5a52-1d2e-4c1a-9a51-6f1c2a3b4d5e',
    reference: 'VTE-2612-0007',
    canal: 'comptoir',
    annulee: false,
    cliente: null,
    nomClientLibre: null,
    date: '2026-12-07T10:00:00Z',
    sousTotal: 30_000,
    remise: 0,
    total: 30_000,
    retourne: 0,
    du: 30_000,
    encaisse: 30_000,
    reste: 0,
    statutPaiement: 'paye',
    note: null,
    motifAnnulation: null,
    annuleeLe: null,
    lignes: [ligneTest()],
    paiements: [paiementTest()],
    ...partiel,
  }
}

export function ligneTest(partiel: Partial<LigneVente> = {}): LigneVente {
  return {
    id: 'l1',
    position: 1,
    type: 'produit',
    varianteId: 'v1',
    serviceId: null,
    nom: 'Perruque Body Wave · 22 pouces',
    prixCatalogue: 15_000,
    prixUnitaire: 15_000,
    quantite: 2,
    totalLigne: 30_000,
    remiseRepartie: 0,
    net: 30_000,
    quantiteRetournee: 0,
    ...partiel,
  }
}

export function paiementTest(partiel: Partial<PaiementVente> = {}): PaiementVente {
  return {
    id: 'p1',
    sens: 'encaissement',
    montant: 30_000,
    mode: 'especes',
    modeLibelle: 'Espèces',
    reference: null,
    recuLe: '2026-12-07T10:00:00Z',
    annule: false,
    motifAnnulation: null,
    ...partiel,
  }
}
