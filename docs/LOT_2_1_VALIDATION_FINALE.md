# Glorious Destiny — Lot 2.1 : validation finale avant mise en production

Date : 7 décembre 2026.

Branche locale `lot-2-1-inventaire-ouverture`, comparée à `6226cac` (lot 2.0, en production). `HEAD` est toujours `6226cac` : rien n'est commité.

Travail uniquement en local :

- production ni consultée ni modifiée ;
- aucune migration appliquée ;
- aucun stock, aucune commande, aucun inventaire ;
- aucun commit, push, fusion ni déploiement.

## Verdict

**Prêt pour la mise en production**, selon la procédure du § 6 de `LOT_2_1_AUDIT_FINAL.md`, sous votre autorisation explicite.

Une seule anomalie trouvée : une incohérence de **commentaires**, corrigée (§ 1). Aucune anomalie dans le code.

---

## 1. Anomalies trouvées

| N°  | Gravité                             | Constat                                                                                                                                                                                                                   | Traitement                                                                                                                      |
| --- | ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| V1  | Faible (documentation dans le code) | Deux commentaires de la migration décrivaient encore la suspension des notifications **sans** l'exception A1 : l'en-tête (point 6) et le commentaire du déclencheur `stocks_notifier`.                                    | Commentaires complétés. **Code SQL inchangé** : la comparaison du fichier sans ses commentaires, avant et après, est identique. |
| V2  | Faible (documentation)              | `LOT_2_1_AUDIT_FINAL.md` présentait encore A1 comme « à décider » : verdict, tableau des anomalies, tableau des risques, étape 0 de la procédure. `LOT_2_1_CORRECTIONS_RAPPORT.md` citait la limite comme risque restant. | Mis à jour : A1 « corrigée », étape 0 renvoyant à ce rapport. Note datée ajoutée dans le rapport des corrections.               |

Aucune autre anomalie.

## 2. Fichiers concernés

**Diff par rapport à `6226cac` : 12 fichiers existants modifiés (299 lignes ajoutées, 11 retirées) et 18 nouveaux fichiers, ce rapport compris.** Tous relèvent du lot 2.1.

| Domaine          | Fichiers                                                                                                                                                                                                                                           | Lien avec le lot 2.1                                                |
| ---------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------- |
| Migration        | `supabase/migrations/20261208090000_lot_2_1_inventaire_ouverture.sql` (566 lignes)                                                                                                                                                                 | Inventaire d'ouverture, protection, bannière, A1                    |
| Retour arrière   | `supabase/rollback/20261208090000_lot_2_1_inventaire_ouverture.down.sql`                                                                                                                                                                           | Inverse exact de la migration                                       |
| Tests base       | `supabase/tests/inventaire_ouverture.test.sql`, `supabase/tests/concurrence.sh`, `scripts/test-rollback.sh`                                                                                                                                        | Tests du lot, courses de concurrence, cycle de retour arrière       |
| Écran inventaire | `src/pages/admin/PageAdminInventaireOuverture.tsx` (et son test), `src/features/stock-admin/inventaireOuverture.ts`, `src/services/inventaireOuverture.service.ts`, `src/domain/inventaireOuverture.ts` (et son test), `src/app/router/routes.tsx` | Nouvel écran, propriétaire et administration seulement              |
| Écran Stock      | `src/pages/admin/PageAdminStock.tsx` (et le test `PageAdminStock.inventaire.test.tsx`), `src/features/stock-admin/FicheArticle.tsx`, `src/features/stock-admin/ModalesStock.tsx`                                                                   | Articles en inventaire signalés et boutons désactivés               |
| Bannière         | `src/components/feedback/BandeauInventaire.tsx` (et son test), `src/features/inventaire/useInventaireEnCours.ts`, `src/layouts/LayoutPublic.tsx`, `src/layouts/LayoutApp.tsx`                                                                      | Bannière « Inventaire en cours »                                    |
| Erreurs et types | `src/lib/errors/ErreurApp.ts`, `src/lib/errors/versErreurApp.ts`, `src/types/database.ts`                                                                                                                                                          | Messages en français des nouveaux codes, signatures des 8 fonctions |
| Documentation    | `docs/MIGRATIONS_PRODUCTION.md`, `LOT_2_1_PHASE_A_RAPPORT.md`, `LOT_2_1_CORRECTIONS_RAPPORT.md`, `LOT_2_1_AUDIT_FINAL.md`, `LOT_2_1_CORRECTION_A1_RAPPORT.md`, `LOT_2_1_VALIDATION_FINALE.md`                                                      | Procédure et rapports                                               |

