import type { Etape, Visite } from '../types'

/**
 * Visites des pages de l'espace équipe. Chaque étape vise un texte ou un libellé qui existe
 * déjà dans la page (aucun attribut ajouté) ; absente de l'écran, l'étape est sautée.
 * Pas d'étape pour la vente au comptoir, la caisse, les dépenses ni le personnel : ces écrans
 * n'existent pas encore.
 */
const panneau = (titre: string) => ({ texte: titre, dans: 'h2, h3', proche: 'section' })
const bouton = (texte: string) => ({ texte, dans: 'button, a' })
const onglet = (texte: string) => ({ texte, dans: '[role="tab"], nav button' })

const finPage: Etape = {
  id: 'fin',
  titre: 'C’est tout pour cette page',
  texte: 'Le bouton « ? » relance cette visite. La visite générale se trouve sur l’Aperçu.',
}

export const VISITE_STOCK: Visite = {
  id: 'admin-stock',
  version: 1,
  titre: 'Produits et stock',
  etapes: [
    {
      id: 'intro',
      titre: 'Produits et stock',
      texte:
        'Vos produits, leurs formats et les quantités en rayon. Une quantité ne change que par un mouvement enregistré.',
    },
    {
      id: 'ajouter',
      titre: 'Ajouter un produit',
      texte: 'Nom, catégorie, prix et quantité de départ.',
      cibles: [bouton('Ajouter un produit')],
    },
    {
      id: 'ouverture',
      titre: 'Inventaire d’ouverture',
      texte: 'Compter une première fois le stock réel pour remplacer les quantités provisoires.',
      cibles: [bouton('Inventaire d’ouverture')],
      roles: [],
    },
    {
      id: 'vues',
      titre: 'Les vues du stock',
      texte: 'Tableau de bord, articles, historique des mouvements, réceptions et fournisseurs.',
      cibles: ['[role="tablist"][aria-label="Vues du stock"]'],
    },
    {
      id: 'articles',
      titre: 'Articles',
      texte:
        'Touchez un article pour le gérer : réception, perte, comptage et seuil d’alerte. Le compteur signale les articles à réapprovisionner.',
      cibles: [onglet('Articles')],
    },
    {
      id: 'historique',
      titre: 'Historique',
      texte: 'Chaque mouvement de stock, avec sa date et son motif.',
      cibles: [onglet('Historique')],
    },
    {
      id: 'receptions',
      titre: 'Réceptions',
      texte: 'Les livraisons des fournisseurs enregistrées.',
      cibles: [onglet('Réceptions')],
    },
    finPage,
  ],
}

export const VISITE_INVENTAIRE: Visite = {
  id: 'admin-inventaire-ouverture',
  version: 1,
  titre: 'Inventaire d’ouverture',
  etapes: [
    {
      id: 'intro',
      titre: 'Inventaire d’ouverture',
      texte:
        'Remplace le stock provisoire par les quantités réellement comptées. Rien n’est déduit : ce qui n’est pas saisi reste « à inventorier ».',
    },
    {
      id: 'avant',
      titre: 'Avant de commencer',
      texte: 'Les règles de l’inventaire, à lire avant de le démarrer.',
      cibles: [panneau('Avant de commencer')],
    },
    {
      id: 'progression',
      titre: 'Progression',
      texte: 'Le nombre d’articles déjà comptés.',
      cibles: ['[aria-label="Progression de l’inventaire"]'],
    },
    {
      id: 'filtre',
      titre: 'Filtrer et rechercher',
      texte: 'Retrouver les articles qui restent à compter.',
      cibles: ['nav[aria-label="Filtrer les articles"]'],
    },
    {
      id: 'cloturer',
      titre: 'Clôturer',
      texte:
        'Quand tout est compté, la clôture termine l’inventaire. Il peut être rouvert avec un motif.',
      cibles: [bouton('Clôturer l’inventaire')],
    },
    finPage,
  ],
}

export const VISITE_ANALYSE: Visite = {
  id: 'admin-analyse',
  version: 1,
  titre: 'Statistiques',
  etapes: [
    {
      id: 'intro',
      titre: 'Analyse et prévisions',
      texte:
        'Calculées à partir des ventes et des mouvements de stock réels. Coûts et marges selon vos droits.',
    },
    {
      id: 'recalculer',
      titre: 'Recalculer',
      texte: 'Relancer le calcul avec les dernières données.',
      cibles: [bouton('Recalculer')],
    },
    {
      id: 'exporter',
      titre: 'Exporter',
      texte: 'Télécharger l’analyse au format CSV (tableur).',
      cibles: [bouton('Exporter (CSV)')],
    },
    {
      id: 'evolution',
      titre: 'Évolution des ventes',
      texte: 'Les ventes dans le temps, regroupées à votre choix.',
      cibles: [panneau('Évolution des ventes')],
    },
    finPage,
  ],
}

