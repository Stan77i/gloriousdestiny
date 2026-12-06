# Phase 1 — Compte rendu des deux dernières corrections

Base PostgreSQL locale uniquement. Production non touchée, phase 2 non commencée.
Commit local `13d999a` sur la branche `phase-1-fondation-commerciale` (non envoyée sur GitHub : autorisation requise).

## Résultats

| Commande                        | Résultat                                                                                                                        |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `bash scripts/test-db.sh`       | réussi : 21 fichiers de tests SQL et 5 tests de concurrence                                                                     |
| `bash scripts/test-rollback.sh` | réussi : schéma identique à celui d'avant la phase 1 (droits par table et par colonne compris), données intactes, réapplication |
| `npm run -s check`              | réussi : types, lint, format, 101 tests Vitest, build, aucun secret                                                             |

## 1. Rapprochement financier par période

La règle « CA − encaissé = reste dû » n'est plus imposée sur une période. Quatre indicateurs distincts, chacun daté
par son propre événement :

| Indicateur                       | Ce qui le date                                                                                                                      |
| -------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| Chiffre d'affaires de la période | date de la vente boutique ; date d'**expédition** pour une commande en ligne ; retours et annulations déduits à **leur** date       |
| Encaissements de la période      | date de réception de l'argent (paiements valides)                                                                                   |
| Remboursements de la période     | date du remboursement (paiements valides)                                                                                           |
| Créances à une date              | pour chaque vente ou commande : facturé avant la date − argent net reçu avant la date (un solde négatif est une **avance cliente**) |

Seule égalité vraie sur une période : variation de (créances − avances) = CA − encaissements + remboursements.

- **Problème trouvé** : un retour de commande non revendable n'avait aucune trace datée (seule la quantité retournée
  totale existait). **Correction** : table `commande_retours`, remplie automatiquement à chaque retour, sans modifier
  la fonction de retour existante ; non modifiable, non supprimable, archivée par le retour arrière.
- **Commandes annulées** : uniquement avant expédition, donc jamais dans le CA ; l'argent reçu reste une avance jusqu'au
  remboursement enregistré.
- **Retour d'une commande livrée** : l'ancienne fonction (inchangée) n'oblige pas à rembourser ; le montant sort du CA à
  la date du retour, le payé reste une avance tant qu'aucun remboursement n'est enregistré.

Test `supabase/tests/rapprochement_financier.test.sql` (période 1 : il y a 25 à 10 jours ; période 2 : 10 derniers jours) :

|                            | Période 1 | Période 2 |
| -------------------------- | --------- | --------- |
| Chiffre d'affaires         | 80 000    | −20 000   |
| Encaissements              | 65 000    | 35 000    |
| Remboursements             | 0         | 40 000    |
| Créances en fin de période | 35 000    | 0         |
| Avances en fin de période  | 20 000    | 0         |

Période 1 : 80 000 − 65 000 = 15 000 ≠ 35 000 de créances (vérifié) ; mais 35 000 − 20 000 d'avances = 15 000.
Le test vérifie aussi qu'un paiement annulé sort des encaissements de sa période et fait réapparaître la créance.

## 2. Coûts d'achat réservés à la propriétaire et à l'administration

Plus aucune exception pour le rôle stock :

- **Saisie refusée** : réception du rôle stock avec coût, frais ou mode de paiement → refusée ; sans coût → acceptée,
  marquée « à valoriser ».
- **Lecture fermée** : colonnes de coût des réceptions illisibles par le rôle stock (blocage par colonne).
- **`lister_receptions()`** : historique des réceptions, coûts visibles seulement pour la propriétaire et l'administration.
- **`valoriser_reception()`** : la propriétaire ou l'administration saisit les coûts après coup, une seule fois par
  réception ; le coût moyen n'est mis à jour que pour les unités encore en stock.
- **Le rôle stock garde** : réceptions, quantités, mouvements, pertes et inventaires.
- **Front** : champ « coût » du formulaire de réception masqué au rôle stock.
- **Tests** : `stock.test.sql` (tous les refus et la valorisation) ; `fondation_commerciale.test.sql` et section 6 de
  `verification_phase1.test.sql` adaptés, sans retirer aucune vérification.

L'écran de saisie des coûts après coup relève de la phase 2 ; d'ici là, la propriétaire ou l'administration saisissent
le coût dans le formulaire de réception.

## Fichiers modifiés

- Migrations : `20261206100200_couts.sql`, `20261206100300_ventes_paiements_depenses.sql`.
- Retour arrière : leurs deux scripts `.down.sql` ; `scripts/test-rollback.sh`.
- Tests : `rapprochement_financier.test.sql` (nouveau), `stock.test.sql`, `fondation_commerciale.test.sql`,
  `verification_phase1.test.sql`.
- Front : `stock.service.ts`, `ModalesStock.tsx`, `roles.ts`, `versErreurApp.ts`, `database.ts`.
- Docs : `PHASE_1_FONDATION_COMMERCIALE.md`, `PHASE_1_VERIFICATION.md`, ce compte rendu.

## Données existantes

Aucune donnée existante supprimée ni modifiée :

- migrations appliquées uniquement sur la base locale de test ;
- sur les tables existantes, seuls changent les droits de lecture (réceptions, lignes de réception) et un déclencheur
  qui ajoute une ligne lors d'un futur retour de commande ;
- retours de commandes déjà faits non recopiés (lisibles dans l'historique des commandes) ;
- `test-rollback.sh` vérifie par empreinte que commandes, stock, réceptions, clientes, catalogue et journal sont
  identiques avant et après retour arrière.

## Points à décider avant la validation

- **Ordre de mise en ligne** : déployer le front **après** la migration (l'historique des réceptions appelle
  `lister_receptions()`).
- **Fuseau horaire** : toujours `Africa/Douala` ; passage à `Africa/Abidjan` sur votre confirmation.
- **Nom pour une vente non soldée** : garder ou non l'obligation d'un nom libre.
- **Envoi sur GitHub** : la branche n'est pas envoyée, autorisation requise.
