# Lot 2.1 — Corrections avant autorisation de production

**Projet :** Glorious Destiny · 7 décembre 2026 · branche locale `lot-2-1-inventaire-ouverture` (depuis `6226cac`)

**En bref :** les quatre décisions sont appliquées, en local uniquement.

- L'écran Stock habituel est protégé, **dans la base** et dans l'écran.
- Les notifications de stock provoquées par l'inventaire sont suspendues.
- Une bannière publique apparaît pendant la séance.
- Les règles de cohérence sont renforcées.

Toutes les vérifications passent. Rien en production : aucune migration, aucun stock modifié ; aucun commit, push, fusion ni déploiement. Aucun paiement en ligne n'est ajouté : les commandes passent toujours par WhatsApp.

## 1. Fichiers modifiés

**Base de données**

- `supabase/migrations/20261208090000_lot_2_1_inventaire_ouverture.sql` (non appliquée) :
  - protection de la séance ;
  - suspension des notifications ;
  - réouverture motivée ;
  - garde « mouvements postérieurs » ;
  - deux nouvelles lectures (bannière, articles bloqués).
- `supabase/rollback/20261208090000_lot_2_1_inventaire_ouverture.down.sql` : retire la protection et rétablit le déclencheur de notifications d'origine.
- `supabase/tests/inventaire_ouverture.test.sql` : nouveaux cas (§ 5).
- `supabase/tests/concurrence.sh` : nouvelle course « saisie contre commande ».

**Interface**

| Fichier                                                                               | Changement                                                               |
| ------------------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| `src/components/feedback/BandeauInventaire.tsx` + test                                | Nouveau : bannière publique                                              |
| `src/features/inventaire/useInventaireEnCours.ts`                                     | Nouveau : lecture de l'indicateur public                                 |
| `src/layouts/LayoutPublic.tsx`, `LayoutApp.tsx`                                       | Bannière ajoutée sous le bandeau « hors ligne »                          |
| `src/pages/admin/PageAdminStock.tsx` + `PageAdminStock.inventaire.test.tsx` (nouveau) | Badge, boutons bloqués, message pendant la séance                        |
| `src/features/stock-admin/FicheArticle.tsx`                                           | Modification de quantité remplacée par le message explicatif             |
| `src/features/stock-admin/ModalesStock.tsx`                                           | Articles non comptés impossibles à choisir en réception                  |
| `src/features/stock-admin/inventaireOuverture.ts`                                     | Lecture des articles bloqués ; la bannière est relue après chaque action |
| `src/pages/admin/PageAdminInventaireOuverture.tsx` + test                             | Réouverture avec motif ; article ayant bougé depuis son comptage         |
| `src/services/inventaireOuverture.service.ts`                                         | Réouverture motivée, indicateur public, articles bloqués                 |
| `src/lib/errors/ErreurApp.ts`, `versErreurApp.ts`                                     | Messages `ARTICLE_EN_INVENTAIRE` et `MOUVEMENTS_POSTERIEURS`             |
| `src/types/database.ts`                                                               | Signatures des fonctions ajoutées                                        |
| `docs/MIGRATIONS_PRODUCTION.md`                                                       | Procédure de séance mise à jour                                          |

## 2. Protections ajoutées

### Côté base (ce qui fait foi)

- **Un seul point de passage contrôlé.**
  - Toutes les quantités de stock changent dans une seule table (`stocks`), par une seule fonction. Je l'ai vérifié dans toutes les migrations.
  - Un nouveau déclencheur sur cette table refuse toute modification d'un article **non compté** pendant une séance active, quel que soit l'écran ou le rôle : écran Stock (ajustement, recomptage, perte), réception, vente en boutique, retour, commande.
  - Seules les fonctions de l'inventaire d'ouverture passent, pendant leurs propres opérations.
- **Messages de refus.**
  - Pour le personnel : « Article en cours d'inventaire. Effectuez les modifications depuis l'écran Inventaire d'ouverture. »
  - Pour une commande du site ou de WhatsApp : même réponse qu'un article épuisé (`STOCK_INSUFFISANT`).
- **Articles déjà comptés :** règles normales (ventes, pertes, réceptions, recomptage tracés).
- **Aucun écrasement d'un mouvement.** Si le stock d'un article compté a bougé physiquement depuis son comptage (vente, perte, réception), une nouvelle saisie d'inventaire est refusée (`MOUVEMENTS_POSTERIEURS`). La correction se fait alors depuis l'écran Stock, où elle est tracée. Une simple réservation ne bloque pas.
- **Réouverture :**
  - motif obligatoire (5 à 300 caractères) ;
  - auteur, date et nombre de réouvertures enregistrés ;
  - journal d'audit ;
  - impossible si la séance n'est pas clôturée ;
  - elle ne remet rien à zéro et ne donne aucun droit nouveau.
