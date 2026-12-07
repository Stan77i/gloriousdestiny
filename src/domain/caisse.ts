/**
 * Vente au comptoir (Phase 2) : calculs du panier de caisse et contrôles avant envoi.
 * Fonctions pures. Elles évitent un aller-retour inutile et expliquent un refus avant qu'il arrive ;
 * la base reste seule juge (public.enregistrer_vente recalcule les prix, la remise et les paiements).
 */
import { lireMontant } from './versements'

/** Article tel que la caisse le propose (voir services/caisse.service.ts). */
export type ArticleCaisse = {
  varianteId: string
  produit: string
  /** Format (« 50 ml », « 22 pouces »…), vide si l'article n'en a qu'un. */
  libelle: string
  sku: string
  categorie: string
  /** Prix demandé aujourd'hui : prix promotionnel s'il y en a un, sinon prix de base. */
  prix: number
  prixBase: number
  /** Réduction de la promotion en cours, en %, null sans promotion. */
  reductionPromo: number | null
  disponible: number
  /** Article pas encore compté par l'inventaire d'ouverture : la base refuse de le vendre. */
  enInventaire: boolean
}

export type LignePanierCaisse = {
  varianteId: string
  nom: string
  prix: number
  quantite: number
  /** Quantité disponible au moment de l'ajout (la base revérifie le stock à l'enregistrement). */
  disponible: number
}

/** Plafond de quantité par ligne accepté par la base. */
export const QUANTITE_MAX = 10_000
/** Nombre de lignes et de paiements acceptés par la base pour une vente. */
export const LIGNES_MAX = 50
export const PAIEMENTS_MAX = 5

export function nomArticle(a: Pick<ArticleCaisse, 'produit' | 'libelle'>): string {
  return a.libelle ? `${a.produit} · ${a.libelle}` : a.produit
}

export type RaisonIndisponible = 'inventaire' | 'epuise'

/** Pourquoi un article ne peut pas être ajouté au panier (null : vendable). */
export function raisonIndisponible(a: ArticleCaisse): RaisonIndisponible | null {
  if (a.enInventaire) return 'inventaire'
  if (a.disponible < 1) return 'epuise'
  return null
}

export const MESSAGES_INDISPONIBLE: Record<RaisonIndisponible, string> = {
  inventaire:
    "En cours d'inventaire : comptez cet article dans l'écran Inventaire d'ouverture avant de le vendre.",
  epuise: 'Épuisé : aucune unité disponible.',
}

const bornerQuantite = (q: number, disponible: number) =>
  Math.max(0, Math.min(Math.trunc(q), disponible, QUANTITE_MAX))

/**
 * Ajoute une unité d'un article (une ligne par article, comme l'exige la base).
 * Article indisponible, stock atteint ou panier plein : panier inchangé.
 */
export function ajouterAuPanier(
  panier: readonly LignePanierCaisse[],
  article: ArticleCaisse,
): LignePanierCaisse[] {
  if (raisonIndisponible(article)) return [...panier]
  const existante = panier.find((l) => l.varianteId === article.varianteId)
  if (existante) return changerQuantite(panier, article.varianteId, existante.quantite + 1)
  if (panier.length >= LIGNES_MAX) return [...panier]
  return [
    ...panier,
    {
      varianteId: article.varianteId,
      nom: nomArticle(article),
      prix: article.prix,
      quantite: 1,
      disponible: article.disponible,
    },
  ]
}

/** Nouvelle quantité, bornée au disponible ; 0 retire la ligne (geste inverse de l'ajout). */
export function changerQuantite(
  panier: readonly LignePanierCaisse[],
  varianteId: string,
  quantite: number,
): LignePanierCaisse[] {
  return panier.flatMap((l) => {
    if (l.varianteId !== varianteId) return [l]
    const q = bornerQuantite(quantite, l.disponible)
    return q > 0 ? [{ ...l, quantite: q }] : []
  })
}

export function retirerDuPanier(
  panier: readonly LignePanierCaisse[],
  varianteId: string,
): LignePanierCaisse[] {
  return panier.filter((l) => l.varianteId !== varianteId)
}

export function nombreArticles(panier: readonly LignePanierCaisse[]): number {
  return panier.reduce((s, l) => s + l.quantite, 0)
}

