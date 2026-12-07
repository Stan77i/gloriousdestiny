# Glorious Destiny — Lot 2.1 : préparation technique avant commit

Date : 7 décembre 2026.
Branche locale : `lot-2-1-inventaire-ouverture`.
Projet Supabase : `jsaggenlgszbosgjymmz`, lecture seule.

**Avis : le lot est prêt pour un commit local.** Aucune correction n'est bloquante.

## 1. Fichiers modifiés et ajoutés

Il y a 31 fichiers, tous liés au lot 2.1.

### Modifiés (12)

| Fichier                                     | Contenu                                                                          |
| ------------------------------------------- | -------------------------------------------------------------------------------- |
| `src/types/database.ts`                     | Types régénérés depuis la production (§ 2)                                       |
| `docs/MIGRATIONS_PRODUCTION.md`             | Migration appliquée, empreintes, exécution, état actuel, précautions (§ 3)       |
| `scripts/test-rollback.sh`                  | Retour arrière et réapplication du lot 2.1, avec et sans séance                  |
| `supabase/tests/concurrence.sh`             | 2 tests de concurrence : ouverture contre commande, saisie contre commande       |
| `src/app/router/routes.tsx`                 | Route `/admin/stock/ouverture`, réservée à la propriétaire et à l'administration |
| `src/features/stock-admin/FicheArticle.tsx` | Article non compté : ajustement remplacé par un message                          |
| `src/features/stock-admin/ModalesStock.tsx` | Réception : article non compté non sélectionnable                                |
| `src/pages/admin/PageAdminStock.tsx`        | Badge « En cours d'inventaire », boutons bloqués, lien vers l'écran d'inventaire |
| `src/layouts/LayoutApp.tsx`                 | Bannière d'inventaire                                                            |
| `src/layouts/LayoutPublic.tsx`              | Bannière d'inventaire                                                            |
| `src/lib/errors/ErreurApp.ts`               | 6 messages d'erreur de l'inventaire                                              |
| `src/lib/errors/versErreurApp.ts`           | Correspondance entre les codes d'erreur de la base et ces messages               |

### Ajoutés (19)

**Base de données**

- `supabase/migrations/20261208090000_lot_2_1_inventaire_ouverture.sql`
- `supabase/rollback/20261208090000_lot_2_1_inventaire_ouverture.down.sql`
- `supabase/tests/inventaire_ouverture.test.sql`

**Front**

- `src/pages/admin/PageAdminInventaireOuverture.tsx` et son test
- `src/pages/admin/PageAdminStock.inventaire.test.tsx`
- `src/components/feedback/BandeauInventaire.tsx` et son test
- `src/domain/inventaireOuverture.ts` et son test
- `src/features/inventaire/useInventaireEnCours.ts`
- `src/features/stock-admin/inventaireOuverture.ts`
- `src/services/inventaireOuverture.service.ts`

**Rapports** (écrits à la racine, rangés depuis dans `docs/` au moment du commit)

- `LOT_2_1_PHASE_A_RAPPORT.md`
- `LOT_2_1_CORRECTIONS_RAPPORT.md`
- `LOT_2_1_AUDIT_FINAL.md`
- `LOT_2_1_CORRECTION_A1_RAPPORT.md`
- `LOT_2_1_VALIDATION_FINALE.md`
- `LOT_2_1_MISE_EN_PRODUCTION.md`
- et ce rapport

### Retiré

`supabase/.temp/cli-latest` : fichier vide, créé par la CLI Supabase pendant cette mission (`npx supabase --version`). Il n'avait rien à voir avec le lot.

## 2. Types Supabase

**Méthode.** Le script du dépôt (`npm run db:types`) utilise la CLI Supabase, qui demande un jeton d'accès absent de cet environnement. Les types ont donc été générés par l'outil Supabase `generate_typescript_types`, en lecture seule, pour le schéma `public`. C'est la méthode du commit `b40b05b`.

**Résultat.** Par rapport au dernier commit (`6226cac`), la génération ajoute 189 lignes et n'en retire aucune.

