# Lot 2.0 — Encaissements, sécurité, préparation de la publication : rapport

État au 6 décembre 2026. Travail **local uniquement**, sur la branche `lot-2-0-encaissements`, créée depuis `b40b05b`.

- Aucun commit, aucun push, aucune fusion, aucun déploiement.
- Aucune écriture en production : la base n'a été que lue.

Rappel métier : l'application **ne reçoit pas d'argent**. La cliente règle l'entreprise hors application, après l'échange WhatsApp. Le personnel enregistre ici ce qui a été réellement reçu ou rendu. Aucune passerelle, aucun paiement en ligne.

## 1. Fichiers

### Créés

| Fichier                                                              | Rôle                                                                          |
| -------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| `supabase/migrations/20261207090000_lot_2_0_encaissements.sql`       | Migration du lot 2.0 (non appliquée).                                         |
| `supabase/rollback/20261207090000_lot_2_0_encaissements.down.sql`    | Retour arrière, sans suppression de données.                                  |
| `supabase/tests/encaissements_commandes.test.sql`                    | Scénarios SQL du lot 2.0.                                                     |
| `src/services/versements.service.ts`                                 | Lecture de l'état des versements, modes actifs, enregistrement et annulation. |
| `src/domain/versements.ts` (+ `.test.ts`)                            | Bornes et contrôle de la saisie (montant, mode, référence).                   |
| `src/features/commandes-admin/PanneauVersements.tsx` (+ `.test.tsx`) | Panneau « Versements » et ses fenêtres de saisie.                             |
| `docs/MIGRATIONS_PRODUCTION.md`                                      | Correspondance des 44 versions de production avec les 37 fichiers, et règles. |
| `docs/SECURITE_AUTH.md`                                              | Limite du forfait gratuit et mesures disponibles.                             |
| `docs/LOT_2_0_RAPPORT.md`                                            | Ce rapport.                                                                   |

### Modifiés

| Fichier                                                                         | Changement                                                                                                         |
| ------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| `src/pages/admin/PageAdminCommande.tsx`                                         | Ancienne fenêtre « Encaisser » et ancien encart « Paiement » retirés ; panneau Versements ; alerte à l'annulation. |
| `src/pages/admin/PageAdminCommandes.tsx`                                        | Badges « Payée en partie », « Remboursée », « À rembourser ».                                                      |
| `src/features/commandes-admin/requetes.ts`                                      | Hooks des versements ; action `encaisser` retirée.                                                                 |
| `src/services/commandes.service.ts`                                             | Plus aucun appel à `enregistrer_paiement`.                                                                         |
| `src/lib/errors/ErreurApp.ts`, `versErreurApp.ts` (+ test)                      | Messages précis : référence requise, référence déjà utilisée, montant dépassé.                                     |
| `src/types/database.ts`                                                         | Signature de `paiements_commande`.                                                                                 |
| `.github/workflows/pages.yml`                                                   | Contrôles obligatoires avant publication.                                                                          |
| `supabase/seed.sql`                                                             | Deux paramètres orphelins retirés.                                                                                 |
| `supabase/tests/fondation_commerciale.test.sql`, `verification_phase1.test.sql` | Références ajoutées aux paiements Wave, Orange Money et MTN MoMo (nouvelle règle).                                 |
| `supabase/tests/concurrence.sh`                                                 | Test des versements simultanés.                                                                                    |
| `scripts/test-rollback.sh`                                                      | Couvre aussi le retour arrière du lot 2.0.                                                                         |

## 2. Corrections réalisées

### Base de données (migration `20261207090000`)

