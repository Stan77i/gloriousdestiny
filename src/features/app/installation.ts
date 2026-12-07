import { useSyncExternalStore } from 'react'
import {
  creerMiseAJour,
  type ConteneurSW,
  type EtatMiseAJour,
  type GestionnaireMiseAJour,
} from './miseAJour'
import {
  abonnerOperations,
  ajouterSource,
  operationEnCours,
  signalerChangementOperations,
} from './operations'
import { suivreSaisies } from './saisies'

/**
 * Installation de l'application (PWA) sur l'écran d'accueil.
 * Android / Chrome : l'invite native, gardée ici jusqu'au toucher de « Installer ».
 * iPhone (Safari) : pas d'invite, on explique le geste « Partager → Sur l'écran d'accueil ».
 */
type InviteInstallation = Event & { prompt: () => Promise<void> }

let invite: InviteInstallation | null = null
const abonnes = new Set<() => void>()
const prevenir = () => {
  abonnes.forEach((f) => {
    f()
  })
}

export function enregistrerApplication() {
  if (typeof window === 'undefined') return
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault()
    invite = e as InviteInstallation
    prevenir()
  })
  window.addEventListener('appinstalled', () => {
    invite = null
    prevenir()
  })
  // Saisies en cours (champs remplis) : comptées comme opérations, la mise à jour les attend.
  const saisies = suivreSaisies(document, signalerChangementOperations)
  ajouterSource(saisies.saisieEnCours)

  if ('serviceWorker' in navigator && import.meta.env.PROD) {
    // Mises à jour, même pour l'app installée sur l'écran d'accueil (lot 2.2) : chaque publication
    // porte un numéro ; à chaque retour dans l'app (et toutes les 15 min), on vérifie s'il y en a
    // une nouvelle. Elle est PROPOSÉE (bandeau), jamais imposée pendant une opération.
    const conteneur = navigator.serviceWorker as unknown as ConteneurSW
    gestionnaire = creerMiseAJour({
      conteneur,
      doc: document,
      version: __VERSION__,
      urlScript: (version) => `${import.meta.env.BASE_URL}sw.js?v=${version}`,
      lireVersionPubliee: () =>
        fetch(`${import.meta.env.BASE_URL}version.json`, { cache: 'no-store' })
          .then((r) => (r.ok ? (r.json() as Promise<{ version?: unknown }>) : null))
          .then((j) => (typeof j?.version === 'string' ? j.version : null))
          .catch(() => null),
      recharger: () => {
        window.location.reload()
      },
      operationEnCours,
      abonnerOperations,
      repeter: (f, ms) => window.setInterval(f, ms),
      differer: (f, ms) => window.setTimeout(f, ms),
    })
    prevenir()
    window.addEventListener('load', () => {
      gestionnaire?.demarrer().catch(() => {
        /* sans service worker, le site reste utilisable en ligne */
      })
    })
  }
}

// ---------------------------------------------------------------------------
// Nouvelle version : état lu par le bandeau « Nouvelle version prête »
// ---------------------------------------------------------------------------
let gestionnaire: GestionnaireMiseAJour | null = null
const SANS_MISE_A_JOUR: EtatMiseAJour = { prete: false, masquee: false }

function abonnerMiseAJour(f: () => void) {
  abonnes.add(f)
  const retirer = gestionnaire?.abonner(f)
  return () => {
    abonnes.delete(f)
    retirer?.()
  }
}

/** État de la mise à jour (aucune en développement : pas de service worker). */
export function useMiseAJour(): EtatMiseAJour {
  return useSyncExternalStore(
    abonnerMiseAJour,
    () => gestionnaire?.etat() ?? SANS_MISE_A_JOUR,
    () => SANS_MISE_A_JOUR,
  )
}

/** Geste « Mettre à jour » : active la nouvelle version et recharge la page. */
export function appliquerMiseAJour(): void {
  if (gestionnaire) gestionnaire.appliquer()
  else window.location.reload()
}

/** Geste « Plus tard » : le bandeau revient au prochain retour dans l'application. */
export function reporterMiseAJour(): void {
  gestionnaire?.reporter()
}

/** Cherche tout de suite une nouvelle publication (écran qui n'a pas pu se charger). */
export function verifierMiseAJour(): void {
  gestionnaire?.verifier()
}

export function estInstallee(): boolean {
  if (typeof window === 'undefined') return false
  const nav = navigator as Navigator & { standalone?: boolean }
  return window.matchMedia('(display-mode: standalone)').matches || nav.standalone === true
}

export function estIphone(): boolean {
  return /iPhone|iPad|iPod/.test(navigator.userAgent)
}

export async function installer(): Promise<boolean> {
  if (!invite) return false
  await invite.prompt()
  invite = null
  prevenir()
  return true
}

function abonner(f: () => void) {
  abonnes.add(f)
  return () => {
    abonnes.delete(f)
  }
}

/** Vrai quand le navigateur propose l'installation (Android, Chrome, Edge). */
export function useInstallable(): boolean {
  return useSyncExternalStore(
    abonner,
    () => invite !== null,
    () => false,
  )
}
