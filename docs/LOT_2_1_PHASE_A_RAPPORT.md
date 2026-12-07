# Lot 2.1 — Inventaire d'ouverture · Rapport de phase A (audit et préparation)

**Projet :** Glorious Destiny · 6 décembre 2026 · branche locale `lot-2-1-inventaire-ouverture` (depuis `6226cac`)

**En bref :** l'écran et la base sont prêts **en local uniquement**. Tous les tests passent. Rien n'a été écrit en production, aucune migration appliquée, aucun stock modifié ; aucun commit, push, fusion ni déploiement. Le stock de production reste à 1 000 unités provisoires tant que vous n'avez pas donné votre accord.

## 1. Fichiers créés et modifiés

**Créés**

| Fichier                                                                  | Rôle                                                                                      |
| ------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------- |
| `supabase/migrations/20261208090000_lot_2_1_inventaire_ouverture.sql`    | 3 tables de séance + 5 fonctions (lire, démarrer, saisir, clôturer, rouvrir)              |
| `supabase/rollback/20261208090000_lot_2_1_inventaire_ouverture.down.sql` | Retour arrière sans perte (archive les tables de séance si elles contiennent des données) |
| `supabase/tests/inventaire_ouverture.test.sql`                           | Tests SQL du lot (droits, remise à zéro, saisies, coûts, commandes, clôture, historique)  |
| `src/services/inventaireOuverture.service.ts`                            | Appels aux 5 fonctions, réponses validées (Zod)                                           |
| `src/domain/inventaireOuverture.ts` + `.test.ts`                         | Lecture de la quantité et du coût, contrôle d'une ligne, progression                      |
| `src/features/stock-admin/inventaireOuverture.ts`                        | Lecture et écritures (relecture du stock et du catalogue après chaque écriture)           |
| `src/pages/admin/PageAdminInventaireOuverture.tsx` + `.test.tsx`         | L'écran et ses tests                                                                      |
| `LOT_2_1_PHASE_A_RAPPORT.md`                                             | Ce rapport                                                                                |

**Modifiés**

- `src/app/router/routes.tsx` : route `/admin/stock/ouverture`, propriétaire et administration seulement.
- `src/pages/admin/PageAdminStock.tsx` : bouton « Inventaire d'ouverture » en haut de l'écran Stock, visible seulement pour la propriétaire et l'administration.
- `src/lib/errors/ErreurApp.ts`, `versErreurApp.ts` : messages en français pour les refus du lot.
- `src/types/database.ts` : signatures des 5 fonctions (à régénérer depuis la production après application).
- `supabase/tests/concurrence.sh` : deux courses ajoutées (commande contre démarrage ; deux démarrages simultanés).
- `scripts/test-rollback.sh` : couverture du lot 2.1.
- `docs/MIGRATIONS_PRODUCTION.md` : lot 2.1 « en attente » et procédure de séance.

## 2. Fonctionnement de l'écran

Accès : **Stock → Inventaire d'ouverture**. Conçu d'abord pour le téléphone, utilisable sur ordinateur.

1. **Avant de commencer**
   - Explication en 3 points et nombre d'unités provisoires concernées.
   - Trois vérifications : commandes à traiter, unités réservées, stock rangé hors de l'emplacement principal.
   - S'il reste un point à régler, le bouton « Démarrer l'inventaire » est désactivé.
   - Une fenêtre de confirmation (« Annuler » / « Remettre à zéro et commencer ») rappelle le motif enregistré.
2. **Pendant la séance**
   - Progression « x/24 » avec une barre.
   - Filtres « À inventorier / Inventoriés / Tous » et recherche par produit, format ou SKU.
   - Une carte par article :
     - produit, format, SKU, badge « À inventorier » ou « Inventorié » ;
     - **ancien stock provisoire barré, avec la mention « non fiable »** ;
     - quantité comptée et coût d'achat (« Coût inconnu » s'il manque) ;
     - champs « Quantité comptée » (jamais pré-remplie avec le stock provisoire) et « Coût d'achat unitaire » (facultatif) ;
     - bouton « Enregistrer ».
   - Une ligne comptée affiche son auteur et l'heure du comptage, avec « Modifier » ↔ « Annuler » au même endroit.
   - Chaque saisie est enregistrée tout de suite : on peut s'arrêter et reprendre plus tard.
