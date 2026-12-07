# Glorious Destiny — Lot 2.1 : mise en production et ouverture de l'inventaire

Date : 7 décembre 2026 (heures en UTC).
Projet Supabase : `jsaggenlgszbosgjymmz` uniquement. Aucun autre projet n'a été touché.

**Verdict : opération réussie.**

- Migration du lot 2.1 appliquée.
- Séance d'inventaire ouverte par la procédure officielle.
- Les 1 000 unités provisoires sont à 0.
- L'historique est intact.

Rien n'a été commité, poussé, fusionné ni publié.

## 1. Résumé chronologique

| Heure (UTC) | Étape                                                                                                     | Résultat                                                    |
| ----------- | --------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------- |
| 03:17:29    | Relevé des empreintes de production et sauvegarde complète                                                | 56 tables sur 56 conformes ; restauration testée, identique |
| avant 03:21 | Dernier contrôle de l'état réel                                                                           | Aucun obstacle                                              |
| 03:21:53    | Migration `20261208090000_lot_2_1_inventaire_ouverture.sql`, enregistrée sous la version `20261207032153` | Succès                                                      |
| 03:22-03:24 | Contrôles après migration et vérification du mécanisme, sans écriture                                     | Conformes                                                   |
| 03:24:21    | Ouverture de la séance avec `ouvrir_inventaire_ouverture`                                                 | Séance `en_cours`, 1 000 unités remises à 0                 |
| après       | Vérifications demandées                                                                                   | Toutes conformes (§ 6)                                      |

## 2. Sauvegarde

Dossier : `sauvegardes/prod-avant-lot21-20261207-031729Z/`. Il est exclu de git et n'a pas été supprimé.

- 56 tables exportées en JSONL : tout `public`, plus `auth.users` sans les mots de passe chiffrés, et `auth.identities`.
- Empreintes de production du 7 décembre à 03:17:29 : `empreintes_production_md5.txt`.
- Copies de la migration et de son retour arrière. Fichier `SHA256SUMS` : 61 entrées, toutes vérifiées.
- **Exploitable** : 56 empreintes sur 56 identiques à la production. Une restauration complète sur une base locale vierge a donné les 52 tables `public` identiques à la production.

## 3. Dernier contrôle avant migration (état réel)

| Point                               | Constat                                                            |
| ----------------------------------- | ------------------------------------------------------------------ |
| Migrations                          | 45, la dernière étant celle du lot 2.0 ; aucune du lot 2.1         |
| Commandes                           | 0                                                                  |
| Réservations                        | 0 (réservé total : 0)                                              |
| Stock physique                      | 1 000 unités sur 24 variantes, toutes dans l'emplacement principal |
| Stock hors emplacement principal    | 0                                                                  |
| Verrous de stock                    | 24, tous expirés                                                   |
| Demandes « me prévenir » en attente | 0                                                                  |
| Objets en conflit avec la migration | aucun                                                              |
| Fonctions dont dépend la migration  | identiques à celles des tests locaux                               |

## 4. Migration

- **Une seule migration appliquée** : le contenu exact de `supabase/migrations/20261208090000_lot_2_1_inventaire_ouverture.sql`, SHA-256 `9268ee94…084d2d`, avec la correction A1.
- Aucune autre migration appliquée ou rejouée, et pas de `supabase db push`.
- Retour arrière prêt, non utilisé : `supabase/rollback/20261208090000_lot_2_1_inventaire_ouverture.down.sql`.

### Contrôles après migration

**Schéma**

- 46 migrations ; la dernière est `20261207032153 lot_2_1_inventaire_ouverture`.
- 3 nouvelles tables, avec RLS actif : `inventaire_ouverture`, `inventaire_ouverture_lignes`, `inventaire_ouverture_saisies`.
- Droits sur ces tables :
  - `anon` n'a aucun droit ;
  - `authenticated` peut seulement lire (SELECT), et selon les politiques.

**Fonctions**

- 8 nouvelles fonctions ; 150 fonctions en tout (142 + 8).
- Empreintes : identiques une à une à celles de la même migration appliquée en local, testée et validée. Les 8 fonctions et le déclencheur `stocks_notifier` (avec sa nouvelle condition WHEN) sont concernés.
- Droits :
  - `anon` ne peut exécuter que `inventaire_en_cours()` (oui ou non, aucune autre donnée) ;
  - `private.proteger_inventaire_ouverture` n'est exécutable ni par `anon` ni par `authenticated`.

**Déclencheurs sur `stocks`**

- `stocks_notifier` (avec WHEN) ;
- `stocks_proteger_inventaire_ouverture` ;
- `stocks_sans_suppression` ;
- `stocks_updated_at`.

**Données**

Rien n'a bougé pendant la migration :

- physique 1 000, réservé 0 ;
- 31 mouvements, empreinte identique ;
- produits, variantes, services et profils identiques ;
- 0 notification, 0 séance.

**Conseiller sécurité Supabase**