**Aucune modification étrangère au lot 2.1** :

- aucun fichier du panier, de la commande, de WhatsApp, du catalogue, des prix, des paiements ou des encaissements ;
- `package.json` et `package-lock.json` inchangés ;
- workflow `.github/workflows/pages.yml` inchangé ;
- aucun fichier de configuration modifié ;
- aucun terme de paiement en ligne dans le diff ni dans les nouveaux fichiers (0 occurrence).

Le dossier `sauvegardes/` (sauvegardes de la phase 1 et du lot 2.0) est ignoré par git et n'a pas été touché.

## 3. Résultats des vérifications

### 3.1 Diff complet relu

- Interface :
  - route `/admin/stock/ouverture` réservée à la propriétaire et à l'administration ;
  - bannière dans les deux mises en page ;
  - écran Stock : alerte, badge « En cours d'inventaire », réception, perte et comptage désactivés pour les articles non comptés ;
  - fiche article : alerte à la place de l'ajustement ;
  - 6 nouveaux messages d'erreur en français.
- Scripts de test : seuls des ajouts propres au lot 2.1 (nouvelle course en fin de `concurrence.sh`, cycle du lot 2.1 dans `test-rollback.sh`).

### 3.2 Correction A1 intégrée

| Où            | Vérifié                                                                                                                                                                                      |
| ------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Migration     | `saisir_inventaire_ouverture` lit `alertes_retour_stock` (ligne 358) et appelle `private.notifier('retour_stock', 'ventes', …)` (ligne 365) avec la clé `retour_stock:<variante>:<jour>`.    |
| Tests         | Section « 5 bis. Clientes en attente » de `inventaire_ouverture.test.sql` ; compte final des notifications passé à +3. Le test échoue sans la correction (vérifié lors de la correction A1). |
| Documentation | `docs/MIGRATIONS_PRODUCTION.md` (§ 5, étape 4), commentaires de la migration (V1), rapports (V2).                                                                                            |

### 3.3 Les trois contrôles finaux, relancés après les dernières modifications

