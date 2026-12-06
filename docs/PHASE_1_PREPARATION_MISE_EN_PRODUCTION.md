# Phase 1 — Préparation de la mise en production

Rapport de préparation du 6 décembre 2026. **Aucune opération de production n'a été faite** : ni Supabase, ni
Vercel, ni GitHub (rien d'envoyé), aucune migration modifiée, aucun fichier ni aucune donnée supprimés.

## 1. État Git

| Contrôle                       | Résultat                                                                                                 |
| ------------------------------ | -------------------------------------------------------------------------------------------------------- |
| Branche                        | `phase-1-fondation-commerciale`, partie de `main` = `8241632` (identique à `origin/main` sur GitHub)     |
| Modifications non enregistrées | aucune (arbre propre, aucun stash, aucun fichier non suivi hors `sauvegardes/` et `dist/`, aucun `.env`) |
| Commit final de la phase 1     | **`d5301f1`**, et non `13d999a` (voir ci-dessous)                                                        |
| Commits de la phase 1          | `6b7007c`, `2074a27`, `a8c4452`, `13d999a`, `6b95a51`, `d5301f1` (+ le commit de ce rapport)             |
| Envoi sur GitHub               | aucun ; `main` distant inchangé, donc la branche s'y fusionnera sans conflit (avance rapide possible)    |

**Écart important** : `13d999a` n'est pas l'ensemble final. Deux commits validés ensuite le complètent :

- `6b95a51` : compte rendu des corrections finales (documentation seule) ;
- `d5301f1` : traitement des réceptions sans coût vendues avant valorisation — **modifie les migrations**
  `20261206100200_couts.sql` et `20261206100300_ventes_paiements_depenses.sql` et le retour arrière `…100200…down.sql`.

C'est `d5301f1` (ou ce qui le suit) qui doit être mis en production ; `13d999a` seul laisserait le défaut des ventes
estimées non signalées.

## 2. Sauvegardes réalisées

Dossier `sauvegardes/phase1-20261206-184623Z/` (exclu de Git par `.git/info/exclude`, sans modifier `.gitignore`).

| Fichier                                                   | Contenu                                                                        | Vérification                                                                           |
| --------------------------------------------------------- | ------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------- |
| `gloriousdestiny-toutes-branches.bundle`                  | dépôt Git complet (toutes branches, 67 commits, historique entier)             | `git bundle verify`, clone de contrôle, `git fsck`, arbre identique à `d5301f1`        |
| `phase1-seule-main..branche.bundle`                       | les seuls commits de la phase 1 (à appliquer sur `main` de GitHub)             | `git bundle verify`                                                                    |
| `projet-phase1-d5301f1.tar.gz`                            | fichiers du projet à `d5301f1`                                                 | somme SHA-256                                                                          |
| `projet-phase1-13d999a.tar.gz`                            | fichiers du projet à `13d999a` (pour comparaison)                              | somme SHA-256                                                                          |
| `patches-phase1/` (6 fichiers)                            | commits de la phase 1 au format patch                                          | —                                                                                      |
| `base-locale-postgres.dump`                               | base PostgreSQL locale complète (format personnalisé `pg_dump`)                | restaurée dans une base `verif_restauration` : 53 tables, 140 fonctions, mêmes comptes |
| `base-locale-schema.sql`, `base-locale-roles.sql`         | schéma lisible, rôles                                                          | —                                                                                      |
| `SHA256SUMS`                                              | empreintes de tous les fichiers                                                | `sha256sum -c` : tout OK                                                               |
| `gloriousdestiny-incomplet-avant-unshallow.bundle.ancien` | premier paquet, incomplet (dépôt cloné partiellement) — conservé, non supprimé | ne pas utiliser                                                                        |

Pour compléter le paquet, l'historique a été **récupéré** depuis GitHub en lecture seule (`git fetch --unshallow`) :
rien n'a été envoyé.

**Limites** :

- la base locale est une base de **test** (migrations + données d'exemple) ; elle ne contient aucune donnée réelle.
  La sauvegarde qui compte avant la mise en production est celle de la base **Supabase de production** (§ 5, étape 1) ;
- ce conteneur est temporaire : les sauvegardes disparaissent à la fin de la session. Les fichiers essentiels
  vous sont envoyés pour téléchargement ; un envoi sur GitHub (sur autorisation) les mettrait aussi à l'abri.

## 3. Contrôles effectués

### Migrations

| Ordre | Fichier                                        | Lignes | SHA-256 (début) | Retour arrière (ordre inverse)                     |
| ----- | ---------------------------------------------- | ------ | --------------- | -------------------------------------------------- |
| 1     | `20261206100000_permissions.sql`               | 95     | `976b831d…`     | 4e : `…100000_permissions.down.sql`                |
| 2     | `20261206100100_referentiels_commerce.sql`     | 152    | `1f0a1baf…`     | 3e : `…100100_referentiels_commerce.down.sql`      |
| 3     | `20261206100200_couts.sql`                     | 655    | `fb5805fb…`     | 2e : `…100200_couts.down.sql`                      |
| 4     | `20261206100300_ventes_paiements_depenses.sql` | 1 443  | `20ed0c12…`     | 1er : `…100300_ventes_paiements_depenses.down.sql` |

- Ce sont les 4 dernières des 37 migrations ; l'ordre des noms est l'ordre d'exécution.
- Aucune ne contient `begin`/`commit` (chacune est exécutée dans une transaction par Supabase : échec = rien appliqué),
  ni `create extension`, `concurrently`, `drop table`, `drop column`, `delete`, `truncate`.
- Modifications d'objets existants : contraintes de `commandes` et `mouvements_stock` **élargies** (supprimées puis
  recréées : toute ligne valide avant le reste) ; `receptionner` et `enregistrer_paiement` redéfinies ; colonnes
  ajoutées à `receptions` et `reception_lignes` ; droits de lecture des coûts de réception resserrés ;
  déclencheurs ajoutés sur `mouvements_stock` et `commande_lignes`. Données insérées : modes de paiement, catégories
  de dépenses, paramètre de remise, copie des commandes déjà payées dans `paiements` (`origine = 'reprise'`).
- Droits : chaque nouvelle fonction est vérifiée en base locale — aucune n'est exécutable par `anon` ; fonctions
  internes inaccessibles même à `authenticated` (sauf `private.peut`, voulu).
- Les 4 scripts de retour arrière sont transactionnels (`begin`/`commit`) et testés.

### Tests (relancés sur l'état sauvegardé)

| Commande                        | Résultat                                                                                      |
| ------------------------------- | --------------------------------------------------------------------------------------------- |
| `bash scripts/test-db.sh`       | réussi (22 fichiers SQL, 5 tests de concurrence)                                              |
| `bash scripts/test-rollback.sh` | réussi (schéma identique à avant la phase 1, données intactes, réapplication, retour protégé) |
| `npm run -s check`              | réussi (types, lint, format, 101 tests, build, aucun secret)                                  |

### Procédure documentée (`PHASE_1_FONDATION_COMMERCIALE.md` § 9) : relecture

La procédure est juste sur le fond mais incomplète sur quatre points, intégrés à la checklist ci-dessous :

1. elle ne prévoit pas de vérifier l'**historique des migrations** de production avant `supabase db push` ;
2. elle parle de « déployer le front » sans préciser que **toute fusion dans `main` publie immédiatement** le site sur
   GitHub Pages (`.github/workflows/pages.yml`) : la fusion doit donc venir **après** la migration ;
3. elle ne prévoit pas de **contrôle des droits** propre à Supabase (droits par défaut accordés aux nouveaux objets) ;
4. elle ne traite pas Vercel (non configuré dans le dépôt).

## 4. Risques, dépendances, prérequis, points bloquants

### Points bloquants (à lever avant toute opération)

| #   | Point                                                                                                                                                                                       | Qui                         |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------- |
| B1  | Pas d'accès à Supabase depuis cet environnement (connecteur Supabase refusé par le proxy réseau) : je ne peux ni lire l'état de production ni l'y appliquer.                                | vous (réseau ou connecteur) |
| B2  | `supabase/config.toml` absent : `supabase db push` exige `supabase link --project-ref jsaggenlgszbosgjymmz` et le mot de passe de la base (jamais dans le code).                            | vous                        |
| B3  | Historique des migrations de production inconnu : si les 33 migrations précédentes n'y sont pas enregistrées (`supabase_migrations.schema_migrations`), `db push` tenterait de les rejouer. | contrôle P1 ci-dessous      |

### Risques

| Risque                                                                                                            | Gravité | Parade                                                                                                           |
| ----------------------------------------------------------------------------------------------------------------- | ------- | ---------------------------------------------------------------------------------------------------------------- |
| Front publié avant la migration (fusion dans `main` trop tôt) : l'écran Stock appelle `lister_receptions` absente | haute   | fusionner dans `main` seulement après la migration et ses contrôles                                              |
| Front ancien après migration : l'ancien écran lit directement les coûts des réceptions, désormais fermés          | moyenne | courte fenêtre entre migration et fusion ; l'historique des réceptions peut afficher une erreur pendant ce temps |
| Nom d'une contrainte différent en production (modifiée à la main) : migration 2 échoue                            | faible  | contrôle P3 ; l'échec annule toute la migration (transaction)                                                    |
| Valeur de `commandes.mode_paiement` hors `especes`/`mobile_money` : nouvelle clé étrangère refusée                | faible  | contrôle P4                                                                                                      |
| Droits par défaut de Supabase plus larges que la base de test locale                                              | moyenne | contrôle C3 après migration (aucune nouvelle table ou fonction ouverte à `anon`)                                 |
| Version PostgreSQL : tests locaux en 16.15, production probablement en 17                                         | faible  | aucune fonction propre à une version ; contrôle P2                                                               |
| Base de test locale = imitation d'`auth` (`local_supabase_stubs.sql`), pas le vrai Supabase Auth                  | faible  | essai réel avec le compte propriétaire de test (étape 6)                                                         |
| Sauvegarde : le plan gratuit n'a qu'une sauvegarde quotidienne, sans restauration à la minute                     | moyenne | sauvegarde manuelle (`pg_dump`) juste avant                                                                      |
| Retour arrière impossible pour les contraintes (migration 2) dès qu'une vente boutique existe                     | voulu   | les autres retours restent possibles (archivage) ; contraintes élargies sans effet sur l'ancien site             |
| Types `src/types/database.ts` non régénérés (seule `lister_receptions` ajoutée à la main)                         | faible  | régénérer après migration (étape 7)                                                                              |
| `seed.sql` (données d'exemple) ne doit **jamais** être appliqué en production                                     | haute   | `db push` ne l'applique pas ; ne pas utiliser `--include-seed` ni `db reset`                                     |

### Dépendances et ordre obligatoire

Sauvegarde production → contrôles préalables → migrations 1 à 4 (dans l'ordre, ensemble) → contrôles après
migration → compte propriétaire de test et essai → types → envoi sur GitHub et fusion dans `main` (publication
GitHub Pages) → Vercel (indépendant, après).

## 5. Checklist (chaque étape demande votre autorisation)

### Supabase

| Étape | Opération                                                                                                                     | Type         |
| ----- | ----------------------------------------------------------------------------------------------------------------------------- | ------------ |
| 0     | Lever B1 et B2 (accès réseau ou connecteur ; `supabase link`)                                                                 | prérequis    |
| 1     | **Sauvegarde** : sauvegarde du tableau de bord Supabase **et** `pg_dump` complet (schéma + données) conservé hors de Supabase | lecture      |
| 2     | Contrôles préalables P1 à P5 (lecture seule, ci-dessous)                                                                      | lecture      |
| 3     | `supabase db push --dry-run` : doit lister **exactement** les 4 migrations `20261206100000` à `20261206100300`                | lecture      |
| 4     | Application : `supabase db push` (ou les 4 fichiers dans l'éditeur SQL, dans l'ordre, un par un)                              | **écriture** |
| 5     | Contrôles après migration C1 à C5 (lecture seule)                                                                             | lecture      |
| 6     | Créer le compte propriétaire de test (profil `owner`) ; vente d'essai 5 × 3 000 puis annulation le jour même                  | **écriture** |
| 7     | `supabase gen types typescript --project-id jsaggenlgszbosgjymmz > src/types/database.ts`, puis `npm run -s check`, commit    | local        |
| 8     | Conseillers Supabase (Security / Performance Advisors) : aucune nouvelle alerte                                               | lecture      |

Contrôles préalables (lecture seule) :

```sql
-- P1 : historique des migrations — les 33 premières doivent y figurer, aucune des 4 nouvelles.
select version from supabase_migrations.schema_migrations order by version;
-- P2 : version de PostgreSQL.
select version();
-- P3 : contraintes que la migration 2 remplace (6 lignes attendues).
select conrelid::regclass, conname from pg_constraint
where conname in ('commandes_mode_paiement_check', 'commandes_statut_paiement_check', 'mouvements_stock_type_check',
                  'mouvements_signes_par_type', 'mouvements_stock_reference_type_check', 'mouvements_motif_obligatoire');
-- P4 : modes de paiement existants (attendu : especes, mobile_money ou vide).
select mode_paiement, count(*) from public.commandes group by 1;
-- P5 : volumes (durée des verrous) et commandes payées à recopier.
select (select count(*) from public.commandes) as commandes, (select count(*) from public.mouvements_stock) as mouvements,
       (select count(*) from public.commandes where statut_paiement = 'paye') as payees;
```

(P3 : la liste contient 6 noms ; `commandes_mode_paiement_check` et `commandes_statut_paiement_check` doivent exister,
ainsi que les 4 contraintes de `mouvements_stock`.)

Contrôles après migration (lecture seule) :

```sql
-- C1 : les 4 versions enregistrées.
select version from supabase_migrations.schema_migrations where version like '20261206%';
-- C2 : reprise des paiements = nombre de commandes payées (P5).
select count(*) from public.paiements where origine = 'reprise';
-- C3 : rien d'ouvert aux visiteurs (attendu : 0 ligne).
select n.nspname, p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname in ('public', 'private') and has_function_privilege('anon', p.oid, 'execute')
  and p.proname in ('enregistrer_vente', 'retourner_vente', 'annuler_vente', 'ajouter_paiement', 'annuler_paiement',
                    'enregistrer_depense', 'annuler_depense', 'definir_cout', 'valoriser_reception', 'lister_receptions',
                    'obtenir_vente', 'recu_vente', 'regler_remise_max', 'integrer_cout', 'consommer_sans_cout');
select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public' and c.relkind = 'r' and has_table_privilege('anon', c.oid, 'select')
  and c.relname in ('ventes', 'vente_lignes', 'vente_lignes_couts', 'vente_retours', 'vente_retour_lignes', 'paiements',
                    'depenses', 'couts_variantes', 'couts_historique', 'mouvements_couts', 'commande_lignes_couts',
                    'mouvements_sans_cout', 'commande_retours', 'modes_paiement', 'categories_depenses');
-- C4 : coûts de réception fermés au rôle authenticated (attendu : false).
select has_column_privilege('authenticated', 'public.reception_lignes', 'cout_unitaire_fcfa', 'select');
-- C5 : RLS active sur toutes les nouvelles tables (attendu : 0 ligne).
select relname from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r' and not relrowsecurity
  and relname in ('ventes', 'paiements', 'depenses', 'couts_variantes', 'commande_retours', 'mouvements_sans_cout');
```

### GitHub (publication du front actuel)

| Étape | Opération                                                                                                   | Type         |
| ----- | ----------------------------------------------------------------------------------------------------------- | ------------ |
| G1    | Envoyer la branche `phase-1-fondation-commerciale` (sans fusion) : met le travail à l'abri, ne publie rien  | **écriture** |
| G2    | Après les contrôles C1–C5 : fusionner dans `main` → GitHub Pages republie le site automatiquement           | **écriture** |
| G3    | Vérifier le site publié : connexion propriétaire, page Stock (historique des réceptions), commande en ligne | lecture      |

G1 peut être fait dès maintenant si vous l'autorisez (aucun effet sur le site).

### Vercel (traité séparément, aucun réglage dans le dépôt)

| Étape | Opération                                                                                                                                                                                    | Type         |
| ----- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------ |
| V1    | Choisir : Vercel remplace GitHub Pages, ou s'y ajoute (deux sites publiés à garder synchrones)                                                                                               | décision     |
| V2    | Créer le projet Vercel relié au dépôt ; framework Vite ; commande `npm run build` ; dossier `dist`                                                                                           | **écriture** |
| V3    | Variables d'environnement : `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY` (valeurs publiques, déjà dans `pages.yml`) ; **pas** de `BASE_PATH` (site à la racine) ; aucune clé secrète | **écriture** |
| V4    | Réécriture des adresses vers `index.html` (application d'une seule page) : un `vercel.json` à ajouter au dépôt — modification de code, donc sur autorisation                                 | **écriture** |
| V5    | Supabase › Authentication › URL Configuration : ajouter le domaine Vercel aux adresses de redirection autorisées                                                                             | **écriture** |
| V6    | Déploiement de prévisualisation, vérifications (connexion, pages, mobile 390 px, ordinateur 1440 px), puis production et domaine                                                             | **écriture** |

### Retour arrière en production (si nécessaire)

1. Front : annuler la fusion dans `main` (`git revert`) → GitHub Pages republie l'ancien site.
2. Base : scripts `supabase/rollback/*.down.sql` dans l'ordre inverse (100300 → 100200 → 100100 → 100000) ; aucune
   donnée supprimée (archivage) ; 100100 refuse de s'exécuter si des ventes en boutique existent (voulu).
3. En dernier recours : restauration de la sauvegarde de l'étape 1.

## 6. Opérations qui nécessitent votre autorisation

1. Lever les blocages B1 et B2 (accès Supabase, `supabase link`, mot de passe de la base — à saisir par vous).
2. Sauvegarde et contrôles en lecture seule sur la production (étapes 1 à 3).
3. Application des 4 migrations (étape 4).
4. Création du compte propriétaire de test et vente d'essai (étape 6).
5. Envoi de la branche sur GitHub (G1), puis fusion dans `main` = publication (G2).
6. Toutes les étapes Vercel (V1 à V6), dont l'ajout d'un `vercel.json`.
