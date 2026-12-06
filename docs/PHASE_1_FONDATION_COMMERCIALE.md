# Phase 1 — Fondation commerciale (base de données)

État : **développée et testée sur PostgreSQL local uniquement.** Rien n'a été appliqué en production.
Référence : `docs/PLAN_DEVELOPPEMENT_GLORIOUS_DESTINY.md` (plan validé) et `docs/AUDIT_GLORIOUS_DESTINY.md`.

La phase 1 pose le socle des ventes en boutique, des paiements (y compris partiels), des retours,
des coûts d'achat et des dépenses. Elle ne contient **aucun écran nouveau** : les écrans de caisse,
de dépenses et de finances relèvent des phases suivantes.

## 1. Migrations

| Fichier                                        | Contenu                                                                                                                                                                                                                                                                          |
| ---------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `20261206100000_permissions.sql`               | `private.peut(permission)` ; masquage des coûts dans `analyse_produits()` et `tableau_de_bord()`                                                                                                                                                                                 |
| `20261206100100_referentiels_commerce.sql`     | tables `modes_paiement`, `categories_depenses` ; plafond de remise ; contraintes élargies (paiement partiel, nouveaux types de mouvements) ; `regler_remise_max()`                                                                                                               |
| `20261206100200_couts.sql`                     | coût moyen pondéré (`couts_variantes`, `couts_historique`, `mouvements_couts`, `commande_lignes_couts`) ; frais annexes de réception ; `definir_cout()` ; `receptionner()` enrichie ; `valoriser_reception()`, `lister_receptions()` ; coûts des réceptions fermés au rôle stock |
| `20261206100300_ventes_paiements_depenses.sql` | `ventes`, `vente_lignes`, `vente_lignes_couts`, `vente_retours`, `vente_retour_lignes`, `paiements`, `depenses` ; RPC de vente, retour, annulation, paiement, dépense, reçu ; `commande_retours` (retours de commandes datés)                                                    |

