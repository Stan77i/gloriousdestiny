/**
 * Clé d'idempotence de la vente en cours à la caisse.
 * Créée au premier envoi, gardée dans sessionStorage jusqu'à la réussite : un double clic,
 * un rechargement ou une coupure réseau renvoient la même clé, et la base rend la vente déjà
 * enregistrée au lieu d'en créer une seconde (public.enregistrer_vente).
 * La clé n'est PAS liée au contenu du panier : si la réponse s'est perdue puis que le panier a
 * changé, le renvoi retrouve la vente réellement enregistrée plutôt que d'en créer une autre.
 */
const CLE_SESSION = 'gd-vente-en-cours'
/** Repli quand sessionStorage est indisponible : la clé vit le temps de la page. */
let memoire: string | null = null

export function cleVenteEnCours(): string {
  try {
    const existante = sessionStorage.getItem(CLE_SESSION)
    if (existante) return existante
    const cle = `comptoir-${crypto.randomUUID()}`
    sessionStorage.setItem(CLE_SESSION, cle)
    return cle
  } catch {
    memoire ??= `comptoir-${crypto.randomUUID()}`
    return memoire
  }
}

/** Clé de la vente en cours, sans en créer : null si aucune vente n'a encore été envoyée. */
export function cleVenteExistante(): string | null {
  try {
    return sessionStorage.getItem(CLE_SESSION) ?? memoire
  } catch {
    return memoire
  }
}

/** Après une vente réussie, ou « Nouvelle vente » : la prochaine vente aura sa propre clé. */
export function oublierCleVente(): void {
  memoire = null
  try {
    sessionStorage.removeItem(CLE_SESSION)
  } catch {
    // rien à oublier
  }
}

/** Envoie la vente avec la clé en cours ; l'oublie seulement si l'envoi réussit. */
export async function envoyerAvecCleVente<T>(envoi: (cle: string) => Promise<T>): Promise<T> {
  const resultat = await envoi(cleVenteEnCours())
  oublierCleVente()
  return resultat
}
