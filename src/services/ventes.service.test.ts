import { ErreurApp } from '@/lib/errors/ErreurApp'
import {
  corpsVente,
  enregistrerVente,
  lireVente,
  lireVenteListe,
  listerVentes,
  nettoyerRecherche,
  obtenirVente,
  VENTES_PAR_PAGE,
  venteParCle,
} from './ventes.service'

// Faux client Supabase : enregistre chaque appel, renvoie la réponse préparée.
const appels: { methode: string; args: unknown[] }[] = []
const reponse: { rpc: { data: unknown; error: unknown }; table: Record<string, unknown> } = {
  rpc: { data: null, error: null },
  table: {},
}
function constructeur(table: string) {
  const b: Record<string, unknown> = {}
  for (const m of [
    'select',
    'gte',
    'lt',
    'eq',
    'in',
    'or',
    'order',
    'range',
    'limit',
    'maybeSingle',
  ]) {
    b[m] = (...args: unknown[]) => {
      appels.push({ methode: `${table}.${m}`, args })
      return b
    }
  }
  b['then'] = (ok: (v: unknown) => unknown) => Promise.resolve(reponse.table[table]).then(ok)
  return b
}
vi.mock('@/services/supabase/client', () => ({
  supabase: () => ({
    rpc: (nom: string, args: unknown) => {
      appels.push({ methode: `rpc.${nom}`, args: [args] })
      return Promise.resolve(reponse.rpc)
    },
    from: (table: string) => constructeur(table),
  }),
}))

const ID = '11111111-1111-4111-8111-111111111111'
const ID2 = '22222222-2222-4222-8222-222222222222'

const venteBase = {
  id: ID,
  reference: 'GD-V-2026-0001',
  canal: 'comptoir',
  statut: 'validee',
  cliente: null,
  nom_client_libre: 'Awa',
  date_vente: '2026-12-07T10:00:00+00:00',
  sous_total_fcfa: 30_000,
  remise_fcfa: 3_000,
  total_fcfa: 27_000,
  montant_retourne_fcfa: 0,
  du_fcfa: 27_000,
  encaisse_fcfa: 20_000,
  reste_fcfa: 7_000,
  statut_paiement: 'partiel',
  note: null,
  motif_annulation: null,
  annulee_at: null,
  lignes: [
    {
      id: ID2,
      position: 1,
      type: 'produit',
      variante_id: ID,
      service_id: null,
      nom: 'Lace Glue · 38 ml',
      prix_catalogue_fcfa: 10_000,
      prix_unitaire_fcfa: 10_000,
      quantite: 3,
      total_ligne_fcfa: 30_000,
      remise_repartie_fcfa: 3_000,
      net_fcfa: 27_000,
      quantite_retournee: 0,
    },
  ],
  paiements: [
    {
      id: ID2,
      sens: 'encaissement',
      montant_fcfa: 20_000,
      mode: 'especes',
      mode_libelle: 'Espèces',
      reference: null,
      recu_at: '2026-12-07T10:00:00+00:00',
      statut: 'valide',
      motif_annulation: null,
    },
  ],
}

beforeEach(() => {
  appels.length = 0
  reponse.rpc = { data: null, error: null }
  reponse.table = {}
})

describe('lecture d’une vente (obtenir_vente)', () => {
  it('valide et convertit la réponse de la base', () => {
    const v = lireVente(venteBase)
    expect(v).toMatchObject({
      reference: 'GD-V-2026-0001',
      annulee: false,
      nomClientLibre: 'Awa',
      total: 27_000,
      reste: 7_000,
      statutPaiement: 'partiel',
    })
    expect(v.lignes[0]).toMatchObject({ nom: 'Lace Glue · 38 ml', quantite: 3, net: 27_000 })
    expect(v.paiements[0]).toMatchObject({ montant: 20_000, modeLibelle: 'Espèces', annule: false })
  })

  it('aucun coût d’achat n’est exposé, même si la base en renvoyait un', () => {
    const v = lireVente({
      ...venteBase,
      lignes: [{ ...venteBase.lignes[0], cout_unitaire_fcfa: 4_000 }],
    })
    expect(JSON.stringify(v)).not.toContain('cout')
  })

  it('refuse une réponse inattendue', () => {
    expect(() => lireVente({ ...venteBase, total_fcfa: '27000' })).toThrow()
    expect(() => lireVente({ ...venteBase, statut_paiement: 'inconnu' })).toThrow()
    expect(() => lireVente(null)).toThrow()
  })

  it('obtenirVente appelle la fonction de la base', async () => {
    reponse.rpc = { data: venteBase, error: null }
    await expect(obtenirVente(ID)).resolves.toMatchObject({ id: ID })
    expect(appels).toEqual([{ methode: 'rpc.obtenir_vente', args: [{ p_id: ID }] }])
  })
})

