# Glorious Destiny — Lot 2.1 : correction A1 (clientes en attente)

Date : 7 décembre 2026.

Travail **uniquement en local**, sur la branche `lot-2-1-inventaire-ouverture`.

- Aucune migration appliquée en production.
- Aucune donnée de production lue ni modifiée pendant cette correction.
- Aucun inventaire démarré.
- Les 1 000 unités provisoires ne sont pas touchées.
- Aucune commande fictive en production.
- Aucun commit, push, fusion ou publication.
- Parcours WhatsApp et paiements inchangés.

## 1. Fichiers modifiés

| Fichier                                                               | Modification                                                                                                                                                                                                                     |
| --------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `supabase/migrations/20261208090000_lot_2_1_inventaire_ouverture.sql` | `saisir_inventaire_ouverture` : 3 variables et un bloc de 27 lignes (lignes 351 à 377), placés juste après la vérification que la quantité comptée est bien appliquée. Rien d'autre ne change dans la migration.                 |
| `supabase/tests/inventaire_ouverture.test.sql`                        | Nouvelle section « 5 bis. Clientes en attente » (lignes 308 à 381). L'en-tête du fichier est mis à jour. Le compte de notifications attendu après la clôture passe de +2 à +3, à cause de la notification ajoutée au § 5 bis.    |
| `docs/MIGRATIONS_PRODUCTION.md`                                       | § 5, étape 4 : l'exception est documentée.                                                                                                                                                                                       |
| `LOT_2_1_AUDIT_FINAL.md`                                              | Mention « correction faite » au § 2. La commande de sauvegarde `pg_dump` passe par une variable d'environnement (`$GD_DB_URL`) au lieu d'un modèle d'adresse contenant un mot de passe, qui déclenchait la recherche de secrets. |
| `LOT_2_1_CORRECTION_A1_RAPPORT.md`                                    | Ce rapport.                                                                                                                                                                                                                      |

Aucun fichier de l'interface n'est modifié. La notification utilise le centre de notifications existant de l'administration, et la liste « à prévenir » existe déjà.

## 2. Comportement exact de la correction

Dans `saisir_inventaire_ouverture`, après l'enregistrement de la quantité comptée, la notification part **si et seulement si** les quatre conditions suivantes sont réunies :

1. la quantité comptée est **supérieure à 0** ;
2. l'article **n'était pas disponible** juste avant la saisie (disponible ≤ 0), ce qui est le cas de tout article non compté puisqu'il a été remis à 0 ;
3. l'article **est disponible** après la saisie (disponible > 0), c'est-à-dire physique moins réservé ;
4. il existe au moins **une demande « me prévenir » non traitée** pour cet article (`alertes_retour_stock` : ni prévenue, ni annulée).

Alors une notification interne est créée par `private.notifier`. Elle est identique en tout point à celle du déclencheur `stocks_notifier` :

| Champ                | Valeur                                                                                                                                 |
| -------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| Type                 | `retour_stock`                                                                                                                         |
| Rôle destinataire    | `ventes`                                                                                                                               |
| Titre                | « <article> est de retour en stock »                                                                                                   |
| Texte                | « N disponible(s). K cliente(s) ont demandé à être prévenue(s) : le message est prêt. » suivi de l'accroche du produit s'il y en a une |
| Lien                 | `/admin/clientes`                                                                                                                      |
| Données              | `variante_id`, `attente`                                                                                                               |
| Clé de dédoublonnage | `retour_stock:<variante>:<jour au fuseau du salon>`, **exactement** celle du déclencheur                                               |

La clé est unique dans `notifications` (`on conflict do nothing`). Une deuxième tentative le même jour pour le même article, par la saisie ou par le déclencheur, ne crée donc aucun doublon.

**Aucune notification dans tous les autres cas :**

