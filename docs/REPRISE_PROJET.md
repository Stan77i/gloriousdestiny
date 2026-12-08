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
- Ventes, commandes, sorties de stock et rendez-vous ne sont pas mis en file tant que l’idempotence serveur n’est pas démontrée. Les versements fournisseurs sont couverts par `ajouter_paiement`.
- Les notifications marketing ne doivent pas contourner le consentement et ne sont pas déclarées
  opérationnelles côté serveur sans fonction Edge, secrets VAPID, appel planifié et état moteur vérifiable.
  Le schéma distant est présent, mais aucune fonction Edge `envoyer-campagnes` n'est déployée et
  `marketing_moteur` ne contient aucune ligne.

## Tests

Le check complet est vert après les modifications locales : 63 fichiers et 482 tests, typecheck,
lint, formatage, build et contrôle des secrets. Les tests ciblés hors connexion passent (10 tests
dans 5 fichiers) et les tests tutoriels/notifications passent (64). Les avertissements jsdom
(`scrollBy`, `act`) et la taille de chunk Vite restent non bloquants.

## Limites restantes

Le parcours navigateur authentifié et une coupure réseau réelle avec compte autorisé restent à valider lorsqu’un tel environnement sera disponible ; aucun résultat n’est extrapolé sans session.

Les ventes, commandes, sorties de stock et rendez-vous restent en ligne uniquement jusqu’à démonstration de leur idempotence serveur et de leurs politiques de conflit. Pour Push marketing, ne pas rejouer la migration locale sans comparer d'abord la version distante
`20261208111231` et le fichier local `20261210090000`. Avant toute mise en service, obtenir une
autorisation explicite pour les secrets, le déploiement Edge et la planification ; vérifier ensuite
un passage réel via `marketing_moteur`.

La livraison reste locale sur `reprise-phase-5-operations` : aucun push, aucune fusion, aucun déploiement et aucune opération Supabase n’ont été effectués.
