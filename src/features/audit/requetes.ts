import { useEffect } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  ecouterJournal,
  lireJournal,
  marquerJournalConsulte,
  type FiltresJournal,
} from '@/services/audit.service'

export function useJournal(filtres: FiltresJournal) {
  return useQuery({
    queryKey: ['admin', 'journal-centralise', filtres],
    queryFn: () => lireJournal(filtres),
    staleTime: 0,
    refetchInterval: (query) => (query.state.data ? 30_000 : false),
    refetchIntervalInBackground: false,
  })
}

export function useMarquerJournalConsulte() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: marquerJournalConsulte,
    onSettled: () => client.invalidateQueries({ queryKey: ['admin', 'journal-centralise'] }),
  })
}

export function useJournalTempsReel() {
  const client = useQueryClient()
  useEffect(() => {
    return ecouterJournal(() => {
      void client.invalidateQueries({ queryKey: ['admin', 'journal-centralise'] })
    })
  }, [client])
}