- **Inchangé et retesté :**
  - clôture refusée s'il reste un article non compté ;
  - saisie refusée sous les unités réservées ;
  - réservé ≤ physique garanti par la base ;
  - droits directs sur les tables toujours refusés.

### Côté interface

- **Écran Stock :**
  - message en tête : « Inventaire d'ouverture en cours : N article(s)… » ;
  - badge « En cours d'inventaire » sur chaque article non compté ;
  - boutons Réception, Perte et Comptage désactivés pour ces articles.
- **Fiche article :** la modification de quantité est remplacée par « Article en cours d'inventaire. Effectuez les modifications depuis l'écran Inventaire d'ouverture. »
- **Réception :** les articles non comptés sont grisés, avec la mention « en cours d'inventaire ».
- **Écran Inventaire :**
  - un article dont le stock a bougé affiche « Stock actuel : X en rayon (mouvements depuis le comptage). Corrections depuis l'écran Stock. », sans bouton Modifier ;
  - la réouverture passe par une fenêtre avec motif (« Rouvrir » reste désactivé sans motif valide).

Ces blocages d'écran ne servent qu'au confort : la base refuse de toute façon.

## 3. Notifications pendant et après l'inventaire

- **Pendant la séance :**
  - les notifications « épuisé », « stock bas » et « retour en stock » **provoquées par l'inventaire lui-même** (remise à zéro, comptages) ne sont pas créées ;
  - les autres continuent normalement : une perte ou une vente sur un article déjà compté notifie comme d'habitude (testé) ;
  - commandes, rendez-vous et autres notifications de la boutique : inchangés.
- **Aucune notification existante n'est supprimée**, et rien n'est désactivé globalement.
- **Après la clôture :** comportement habituel (testé : « retour en stock » rétabli).
- **Technique :** le déclencheur de notifications existant reçoit une condition ; la fonction de notification elle-même n'est pas modifiée. Le retour arrière rétablit le déclencheur d'origine ; le schéma comparé est identique.

## 4. Bannière publique

- **Texte :** « Inventaire en cours : certains articles peuvent être temporairement indisponibles. Merci de votre compréhension. »
- **Style :** discret, fond clair, petite police, en haut du site et de l'application, sous le bandeau « hors ligne ».
- **Source :** une fonction publique qui répond seulement oui ou non (aucune quantité ni autre donnée exposée).
- **Rafraîchissement :** relue chaque minute et au retour sur l'onglet ; relue aussitôt après démarrage, clôture ou réouverture sur l'appareil qui agit.
- **Disparition automatique à la clôture**, réapparition en cas de réouverture.
- **Si l'information est indisponible** (réseau, ou migration pas encore appliquée), la bannière ne s'affiche pas : le site reste tel quel.
- **Ce qui ne change pas :** parcours commercial, fiches produits, prix et lien WhatsApp. Le lien WhatsApp est toujours présent dans la vérification visuelle.

## 5. Résultats des tests

