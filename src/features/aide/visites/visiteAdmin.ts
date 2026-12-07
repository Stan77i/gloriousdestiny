import type { Visite } from '../types'
import { PAGES_ADMIN } from './visitesPages'

/**
 * Première visite de l'espace équipe. Chaque étape vise un élément qui existe déjà dans
 * LayoutAdmin (liens du menu, boutons de la barre du haut) : si le module n'est pas ouvert à ce
 * rôle, ou pas affiché sur cet écran, l'étape est sautée. Aucune fonction à venir n'est citée.
 * Sur l'Aperçu, la visite se poursuit avec le tableau de bord (étapes sautées ailleurs).
 */
const panneau = (titre: string) => ({ texte: titre, dans: 'h2', proche: 'section' })
const lien = (chemin: string) => [`nav[aria-label="Modules"] a[href$="${chemin}"]`]

export const VISITE_ADMIN: Visite = {
  id: 'admin-premiere-visite',
  version: 1,
  titre: 'Découvrir l’espace équipe',
  etapes: [
    {
      id: 'bienvenue',
      titre: 'Bienvenue dans l’espace équipe',
      texte:
        'En quelques étapes, voici où trouver chaque outil. Vous pouvez passer à tout moment et relancer la visite avec le bouton « ? » en haut de l’écran.',
    },
    {
      id: 'apercu',
      titre: 'Aperçu',
      texte: 'Le point de départ : les accès rapides et les chiffres du jour.',
      cibles: [{ texte: 'Aperçu', dans: 'nav[aria-label="Modules"] a' }],
    },
    {
      id: 'commandes',
      titre: 'Commandes',
      texte:
        'Confirmer, expédier et encaisser les commandes. La pastille indique celles qui attendent une confirmation.',
      cibles: lien('/admin/commandes'),
      roles: ['ventes', 'logistique'],
    },
    {
      id: 'rendez-vous',
      titre: 'Rendez-vous',
      texte: 'Les demandes de rendez-vous et l’agenda du salon.',
      cibles: lien('/admin/rendez-vous'),
      roles: ['ventes'],
    },
    {
      id: 'clientes',
      titre: 'Clientes',
      texte: 'Les fiches et l’historique de chaque cliente.',
      cibles: lien('/admin/clientes'),
      roles: ['ventes'],
    },
    {
      id: 'stock',
      titre: 'Stock',
      texte:
        'Quantités, réceptions et inventaire. Le stock ne change que par un mouvement enregistré : rien ne se modifie « à la main ».',
      cibles: lien('/admin/stock'),
      roles: ['stock'],
    },
    {
      id: 'analyse',
      titre: 'Analyse',
      texte: 'Ventes, marges et tendances, selon vos droits.',
      cibles: lien('/admin/analyse'),
      roles: ['ventes', 'stock'],
    },
    {
      id: 'catalogue',
      titre: 'Catalogue',
      texte: 'Prix, visibilité sur le site, prestations et horaires.',
      cibles: lien('/admin/catalogue'),
      roles: [],
    },
    {
      id: 'contenus',
      titre: 'Contenus',
      texte: 'Les photos et vidéos publiées sur le site.',
      cibles: lien('/admin/contenus'),
      roles: [],
    },
    {
      id: 'plus',
      titre: 'Les autres modules',
      texte: 'Sur téléphone, les rubriques moins fréquentes sont rangées ici.',
      cibles: ['nav[aria-label="Modules"] button'],
    },
    {
      id: 'notifications',
      titre: 'Notifications',
      texte:
        'Nouvelles commandes, rendez-vous, stock bas… Vous y choisissez aussi les alertes que vous souhaitez recevoir.',
      cibles: ['header button[aria-label^="Notifications"]'],
    },
    {
      id: 'theme',
      titre: 'Affichage',
      texte: 'Thème clair, sombre ou celui de l’appareil.',
      cibles: ['header [aria-label="Thème d’affichage"]'],
    },
    {
      id: 'acces-rapides',
      titre: 'Accès rapides',
      texte: 'Les gestes les plus fréquents, selon votre rôle.',
      cibles: [{ texte: 'Que voulez-vous faire ?', dans: 'h2', proche: 'section' }],
    },
    {
      id: 'periode',
      titre: 'Période',
      texte: 'Aujourd’hui, 7 jours, 30 jours… Les chiffres du tableau de bord suivent ce choix.',
      cibles: ['nav[aria-label="Période"]'],
    },
    {
      id: 'boutique',
      titre: 'Où en est la boutique',
      texte: 'Ventes, encaissements et rendez-vous de la période.',
      cibles: [panneau('Où en est la boutique')],
    },
    {
      id: 'pouls',
      titre: 'Pouls des ventes',
      texte: 'Les ventes jour après jour sur la période.',
      cibles: [panneau('Pouls des ventes')],
    },
    {
      id: 'statut-commandes',
      titre: 'Statut des commandes',
      texte: 'Où en est chaque commande : à faire, envoi, suivi.',
      cibles: [panneau('Statut des commandes')],
    },
    {
      id: 'a-traiter',
      titre: 'À traiter',
      texte: 'Ce qui attend une action de l’équipe.',
      cibles: [panneau('À traiter')],
    },
    {
      id: 'meilleures-ventes',
      titre: 'Meilleures ventes',
      texte: 'Les articles qui se vendent le plus, et les moins vendus.',
      cibles: [panneau('Meilleures ventes')],
    },
    {
      id: 'fin',
      titre: 'C’est parti',
      texte:
        'Sur chaque page, le bouton « ? » lance la visite de la page. Cette visite générale reste disponible sur l’Aperçu.',
    },
  ],
  pages: PAGES_ADMIN,
}
