import { z } from 'zod'
import type { ClienteVente } from '@/domain/caisse'
import { STATUTS_PAIEMENT, type StatutPaiement } from '@/domain/statuts'
import { ajouterOperation } from '@/features/horsligne/stockage'
import { enregistrerExecuteur } from '@/features/horsligne/synchronisation'
import { versErreurApp } from '@/lib/errors/versErreurApp'
import { decalerJour, minuitSalon } from '@/lib/format/date'
import { supabase } from '@/services/supabase/client'
import type { Json } from '@/types/database'

/**
 * Ventes au comptoir (Phase 2). Écriture uniquement par les fonctions SQL
 * (supabase/migrations/20261206100300_ventes_paiements_depenses.sql) : prix, promotions, remise,
 * stock, paiements et droits sont calculés et contrôlés par la base. Chaque réponse est validée
 * par Zod. Aucun coût d'achat n'est jamais lu ici (obtenir_vente ne les renvoie pas).
 */

// ---------------------------------------------------------------------------
// Détail d'une vente (réponse de enregistrer_vente, obtenir_vente, annuler_vente, retourner_vente,
// ajouter_paiement et annuler_paiement sur une vente : private.resume_vente)
// ---------------------------------------------------------------------------
const schemaVente = z.object({
  id: z.uuid(),
  reference: z.string(),
  canal: z.enum(['comptoir', 'salon']),
  statut: z.enum(['validee', 'annulee']),
  cliente: z.object({ id: z.uuid(), nom: z.string(), telephone: z.string().nullable() }).nullable(),
  nom_client_libre: z.string().nullable(),
  date_vente: z.string(),
  sous_total_fcfa: z.number().int(),
  remise_fcfa: z.number().int(),
  total_fcfa: z.number().int(),
  montant_retourne_fcfa: z.number().int(),
  du_fcfa: z.number().int(),
  encaisse_fcfa: z.number().int(),
  reste_fcfa: z.number().int(),
  statut_paiement: z.enum(STATUTS_PAIEMENT),
  note: z.string().nullable(),
  motif_annulation: z.string().nullable(),
  annulee_at: z.string().nullable(),
  lignes: z.array(
    z.object({
      id: z.uuid(),
      position: z.number().int(),
      type: z.enum(['produit', 'prestation']),
      variante_id: z.uuid().nullable(),
      service_id: z.uuid().nullable(),
      nom: z.string(),
      prix_catalogue_fcfa: z.number().int(),
      prix_unitaire_fcfa: z.number().int(),
      quantite: z.number().int(),
      total_ligne_fcfa: z.number().int(),
      remise_repartie_fcfa: z.number().int(),
      net_fcfa: z.number().int(),
      quantite_retournee: z.number().int(),
    }),
  ),
  paiements: z.array(
    z.object({
      id: z.uuid(),
      sens: z.enum(['encaissement', 'remboursement']),
      montant_fcfa: z.number().int(),
      mode: z.string(),
      mode_libelle: z.string(),
      reference: z.string().nullable(),
      recu_at: z.string(),
      statut: z.enum(['valide', 'annule']),
      motif_annulation: z.string().nullable(),
    }),
  ),
})

export type LigneVente = {
  id: string
  position: number
  type: 'produit' | 'prestation'
  varianteId: string | null
  serviceId: string | null
  nom: string
  prixCatalogue: number
  prixUnitaire: number
  quantite: number
  totalLigne: number
  remiseRepartie: number
  /** Total de la ligne après sa part de remise. */
  net: number
  quantiteRetournee: number
}

export type PaiementVente = {
  id: string
  sens: 'encaissement' | 'remboursement'
  montant: number
  mode: string
  modeLibelle: string
  reference: string | null
  recuLe: string
  annule: boolean
  motifAnnulation: string | null
}

export type Vente = {
  id: string
  reference: string
  canal: 'comptoir' | 'salon'
  annulee: boolean
  cliente: { id: string; nom: string; telephone: string | null } | null
  nomClientLibre: string | null
  date: string
  sousTotal: number
  remise: number
  total: number
  retourne: number
  /** Montant dû : total − retours ; 0 si la vente est annulée. */
  du: number
  encaisse: number
  /** Reste à payer (calculé par la base). */
  reste: number
  statutPaiement: StatutPaiement
  note: string | null
  motifAnnulation: string | null
  annuleeLe: string | null
  lignes: LigneVente[]
  paiements: PaiementVente[]
}

