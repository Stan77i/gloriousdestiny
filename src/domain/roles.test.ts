import { aRole, estRole, peut, PERMISSIONS, ROLES, type Permission, type Role } from './roles'

describe('rôles', () => {
  it('owner et admin passent partout', () => {
    expect(aRole('owner', ['stock'])).toBe(true)
    expect(aRole('admin', [])).toBe(true)
  })

  it('un rôle métier ne passe que sur son périmètre', () => {
    expect(aRole('ventes', ['stock'])).toBe(false)
    expect(aRole('stock', ['stock'])).toBe(true)
  })

  it('sans rôle, aucun accès staff', () => {
    expect(aRole(null, ['ventes'])).toBe(false)
  })

  it('valide les valeurs venant de la base', () => {
    expect(estRole('logistique')).toBe(true)
    expect(estRole('superadmin')).toBe(false)
  })
})

describe('peut() : permissions de la vente au comptoir', () => {
  it('remise au-delà du plafond : propriétaire et administration, pas la vendeuse', () => {
    expect(peut('owner', 'ventes.remise_libre')).toBe(true)
    expect(peut('admin', 'ventes.remise_libre')).toBe(true)
    expect(peut('ventes', 'ventes.remise_libre')).toBe(false)
  })

  it('correction tardive d’une vente : propriétaire seule', () => {
    expect(peut('owner', 'ventes.annuler_tardive')).toBe(true)
    expect(peut('admin', 'ventes.annuler_tardive')).toBe(false)
    expect(peut('ventes', 'ventes.annuler_tardive')).toBe(false)
  })

  it('la vendeuse vend, voit les ventes, encaisse et crée une cliente ; rien d’autre', () => {
    const accordees = PERMISSIONS.filter((p) => peut('ventes', p))
    expect(accordees).toEqual([
      'ventes.enregistrer',
      'ventes.voir',
      'paiements.enregistrer',
      'clientes.creer',
    ])
  })

  it('stock et logistique ne vendent pas ; sans rôle, rien', () => {
    expect(peut('stock', 'ventes.enregistrer')).toBe(false)
    expect(peut('logistique', 'ventes.voir')).toBe(false)
    expect(PERMISSIONS.some((p) => peut(null, p))).toBe(false)
  })
})

// ---------------------------------------------------------------------------
// Correspondance avec la fonction SQL private.peut() (dernière définition des migrations).
// ---------------------------------------------------------------------------
const MIGRATIONS = import.meta.glob<string>('../../supabase/migrations/*.sql', {
  query: '?raw',
  import: 'default',
  eager: true,
})

function definitionSql(): string {
  const fichiers = Object.keys(MIGRATIONS).sort()
  const dernier = fichiers
    .filter((f) => /function private\.peut\(/.test(MIGRATIONS[f] ?? ''))
    .at(-1)
  if (!dernier) throw new Error('private.peut() introuvable dans les migrations')
  const sql = MIGRATIONS[dernier] ?? ''
  const debut = sql.indexOf('function private.peut(')
  return sql.slice(debut, sql.indexOf('$$;', debut))
}

const listeSql = (texte: string) => [...texte.matchAll(/'([a-z_.]+)'/g)].map((m) => m[1])

/** Évalue la fonction SQL pour un rôle : lecture de ses branches CASE. */
function peutSelonSql(sql: string, role: Role, permission: string): boolean {
  if (/when r = 'owner' then true/.test(sql) && role === 'owner') return true
  const reserve = /when p_permission in \(([^)]*)\) then false/.exec(sql)
  if (reserve && listeSql(reserve[1] ?? '').includes(permission)) return false
  if (role === 'admin') return /when r = 'admin' then true/.test(sql)
  const branche = new RegExp(`when r = '${role}' then p_permission in \\(([^)]*)\\)`).exec(sql)
  return branche ? listeSql(branche[1] ?? '').includes(permission) : false
}

describe('peut() = private.peut()', () => {
  const sql = definitionSql()

  it('donne la même réponse que la base pour chaque rôle et chaque permission', () => {
    for (const role of ROLES) {
      for (const p of PERMISSIONS) {
        expect({ role, p, ok: peut(role, p) }).toEqual({ role, p, ok: peutSelonSql(sql, role, p) })
      }
    }
  })

  it('connaît toutes les permissions demandées par les fonctions SQL', () => {
    const utilisees = new Set(
      Object.values(MIGRATIONS).flatMap((t) =>
        [...t.matchAll(/private\.peut\('([a-z_.]+)'\)/g)].map((m) => m[1] ?? ''),
      ),
    )
    expect(utilisees.size).toBeGreaterThan(5)
    for (const p of utilisees) expect(PERMISSIONS).toContain(p as Permission)
  })

  it('connaît toutes les permissions accordées par la fonction SQL', () => {
    for (const p of listeSql(sql.slice(sql.indexOf('case')))) {
      if (p === 'owner' || p === 'admin' || estRole(p)) continue
      expect(PERMISSIONS).toContain(p as Permission)
    }
  })
})
