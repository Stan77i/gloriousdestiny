import { QueryClientProvider } from '@tanstack/react-query'
import { useEffect, useState, type ReactNode } from 'react'
import { NotificationsProvider } from '@/components/feedback/notifications/NotificationsProvider'
import { AuthProvider } from '@/features/auth/AuthProvider'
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
        <PanierProvider>
          <NotificationsProvider>{children}</NotificationsProvider>
        </PanierProvider>
      </AuthProvider>
    </QueryClientProvider>
  )
}