Toutes sont **additives** : aucune table, colonne ou donnée existante n'est supprimée ; les contraintes
modifiées sont seulement élargies (toute valeur valide avant l'est encore). Les commandes déjà payées
sont recopiées dans `paiements` (`origine = 'reprise'`), sans modifier les commandes.

## 2. Permissions

`private.peut(permission)` s'ajoute aux 5 rôles existants (inchangés ; les anciennes RPC gardent `a_role()`).

| Permission                                                                                                          | owner | admin | ventes | stock | logistique |
| ------------------------------------------------------------------------------------------------------------------- | :---: | :---: | :----: | :---: | :--------: |
| `ventes.enregistrer`, `ventes.voir`, `clientes.creer`                                                               |   ✔   |   ✔   |   ✔    |       |            |
| `paiements.enregistrer`                                                                                             |   ✔   |   ✔   |   ✔    |       |     ✔      |
| `stock.sortir`, `approvisionnements.enregistrer`                                                                    |   ✔   |   ✔   |        |   ✔   |            |
| `couts.voir`, `couts.modifier`, `finances.voir`, `depenses.enregistrer`, `ventes.remise_libre`, `paiements.annuler` |   ✔   |   ✔   |        |       |            |
| `ventes.annuler_tardive`, `parametres.remise`                                                                       |   ✔   |       |        |       |            |

**Coûts masqués** : `produits` et `variantes` sont lisibles publiquement, donc les coûts vivent dans des
tables séparées, lisibles avec `couts.voir` seulement. `analyse_produits()` renvoie `cout_unitaire_fcfa = null`
et `tableau_de_bord()` renvoie `stock.valeur_fcfa = null` aux rôles sans `couts.voir` (les fonctions
d'origine sont conservées intactes dans `private`).

**Coûts d'achat des réceptions** : réservés à la propriétaire et à l'administration, **sans exception** pour le rôle
stock. Le rôle stock réceptionne, lit les quantités et les mouvements, déclare pertes et inventaires, mais :

- `receptionner()` refuse (`ACCES_REFUSE`) tout coût unitaire, frais annexes ou mode de paiement venant d'un compte
  sans `couts.modifier` ; la réception sans coût passe et se marque « à valoriser » ;
- les colonnes de coût (`receptions.total_fcfa`, `frais_annexes_fcfa`, `mode_paiement`, `valorisee_par`,
  `cle_valorisation` ; `reception_lignes.cout_unitaire_fcfa`, `part_frais_fcfa`, `cout_revient_unitaire_fcfa`) ne sont
  plus lisibles par l'API (droits par colonne : tous les comptes partagent le rôle `authenticated`, la RLS ne peut pas
  masquer une colonne) ;
- `lister_receptions()` (stock, admin, propriétaire) renvoie l'historique ; les coûts n'y figurent qu'avec `couts.voir` ;
- `valoriser_reception()` (`couts.modifier`) saisit après coup les coûts d'une réception faite par le rôle stock :
  un coût par article, frais répartis, coût moyen mis à jour pour les unités encore en stock ; une seule fois par
  réception ; idempotente.

L'écran de saisie des coûts après réception est prévu en phase 2 ; d'ici là, la propriétaire ou l'administration
saisissent les coûts directement dans le formulaire de réception (le champ est masqué aux autres rôles).

**Données financières** : dépenses lisibles avec `finances.voir` (propriétaire, administration) ; ventes et
encaissements de la boutique avec `ventes.voir` ; la logistique ne lit que les paiements des commandes en ligne.

## 3. Règles de calcul

Montants en FCFA entiers ; aucun calcul financier côté navigateur.

- **Ligne** : `total_ligne = prix_unitaire × quantité`. Prix par défaut : prix du catalogue (prix promotionnel compris).
- **Remise globale** répartie sur les lignes au prorata, méthode du plus fort reste : la somme répartie est exactement la remise.
  `net_ligne = total_ligne − remise_repartie`. `total = sous_total − remise`.
- **Plafond de remise** (prix baissé et remise globale cumulés, par rapport au prix catalogue) : 20 % par défaut,
  réglable par la propriétaire (`regler_remise_max`). Au-delà, permission `ventes.remise_libre`.
- **Montant dû** = `total − montant_retourne` (0 si la vente est annulée).
- **Encaissé net** = encaissements valides − remboursements valides. Invariant contrôlé par la base :
  `0 ≤ encaissé ≤ dû`. Un paiement qui dépasserait le dû est refusé.
- **Statut de paiement** : `non_paye` (0), `partiel` (0 < encaissé < dû), `paye` (encaissé = dû), `rembourse` (tout rendu).
- **Cliente** : facultative pour une vente soldée (au comptant, un ou plusieurs modes). Une vente **non soldée**
  (à crédit ou partielle) exige seulement un nom libre (`nom_client`), sans fiche ni téléphone : c'est ce qui permet
  de retrouver qui doit le reste.
- **Retour** : valeur exacte d'un retour de `q` unités quand `r` sont déjà retournées sur une ligne de `n` :
  `arrondi(net × (r+q)/n) − arrondi(net × r/n)` ; la somme des retours d'une ligne vaut exactement son net.
  Si l'encaissé dépasse le nouveau dû, le surplus est **remboursé automatiquement** (mode obligatoire).
  L'article retourné est remis en stock (`retour`, au coût auquel il était sorti) ou déclaré non revendable (aucun mouvement).
- **Annulation** : remet tout le stock, rembourse tout l'encaissé. Libre le jour même (jour calendaire dans le fuseau du
  salon, paramètre `fuseau_salon`, aujourd'hui `Africa/Douala` par défaut) ;
  ensuite, propriétaire seule (`ventes.annuler_tardive`). Motif obligatoire.
- **Coût moyen pondéré** à chaque entrée : `(stock_avant × CMP + q × coût) / (stock_avant + q)`.
  Stock existant sans coût connu → le coût de l'entrée devient le CMP, marqué **estimé**.
  Correction manuelle (`definir_cout`) : motif obligatoire, historisée.
- **Frais annexes de réception** (transport, douane…) répartis au prorata de la valeur des lignes (plus fort reste) ;
  `coût de revient = coût + part de frais / quantité`. Exige le coût de chaque ligne.
- **Coût figé** à chaque sortie de stock (déclencheur sur `mouvements_stock`) : vente boutique → `vente_lignes_couts` ;
  commande en ligne → `commande_lignes_couts` **à l'expédition** (date où elle entre dans le chiffre d'affaires).
  Un changement ultérieur du CMP ne modifie jamais une marge passée.
