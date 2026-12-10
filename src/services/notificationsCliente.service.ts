import { z } from 'zod'
import { versErreurApp } from '@/lib/errors/versErreurApp'
import { supabase } from '@/services/supabase/client'
import type { NotifCliente } from '@/features/notifications/cliente/generer'

const schemaNotification = z.object({
  id: z.number().int().positive(),
  type: z.enum(['commande', 'paiement', 'rendez_vous', 'prestation', 'stock', 'suivi']),
  categorie: z.enum(['transactionnelle', 'engagement', 'stock']),
  priorite: z.enum(['haute', 'normale', 'basse']),
  titre: z.string(),
  corps: z.string(),
  lien: z.string().startsWith('/'),
  donnees: z.record(z.string(), z.unknown()),
  created_at: z.string(),
  lu_at: z.string().nullable(),
})

const schemaReponse = z.array(schemaNotification)
export type NotificationClientePersistante = z.infer<typeof schemaNotification>

function versTypeCliente(type: NotificationClientePersistante['type']): NotifCliente['type'] {
  if (type === 'rendez_vous' || type === 'prestation') return 'rdv'
  if (type === 'stock') return 'stock'
  if (type === 'suivi') return 'nouveaute'
  return 'commande'
}

export function versNotifCliente(n: NotificationClientePersistante): NotifCliente & {
  persistante: true
  id: number
  lue: boolean
  categorie: NotificationClientePersistante['categorie']
  priorite: NotificationClientePersistante['priorite']
} {
  return {
    cle: `serveur:${String(n.id)}`,
    type: versTypeCliente(n.type),
    titre: n.titre,
    corps: n.corps,
    lien: n.lien,
    date: n.created_at,
    persistante: true,
    id: n.id,
    lue: n.lu_at !== null,
    categorie: n.categorie,
    priorite: n.priorite,
  }
}

export async function lireNotificationsCliente(
  telephone: string,
  limite = 100,
): Promise<ReturnType<typeof versNotifCliente>[]> {
  const { data, error } = await supabase().rpc(
    'notifications_clientes_lire' as never,
    {
      p_telephone: telephone,
      p_limite: limite,
    } as never,
  )
  if (error) throw versErreurApp(error)
  return schemaReponse.parse(data).map(versNotifCliente)
}

export async function marquerNotificationsClienteLues(
  telephone: string,
  ids?: number[],
): Promise<void> {
  const { error } = await supabase().rpc(
    'notifications_clientes_marquer_lues' as never,
    {
      p_telephone: telephone,
      p_ids: ids ?? null,
    } as never,
  )
  if (error) throw versErreurApp(error)
}

/** Réveille le centre client dès qu'une notification serveur est créée ou lue. */
export function ecouterNotificationsCliente(onChangement: () => void): () => void {
  const client = supabase()
  const canal = client
    .channel('notifications-clientes')
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'notifications_clientes' },
      onChangement,
    )
    .subscribe((status) => {
      const etat = status as string
      if (etat === 'SUBSCRIBED' || etat === 'CHANNEL_ERROR' || etat === 'TIMED_OUT') {
        onChangement()
      }
    })
  return () => {
    void client.removeChannel(canal)
  }
}
