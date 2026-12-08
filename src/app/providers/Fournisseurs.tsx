import { QueryClientProvider } from '@tanstack/react-query'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { NotificationsProvider } from '@/components/feedback/notifications/NotificationsProvider'
import { AuthProvider } from '@/features/auth/AuthProvider'
import { useAuth } from '@/features/auth/useAuth'
import { installerPersistanceCache, restaurerCache } from '@/features/horsligne/persistance'
import { installerDeclencheurs } from '@/features/horsligne/synchronisation'
import { viderCacheCompte } from '@/features/horsligne/stockage'
import { PanierProvider } from '@/features/panier/PanierProvider'
import { creerClientRequetes } from './clientRequetes'
import { suivreEnregistrements } from './suiviEnregistrements'

/** Fournisseurs globaux : données (React Query), session, panier, notifications. */
export function Fournisseurs({ children }: { children: ReactNode }) {
  const [clientRequetes] = useState(creerClientRequetes)
  useEffect(() => suivreEnregistrements(clientRequetes), [clientRequetes])
  return (
    <QueryClientProvider client={clientRequetes}>
      <AuthProvider>
        <GestionHorsLigne client={clientRequetes} />
        <PanierProvider>
          <NotificationsProvider>{children}</NotificationsProvider>
        </PanierProvider>
      </AuthProvider>
    </QueryClientProvider>
  )
}

function GestionHorsLigne({ client }: { client: ReturnType<typeof creerClientRequetes> }) {
  const auth = useAuth()
  const precedent = useRef<string | null>(null)
  useEffect(() => {
    const arreterPublic = installerDeclencheurs('public')
    if (auth.statut !== 'connecte') {
      if (precedent.current) void viderCacheCompte(precedent.current)
      precedent.current = null
      client.clear()
      return arreterPublic
    }
    const compteId = auth.session.user.id
    precedent.current = compteId
    let arreterCache: () => void = () => undefined
    void restaurerCache(compteId, client).then(() => {
      arreterCache = installerPersistanceCache(compteId, client)
    })
    const arreterDeclencheurs = installerDeclencheurs(compteId)
    return () => {
      arreterCache()
      arreterDeclencheurs()
      arreterPublic()
    }
  }, [auth, client])
  return null
}
