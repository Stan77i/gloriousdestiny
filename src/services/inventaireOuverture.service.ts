import { z } from 'zod'
import { versErreurApp } from '@/lib/errors/versErreurApp'
import { supabase } from '@/services/supabase/client'

/**
 * Inventaire d'ouverture (lot 2.1) : remplace le stock provisoire par les quantités réellement comptées.
 * Réservé à la propriétaire et à l'administration. Toute écriture passe par les fonctions SQL
 * (supabase/migrations/20261208090000_lot_2_1_inventaire_ouverture.sql) : chaque quantité laisse
 * un mouvement de stock motivé, rien n'est modifié directement dans les tables.
 */

const schemaLigne = z.object({
  variante_id: z.uuid(),
  produit: z.string(),
  libelle: z.string(),
  sku: z.string(),
  publie: z.boolean(),
  stock_provisoire: z.number().int(),
  physique: z.number().int(),
  reserve: z.number().int(),
  disponible: z.number().int(),
  quantite_comptee: z.number().int().nullable(),
  compte_at: z.string().nullable(),
  compte_par: z.string().nullable(),
  statut: z.enum(['a_inventorier', 'inventorie', 'hors_inventaire']),
  remise_a_zero: z.boolean(),
  cout_connu: z.boolean(),
  cout_unitaire_fcfa: z.number().int().nullable(),
  cout_estime: z.boolean().nullable(),
  saisies: z.number().int(),
})

const schemaEtat = z.object({
  etat: z.enum(['a_preparer', 'en_cours', 'cloture']),
  ouvert_at: z.string().nullable(),
  ouvert_par: z.string().nullable(),
  cloture_at: z.string().nullable(),
  reouvertures: z.number().int(),
  motif_reouverture: z.string().nullable(),
  unites_provisoires: z.number().int().nullable(),
  controles: z.object({
    reservations: z.number().int(),
    commandes_a_traiter: z.number().int(),
    emplacements_secondaires: z.number().int(),
  }),
  lignes: z.array(schemaLigne),
})

export type LigneInventaire = {
  varianteId: string
  produit: string
  libelle: string
  sku: string
  publie: boolean
  /** Ancien stock provisoire (non fiable), figé au démarrage de la séance. */
  stockProvisoire: number
  physique: number
  reserve: number
  disponible: number
  /** null : article encore « à inventorier ». */
  quantiteComptee: number | null
  compteLe: string | null
  comptePar: string | null
  inventorie: boolean
  coutConnu: boolean
  /** Visible seulement pour les rôles autorisés à voir les coûts ; null sinon ou si inconnu. */
  coutUnitaire: number | null
  saisies: number
}

export type EtatInventaire = {
  etat: 'a_preparer' | 'en_cours' | 'cloture'
  ouvertLe: string | null
  ouvertPar: string | null
  clotureLe: string | null
  /** Nombre de réouvertures après clôture, et motif de la dernière. */
  reouvertures: number
  motifReouverture: string | null
  unitesProvisoires: number | null
  controles: { reservations: number; commandesATraiter: number; emplacementsSecondaires: number }
  lignes: LigneInventaire[]
}

const versLigne = (l: z.infer<typeof schemaLigne>): LigneInventaire => ({
  varianteId: l.variante_id,
  produit: l.produit,
  libelle: l.libelle,
  sku: l.sku,
  publie: l.publie,
  stockProvisoire: l.stock_provisoire,
  physique: l.physique,
  reserve: l.reserve,
  disponible: l.disponible,
  quantiteComptee: l.quantite_comptee,
  compteLe: l.compte_at,
  comptePar: l.compte_par,
  inventorie: l.statut === 'inventorie',
  coutConnu: l.cout_connu,
  coutUnitaire: l.cout_unitaire_fcfa,
  saisies: l.saisies,
})

function versEtat(data: unknown): EtatInventaire {
  const e = schemaEtat.parse(data)
  return {
    etat: e.etat,
    ouvertLe: e.ouvert_at,
    ouvertPar: e.ouvert_par,
    clotureLe: e.cloture_at,
    reouvertures: e.reouvertures,
    motifReouverture: e.motif_reouverture,
    unitesProvisoires: e.unites_provisoires,
    controles: {
      reservations: e.controles.reservations,
      commandesATraiter: e.controles.commandes_a_traiter,
      emplacementsSecondaires: e.controles.emplacements_secondaires,
    },
    lignes: e.lignes.map(versLigne),
  }
}

export async function chargerInventaire(): Promise<EtatInventaire> {
  const { data, error } = await supabase().rpc('inventaire_ouverture')
  if (error) throw versErreurApp(error)
  return versEtat(data)
}

/**
 * Démarre la séance : contrôles, stock provisoire figé, remise à zéro motivée de chaque article,
 * le tout en une transaction. La clé rend l'appel sans effet s'il est rejoué (double clic, réseau).
 */
export async function ouvrirInventaire(cle: string): Promise<EtatInventaire> {
  const { data, error } = await supabase().rpc('ouvrir_inventaire_ouverture', {
    p_cle_idempotence: cle,
  })
  if (error) throw versErreurApp(error)
  return versEtat(data)
}

export type SaisieInventaire = {
  varianteId: string
  quantite: number
  /** Absent : coût inconnu, rien n'est enregistré. */
  coutUnitaire?: number | undefined
  cle: string
}

export async function saisirInventaire(s: SaisieInventaire): Promise<LigneInventaire> {
  const { data, error } = await supabase().rpc('saisir_inventaire_ouverture', {
    p: {
      variante_id: s.varianteId,
      quantite: s.quantite,
      ...(s.coutUnitaire !== undefined ? { cout_unitaire_fcfa: s.coutUnitaire } : {}),
      cle_idempotence: s.cle,
    },
  })
  if (error) throw versErreurApp(error)
  return versLigne(schemaLigne.parse(data))
}

export async function cloturerInventaire(): Promise<EtatInventaire> {
  const { data, error } = await supabase().rpc('cloturer_inventaire_ouverture')
  if (error) throw versErreurApp(error)
  return versEtat(data)
}

/** Réouverture après clôture : motif obligatoire, tracé. */
export async function rouvrirInventaire(motif: string): Promise<EtatInventaire> {
  const { data, error } = await supabase().rpc('rouvrir_inventaire_ouverture', { p_motif: motif })
  if (error) throw versErreurApp(error)
  return versEtat(data)
}

/** Site public : une séance d'inventaire est-elle en cours ? (bandeau d'information) */
export async function inventaireEnCours(): Promise<boolean> {
  const { data, error } = await supabase().rpc('inventaire_en_cours')
  if (error) throw versErreurApp(error)
  return z.boolean().parse(data)
}

/** Personnel : articles encore à compter pendant une séance (bloqués sur l'écran Stock habituel). */
export async function articlesACompter(): Promise<string[]> {
  const { data, error } = await supabase().rpc('inventaire_ouverture_a_compter')
  if (error) throw versErreurApp(error)
  return z.array(z.string()).parse(data)
}
