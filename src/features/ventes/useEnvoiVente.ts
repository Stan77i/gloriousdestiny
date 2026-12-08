import { useCallback, useEffect, useRef, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { versErreurApp } from '@/lib/errors/versErreurApp'
import {
  enregistrerVente,
  venteParCle,
  type NouvelleVente,
  type Vente,
} from '@/services/ventes.service'
import { cleVenteEnCours, cleVenteExistante, oublierCleVente } from './cleVente'
import { messageRefusVente, resultatIncertain } from './messagesVente'

/**
 * Envoi d'une vente, sans jamais en créer deux :
 * - la clé d'idempotence (cleVente.ts) est créée au premier envoi et gardée jusqu'à la réussite ;
 * - un envoi à la fois (verrou synchrone : un double clic ne part qu'une fois) ;
 * - réponse perdue (coupure, erreur inattendue) : état « incertain ». Avant tout nouvel envoi,
 *   on cherche la vente enregistrée avec la même clé ; trouvée, c'est elle qui fait foi ;
 * - refus de la base (stock, inventaire, remise, mode, référence…) : rien n'est enregistré, la
 *   saisie et le panier restent ; le catalogue est relu pour montrer le stock réel ;
 * - le panier n'est vidé (par `surReussite`) qu'avec la vente renvoyée par la base.
 */
export type EtatEnvoi =
  | { phase: 'saisie'; erreur: string | null }
  | { phase: 'envoi' }
  | { phase: 'incertain'; message: string }
  | { phase: 'reussie'; vente: Vente; dejaEnregistree: boolean }

const CLE_CATALOGUE = ['admin', 'caisse', 'articles']

export const MESSAGE_INCERTAIN =
  'La connexion a été coupée pendant l’envoi : la vente a peut-être été enregistrée. Vérifiez avant de recommencer (elle ne sera jamais comptée deux fois).'

export function useEnvoiVente({
  surReussite,
  panierNonVide,
  compteId = '',
}: {
  surReussite: () => void
  panierNonVide: boolean
  compteId?: string
}) {
  const client = useQueryClient()
  const [etat, setEtat] = useState<EtatEnvoi>({ phase: 'saisie', erreur: null })
  const verrou = useRef(false)

  const reussir = useCallback(
    (vente: Vente, dejaEnregistree: boolean) => {
      oublierCleVente()
      surReussite()
      setEtat({ phase: 'reussie', vente, dejaEnregistree })
      void client.invalidateQueries({ queryKey: CLE_CATALOGUE })
      void client.invalidateQueries({ queryKey: ['admin', 'ventes'] })
    },
    [client, surReussite],
  )

  const executer = useCallback(async (tache: () => Promise<void>) => {
    if (verrou.current) return
    verrou.current = true
    setEtat({ phase: 'envoi' })
    try {
      await tache()
    } finally {
      verrou.current = false
    }
  }, [])

  const tenterEnvoi = useCallback(
    async (vente: NouvelleVente, cle: string) => {
      try {
        const resultat = await enregistrerVente(vente, cle, compteId)
        if (!('id' in resultat)) {
          setEtat({ phase: 'saisie', erreur: 'Vente mise en attente jusqu’au retour du réseau.' })
          return
        }
        reussir(resultat, false)
      } catch (e) {
        const erreur = versErreurApp(e)
        if (resultatIncertain(erreur)) {
          setEtat({ phase: 'incertain', message: MESSAGE_INCERTAIN })
          return
        }
        if (
          erreur.code === 'stock_insuffisant' ||
          erreur.code === 'article_en_inventaire' ||
          erreur.code === 'introuvable'
        ) {
          void client.invalidateQueries({ queryKey: CLE_CATALOGUE })
        }
        if (erreur.code === 'validation') {
          void client.invalidateQueries({ queryKey: ['admin', 'modes-paiement'] })
        }
        setEtat({ phase: 'saisie', erreur: messageRefusVente(erreur) })
      }
    },
    [client, compteId, reussir],
  )

  /** Premier envoi, ou nouvel envoi après un refus de la base (même clé : rien n'a été enregistré). */
  const envoyer = useCallback(
    (vente: NouvelleVente) =>
      executer(async () => {
        await tenterEnvoi(vente, cleVenteEnCours())
      }),
    [executer, tenterEnvoi],
  )

  /** Après une réponse perdue : chercher d'abord la vente par sa clé, renvoyer seulement si absente. */
  const verifierPuisRenvoyer = useCallback(
    (vente: NouvelleVente) =>
      executer(async () => {
        const cle = cleVenteEnCours()
        let trouvee: Vente | null
        try {
          trouvee = await venteParCle(cle)
        } catch {
          setEtat({ phase: 'incertain', message: MESSAGE_INCERTAIN })
          return
        }
        if (trouvee) reussir(trouvee, true)
        else await tenterEnvoi(vente, cle)
      }),
    [executer, reussir, tenterEnvoi],
  )

  // Page rouverte après une coupure : une clé en attente et un panier gardé. Si la vente a été
  // enregistrée entre-temps, on l'affiche et le panier est vidé ; sinon rien ne change.
  const verifiee = useRef(false)
  useEffect(() => {
    if (verifiee.current) return
    verifiee.current = true
    const cle = cleVenteExistante()
    if (!cle || !panierNonVide) return
    venteParCle(cle)
      .then((vente) => {
        if (vente) reussir(vente, true)
      })
      .catch(() => {
        // Hors ligne : l'envoi suivant vérifiera.
      })
  }, [panierNonVide, reussir])

  const recommencer = useCallback(() => {
    setEtat({ phase: 'saisie', erreur: null })
  }, [])

  return { etat, envoyer, verifierPuisRenvoyer, recommencer }
}