- **Réception sans coût puis ventes avant valorisation** : les unités reçues sans coût sont mises de côté
  (`couts_variantes.quantite_sans_cout`, `reception_lignes.quantite_sans_cout`), **hors** coût moyen, et sorties **en
  dernier**. Une vente qui y puise est tracée (`mouvements_sans_cout`) : son coût figé est le coût moyen du moment,
  marqué `estime` (marge estimée, jamais présentée comme connue). Sans aucun coût connu, la vente n'a pas de ligne
  de coût (coût inconnu, jamais 0). À la valorisation, seules les unités encore en stock entrent dans la moyenne ;
  les ventes passées ne sont pas réécrites et `vendues_avant_valorisation` indique combien d'unités étaient déjà
  sorties (écart = ces unités × (coût réel − coût figé), à afficher par la page finances).
- **Dépenses** : hors achats de marchandises (ceux-ci passent par les réceptions et deviennent un coût à la vente).

### Indicateurs financiers par période

Le chiffre d'affaires et l'argent ne tombent pas à la même date (vente de novembre payée en partie en novembre,
soldée en décembre ; commande payée avant son expédition). **Aucune égalité « CA − encaissé = reste dû » n'est
imposée sur une période.** Quatre indicateurs distincts, chacun daté par son propre événement :

| Indicateur                       | Définition                                                                                                                                                                                                                                                     |
| -------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Chiffre d'affaires de la période | ventes boutique datées de la période (`date_vente`) + commandes en ligne **expédiées** dans la période (`livraisons.expediee_at`) − retours et annulations de ventes à **leur** date (`vente_retours`) − retours de commandes à leur date (`commande_retours`) |
| Encaissements de la période      | paiements valides « encaissement » reçus dans la période (`recu_at`)                                                                                                                                                                                           |
| Remboursements de la période     | paiements valides « remboursement » effectués dans la période (`recu_at`)                                                                                                                                                                                      |
| Créances à une date              | pour chaque vente ou commande : CA reconnu avant la date − (encaissé − remboursé) avant la date ; somme des soldes positifs. Les soldes négatifs sont des **avances clientes** (payé avant expédition, trop-perçu non encore rendu).                           |

- Un paiement annulé (erreur de saisie) ne compte jamais ; une période close n'est jamais réécrite (retours et
  annulations comptent à leur date, pas à celle de la vente).
- Une commande en ligne ne s'annule qu'avant expédition : elle n'entre jamais dans le CA ; l'argent reçu est une avance
  jusqu'à son remboursement (`ajouter_paiement`, sens `remboursement`).
- Retour d'une commande livrée : `retourner_commande` (ancienne RPC, inchangée) n'impose pas de remboursement ; le
  montant retourné sort du CA à sa date, et ce qui a été payé reste une avance jusqu'au remboursement enregistré.
- Seule identité vraie sur toute période :
  `(créances − avances)(fin) − (créances − avances)(début) = CA − encaissements + remboursements`.
  En cumul depuis l'origine, sans avance en cours, elle se réduit à « CA − encaissé net = reste dû ».

Exemple testé (`rapprochement_financier.test.sql`, prix 10 000) : P1 = il y a 25 à 10 jours, P2 = depuis 10 jours.

| Indicateur         | P1     | P2      |
| ------------------ | ------ | ------- |
| Chiffre d'affaires | 80 000 | −20 000 |
| Encaissements      | 65 000 | 35 000  |
| Remboursements     | 0      | 40 000  |
| Créances (fin)     | 35 000 | 0       |
| Avances (fin)      | 20 000 | 0       |

