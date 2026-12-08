import { z } from 'zod'
import { STATUTS_COMMANDE, STATUTS_PAIEMENT } from '@/domain/statuts'
import { ajouterOperation } from '@/features/horsligne/stockage'
import { enregistrerExecuteur } from '@/features/horsligne/synchronisation'
import { versErreurApp } from '@/lib/errors/versErreurApp'
import { supabase } from '@/services/supabase/client'

/**
 * Versements reçus sur les commandes en ligne (lot 2.0).
 * Aucun paiement en ligne : la cliente règle l'entreprise hors application (espèces, Wave,
 * Orange Money…) après l'échange WhatsApp ; le personnel enregistre ici l'argent réellement reçu.
 * Tous les calculs (dû, reçu, solde, trop-perçu) et toutes les autorisations sont faits par la base
 * (supabase/migrations/20261207090000_lot_2_0_encaissements.sql).
 */

const schemaMode = z.object({
  code: z.string(),
  libelle: z.string(),
  exige_reference: z.boolean(),
})

export type ModeVersement = { code: string; libelle: string; exigeReference: boolean }

/** Modes de paiement ACTIFS, dans l'ordre choisi par la propriétaire (table modes_paiement). */
export async function listerModesActifs(): Promise<ModeVersement[]> {
  const { data, error } = await supabase()
    .from('modes_paiement')
    .select('code, libelle, exige_reference')
    .eq('actif', true)
    .order('ordre')
  if (error) throw versErreurApp(error)
  return z
    .array(schemaMode)
    .parse(data)
    .map((m) => ({ code: m.code, libelle: m.libelle, exigeReference: m.exige_reference }))
}

const schemaEtat = z.object({
  commande_id: z.uuid(),
  statut: z.enum(STATUTS_COMMANDE),
  statut_paiement: z.enum(STATUTS_PAIEMENT),
  total_fcfa: z.number().int(),
  retourne_fcfa: z.number().int(),
  du_fcfa: z.number().int(),
  encaisse_fcfa: z.number().int(),
  rembourse_fcfa: z.number().int(),
  recu_fcfa: z.number().int(),
  solde_fcfa: z.number().int(),
  trop_percu_fcfa: z.number().int(),
  peut_encaisser: z.boolean(),
  peut_rembourser: z.boolean(),
  peut_annuler: z.boolean(),
  versements: z.array(
    z.object({
      id: z.uuid(),
      sens: z.enum(['encaissement', 'remboursement']),
      montant_fcfa: z.number().int(),
      mode: z.string(),
      mode_libelle: z.string(),
      reference: z.string().nullable(),
      recu_at: z.string(),
      statut: z.enum(['valide', 'annule']),
      origine: z.enum(['app', 'reprise']),
      motif_annulation: z.string().nullable(),
      annule_at: z.string().nullable(),
      auteur: z.string().nullable(),
    }),
  ),
})

export type Versement = {
  id: string
  sens: 'encaissement' | 'remboursement'
  montant: number
  mode: string
  modeLibelle: string
  reference: string | null
  recuLe: string
  annule: boolean
  motifAnnulation: string | null
  auteur: string | null
}

export type EtatVersements = {
  commandeId: string
  statut: (typeof STATUTS_COMMANDE)[number]
  statutPaiement: (typeof STATUTS_PAIEMENT)[number]
  total: number
  retourne: number
  /** Montant dû : total − articles retournés ; 0 si la commande est annulée. */
  du: number
  encaisse: number
  rembourse: number
  /** Argent conservé : versements reçus − remboursements (versements annulés exclus). */
  recu: number
  /** Reste à recevoir (jamais négatif). */
  solde: number
  /** Argent reçu au-delà du dû (annulation, retour) : à rendre à la cliente. */
  tropPercu: number
  peutEncaisser: boolean
  peutRembourser: boolean
  peutAnnuler: boolean
  versements: Versement[]
}

export async function etatVersements(commandeId: string): Promise<EtatVersements> {
  const { data, error } = await supabase().rpc('paiements_commande', { p_id: commandeId })
  if (error) throw versErreurApp(error)
  const e = schemaEtat.parse(data)
  return {
    commandeId: e.commande_id,
    statut: e.statut,
    statutPaiement: e.statut_paiement,
    total: e.total_fcfa,
    retourne: e.retourne_fcfa,
    du: e.du_fcfa,
    encaisse: e.encaisse_fcfa,
    rembourse: e.rembourse_fcfa,
    recu: e.recu_fcfa,
    solde: e.solde_fcfa,
    tropPercu: e.trop_percu_fcfa,
    peutEncaisser: e.peut_encaisser,
    peutRembourser: e.peut_rembourser,
    peutAnnuler: e.peut_annuler,
    versements: e.versements.map((v) => ({
      id: v.id,
      sens: v.sens,
      montant: v.montant_fcfa,
      mode: v.mode,
      modeLibelle: v.mode_libelle,
      reference: v.reference,
      recuLe: v.recu_at,
      annule: v.statut === 'annule',
      motifAnnulation: v.motif_annulation,
      auteur: v.auteur,
    })),
  }
}

export type NouveauVersement = {
  compteId: string
  commandeId: string
  sens: 'encaissement' | 'remboursement'
  montant: number
  mode: string
  reference?: string | undefined
  /** Clé d'idempotence : un double clic ou un renvoi réseau n'enregistre qu'un versement. */
  cle: string
}

export type VersementEnAttente = { statut: 'en_attente'; cleIdempotence: string }

function chargeVersement(v: NouveauVersement): Record<string, unknown> {
  return {
    commande_id: v.commandeId,
    sens: v.sens,
    montant_fcfa: v.montant,
    mode: v.mode,
    ...(v.reference?.trim() ? { reference: v.reference.trim() } : {}),
    cle_idempotence: v.cle,
  }
}

async function executerVersement(charge: Record<string, unknown>): Promise<unknown> {
  const { data, error } = await supabase().rpc('ajouter_paiement', {
    p_paiement: charge as never,
  })
  if (error) throw versErreurApp(error)
  return data
}

/** Enregistre un versement reçu (ou un remboursement, réservé à la propriétaire et à l'administration). */
export async function enregistrerVersement(v: NouveauVersement): Promise<unknown> {
  const charge = chargeVersement(v)
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    await ajouterOperation({
      id: v.cle,
      compteId: v.compteId,
      type: 'versement',
      charge,
      creeLe: new Date().toISOString(),
      tentatives: 0,
      statut: 'en_attente',
    })
    return { statut: 'en_attente', cleIdempotence: v.cle }
  }
  return executerVersement(charge)
}

enregistrerExecuteur('versement', executerVersement)

/** Annule un versement saisi par erreur (propriétaire et administration) : il reste visible, barré. */
export async function annulerVersement(id: string, motif: string, cle: string): Promise<void> {
  const { error } = await supabase().rpc('annuler_paiement', {
    p_id: id,
    p_motif: motif,
    p_cle_idempotence: cle,
  })
  if (error) throw versErreurApp(error)
}
