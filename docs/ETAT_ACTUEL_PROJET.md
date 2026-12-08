# Glorious Destiny — état actuel du projet

Dernière vérification : **8 décembre 2026**, dépôt `stan77i/gloriousdestiny`, branche `main`.

## État Git vérifié

- `main` local et `origin/main` pointent sur `2db49f1004855c52184f45aa0b42d0702da0113d` (`fix: update catalogue prices 2026-12`).
- L’ancien commit annoncé `543335b` existe toujours sur `origin/lot-2-4-vente-comptoir`, et il est ancêtre de `main`.
- L’intégration de Lot 2.4 dans `main` est confirmée pour les six commits `ec4b5de`, `d7e7ffb`, `d934b92`, `babbc0b`, `d88b504` et `543335b`.
- `main` est propre, sans modification locale ni fichier non suivi au moment de l’audit.
- Les branches distantes visibles comprennent notamment `main`, `lot-2-4-vente-comptoir`, `lot-2-1-inventaire-ouverture`, `lot-2-0-encaissements` et `phase-1-fondation-commerciale`.
- Tous les fichiers `docs/LOT_2_1*.md` sont déjà suivis par Git. Ils doivent être conservés ; ils ne sont pas des fichiers non suivis dans l’état actuel.

## Architecture

L’application est une PWA React 19 et TypeScript strict, compilée par Vite 8 et stylée avec Tailwind CSS 4. Supabase fournit PostgreSQL, l’authentification, les RPC métier, les politiques RLS et les fonctions Edge. Le navigateur n’utilise qu’une clé Supabase publishable.

Les principaux répertoires sont :

- `src/app/` : entrée, fournisseurs, routeur et gardes d’accès ;
- `src/components/` : composants d’interface partagés ;
- `src/domain/` : règles métier pures et valeurs métier ;
- `src/features/` : modules catalogue, panier, commandes, stock, ventes, rendez-vous, marketing, notifications et PWA ;
- `src/pages/` : écrans publics et administratifs ;
- `src/services/` : accès à Supabase et services métier ;
- `src/types/database.ts` : types de la base ;
- `supabase/migrations/` : migrations SQL versionnées ;
- `supabase/tests/` : scénarios SQL et tests de concurrence ;
- `.github/workflows/pages.yml` : contrôles puis publication GitHub Pages.

Au moment de l’audit, le dépôt contient 414 fichiers sous `src/`, 42 migrations et 29 fichiers de tests SQL. Ces nombres sont indicatifs et doivent être recalculés après une évolution importante.

## Fonctionnalités et lots présents

La vitrine, le catalogue, les fiches produits, le panier et la génération de commandes WhatsApp sont présents. L’application comprend également les rendez-vous, le stock, les livraisons, le tableau de bord, l’analyse, les notifications, les tutoriels guidés et l’administration du catalogue.

Les travaux commerciaux déjà intégrés couvrent notamment :

- Phase 1 / fondation commerciale : ventes, paiements manuels, retours, coûts, dépenses et rapprochement ;
- Lot 2.0 : encaissements de versements hors application, idempotence, références Mobile Money et remboursements protégés ;
- Lot 2.1 : écran et migration d’inventaire d’ouverture, avec protection SQL du stock ;
- Lot 2.2 : protections pendant les mises à jour ;
- Lot 2.3 : fondations techniques de la vente au comptoir ;
- Lot 2.4 : écran Vendre, catalogue et panier, encaissement manuel, reçu, liste des ventes et cibles tactiles ;
- travaux marketing et notifications : modèle de campagnes, visites guidées et réception push préparée ;
- mise à jour récente du catalogue et de ses prix, commit `2db49f1`.

Le code présent contient aussi les migrations préparées pour les statistiques caisse/prix et le marketing. Leur présence dans le dépôt ne suffit pas à prouver leur application en production.

## Commits importants

