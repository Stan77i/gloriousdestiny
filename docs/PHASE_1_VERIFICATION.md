# Phase 1 — Vérification ciblée avant validation

Base PostgreSQL locale uniquement. Production non touchée, aucune donnée existante modifiée, phase 2 non commencée.
Test principal : `supabase/tests/verification_phase1.test.sql` (sections 1 à 6) ; point 7 : `scripts/test-rollback.sh`.

## 1. Ventes sans cliente

- **Comportement** : une vente soldée (au comptant, en un ou plusieurs modes) s'enregistre sans nom ni fiche cliente.
  Une vente non soldée (à crédit ou payée en partie) exige un **nom libre** (`nom_client`, ex. « Mariam »,
  « Maman Rose ») ; ni fiche, ni téléphone.
- **Pourquoi ce nom** : un reste dû sans aucun nom est une dette que personne ne peut réclamer ni retrouver quand la
  cliente revient payer le solde. Le nom suffit à l'identifier dans la liste des ventes à solder ; il ne crée aucune fiche.
  Si vous préférez ne rien exiger du tout, c'est une ligne à retirer dans `enregistrer_vente` (décision à prendre).
- **Problème** : aucun (les ventes ordinaires au comptant ne sont pas bloquées).
- **Tests** : section 1 — comptant sans cliente ; comptant espèces + Wave sans cliente ; partielle sans nom refusée ;
  à crédit sans nom refusée ; partielle avec un nom seul acceptée (aucune fiche créée) ; à crédit avec un nom acceptée.

## 2. Fuseau horaire

- **Comportement** : toutes les règles de date de la phase 1 (annulation et retour « le jour même », date des
  dépenses, numéro de vente) lisent le **paramètre unique** `private.fuseau_salon()`, comme les rendez-vous, l'agenda,
  les notifications et le tableau de bord existants. Aucun fuseau n'est écrit en dur dans la phase 1.
- **Constat sur les paramètres existants** : aucun paramètre `fuseau_salon` n'est enregistré ; la valeur par défaut est
  `Africa/Douala`. Le projet documente un salon au Cameroun (`docs/ARCHITECTURE.md` : « Cameroun (salon) »,
  `ville_salon` par défaut Douala, `src/config/site.ts` : `fuseauSalon: 'Africa/Douala'`), Abidjan y figurant comme
  ville de livraison.
- **Problème** : la documentation de la phase 1 disait « heure du Cameroun » (corrigé en « fuseau du salon »).
  Passer à `Africa/Abidjan` changerait d'une heure le « jour » de **tout** le site (créneaux de rendez-vous, tableau de
  bord, notifications), et modifierait un paramètre en base ; je ne l'ai donc pas fait sans votre confirmation.
- **Correction possible, sur votre accord** : enregistrer `fuseau_salon = 'Africa/Abidjan'` et mettre
  `SITE.fuseauSalon` / `decalageSalon` à `Africa/Abidjan` / `+00:00`. Aucune autre modification n'est nécessaire.
- **Tests** : section 2 — une vente datée de 23 h 59 UTC la veille : avec `Africa/Abidjan`, la vendeuse ne peut ni
  l'annuler ni la retourner (« seule la propriétaire ») ; avec `Africa/Douala` (même instant = 0 h 59 aujourd'hui),
  elle peut l'annuler. La règle suit donc bien le paramètre.

## 3. Idempotence

- **Comportement initial** : clé présente sur `enregistrer_vente`, `retourner_vente`, `annuler_vente`,
  `ajouter_paiement`, `enregistrer_depense`, `receptionner`, `definir_cout`.
