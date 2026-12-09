# État final du projet Glorious Destiny

Dernière mise à jour : 9 décembre 2026. Ce document décrit l’état vérifié de la branche `audit/journal-centralise` après les corrections du journal centralisé. La publication en production reste suspendue aux prérequis Supabase ci-dessous.

## Références Git

- `main` et `origin/main` restent sur `4beb69c637d029d1c541c76111cb565a4fe11c1b` (`Merge restored original design into main`).
- Le commit applicatif poussé sur `audit/journal-centralise` et `origin/audit/journal-centralise` est `6f974641819582342c0932863533523e63506e1d` (`fix(audit): sécuriser le journal centralisé`). Son commit de base est `968df04b6aabf2ab17620cdcb768a591d5582ccd`. Le présent document est livré dans un commit documentaire distinct sur cette même branche.
- La branche de sauvegarde `origin/backup/pre-design-restore-53548ec` reste présente à `53548ecb76c006e6bc9c5a0fa3364dcd21c02253`. La branche `origin/restore/design-original-audit` reste présente à `0b5b35ea99be6006237c9a944ecccffd93e0beb9`.
- Le commit de référence `910419650fbdf3580da15737cc1212173d703ffc` n’a pas été retrouvé lors des contrôles précédents.
- La branche d’audit est poussée. Elle n’est pas fusionnée dans `main`. Aucun push forcé, aucune suppression de branche et aucune modification de la sauvegarde n’ont eu lieu.

## Corrections livrées

Les changements sont limités aux fichiers suivants :

- `supabase/migrations/20261210100000_journal_centralise.sql`
- `supabase/tests/audit_centralise.test.sql`
- `src/services/audit.service.ts`
- `src/services/audit.service.test.ts`
- `src/features/audit/requetes.ts`
- `src/pages/admin/PageAdminJournal.tsx`

Les snapshots sont expurgés récursivement tout en conservant les valeurs métier nécessaires. La RPC expose les sources audit, stock et agenda sans dupliquer les journaux spécialisés. Les tests couvrent aussi les suppressions, les accès RLS/EXECUTE, les lectures séparées par utilisateur, la validation des filtres et le recalage des pages après disparition des événements consultés.

Le flux Realtime écoute les tables pertinentes et déclenche une actualisation à la souscription ou à une erreur de canal. La page utilise la page effective renvoyée par le serveur. `src/main.tsx` n’a pas été modifié et le design restauré est préservé. La fonction existante `private.a_role` et ses droits n’ont pas été modifiés.

## Vérifications locales

- `bash scripts/test-db.sh` : réussi. Toutes les migrations locales ont été rejouées dans PostgreSQL local temporaire; tous les tests SQL et les scénarios de concurrence ont passé.
- `npm run -s check` : réussi. Types, lint, formatage, 67 fichiers de test et 497 tests Vitest, build de production et scan des secrets ont passé.
- `git diff --check` : réussi avant commit. Le scan a signalé zéro secret parmi 796 fichiers analysés.
- `npm run -s check:supabase` : n’a pas contrôlé un environnement Supabase local, car les identifiants ne sont pas configurés dans `.env.local`.
- Le build signale encore des bundles minifiés de plus de 500 kB. Le build termine avec succès; cet avertissement n’a pas été traité dans ce périmètre.

Les vérifications SQL locales ne prouvent pas le comportement du schéma distant. Aucun test d’intégration du RPC sur la base de production n’a été réalisé.

## Supabase et migrations

Le projet cible confirmé est `glorious destiny pwa`, ID `jsaggenlgszbosgjymmz`, région `eu-west-3`, état `ACTIVE_HEALTHY`, PostgreSQL `17.11.0.018`. L’historique distant consulté s’arrête à `20261208201317` (`corriger_endpoint_push_apple_sans_echappement`). La migration centrale `20261210100000_journal_centralise` n’y apparaît pas et n’a pas été appliquée.

L’historique distant ne correspond pas à la numérotation locale. Par exemple, la migration marketing locale `20261210090000_marketing_campagnes.sql` correspond à une entrée distante portant la version `20261208111231`. La migration locale `20261209090000_caisse_prix_statistiques.sql` a elle aussi une version distante différente (`20261207114107`). L’historique doit être réconcilié avant toute application; ne pas marquer artificiellement des migrations comme appliquées.

L’état des sauvegardes n’est pas exposé par les outils disponibles et n’a pas été confirmé. Aucune migration distante n’a été appliquée. Avant reprise, confirmer une sauvegarde restaurable et son périmètre, réconcilier l’historique et les dépendances, puis vérifier le plan et les conséquences de la migration centrale. Après application autorisée, relire l’historique distant, vérifier les objets/RLS/ACL et effectuer un test fonctionnel avant toute publication de l’interface en production.

## Déploiements vérifiés

- Vercel preview pour `6f974641819582342c0932863533523e63506e1d` : `READY`, URL [gloriousdestiny-glf7pwaez-stan-levis.vercel.app](https://gloriousdestiny-glf7pwaez-stan-levis.vercel.app). La preview est distincte de la production et est protégée par SSO. Le RPC central n’étant pas appliqué sur Supabase, cette preview ne constitue pas une validation bout en bout du journal.
- Vercel production : `READY` sur `main`, commit `4beb69c637d029d1c541c76111cb565a4fe11c1b`, URL [gloriousdestiny-92cmf9545-stan-levis.vercel.app](https://gloriousdestiny-92cmf9545-stan-levis.vercel.app). Aucune nouvelle version de production n’a été publiée.
- GitHub Pages : le workflow [Publication GitHub Pages](https://github.com/Stan77i/gloriousdestiny/actions/runs/48252431012) a terminé avec succès sur `main`, commit `4beb69c637d029d1c541c76111cb565a4fe11c1b`. Aucun push sur `main` n’a eu lieu.

## Reprise

1. Dans Supabase, confirmer une sauvegarde restaurable pour le projet `jsaggenlgszbosgjymmz` et consigner l’heure et la portée du point de restauration.
2. Comparer les migrations locales avec l’historique et le schéma distants; résoudre la divergence de versions sans écraser ni marquer artificiellement des migrations.
3. Faire relire le plan de migration centrale et ses effets sur RLS, ACL, triggers, tables Realtime et dépendances. Appliquer uniquement après confirmation de la cible, des sauvegardes et du plan.
4. Vérifier le statut réel de la migration, les RPC et les privilèges sur la base cible, puis tester le journal avec les rôles et les données de l’environnement concerné.
5. Après réussite de ces contrôles, intégrer `audit/journal-centralise` à `main` sans écraser les changements existants, relancer les validations sur le résultat fusionné et vérifier les déploiements Vercel et GitHub Pages.

Tant que les étapes 1 à 4 ne sont pas confirmées, ne pas fusionner ni publier cette fonctionnalité en production.