- Aucune alerte de niveau ERROR.
- Nouveaux avertissements, tous attendus. Ils sont du même type que ceux déjà présents pour les autres fonctions de l'application :
  - 1 pour `anon` sur `inventaire_en_cours` ;
  - 7 pour `authenticated` sur les fonctions d'inventaire. Chacune refuse l'accès sans le rôle propriétaire ou administration.
- Avertissement déjà présent, sans lien avec le lot : protection contre les mots de passe divulgués désactivée.

**Tâches planifiées** : `gd-expirer-commandes` et `gd-notifications` sont inchangées et actives.

## 5. Vérification du mécanisme d'ouverture, avant ouverture

Ces tests ont été faits dans une transaction annulée. Rien n'a été écrit.

| Test                                                 | Résultat                                                                       |
| ---------------------------------------------------- | ------------------------------------------------------------------------------ |
| Visiteur (`anon`) appelle l'ouverture                | Refusé (`permission denied`)                                                   |
| Compte connecté sans rôle appelle l'ouverture        | Refusé (`ACCES_REFUSE`)                                                        |
| Compte connecté sans rôle lit l'état de l'inventaire | Refusé (`ACCES_REFUSE`)                                                        |
| Propriétaire lit l'état                              | `a_preparer`, 24 lignes, contrôles à 0 (réservations, commandes, emplacements) |
| `inventaire_en_cours()` pour un visiteur             | `false`                                                                        |

Propriétaire : un seul profil `owner` existe (`06f6165d-…7afc9`).

## 6. Ouverture de la séance

### Procédure utilisée

Fonction officielle `public.ouvrir_inventaire_ouverture('inv-ouverture-prod-20261207')`. C'est exactement l'appel que fait le bouton « Démarrer l'inventaire » de l'écran d'administration.

**Point à connaître : comment l'appel a été fait.** L'écran d'administration du lot 2.1 n'est pas encore publié. L'appel a donc été fait au nom de la propriétaire, dans une transaction avec :

- le rôle `authenticated`, comme une session connectée ;
- son identifiant dans le jeton.

Toutes les protections étaient actives : RLS, contrôle de rôle, refus en cas de réservations, de commandes ou d'autre emplacement. La séance, les mouvements et le journal sont donc attribués à la propriétaire.

**Aucune mise à zéro directe** : la fonction officielle a appelé, pour chaque variante, les fonctions métier existantes :

- `deverrouiller_stock` ;
- `corriger_inventaire(…, 0, …)`.

Ces fonctions passent par `private.appliquer_mouvement_stock`.

**Rejeu** : un second appel avec la même clé, dans une transaction annulée, renvoie la même séance sans rien refaire. Le nombre de mouvements reste 55.

### Vérifications demandées

| Vérification                                | Résultat                                                                                                                                                                                                                                                                                                                                                                                |
| ------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Stock physique provisoire à zéro            | **Conforme.** Physique total 0 ; aucune ligne de stock non nulle sur 24.                                                                                                                                                                                                                                                                                                                |
| Stock réservé cohérent                      | **Conforme.** Réservé total 0, disponible 0. Aucun mouvement n'a modifié le réservé (variation 0).                                                                                                                                                                                                                                                                                      |
| Séance d'inventaire ouverte                 | **Conforme.** 1 séance : `en_cours`, ouverte à 03:24:21 par la propriétaire, `variantes` = 24, `unites_provisoires` = 1 000, clé `inv-ouverture-prod-20261207`.                                                                                                                                                                                                                         |
| 24 variantes à compter                      | **Conforme.** 24 lignes `a_inventorier` ; leurs stocks provisoires totalisent 1 000. `inventaire_ouverture_a_compter()` renvoie 24 identifiants. Aucune saisie pour l'instant.                                                                                                                                                                                                          |
| Articles non comptés indisponibles          | **Conforme.** Pour un visiteur, `disponibilite_variantes` renvoie `epuise` pour les 24 variantes. Le site affiche « Épuisé » sur les cartes (capture § 7).                                                                                                                                                                                                                              |
| Bannière d'inventaire                       | **Conforme côté base et côté code.** `inventaire_en_cours()` renvoie `true` pour un visiteur. Le code de la bannière, testé sur un serveur local branché sur la production avec la clé publique seulement, l'affiche en haut de l'accueil et de la boutique, à 390 et 1 440 px. **Elle n'est pas encore visible sur le site en ligne**, car le front du lot 2.1 n'est pas publié (§ 8). |
| Données et mouvements historiques conservés | **Conforme** (détail ci-dessous).                                                                                                                                                                                                                                                                                                                                                       |

### Mouvements créés

**24 mouvements « correction »**, de clés `inv-ouverture-zero:<variante>`, une par variante :

- total des variations de physique : −1 000 ; variation du réservé : 0 ;
- physique après mouvement : 0 partout ;
- auteur : la propriétaire ;
- motif : « Remise à zéro du stock provisoire avant inventaire physique réel (comptage : 0, théorique : 40, 45, 50 ou 60) ».

