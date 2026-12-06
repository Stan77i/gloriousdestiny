# Migrations — correspondance entre le dépôt et la production

Projet de production : `jsaggenlgszbosgjymmz` (seul projet Supabase autorisé).
Relevé en lecture seule le 6 décembre 2026 (lot 2.0). Aucune écriture, aucune réparation d'historique.

## 1. Constat

- **Production : 44 versions** dans `supabase_migrations.schema_migrations`, aux horodatages de leur application réelle.
- **Dépôt : 37 fichiers** dans `supabase/migrations/` (avant le lot 2.0), aux horodatages de leur écriture.
- Trois migrations du dépôt ont été appliquées **en plusieurs morceaux** en production :
  - `pays_destinations` (4 morceaux) ;
  - `stock_autonome` (4 morceaux) ;
  - `promotions` (2 morceaux).
- **Le schéma est identique.** La comparaison par empreintes du 6 décembre 2026 a porté sur le dépôt rejoué sur une base locale vierge, comparé à la production :
  - colonnes (522), contraintes (381), index (156), politiques RLS (88), déclencheurs (87) et droits sur les tables (53) : identiques ;
  - fonctions (141 en production, 140 dans le dépôt) : identiques une fois commentaires et espaces retirés ;
  - la seule fonction en plus en production, `public.rls_auto_enable()`, est une fonction de la plateforme Supabase, exécutable ni par `anon` ni par `authenticated`.
- Seul **l'historique** diffère : noms et horodatages des versions.

## 2. Correspondance

