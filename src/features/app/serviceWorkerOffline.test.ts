import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const sw = readFileSync(resolve(process.cwd(), 'public/sw.js'), 'utf8')
const offline = readFileSync(resolve(process.cwd(), 'public/offline.html'), 'utf8')

describe('contrat du Service Worker offline', () => {
  it('précharge une page de repli autonome', () => {
    expect(sw).toContain("const HORS_LIGNE = new URL('offline.html', self.location).href")
    expect(sw).toContain('c.add(HORS_LIGNE)')
    expect(sw).toContain('caches.match(HORS_LIGNE)')
    expect(offline).toContain('<h1>Vous êtes hors connexion</h1>')
    expect(offline).not.toContain('supabase')
  })

  it('ne met pas en cache les navigations de l’espace admin', () => {
    expect(sw).toContain("const ADMIN = new URL('admin', self.location).pathname")
    expect(sw).toContain('const estAdmin = url.pathname === ADMIN')
    expect(sw).toContain('if (rep.ok && !estAdmin)')
    expect(sw).toContain('estAdmin ? HORS_LIGNE')
    expect(sw).toContain(': req)')
  })
})