**Traces ajoutées**

- 24 déverrouillages motivés « Inventaire d'ouverture : remise à zéro du stock provisoire ». Il n'y en avait aucun avant.
- 25 entrées au journal d'audit : 1 pour la séance, 24 pour les lignes.
- 0 notification créée. Les alertes « épuisé » et « stock bas » sont bien suspendues pendant la remise à zéro.

### Comparaison complète avec la sauvegarde

Les 55 tables `public` ont été comparées à la sauvegarde.

**47 tables strictement identiques**, notamment :

- produits et variantes, dont tous les **prix** ;
- services ;
- coûts : `couts_variantes`, `couts_historique`, `mouvements_couts`, qui étaient vides et le restent ;
- commandes (0), ventes, paiements, modes de paiement, paramètres ;
- clientes, demandes de retour en stock, profils.

**8 tables différentes**, toutes de manière attendue :

| Table                                                                                 | Écart                                                                                                                                                                                                                                  |
| ------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `mouvements_stock`                                                                    | 31 → 55. Les **31 anciens mouvements ont une empreinte identique** à la sauvegarde (`ceacbbcb…`). Seuls les 24 mouvements de remise à zéro ont été ajoutés.                                                                            |
| `audit_logs`                                                                          | 138 → 163. Les **138 anciennes entrées ont une empreinte identique** à la sauvegarde (`8b4e7b14…`). Seules les 25 entrées de l'inventaire ont été ajoutées.                                                                            |
| `deverrouillages_stock`                                                               | 0 → 24 (ajouts seulement).                                                                                                                                                                                                             |
| `stocks`                                                                              | Physique passé de 1 000 à 0, uniquement par les mouvements ci-dessus.                                                                                                                                                                  |
| `verrous_stock`                                                                       | Les 24 verrous ont été rafraîchis par `deverrouiller_stock` puis `corriger_inventaire`. C'est le fonctionnement normal : cette table garde l'état courant du verrou, pas un historique. L'historique est dans `deverrouillages_stock`. |
| `inventaire_ouverture`, `inventaire_ouverture_lignes`, `inventaire_ouverture_saisies` | Nouvelles tables : 1 séance, 24 lignes, 0 saisie.                                                                                                                                                                                      |

Aucune suppression. Aucun prix ni coût modifié. Aucune commande créée. Rien n'a été touché côté WhatsApp ni paiement en ligne.

## 7. Captures

Les captures ont été prises sur le serveur local branché sur la production, avec la clé publique et en lecture seule. Dossier : `sauvegardes/captures-lot21/`, exclu de git.

- `accueil-390.png`, `accueil-1440.png`
- `produits-390.png`, `produits-1440.png`

Sur chacune, la bannière « Inventaire en cours : certains articles peuvent être temporairement indisponibles. Merci de votre compréhension. » est en haut de page, et les articles portent la mention « Épuisé ».

Seules des fonctions de lecture ont été appelées : `inventaire_en_cours`, `disponibilite_variantes`, `carte_publique`, `meilleures_ventes`, `promotions_en_cours`, `prestations_tres_demandees`.

## 8. État actuel et points à connaître

**Site en ligne**

Le site publié (branche `main`) lit déjà la disponibilité réelle. **Tous les articles y apparaissent donc maintenant comme épuisés**, et une commande en ligne sera refusée faute de stock. C'est le comportement voulu pendant l'inventaire.

En revanche, la bannière d'explication et l'écran d'inventaire n'y figurent pas encore. Ils sont dans la branche `lot-2-1-inventaire-ouverture`, non commitée. **Sans publication du front, l'équipe ne peut pas saisir les comptages depuis l'application.**

**Pour remettre des articles en vente**, il faut compter chaque article par l'écran d'inventaire, avec `saisir_inventaire_ouverture`. Chaque article compté avec une quantité positive redevient disponible aussitôt. Les 1 000 unités provisoires ne seront pas restaurées.

**Reste à faire, sur votre autorisation :**

1. Commit et fusion de la branche du lot 2.1, puis publication du front : écran d'inventaire et bannière.
2. Régénération des types (`src/types/database.ts`) depuis la production, pour contrôle.
3. Mise à jour du § 2 de `docs/MIGRATIONS_PRODUCTION.md` : migration appliquée, version `20261207032153`.
4. Ajout de ce rapport et des rapports du lot 2.1 au dépôt.

**Retour arrière**

Le script de retour arrière n'est **plus adapté** maintenant que la séance est ouverte. Il ne remettrait pas les 1 000 unités, ce qui est voulu, puisque vous avez demandé de ne jamais les restaurer artificiellement.

La suite prévue est de poursuivre les comptages jusqu'à la clôture. Une erreur de comptage se corrige par une nouvelle saisie. Après la clôture, `rouvrir_inventaire_ouverture` permet de rouvrir la séance, avec un motif.

Je m'arrête ici et j'attends votre décision avant tout commit, fusion, publication ou autre modification.
