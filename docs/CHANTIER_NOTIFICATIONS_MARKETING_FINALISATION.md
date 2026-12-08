# Finalisation des notifications marketing Push

**Date :** 8 décembre 2026  
**Branche :** `reprise-phase-5-operations`  
**Projet Supabase lu :** `jsaggenlgszbosgjymmz` (`glorious destiny pwa`)

## Résultat

Le code local de réception Push, d’abonnement par catégories, de consentement, de ciblage et de logique d’envoi est déjà présent. Aucun défaut applicatif confirmé n’a nécessité de recréer ou modifier ces systèmes.

Le schéma marketing est réellement présent dans Supabase : les quatre tables (`abonnements_push_publics`, `campagnes_marketing`, `envois_campagne`, `marketing_moteur`) existent avec RLS activé, les contraintes de catégories/statuts/consentement sont présentes et les RPC de gestion, ciblage, réservation, notification et purge sont exposées avec les droits attendus. Supabase le référence sous la migration `20261208111231` (`marketing_campagnes`). Le dépôt conserve le fichier local `20261210090000_marketing_campagnes.sql`, dont le contenu correspond aux garde-fous observés ; cette différence de version doit être réconciliée avant toute nouvelle migration.

Le Push marketing n’est pas opérationnel côté serveur : aucune Edge Function `envoyer-campagnes` n’est déployée, `marketing_moteur` ne contient aucune ligne, et aucune planification n’a été exécutée par cette session. La présence des secrets n’a pas été exposée ni supposée ; aucune valeur secrète n’a été lue ou écrite.

## Modifications locales

- Mise à jour de `docs/REPRISE_PROJET.md` avec l’état distant réel, la dérive de version de migration et les résultats de tests.
- Mise à jour de `docs/ETAT_ACTUEL_GLORIOUS_DESTINY.md` avec le statut réel du schéma et du moteur marketing.
- Mise à jour de `docs/CHANTIER_TUTORIELS_NOTIFICATIONS_ETAPE_3.md` pour distinguer le schéma déjà présent de la fonction Edge non déployée.
- Création de ce rapport.
- Aucun code métier, aucune migration SQL, aucun secret, aucune configuration de planification et aucun fichier de production n’a été modifié.

## Vérifications

- `npm test -- --run supabase/functions/envoyer-campagnes/logique.test.ts` : **8/8**.
- Tests ciblés tutoriels et notifications : **64/64**.
- `npm run -s check` : **61 fichiers, 478 tests**, typecheck, lint, formatage, build et contrôle des secrets réussis.
- Avertissements observés : messages jsdom connus (`scrollBy`, `act`, `HydrateFallback`), sans échec de test.
- `git diff --check` et le statut Git doivent être rejoués juste avant le commit.

## Opérations Supabase effectuées

Lectures uniquement : liste des migrations, liste des tables, inspection des colonnes/contraintes/RLS et des droits des RPC, lecture de l’état `marketing_moteur`, liste des Edge Functions. Aucun `apply_migration`, SQL d’écriture, secret, déploiement ou planification n’a été lancé.

## Blocage et prochaine action autorisée

La mise en service réelle exige une autorisation explicite avant toute opération persistante : comparer/réconcilier la migration distante `20261208111231` avec le fichier local `20261210090000`, vérifier les noms de secrets sans en afficher les valeurs, déployer l’Edge Function, puis activer la planification et vérifier un passage réel via `marketing_moteur`. Tant que ces étapes ne sont pas autorisées et réalisées, l’interface doit présenter l’envoi comme non activé.