| Contrôle                        | Résultat                                                                                                                                                                                                                                                                                                                                                                                          |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run -s check`              | **Vert (code retour 0).** Typecheck, lint, format conformes. 28 fichiers et 142 tests Vitest passés. Compilation réussie. Aucun secret détecté (637 fichiers).                                                                                                                                                                                                                                    |
| `bash scripts/test-db.sh`       | **Vert (code retour 0).** 24 lignes « PASSÉS », dont « TESTS INVENTAIRE D'OUVERTURE (LOT 2.1) PASSÉS ». 8 tests de concurrence passés : commande, rendez-vous, blocage, vente en boutique, boutique contre en ligne, versements, ouverture de l'inventaire, saisie contre commande.                                                                                                               |
| `bash scripts/test-rollback.sh` | **Vert (code retour 0).** Schéma identique à celui d'avant la phase 1, d'avant le lot 2.0 et d'avant le lot 2.1. Lots 2.0 et 2.1 réappliqués avec un schéma identique. « RETOUR ARRIÈRE SANS PERTE (mouvements, stock et coûts inchangés ; séance archivée) ». Lot 2.1 réappliqué sur une base contenant un inventaire archivé. « DONNÉES EXISTANTES INTACTES ». « TESTS RETOUR ARRIÈRE PASSÉS ». |

### 3.4 Migration autonome, prête à être appliquée seule

- Aucune méta-commande psql, aucun `begin`, `commit` ou `rollback` dans le fichier, aucun `concurrently`.
  - Le fichier s'exécute tel quel en une transaction, comme le fait `apply_migration`.
- Aucune écriture directe dans `stocks` ou `mouvements_stock`.
  - La migration seule ne change **aucun** stock.
- **Essai d'application seule, en une transaction** (`psql --single-transaction`), sur une base locale identique à la production d'avant le lot 2.1 (toutes les migrations sauf celle-ci, plus les données de test) :
  - application réussie ;
  - stock physique et réservé inchangés ;
  - aucune séance créée ;
  - 4 déclencheurs sur `stocks` : `stocks_notifier`, `stocks_proteger_inventaire_ouverture`, `stocks_sans_suppression`, `stocks_updated_at` ;
  - tests du lot passés ;
  - retour arrière : plus aucune fonction d'inventaire.
  - La base a ensuite été reconstruite.
- Dépendances :
  - toutes les fonctions, tables et colonnes utilisées existent dans les migrations déjà appliquées en production ;
  - leur identité avec la production a été vérifiée lors de l'audit (§ 3.3 de `LOT_2_1_AUDIT_FINAL.md`) ;
  - la correction A1 utilise en plus `alertes_retour_stock`, `private.notifier`, `private.nom_variante` et `private.fuseau_salon`. Ces objets viennent de la migration des notifications, appliquée en production ; les trois fonctions avaient des empreintes identiques à la production lors de l'audit.
  - À l'étape 2 de la procédure, je propose de revérifier en lecture seule les colonnes `variante_id`, `prevenue_at` et `annulee_at` de `alertes_retour_stock` en production.
- Empreinte SHA-256 du fichier à appliquer : `9268ee943e2dc6f9472304367a443b084e4fc307edfe9c2f4b1aa9667e084d2d`. Elle sera vérifiée juste avant l'application.

### 3.5 Retour arrière correspondant exactement à la migration finale

| Créé par la migration                                                                                                                                                                     | Retiré par le retour arrière                                                      |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| 3 tables `inventaire_ouverture`, `inventaire_ouverture_lignes` et `inventaire_ouverture_saisies` (avec leurs 5 déclencheurs)                                                              | Supprimées si elles sont vides, sinon déplacées dans `archive_lot21_<horodatage>` |
| 8 fonctions : `inventaire_ouverture`, `ouvrir_…`, `saisir_…`, `cloturer_…`, `rouvrir_…`, `inventaire_en_cours`, `inventaire_ouverture_a_compter`, `private.proteger_inventaire_ouverture` | Les 8, avec les mêmes signatures                                                  |
| Déclencheur `stocks_proteger_inventaire_ouverture`                                                                                                                                        | Supprimé                                                                          |
| `stocks_notifier` recréé avec sa condition                                                                                                                                                | Recréé à l'identique de l'origine, sans condition                                 |

La correction A1 modifie seulement le corps de `saisir_inventaire_ouverture` : elle ne crée aucun objet nouveau et le retour arrière n'a pas à changer.

Preuve mécanique : `test-rollback` constate un schéma **identique** à celui d'avant le lot 2.1, déclencheur de notifications compris, puis une réapplication identique. Empreinte SHA-256 du retour arrière : `3385150fce26afcf84d83112be34a5a06e5aa57147ed11e657fe4038df0d44d7`.

### 3.6 Documentation conforme à la version corrigée

- `docs/MIGRATIONS_PRODUCTION.md` :
  - migration « en attente » avec le nom prévu `lot_2_1_inventaire_ouverture` ;
  - procédure de séance avec l'exception A1 ;
  - retour arrière décrit comme le fichier réel.
- `LOT_2_1_AUDIT_FINAL.md` : A1 corrigée ; procédure de mise en production (étapes 1 à 10) inchangée sur le fond.
- `LOT_2_1_CORRECTION_A1_RAPPORT.md` : comportement conforme au code (vérifié ligne par ligne).
- `LOT_2_1_PHASE_A_RAPPORT.md` : laissé tel quel. C'est la trace des questions posées avant vos décisions.

## 4. Risques résiduels

| Risque                                                                                                                                   | Mesure                                                                                                                             |
| ---------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| Pendant la séance (plus tard, décision séparée), les articles non comptés sont « Épuisé » : ventes en ligne impossibles sur ces articles | Séance hors affluence, bannière publique, meilleures ventes comptées en premier                                                    |
| Erreur de comptage                                                                                                                       | Nouvelle saisie avant tout mouvement ; sinon recomptage tracé depuis l'écran Stock ; réouverture motivée                           |
| Types TypeScript écrits à la main                                                                                                        | Régénération depuis la production juste après l'application (étape 5)                                                              |
| État de la production modifié entre l'audit et l'application                                                                             | Contrôle en lecture seule juste avant (étape 2) : dernière migration, empreintes, réservations, colonnes de `alertes_retour_stock` |
| Protection contre les mots de passe divulgués désactivée (hors lot)                                                                      | À activer dans le tableau de bord Supabase                                                                                         |

Aucun risque de perte de données :

- la migration ne modifie aucune donnée ;
- le retour arrière archive au lieu de supprimer ;
- les 1 000 unités provisoires ne sont touchées ni par la migration ni par le retour arrière.

## 5. Prochaine étape

Attente de votre **autorisation explicite**, puis déroulé de la procédure de `LOT_2_1_AUDIT_FINAL.md` § 6 :

- sauvegarde vérifiée ;
- contrôle de lecture juste avant ;
- application de la seule migration `lot_2_1_inventaire_ouverture` ;
- contrôles après application ;
- types ;
- documentation ;
- commit, fusion et poussée ;
- publication et vérification du site.

L'inventaire lui-même reste une décision séparée.