export const VISITE_COMMANDES: Visite = {
  id: 'admin-commandes',
  version: 1,
  titre: 'Commandes et paiements',
  etapes: [
    {
      id: 'intro',
      titre: 'Commandes',
      texte: 'Les commandes passées sur le site : confirmer, expédier, encaisser.',
    },
    {
      id: 'recherche',
      titre: 'Rechercher',
      texte: 'Par référence, nom ou téléphone.',
      cibles: [{ texte: 'Rechercher une commande', dans: 'span', proche: 'label' }],
    },
    {
      id: 'statuts',
      titre: 'Statuts',
      texte: 'Une file par statut, avec le nombre de commandes dans chacune.',
      cibles: ['nav[aria-label="Statuts"]'],
    },
    {
      id: 'paiements',
      titre: 'Paiements',
      texte:
        'Les versements se notent dans le détail d’une commande : touchez une commande pour l’ouvrir.',
    },
    finPage,
  ],
}

export const VISITE_COMMANDE: Visite = {
  id: 'admin-commande-detail',
  version: 1,
  titre: 'Une commande',
  etapes: [
    {
      id: 'articles',
      titre: 'Articles',
      texte: 'Ce que la cliente a commandé, avec la livraison et le total.',
      cibles: [panneau('Articles')],
    },
    {
      id: 'versements',
      titre: 'Versements',
      texte:
        'L’argent reçu hors application (mobile money, espèces…) est noté ici. Les boutons proposés dépendent de vos droits.',
      cibles: [panneau('Versements')],
    },
    {
      id: 'historique',
      titre: 'Historique',
      texte: 'Chaque étape de la commande, datée.',
      cibles: [panneau('Historique')],
    },
    {
      id: 'notes',
      titre: 'Notes internes',
      texte: 'Visibles par l’équipe seulement.',
      cibles: [panneau('Notes internes')],
    },
    finPage,
  ],
}

export const VISITE_CATALOGUE: Visite = {
  id: 'admin-catalogue',
  version: 1,
  titre: 'Paramètres du catalogue',
  etapes: [
    {
      id: 'intro',
      titre: 'Catalogue',
      texte:
        'Prix, visibilité sur le site, prestations et horaires. Chaque modification est tracée.',
    },
    {
      id: 'rubriques',
      titre: 'Rubriques',
      texte: 'Produits, prestations et horaires d’ouverture du salon.',
      cibles: ['nav[aria-label="Rubriques du catalogue"]'],
    },
    finPage,
  ],
}

/** Chemins (sans préfixe du site) → visite de la page. */
export const VISITE_MARKETING: Visite = {
  id: 'admin-marketing',
  version: 1,
  titre: 'Marketing',
  etapes: [
    {
      id: 'intro',
      titre: 'Campagnes de notifications',
      texte:
        'Préparer un message pour les personnes qui ont accepté les notifications. Seuls les appareils consentants sont comptés.',
    },
    {
      id: 'etat-envoi',
      titre: 'État de l’envoi',
      texte:
        'Ce bandeau dit si la fonction serveur d’envoi est en service. Tant qu’elle ne l’est pas, rien ne part.',
      cibles: [
        { texte: 'Envoi Push non activé', dans: 'p', proche: '[role="alert"]' },
        { texte: 'Envoi Push en service', dans: 'p', proche: '[role="status"]' },
      ],
    },
    {
      id: 'nouvelle',
      titre: 'Nouvelle campagne',
      texte:
        'Titre, message, image facultative, page ouverte au toucher, catégorie et audience, avec un aperçu sur téléphone. Elle est enregistrée en brouillon.',
      cibles: [bouton('Nouvelle campagne')],
    },
    {
      id: 'filtres',
      titre: 'Trier par statut',
      texte: 'Brouillons, programmées, envoyées ou annulées : l’historique reste consultable.',
      cibles: [{ texte: 'Toutes', dans: 'nav button, [role="tab"]', proche: 'nav' }],
    },
    {
      id: 'programmer',
      titre: 'Programmer, puis revenir en arrière',
      texte:
        'Un brouillon se programme entre 8 h et 21 h (heure du salon). Tant que l’envoi n’a pas commencé, « Remettre en brouillon » ou annuler reste possible.',
      cibles: [bouton('Programmer'), bouton('Remettre en brouillon')],
    },
    finPage,
  ],
}

export const PAGES_ADMIN = [
  { chemin: /^\/admin\/stock\/?$/, visite: VISITE_STOCK },
  { chemin: /^\/admin\/stock\/ouverture\/?$/, visite: VISITE_INVENTAIRE },
  { chemin: /^\/admin\/analyse\/?$/, visite: VISITE_ANALYSE },
  { chemin: /^\/admin\/commandes\/?$/, visite: VISITE_COMMANDES },
  { chemin: /^\/admin\/commandes\/[^/]+\/?$/, visite: VISITE_COMMANDE },
  { chemin: /^\/admin\/catalogue\/?$/, visite: VISITE_CATALOGUE },
  { chemin: /^\/admin\/marketing\/?$/, visite: VISITE_MARKETING },
] as const