/** Valide et convertit la réponse de la base ; lève une erreur si sa forme est inattendue. */
export function lireVente(data: unknown): Vente {
  const v = schemaVente.parse(data)
  return {
    id: v.id,
    reference: v.reference,
    canal: v.canal,
    annulee: v.statut === 'annulee',
    cliente: v.cliente,
    nomClientLibre: v.nom_client_libre,
    date: v.date_vente,
    sousTotal: v.sous_total_fcfa,
    remise: v.remise_fcfa,
    total: v.total_fcfa,
    retourne: v.montant_retourne_fcfa,
    du: v.du_fcfa,
    encaisse: v.encaisse_fcfa,
    reste: v.reste_fcfa,
    statutPaiement: v.statut_paiement,
    note: v.note,
    motifAnnulation: v.motif_annulation,
    annuleeLe: v.annulee_at,
    lignes: v.lignes.map((l) => ({
      id: l.id,
      position: l.position,
      type: l.type,
      varianteId: l.variante_id,
      serviceId: l.service_id,
      nom: l.nom,
      prixCatalogue: l.prix_catalogue_fcfa,
      prixUnitaire: l.prix_unitaire_fcfa,
      quantite: l.quantite,
      totalLigne: l.total_ligne_fcfa,
      remiseRepartie: l.remise_repartie_fcfa,
      net: l.net_fcfa,
      quantiteRetournee: l.quantite_retournee,
    })),
    paiements: v.paiements.map((p) => ({
      id: p.id,
      sens: p.sens,
      montant: p.montant_fcfa,
      mode: p.mode,
      modeLibelle: p.mode_libelle,
      reference: p.reference,
      recuLe: p.recu_at,
      annule: p.statut === 'annule',
      motifAnnulation: p.motif_annulation,
    })),
  }
}

// ---------------------------------------------------------------------------
// Enregistrer une vente
// ---------------------------------------------------------------------------
export type NouvelleVente = {
  /** Une ligne par article ; le prix n'est jamais envoyé : la base applique le prix du jour. */
  lignes: readonly { varianteId: string; quantite: number }[]
  /** Remise globale en FCFA (0 sans remise). */
  remise: number
  /** Cliente facultative. Nouvelle cliente : téléphone au format international (+237…). */
  cliente: ClienteVente
  paiements: readonly { mode: string; montant: number; reference?: string | undefined }[]
  note?: string | undefined
}

/** Corps envoyé à public.enregistrer_vente (fonction pure, testée). */
export function corpsVente(v: NouvelleVente, cle: string): { [cle: string]: Json } {
  const corps: { [cle: string]: Json } = {
    cle_idempotence: cle,
    canal: 'comptoir',
    lignes: v.lignes.map((l) => ({ variante_id: l.varianteId, quantite: l.quantite })),
    remise_fcfa: v.remise,
    paiements: v.paiements.map((p) => ({
      mode: p.mode,
      montant_fcfa: p.montant,
      ...(p.reference?.trim() ? { reference: p.reference.trim() } : {}),
    })),
  }
  const c = v.cliente
  if (c.type === 'existante') corps['cliente_id'] = c.id
  else if (c.type === 'nouvelle')
    corps['nouvelle_cliente'] = { nom: c.nom.trim(), telephone: c.telephone.trim() }
  else if (c.type === 'libre' && c.nom.trim()) corps['nom_client'] = c.nom.trim()
  if (v.note?.trim()) corps['note'] = v.note.trim()
  return corps
}

/**
 * Enregistre la vente. La clé d'idempotence (features/ventes/cleVente.ts) garantit qu'un
 * double envoi rend la même vente au lieu d'en créer une seconde.
 */
export type VenteEnAttente = { statut: 'en_attente'; cleIdempotence: string }

async function executerVente(charge: Record<string, unknown>): Promise<Vente> {
  const { data, error } = await supabase().rpc('enregistrer_vente', {
    p_vente: charge as never,
  })
  if (error) throw versErreurApp(error)
  return lireVente(data)
}

export function enregistrerVente(v: NouvelleVente, cle: string): Promise<Vente>
export function enregistrerVente(
  v: NouvelleVente,
  cle: string,
  compteId: string,
): Promise<Vente | VenteEnAttente>
export async function enregistrerVente(
  v: NouvelleVente,
  cle: string,
  compteId = '',
): Promise<Vente | VenteEnAttente> {
  const charge = corpsVente(v, cle) as Record<string, unknown>
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    await ajouterOperation({
      id: cle,
      compteId,
      type: 'vente',
      charge,
      creeLe: new Date().toISOString(),
      tentatives: 0,
      statut: 'en_attente',
    })
    return { statut: 'en_attente', cleIdempotence: cle }
  }
  return executerVente(charge)
}

