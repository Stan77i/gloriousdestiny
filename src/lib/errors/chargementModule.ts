/**
 * Écran qui n'a pas pu être chargé (lot 2.2).
 *
 * Chaque écran est un fichier chargé à la demande. Après une nouvelle publication, une page
 * ouverte avant demande encore l'ancien fichier, qui n'existe plus : le navigateur lève alors
 * une erreur dont le texte dépend du navigateur. Ce n'est pas une panne : il suffit de recharger.
 */
const MOTIFS = [
  /failed to fetch dynamically imported module/i, // Chrome, Edge
  /error loading dynamically imported module/i, // Firefox
  /importing a module script failed/i, // Safari
  /unable to preload css/i, // Vite (feuille de style de l'écran)
  /chunkloaderror|loading chunk \S+ failed/i,
]

export function estErreurChargementModule(erreur: unknown): boolean {
  if (typeof erreur !== 'object' || erreur === null) return false
  const e = erreur as { name?: unknown; message?: unknown }
  const texte = `${typeof e.name === 'string' ? e.name : ''} ${typeof e.message === 'string' ? e.message : ''}`
  return MOTIFS.some((m) => m.test(texte))
}
