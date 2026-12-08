# Glorious Destiny — reprise projet

## État réel

- Branche de travail : `reprise-phase-5-operations`.
- `main` reste inchangée à `2db49f1` (`fix: update catalogue prices 2026-12`).
- Dernier commit fonctionnel avant livraison : `7a4cf0f` (`feat: finaliser les opérations hors connexion`). Le commit de livraison documentaire est créé séparément après le contrôle final.
- Cette session n'a exécuté aucune écriture Supabase, aucun déploiement et aucun push. En lecture seule,
  le projet `jsaggenlgszbosgjymmz` indique toutefois que la migration distante `20261208111231`
  (`marketing_campagnes`) est déjà appliquée ; le schéma présent correspond au marketing local,
  dont le fichier conservé est versionné `20261210090000`.

## Fonctionnalités réellement disponibles

- Phase 5 : IndexedDB/repli mémoire, séparation par compte, file d’opérations, synchronisation séquentielle et écran Dépenses.
- Hors connexion finalisé pour les dépenses, réceptions fournisseur et versements : chaque service conserve une clé d’idempotence et dispose d’un exécuteur de reprise.
- Hors connexion également intégré pour les créations idempotentes de commandes, ventes comptoir, demandes de prestation, réservations de rendez-vous, ajustements/pertes/inventaires de stock ; chaque opération conserve son payload et sa clé jusqu’à la réponse serveur.
- La déconnexion efface le cache de lectures sans effacer les opérations non confirmées ; un verrou par compte empêche les synchronisations concurrentes.
- Cache TanStack Query persistant sur liste blanche, avec restauration des clés imbriquées autorisées et expiration locale de 24 heures.
- Écran `/admin/synchronisation`, protégé par l’accès personnel, pour les opérations non confirmées.
- Tutoriels : moteur de visite guidée, progression mémorisée, bouton d’aide, visites admin contextualisées par rôle et page, navigation précédente/suivante, fermeture et adaptation mobile.
- Notifications : centre équipe avec compteur et marquage lu/non lu, préférences par rôle, notifications clientes générées à partir de données réelles, abonnement Push et service worker. La réception Push réelle nécessite encore la configuration serveur décrite dans `docs/CHANTIER_TUTORIELS_NOTIFICATIONS_ETAPE_3.md`.

## Fichiers importants

- Hors ligne : `src/features/horsligne/stockage.ts`, `persistance.ts`, `synchronisation.ts`.
- Dépenses : `src/services/depenses.service.ts`, `src/pages/admin/PageAdminDepenses.tsx`.
- Guides : `src/features/aide/VisiteGuidee.tsx`, `moteur.ts`, `progression.ts`, `visites/visiteAdmin.ts`.
- Notifications : `src/features/notifications/`, `src/components/feedback/notifications/`, `src/services/notifications.service.ts`, `supabase/functions/envoyer-campagnes/`.
- Documentation détaillée phase 5 : `docs/ETAT_ACTUEL_GLORIOUS_DESTINY.md`.

## Décisions techniques

- Le cache local ne donne jamais de droits : `RequireStaff`, le rôle courant et les RLS restent l’autorité.
- Les lectures persistées sont limitées aux préfixes autorisés et expirent après 24 heures.
- Une opération hors ligne n’est `confirmee` qu’après réponse serveur.
- Les créations et opérations de stock citées ci-dessus ne sont mises en file qu’avec les RPC serveur vérifiées idempotentes ; les conflits sont donc rejoués côté serveur et non simulés dans le navigateur. Les versements fournisseurs sont couverts par `ajouter_paiement`.
- Les transitions de commande (confirmation, expédition, livraison, annulation, retour) et de rendez-vous (confirmation, annulation, clôture, reprogrammation) restent en ligne uniquement : leurs contrats actuels ne portent pas de clé de rejeu dédiée.
- Les notifications marketing ne doivent pas contourner le consentement et ne sont pas déclarées
  opérationnelles côté serveur sans fonction Edge, secrets VAPID, appel planifié et état moteur vérifiable.
  Le schéma distant est présent, mais aucune fonction Edge `envoyer-campagnes` n'est déployée et
  `marketing_moteur` ne contient aucune ligne.

## Tests

Le typecheck et les tests ciblés des opérations hors ligne passent après l’intégration : 22 tests
dans 3 fichiers (dont commandes, ventes, prestations, rendez-vous et stock). Le check complet doit
être relancé avant le commit final ; les avertissements jsdom et la taille de chunk Vite restent
non bloquants s’ils réapparaissent.

## Limites restantes

Le parcours navigateur authentifié et une coupure réseau réelle avec compte autorisé restent à valider lorsqu’un tel environnement sera disponible ; aucun résultat n’est extrapolé sans session.

Les transitions métier non idempotentes restent en ligne uniquement. Pour Push marketing, ne pas rejouer la migration locale sans comparer d'abord la version distante
`20261208111231` et le fichier local `20261210090000`. Avant toute mise en service, obtenir une
autorisation explicite pour les secrets, le déploiement Edge et la planification ; vérifier ensuite
un passage réel via `marketing_moteur`.

La livraison reste locale sur `reprise-phase-5-operations` : aucun push, aucune fusion, aucun déploiement et aucune opération Supabase n’ont été effectués.
