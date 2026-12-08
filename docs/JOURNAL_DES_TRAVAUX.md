# Glorious Destiny — journal des travaux

## 8 décembre 2026 — passation technique et audit de continuité

**Chantier.** Vérification du dépôt réel et création de la mémoire technique.

**Constats Git.** Le dépôt `stan77i/gloriousdestiny` a été inspecté depuis un clone propre. `main` et `origin/main` pointent sur `2db49f1`. L’ancien commit de référence `543335b` est présent sur `origin/lot-2-4-vente-comptoir` et les six commits du Lot 2.4 sont intégrés à `main`. L’arbre est propre. Les rapports `docs/LOT_2_1*.md` sont suivis et conservés.

**Tests.** `npm ci` puis `npm run check` : TypeScript, ESLint, Prettier, 58 fichiers Vitest et 472 tests, build et recherche de secrets réussis. Aucun test SQL de production ni écriture Supabase n’a été effectué.

**Déploiement.** GitHub Pages répond en HTTP 200. Le dernier workflow public GitHub Actions pour `main` et `2db49f1` est réussi. Aucun déploiement Vercel n’a été confirmé.

**Décision.** Ne pas modifier le fonctionnement de l’application, ne pas toucher à Supabase ni à l’inventaire, et créer uniquement la documentation permanente demandée.

**Documents.** Création de `ETAT_ACTUEL_PROJET.md`, `ROADMAP.md`, `JOURNAL_DES_TRAVAUX.md` et `REPRISE_PAR_UNE_AUTRE_IA.md`.

## 7–8 décembre 2026 — état hérité vérifié dans Git

`main` contient les travaux du Lot 2.4, les notifications et tutoriels, ainsi qu’une mise à jour de catalogue en `2db49f1`. Les rapports historiques décrivent les Lots 2.0 et 2.1, les migrations et la procédure de production. Ces rapports ne sont pas remplacés par la présente documentation.

## 7 décembre 2026 — Lot 2.4

Le commit `543335b` et ses cinq ancêtres de chantier couvrent la vente au comptoir : routes, écran Vendre, catalogue et panier, encaissement, reçu, liste des ventes et vérifications finales. L’intégration dans `main` est matérialisée par `6435b09`.

## 6–7 décembre 2026 — Lots 2.0 et 2.1

Les rapports existants documentent les encaissements manuels et l’inventaire d’ouverture. Ils rappellent les règles de non-réécriture de l’historique Supabase, de sauvegarde avant migration et de protection du stock. L’état de production décrit dans ces rapports doit être relu en lecture seule avant toute action future.

## Règle du journal

Chaque prochain chantier doit ajouter une entrée datée avec son périmètre, ses décisions, ses tests, son commit, son déploiement éventuel et ses points non terminés. Une entrée doit renvoyer vers un rapport existant au lieu de recopier son contenu.
