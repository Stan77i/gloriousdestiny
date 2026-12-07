/**
 * Messages du service worker (public/sw-push.js) vers l'application ouverte :
 * - GD_OUVRIR : toucher d'une notification alors que l'application est ouverte → elle change
 *   de page elle-même, sans rechargement (une saisie en cours ailleurs n'est pas perdue) ;
 * - GD_PUSH_RECU, GD_ABONNEMENT_CHANGE : relayés en évènement « gd-push » (état à relire).
 */
export const EVENEMENT_PUSH = 'gd-push'

/** Chemin interne (sans le sous-dossier du site) d'une adresse de CE site, sinon null. */
export function cheminInterne(url: unknown, base: string, origine: string): string | null {
  if (typeof url !== 'string') return null
  try {
    const u = new URL(url, origine)
    const racine = base.endsWith('/') ? base : `${base}/`
    if (u.origin !== origine || !`${u.pathname}/`.startsWith(racine)) return null
    const reste = u.pathname.slice(racine.length - 1) || '/'
    return `${reste}${u.search}${u.hash}`
  } catch {
    return null
  }
}

export function ecouterServiceWorker(
  naviguer: (chemin: string) => void,
  base: string = import.meta.env.BASE_URL,
): () => void {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return () => undefined
  const surMessage = (e: MessageEvent<unknown>) => {
    const d = e.data
    if (typeof d !== 'object' || d === null || !('type' in d)) return
    if (d.type === 'GD_OUVRIR' && 'url' in d) {
      const chemin = cheminInterne(d.url, base, window.location.origin)
      if (chemin) naviguer(chemin)
    } else if (d.type === 'GD_PUSH_RECU' || d.type === 'GD_ABONNEMENT_CHANGE') {
      window.dispatchEvent(new CustomEvent(EVENEMENT_PUSH, { detail: d }))
    }
  }
  navigator.serviceWorker.addEventListener('message', surMessage)
  return () => {
    navigator.serviceWorker.removeEventListener('message', surMessage)
  }
}