(P1 : 80 000 − 65 000 = 15 000, mais 35 000 de créances et 20 000 d'avances : 35 000 − 20 000 − 0 = 15 000.)

## 4. Stock

Aucun stock n'est modifié directement : tout passe par `private.appliquer_mouvement_stock` (verrou de ligne, idempotence).
Nouveaux types : `vente_comptoir`, `usage_prestation`, `don`, `endommage` (sortie physique, réserve inchangée ;
motif obligatoire pour `don`, `endommage`, `usage_prestation`). La contrainte `reserve ≤ physique` garantit qu'une
vente en boutique ne prend **jamais** une unité réservée par une commande en ligne (testé en concurrence).

## 5. RPC

Toutes : `security definer`, `search_path = ''`, refus `anon`, validation complète avant toute écriture.
Toute écriture porte une clé d'idempotence : rejouée avec la même clé, elle renvoie le même résultat sans rien refaire ;
une clé déjà utilisée pour une **autre** opération est refusée (`CONFLIT_IDEMPOTENCE`). Exceptions, sans clé :
`enregistrer_paiement` (ancienne signature conservée ; un second appel est refusé car la commande est déjà payée) et
`regler_remise_max` (fixe une valeur : la rejouer ne change rien).

| RPC                                                              | Permission                                              | Entrée                                                                                                                                                                                                                                                                                                         |
| ---------------------------------------------------------------- | ------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `enregistrer_vente(jsonb)`                                       | `ventes.enregistrer`                                    | `cle_idempotence`, `lignes[{variante_id \| service_id, quantite, prix_unitaire_fcfa?}]`, `remise_fcfa?`, `paiements[{mode, montant_fcfa, reference?}]`, `cliente_id? \| nouvelle_cliente{nom, telephone} \| nom_client?`, `date_vente?` (heure de l'appareil, −30 j à +10 min), `canal?`, `note?`, `appareil?` |
| `retourner_vente(jsonb)`                                         | `ventes.enregistrer` (+ règle du jour)                  | `vente_id`, `motif`, `cle_idempotence`, `mode_remboursement?`, `lignes[{ligne_id, quantite, remis_en_stock?}]`                                                                                                                                                                                                 |
| `annuler_vente(id, motif, cle, mode_remboursement?)`             | même jour : `ventes.enregistrer` ; après : propriétaire |                                                                                                                                                                                                                                                                                                                |
| `ajouter_paiement(jsonb)`                                        | `paiements.enregistrer`                                 | `vente_id \| commande_id`, `mode`, `montant_fcfa`, `reference?`, `sens?`, `recu_at?`, `cle_idempotence`                                                                                                                                                                                                        |
| `annuler_paiement(id, motif, cle)`                               | `paiements.annuler`                                     |                                                                                                                                                                                                                                                                                                                |
| `enregistrer_paiement(...)` (ancienne)                           | inchangée (`ventes`, `logistique`)                      | même signature ; trace aussi dans `paiements` ; accepte en plus tout mode actif                                                                                                                                                                                                                                |
| `receptionner(jsonb)` (ancienne)                                 | inchangée ; coûts, frais et mode : `couts.modifier`     | même format ; accepte en plus `frais_annexes_fcfa`, `mode_paiement`, `note`                                                                                                                                                                                                                                    |
| `valoriser_reception(jsonb)`                                     | `couts.modifier`                                        | `reception_id`, `cle_idempotence`, `lignes[{variante_id, cout_unitaire_fcfa}]` (une par article), `frais_annexes_fcfa?`, `mode_paiement?`                                                                                                                                                                      |
| `lister_receptions(limite?)`                                     | stock, admin, propriétaire                              | coûts renvoyés seulement avec `couts.voir` ; `a_valoriser`                                                                                                                                                                                                                                                     |
| `definir_cout(variante, coût, motif, cle)`                       | `couts.modifier`                                        |                                                                                                                                                                                                                                                                                                                |
| `enregistrer_depense(jsonb)` / `annuler_depense(id, motif, cle)` | `depenses.enregistrer`                                  | `categorie`, `montant_fcfa`, `mode`, `description`, `date_depense?`, `justificatif_chemin?`, `cle_idempotence`                                                                                                                                                                                                 |
| `obtenir_vente(id)` / `recu_vente(id)`                           | `ventes.voir`                                           | détail sans coût ; reçu texte prêt pour WhatsApp                                                                                                                                                                                                                                                               |
| `regler_remise_max(pourcent)`                                    | `parametres.remise`                                     |                                                                                                                                                                                                                                                                                                                |

Erreurs : préfixes existants + `VENTE_INTROUVABLE`, `PAIEMENT_INTROUVABLE`, `DEPENSE_INTROUVABLE`, `RECEPTION_INTROUVABLE`, `CONFLIT_IDEMPOTENCE` (reconnus par
`src/lib/errors/versErreurApp.ts`). Aucune écriture directe dans les nouvelles tables (RLS + droits retirés).
Historique immuable : pas de suppression ; un paiement ou une dépense ne peut que passer à « annulé ».

## 6. Front (compatibilité uniquement)

- `src/domain/statuts.ts`, `src/domain/libelles.ts` : statut `partiel`, nouveaux modes de paiement, nouveaux types de mouvement.
- `src/services/commandes.service.ts` : le schéma zod accepte `partiel` (sinon une commande partiellement payée ne s'afficherait plus).
- `src/services/stock.service.ts`, `src/features/stock-admin/libelles.ts`, `src/pages/admin/PageAdminStock.tsx` : libellés
  des nouveaux mouvements (sinon le journal du stock planterait sur une vente en boutique) ; filtre « Vente boutique ».
- `src/pages/admin/PageAdminCommande.tsx` : panneau « Paiement partiel ».
- `src/lib/errors/versErreurApp.ts` : nouveaux préfixes.
- `src/services/stock.service.ts` : l'historique des réceptions passe par `lister_receptions()` (les colonnes de coût
  ne sont plus lisibles directement) ; `src/features/stock-admin/ModalesStock.tsx` : champ « coût » affiché à la
  propriétaire et à l'administration seulement (`voitCouts`, `src/domain/roles.ts`).
- `src/types/database.ts` **n'a pas été régénéré** (accès au projet Supabase requis) : seule `lister_receptions` y a été
  ajoutée à la main ; les autres nouvelles RPC n'y figurent pas.
  À régénérer (`supabase gen types`) après application en production, avant la phase 2.

## 7. Tests

- `supabase/tests/fondation_commerciale.test.sql` (nouveau) : réception et rejeu ; frais 40 001 répartis exactement ;
  CMP et CMP estimé ; vente de 5 × 3 000 (stock, coût figé, marge, rejeu) ; vente non payée ; paiement partiel puis solde ;
  trop-perçu refusé ; cliente créée à la volée ; prestation sans stock ; remise répartie ; plafond 20 % (vendeuse bloquée
  au-delà, propriétaire libre) ; coûts masqués à la vendeuse ; refus de permission ; écriture directe refusée ; retour
  partiel avec remboursement ; retour non revendable ; annulation et rejeu ; réserve en ligne protégée ; annulation
  tardive (vendeuse et admin refusées, propriétaire acceptée) ; commande payée en plusieurs fois, coût figé à
  l'expédition ; ancienne `enregistrer_paiement` ; dépenses ; plafond réglé à 30 % ; anonyme refusé ; historique immuable ;
  sorties typées.
- `supabase/tests/valorisation_differee.test.sql` (nouveau) : réception sans coût, ventes avant valorisation, puis
  valorisation — coût inconnu jamais à 0, marge estimée signalée, ventes passées intactes, coût moyen du stock restant
  exact (sans coût antérieur ; avec coût antérieur et unités sans coût vendues ; avec unités connues restantes et perte).
- `supabase/tests/rapprochement_financier.test.sql` (nouveau) : indicateurs par période (CA, encaissements,
  remboursements, créances et avances à une date) sur ventes, commandes en ligne, retours et annulations ; identité de
  rapprochement vérifiée par période ; preuve que « CA − encaissé = reste dû » est faux par période ; paiement annulé.
- `supabase/tests/stock.test.sql` (adapté) : le rôle stock réceptionne sans coût ; coût, frais ou mode refusés ;
  colonnes de coût illisibles ; `lister_receptions` sans coût ; vendeuse refusée ; valorisation par l'administration
  (total, coût moyen pondéré, historique, rejeu, conflit de clé, déjà valorisée, lignes incomplètes, réception inconnue).
- `supabase/tests/tableau_de_bord.test.sql` (adapté) : la valeur du stock est vérifiée masquée pour le rôle ventes et
  exacte pour la propriétaire (même calcul qu'avant).
- `supabase/tests/concurrence.sh` (complété) : deux ventes simultanées de la dernière unité (une seule passe) ;
  vente en boutique et commande en ligne simultanées (jamais les deux).
- `supabase/tests/verification_phase1.test.sql` (nouveau) : vérification ciblée avant validation — ventes sans
  cliente, fuseau du salon, rejeu et conflit de clé pour chaque RPC, remboursement obligatoire et tracé des annulations,
  bilan comptable (CA, encaissé, dû, coût des ventes, marge) après retours, annulation et paiements partiels,
  confidentialité des coûts et finances par rôle. Détail : `docs/PHASE_1_VERIFICATION.md`.
- `scripts/test-rollback.sh` (nouveau) : voir § 8.
- Vitest : `src/domain/libelles.test.ts` (chaque valeur de la base a un libellé), nouveaux préfixes d'erreur.

Commandes : `bash scripts/test-db.sh`, `bash scripts/test-rollback.sh`, `npm run -s check`.

## 8. Retour arrière

`supabase/rollback/*.down.sql`, à appliquer dans l'ordre inverse (100300 → 100200 → 100100 → 100000).

- **Sans donnée de la phase 1** : le schéma redevient strictement identique à celui d'avant (vérifié par
  comparaison `pg_dump`), les anciens tests passent, et les migrations se réappliquent ensuite sans erreur.
- **Avec des ventes réelles** : rien n'est supprimé. Les tables (ventes, paiements, dépenses, coûts, référentiels) sont
  déplacées avec leur contenu dans un schéma privé `archive_phase1_<horodatage>` ; les colonnes de réception remplies sont
  renommées (`…_phase1_<horodatage>`) au lieu d'être supprimées. Le retour des contraintes (100100) **refuse** de
  s'exécuter tant que des mouvements de vente en boutique ou des commandes partiellement payées existent : les contraintes
  élargies restent alors en place, ce qui est sans effet sur l'ancienne application. Le test vérifie aussi, par empreinte,
  que les données d'avant la phase 1 (commandes, stock, réceptions, clientes, catalogue, journal) sont inchangées.

## 9. Procédure d'application en production (non faite — autorisation requise)

1. Sauvegarde de la base (Supabase : sauvegarde à la demande ou `pg_dump`).
2. Appliquer les 4 migrations dans l'ordre (`supabase db push` ou SQL editor), dans une transaction chacune.
3. Contrôles : `select count(*) from public.paiements where origine = 'reprise'` = nombre de commandes payées ;
   advisors sécurité Supabase sans nouvelle alerte ; appel de `tableau_de_bord` par un compte ventes (valeur masquée).
4. Créer le compte propriétaire de test dédié (profil `owner`) et rejouer le scénario 2 (vente 5 × 3 000) puis l'annuler.
5. Régénérer `src/types/database.ts`.
6. Déployer le front **après** la migration : l'historique des réceptions appelle `lister_receptions()` (absente
   avant la migration) ; le reste du front est compatible avant et après.

## 10. Points ouverts

- Pas d'accès au projet Supabase depuis cet environnement (proxy) : production non touchée, types non régénérés.
- Compte propriétaire de test à créer en production (décision 2).
- Silkening Mist : conservé, publication inchangée (décision 7).
- Hébergement Vercel : traité séparément (décision 10).
- Fuseau horaire : `Africa/Douala` conservé (décision du 6 décembre 2026, configuration actuelle du salon).
- Nom libre obligatoire pour une vente non soldée, sans fiche cliente obligatoire : conservé (même décision).
- Écran de valorisation des réceptions (saisie des coûts après coup par la propriétaire) : phase 2 ; la RPC existe.
- Retours de commandes antérieurs à la migration : non repris dans `commande_retours` (lisibles dans `commande_historique`).
