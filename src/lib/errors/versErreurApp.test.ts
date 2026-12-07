import { ConfigurationError } from '@/config/env'
import { MESSAGES } from './ErreurApp'
import { versErreurApp } from './versErreurApp'

describe('versErreurApp', () => {
  it('reconnaît les erreurs métier levées par les fonctions SQL', () => {
    expect(versErreurApp({ message: 'STOCK_INSUFFISANT: variante x', code: 'P0001' }).code).toBe(
      'stock_insuffisant',
    )
    expect(versErreurApp({ message: 'ACCES_REFUSE', code: '42501' }).code).toBe('acces_refuse')
  })

  it('traduit les codes SQL courants', () => {
    expect(versErreurApp({ code: '23505', message: 'duplicate key' }).code).toBe('conflit')
    expect(versErreurApp({ code: '23P01', message: 'exclusion' }).code).toBe('creneau_indisponible')
    expect(versErreurApp({ code: '23514', message: 'check' }).code).toBe('validation')
    expect(versErreurApp({ code: 'PGRST116', message: 'no rows' }).code).toBe('introuvable')
  })

  it('détecte les coupures réseau', () => {
    expect(versErreurApp(new TypeError('Failed to fetch')).code).toBe('reseau')
  })

  it('reconnaît une configuration invalide', () => {
    expect(versErreurApp(new ConfigurationError('x')).code).toBe('configuration')
  })

  it("n'expose jamais le message technique", () => {
    const erreur = versErreurApp({ code: 'XX000', message: 'relation "secret" does not exist' })
    expect(erreur.message).toBe(MESSAGES.inconnue)
    expect(erreur.detail).toContain('secret')
  })
})

describe('erreurs du commerce', () => {
  it('reconnaît les refus métier de la commande', () => {
    expect(versErreurApp({ message: 'TROP_DE_COMMANDES', code: 'P0001' }).code).toBe(
      'trop_de_commandes',
    )
    expect(versErreurApp({ message: 'TRANSITION_IMPOSSIBLE: x', code: 'P0001' }).code).toBe(
      'transition',
    )
    expect(versErreurApp({ message: 'VALIDATION: telephone', code: '22023' }).code).toBe(
      'validation',
    )
    const e = versErreurApp({ message: 'STOCK_INSUFFISANT: Lace Glue', code: 'P0001' })
    expect(e.code).toBe('stock_insuffisant')
    expect(e.detail).toContain('Lace Glue')
  })
})

describe('erreurs des rendez-vous', () => {
  it('reconnaît les refus métier de la réservation', () => {
    expect(versErreurApp({ message: 'CRENEAU_INDISPONIBLE', code: 'P0001' }).code).toBe(
      'creneau_indisponible',
    )
    expect(versErreurApp({ message: 'TROP_DE_RENDEZ_VOUS', code: 'P0001' }).code).toBe(
      'trop_de_rendez_vous',
    )
    expect(versErreurApp({ message: 'ANNULATION_TARDIVE', code: 'P0001' }).code).toBe(
      'annulation_tardive',
    )
    expect(versErreurApp({ message: 'RDV_EXISTANTS: 2', code: 'P0001' }).code).toBe('rdv_existants')
  })
})

describe('erreurs des ventes en boutique (phase 1)', () => {
  it('reconnaît les éléments introuvables des ventes, paiements et dépenses', () => {
    for (const prefixe of ['VENTE_INTROUVABLE', 'PAIEMENT_INTROUVABLE', 'DEPENSE_INTROUVABLE']) {
      expect(versErreurApp({ message: prefixe, code: 'P0002' }).code).toBe('introuvable')
    }
  })
  it('signale une clé de rejeu déjà utilisée pour une autre opération', () => {
    expect(versErreurApp({ message: 'CONFLIT_IDEMPOTENCE: identifiant', code: '23505' }).code).toBe(
      'conflit',
    )
  })
  it('garde le détail du refus de remise', () => {
    const e = versErreurApp({ message: 'ACCES_REFUSE: remise au-dela de 20 %', code: '42501' })
    expect(e.code).toBe('acces_refuse')
    expect(e.detail).toContain('20 %')
  })
})

describe('erreurs des versements (lot 2.0)', () => {
  it('donne un message précis pour chaque refus de versement', () => {
    expect(
      versErreurApp({
        message: "TRANSITION_IMPOSSIBLE: l'argent reçu dépasserait le montant dû (30 000 FCFA)",
        code: 'P0001',
      }).code,
    ).toBe('montant_depasse')
    expect(
      versErreurApp({
        message: "TRANSITION_IMPOSSIBLE: les remboursements dépasseraient l'argent reçu",
        code: 'P0001',
      }).code,
    ).toBe('remboursement_depasse')
    expect(versErreurApp({ message: 'VALIDATION: reference_paiement', code: '22023' }).code).toBe(
      'reference_requise',
    )
    expect(
      versErreurApp({ message: 'REFERENCE_DEJA_UTILISEE: WV-1 déjà enregistrée', code: '23505' })
        .code,
    ).toBe('reference_deja_utilisee')
  })
  it('reconnaît le doublon bloqué par l’index lors d’une écriture simultanée', () => {
    expect(
      versErreurApp({
        message:
          'duplicate key value violates unique constraint "paiements_reference_mobile_unique"',
        code: '23505',
      }).code,
    ).toBe('reference_deja_utilisee')
  })
  it('garde les autres transitions refusées', () => {
    expect(
      versErreurApp({
        message: 'TRANSITION_IMPOSSIBLE: commande annulee : encaissement impossible',
        code: 'P0001',
      }).code,
    ).toBe('transition')
    expect(versErreurApp({ message: 'VALIDATION: mode_paiement', code: '22023' }).code).toBe(
      'validation',
    )
  })
})

describe('erreurs de la vente au comptoir', () => {
  it('reconnaît les refus précis de enregistrer_vente', () => {
    const v = (message: string) => versErreurApp({ message, code: '22023' }).code
    expect(v('VALIDATION: remise au-delà de 20 % (autorisation de la propriétaire requise)')).toBe(
      'remise_plafond',
    )
    expect(v('VALIDATION: nom de la cliente requis pour une vente non soldée')).toBe(
      'nom_client_requis',
    )
    expect(v('VALIDATION: paiement supérieur au total (10 000 FCFA)')).toBe('paiement_superieur')
    expect(v('VALIDATION: remise supérieure au montant')).toBe('validation')
  })

  it('stock insuffisant : le détail garde l’article et le disponible', () => {
    const e = versErreurApp({
      message: 'STOCK_INSUFFISANT: Lace Glue : 3 demandé(s), 1 disponible(s)',
      code: 'P0001',
    })
    expect(e.code).toBe('stock_insuffisant')
    expect(e.detail).toContain('1 disponible')
  })
})
