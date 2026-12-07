import { decalerJour } from '@/lib/format/date'
import type { FiltresVentes } from '@/services/ventes.service'

export const PERIODES = [
  { id: 'jour', libelle: 'Aujourd’hui' },
  { id: 'hier', libelle: 'Hier' },
  { id: '7j', libelle: '7 jours' },
  { id: '30j', libelle: '30 jours' },
  { id: 'tout', libelle: 'Tout' },
] as const
export type IdPeriode = (typeof PERIODES)[number]['id']

export const STATUTS = [
  { id: 'toutes', libelle: 'Toutes' },
  { id: 'reste', libelle: 'Reste à payer' },
  { id: 'validees', libelle: 'Validées' },
  { id: 'annulees', libelle: 'Annulées' },
] as const
export type IdStatut = (typeof STATUTS)[number]['id']

export type FiltresListe = { periode: IdPeriode; statut: IdStatut; recherche: string; page: number }

/** Filtres lus dans l'adresse : ventes du jour par défaut, valeur inconnue ignorée. */
export function lireFiltres(params: URLSearchParams): FiltresListe {
  const periode = PERIODES.find((p) => p.id === params.get('periode'))?.id ?? 'jour'
  const statut = STATUTS.find((s) => s.id === params.get('statut'))?.id ?? 'toutes'
  const page = Number.parseInt(params.get('page') ?? '1', 10)
  return {
    periode,
    statut,
    recherche: (params.get('q') ?? '').slice(0, 60),
    page: Number.isFinite(page) && page >= 1 ? page : 1,
  }
}

/** Adresse des filtres : seules les valeurs différentes du défaut y figurent. */
export function ecrireFiltres(f: FiltresListe): URLSearchParams {
  const p = new URLSearchParams()
  if (f.periode !== 'jour') p.set('periode', f.periode)
  if (f.statut !== 'toutes') p.set('statut', f.statut)
  if (f.recherche.trim()) p.set('q', f.recherche.trim())
  if (f.page > 1) p.set('page', String(f.page))
  return p
}

/** Filtres envoyés à listerVentes(), jours à l'heure du salon. */
export function versFiltresService(f: FiltresListe, aujourdhui: string): FiltresVentes {
  const bornes: Record<IdPeriode, { du?: string; au?: string }> = {
    jour: { du: aujourdhui, au: aujourdhui },
    hier: { du: decalerJour(aujourdhui, -1), au: decalerJour(aujourdhui, -1) },
    '7j': { du: decalerJour(aujourdhui, -6), au: aujourdhui },
    '30j': { du: decalerJour(aujourdhui, -29), au: aujourdhui },
    tout: {},
  }
  return {
    ...bornes[f.periode],
    ...(f.statut === 'reste' ? { resteAPayer: true } : {}),
    ...(f.statut === 'validees' ? { statut: 'validee' as const } : {}),
    ...(f.statut === 'annulees' ? { statut: 'annulee' as const } : {}),
    ...(f.recherche.trim() ? { recherche: f.recherche.trim() } : {}),
    page: f.page - 1,
  }
}
