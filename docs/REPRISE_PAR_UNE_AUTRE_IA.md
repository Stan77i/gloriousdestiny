# Reprise par une autre IA

Ce document est le point d’entrée pour reprendre Glorious Destiny sans dépendre d’une conversation antérieure.

## 1. Commencer par vérifier le contexte

Lire dans cet ordre :

1. `CLAUDE.md` et `README.md` pour les règles générales et les commandes ;
2. `docs/ETAT_ACTUEL_PROJET.md` pour l’état Git et les risques actuels ;
3. `docs/ROADMAP.md` pour choisir le prochain chantier ;
4. `docs/ARCHITECTURE.md` pour les frontières de l’application ;
5. `docs/MIGRATIONS_PRODUCTION.md` avant toute action SQL ;
6. le rapport du lot concerné, notamment les `docs/LOT_2_1*.md` qui doivent être préservés.

Commencer par `git status --short --branch`, `git branch -avv` et `git log --oneline --decorate -20`. Ne jamais supposer qu’un commit, une branche ou un déploiement annoncé existe encore.

## 2. État de référence au 8 décembre 2026

`main` et `origin/main` sont sur `2db49f1`. Le Lot 2.4 est intégré à `main`, même si la branche distante `lot-2-4-vente-comptoir` pointe encore sur `543335b`. L’arbre vérifié était propre. Les rapports historiques `docs/LOT_2_1*.md` sont suivis par Git.

Le site GitHub Pages est accessible et le workflow du dernier push est réussi. Vercel n’est pas confirmé. L’état Supabase et l’état exact de l’inventaire ne sont pas à déduire d’une ancienne conversation : ils nécessitent une lecture autorisée.

## 3. Lancer les vérifications

Depuis la racine du dépôt :

```bash
npm ci
npm run check
```

Cette commande couvre typecheck, lint, format, Vitest, build et recherche de secrets. Au dernier contrôle : 58 fichiers et 472 tests Vitest ont réussi, le build a réussi et aucun secret n’a été trouvé.

Les tests SQL sont séparés :

```bash
npm run test:db
bash scripts/test-rollback.sh
```

Les exécuter seulement dans un environnement local prévu pour cela. Ne jamais les lancer contre la production. `npm run check:supabase` est une vérification de projet et ne remplace pas une autorisation de migration.

## 4. Règles de sécurité obligatoires

Ne pas réinitialiser, supprimer, restaurer ou écraser des fichiers existants. Ne pas toucher aux données Supabase ni à l’inventaire sans demande explicite et procédure documentée. Ne pas restaurer les 1 000 unités provisoires mentionnées dans les rapports historiques. Ne pas créer de seconde séance d’inventaire.

Ne jamais utiliser `supabase db push`, `supabase migration repair` ou une commande qui tente de réaligner l’historique de production. Une migration nouvelle s’applique seule, après sauvegarde complète et contrôles, puis doit être ajoutée au tableau de `docs/MIGRATIONS_PRODUCTION.md`.

Ne jamais ajouter une clé secrète dans `src/` ou dans le build. Le front ne doit recevoir que la clé Supabase publishable. Les fonctions SQL restent la frontière d’autorisation ; l’interface ne doit pas être considérée comme une protection suffisante.

## 5. Ce qui est terminé

La vitrine, le catalogue, les commandes WhatsApp, les rendez-vous, le stock de base, l’administration, les ventes manuelles, les encaissements hors application, les fondations de la caisse, l’inventaire d’ouverture et le Lot 2.4 sont présents dans `main`. Les tests unitaires et de routes passent selon le dernier contrôle local.

## 6. Ce qui reste à faire

La prochaine phase fonctionnelle est la Phase 3 — Finances. Avant de la commencer, confirmer l’état réel de l’inventaire en lecture seule et respecter les éventuelles décisions de production. Les phases suivantes couvrent le stock et l’approvisionnement, le hors-ligne, les prestations, le marketing et les finitions ; voir `docs/ROADMAP.md`.

Les éléments seulement préparés — notamment certaines migrations marketing, statistiques ou fonctions Edge — ne sont pas automatiquement des fonctionnalités déployées.

## 7. Méthode de travail pour chaque chantier

Avant de coder, formuler le périmètre et les fichiers concernés. Pendant le chantier, conserver les commandes de vérification et ne pas mélanger une migration avec une refonte applicative non nécessaire. Après le chantier : lancer les tests adaptés puis `npm run check`, mettre à jour `ETAT_ACTUEL_PROJET.md`, `ROADMAP.md` ou le rapport de lot concerné, ajouter une entrée à `JOURNAL_DES_TRAVAUX.md`, et noter le commit et le déploiement.

Avant un push, vérifier le diff, le statut Git, les fichiers non suivis, l’absence de secrets et le contenu du commit. Un commit documentaire doit rester séparé du code applicatif lorsqu’aucun comportement n’est modifié.

## 8. Prochaine tâche logique

Ne pas commencer la Phase 3 dans cette mission. La prochaine action sûre est une vérification Supabase en lecture seule de la séance d’inventaire, suivie de la clôture et de la saisie uniquement par le parcours prévu si la propriétaire l’autorise. Une fois cet état stabilisé, préparer la Phase 3 avec ses règles financières, ses tests SQL, ses tests d’interface et son plan de migration.
