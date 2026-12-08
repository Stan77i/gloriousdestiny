# Glorious Destiny — feuille de route

Mise à jour : **8 décembre 2026**. Cette feuille de route reprend `docs/PLAN_DEVELOPPEMENT_GLORIOUS_DESTINY.md` et la rapproche de l’état réellement observable dans `main`.

## Phase 1 — Fondation commerciale

**État : largement livrée.** Le dépôt contient les bases catalogue, commandes, WhatsApp, stock, ventes, coûts, dépenses, paiements manuels, retours, permissions et analyse. Les migrations et tests associés sont présents. Les éléments de production doivent toujours être confirmés par les rapports Supabase avant une nouvelle migration.

## Phase 2 — Vente au comptoir et mise à jour sûre

**État : livrée pour le périmètre Lot 2.4.** Le parcours `/admin/vendre`, le catalogue, le panier, la vente manuelle, le reçu, la liste des ventes et les protections d’interface sont présents sur `main`. Les six commits du Lot 2.4 sont ancêtres de `main`, et la suite Vitest actuelle couvre le parcours.

## Phase 3 — Finances

**État : prochaine phase, non démarrée dans cette mission.** Prévoir un espace finances lisible : chiffre d’affaires, encaissé, reste à encaisser, dépenses, coût des produits vendus, marge, résultat estimé, valeur du stock, périodes et export. Avant de commencer, figer l’état de l’inventaire et vérifier les coûts disponibles. Toute évolution SQL doit être additive, testée et appliquée seule.

## Phase 4 — Stock et approvisionnement

**État : fondations présentes, inventaire d’ouverture à sécuriser.** Le stock, les mouvements, les réceptions, les pertes, les retours, les coûts et l’inventaire d’ouverture existent dans le code. La suite logique est de confirmer la séance de production et de terminer l’inventaire réel. Ensuite : fournisseurs, réception enrichie, frais annexes, sorties typées, historique filtrable, alertes de rotation et liste « À recommander ».

## Phase 5 — Hors ligne et synchronisation

**État : conception et éléments PWA présents, chantier à réaliser.** Il reste à fiabiliser IndexedDB, la file d’opérations, la synchronisation idempotente, le cache TanStack Query, l’écran des opérations en attente et les essais sur Chromium, Android et iPhone. Une mise à jour ne doit jamais interrompre une saisie.

## Phase 6 — Rendez-vous et encaissement des prestations

**État : rendez-vous et prestations existants ; encaissement complet à confirmer ou compléter.** Vérifier les scénarios de réservation, report, annulation, rappels, prestations réalisées et rapprochement avec les encaissements. Ne pas confondre cet encaissement manuel avec un paiement en ligne.

## Phase 7 — Marketing et notifications

**État : fondations présentes, exploitation à finaliser.** Les campagnes, visites guidées, notifications navigateur et fonctions de notification sont dans le dépôt. Restent la validation des secrets Edge, le déploiement réel des fonctions si décidé, les essais sur appareils et la vérification des permissions et du consentement.

## Phase 8 — Finitions, sécurité, performances et sauvegardes

**État : en continu.** Priorités : protection contre les mots de passe divulgués, revue RLS, sauvegardes et restauration testée, optimisation des gros chunks, accessibilité, tests mobiles, observabilité et documentation de reprise.

## Règles de passage

Aucune phase ne doit commencer en réécrivant l’historique Git ou en rejouant les anciennes migrations. Pour un chantier SQL : sauvegarde, tests locaux, lecture préalable des données concernées, migration seule, contrôles après application, régénération des types, puis publication du front. Pour un chantier applicatif : tests ciblés, `npm run check`, documentation et commit identifiable.
