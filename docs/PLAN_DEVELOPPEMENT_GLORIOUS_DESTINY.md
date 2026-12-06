# Glorious Destiny — Plan de conception et de développement

Version 1.0 · 6 décembre 2026 · Phase 0 (conception). **Aucun fichier de l'application, aucune migration, aucune donnée de production n'ont été modifiés.**
Base examinée : `Stan77i/gloriousdestiny`, `main` @ `8241632` (aucun commit depuis l'audit `AUDIT_GLORIOUS_DESTINY.md`).

---

## 0. Bilan de l'inspection complémentaire

### 0.1 Écarts depuis l'audit

- **Aucun changement de code** depuis l'audit (même commit).
- Le fichier `vercel.json` (réécriture SPA) est prêt localement, **non poussé**.
- Le document d'audit n'est **pas dans le dépôt** (il a été livré à part). Proposition : l'ajouter à `docs/` avec ce plan au début de la phase 1.

### 0.2 Vérifications refaites

| Contrôle                                                                                         | Résultat                                      |
| ------------------------------------------------------------------------------------------------ | --------------------------------------------- |
| 35 migrations rejouées sur PostgreSQL vierge + 18 fichiers de tests SQL + 3 tests de concurrence | ✅ tout passe                                 |
| Vitest                                                                                           | ✅ 95 tests / 21 fichiers                     |
| TypeScript strict, ESLint 0 avertissement                                                        | ✅                                            |
| Build de production                                                                              | ✅ (`index` 706 Ko / 213 Ko gzip — à réduire) |

### 0.3 Accès toujours manquants

- **Base de production Supabase** : non joignable depuis cet environnement (réseau) ; le connecteur Supabase de la session n'a pas pu se connecter (hôte refusé par le proxy). **Rien n'a été lu ni écrit en production.**
- **Compte propriétaire de test** : absent → l'admin connecté n'a pas été manipulé.
- Voir §12 pour ce qu'il faut fournir.

### 0.4 Constats de conception nouveaux (importants)

1. **Les coûts d'achat ne peuvent PAS être ajoutés comme colonne de `produits` ou `variantes`** : ces deux tables sont lisibles par les visiteuses (`produits_lecture`, `variantes_lecture` → `anon`). La sécurité de PostgreSQL est par ligne, pas par colonne : une colonne `cout` y serait publique. → Table séparée `couts_variantes`, réservée.
2. **Fuite actuelle de coûts vers le rôle « ventes »** : `analyse_produits()` (autorisée à `ventes` et `stock`) renvoie `cout_unitaire_fcfa`, et `tableau_de_bord()` (autorisé à `ventes`) renvoie la valeur du stock. Sans danger aujourd'hui (Destiny est seule), mais à corriger avant l'arrivée d'une vendeuse.
3. **Le stock protège déjà les commandes en ligne** : `stocks.reserve ≤ stocks.physique` est une contrainte. Une vente comptoir qui sort `q` unités **sans toucher la réserve** échoue donc automatiquement si `q > disponible` → **impossible de vendre en boutique une unité réservée par une commande en ligne**, sans code supplémentaire. On garde ce mécanisme.
4. Le type de mouvement `vente` exige `delta_reserve = delta_physique` (vente d'une réservation). Une vente comptoir a besoin d'un **nouveau type** (`vente_comptoir`, réserve inchangée).
5. `appliquer_mouvement_stock()` est déjà **idempotente** (clé unique) et **verrouille la ligne de stock** : c'est la brique unique à réutiliser pour tous les nouveaux mouvements.
6. `clientes.telephone` est obligatoire et unique → une vente « cliente de passage » se fait avec `cliente_id = null` (pas de fiche fictive).
7. Les paiements de commandes sont **dans** `commandes` (un seul encaissement, 2 modes). Les étendre sans casser l'existant demande une table `paiements` + synchronisation des colonnes existantes (détail §4.4).
8. **Anomalie catalogue signalée, sans intervention** : _Silkening Mist_ est publié (migration `20261112170000`) alors qu'une consigne antérieure demandait de ne jamais l'afficher. Le catalogue n'a aucune limite de nombre dans le code (vérifié : aucune constante 7/19/20 sur les produits). Seule limite d'affichage trouvée : la liste des clientes et celle des commandes admin s'arrêtent à 200 lignes (`.limit(200)`) → pagination à prévoir en phase 8.
9. **Règle de l'antagoniste** (`CLAUDE.md`, `DESIGN.md`) : chaque nouvelle action aura son geste inverse au même endroit — vendre ↔ annuler/retourner, payer ↔ annuler le paiement, dépense ↔ annuler, sortie de stock ↔ correction, campagne programmée ↔ déprogrammer. → décision §13.

---

## 1. Architecture actuelle (rappel synthétique)

```
React 19 / TS strict / Vite 8 / Tailwind 4 / TanStack Query / React Hook Form + Zod
 ├─ Site public + version « app » mobile (LayoutAdaptatif)
 ├─ /admin/* chargé à la demande, garde RequireStaff (interface) + RLS (base)
 ├─ services/*.service.ts → supabase.rpc(...) validé par Zod
 └─ public/sw.js (fait main) : coquille + fichiers statiques
Supabase : PostgreSQL 17, RLS sur 35 tables, ~100 RPC SECURITY DEFINER (search_path = '')
 ├─ Conventions : montants en entiers FCFA, statuts text+CHECK, uuid, timestamptz,
 │   historique jamais supprimé (triggers interdire_modification), journaux
 │   (commande_historique, rendez_vous_historique, audit_logs)
 ├─ Erreurs normalisées : ACCES_REFUSE (42501), VALIDATION: x (22023),
 │   STOCK_INSUFFISANT, TRANSITION_IMPOSSIBLE (P0001) → versErreurApp côté front
 └─ Rôles : owner, admin, ventes, stock, logistique — private.a_role(array[...])
```

Principe conservé dans tout le plan : **la base décide, le navigateur affiche et demande.**

---

## 2. Fonctionnalités : garder, améliorer, créer

| Statut              | Fonctionnalités                                                                                                                                                                                                                                                                                                                            |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Garder tel quel** | Vitrine, catalogue public, fiches et images, panier, commande WhatsApp, suivi de commande et de rendez-vous, réservation et anti-chevauchement, promotions datées, clientes, moteur de stock (verrou 5 min, ajustements gardés, historique avant/après), auth + rôles, thème noir/or jour/nuit                                             |
| **Améliorer**       | Réception (fournisseur, frais, facture, mode de règlement, coût moyen), paiements de commandes (multiples, partiels, 6 modes), sorties de stock (types distincts), tableau de bord (langage simple), analyse (sans coûts pour les non-autorisées), mise à jour PWA, service worker, navigation admin, couleurs menthe/sauge, poids du code |
| **Créer**           | Vente comptoir + reçu + annulation/retour, dépenses, espace Finances, coûts protégés + coût moyen pondéré + coût figé, permissions fines, mode hors ligne (IndexedDB, file, synchro, conflits), recettes de prestations + produits consommés, campagnes + push réel, aides et premier lancement                                            |

---

## 3. Modèle de données cible

### 3.1 Tables existantes réutilisées (sans changement destructif)

`produits`, `variantes`, `categories`, `images_produits`, `stocks`, `mouvements_stock`, `emplacements`, `fournisseurs`, `receptions`, `reception_lignes`, `commandes`, `commande_lignes`, `commande_historique`, `clientes`, `services`, `rendez_vous`, `promotions`, `profiles`, `parametres`, `audit_logs`, `abonnements_push`, `preferences_notifications`.

### 3.2 Modifications additives de tables existantes

| Table              | Changement                                                                                                                                                                                                | Pourquoi                                                                 |
| ------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| `mouvements_stock` | CHECK `type` élargi : + `vente_comptoir`, `usage_prestation`, `don`, `endommage` ; CHECK `reference_type` élargi : + `vente`, `prestation` ; règles de signe correspondantes (sortie physique, réserve 0) | Sorties typées, jamais mélangées. Les lignes existantes restent valides. |
| `receptions`       | + `frais_annexes_fcfa int ≥0 default 0`, `mode_paiement text → modes_paiement`, `note text`, `total_fcfa int` (calculé serveur)                                                                           | Approvisionnement complet                                                |
| `reception_lignes` | + `cout_revient_unitaire_fcfa int` (coût + part des frais)                                                                                                                                                | Coût réel d'entrée                                                       |
| `commande_lignes`  | + `cout_unitaire_fige_fcfa int null` (posé à l'expédition)                                                                                                                                                | Marge des ventes en ligne                                                |
| `commandes`        | CHECK `statut_paiement` élargi : + `partiel` ; CHECK `mode_paiement` élargi aux nouveaux codes                                                                                                            | Paiements partiels, modes réels                                          |
| `profiles`         | CHECK `role` inchangé pour l'instant (voir §5)                                                                                                                                                            | Pas de complexité inutile                                                |

> Élargir un CHECK = `drop constraint` + `add constraint` plus large dans **la même transaction** : aucune donnée touchée, réversible.

### 3.3 Nouvelles tables

```
modes_paiement           code PK (especes|wave|orange_money|mtn_momo|virement|autre|mobile_money*)
                         libelle, exige_reference bool, actif, ordre
                         (*mobile_money conservé inactif pour l'historique des commandes)

ventes                   id uuid PK, reference unique (GD-V-AAMM-NNNN), canal (comptoir|salon)
                         cliente_id → clientes NULL, nom_client_libre text NULL
                         statut (validee|annulee), sous_total, remise_fcfa, total_fcfa (CHECK cohérence)
                         statut_paiement (non_paye|partiel|paye|rembourse) — dérivé des paiements
                         date_vente timestamptz (heure de l'appareil, bornée), enregistree_at (serveur)
                         auteur_id, appareil_id, cle_idempotence UNIQUE NOT NULL
                         annulee_at, annulee_par, motif_annulation (CHECK : obligatoire si annulée), note

vente_lignes             id, vente_id → ventes, type (produit|prestation)
                         variante_id → variantes NULL | service_id → services NULL (CHECK : exactement un)
                         nom_snapshot, prix_catalogue_snapshot, prix_unitaire_fcfa, quantite > 0
                         remise_ligne_fcfa, total_ligne_fcfa
                         cout_unitaire_fige_fcfa NULL (NULL = coût inconnu → marge « non calculable »)
                         quantite_retournee (≤ quantite), intervenante_id NULL (prévu, inutilisé)

vente_retours            id, vente_id, motif, montant_rembourse_fcfa, cle_idempotence, auteur, created_at
vente_retour_lignes      retour_id, vente_ligne_id, quantite, remis_en_stock bool

paiements                id, vente_id NULL | commande_id NULL (CHECK : exactement un)
                         sens (encaissement|remboursement), montant_fcfa > 0, mode → modes_paiement
                         reference text (obligatoire si mode.exige_reference), recu_at
                         statut (valide|annule), annule_motif, auteur_id, cle_idempotence UNIQUE

categories_depenses      code PK (loyer|electricite|transport|communication|fournitures|entretien|salaires|autre)
                         libelle, actif, ordre (ajout de catégories depuis l'app)

depenses                 id, categorie → categories_depenses, montant_fcfa > 0, date_depense date
                         mode → modes_paiement, description, justificatif_chemin (bucket privé)
                         statut (validee|annulee), motif_annulation, auteur_id, cle_idempotence UNIQUE

couts_variantes          variante_id PK → variantes, cout_moyen_fcfa int ≥0 NULL, quantite_valorisee int
                         maj_at — LECTURE : permission couts.voir uniquement
couts_historique         id, variante_id, ancien_cout, nouveau_cout, quantite_avant, quantite_entree
                         cout_entree, origine (reception|cout_initial|correction), reference_id, auteur, created_at

operations_synchronisees cle_idempotence PK, type, resultat jsonb, appareil_id, recu_at
                         (journal d'idempotence générique pour la synchronisation hors ligne)
```

### 3.4 Relations

```
clientes 1─n ventes 1─n vente_lignes n─1 variantes 1─1 couts_variantes
                   │              └─n─1 services
                   ├─1─n paiements n─1 modes_paiement
                   └─1─n vente_retours 1─n vente_retour_lignes
commandes 1─n paiements ; commandes 1─n commande_lignes (cout figé à l'expédition)
receptions 1─n reception_lignes → mouvements_stock(entree) → couts_historique
depenses n─1 categories_depenses ; depenses n─1 modes_paiement
rendez_vous 1─0..1 ventes(canal salon)  [phase 6]
mouvements_stock.reference_id → ventes | commandes | receptions | rendez_vous (selon reference_type)
```

---

## 4. Règles métier

### 4.1 Vente comptoir

- Lignes : 1 à 50 ; quantité 1 à 10 000 ; prix unitaire ≥ 0. Le **prix proposé** est le prix effectif serveur (`private.prix_effectif`, promotions comprises) ; un prix modifié ou une remise au-delà du **plafond** (`parametres.remise_max_pourcent`, défaut 20 %) exige la permission `ventes.remise_libre`.
- Cliente : facultative. Soit `cliente_id` existant, soit création à la volée (nom + téléphone), soit rien (« cliente de passage ») + prénom libre facultatif pour le reçu.
- **Une seule transaction** : vente + lignes + coût figé (lu dans `couts_variantes` à cet instant) + mouvements `vente_comptoir` (`cle = <cle_vente>:<n°ligne>`) + paiements éventuels + journal.
- **Idempotence** : `cle_idempotence` (UUID généré par l'appareil). Rejeu → renvoie la vente existante, aucun second mouvement.
- **Stock** : sortie sur le physique, réserve inchangée → refus `STOCK_INSUFFISANT` si quantité > disponible (protège les commandes en ligne). Message renvoyé : variante, demandé, disponible.
- **Annulation** (même jour par défaut ; au-delà : permission `ventes.annuler`) : statut `annulee` + motif, mouvements inverses `retour` (référence vente), paiements reçus → remboursements à saisir explicitement. Jamais de suppression (trigger).
- **Retour partiel** : quantité ≤ vendue − déjà retournée ; remise en stock au choix (sinon `endommage`) ; remboursement facultatif.
- **Reçu** : généré par le serveur (texte), affiché, partageable WhatsApp (lien `wa.me`), imprimable (page dédiée).

### 4.2 Paiements

- Plusieurs paiements par vente ou commande ; `Σ encaissements − Σ remboursements ≤ total` (refus au-delà, pas de trop-perçu silencieux).
- `statut_paiement` recalculé par la base après chaque paiement : 0 → `non_paye`, < total → `partiel`, = total → `paye`, remboursé total → `rembourse`.
- Un paiement validé ne se supprime pas : annulation motivée.
- **Commandes existantes** : `enregistrer_paiement()` garde sa signature ; elle écrit désormais aussi une ligne `paiements` et met à jour les colonnes historiques (`montant_encaisse_fcfa` = total encaissé, `mode_paiement` = dernier mode). Les écrans actuels continuent de fonctionner. Reprise des paiements déjà enregistrés dans `paiements` (migration de données **additive**).

### 4.3 Coût moyen pondéré (CMP)

- À chaque entrée valorisée : `nouveau_cmp = (stock_avant × cmp_avant + q × coût_revient) / (stock_avant + q)` (arrondi à l'entier FCFA) ; si `cmp_avant` inconnu et stock_avant > 0 → `nouveau_cmp = coût_revient` + mention « estimé ».
- Frais annexes répartis au **prorata de la valeur** des lignes (repli : au prorata des quantités si coûts absents).
- Saisie d'un **coût initial** pour le stock déjà présent (les articles actuels n'ont souvent aucun coût) : action dédiée tracée dans `couts_historique` (origine `cout_initial`).
- **Coût figé** : copié dans la ligne de vente au moment de la vente (comptoir) ou de l'expédition (commande). Une modification ultérieure du CMP ne réécrit rien.

### 4.4 Finances (définitions affichées telles quelles dans l'app)

| Indicateur               | Calcul serveur                                                                                                     | Phrase affichée                                    |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------- |
| Chiffre d'affaires       | Σ total des ventes comptoir validées (date_vente) − retours + Σ commandes réalisées (date à décider §13) − retours | « Vous avez vendu pour X FCFA »                    |
| Encaissements            | Σ paiements valides (encaissement − remboursement) par `recu_at`                                                   | « Vous avez reçu X FCFA »                          |
| Reste à encaisser        | Σ (total − encaissé) des ventes/commandes non soldées, toutes périodes                                             | « Vos clientes vous doivent encore X FCFA »        |
| Coût des produits vendus | Σ quantité nette × coût figé (lignes à coût inconnu comptées à part)                                               | « Ces produits vous avaient coûté X FCFA »         |
| Marge brute              | CA produits − coût des produits vendus                                                                             | « Il vous reste X FCFA avant vos dépenses »        |
| Dépenses                 | Σ dépenses validées (date_depense) — **jamais les achats de marchandises**                                         | « Vos dépenses : X FCFA »                          |
| Résultat estimé          | Marge brute + recettes prestations − dépenses                                                                      | « Estimation de votre bénéfice : X FCFA »          |
| Achats de marchandises   | Σ total des réceptions (information de trésorerie, hors résultat)                                                  | « Vous avez acheté pour X FCFA de marchandises »   |
| Valeur du stock          | Σ physique × CMP                                                                                                   | « Votre stock vaut environ X FCFA (prix d'achat) » |

- Si des lignes ont un coût inconnu : la marge affiche « calculée sur N ventes sur M » + lien « Renseigner les coûts manquants ». **Jamais de chiffre présenté comme exact s'il ne l'est pas.**
- Périodes : jour, semaine (lundi→dimanche), mois, personnalisée ; fuseau `Africa/Douala` (`private.fuseau_salon`).

### 4.5 Dépenses

Ajout en 10 secondes (montant, catégorie, mode ; date = aujourd'hui par défaut). Justificatif photo facultatif (bucket privé `justificatifs`). Annulation motivée, jamais de suppression.

### 4.6 Stock

Toute sortie a un **type** et, hors vente, un **motif** ; `don`, `endommage`, `usage_prestation`, `perte` sont distincts. Les verrous et garde-fous existants (`controler_verrou_stock`, confirmation des fortes baisses) s'appliquent aussi aux nouveaux types de sortie manuelle.

---

## 5. Permissions (évolutives, sans compliquer l'interface)

On **garde les 5 rôles** existants (aucun compte fictif créé) et on ajoute une couche de **permissions nommées** dans la base :

```sql
private.peut(p_permission text) returns boolean
-- table de correspondance figée dans une migration (puis éditable plus tard) :
owner, admin      : tout
ventes  (Vendeuse): ventes.enregistrer, ventes.voir, paiements.enregistrer, clientes.*, rdv.*
stock   (Gest. stock): stock.*, approvisionnements.enregistrer (sans couts.voir par défaut)
logistique        : commandes.expedier, paiements.enregistrer
Réservé owner/admin : couts.voir, finances.voir, depenses.*, ventes.annuler (hors jour même),
                      ventes.remise_libre, parametres.*, marketing.envoyer
```

- `private.a_role()` reste en place (aucune fonction existante réécrite pour rien) ; les **nouvelles** RPC utilisent `private.peut()`.
- Correction des fuites : `analyse_produits()` et `tableau_de_bord()` masquent coûts et valeur du stock sans `couts.voir`.
- Interface : un seul hook `usePeut('finances.voir')` ; pour Destiny (owner) tout est visible, rien ne change.
- Libellés affichés : Propriétaire, Administratrice, Vendeuse, Gestionnaire de stock, Logistique.

---

## 6. RPC à créer ou modifier

Toutes : `SECURITY DEFINER`, `set search_path = ''`, contrôle `private.peut()` en première ligne, validation des entrées, erreurs normalisées, idempotence par `cle_idempotence`, `revoke all … from public` + `grant execute … to authenticated`.

| RPC                                                           | Phase              | Rôle                                                                                                          |
| ------------------------------------------------------------- | ------------------ | ------------------------------------------------------------------------------------------------------------- |
| `enregistrer_vente(p jsonb)`                                  | 1                  | Vente + lignes + coûts figés + stock + paiements, atomique, idempotente                                       |
| `annuler_vente(id, motif, cle)`                               | 1                  | Annulation + mouvements inverses                                                                              |
| `retourner_vente(p jsonb)`                                    | 1                  | Retour partiel/total, remise en stock ou `endommage`, remboursement                                           |
| `ajouter_paiement(p jsonb)`                                   | 1                  | Vente **ou** commande ; recalcul du statut                                                                    |
| `annuler_paiement(id, motif)`                                 | 1                  | Annulation tracée                                                                                             |
| `enregistrer_depense(p jsonb)` / `annuler_depense(id, motif)` | 1                  |                                                                                                               |
| `definir_cout_initial(variante, cout, cle)`                   | 1                  | Valorisation du stock existant                                                                                |
| `recu_vente(id)`                                              | 1                  | Texte du reçu (serveur)                                                                                       |
| `enregistrer_paiement(...)`                                   | 1                  | **Modifiée** (signature identique) → écrit aussi dans `paiements`                                             |
| `expedier_commande(id)`                                       | 1                  | **Modifiée** : fige le coût des lignes (rien d'autre ne change)                                               |
| `receptionner(p jsonb)`                                       | 4 (fondation en 1) | **Modifiée** compatible : frais, mode de règlement, CMP, `couts_historique` ; anciens appels toujours valides |
| `sortir_stock(variante, type, qte, motif, cle)`               | 4                  | `don`, `endommage`, `usage_prestation` (perte garde `declarer_perte`)                                         |
| `rapport_financier(du, au)`                                   | 3                  | Tous les indicateurs §4.4 + série par jour                                                                    |
| `ventes_du_jour()` / `liste_ventes(filtres)`                  | 2                  | Écrans vente                                                                                                  |
| `suggestions_commerciales()`                                  | 3–4                | Règles simples §10                                                                                            |
| `terminer_prestation(p jsonb)`                                | 6                  | Rendez-vous terminé → vente canal `salon` + produits consommés                                                |
| `campagnes : creer / programmer / envoyer`                    | 7                  | Edge Function d'envoi (statut réel)                                                                           |
| `analyse_produits`, `tableau_de_bord`                         | 1                  | **Modifiées** : masquage coûts selon `couts.voir`                                                             |

---

## 7. Politiques RLS des nouvelles tables

| Table                                      | SELECT                                                                                                       | INSERT/UPDATE/DELETE direct                              |
| ------------------------------------------ | ------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------- |
| `modes_paiement`, `categories_depenses`    | staff                                                                                                        | owner/admin (paramètres) ; jamais DELETE (désactivation) |
| `ventes`, `vente_lignes`, `vente_retours*` | `ventes.voir`                                                                                                | **aucun** (RPC uniquement)                               |
| `vente_lignes.cout_unitaire_fige_fcfa`     | exposé seulement via RPC filtrée selon `couts.voir` (vue `vente_lignes_publiques` sans coût pour les autres) | —                                                        |
| `paiements`                                | `ventes.voir` ou `paiements.enregistrer`                                                                     | aucun                                                    |
| `depenses`                                 | `finances.voir`                                                                                              | aucun ; trigger anti-DELETE                              |
| `couts_variantes`, `couts_historique`      | `couts.voir`                                                                                                 | aucun                                                    |
| `operations_synchronisees`                 | aucun (interne aux RPC)                                                                                      | aucun                                                    |
| Bucket `justificatifs`                     | `finances.voir`                                                                                              | ajout `depenses.enregistrer` ; jamais public             |

- Aucune nouvelle table n'est accessible à `anon`. Triggers `interdire_modification` sur ventes/paiements/dépenses validés (seules les RPC changent un statut).
- Test SQL systématique : chaque table interne interrogée en `anon` et en `ventes` → 0 ligne / colonnes coût absentes.

---

## 8. Écrans à créer ou modifier

**Navigation admin (mobile)** — barre du bas : **Accueil · Vendre · Stock · Rendez-vous · Plus**. « Plus » : Commandes en ligne, Clientes, Dépenses, Finances, Produits, Approvisionnements, Promotions & campagnes, Opérations en attente, Paramètres. Ordinateur : même ordre en barre latérale. Les routes existantes restent valides.

| Écran                 | Route                                | Phase    | Fichiers                                                                                                                                     |
| --------------------- | ------------------------------------ | -------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| Vendre (caisse)       | `/admin/vendre`                      | 2        | `src/pages/admin/PageAdminVendre.tsx`, `src/features/ventes/*` (panier caisse, recherche produit, clavier numérique, paiement, confirmation) |
| Ventes + détail/reçu  | `/admin/ventes`, `/admin/ventes/:id` | 2        | `PageAdminVentes.tsx`, `PageAdminVente.tsx`, `features/ventes/Recu.tsx`                                                                      |
| Dépenses              | `/admin/depenses`                    | 3        | `PageAdminDepenses.tsx`, `features/depenses/*`                                                                                               |
| Finances              | `/admin/finances`                    | 3        | `PageAdminFinances.tsx`, `features/finances/*` (réutilise `components/graphiques`)                                                           |
| Approvisionnements    | `/admin/approvisionnements`          | 4        | `PageAdminApprovisionnements.tsx` ; modification de `features/stock-admin/ModalesStock.tsx` (réception)                                      |
| Opérations en attente | `/admin/synchronisation`             | 5        | `PageAdminSynchronisation.tsx`, `services/horsligne/*`                                                                                       |
| Paramètres            | `/admin/parametres`                  | 3        | modes de paiement, catégories de dépenses, plafond de remise                                                                                 |
| Marketing             | `/admin/marketing`                   | 7        | campagnes, audience, état d'envoi réel                                                                                                       |
| Accueil admin         | `/admin`                             | 3 puis 8 | `PageAdminAccueil.tsx` : phrases du jour, raccourcis, à recommander, opérations en attente                                                   |
| Rendez-vous           | `/admin/rendez-vous`                 | 6        | `PageAdminRendezVous.tsx` : « Terminer et encaisser »                                                                                        |
| Layout                | —                                    | 2 puis 8 | `layouts/LayoutAdmin.tsx`, `app/router/routes.tsx`, `chemins.ts`                                                                             |
| Composants            | —                                    | 2–8      | `components/ui/Aide.tsx` (ⓘ), `ConfirmationClaire.tsx`, `ChampMontant.tsx` (`inputmode="numeric"`), `EtatVide` enrichi                       |

Services front : `ventes.service.ts`, `paiements.service.ts`, `depenses.service.ts`, `finances.service.ts`, `couts.service.ts` — même modèle que l'existant (RPC + schéma Zod + `versErreurApp`).

---

## 9. Hors ligne (phase 5) — conception

- **Stockage** : IndexedDB via `idb` (~1 Ko). Bases : `gd-cache` (lectures) et `gd-operations` (file).
- **Lectures** : persistance du cache TanStack Query (`@tanstack/query-sync-storage-persister` ou persisteur IndexedDB) **sur liste blanche** : catalogue, stock disponible, rendez-vous des 14 prochains jours, clientes (nom/téléphone), modes de paiement, ventes du jour. Finances persistées **seulement** si `finances.voir`. Date de dernière synchro affichée partout.
- **Opérations en file** : `vente`, `paiement`, `depense`, `sortie_stock`, `entree_stock`, `rendez_vous` (créer/confirmer/reporter/terminer). Chaque opération : `{ id: UUID local = cle_idempotence, type, charge, cree_le, tentatives, statut, erreur }`.
- **Statuts** : `en_attente` → `en_cours` → `confirmee` (réponse serveur reçue) | `refusee` (motif + actions) | `a_reessayer` (réseau). **Jamais « confirmée » sans réponse serveur.**
- **Déclencheurs** : événement `online`, retour au premier plan, toutes les 2 min si en attente, bouton « Synchroniser maintenant ». Envoi **dans l'ordre**, une opération à la fois (évite les courses de stock).
- **Idempotence** : même UUID renvoyé après coupure → le serveur renvoie le résultat déjà enregistré (`operations_synchronisees` + clés uniques existantes).
- **Conflit de stock** (ex. 5 vendues hors ligne, 3 restantes) : opération `refusee` avec le message « Il ne restait que 3 Lace Glue 38 ml. » et 3 choix : _Vendre 3 et ajuster la vente_ · _Corriger le stock (inventaire) puis réessayer_ · _Annuler cette vente_. Rien n'est supprimé sans geste.
- **Session expirée** : opérations conservées, statut « reconnexion nécessaire », synchro reprise après connexion. Les données locales ne sont lisibles que pour le compte qui les a créées ; **déconnexion = file vide exigée ou confirmation explicite** (sinon perte), puis effacement du cache.
- **Heure** : `date_vente` = heure de l'appareil ; serveur accepte [−30 jours ; +10 min], sinon refus « heure du téléphone incorrecte ».
- **Commandes publiques** : toujours en ligne uniquement (stock fantôme impossible).
- **Service worker** : pré-cache de toute la coquille et des écrans admin (liste générée au build — `vite-plugin-pwa` en mode `injectManifest` pour garder nos règles, ou script maison) ; **mise à jour proposée** (« Nouvelle version — Mettre à jour ») et jamais appliquée pendant une saisie ou avec une file non vide.

---

## 10. Intelligence commerciale (règles simples, sans IA externe)

| Signal                                                                                                                                                                                                         | Règle                                                                                                | Seuil de confiance                     |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- | -------------------------------------- |
| À réapprovisionner                                                                                                                                                                                             | disponible ≤ seuil, ou jours restants = disponible / ventes moyennes 30 j < délai d'appro + sécurité | « estimation » si < 10 ventes sur 30 j |
| Épuisé                                                                                                                                                                                                         | disponible = 0                                                                                       | certain                                |
| Forte rotation                                                                                                                                                                                                 | ventes 14 j ≥ 2 × moyenne 14 j précédentes et ≥ 5 unités                                             | sinon pas de badge                     |
| Stagne                                                                                                                                                                                                         | stock > 0 et aucune vente depuis 45 j                                                                | certain (fait), conseil prudent        |
| Catégorie en progression                                                                                                                                                                                       | CA 30 j vs 30 j précédents ≥ +20 % et ≥ 5 ventes                                                     |                                        |
| Meilleures marges                                                                                                                                                                                              | marge unitaire × quantités, **uniquement** lignes à coût connu                                       | « sur N ventes »                       |
| Formulation : « Il semble que… », « D'après vos ventes des 30 derniers jours… ». Données insuffisantes → message explicite. Les fonctions existantes `analyse_produits` et `tableau_de_bord` sont réutilisées. |

---

## 11. Phases, dépendances, tests et critères de validation

Ordre demandé et confirmé : **1 → 2 → 3 → 4 → 5 → 6 → 7 → 8**. Chaque phase = une branche, des migrations additives réversibles (script `down` fourni dans le commentaire de migration), tests ajoutés, `npm run check` + `bash scripts/test-db.sh` verts, vérification 390/1440 px, compte rendu, **votre validation**.

### Phase 1 — Fondation commerciale (base de données)

- **Contenu** : §3.2, §3.3 (sauf synchro), §4.1–4.5, §5, RPC phase 1 (§6), RLS §7, reprise des paiements existants, régénération de `src/types/database.ts`.
- **Fichiers** : `supabase/migrations/2026120x_*_fondation_commerciale.sql` (+ `_permissions`, `_couts`), `supabase/tests/ventes.test.sql`, `paiements.test.sql`, `depenses.test.sql`, `couts.test.sql`, `permissions.test.sql`, extension de `concurrence.sh`.
- **Dépend de** : rien pour le développement ; **accès production** pour l'application réelle.
- **Tests** : vente comptoir ; vente sans cliente ; déduction stock ; refus si stock réservé par une commande en ligne ; double appel même clé = 1 vente/1 mouvement ; 2 ventes concurrentes sur la dernière unité = 1 acceptée ; paiement partiel puis solde ; trop-perçu refusé ; dépense + annulation ; CMP (1 000 × 1 500 → 1 500 FCFA ; +500 à 1 800 → 1 600) ; coût figé inchangé après nouvelle réception ; annulation et retour ; `anon` et `ventes` sans accès aux coûts/dépenses ; anciennes RPC (`enregistrer_paiement`, `expedier_commande`, `receptionner`) toujours conformes à leurs tests.
- **Validation** : tous les tests SQL existants + nouveaux passent ; aucun test supprimé ; scénarios audit 1, 2, 5 vérifiés en SQL avec chiffres attendus.

### Phase 2 — Vente au comptoir (interface)

- **Contenu** : écran Vendre, ventes du jour, détail, reçu (texte, WhatsApp, impression), annulation, retour, cliente facultative, remise plafonnée, confirmation en clair ; barre du bas admin (Accueil · Vendre · Stock · Rendez-vous · Plus).
- **Dépend de** : Phase 1.
- **Tests** : Vitest (calcul du panier caisse, formatage reçu, validation), routes, Playwright E2E sur base locale (vente rapide sans cliente, vente avec cliente, stock affiché décrémenté).
- **Validation** : une vente de 3 produits en ≤ 6 touches ; 390 px sans débordement, cibles ≥ 44 px ; double clic sur « Confirmer » = 1 vente.

### Phase 3 — Gestion financière

- **Contenu** : `rapport_financier`, écran Finances (phrases + chiffres + aide ⓘ), dépenses, paramètres (modes, catégories, plafond), rapports jour/semaine/mois/personnalisé, export CSV, accueil admin « ce matin ».
- **Dépend de** : Phases 1–2.
- **Tests** : jeu de données connu → chaque indicateur égal à la valeur calculée à la main ; achats de marchandises absents du résultat ; marge « partielle » quand coût inconnu.
- **Validation** : scénario 5 de l'audit ; aucune confusion CA / encaissé à l'écran (relecture avec vous).

### Phase 4 — Stock et approvisionnement

- **Contenu** : réception enrichie (fournisseur, date, lignes, frais, facture, mode de règlement, total auto), fiches fournisseurs, coût initial, sorties typées, inventaire guidé, historique en langage simple, alertes et « À recommander ».
- **Dépend de** : Phase 1 (CMP).
- **Tests** : 1 000 × 1 500 = 1 500 000 FCFA, stock 1 000 ; frais 50 000 répartis ; sorties typées dans l'historique ; verrou 5 min respecté.
- **Validation** : scénario 1 de l'audit.

### Phase 5 — Hors ligne

- **Contenu** : §9 complet + écran « Opérations en attente » + indicateur de synchro + nouvelle mise à jour PWA.
- **Dépend de** : Phases 1–4 (RPC idempotentes).
- **Tests** : Vitest (file, reprise, statuts, conflit) ; Playwright `context.setOffline` : vente hors ligne → fermeture → réouverture → toujours en attente → réseau → **1 seule** vente serveur, stock −2 ; conflit 5/3 ; session expirée.
- **Validation** : scénario 3 de l'audit dans Chromium, puis sur un Android et un iPhone réels (par vous).

### Phase 6 — Rendez-vous et prestations

- **Contenu** : « Terminer et encaisser » (vente canal salon, ligne prestation, produits consommés `usage_prestation`), recette dans Finances, colonne `intervenante_id` prévue mais masquée.
- **Dépend de** : Phases 1–3.
- **Tests** : rendez-vous terminé → recette + mouvement ; pas de double recette ; anti-chevauchement inchangé.
- **Validation** : scénario 4 de l'audit.

### Phase 7 — Marketing

- **Contenu** : campagnes (titre, message, image, dates, audience, destination), consentement au bon moment, désinscription, Edge Function d'envoi Web Push (VAPID, clé privée **côté serveur**), statut d'envoi réel, listes WhatsApp préparées (envoi manuel assumé).
- **Dépend de** : accès Supabase (Edge Functions + secrets), Phase 8 partielle.
- **Tests** : abonnement, envoi, réception (Android Chrome, iPhone installé iOS ≥ 16.4), désabonnement ; statut « envoyée » seulement sur réponse 201 du service push.
- **Validation** : scénario 7 de l'audit sur appareils réels.

### Phase 8 — UX, sécurité, finalisation

- **Contenu** : premier lancement guidé, aides ⓘ, états vides utiles, erreurs avec solution, menthe/sauge → ivoire/or, cibles 44 px, découpage du code (carte et Supabase hors du chargement initial), Lighthouse mobile, revue RLS en production, sauvegarde/export, Vercel vérifié, Playwright sur les 7 scénarios.
- **Validation** : 7 scénarios E2E verts ; aucune table interne lisible en `anon` en production ; `index` initial réduit (objectif < 150 Ko gzip, mesuré).

---

## 12. Risques techniques

| Risque                                                                                    | Parade                                                                                                         |
| ----------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| Appliquer des migrations en production sans y avoir accès pour vérifier                   | Ne rien appliquer sans accès ; fournir les fichiers SQL + procédure + script de vérification à lancer par vous |
| Élargir des CHECK casse l'interface (Zod strict, ex. `statut_paiement`)                   | Mettre à jour les schémas Zod dans la même phase ; tests de routes                                             |
| Modifier `enregistrer_paiement`/`expedier_commande`/`receptionner`                        | Signatures inchangées ; tests SQL existants relancés                                                           |
| Coûts inconnus pour le stock actuel → marges fausses                                      | Marge marquée partielle + écran « coûts manquants »                                                            |
| Conflits de synchro et heure d'appareil fausse                                            | Envoi séquentiel, bornes de date, statut « refusée » explicite                                                 |
| Données financières sur un téléphone perdu                                                | Cache finances seulement pour owner, effacement à la déconnexion, code PIN (phase 8)                           |
| iOS : push limité aux PWA installées, stockage purgé si l'app n'est pas ouverte longtemps | Message clair, synchro dès l'ouverture, ne pas garder des opérations des semaines                              |
| Poids du code en réseau mobile                                                            | Mesure avant/après chaque phase                                                                                |
| Rechargement automatique actuel pendant une saisie                                        | Corrigé dès la phase 2 (petit correctif isolé), refondu en phase 5                                             |

---

## 13. Décisions nécessaires

1. **Accès production** (bloquant pour _appliquer_ la phase 1, pas pour la développer) — au choix :
   a. autoriser l'hôte `jsaggenlgszbosgjymmz.supabase.co` (et `api.supabase.com`) dans le réseau de l'environnement et relier le connecteur Supabase au compte propriétaire ; ou
   b. je fournis les migrations, et vous les appliquez via le tableau de bord Supabase (éditeur SQL) ou la CLI, puis je vérifie avec un script en lecture.
2. **Compte de test propriétaire** (e-mail + mot de passe dédiés, pas votre compte réel) pour les tests E2E.
3. **Date de prise en compte d'une commande en ligne dans le chiffre d'affaires** : à la _confirmation_ (comme le tableau de bord actuel) ou à l'_expédition_ (quand le stock sort et que le coût est figé — **recommandé** pour une marge juste).
4. **Plafond de remise** sans permission spéciale (proposition : 20 %).
5. **Annulation d'une vente** : libre le jour même, ensuite réservée à la propriétaire (proposé).
6. **Dépendances** : ajout de `idb` et du persisteur TanStack Query (phase 5) et éventuellement `vite-plugin-pwa` (phase 5) — d'accord ?
7. **Silkening Mist publié** : le laisser tel quel (catalogue libre) ou le dépublier ? Je ne touche à rien sans votre réponse.
8. **Reçu** : texte WhatsApp + page imprimable suffisent-ils (pas d'imprimante ticket) ?
9. **Document** : j'ajoute `AUDIT_GLORIOUS_DESTINY.md` et ce plan dans `docs/` au début de la phase 1 ?
10. **Vercel** : j'envoie `vercel.json` avec la phase 1 (ou avant, seul) ?