1. **Référence de transaction obligatoire** pour Wave, Orange Money et MTN MoMo (`modes_paiement.exige_reference = true`). Espèces, virement et autre restent sans référence obligatoire.
2. **Anti-doublon** : index unique partiel `paiements_reference_mobile_unique` sur `(mode, lower(btrim(reference)))`.
   - Il ne porte que sur les **encaissements valides** des modes `wave`, `orange_money`, `mtn_momo` et `mobile_money` (l'ancien mode générique, inactif).
   - Hors périmètre : remboursements, versements annulés, espèces, virement, autre.
   - Un versement annulé pour erreur de saisie libère sa référence.
   - Le même numéro chez un autre opérateur reste accepté : c'est une autre transaction.
   - `ajouter_paiement` contrôle d'abord la règle et renvoie un message clair. L'index protège ensuite contre deux écritures simultanées.
3. **Remboursement réservé** à la propriétaire et à l'administration, dans `ajouter_paiement`, par la permission nommée `paiements.rembourser`.
   - `private.peut()` ne l'accorde qu'aux rôles owner et admin, sans modification de `peut()`.
   - Les rôles ventes, logistique et stock sont refusés **par la base**.
   - Le reste de `ajouter_paiement` est inchangé, mot pour mot.
4. **Nouvelle fonction de lecture `paiements_commande(p_id)`**.
   - Elle renvoie le dû, le reçu, le solde, le trop-perçu, la liste des versements (mode, référence, date, auteur, annulation) et les actions permises.
   - Accès : propriétaire, administration, ventes et logistique, comme la lecture des commandes.
   - Refusée à `anon` (droit d'exécution retiré) et au rôle stock.
5. `enregistrer_paiement` est conservée telle quelle, pour la compatibilité. Le front ne l'appelle plus.

### Interface

- Les versements passent par `ajouter_paiement`, avec une **clé d'idempotence UUID par saisie**.
  - La clé reste la même tant que la saisie ne change pas : un double clic ou un renvoi après une coupure n'enregistre qu'un versement.
  - Elle change dès que la saisie est modifiée.
- **Modes de paiement chargés depuis la base**, actifs seulement, dans l'ordre choisi. Il n'y a plus de liste codée en dur.
- Montant **prérempli avec le reste à recevoir** et borné : pas plus que le solde pour un versement. Pour un remboursement, au moins le trop-perçu et au plus l'argent reçu.
- **Versements successifs** possibles tant qu'il reste un solde.
- Panneau « Versements » :
  - montant dû, reçu, reste à recevoir ;
  - historique détaillé (mode, référence, date, auteur, versement annulé barré avec son motif) ;
  - « Annuler » sur une ligne, pour la propriétaire et l'administration.
- **Trop-perçu** affiché avec son montant après une annulation ou un retour. Liste : badge « À rembourser » sur une commande annulée qui avait reçu de l'argent. Fenêtre d'annulation : avertissement si de l'argent a déjà été reçu.
- Badge « Payée en partie » dans la liste (avant, seul « Payée » s'affichait).
- Vocabulaire : « Enregistrer un versement reçu » et « Enregistrer un remboursement », avec la mention « Argent reçu hors application ». Aucun « Payer », aucune notion de paiement en ligne (vérifié par un test).

### Publication, migrations, paramètres, Auth

- `pages.yml` exécute, dans cet ordre : `npm ci`, types, lint, format, Vitest, build, recherche de secrets. Le job « publier » dépend de « construire » : **un seul échec bloque la publication**. Le workflow n'a pas été déclenché.
- `docs/MIGRATIONS_PRODUCTION.md` :
  - correspondance des 44 versions avec les 37 fichiers (`pays_destinations` en 4 morceaux, `stock_autonome` en 4, `promotions` en 2) ;
  - interdiction de `supabase db push`, de `migration repair` et de tout rejeu ;
  - procédure d'application isolée, après sauvegarde.
- `seed.sql` : `delai_min_reservation_rdv_heures` et `delai_annulation_rdv_heures` retirés. **Non supprimés en production.**
- `docs/SECURITE_AUTH.md` : la protection contre les mots de passe divulgués exige le forfait Pro et **n'est pas active**. Les mesures possibles au forfait gratuit sont listées (longueur, caractères, inscriptions fermées). Aucun réglage n'a été modifié.

## 3. Tests exécutés (résultats réels)

| Commande                        | Résultat                                                                                                                                     |
| ------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run -s check`              | **Réussi** : types, lint, format, **118 tests Vitest** (24 fichiers ; 101 avant le lot), build, aucun secret (617 fichiers).                 |
| `bash scripts/test-db.sh`       | **Réussi** : 23 fichiers SQL, dont le nouveau `encaissements_commandes`, et **6 tests de concurrence**, dont le nouveau test des versements. |
| `bash scripts/test-rollback.sh` | **Réussi** : voir le § 6.                                                                                                                    |

### Scénarios demandés, tous vérifiés en SQL

| Scénario                                                | Résultat                                                                                                               |
| ------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| Commande de 50 000 FCFA, versement de 20 000            | statut **partiel**, solde 30 000, colonnes historiques synchronisées                                                   |
| Versement de 60 000 (et de 30 001)                      | **refusé**, rien n'est écrit                                                                                           |
| Complément de 30 000                                    | statut **payé**, solde 0, plus d'encaissement proposé                                                                  |
| Même clé rejouée deux fois                              | **un seul** versement ; même clé sur une autre commande : conflit                                                      |
| Double clic simultané (concurrence réelle)              | **un seul** versement                                                                                                  |
| Remboursement par les rôles ventes, logistique et stock | **refusé** (`ACCES_REFUSE`), rien n'est écrit                                                                          |
| Remboursement par l'administration et la propriétaire   | **accepté** ; remboursement partiel d'un trop-perçu refusé (règle existante)                                           |
| Wave, Orange Money ou MTN MoMo sans référence           | **refusé** ; `mobile_money` inactif refusé                                                                             |
| Référence Wave réutilisée (casse ou espaces différents) | **refusée** ; même référence simultanée sur deux commandes : une seule acceptée ; écriture directe bloquée par l'index |
| Référence d'un versement annulé                         | réutilisable                                                                                                           |
| Annulation après paiement                               | trop-perçu de **50 000** détecté et visible ; encaissement refusé ensuite                                              |
| Retour d'un article après paiement                      | trop-perçu de **10 000** détecté, remboursé par la propriétaire, commande de nouveau payée                             |
| `paiements_commande` par `anon`                         | **refusé** (pas de droit d'exécution) ; aussi refusé au rôle stock                                                     |
| Compatibilité                                           | `enregistrer_paiement` fonctionne, trace le versement et respecte l'anti-doublon ; tous les anciens tests passent      |

### Interface, vérifiée dans Chromium à 390 px et 1440 px

Supabase était entièrement simulé (hôte fictif) : aucun appel vers un vrai projet.

- Détail d'une commande payée en partie, fenêtre Wave sans référence (erreur affichée), versement enregistré puis soldé, commande annulée avec trop-perçu (vue vendeuse et vue propriétaire), liste des commandes.
- Aucun débordement horizontal, aucune erreur liée au lot.
- Double clic sur « Enregistrer le versement » : **un seul** appel envoyé, bouton en cours pendant l'envoi.
- Correction faite après examen : à 390 px, les trois montants passent en lignes, au lieu de trois cases trop étroites.
- États de chargement et d'erreur (« Réessayer ») couverts par les tests Vitest.

## 4. Tests non exécutés

- **Aucun test en production**, faute d'autorisation : ni migration appliquée, ni écriture.
- **Workflow GitHub Actions non déclenché**, à votre demande. Sa structure YAML est vérifiée et ses étapes sont les mêmes commandes que `npm run check`, qui passe en local.
- **Interface sur un vrai compte** : non faite, la migration n'étant pas appliquée. La vérification visuelle a utilisé des réponses simulées.

## 5. Contrôles de sécurité

- Toutes les autorisations sont vérifiées **en base**. L'interface ne fait qu'afficher les droits renvoyés (`peut_encaisser`, `peut_rembourser`, `peut_annuler`).
- `paiements_commande` : `SECURITY DEFINER`, `search_path` vide (vérifié par un test), droit retiré à `public` et `anon`.
- RLS inchangée et jamais contournée. Les modes de paiement sont lus par le personnel connecté, selon la politique existante.
- Aucune clé secrète dans le front (contrôle `check:secrets`, désormais bloquant avant publication).
- Aucune donnée commerciale supprimée ; les versements annulés restent visibles.

## 6. Migration et retour arrière

- `test-rollback.sh` :
  - retour arrière lot 2.0 puis phase 1 : **schéma identique** à celui d'avant la phase 1 ;
  - retour arrière du lot 2.0 seul : **schéma identique** à celui d'avant le lot ;
  - sur une base contenant des versements : **versements conservés**, empreinte identique ;
  - modes mobiles revenus à `exige_reference = false` ;
  - **réapplication** réussie, schéma identique, tous les tests passent.
- Le retour arrière remet `ajouter_paiement` dans sa définition de la phase 1, mot pour mot. Il retire l'index et `paiements_commande`, sans toucher aux données.
- Production :
  - 0 paiement aujourd'hui, donc aucun doublon : l'index se créera sans erreur ;
  - la migration ne dépend que d'objets présents (schéma identique au dépôt) ;
  - le front actuel reste compatible : il appelle `enregistrer_paiement`, conservée. Seules les références Wave, Orange Money et MTN MoMo deviennent obligatoires ; l'ancien écran ne propose que « espèces » et « mobile money », dont la référence était déjà obligatoire.

## 7. Risques restants

1. **Un même transfert Mobile Money qui règle deux commandes** : l'index refuse la même référence sur la seconde. Contournement : enregistrer le transfert sur une commande, ou ajouter un suffixe à la référence (`/2`). À trancher si ce cas existe.
2. **Liste des modes figée dans l'index** : un nouvel opérateur mobile demandera une migration pour être couvert par l'anti-doublon.
3. **Rembourser un trop-perçu en plusieurs fois** est refusé : le recalcul de la phase 1 exige que l'argent conservé ne dépasse jamais le dû. Le montant est prérempli avec le trop-perçu exact. Règle volontairement non modifiée.
4. La date d'un versement est l'heure de l'enregistrement. La base accepte une date antérieure (jusqu'à 30 jours), mais l'écran ne la propose pas encore.
5. Ordre de mise en production : **migration puis front**. Le nouveau front a besoin de `paiements_commande`.
6. Une ancienne commande payée par l'ancien écran garde l'auteur et la date de cet enregistrement. Aucune en production aujourd'hui.

## 8. Production

**Aucune écriture.** Seules deux lectures ont été faites :

- une requête `SELECT` de comptage (paiements, commandes, ventes, doublons de référence, modes, profils) ;
- la liste des migrations.

Aucun réglage, aucune migration, aucune donnée, aucun paramètre modifié. Le stock provisoire n'a pas été touché : l'option A est retenue, la mise à zéro se fera au lot 2.1.

## 9. Git

Branche locale `lot-2-0-encaissements`, créée depuis `b40b05b`. **Aucun commit, aucun push, aucune fusion, aucun déploiement.** Les modifications sont dans l'arbre de travail.

## 10. Prochaine action recommandée

1. Valider le lot 2.0. Avec votre autorisation, dans cet ordre :
   1. commit sur la branche ;
   2. sauvegarde de la production ;
   3. application de la seule migration `lot_2_0_encaissements` ;
   4. contrôles ;
   5. régénération des types ;
   6. fusion sur `main`, qui publie seulement si tous les contrôles passent.
2. Lot 2.1, écran d'inventaire d'ouverture :
   - saisie des quantités comptées et du coût d'achat connu (jamais inventé), adaptée au téléphone ;
   - utilisation de `deverrouiller_stock` et `corriger_inventaire`, qui existent déjà ;
   - dans la même séance : mise à zéro traçable des 1 000 unités provisoires sur les 24 variantes, saisie du comptage réel, contrôle du stock final et des mouvements.
