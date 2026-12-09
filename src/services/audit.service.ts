import { z } from 'zod'
import { versErreurApp } from '@/lib/errors/versErreurApp'
import { supabase } from '@/services/supabase/client'

export const MODULES_JOURNAL = [
  'catalogue',
  'stock',
  'commandes',
  'ventes',
  'finances',
  'clientes',
  'prestations',
  'agenda',
  'equipe',
  'parametres',
  'contenus',
  'marketing',
  'notifications',
  'autres',
] as const
export type ModuleJournal = (typeof MODULES_JOURNAL)[number]
export type VueJournal = 'nouvelles' | 'consultees' | 'complet'
export type SourceJournal = 'audit' | 'stock'

const schemaEvenement = z.object({
  source: z.enum(['audit', 'stock']),
  evenement_id: z.string(),
  action: z.string(),
  module: z.string(),
  entite: z.string(),
  entite_id: z.string().nullable(),
  auteur_id: z.string().nullable(),
  auteur_nom: z.string().nullable(),
  origine: z.enum(['humaine', 'systeme', 'indeterminee']),
  avant: z.json().nullable(),
  apres: z.json().nullable(),
  created_at: z.string(),
  lu_at: z.string().nullable(),
})
export type EvenementJournal = z.infer<typeof schemaEvenement>

const schemaAuteur = z.object({ id: z.string(), nom: z.string() })
const schemaReponse = z.object({
  total: z.number().int().nonnegative(),
  page: z.number().int().positive(),
  limite: z.number().int().positive(),
  evenements: z.array(schemaEvenement),
  auteurs: z.array(schemaAuteur),
})
export type ReponseJournal = z.infer<typeof schemaReponse>

export type FiltresJournal = {
  vue: VueJournal
  module: ModuleJournal | ''
  auteur: string
  du: string
  au: string
  recherche: string
  page: number
}

export const FILTRES_JOURNAL_VIDES: FiltresJournal = {
  vue: 'nouvelles',
  module: '',
  auteur: '',
  du: '',
  au: '',
  recherche: '',
  page: 1,
}

export async function lireJournal(f: FiltresJournal): Promise<ReponseJournal> {
  const { data, error } = await supabase().rpc('journal_centralise', {
    p_vue: f.vue,
    p_module: f.module || null,
    p_auteur: f.auteur || null,
    p_du: f.du || null,
    p_au: f.au || null,
    p_recherche: f.recherche || null,
    p_page: f.page,
    p_limite: 30,
  })
  if (error) throw versErreurApp(error)
  return schemaReponse.parse(data)
}

export async function marquerJournalConsulte(e: {
  source: SourceJournal
  evenementId: string
}): Promise<void> {
  const { error } = await supabase().rpc('journal_marquer_consulte', {
    p_source: e.source,
    p_evenement_id: e.evenementId,
  })
  if (error) throw versErreurApp(error)
}

/** Réveille les vues du journal à l’arrivée d’un événement ou d’un changement de lecture. */
export function ecouterJournal(onChangement: () => void): () => void {
  const client = supabase()
  const canal = client
    .channel('journal-centralise')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'audit_logs' }, onChangement)
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'mouvements_stock' },
      onChangement,
    )
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'audit_logs_lues' },
      onChangement,
    )
    .subscribe()
  return () => {
    void client.removeChannel(canal)
  }
}

export const LIBELLES_MODULE_JOURNAL: Record<ModuleJournal, string> = {
  catalogue: 'Catalogue et prix',
  stock: 'Stock et inventaire',
  commandes: 'Commandes',
  ventes: 'Ventes',
  finances: 'Finances',
  clientes: 'Clientes et fournisseurs',
  prestations: 'Prestations',
  agenda: 'Agenda',
  equipe: 'Équipe et rôles',
  parametres: 'Paramètres',
  contenus: 'Contenus',
  marketing: 'Marketing',
  notifications: 'Préférences de notifications',
  autres: 'Autres',
}

export const LIBELLES_ACTION_JOURNAL: Record<string, string> = {
  insert: 'Ajout',
  update: 'Modification',
  delete: 'Suppression',
  entree: 'Entrée de stock',
  reservation: 'Réservation de stock',
  annulation_reservation: 'Annulation de réservation',
  vente: 'Sortie pour vente',
  vente_comptoir: 'Vente au comptoir',
  retour: 'Retour en stock',
  perte: 'Perte de stock',
  correction: 'Correction de stock',
  transfert: 'Transfert de stock',
  livraison: 'Livraison',
  usage_prestation: 'Utilisation en prestation',
  don: 'Don de stock',
  endommage: 'Article endommagé',
}

export function libelleActionJournal(action: string): string {
  return LIBELLES_ACTION_JOURNAL[action] ?? action.replaceAll('_', ' ')
}