- `b40b05b` : fondation commerciale ;
- `6226cac` : Lot 2.0, migration appliquée selon la documentation du dépôt ;
- `20fa154` : Lot 2.1, inventaire d’ouverture ;
- `25ff5a5` : fondations vente au comptoir ;
- `ec4b5de` → `543335b` : six étapes de Lot 2.4 ;
- `6435b09` : fusion de la branche distante issue du travail Lot 2.4 ;
- `2db49f1` : dernier commit de `main` vérifié.

## Tests vérifiés localement

`npm ci` puis `npm run check` ont réussi le 8 décembre 2026 :

- TypeScript : réussi ;
- ESLint sans avertissement : réussi ;
- Prettier : réussi ;
- Vitest : **58 fichiers, 472 tests réussis** ;
- build Vite : réussi ;
- recherche de secrets : aucun secret détecté sur 755 fichiers.

Le build émet seulement l’avertissement connu de taille de certains chunks JavaScript, dont le bundle principal. Les tests affichent aussi des avertissements jsdom/React non bloquants (`scrollTo`, `act`, `HydrateFallback`).

Les tests SQL et de rollback n’ont pas été relancés dans cet audit, car ils dépendent d’un PostgreSQL/Supabase local ou d’outils dédiés. Les résultats antérieurs consignés dans les rapports restent des éléments historiques, pas une nouvelle exécution.

## Production et déploiements

GitHub Pages est vérifiable : `https://stan77i.github.io/gloriousdestiny/` répond en HTTP 200 le 8 décembre 2026. Le workflow public GitHub Actions du dernier push sur `main` est terminé avec la conclusion `success`, pour le SHA `2db49f1`.

Le dépôt contient `vercel.json`, mais aucun déploiement Vercel actif n’a été prouvé pendant cet audit. La publication de référence est donc GitHub Pages.

L’état Supabase réel et l’état de l’inventaire d’ouverture n’ont pas été interrogés depuis ce sandbox. Les documents existants déclarent une séance d’inventaire ouverte et un stock provisoire remis à zéro ; cette information doit être considérée comme historique tant qu’une lecture Supabase autorisée ne l’a pas confirmée. **Ne pas toucher aux données, ne pas restaurer les 1 000 unités provisoires et ne pas créer de seconde séance.**

## Migrations

Les migrations locales sont dans `supabase/migrations/`. Les rapports de production indiquent une correspondance spécifique entre l’historique Supabase et les fichiers locaux, car plusieurs anciennes migrations ont été découpées en morceaux en production. Il est interdit de rejouer l’historique, d’utiliser `supabase db push` ou de réparer l’historique sans procédure explicitement validée.

Une migration nouvelle doit être appliquée seule, après sauvegarde et contrôles, puis documentée dans `docs/MIGRATIONS_PRODUCTION.md`.

## Problèmes connus et risques

- La production Supabase doit être vérifiée avant toute action sur la séance d’inventaire.
- La régénération des types depuis Supabase est à faire après toute migration effectivement appliquée ; ne pas écraser `src/types/database.ts` avec des types non vérifiés.
- La protection Supabase contre les mots de passe divulgués est documentée comme non activée.
- Les gros chunks Vite peuvent être optimisés plus tard par découpage dynamique ; ce n’est pas un blocage fonctionnel.
- Les campagnes marketing et leurs fonctions Edge ne doivent pas être considérées comme opérationnelles uniquement parce que leur code est présent.
- Aucun paiement en ligne n’est ajouté : les clientes paient hors application, et l’application enregistre les versements ou ventes manuels.

## Tâches restantes

1. Confirmer avec accès Supabase autorisé l’état de la séance d’inventaire et saisir les quantités réelles uniquement par l’écran prévu.
2. Ne pas démarrer la Phase 3 tant que l’état de l’inventaire et les décisions de production ne sont pas clarifiés.
3. Préparer ensuite la Phase 3 — Finances — avec migration, tests SQL, tests d’interface et documentation.
4. Traiter séparément le hors-ligne, les approvisionnements, les prestations, les notifications et les finitions selon `docs/ROADMAP.md`.