describe('enregistrement d’une vente', () => {
  const base = {
    lignes: [{ varianteId: ID, quantite: 3 }],
    remise: 3_000,
    paiements: [{ mode: 'especes', montant: 27_000 }],
  }

  it('n’envoie jamais de prix : la base applique le prix du jour', () => {
    const c = corpsVente({ ...base, cliente: { type: 'aucune' } }, 'comptoir-cle-0001')
    expect(c).toEqual({
      cle_idempotence: 'comptoir-cle-0001',
      canal: 'comptoir',
      lignes: [{ variante_id: ID, quantite: 3 }],
      remise_fcfa: 3_000,
      paiements: [{ mode: 'especes', montant_fcfa: 27_000 }],
    })
  })

  it('cliente existante, nouvelle ou nom libre', () => {
    expect(
      corpsVente({ ...base, cliente: { type: 'existante', id: ID2 } }, 'k')['cliente_id'],
    ).toBe(ID2)
    expect(
      corpsVente(
        { ...base, cliente: { type: 'nouvelle', nom: ' Awa ', telephone: '+237690000001' } },
        'k',
      )['nouvelle_cliente'],
    ).toEqual({ nom: 'Awa', telephone: '+237690000001' })
    expect(
      corpsVente({ ...base, cliente: { type: 'libre', nom: ' Awa ' } }, 'k')['nom_client'],
    ).toBe('Awa')
    expect(corpsVente({ ...base, cliente: { type: 'libre', nom: ' ' } }, 'k')).not.toHaveProperty(
      'nom_client',
    )
  })

  it('référence et note nettoyées ; vides, elles ne sont pas envoyées', () => {
    const c = corpsVente(
      {
        ...base,
        cliente: { type: 'aucune' },
        paiements: [
          { mode: 'wave', montant: 20_000, reference: ' TX42 ' },
          { mode: 'especes', montant: 7_000, reference: ' ' },
        ],
        note: '  ',
      },
      'k',
    )
    expect(c['paiements']).toEqual([
      { mode: 'wave', montant_fcfa: 20_000, reference: 'TX42' },
      { mode: 'especes', montant_fcfa: 7_000 },
    ])
    expect(c).not.toHaveProperty('note')
  })

  it('appelle enregistrer_vente et lit la vente renvoyée', async () => {
    reponse.rpc = { data: venteBase, error: null }
    const v = await enregistrerVente({ ...base, cliente: { type: 'aucune' } }, 'comptoir-cle-0001')
    expect(v.reference).toBe('GD-V-2026-0001')
    expect(appels[0]?.methode).toBe('rpc.enregistrer_vente')
  })

  it('traduit un refus de la base', async () => {
    reponse.rpc = {
      data: null,
      error: {
        code: 'P0001',
        message: 'STOCK_INSUFFISANT: Lace Glue : 3 demandé(s), 1 disponible(s)',
      },
    }
    const e = await enregistrerVente({ ...base, cliente: { type: 'aucune' } }, 'k').catch(
      (x: unknown) => x,
    )
    expect(e).toBeInstanceOf(ErreurApp)
    expect((e as ErreurApp).code).toBe('stock_insuffisant')
  })
})