- **Problèmes trouvés** :
  1. `annuler_paiement` et `annuler_depense` n'avaient pas de clé (un second appel « réussissait » en silence).
  2. `retourner_vente`, `annuler_vente`, `ajouter_paiement` et `definir_cout` renvoyaient un succès si la clé avait déjà
     servi à **une autre** opération (autre vente, autre article, retour au lieu d'annulation) — faux succès possible.
  3. `annuler_paiement` lisait le paiement avant de verrouiller la vente.
- **Corrections** (migrations de la phase 1, jamais appliquées ailleurs, corrigées directement) :
  - `annuler_paiement(id, motif, cle)` et `annuler_depense(id, motif, cle)` ; colonne `cle_annulation` (unique) sur
    `paiements` et `depenses` ; même clé → même résultat ; autre clé sur un élément déjà annulé → refus « déjà annulé ».
  - Clé déjà utilisée pour une autre opération → erreur `CONFLIT_IDEMPOTENCE` (affichée « déjà enregistrée ou en
    conflit ») sur toutes les RPC concernées.
  - `annuler_paiement` verrouille la vente ou la commande, puis relit le paiement verrouillé.
  - Sans clé, par nature : `enregistrer_paiement` (ancienne signature conservée ; un second appel est refusé car la
    commande est déjà payée) et `regler_remise_max` (fixe une valeur).
- **Tests** : section 3 — pour chaque RPC, double appel = un seul effet (une vente, un paiement, un retour, un
  remboursement, une annulation, une dépense, un changement de coût, une réception) ; clé réutilisée ailleurs →
  `CONFLIT_IDEMPOTENCE` ; ancienne `enregistrer_paiement` rejouée → refusée, un seul encaissement.

## 4. Remboursement des annulations

- **Comportement** : annuler une vente qui a reçu de l'argent exige un mode de remboursement actif ; sinon rien n'est
  modifié. Le remboursement est une ligne de `paiements` (sens `remboursement`, montant = tout l'encaissé, mode,
  auteur, date, clé), liée à la trace d'annulation (`vente_retours`, type `annulation`, `rembourse_fcfa`) et inscrite
  au journal d'audit. Une vente non payée s'annule sans remboursement.
- **Problème** : aucun dans la règle ; vérifié en plus qu'on ne peut pas **effacer** ce remboursement ensuite
  (annuler le remboursement ou l'encaissement d'origine est refusé, même par la propriétaire).
- **Tests** : section 4 — sans mode : refus ; mode inconnu ou désactivé : refus ; avec MTN MoMo : remboursement de
  10 000 FCFA, mode, auteur, date, clé et journal vérifiés ; statut « remboursée » ; annulation du remboursement ou de
  l'encaissement refusée ; vente à crédit annulée sans remboursement.

## 5. Comptabilité

Formules (vérifiées dans le test, reprises par la future page finances) :

- **Chiffre d'affaires** = ventes − retours − annulations, chaque retour ou annulation compté à **sa** date (une période
  passée n'est jamais réécrite).
- **Encaissé** = encaissements − remboursements valides (date de réception de l'argent).
- **Reste dû** = Σ (total − retourné − encaissé) des ventes non annulées. Toujours : CA − encaissé = reste dû.
- **Coût des ventes** = coût figé des articles sortis − coût des articles revenus en stock ; un article retourné non
  revendable reste dans le coût (perte, chiffrée à part).
- **Marge** = CA − coût des ventes.

Scénario testé (prix 10 000, coût 6 000) :

| Vente                                       | Total  | Retourné | Encaissé | Dû     | Statut     |
| ------------------------------------------- | ------ | -------- | -------- | ------ | ---------- |
| A comptant (2)                              | 20 000 | 0        | 20 000   | 0      | payée      |
| B partielle (3, 10 000 reçus)               | 30 000 | 0        | 10 000   | 20 000 | partielle  |
| C retour partiel (4, 1 revendable, 1 cassé) | 40 000 | 20 000   | 20 000   | 0      | payée      |
| D retour total (2)                          | 20 000 | 20 000   | 0        | 0      | remboursée |
| E annulée après acompte de 4 000            | 10 000 | 0        | 0        | 0      | remboursée |
| F partielle 25 000 puis retour d'1 (3)      | 30 000 | 10 000   | 20 000   | 0      | payée      |
| G à crédit puis retour d'1 (2)              | 20 000 | 10 000   | 0        | 10 000 | non payée  |

Bilan : CA 100 000 ; encaissé 70 000 ; reste dû 30 000 ; coût des ventes 66 000 (dont perte 6 000) ; marge 34 000 ;
coût moyen inchangé (6 000) ; stock physique exact.

- **Problème** : aucun dans les données. Remarque : une vente d'un article dont le coût n'a jamais été saisi n'a pas de
  coût figé ; la future page finances devra l'afficher « coût inconnu » et non 0.
- **Tests** : section 5 (chaque ligne du tableau et le bilan).

## 6. Confidentialité

- **Comportement** : coûts moyens, historique des coûts, coûts figés (ventes, commandes, mouvements) et dépenses
  invisibles aux rôles ventes, stock et logistique et aux visiteurs ; `analyse_produits()` et `tableau_de_bord()`
  masquent les coûts ; fonctions complètes inaccessibles ; détail et reçu de vente sans coût.
- **Problème trouvé et corrigé** : la logistique pouvait lire les encaissements de la boutique (politique de
  `paiements`) ; elle ne voit plus que les paiements des commandes en ligne.
- **Comportements antérieurs conservés (à votre décision)** : le rôle stock voit les coûts d'achat des réceptions qu'il
  saisit ; le tableau de bord existant montre le chiffre d'affaires des commandes au rôle ventes.
- **Tests** : section 6 — par rôle (ventes, stock, logistique) : 0 ligne dans chaque table de coûts et de dépenses ;
  vendeuse : aucune réception, détail et reçu sans coût, analyse et valeur du stock masquées ; stock : ni ventes ni
  paiements ; logistique : paiements des commandes seulement ; propriétaire et administration : accès complet ;
  visiteur : tout refusé.

## 7. Retour arrière

- **Comportement** : scripts `supabase/rollback/*.down.sql`, testés par `scripts/test-rollback.sh` à chaque exécution :
  schéma identique à celui d'avant la phase 1 (comparaison `pg_dump`), anciens tests réussis, phase 1 réappliquée et
  tous les tests réussis, puis retour arrière **avec** des ventes réelles.
- **Données** : rien n'est supprimé. Les données de la phase 1 sont archivées (schéma privé `archive_phase1_…`), les
  colonnes remplies renommées. Une empreinte (nombre de lignes et contenu) des commandes, lignes de commande,
  mouvements, stocks, réceptions, clientes, produits, variantes et du journal est identique avant et après.
  Tant que des ventes boutique existent, le retour des contraintes est refusé (rien n'est modifié).
- **Problème trouvé et corrigé** : le test rejouait la version courante du test du tableau de bord au lieu de celle
  d'avant la phase 1 ; il prend désormais la version d'avant dans l'historique git.

## Corrections annexes

- `supabase/tests/concurrence.sh` : la condition du test boutique / en ligne était mal parenthésée (elle ne passait
  que si la commande en ligne gagnait la course) ; les deux issues valides sont maintenant acceptées.

## Résultats

- `bash scripts/test-db.sh` : 20 fichiers de tests SQL et 5 tests de concurrence réussis.
- `bash scripts/test-rollback.sh` : réussi (schéma identique, données intactes, réapplication, retour protégé).
- `npm run -s check` : types, lint, format, 101 tests Vitest, build, aucun secret.