| #   | Version en production | Nom en production            | Fichier du dépôt                                                                |
| --- | --------------------- | ---------------------------- | ------------------------------------------------------------------------------- |
| 1   | 20261110164145        | schema_initial               | `20261110170000_schema_initial.sql`                                             |
| 2   | 20261110164217        | stock_noyau                  | `20261110170100_stock_noyau.sql`                                                |
| 3   | 20261110164304        | securite_rls                 | `20261110170200_securite_rls.sql`                                               |
| 4   | 20261110164326        | stockage_images              | `20261110170300_stockage_images.sql`                                            |
| 5   | 20261110164359        | durcissement                 | `20261110170400_durcissement.sql`                                               |
| 6   | 20261110172401        | catalogue_initial            | `20261110190000_catalogue_initial.sql`                                          |
| 7   | 20261110172503        | disponibilite_statut         | `20261110190100_disponibilite_statut.sql`                                       |
| 8   | 20261110174154        | commerce                     | `20261111090000_commerce.sql`                                                   |
| 9   | 20261110191106        | whatsapp                     | `20261111120000_whatsapp.sql`                                                   |
| 10  | 20261110192348        | stock                        | `20261111150000_stock.sql`                                                      |
| 11  | 20261110200848        | fiches_produits              | `20261111180000_fiches_produits.sql`                                            |
| 12  | 20261110202418        | contenances_etiquettes       | `20261111190000_contenances_etiquettes.sql`                                     |
| 13  | 20261110204406        | rendez_vous                  | `20261111200000_rendez_vous.sql`                                                |
| 14  | 20261111062931        | tableau_de_bord              | `20261111220000_tableau_de_bord.sql`                                            |
| 15  | 20261111065427        | analyse                      | `20261111230000_analyse.sql`                                                    |
| 16  | 20261111072709        | tableau_de_bord_v2           | `20261112090000_tableau_de_bord_v2.sql` (voir § 3)                              |
| 17  | 20261111081404        | agenda_v2                    | `20261112100000_agenda_v2.sql`                                                  |
| 18  | 20261111081757        | notifications                | `20261112110000_notifications.sql`                                              |
| 19  | 20261111081932        | carte                        | `20261112120000_carte.sql`                                                      |
| 20  | 20261111082110        | contenus                     | `20261112130000_contenus.sql`                                                   |
| 21  | 20261111091425        | pays_destinations            | `20261112140000_pays_destinations.sql` (morceau 1/4)                            |
| 22  | 20261111091503        | pays_creer_commande          | `20261112140000_pays_destinations.sql` (morceau 2/4)                            |
| 23  | 20261111091526        | pays_reservation_alerte      | `20261112140000_pays_destinations.sql` (morceau 3/4)                            |
| 24  | 20261111091547        | pays_carte                   | `20261112140000_pays_destinations.sql` (morceau 4/4)                            |
| 25  | 20261111095312        | carte_publique               | `20261112150000_carte_publique.sql`                                             |
| 26  | 20261111111511        | prix_formats_cils            | `20261112160000_prix_formats_cils.sql`                                          |
| 27  | 20261111113215        | fiches_nouveaux_produits     | `20261112170000_fiches_nouveaux_produits.sql`                                   |
| 28  | 20261111123214        | stock_autonome_1_verrou      | `20261112180000_stock_autonome.sql` (morceau 1/4)                               |
| 29  | 20261111123245        | stock_autonome_2_operations  | `20261112180000_stock_autonome.sql` (morceau 2/4)                               |
| 30  | 20261111123414        | stock_autonome_3_produits    | `20261112180000_stock_autonome.sql` (morceau 3/4)                               |
| 31  | 20261111123831        | stock_autonome_4_vue_tableau | `20261112180000_stock_autonome.sql` (morceau 4/4)                               |
| 32  | 20261111130057        | historique_reglages          | `20261112190000_historique_reglages.sql`                                        |
| 33  | 20261111131010        | promotions_1_objets          | `20261112200000_promotions.sql` (morceau 1/2)                                   |
| 34  | 20261111131108        | promotions_2_prix_commande   | `20261112200000_promotions.sql` (morceau 2/2)                                   |
| 35  | 20261111140718        | promotions_libelle           | `20261112210000_promotions_libelle.sql`                                         |
| 36  | 20261111151814        | prestations                  | `20261112220000_prestations.sql`                                                |
| 37  | 20261111153555        | services_remplissage         | `20261112230000_services_remplissage.sql`                                       |
| 38  | 20261112115016        | badges_produits              | `20261113090000_badges_produits.sql`                                            |
| 39  | 20261112123633        | badges_prestations           | `20261113100000_badges_prestations.sql`                                         |
| 40  | 20261112134110        | prestation_ventilation       | `20261113110000_prestation_ventilation.sql`                                     |
| 41  | 20261206192818        | permissions                  | `20261206100000_permissions.sql`                                                |
| 42  | 20261206192845        | referentiels_commerce        | `20261206100100_referentiels_commerce.sql`                                      |
| 43  | 20261206193017        | couts                        | `20261206100200_couts.sql`                                                      |
| 44  | 20261206193334        | ventes_paiements_depenses    | `20261206100300_ventes_paiements_depenses.sql`                                  |
| —   | _non appliquée_       | —                            | `20261207090000_lot_2_0_encaissements.sql` (lot 2.0, en attente d'autorisation) |

Bilan : 44 versions de production correspondent aux 37 fichiers, soit 37 − 3 + (4 + 4 + 2) = 44.

## 3. Écart mineur connu (sans effet)

Les lignes 269 à 271 de `20261112090000_tableau_de_bord_v2.sql` révoquent puis réaccordent des droits sur des fonctions `private`. Ces instructions n'apparaissent pas dans la version appliquée en production. Les droits **effectifs** sont pourtant identiques : la comparaison des droits par empreinte le confirme.

## 4. Règles pour cette production

1. **Interdit : `supabase db push`**, `supabase migration repair` ou tout outil qui compare l'historique local à celui de la production. Les noms et horodatages diffèrent. L'outil tenterait de rejouer les 37 fichiers, ce qui provoquerait des échecs et risquerait d'altérer des données, ou bien réécrirait l'historique.
2. **Interdit : rejouer une ancienne migration**, ou « réaligner » l'historique en production. L'historique de production est conservé tel quel ; ce document en tient lieu de correspondance.
3. **Une migration nouvelle s'applique seule, isolée** (exemple : `20261207090000_lot_2_0_encaissements.sql`), avec l'outil `apply_migration` du serveur MCP Supabase ou l'éditeur SQL, sous le nom du fichier sans horodatage (`lot_2_0_encaissements`). La production lui attribue son propre horodatage ; ajouter alors la ligne au tableau du § 2.
4. **Avant chaque application**, avec l'autorisation explicite de la propriétaire :
   1. sauvegarde du tableau de bord Supabase **et** `pg_dump` complet (schéma + données) conservé hors de Supabase ;
   2. `bash scripts/test-db.sh` et `bash scripts/test-rollback.sh` réussis sur le commit à appliquer ;
   3. contrôle en lecture seule des données touchées (exemple pour le lot 2.0 : aucun doublon de référence Mobile Money parmi les encaissements valides, sinon l'index unique échoue ; relevé du 6 décembre 2026 : 0 paiement en production) ;
   4. application de la migration seule ;
   5. contrôles après application : fonctions, droits `anon` / `authenticated`, conseils de sécurité Supabase ;
   6. régénération des types (`npm run db:types`) ;
   7. publication du front **après** la migration.
5. **Retour arrière** : le fichier `supabase/rollback/<version>.down.sql` correspondant, appliqué seul. Il ne supprime aucune donnée.