describe('vente retrouvée par sa clé d’idempotence', () => {
  beforeEach(() => {
    appels.length = 0
  })

  it('lit la table par la clé, puis la vente complète', async () => {
    reponse.table['ventes'] = { data: { id: ID }, error: null }
    reponse.rpc = { data: venteBase, error: null }
    const v = await venteParCle('comptoir-abc12345')
    expect(appels.map((a) => a.methode)).toEqual([
      'ventes.select',
      'ventes.eq',
      'ventes.maybeSingle',
      'rpc.obtenir_vente',
    ])
    expect(appels[1]?.args).toEqual(['cle_idempotence', 'comptoir-abc12345'])
    expect(v?.reference).toBe('GD-V-2026-0001')
  })

  it('aucune vente avec cette clé : null, sans autre appel', async () => {
    reponse.table['ventes'] = { data: null, error: null }
    expect(await venteParCle('comptoir-abc12345')).toBeNull()
    expect(appels.some((a) => a.methode.startsWith('rpc.'))).toBe(false)
  })

  it('erreur de lecture : traduite (l’appelant reste dans l’incertitude)', async () => {
    reponse.table['ventes'] = { data: null, error: { message: 'Failed to fetch' } }
    await expect(venteParCle('comptoir-abc12345')).rejects.toMatchObject({ code: 'reseau' })
  })
})

describe('liste des ventes (lecture directe de la table)', () => {
  const ligne = {
    id: ID,
    reference: 'GD-V-2026-0001',
    statut: 'validee',
    statut_paiement: 'partiel',
    date_vente: '2026-12-07T10:00:00+00:00',
    total_fcfa: 27_000,
    montant_retourne_fcfa: 2_000,
    encaisse_fcfa: 20_000,
    nom_client_libre: null,
    cliente: { id: ID2, nom: 'Awa Diallo' },
    lignes: [{ count: 2 }],
  }

  it('convertit une ligne ; reste = dû − encaissé ; vente annulée : rien de dû', () => {
    expect(lireVenteListe(ligne)).toMatchObject({
      du: 25_000,
      reste: 5_000,
      nomCliente: 'Awa Diallo',
      clienteId: ID2,
      nbLignes: 2,
    })
    expect(lireVenteListe({ ...ligne, statut: 'annulee', encaisse_fcfa: 0 })).toMatchObject({
      annulee: true,
      du: 0,
      reste: 0,
    })
    expect(lireVenteListe({ ...ligne, cliente: null, nom_client_libre: 'Fatou' }).nomCliente).toBe(
      'Fatou',
    )
  })

  it('filtre par jour à l’heure du salon, pagine, ordonne', async () => {
    reponse.table['ventes'] = { data: [ligne], error: null, count: 120 }
    const r = await listerVentes({ du: '2026-12-07', au: '2026-12-07', page: 2 })
    expect(r).toMatchObject({ total: 120, parPage: VENTES_PAR_PAGE })
    expect(r.ventes).toHaveLength(1)
    const m = (nom: string) => appels.find((a) => a.methode === `ventes.${nom}`)?.args
    // Douala = UTC+1 : minuit du 7 décembre au salon = 6 décembre 23 h UTC.
    expect(m('gte')).toEqual(['date_vente', '2026-12-06T23:00:00.000Z'])
    expect(m('lt')).toEqual(['date_vente', '2026-12-07T23:00:00.000Z'])
    expect(m('order')).toEqual(['date_vente', { ascending: false }])
    expect(m('range')).toEqual([100, 149])
  })

  it('reste à payer : ventes validées non soldées', async () => {
    reponse.table['ventes'] = { data: [], error: null, count: 0 }
    await listerVentes({ resteAPayer: true })
    expect(appels.filter((a) => a.methode === 'ventes.eq').map((a) => a.args)).toContainEqual([
      'statut',
      'validee',
    ])
    expect(appels.find((a) => a.methode === 'ventes.in')?.args).toEqual([
      'statut_paiement',
      ['non_paye', 'partiel'],
    ])
  })

  it('recherche : référence, nom libre et clientes correspondantes', async () => {
    reponse.table['clientes'] = { data: [{ id: ID2 }], error: null }
    reponse.table['ventes'] = { data: [], error: null, count: 0 }
    await listerVentes({ recherche: 'Awa' })
    expect(appels.find((a) => a.methode === 'ventes.or')?.args).toEqual([
      `reference.ilike.%Awa%,nom_client_libre.ilike.%Awa%,cliente_id.in.(${ID2})`,
    ])
  })

  it('la recherche ne peut pas modifier le filtre', () => {
    expect(nettoyerRecherche('a,b.ilike.%x%),(c')).toBe('a b.ilike. x c')
    expect(nettoyerRecherche(undefined)).toBe('')
  })
})
