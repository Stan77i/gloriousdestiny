/**
 * Rôles du personnel. Miroir de la contrainte CHECK de public.profiles.
 * L'autorisation réelle est appliquée par la base (RLS + fonctions) ; ce module
 * ne sert qu'à adapter l'interface (masquer ce qui serait refusé).
 */
export const ROLES = ['owner', 'admin', 'ventes', 'stock', 'logistique'] as const
export type Role = (typeof ROLES)[number]

export const LIBELLES_ROLES: Record<Role, string> = {
  owner: 'Propriétaire',
  admin: 'Administration',
  ventes: 'Ventes',
  stock: 'Stock',
  logistique: 'Logistique',
}

export function estRole(valeur: unknown): valeur is Role {
  return typeof valeur === 'string' && (ROLES as readonly string[]).includes(valeur)
}

/**
 * Coûts d'achat, marges et données financières : propriétaire et administration seulement
 * (même règle que private.peut('couts.voir') / 'couts.modifier').
 */
export function voitCouts(role: Role | null): boolean {
  return role === 'owner' || role === 'admin'
}

/**
 * Permissions nommées : copie exacte de private.peut()
 * (supabase/migrations/20261206100000_permissions.sql). Un test relit la fonction SQL et
 * vérifie la correspondance. Sert uniquement à masquer un bouton : la base refuse de toute façon.
 */
export const PERMISSIONS = [
  'ventes.enregistrer',
  'ventes.voir',
  'ventes.remise_libre',
  'ventes.annuler_tardive',
  'paiements.enregistrer',
  'paiements.rembourser',
  'paiements.annuler',
  'clientes.creer',
  'stock.sortir',
  'approvisionnements.enregistrer',
  'couts.voir',
  'couts.modifier',
  'finances.voir',
  'depenses.enregistrer',
  'parametres.remise',
] as const
export type Permission = (typeof PERMISSIONS)[number]

/** Réservé à la propriétaire, même pour l'administration. */
export const PERMISSIONS_PROPRIETAIRE: readonly Permission[] = [
  'ventes.annuler_tardive',
  'parametres.remise',
]

/** Ce que chaque rôle employé reçoit (owner : tout ; admin : tout sauf PERMISSIONS_PROPRIETAIRE). */
export const PERMISSIONS_ROLES: Record<'ventes' | 'stock' | 'logistique', readonly Permission[]> = {
  ventes: ['ventes.enregistrer', 'ventes.voir', 'paiements.enregistrer', 'clientes.creer'],
  stock: ['stock.sortir', 'approvisionnements.enregistrer'],
  logistique: ['paiements.enregistrer'],
}

export function peut(role: Role | null, permission: Permission): boolean {
  if (role === null) return false
  if (role === 'owner') return true
  if (PERMISSIONS_PROPRIETAIRE.includes(permission)) return false
  if (role === 'admin') return true
  return PERMISSIONS_ROLES[role].includes(permission)
}

/** Même règle que private.a_role : owner et admin ont tous les droits du personnel. */
export function aRole(role: Role | null, autorises: readonly Role[]): boolean {
  if (role === null) return false
  return role === 'owner' || role === 'admin' || autorises.includes(role)
}