enregistrerExecuteur('vente', executerVente)

export async function obtenirVente(id: string): Promise<Vente> {
  const { data, error } = await supabase().rpc('obtenir_vente', { p_id: id })
  if (error) throw versErreurApp(error)
  return lireVente(data)
}

/**
 * Vente déjà enregistrée avec cette clé d'idempotence, ou null. Simple lecture (règle d'accès
 * ventes.voir) : après une réponse perdue, on vérifie avant de renvoyer quoi que ce soit.
 */
export async function venteParCle(cle: string): Promise<Vente | null> {
  const { data, error } = await supabase()
    .from('ventes')
    .select('id')
    .eq('cle_idempotence', cle)
    .maybeSingle()
  if (error) throw versErreurApp(error)
  return data ? obtenirVente(data.id) : null
}

/** Texte du reçu, prêt à copier ou à envoyer sur WhatsApp (rédigé par la base). */
export async function recuVente(id: string): Promise<string> {
  const { data, error } = await supabase().rpc('recu_vente', { p_id: id })
  if (error) throw versErreurApp(error)
  return z.string().parse(data)
}

// ---------------------------------------------------------------------------
// Corrections : annulation, retour, paiements
// ---------------------------------------------------------------------------
export type AnnulationVente = {
  id: string
  motif: string
  cle: string
  /** Obligatoire si de l'argent a été reçu : il est rendu à la cliente. */
  modeRemboursement?: string | undefined
}

/** Libre le jour de la vente ; ensuite réservé à la propriétaire (la base le vérifie). */
export async function annulerVente(a: AnnulationVente): Promise<Vente> {
  const { data, error } = await supabase().rpc('annuler_vente', {
    p_id: a.id,
    p_motif: a.motif.trim(),
    p_cle_idempotence: a.cle,
    ...(a.modeRemboursement ? { p_mode_remboursement: a.modeRemboursement } : {}),
  })
  if (error) throw versErreurApp(error)
  return lireVente(data)
}

export type RetourVente = {
  venteId: string
  motif: string
  cle: string
  /** Obligatoire si le retour oblige à rendre de l'argent déjà reçu. */
  modeRemboursement?: string | undefined
  lignes: readonly { ligneId: string; quantite: number; remisEnStock: boolean }[]
}

export async function retournerVente(r: RetourVente): Promise<Vente> {
  const { data, error } = await supabase().rpc('retourner_vente', {
    p_retour: {
      vente_id: r.venteId,
      motif: r.motif.trim(),
      cle_idempotence: r.cle,
      ...(r.modeRemboursement ? { mode_remboursement: r.modeRemboursement } : {}),
      lignes: r.lignes.map((l) => ({
        ligne_id: l.ligneId,
        quantite: l.quantite,
        remis_en_stock: l.remisEnStock,
      })),
    },
  })
  if (error) throw versErreurApp(error)
  return lireVente(data)
}

export type PaiementComplementaire = {
  venteId: string
  montant: number
  mode: string
  reference?: string | undefined
  cle: string
}

/** « Encaisser le reste » d'une vente non soldée. */
export async function ajouterPaiementVente(p: PaiementComplementaire): Promise<Vente> {
  const { data, error } = await supabase().rpc('ajouter_paiement', {
    p_paiement: {
      vente_id: p.venteId,
      sens: 'encaissement',
      montant_fcfa: p.montant,
      mode: p.mode,
      ...(p.reference?.trim() ? { reference: p.reference.trim() } : {}),
      cle_idempotence: p.cle,
    },
  })
  if (error) throw versErreurApp(error)
  return lireVente(data)
}

/** Paiement saisi par erreur (propriétaire et administration) : il reste visible, barré. */
export async function annulerPaiementVente(
  paiementId: string,
  motif: string,
  cle: string,
): Promise<Vente> {
  const { data, error } = await supabase().rpc('annuler_paiement', {
    p_id: paiementId,
    p_motif: motif.trim(),
    p_cle_idempotence: cle,
  })
  if (error) throw versErreurApp(error)
  return lireVente(data)
}

// ---------------------------------------------------------------------------
// Liste des ventes : lecture directe de la table (règle d'accès ventes.voir), sans fonction SQL.
// ---------------------------------------------------------------------------
export const VENTES_PAR_PAGE = 50