3. **Clôture**
   - « Clôturer » reste impossible tant qu'un article n'est pas compté.
   - Une fois l'inventaire clôturé, « Rouvrir pour corriger » apparaît au même endroit.

Vérifié à 390 px et 1440 px, sans débordement horizontal. Un compte « stock » est refusé sur cet écran et ne voit pas le bouton.

## 3. Méthode de mise à zéro

Tout se passe dans **une seule transaction**, au clic « Démarrer » :

1. Verrou de séance, pour qu'un double démarrage ne crée qu'une seule séance ; puis verrou de **toutes** les lignes de stock.
2. Refus s'il existe des commandes nouvelles ou confirmées, des réservations ou du stock hors de l'emplacement principal.
3. Pour chaque article qui a du stock :
   - si son verrou de 5 minutes est expiré (c'est le cas des 24 en production) : `deverrouiller_stock`, motif « Inventaire d'ouverture : remise à zéro du stock provisoire », journalisé ;
   - puis `corriger_inventaire(…, 0, 'Remise à zéro du stock provisoire avant inventaire physique réel', 'inv-ouverture-zero:<article>')` ;
   - puis contrôle que le stock vaut bien 0, sinon tout est annulé.
4. Le stock provisoire de chaque article est conservé dans la séance (affiché « non fiable »).
5. **Aucun ancien mouvement n'est modifié ni supprimé.** Le test vérifie l'empreinte de l'historique avant et après.

Chaque saisie passe aussi par `corriger_inventaire` (motif « Inventaire d'ouverture : quantité réellement comptée »), avec une clé d'idempotence. Un double clic ou un renvoi réseau ne crée qu'un mouvement.

## 4. Protection des commandes (site public et WhatsApp)

- Le démarrage est refusé tant qu'une commande est à traiter ou qu'une unité est réservée.
- Une commande passée **pendant** le démarrage attend la fin du verrou, puis voit un stock à 0 : elle est refusée. Jamais les deux à la fois (test de concurrence).
- Un article non compté vaut 0 : il s'affiche **« Épuisé »** et toute commande est refusée (`STOCK_INSUFFISANT`). Aucun stock artificiel.
- Un article compté redevient commandable aussitôt. La commande WhatsApp a été testée sur un article compté.
- Une saisie inférieure aux unités déjà réservées est refusée. La cohérence physique / réservé / disponible est vérifiée (8 / 3 / 5).
- Le parcours commercial, les prix, les commandes, les paiements, les prestations et les comptes ne changent pas.

## 5. Coûts inconnus

- Champ vide = **aucun coût enregistré**. L'article reste « Coût inconnu » ; l'écran indique combien d'articles comptés n'ont pas de coût (« marge non calculée »).
- Le prix de vente n'est jamais utilisé comme coût.
- Un coût saisi passe par `definir_cout` : motif « coût d'achat réel », ou « coût d'achat corrigé » s'il remplace un coût existant.
- Une saisie sans coût n'efface pas un coût déjà connu. Ressaisir le même coût ne crée pas de nouvel historique.

## 6. Tests réellement exécutés

| Commande                                                                                             | Résultat                                                                                                                                                                                                               |
| ---------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run -s check` (types, lint, format, 26 fichiers / 135 tests, compilation, recherche de secrets) | **Passé**                                                                                                                                                                                                              |
| `bash scripts/test-db.sh` (toutes les suites SQL + concurrence)                                      | **Passé**, dont « TESTS INVENTAIRE D'OUVERTURE (LOT 2.1) PASSÉS » et « TEST CONCURRENCE INVENTAIRE D'OUVERTURE PASSÉ »                                                                                                 |
| `bash scripts/test-rollback.sh`                                                                      | **Passé** : schéma identique sans le lot 2.1 ; réapplication identique ; retour arrière **avec une séance réelle** sans perte (mouvements, stock et coûts inchangés, séance archivée) ; réapplication possible ensuite |
| Vérification visuelle Playwright, Supabase simulé, 390 et 1440 px                                    | 9 scénarios × 2 largeurs, aucun débordement                                                                                                                                                                            |

**Ce que couvrent les tests SQL :**

- droits :
  - visiteur : permission refusée ;
  - rôles stock, ventes et logistique : accès refusé ;
  - écriture directe dans les tables refusée ;
- remise à zéro, rejeu du démarrage ;
- saisies :
  - avec coût, sans coût, à zéro ;
  - double clic ;
  - inventaire partiel puis reprise ;
  - correction de quantité et de coût ;
- refus :
  - conflit de clé ;
  - quantité ou coût négatif ;
  - quantité en texte ;
- commande refusée sur un article non compté, acceptée après comptage ;
- clôture :
  - refusée si incomplète ;
  - réouverture ;
  - saisie refusée après clôture ;
- prix et historique intacts ; suppression ou modification des saisies refusée (`HISTORIQUE_IMMUABLE`).

**Corrigé pendant la vérification visuelle :** un double clic très rapide sur « Remettre à zéro et commencer » envoyait deux appels. Ils portaient la même clé, donc sans effet en base, mais l'écran bloque désormais le second.

**Non vérifié :**

- aucun test contre la production (interdit en phase A) ;
- l'écran n'a pas été essayé avec un vrai compte connecté, seulement avec Supabase simulé.

## 7. Risques restants

1. **Boutique « Épuisé » pendant la séance.** Entre le démarrage et le comptage, tout article non compté est invisible à la vente, sur le site comme sur WhatsApp. Plus la séance est courte, plus l'effet est faible.
2. **Notifications.** Le démarrage peut produire jusqu'à 24 notifications « épuisé », puis autant de « retour en stock » au fil des saisies (au plus une par article et par jour).
3. **Écran Stock habituel.** Pendant la séance, un compte « stock » ou l'écran Stock peut encore modifier un article non compté. Le mouvement est tracé, mais la ligne reste « à inventorier » jusqu'à sa saisie ici, qui fait foi.
4. **Ventes en boutique** d'articles non comptés : impossibles pendant la séance (stock à 0).
5. **Le retour arrière ne restaure pas les 1 000 unités provisoires**, volontairement : ce serait réinventer un stock.
6. **La clôture exige les 24 articles comptés** : un article introuvable doit être saisi à 0.
7. Types TypeScript complétés à la main pour les 5 fonctions ; ils seront à régénérer depuis la production après application, comme pour le lot 2.0.

## 8. Décisions qui demandent votre accord

1. **Autoriser la mise en production** : sauvegarde de la production, puis application de la migration seule (nom `lot_2_1_inventaire_ouverture`), contrôles, commit, fusion dans `main` et publication. La migration seule ne change aucun stock.
2. **Choisir le moment de la séance** : c'est vous (ou l'administration) qui cliquerez « Démarrer » devant le stock. Je ne déclencherai pas la remise à zéro moi-même, sauf demande explicite.
3. **Bannière sur le site public** pendant la séance (par exemple « Inventaire en cours, certains articles reviennent dans quelques heures ») : non faite. À ajouter ou non ?
4. **Notifications « épuisé / retour en stock »** pendant la séance : les garder (choix actuel) ou les couper pour cette séance ?
5. **Écran Stock habituel pendant la séance** : le laisser ouvert (choix actuel, tout est tracé) ou le bloquer pour les articles encore à inventorier ?
