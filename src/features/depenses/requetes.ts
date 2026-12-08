import { useQuery } from '@tanstack/react-query'
import { listerCategoriesDepenses, listerModesDepense } from '@/services/depenses.service'

export function useDepenseReferentiels() {
  const categories = useQuery({
    queryKey: ['admin', 'depenses', 'categories'],
    queryFn: listerCategoriesDepenses,
    staleTime: 5 * 60_000,
  })
  const modes = useQuery({
    queryKey: ['admin', 'depenses', 'modes'],
    queryFn: listerModesDepense,
    staleTime: 5 * 60_000,
  })
  return {
    categories,
    modes,
    error: categories.error ?? modes.error,
    isLoading: categories.isLoading || modes.isLoading,
    refetch: () => Promise.all([categories.refetch(), modes.refetch()]),
  }
}
