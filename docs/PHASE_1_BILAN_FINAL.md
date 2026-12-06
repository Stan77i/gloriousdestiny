# Phase 1 — Bilan final (fondation commerciale)

État au 6 décembre 2026. Tout est réalisé et testé sur une base PostgreSQL **locale** uniquement.
Production non touchée ; phase 2 non commencée ; rien n'est envoyé sur GitHub (branche locale
`phase-1-fondation-commerciale`, à votre demande).

## 1. Dernière vérification : réception sans coût, ventes avant valorisation

### Comportement constaté avant correction

Cas reproduit : 10 unités en stock à 6 000 FCFA ; le rôle stock reçoit 10 unités **sans coût** ; 15 unités sont
vendues ; la propriétaire valorise ensuite la réception à 8 000 FCFA.

| Exigence                                       | Avant correction                                                                                                           |
| ---------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| Coût jamais fixé à zéro                        | respecté : sans aucun coût connu, la vente n'a pas de coût (inconnu), jamais 0                                             |
| Marge non présentée comme connue               | **non respecté** : les 15 unités figées à 6 000 sans signal, alors que 5 venaient de la réception sans coût                |
| Valorisation sans effet sur les ventes passées | respecté (coûts figés immuables)                                                                                           |
| Coût moyen correct du stock restant            | fragile : les unités sans coût étaient comptées dans la moyenne au coût des autres ; 10 000 FCFA d'écart perdus sans trace |

### Correction apportée

- Les unités reçues sans coût sont **mises de côté** : comptées à part (`couts_variantes.quantite_sans_cout`,
  `reception_lignes.quantite_sans_cout`), **hors** coût moyen, et sorties **en dernier**.
- Une vente qui puise dans ces unités est tracée (`mouvements_sans_cout`). Son coût figé est le coût moyen du moment,
  **marqué estimé** (`vente_lignes_couts.estime`, `commande_lignes_couts.estime`) : sa marge est « estimée ».
- Sans aucun coût connu, la vente reste sans coût (« coût inconnu »), jamais 0.
- À la valorisation, seules les unités encore en stock entrent dans la moyenne. Les ventes passées ne sont **pas
  réécrites** ; `vendues_avant_valorisation` indique combien d'unités étaient déjà sorties, ce qui permet à la future
  page finances d'afficher l'écart (unités × (coût réel − coût figé)) sans modifier une période close.
- Les pertes, inventaires et autres sorties suivent la même règle (déclencheur sur tous les mouvements de stock).
- Retour arrière : déclencheur et fonction supprimés, table archivée, colonnes supprimées si vides sinon renommées.

### Démonstration (`supabase/tests/valorisation_differee.test.sql`)

| Cas | Scénario                                                                    | Résultat vérifié                                                                                                                                                                                                               |
| --- | --------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| A   | aucun coût connu ; 10 reçues sans coût ; 4 vendues ; valorisées à 5 000     | vente : coût **inconnu** (aucune ligne à 0) ; après valorisation : coût moyen 5 000 ; vente passée toujours inconnue ; 4 unités tracées « vendues avant valorisation » ; vente suivante 5 000 connue ; rejeu sans double effet |
| B   | 10 à 6 000 ; 10 reçues sans coût ; 8 vendues puis 7 ; valorisées à 8 000    | 1re vente : 6 000 **connu** ; 2e vente (2 connues + 5 sans coût) : 6 000 **estimé** ; stock restant (5) à **8 000** ; ventes passées inchangées ; 5 unités tracées                                                             |
| C   | 10 à 6 000 ; 10 reçues sans coût ; 4 vendues ; 1 perte ; valorisées à 9 000 | ventes et perte prises sur les unités connues (marge connue) ; coût moyen (5 × 6 000 + 10 × 9 000) / 15 = **8 000**                                                                                                            |
| —   | rôle stock                                                                  | ne voit ni les unités en attente ni les coûts                                                                                                                                                                                  |

## 2. Contenu de la phase 1

- **Ventes en boutique** : vente au comptant, à crédit ou partielle ; plusieurs modes de paiement ; remise répartie,
  plafonnée à 20 % (réglable par la propriétaire) ; cliente facultative si la vente est soldée, nom libre obligatoire
  sinon ; reçu texte WhatsApp et page imprimable.
- **Paiements** : encaissements et remboursements datés, idempotents ; annulation d'un paiement réservée à la
  propriétaire et à l'administration, sans effacement.
- **Retours et annulations** : remboursement obligatoire et tracé ; annulation libre le jour même, ensuite réservée
  à la propriétaire ; retours de commandes en ligne datés (`commande_retours`).
- **Commandes en ligne** : paiements partiels ; chiffre d'affaires à l'expédition ; réserve protégée contre les
  ventes en boutique (testé en concurrence).
- **Coûts** : coût moyen pondéré, frais annexes répartis, coût figé à chaque sortie, réception sans coût gérée
  (ci-dessus), coûts d'achat, marges et finances réservés à la propriétaire et à l'administration.
- **Dépenses** : catégories, modes, annulation tracée.
- **Indicateurs financiers par période** : chiffre d'affaires, encaissements, remboursements, créances et avances à
  une date ; aucune égalité imposée par période.
- **Retour arrière** : scripts testés ; aucune donnée supprimée (archivage).

Détails : `PHASE_1_FONDATION_COMMERCIALE.md`, `PHASE_1_VERIFICATION.md`, `PHASE_1_COMPTE_RENDU_CORRECTIONS_FINALES.md`.

## 3. Résultats des vérifications

| Commande                        | Résultat                                                                                                                      |
| ------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| `bash scripts/test-db.sh`       | réussi : 22 fichiers de tests SQL et 5 tests de concurrence                                                                   |
| `bash scripts/test-rollback.sh` | réussi : schéma identique à celui d'avant la phase 1 (droits compris), anciens tests réussis, données intactes, réapplication |
| `npm run -s check`              | réussi : types, lint, format, 101 tests Vitest, build, aucun secret                                                           |

## 4. Données existantes

Aucune donnée existante supprimée ni modifiée. Les migrations n'ont été appliquées que sur la base locale de test.
Sur les tables existantes, la phase 1 ajoute des colonnes (vides pour les lignes existantes), resserre les droits de
lecture des coûts de réception, et ajoute des déclencheurs qui n'écrivent que dans les nouvelles tables ou les
nouvelles colonnes. `test-rollback.sh` vérifie par empreinte que commandes, stock, réceptions, clientes, catalogue et
journal sont identiques avant et après retour arrière.

## 5. Décisions enregistrées

- Fuseau horaire : `Africa/Douala` conservé (configuration actuelle du salon).
- Nom libre obligatoire pour une vente non soldée, sans fiche cliente obligatoire : conservé.
- Rien n'est envoyé sur GitHub pour le moment.

## 6. Reste à faire, hors phase 1 (avec votre autorisation)

- Application en production : procédure dans `PHASE_1_FONDATION_COMMERCIALE.md` § 9 (sauvegarde, migrations,
  contrôles, compte propriétaire de test, régénération des types, puis déploiement du front **après** la migration).
- Phase 2 : écrans (caisse, finances, valorisation des réceptions), non commencée.
