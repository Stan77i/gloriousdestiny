import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { Audience, CategorieMarketing, SaisieCampagne } from '@/domain/marketing'
import type { Role } from '@/domain/roles'
import { listerProduits } from '@/services/catalogue.service'
import { listerContenusAdmin } from '@/services/contenus.service'
import {
  annulerCampagne,
  audienceMarketing,
  deprogrammerCampagne,
  enregistrerCampagne,
  estNonInstalle,
  etatMoteurPush,
  listerCampagnes,
  programmerCampagne,
} from '@/services/marketing.service'

const CLE = ['admin', 'marketing'] as const

/** Module non installé : inutile de réessayer, la réponse ne changera pas. */
const reessayer = (n: number, e: unknown) => !estNonInstalle(e) && n < 2

export function useCampagnes() {
  return useQuery({ queryKey: [...CLE, 'campagnes'], queryFn: listerCampagnes, retry: reessayer })
}

export function useEtatMoteur() {
  return useQuery({
    queryKey: [...CLE, 'moteur'],
    queryFn: etatMoteurPush,
    retry: reessayer,
    refetchInterval: 5 * 60_000,
  })
}

export function useAudience(categorie: CategorieMarketing, audience: Audience, roles: Role[]) {
  return useQuery({
    queryKey: [...CLE, 'audience', categorie, audience, [...roles].sort()],
    queryFn: () => audienceMarketing(categorie, audience, roles),
    retry: reessayer,
    placeholderData: keepPreviousData,
  })
}

/** Images déjà publiées dans Contenus (seules acceptées par la base). */
export function useImagesPubliees() {
  return useQuery({
    queryKey: ['admin', 'contenus'],
    queryFn: listerContenusAdmin,
    select: (liste) =>
      liste.filter((c) => c.statut === 'publie' && c.typeFichier === 'image' && c.fichier),
  })
}

/** Produits publiés : destinations « fiche produit » possibles. */
export function useProduitsPublies() {
  return useQuery({
    queryKey: [...CLE, 'produits'],
    queryFn: listerProduits,
    staleTime: 5 * 60_000,
  })
}

function useRafraichir() {
  const client = useQueryClient()
  return () => client.invalidateQueries({ queryKey: [...CLE] })
}

export function useEnregistrerCampagne() {
  const rafraichir = useRafraichir()
  return useMutation({
    mutationFn: (v: { id: string | null; saisie: SaisieCampagne }) =>
      enregistrerCampagne(v.id, v.saisie),
    onSuccess: rafraichir,
  })
}

export function useProgrammerCampagne() {
  const rafraichir = useRafraichir()
  return useMutation({
    mutationFn: (v: { id: string; envoi: Date }) => programmerCampagne(v.id, v.envoi),
    onSuccess: rafraichir,
  })
}

export function useDeprogrammerCampagne() {
  const rafraichir = useRafraichir()
  return useMutation({ mutationFn: deprogrammerCampagne, onSuccess: rafraichir })
}

export function useAnnulerCampagne() {
  const rafraichir = useRafraichir()
  return useMutation({ mutationFn: annulerCampagne, onSuccess: rafraichir })
}