| Élément                        | Présent dans les types                                                                                                                                                                                         |
| ------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Tables (Row / Insert / Update) | `inventaire_ouverture`, `inventaire_ouverture_lignes`, `inventaire_ouverture_saisies`                                                                                                                          |
| Fonctions                      | `ouvrir_inventaire_ouverture`, `saisir_inventaire_ouverture`, `cloturer_inventaire_ouverture`, `rouvrir_inventaire_ouverture`, `inventaire_ouverture`, `inventaire_ouverture_a_compter`, `inventaire_en_cours` |

Les 7 fonctions déjà ajoutées à la main avaient les mêmes signatures que dans le fichier généré ; seule la mise en forme différait.

`private.proteger_inventaire_ouverture` n'apparaît pas dans les types, comme prévu : elle est privée et seul le déclencheur l'utilise.

## 3. Documentation mise à jour

Fichier : `docs/MIGRATIONS_PRODUCTION.md`.

**§ 1 et § 2**

- 46 versions en production.
- Ligne 46 du tableau : version `20261207032153`, nom `lot_2_1_inventaire_ouverture`, fichier `20261208090000_lot_2_1_inventaire_ouverture.sql`.
- La mention « en attente » est remplacée par « Aucune migration en attente ».
- Empreintes SHA-256, identiques aux copies de `sauvegardes/prod-avant-lot21-20261207-031729Z/SHA256SUMS` :
  - migration : `9268ee943e2dc6f9472304367a443b084e4fc307edfe9c2f4b1aa9667e084d2d` ;
  - retour arrière : `3385150fce26afcf84d83112be34a5a06e5aa57147ed11e657fe4038df0d44d7`.

**§ 6 (nouveau) : exécution en production**

- Déroulé : sauvegarde, contrôle préalable, migration, contrôles, ouverture de la séance.
- Passage de 1 000 à 0 unité par 24 mouvements « correction ».
- Historique conservé.

**État actuel, relevé en lecture seule pendant cette mission**

| Point                    | Valeur                                                                                                                |
| ------------------------ | --------------------------------------------------------------------------------------------------------------------- |
| Migrations               | 46, la dernière étant `20261207032153`                                                                                |
| Séances                  | 1                                                                                                                     |
| Séance                   | `en_cours`, clé `inv-ouverture-prod-20261207`, ouverte le 7 décembre 2026 à 03:24:21 UTC, 0 réouverture, non clôturée |
| Variantes                | 24 `a_inventorier`, 0 saisie                                                                                          |
| Stock                    | physique 0, réservé 0                                                                                                 |
| Mouvements               | 55                                                                                                                    |
| Commandes, notifications | 0, 0                                                                                                                  |

**Précautions documentées**

- Ne jamais restaurer les 1 000 unités.
- Aucune seconde séance : `ouvrir_inventaire_ouverture` renvoie la séance existante.
- Le retour arrière n'est plus adapté une fois la séance ouverte.
- Saisies uniquement par l'écran d'inventaire.
- Clôture sur décision de la propriétaire.
- Aucun test qui écrit en production pendant la séance.
- Publication du front sans toucher à WhatsApp ni ajouter de paiement intégré.

L'affirmation sur la séance unique a été vérifiée dans le code de la migration. Si une séance existe (`id = 1`), la fonction la renvoie sans rien refaire, avec un verrou contre deux appels simultanés.

## 4. Commandes exécutées et résultats

| Commande                                      | Résultat                                                                                                                                            |
| --------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| `git status`, `git diff`, fichiers non suivis | Relus entièrement ; aucun fichier étranger au lot (hors `supabase/.temp/cli-latest`, retiré)                                                        |
| `git diff --check`                            | Aucune erreur                                                                                                                                       |
| `npm run -s check`, 1ᵉʳ passage               | Arrêté au contrôle de formatage : alignement des tableaux de 2 fichiers Markdown (`docs/MIGRATIONS_PRODUCTION.md`, `LOT_2_1_MISE_EN_PRODUCTION.md`) |
| `npx prettier --write` sur ces 2 fichiers     | Mise en forme seulement                                                                                                                             |
| `npm run -s check`, 2ᵉ passage                | **Réussi** (détail ci-dessous)                                                                                                                      |
| `bash scripts/test-db.sh`                     | **Réussi**, code retour 0 (détail ci-dessous)                                                                                                       |
| `bash scripts/test-rollback.sh`               | **Réussi**, code retour 0 (détail ci-dessous)                                                                                                       |

