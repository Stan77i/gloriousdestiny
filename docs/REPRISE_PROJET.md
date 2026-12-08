# Glorious Destiny — reprise projet

## État réel

- Branche de travail : `reprise-phase-5-operations`.
- `main` reste inchangée à `2db49f1` (`fix: update catalogue prices 2026-12`).
- Dernier commit local de cette reprise : `05e20d5` (`feat: avancer le mode hors ligne et les dépenses`).
- Aucun push, déploiement, migration SQL ou changement Supabase distant.

## Fonctionnalités réellement disponibles

- Phase 5 : IndexedDB/repli mémoire, séparation par compte, file d’opérations, synchronisation séquentielle et écran Dépenses.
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
- Ventes et rendez-vous ne sont pas mis en file tant que l’idempotence serveur n’est pas démontrée.
- Les notifications marketing ne doivent pas contourner le consentement et ne sont pas déclarées opérationnelles côté serveur sans migration, secrets VAPID et déploiement.

## Tests

`npm run -s check` était vert après le commit `05e20d5` : tests, typecheck, lint, formatage, build et contrôle des secrets. Les nouveaux tests de persistance couvrent la restauration admin imbriquée et l’expiration. Relancer `npm run -s check` après toute modification.

## Prochaines actions exactes

1. Rejouer le check complet et vérifier le statut Git avant chaque nouveau chantier.
2. Effectuer une vérification navigateur réelle des écrans `/admin/depenses` et `/admin/synchronisation` avec un compte de test autorisé.
3. Pour ventes/rendez-vous, inspecter les RPC et préparer uniquement une proposition d’idempotence/migration, sans l’appliquer.
4. Pour Push marketing, configurer les secrets et appliquer la migration uniquement après autorisation explicite ; sinon laisser l’infrastructure documentée comme non activée.
5. Créer un commit local séparé par chantier et ne jamais pousser automatiquement.