| Commande                        | Résultat                                                                                                                                                                                 |
| ------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run -s check`              | **Passé** — types, lint, format, **28 fichiers / 142 tests**, compilation, aucun secret (634 fichiers)                                                                                   |
| `bash scripts/test-db.sh`       | **Passé** — 23 suites SQL dont « TESTS INVENTAIRE D'OUVERTURE (LOT 2.1) PASSÉS », 8 tests de concurrence                                                                                 |
| `bash scripts/test-rollback.sh` | **Passé** — schéma identique sans le lot 2.1 (déclencheur de notifications compris) ; réapplication identique ; retour arrière avec une séance réelle sans perte ; réapplication ensuite |

**Cas ajoutés au test SQL**

- **Écran Stock pendant la séance :**
  - ajustement, recomptage, perte et réception refusés par le rôle stock ;
  - ajustement refusé aussi pour la propriétaire ;
  - vente en boutique refusée ;
  - aucun mouvement créé ; l'article reste « à inventorier ».
- **Compte stock :** liste des articles bloqués lisible ; réouverture refusée ; saisie d'inventaire refusée.
- **Notifications :**
  - aucune après la remise à zéro ni après les comptages ;
  - « épuisé » normal après une perte sur un article compté ;
  - « retour en stock » normal après la clôture.
- **Bannière :** absente avant, présente pendant, absente à la clôture, de retour à la réouverture, absente à la nouvelle clôture.
- **Commandes :**
  - article non compté refusé ;
  - article compté accepté (WhatsApp, statut nouvelle) ;
  - saisie sous le réservé refusée.
- **Clôture et réouverture :**
  - clôture incomplète refusée ;
  - motif vide ou absent refusé ;
  - seconde réouverture refusée ;
  - motif, auteur et journal vérifiés ;
  - après réouverture, nouvelle saisie refusée sur un article ayant bougé, acceptée et journalisée sur un article intact.
- **Cohérence :** physique 8 / réservé 3 / disponible 5 ; prix et ancien historique intacts.

**Nouvelle course de concurrence**

Saisie et commande sur le même article au même instant. Les deux ordres ont été observés au fil des exécutions, et chacun est cohérent :

- commande refusée, stock 2/0 ;
- ou commande acceptée, stock 2/1.

Jamais de réservation au-delà du stock compté.

**Tests d'interface ajoutés**

- Bannière : affichage, disparition, absence en cas d'erreur.
- Écran Stock : boutons bloqués seulement pour l'article non compté ; message dans la fiche.
- Écran Inventaire : motif obligatoire pour rouvrir ; article ayant bougé ; message de refus de la base.

**Vérification visuelle (Playwright, Supabase simulé, 390 et 1440 px)**

- 13 scénarios à chaque largeur, sans débordement horizontal ;
- couvre l'écran Stock bloqué (compte stock), la fiche avec le message, la réouverture avec motif, et le site avec et sans bannière.
- Seul message d'erreur relevé : une réponse non simulée du centre de notifications de l'administration ; il ne concerne pas les écrans testés.

## 6. Risques restants

1. **Articles « Épuisé » pendant la séance.** Tant qu'un article n'est pas compté, il ne se vend pas (site, WhatsApp, boutique). Plus la séance est courte, mieux c'est.
2. **Notifications aux clientes en attente.** Pendant la séance, les comptages ne produisent pas la notification interne « retour en stock » qui rappelle de prévenir les clientes inscrites aux alertes. Les alertes restent visibles dans la liste « à prévenir », mais il faut penser à la consulter après l'inventaire. **Mise à jour du 7 décembre 2026 : corrigé par A1** (`LOT_2_1_CORRECTION_A1_RAPPORT.md`) : l'équipe ventes reçoit désormais la notification « retour en stock » quand un article compté redevient disponible et que des clientes attendent.
3. **Retours de commandes livrées pendant la séance.** Pour un article non compté, ils sont bloqués : compter l'article d'abord.
4. **Bannière jusqu'à une minute en retard** sur les autres appareils, après la clôture.
5. **Article modifié après son comptage :** la correction ne se fait plus depuis l'inventaire, mais depuis l'écran Stock (tracée).
6. **Retour arrière :** il ne restaure pas les 1 000 unités provisoires, volontairement.
7. **Types TypeScript complétés à la main** : à régénérer depuis la production après application.

## 7. Procédure exacte le jour de l'inventaire

**Avant (avec votre autorisation, sans toucher au stock)**

1. Sauvegarde complète de la production (comme pour le lot 2.0), vérifiée table par table.
2. Contrôles en lecture seule : 24 articles, aucune réservation, aucune commande nouvelle ou confirmée.
3. Application de la migration **seule** (`lot_2_1_inventaire_ouverture`). Le stock ne bouge pas, la bannière n'apparaît pas.
4. Contrôles :
   - fonctions et droits ;
   - le site fonctionne, aucune bannière ;
   - WhatsApp inchangé ;
   - alertes de sécurité Supabase.
5. Commit, fusion dans `main`, publication du site (après la migration). Régénération des types.

**Le jour J (vous, ou l'administration, devant le stock)**

1. Traiter ou annuler les commandes en cours (l'écran l'exige).
2. Stock → **Inventaire d'ouverture** → vérifier les trois contrôles → **Démarrer l'inventaire** → confirmer.
   - Le stock provisoire passe à 0, avec un motif pour chaque article.
   - La bannière apparaît sur le site ; aucune notification « épuisé ».
3. Compter chaque article et saisir la quantité (0 si aucun), avec le coût d'achat si vous le connaissez. Vous pouvez reprendre plus tard : la progression x/24 est conservée.
4. **Clôturer** quand les 24 articles sont comptés : la bannière disparaît, l'écran Stock habituel reprend la main.
5. En cas d'erreur après la clôture : **Rouvrir** avec un motif, corriger, clôturer de nouveau.
6. Après la séance : consulter les alertes clientes « à prévenir ».

**J'attends votre autorisation explicite** avant toute étape en production. Je ne cliquerai pas moi-même sur « Démarrer l'inventaire ».