// ---------------------------------------------------------------------------
// Remise globale (aucune modification du prix d'une ligne)
// ---------------------------------------------------------------------------
export type Remise = { type: 'fcfa'; valeur: number } | { type: 'pourcent'; valeur: number }

export const SANS_REMISE: Remise = { type: 'fcfa', valeur: 0 }

/**
 * Montant de la remise en FCFA. En %, arrondi à l'inférieur : la remise accordée ne dépasse
 * jamais le pourcentage annoncé. Bornée au sous-total.
 */
export function remiseEnFcfa(remise: Remise, sousTotal: number): number {
  const v = Number.isFinite(remise.valeur) ? Math.max(0, remise.valeur) : 0
  const montant =
    remise.type === 'pourcent' ? Math.floor((sousTotal * Math.min(v, 100)) / 100) : Math.trunc(v)
  return Math.min(montant, sousTotal)
}

export type TotauxPanier = {
  sousTotal: number
  remise: number
  total: number
  /** Remise réellement accordée, en % du sous-total (arrondi à 2 décimales, pour l'affichage). */
  remisePourcent: number
}

export function calculerPanier(panier: readonly LignePanierCaisse[], remise: Remise): TotauxPanier {
  const sousTotal = panier.reduce((s, l) => s + l.prix * l.quantite, 0)
  const r = remiseEnFcfa(remise, sousTotal)
  return {
    sousTotal,
    remise: r,
    total: sousTotal - r,
    remisePourcent: sousTotal > 0 ? Math.round((r * 10_000) / sousTotal) / 100 : 0,
  }
}

/**
 * Même règle que public.enregistrer_vente : refus si (catalogue − total) × 100 > plafond × catalogue,
 * sauf permission ventes.remise_libre (propriétaire, administration). Le prix catalogue d'une ligne
 * est le prix du jour, promotion comprise : seule la remise globale compte ici.
 */
export function remiseAutorisee(
  totaux: Pick<TotauxPanier, 'sousTotal' | 'total'>,
  plafondPourcent: number,
  remiseLibre: boolean,
): boolean {
  if (remiseLibre || totaux.sousTotal <= 0) return true
  return (totaux.sousTotal - totaux.total) * 100 <= plafondPourcent * totaux.sousTotal
}

/** Remise la plus forte acceptée sans autorisation, en FCFA, pour un sous-total donné. */
export function remiseMaximale(sousTotal: number, plafondPourcent: number): number {
  return Math.floor((sousTotal * plafondPourcent) / 100)
}

// ---------------------------------------------------------------------------
// Paiement au moment de la vente
// ---------------------------------------------------------------------------
export type SaisiePaiement = { mode: string; montant: string; reference: string }

export type ModeCaisse = { code: string; exigeReference: boolean }

export type ClienteVente =
  | { type: 'aucune' }
  | { type: 'existante'; id: string }
  | { type: 'nouvelle'; nom: string; telephone: string }
  | { type: 'libre'; nom: string }

export type ErreursVente = {
  panier?: string
  remise?: string
  paiements?: string
  /** Erreurs par paiement, même ordre que la saisie. */
  lignesPaiement?: { mode?: string; montant?: string; reference?: string }[]
  cliente?: string
}

export function aDesErreurs(e: ErreursVente): boolean {
  return (
    Boolean(e.panier ?? e.remise ?? e.paiements ?? e.cliente) ||
    (e.lignesPaiement ?? []).some((l) => Boolean(l.mode ?? l.montant ?? l.reference))
  )
}

export function nomCliente(c: ClienteVente): string | null {
  if (c.type === 'nouvelle' || c.type === 'libre') return c.nom.trim() || null
  return null
}

/** Somme des montants lisibles (un montant illisible compte pour 0 ; il est signalé à part). */
export function totalPaye(paiements: readonly SaisiePaiement[]): number {
  return paiements.reduce((s, p) => s + (lireMontant(p.montant) ?? 0), 0)
}

/** Reste à payer après les paiements saisis (jamais négatif). */
export function resteAPayer(total: number, paiements: readonly SaisiePaiement[]): number {
  return Math.max(0, total - totalPaye(paiements))
}