export type FiltresVentes = {
  /** Jours calendaires AAAA-MM-JJ, à l'heure du salon, bornes comprises. */
  du?: string | undefined
  au?: string | undefined
  statut?: 'validee' | 'annulee' | undefined
  /** Ventes validées qui ne sont pas entièrement payées. */
  resteAPayer?: boolean | undefined
  /** Référence, nom ou téléphone. */
  recherche?: string | undefined
  /** Page, à partir de 0. */
  page?: number | undefined
}

const schemaLigneListe = z.object({
  id: z.uuid(),
  reference: z.string(),
  statut: z.enum(['validee', 'annulee']),
  statut_paiement: z.enum(STATUTS_PAIEMENT),
  date_vente: z.string(),
  total_fcfa: z.number().int(),
  montant_retourne_fcfa: z.number().int(),
  encaisse_fcfa: z.number().int(),
  nom_client_libre: z.string().nullable(),
  cliente: z.object({ id: z.uuid(), nom: z.string() }).nullable(),
  lignes: z.array(z.object({ count: z.number().int() })),
})

export type VenteListe = {
  id: string
  reference: string
  annulee: boolean
  statutPaiement: StatutPaiement
  date: string
  total: number
  du: number
  encaisse: number
  /** Simple différence d'affichage (dû − encaissé) ; la base fait foi dans le détail. */
  reste: number
  /** Nom de la cliente enregistrée, sinon nom libre, sinon null (cliente de passage). */
  nomCliente: string | null
  clienteId: string | null
  nbLignes: number
}

export function lireVenteListe(brut: unknown): VenteListe {
  const v = schemaLigneListe.parse(brut)
  const du = v.statut === 'annulee' ? 0 : v.total_fcfa - v.montant_retourne_fcfa
  return {
    id: v.id,
    reference: v.reference,
    annulee: v.statut === 'annulee',
    statutPaiement: v.statut_paiement,
    date: v.date_vente,
    total: v.total_fcfa,
    du,
    encaisse: v.encaisse_fcfa,
    reste: Math.max(0, du - v.encaisse_fcfa),
    nomCliente: v.cliente?.nom ?? v.nom_client_libre,
    clienteId: v.cliente?.id ?? null,
    nbLignes: v.lignes[0]?.count ?? 0,
  }
}

/** Texte de recherche sans les caractères qui ont un sens dans un filtre PostgREST. */
export function nettoyerRecherche(texte: string | undefined): string {
  return (texte ?? '')
    .replace(/[,()*%\\:"']/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 60)
}

export async function listerVentes(
  f: FiltresVentes = {},
): Promise<{ ventes: VenteListe[]; total: number; parPage: number }> {
  const page = Math.max(0, f.page ?? 0)
  let requete = supabase()
    .from('ventes')
    .select(
      'id, reference, statut, statut_paiement, date_vente, total_fcfa, montant_retourne_fcfa, encaisse_fcfa, nom_client_libre, cliente:clientes(id, nom), lignes:vente_lignes(count)',
      { count: 'exact' },
    )
  if (f.du) requete = requete.gte('date_vente', minuitSalon(f.du))
  if (f.au) requete = requete.lt('date_vente', minuitSalon(decalerJour(f.au, 1)))
  if (f.statut) requete = requete.eq('statut', f.statut)
  if (f.resteAPayer)
    requete = requete.eq('statut', 'validee').in('statut_paiement', ['non_paye', 'partiel'])

  const recherche = nettoyerRecherche(f.recherche)
  if (recherche) {
    // Clientes dont le nom ou le téléphone correspond (au plus 50), puis ventes liées.
    const { data: clientes, error: e } = await supabase()
      .from('clientes')
      .select('id')
      .or(`nom.ilike.%${recherche}%,telephone.ilike.%${recherche.replace(/\s/g, '')}%`)
      .limit(50)
    if (e) throw versErreurApp(e)
    const conditions = [`reference.ilike.%${recherche}%`, `nom_client_libre.ilike.%${recherche}%`]
    if (clientes.length) conditions.push(`cliente_id.in.(${clientes.map((c) => c.id).join(',')})`)
    requete = requete.or(conditions.join(','))
  }

  const debut = page * VENTES_PAR_PAGE
  const { data, error, count } = await requete
    .order('date_vente', { ascending: false })
    .range(debut, debut + VENTES_PAR_PAGE - 1)
  if (error) throw versErreurApp(error)
  return {
    ventes: (data as unknown[]).map(lireVenteListe),
    total: count ?? 0,
    parPage: VENTES_PAR_PAGE,
  }
}