**Détail du 2ᵉ passage de `npm run -s check`**

- Typecheck et lint : réussis.
- Format : conforme.
- Tests : 28 fichiers, 142 tests passés.
- Build de production : réussi.
- Recherche de secrets : aucun secret détecté (639 fichiers).

**Détail de `test-db.sh`**

- Les 23 suites SQL sont passées, dont l'inventaire d'ouverture.
- Les 8 tests de concurrence sont passés :
  - commande ;
  - rendez-vous ;
  - blocage ;
  - vente en boutique ;
  - boutique contre en ligne ;
  - versements ;
  - ouverture de l'inventaire contre commande, et deux ouvertures simultanées : 1 séance ;
  - saisie contre commande.

**Détail de `test-rollback.sh`**

- Schéma identique à celui d'avant la phase 1, puis d'avant le lot 2.0, puis d'avant le lot 2.1.
- Lots 2.0 et 2.1 réappliqués : schéma identique.
- Lot 2.1 : retour arrière sans perte, la séance étant archivée ; réapplication réussie.
- Données existantes intactes.

`test-db` et `test-rollback` tournent sur des bases PostgreSQL locales jetables (ports 54329 et 54332). Aucun script ne pointe vers la production. Aucun test n'a été écarté parce qu'il aurait écrit en production.

### Fonctionnalités vérifiées intactes

| Domaine                         | Constat                                                                                                                                                     |
| ------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Catalogue et fiches produits    | Aucun fichier modifié ; suites « catalogue prix », « badges » et « carte publique » passées                                                                 |
| Prix et services                | Aucun fichier modifié ; suite « prestations » passée                                                                                                        |
| Comptes et accès                | Aucun fichier modifié ; la nouvelle route est protégée (`RequireStaff`) et la base vérifie le rôle                                                          |
| Commandes et parcours WhatsApp  | Aucun fichier modifié ; suites « commerce » et « WhatsApp » passées ; le test du lot 2.1 vérifie que le parcours WhatsApp ne change pas                     |
| Paiement intégré                | Aucun ajout. La seule mention de paiement dans le nouveau code est un test qui vérifie qu'une vente en boutique en espèces est refusée pendant l'inventaire |
| Stock et inventaire d'ouverture | Suites « stock », « stock autonome » et « inventaire d'ouverture » passées, ainsi que les tests de concurrence                                              |

## 5. Anomalies restantes (mineures, non bloquantes)

1. **Emplacement des rapports.** Les rapports `LOT_2_1_*.md` étaient à la racine du dépôt, alors que celui du lot 2.0 est dans `docs/`. Réglé : ils ont été déplacés dans `docs/` au moment du commit.
2. **`LOT_2_1_MISE_EN_PRODUCTION.md`, § 8.** Il cite encore la régénération des types et la mise à jour de la documentation comme « à faire ». C'est fait maintenant. Je le laisse tel quel, comme trace de l'exécution.
3. **Avertissement de build.** Un fichier JavaScript dépasse la taille recommandée. L'avertissement existait déjà avant le lot.
4. **Front non publié.** La production affiche tous les articles « Épuisé », sans bannière ni écran de saisie, tant que le front n'est pas publié. Les comptages ne peuvent pas encore se faire depuis l'application.

## 6. Confirmation

Pendant cette mission :

- aucun commit, push, merge ni déploiement ;
- aucune migration ;
- aucune écriture en production : uniquement des lectures (génération des types, relevé de l'état) ;
- aucune modification du stock ;
- aucune ouverture, réouverture ni clôture de séance ;
- aucune restauration des 1 000 unités ;
- aucune modification du parcours WhatsApp ni des paiements ;
- sauvegardes de production intactes, aucun fichier de sauvegarde supprimé.

## 7. Avis

**Le lot est prêt pour un commit local.** Il ne reste aucune correction bloquante.

Seul le rangement des rapports (point 1 du § 5) est à trancher au moment du commit.

J'attends votre autorisation avant toute autre opération.
