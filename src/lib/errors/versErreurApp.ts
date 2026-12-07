import { ConfigurationError } from '@/config/env'
import { ErreurApp, type CodeErreur } from './ErreurApp'

type ErreurPostgrest = { code?: string; message?: string; details?: string | null; status?: number }

/** Préfixes levés par les fonctions SQL (voir supabase/migrations). */
const PREFIXES_METIER: [string, CodeErreur][] = [
  ['STOCK_INSUFFISANT', 'stock_insuffisant'],
  ['STOCK_VERROUILLE', 'stock_verrouille'],
  ['STOCK_NEGATIF', 'stock_negatif'],
  ['SOUS_RESERVE', 'sous_reserve'],
  ['CONFIRMATION_REQUISE', 'confirmation_requise'],
  ['VALIDATION_ADMIN_REQUISE', 'validation_admin'],
  ['TROP_DE_COMMANDES', 'trop_de_commandes'],
  // Versements (lot 2.0) : messages précis, avant les préfixes génériques.
  ["TRANSITION_IMPOSSIBLE: l'argent reçu dépasserait", 'montant_depasse'],
  ['TRANSITION_IMPOSSIBLE: les remboursements dépasseraient', 'remboursement_depasse'],
  ['VALIDATION: reference_paiement', 'reference_requise'],
  ['REFERENCE_DEJA_UTILISEE', 'reference_deja_utilisee'],
  ['TRANSITION_IMPOSSIBLE', 'transition'],
  // Inventaire d'ouverture (lot 2.1).
  ['RESERVATIONS_EN_COURS', 'inventaire_commandes'],
  ['COMMANDES_EN_COURS', 'inventaire_commandes'],
  ['EMPLACEMENT_SECONDAIRE', 'inventaire_emplacement'],
  ['INVENTAIRE_FERME', 'inventaire_ferme'],
  ['INVENTAIRE_INCOMPLET', 'inventaire_incomplet'],
  ['VARIANTE_HORS_INVENTAIRE', 'introuvable'],
  ['ARTICLE_EN_INVENTAIRE', 'article_en_inventaire'],
  ['MOUVEMENTS_POSTERIEURS', 'mouvements_posterieurs'],
  ['CRENEAU_INDISPONIBLE', 'creneau_indisponible'],
  ['TROP_DE_RENDEZ_VOUS', 'trop_de_rendez_vous'],
  ['ANNULATION_TARDIVE', 'annulation_tardive'],
  ['RDV_EXISTANTS', 'rdv_existants'],
  ['CONTENU_INCOMPLET', 'contenu_incomplet'],
  ['CONSENTEMENT_REQUIS', 'consentement_requis'],
  ['TROP_DE_DEMANDES', 'trop_de_demandes'],
  ['BLOCAGE_INTROUVABLE', 'introuvable'],
  ['RENDEZ_VOUS_INTROUVABLE', 'introuvable'],
  ['SERVICE_INDISPONIBLE', 'introuvable'],
  ['PRODUIT_INDISPONIBLE', 'introuvable'],
  ['COMMANDE_INTROUVABLE', 'introuvable'],
  ['CLIENTE_INTROUVABLE', 'introuvable'],
  ['VENTE_INTROUVABLE', 'introuvable'],
  ['PAIEMENT_INTROUVABLE', 'introuvable'],
  ['DEPENSE_INTROUVABLE', 'introuvable'],
  ['RECEPTION_INTROUVABLE', 'introuvable'],
  ['CONFLIT_IDEMPOTENCE', 'conflit'],
  // Vente au comptoir (Phase 2) : refus précis de enregistrer_vente, avant « VALIDATION ».
  ['VALIDATION: remise au-delà', 'remise_plafond'],
  ['VALIDATION: nom de la cliente requis', 'nom_client_requis'],
  ['VALIDATION: paiement supérieur au total', 'paiement_superieur'],
  ['VALIDATION', 'validation'],
  ['ACCES_REFUSE', 'acces_refuse'],
  ['QUANTITE_INVALIDE', 'validation'],
  ['VARIANTE_INCONNUE', 'introuvable'],
  ['HISTORIQUE_IMMUABLE', 'acces_refuse'],
]

/** Codes SQLSTATE / PostgREST les plus courants. */
const CODES_SQL: Record<string, CodeErreur> = {
  '42501': 'acces_refuse', // permission refusée
  '23505': 'conflit', // unicité
  '23514': 'validation', // contrainte CHECK
  '23502': 'validation', // NOT NULL
  '23503': 'validation', // clé étrangère
  '23P01': 'creneau_indisponible', // contrainte d'exclusion (créneau déjà pris)
  '22023': 'validation',
  P0002: 'introuvable',
  PGRST116: 'introuvable',
  PGRST301: 'non_connecte',
}

/** Convertit n'importe quelle erreur (Supabase, réseau, JS) en ErreurApp affichable. */
export function versErreurApp(erreur: unknown): ErreurApp {
  if (erreur instanceof ErreurApp) return erreur
  if (erreur instanceof ConfigurationError)
    return new ErreurApp('configuration', erreur.message, { cause: erreur })

  if (erreur instanceof TypeError && /fetch|network|load failed/i.test(erreur.message)) {
    return new ErreurApp('reseau', erreur.message, { cause: erreur })
  }

  if (typeof erreur === 'object' && erreur !== null) {
    const e = erreur as ErreurPostgrest
    const message = e.message ?? ''
    for (const [prefixe, code] of PREFIXES_METIER) {
      if (message.startsWith(prefixe)) return new ErreurApp(code, message, { cause: erreur })
    }
    // Doublon bloqué par l'index (écriture simultanée) : même message que le contrôle de la fonction.
    if (message.includes('paiements_reference_mobile_unique'))
      return new ErreurApp('reference_deja_utilisee', message, { cause: erreur })
    const code = e.code ? CODES_SQL[e.code] : undefined
    if (code) return new ErreurApp(code, message, { cause: erreur })
    if (e.status === 401) return new ErreurApp('non_connecte', message, { cause: erreur })
    if (e.status === 403) return new ErreurApp('acces_refuse', message, { cause: erreur })
    if (e.status === 404) return new ErreurApp('introuvable', message, { cause: erreur })
    if (/failed to fetch|networkerror/i.test(message))
      return new ErreurApp('reseau', message, { cause: erreur })
    return new ErreurApp('inconnue', message || undefined, { cause: erreur })
  }

  return new ErreurApp('inconnue', String(erreur))
}