- comptage à 0 ;
- article compté sans demande en attente ;
- nouvelle saisie d'un article déjà disponible (par exemple 3 puis 4) ;
- quantité comptée entièrement réservée (disponible 0) ;
- double clic (le rejeu s'arrête avant) ;
- remise à zéro au démarrage.

Les notifications « épuisé » et « stock bas » restent toujours suspendues pendant les mouvements de l'inventaire.

**Ce qui ne change pas :**

- le déclencheur de protection et la condition du déclencheur de notifications ;
- les droits : la fonction reste réservée à la propriétaire et à l'administration ;
- les demandes de clientes : elles ne sont ni marquées « prévenue » ni modifiées. L'équipe ventes envoie le message WhatsApp elle-même, depuis la liste « à prévenir », comme avant.

## 3. Vérifications demandées

**La suspension des notifications pendant l'inventaire n'est pas compromise** (§ 5 bis du test) :

- 3 demandes de clientes enregistrées pendant la séance : 2 sur un article (GD-BG-STD), 1 sur un autre (GD-CEC-STD) ;
- comptages :
  - GD-BG-STD à 3 avec double clic : **1** notification `retour_stock`, pour l'équipe ventes, avec le lien `/admin/clientes`, 2 clientes en attente, la clé exacte du déclencheur, le titre et le texte du déclencheur ;
  - GD-CEC-STD à 0 : **aucune** notification ;
  - GD-GLG-STD à 5, sans demande : **aucune** notification ;
- total des notifications de stock : exactement **+1**, sans aucune « épuisé » ni « stock bas » ;
- nouvelles saisies de GD-BG-STD (4, puis 0, puis 2 le même jour) :
  - toujours **1 seule** notification : pas de doublon grâce à la clé, et rien pour 3 → 4 ;
  - aucune « épuisé » pour le passage à 0.
- Les assertions déjà présentes passent toujours : aucune notification pour la remise à zéro, ni pour les comptages sans demande.

**Les clientes apparaissent dans `alertes_a_prevenir`** (appel avec le rôle `ventes`) :

- 2 lignes : les deux clientes de GD-BG-STD, avec « disponible » à 2 et le message WhatsApp prêt ;
- la cliente de GD-CEC-STD, article compté à 0, n'y figure pas. Elle y apparaîtra dès que l'article sera disponible.

**Le test échoue bien sans la correction :** j'ai appliqué la migration sans le nouveau bloc sur une base locale jetable, puis relancé le test. Il échoue sur l'assertion « attente : « retour en stock » envoyé à l'équipe ». Cette base a ensuite été reconstruite.

## 4. Résultats des trois contrôles

**`bash scripts/test-db.sh` : réussi (code retour 0).**

- Toutes les suites SQL passées, dont « TESTS INVENTAIRE D'OUVERTURE (LOT 2.1) PASSÉS » avec la nouvelle section.
- 8 tests de concurrence passés :
  - commande : 1 acceptée, 1 refusée ;
  - rendez-vous ;
  - blocage ;
  - vente en boutique ;
  - boutique contre en ligne ;
  - versements ;
  - ouverture de l'inventaire contre commande, et deux ouvertures simultanées : 1 séance, aucune double remise à zéro ;
  - saisie contre commande pendant l'inventaire.

**`bash scripts/test-rollback.sh` : réussi (code retour 0).**

- Schéma identique à celui d'avant la phase 1, puis à celui d'avant le lot 2.0, puis à celui d'avant le lot 2.1.
- Lot 2.0 réappliqué : schéma identique. Lot 2.1 réappliqué : schéma identique.
- Toutes les suites SQL passées à chaque étape, dont le lot 2.1.
- « DONNÉES EXISTANTES INTACTES APRÈS RETOUR ARRIÈRE (commandes, stock, réceptions, clientes, catalogue, journal) ».
- « RETOUR ARRIÈRE PROTÉGÉ PASSÉ ».
- « TESTS RETOUR ARRIÈRE PASSÉS ».

**`npm run -s check`** (types, lint, format, tests, compilation, secrets) : voir § 5.

## 5. Résultat du dernier `npm run -s check`

Le premier passage s'est arrêté à la **dernière étape** (recherche de secrets). Elle signalait le modèle de commande `pg_dump` de `LOT_2_1_AUDIT_FINAL.md` (« mot de passe Postgres en URL »). Ce modèle ne contenait aucun vrai mot de passe, seulement un texte à remplacer. La commande utilise désormais `$GD_DB_URL`. Typecheck, lint, format, 28 fichiers et 142 tests, ainsi que la compilation, étaient déjà réussis.

**Second passage complet : réussi (code retour 0).**

- Typecheck : réussi.
- Lint et format : conformes.
- Vitest : 28 fichiers, 142 tests passés.
- Compilation Vite : réussie. Seul avertissement : la taille d'un fichier JavaScript, déjà présent avant le lot.
- Recherche de secrets : aucun secret détecté (637 fichiers analysés).

`test-db` et `test-rollback` ont été lancés après la dernière modification SQL. Les modifications faites ensuite ne touchent que la documentation.