/** Espèces données par la cliente au-delà du montant encaissé : monnaie à rendre. */
export function monnaieARendre(donne: number, encaisse: number): number {
  return Math.max(0, donne - encaisse)
}

/**
 * Contrôle complet d'une vente avant confirmation (objet vide : vente envoyable).
 * - au moins un article, aucune ligne au-delà du disponible connu ;
 * - remise dans le plafond (sauf remise libre) ;
 * - paiements : 5 au plus, montant entier ≥ 1, mode actif, référence si le mode l'exige ;
 * - total payé au plus égal au total ;
 * - vente non soldée : il faut savoir qui doit l'argent (cliente choisie ou nom).
 */
export function verifierVente(v: {
  panier: readonly LignePanierCaisse[]
  totaux: TotauxPanier
  plafondPourcent: number
  remiseLibre: boolean
  paiements: readonly SaisiePaiement[]
  modes: readonly ModeCaisse[]
  cliente: ClienteVente
  formater: (n: number) => string
}): ErreursVente {
  const e: ErreursVente = {}
  if (v.panier.length === 0) e.panier = 'Ajoutez au moins un article.'
  else if (v.panier.length > LIGNES_MAX)
    e.panier = `Au plus ${String(LIGNES_MAX)} articles différents.`
  else if (v.panier.some((l) => l.quantite > l.disponible))
    e.panier = 'Une quantité dépasse le stock disponible.'

  if (!remiseAutorisee(v.totaux, v.plafondPourcent, v.remiseLibre)) {
    e.remise = `Remise au-delà de ${String(v.plafondPourcent)} % (au plus ${v.formater(
      remiseMaximale(v.totaux.sousTotal, v.plafondPourcent),
    )}) : seule la propriétaire ou l’administration peut l’accorder.`
  }

  if (v.paiements.length > PAIEMENTS_MAX) {
    e.paiements = `Au plus ${String(PAIEMENTS_MAX)} paiements.`
  }
  const lignes = v.paiements.map((p) => {
    const l: { mode?: string; montant?: string; reference?: string } = {}
    const mode = v.modes.find((m) => m.code === p.mode)
    if (!mode) l.mode = 'Choisissez un mode de paiement.'
    if (lireMontant(p.montant) === null) l.montant = 'Indiquez un montant en FCFA (nombre entier).'
    if (mode?.exigeReference && p.reference.trim() === '')
      l.reference = 'Référence obligatoire pour ce mode (numéro reçu par SMS).'
    if (p.reference.trim().length > 80)
      l.reference = 'Référence trop longue (80 caractères au plus).'
    return l
  })
  if (lignes.some((l) => Object.keys(l).length > 0)) e.lignesPaiement = lignes

  const paye = totalPaye(v.paiements)
  if (paye > v.totaux.total) {
    e.paiements = `Le total payé dépasse le montant de la vente (${v.formater(v.totaux.total)}).`
  }

  const nom = nomCliente(v.cliente)
  const sansNom = v.cliente.type === 'aucune' || (v.cliente.type === 'libre' && !nom)
  if (v.cliente.type === 'nouvelle' && (!nom || !v.cliente.telephone.trim())) {
    e.cliente = 'Indiquez le nom et le téléphone de la nouvelle cliente.'
  } else if (paye < v.totaux.total && sansNom) {
    e.cliente = 'Vente non soldée : indiquez le nom de la cliente qui doit le reste.'
  } else if (nom && nom.length > 120) {
    e.cliente = 'Nom trop long (120 caractères au plus).'
  }
  return e
}

// ---------------------------------------------------------------------------
// Refus de la base : détails utiles à la caisse
// ---------------------------------------------------------------------------
export type StockInsuffisant = { article: string; demande: number; disponible: number }

/** Lit « STOCK_INSUFFISANT: <article> : 3 demandé(s), 1 disponible(s) » (enregistrer_vente). */
export function lireStockInsuffisant(detail: string | undefined): StockInsuffisant | null {
  const m = /^STOCK_INSUFFISANT: (.+) : (\d+) demandé\(s\), (-?\d+) disponible\(s\)/.exec(
    detail ?? '',
  )
  if (!m) return null
  return { article: m[1] ?? '', demande: Number(m[2]), disponible: Math.max(0, Number(m[3])) }
}
