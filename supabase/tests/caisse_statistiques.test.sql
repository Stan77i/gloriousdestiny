-- Tests : prix de la caisse = prix facturé (promotion comprise, produit publié ou non), droits de lecture,
-- article en cours d'inventaire ; ventes en boutique dans l'accueil, l'Analyse, vue_stock et tableau_stock
-- (remise répartie, retour partiel, annulation, vente anonyme, vente à crédit, nouvelle cliente).
\set ON_ERROR_STOP 1
begin;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000024a1', 'cs-proprietaire@test.local'),
  ('00000000-0000-0000-0000-0000000024a2', 'cs-vendeuse@test.local'),
  ('00000000-0000-0000-0000-0000000024a3', 'cs-stock@test.local'),
  ('00000000-0000-0000-0000-0000000024a4', 'cs-logistique@test.local');
insert into public.profiles (id, nom, role) values
  ('00000000-0000-0000-0000-0000000024a1', 'Propriétaire caisse', 'owner'),
  ('00000000-0000-0000-0000-0000000024a2', 'Vendeuse caisse', 'ventes'),
  ('00000000-0000-0000-0000-0000000024a3', 'Stock caisse', 'stock'),
  ('00000000-0000-0000-0000-0000000024a4', 'Logistique caisse', 'logistique');

create function pg_temp.attendre_erreur(sql text, attendu text) returns void language plpgsql as $$
begin
  execute sql;
  raise exception 'ECHEC: aucune erreur pour [%]', sql;
exception when others then
  if sqlerrm like 'ECHEC:%' then raise; end if;
  if position(attendu in sqlerrm) = 0 then
    raise exception 'ECHEC: erreur inattendue pour [%] : % (attendu %)', sql, sqlerrm, attendu;
  end if;
end $$;
grant execute on function pg_temp.attendre_erreur(text, text) to anon, authenticated;
create temp table ids (nom text primary key, id uuid);
create temp table etat (cle text primary key, v jsonb);
grant select, insert, update on ids, etat to authenticated, anon;
create function pg_temp.id(n text) returns uuid language sql stable as $$ select id from ids where nom = n $$;
create function pg_temp.e(n text) returns jsonb language sql stable as $$ select v from etat where cle = n $$;
grant execute on function pg_temp.id(text), pg_temp.e(text) to anon, authenticated;
insert into etat values ('jour', to_jsonb((now() at time zone private.fuseau_salon())::date));
create function pg_temp.accueil() returns jsonb language sql as $$
  select public.tableau_de_bord((select (v #>> '{}')::date from etat where cle = 'jour'), (select (v #>> '{}')::date from etat where cle = 'jour')) $$;
create function pg_temp.article(n text) returns jsonb language sql as $$
  select to_jsonb(a) from public.articles_caisse() a where a.variante_id = (select id from ids where nom = n) $$;
create function pg_temp.analyse(n text) returns jsonb language sql as $$
  select x from jsonb_array_elements(public.analyse_produits() -> 'produits') x where (x ->> 'variante_id')::uuid = (select id from ids where nom = n) $$;
create function pg_temp.vendus(n text) returns integer language sql as $$
  select vendus from public.vue_stock where variante_id = (select id from ids where nom = n) $$;
create function pg_temp.ecart(cle text, chemin text[]) returns integer language sql as $$
  select (pg_temp.accueil() #>> chemin)::integer - coalesce((pg_temp.e(cle) #>> chemin)::integer, 0) $$;
grant execute on function pg_temp.accueil(), pg_temp.article(text), pg_temp.analyse(text), pg_temp.vendus(text),
  pg_temp.ecart(text, text[]) to authenticated;

-- ===========================================================================
-- Propriétaire : articles et promotion sur un produit NON publié
-- ===========================================================================
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000024a1';

insert into ids select 'cache', public.creer_produit(jsonb_build_object(
  'nom', 'Sérum caisse non publié', 'nouvelle_categorie', 'Tests caisse', 'type_categorie', 'produit',
  'unite', 'Flacon', 'prix_fcfa', 10000, 'stock_initial', 10, 'publie', false, 'cle_idempotence', 'cs-creation-cache'));
insert into ids select 'visible', public.creer_produit(jsonb_build_object(
  'nom', 'Baume caisse publié', 'categorie_id', (select id from public.categories where nom = 'Tests caisse'),
  'unite', 'Pot', 'prix_fcfa', 5000, 'stock_initial', 10, 'publie', true, 'cle_idempotence', 'cs-creation-visible'));
select public.enregistrer_promotion(jsonb_build_object(
  'produit_id', (select produit_id from public.variantes where id = pg_temp.id('cache')), 'mode', 'pourcentage', 'valeur', 20,
  'fin', (now() + interval '7 days')::text, 'libelle', 'Offre caisse'));

do $$ begin
  -- Avant : le site ne connaît pas la promotion d'un produit non publié (source de l'écart corrigé).
  assert not exists (select 1 from public.promotions_en_cours() where variante_id = pg_temp.id('cache')), 'promotions_en_cours : publiés seulement';
  assert pg_temp.article('cache') ->> 'prix_fcfa' = '8000', 'caisse : 10 000 − 20 % = 8 000';
  assert pg_temp.article('cache') ->> 'prix_base_fcfa' = '10000' and pg_temp.article('cache') ->> 'reduction_pct' = '20', 'prix de base et réduction';
  assert pg_temp.article('cache') ->> 'promotion_libelle' = 'Offre caisse' and pg_temp.article('cache') ->> 'promotion_fin' is not null, 'libellé et fin';
  assert pg_temp.article('cache') ->> 'publie' = 'false' and pg_temp.article('cache') ->> 'disponible' = '10', 'non publié, 10 disponibles';
  assert pg_temp.article('cache') ->> 'en_inventaire' = 'false', 'pas d''inventaire en cours';
  assert pg_temp.article('visible') ->> 'prix_fcfa' = '5000' and pg_temp.article('visible') ->> 'reduction_pct' is null, 'sans promotion';
  -- Produit publié en promotion : même prix que le site.
  assert not exists (
    select 1 from public.articles_caisse() a join public.promotions_en_cours() pe on pe.variante_id = a.variante_id
    where a.prix_fcfa <> pe.prix_promo or a.reduction_pct <> pe.reduction), 'caisse = site pour les produits publiés';
end $$;
-- Chaque article : prix affiché = prix que facturerait enregistrer_vente (private.prix_effectif).
reset role;
do $$ begin
  assert not exists (select 1 from public.articles_caisse() a where a.prix_fcfa is distinct from private.prix_effectif(a.variante_id)),
    'prix affiché = prix facturé';
end $$;
set local role authenticated;

-- Article archivé ou format désactivé : absent de la caisse (enregistrer_vente le refuserait).
reset role;
insert into ids select 'archive', id from public.variantes where sku = 'GD-LG-60';
update public.variantes set actif = false where id = pg_temp.id('archive');
set local role authenticated;
do $$ begin
  assert pg_temp.article('archive') is null, 'format désactivé absent';
  assert pg_temp.article('cache') is not null, 'produit non publié présent';
end $$;
reset role;
update public.variantes set actif = true where id = pg_temp.id('archive');
set local role authenticated;

-- Avant les ventes : photographie de l'accueil, de l'Analyse et du stock.
insert into etat values ('accueil', pg_temp.accueil()),
  ('hebdo', (public.analyse_produits() -> 'hebdomadaire') -> -1),
  ('mensuel', (public.analyse_produits() -> 'mensuel') -> -1),
  ('stock', public.tableau_stock());

-- ===========================================================================
-- Ventes en boutique
-- ===========================================================================
-- A : 3 sérums au prix promotionnel (24 000), remise 2 000 → 22 000, payée.
insert into ids select 'venteA', (public.enregistrer_vente(jsonb_build_object('cle_idempotence', 'cs-vente-A',
  'lignes', jsonb_build_array(jsonb_build_object('variante_id', pg_temp.id('cache'), 'quantite', 3)),
  'remise_fcfa', 2000, 'paiements', jsonb_build_array(jsonb_build_object('mode', 'especes', 'montant_fcfa', 22000)))) ->> 'id')::uuid;
-- Prix facturé = prix affiché par la caisse.
do $$ begin
  assert (select prix_unitaire_fcfa from public.vente_lignes where vente_id = pg_temp.id('venteA'))
    = (pg_temp.article('cache') ->> 'prix_fcfa')::integer, 'prix facturé = prix affiché (8 000)';
  assert (select total_fcfa from public.ventes where id = pg_temp.id('venteA')) = 22000, 'total 22 000';
end $$;
-- Retour d'1 sérum sur 3, remis en stock : 22 000 − round(22 000 / 3) = 14 667 ; 7 333 remboursés.
select public.retourner_vente(jsonb_build_object('vente_id', pg_temp.id('venteA'), 'motif', 'Retour test caisse',
  'cle_idempotence', 'cs-retour-A', 'mode_remboursement', 'especes',
  'lignes', jsonb_build_array(jsonb_build_object('ligne_id', (select id from public.vente_lignes where vente_id = pg_temp.id('venteA')),
    'quantite', 1, 'remis_en_stock', true))));

-- B : 1 baume, payé puis annulé le jour même (remboursé) → ne compte nulle part.
insert into ids select 'venteB', (public.enregistrer_vente(jsonb_build_object('cle_idempotence', 'cs-vente-B',
  'lignes', jsonb_build_array(jsonb_build_object('variante_id', pg_temp.id('visible'), 'quantite', 1)),
  'paiements', jsonb_build_array(jsonb_build_object('mode', 'especes', 'montant_fcfa', 5000)))) ->> 'id')::uuid;
select public.annuler_vente(pg_temp.id('venteB'), 'Erreur de saisie test', 'cs-annulation-B', 'especes');

-- C : 1 baume à crédit (2 000 sur 5 000) pour une nouvelle cliente : reste 3 000.
insert into ids select 'venteC', (public.enregistrer_vente(jsonb_build_object('cle_idempotence', 'cs-vente-C',
  'lignes', jsonb_build_array(jsonb_build_object('variante_id', pg_temp.id('visible'), 'quantite', 1)),
  'nouvelle_cliente', jsonb_build_object('nom', 'Cliente caisse test', 'telephone', '+237690002401'),
  'paiements', jsonb_build_array(jsonb_build_object('mode', 'especes', 'montant_fcfa', 2000)))) ->> 'id')::uuid;

-- D : 1 baume, vendeuse, sans cliente (vente anonyme), payé.
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000024a2';
insert into ids select 'venteD', (public.enregistrer_vente(jsonb_build_object('cle_idempotence', 'cs-vente-D',
  'lignes', jsonb_build_array(jsonb_build_object('variante_id', pg_temp.id('visible'), 'quantite', 1)),
  'paiements', jsonb_build_array(jsonb_build_object('mode', 'especes', 'montant_fcfa', 5000)))) ->> 'id')::uuid;
do $$ begin
  assert pg_temp.article('visible') ->> 'disponible' = '8', 'vendeuse : lit la caisse ; 10 − C − D = 8';
end $$;

-- ===========================================================================
-- Accueil (propriétaire)
-- ===========================================================================
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000024a1';
do $$ begin
  -- A (14 667) + C (5 000) + D (5 000) ; B annulée : exclue.
  assert pg_temp.ecart('accueil', '{ventes,ca_fcfa}') = 24667, format('CA du jour +24 667 (%s)', pg_temp.ecart('accueil', '{ventes,ca_fcfa}'));
  assert pg_temp.ecart('accueil', '{ventes,nombre}') = 3, 'trois ventes';
  -- 22 000 − 7 333 (A) + 5 000 − 5 000 (B) + 2 000 (C) + 5 000 (D)
  assert pg_temp.ecart('accueil', '{ventes,encaisse_fcfa}') = 21667, format('encaissé +21 667 (%s)', pg_temp.ecart('accueil', '{ventes,encaisse_fcfa}'));
  assert pg_temp.ecart('accueil', '{ventes,a_encaisser_fcfa}') = 3000, 'reste dû de C';
  assert pg_temp.ecart('accueil', '{par_canal,boutique,ca_fcfa}') = 24667 and pg_temp.ecart('accueil', '{par_canal,boutique,nombre}') = 3, 'canal boutique';
  assert pg_temp.ecart('accueil', '{par_canal,en_ligne,ca_fcfa}') = 0, 'canal en ligne inchangé';
  assert (pg_temp.accueil() #>> '{par_canal,en_ligne,ca_fcfa}')::integer + (pg_temp.accueil() #>> '{par_canal,boutique,ca_fcfa}')::integer
    = (pg_temp.accueil() #>> '{ventes,ca_fcfa}')::integer, 'en ligne + boutique = total';
  assert (select coalesce(sum((x ->> 'ca_fcfa')::integer), 0) from jsonb_array_elements(pg_temp.accueil() -> 'par_ville') x)
    = (select coalesce(sum((x ->> 'ca_fcfa')::integer), 0) from jsonb_array_elements(pg_temp.e('accueil') -> 'par_ville') x), 'villes : en ligne seulement';
  -- Série du jour et pouls : mêmes ventes.
  assert ((pg_temp.accueil() -> 'serie' -> -1 ->> 'ca_fcfa')::integer - (pg_temp.e('accueil') -> 'serie' -> -1 ->> 'ca_fcfa')::integer) = 24667, 'série';
  assert ((pg_temp.accueil() -> 'pouls' -> 'jours' -> -1 ->> 'ca_fcfa')::integer - (pg_temp.e('accueil') -> 'pouls' -> 'jours' -> -1 ->> 'ca_fcfa')::integer) = 24667, 'pouls';
  -- Produits : sérum 2 unités nettes pour 14 667 ; baume 2 unités (C, D) pour 10 000.
  assert (select x from jsonb_array_elements(pg_temp.accueil() -> 'produits') x where (x ->> 'variante_id')::uuid = pg_temp.id('cache'))
    @> '{"quantite": 2, "ca_fcfa": 14667}', 'produit non publié vendu : listé';
  assert (select x from jsonb_array_elements(pg_temp.accueil() -> 'produits') x where (x ->> 'variante_id')::uuid = pg_temp.id('visible'))
    @> '{"quantite": 2, "ca_fcfa": 10000}', 'baume';
  -- Clientes : la nouvelle cliente compte ; la vente anonyme ne crée pas de « cliente » fantôme.
  assert pg_temp.ecart('accueil', '{clientes,actives}') = 1, 'une cliente active de plus';
  assert pg_temp.ecart('accueil', '{clientes,nouvelles}') = 1, 'une nouvelle cliente (pas de cliente nulle)';
  assert exists (select 1 from jsonb_array_elements(pg_temp.accueil() -> 'clientes' -> 'meilleures') x where x ->> 'nom' = 'Cliente caisse test'), 'meilleures clientes';
end $$;

-- ===========================================================================
-- Analyse et stock
-- ===========================================================================
do $$ begin
  assert pg_temp.analyse('cache') @> '{"ventes_fenetre": 2, "nb_ventes_fenetre": 1}', format('analyse sérum : %s', pg_temp.analyse('cache'));
  assert pg_temp.analyse('visible') @> '{"ventes_fenetre": 2, "nb_ventes_fenetre": 2}', format('analyse baume : %s', pg_temp.analyse('visible'));
  assert pg_temp.analyse('cache') ->> 'derniere_vente' = pg_temp.e('jour') #>> '{}', 'dernière vente aujourd''hui';
  assert ((public.analyse_produits() -> 'hebdomadaire' -> -1 ->> 'ca_fcfa')::integer - (pg_temp.e('hebdo') ->> 'ca_fcfa')::integer) = 24667, 'semaine : CA';
  assert ((public.analyse_produits() -> 'hebdomadaire' -> -1 ->> 'ventes')::integer - (pg_temp.e('hebdo') ->> 'ventes')::integer) = 3, 'semaine : ventes';
  assert ((public.analyse_produits() -> 'hebdomadaire' -> -1 ->> 'unites')::integer - (pg_temp.e('hebdo') ->> 'unites')::integer) = 4, 'semaine : unités';
  assert ((public.analyse_produits() -> 'mensuel' -> -1 ->> 'ca_fcfa')::integer - (pg_temp.e('mensuel') ->> 'ca_fcfa')::integer) = 24667, 'mois : CA';
  -- vue_stock : sérum 3 vendus − 1 retour = 2 ; baume : B annulée (−1 puis +1), C et D = 2. Jamais négatif.
  assert pg_temp.vendus('cache') = 2, format('vendus sérum : %s', pg_temp.vendus('cache'));
  assert pg_temp.vendus('visible') = 2, format('vendus baume : %s', pg_temp.vendus('visible'));
  assert (select min(vendus) from public.vue_stock) >= 0, 'aucune vente négative';
  assert (select vendus_30j from public.vue_stock where variante_id = pg_temp.id('cache')) = 2, 'vendus 30 jours';
  -- tableau_stock : les plus vendus comptent la boutique.
  assert exists (select 1 from jsonb_array_elements(public.tableau_stock() -> 'plus_vendus') x
    where (x ->> 'variante_id')::uuid = pg_temp.id('cache') and (x ->> 'quantite')::integer = 2), 'plus vendus : sérum 2';
end $$;

-- ===========================================================================
-- Reste à encaisser : commande en ligne payée en partie, même règle que la boutique
-- ===========================================================================
-- Badge public avant la commande : baume 2 unités nettes (C, D ; B annulée) → sous le seuil de 3.
reset role;
set local role anon;
do $$ begin
  assert (select count(*) from public.meilleures_ventes() m
          where m = (select produit_id from public.variantes where id = pg_temp.id('visible'))) = 0, 'baume : 2 unités, pas de badge';
end $$;
insert into ids select 'commande', (public.creer_commande(jsonb_build_object('cle_idempotence', 'cs-commande-partielle',
  'cliente', jsonb_build_object('nom', 'Cliente en ligne caisse', 'telephone', '+237690002402'),
  'adresse', jsonb_build_object('ville_id', (select id from public.villes where nom = 'Douala'), 'quartier', 'Akwa', 'point_de_repere', 'Pharmacie'),
  'lignes', jsonb_build_array(jsonb_build_object('variante_id', pg_temp.id('visible'), 'quantite', 1)))) ->> 'id')::uuid;
reset role;
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000024a1';
insert into etat values ('accueil2', pg_temp.accueil());
select public.confirmer_commande(pg_temp.id('commande'));
do $$ begin
  assert pg_temp.ecart('accueil2', '{ventes,a_encaisser_fcfa}')
    = (select total_fcfa from public.commandes where id = pg_temp.id('commande')), 'commande confirmée non payée : tout son total';
end $$;
select public.ajouter_paiement(jsonb_build_object('commande_id', pg_temp.id('commande'),
  'montant_fcfa', 1000, 'mode', 'wave', 'reference', 'CS-TX-1', 'cle_idempotence', 'cs-versement-partiel'));
reset role;
insert into ids select 'versement', id from public.paiements where cle_idempotence = 'cs-versement-partiel';
set local role authenticated;
do $$ begin
  assert (select statut_paiement from public.commandes where id = pg_temp.id('commande')) = 'partiel', 'commande payée en partie';
  -- Avant : une commande payée en partie disparaissait du reste à encaisser. Maintenant : son reste dû compte.
  assert pg_temp.ecart('accueil2', '{ventes,a_encaisser_fcfa}')
    = (select total_fcfa - 1000 from public.commandes where id = pg_temp.id('commande')), 'commande partielle : total − 1 000';
  assert (pg_temp.accueil() #>> '{ventes,a_encaisser_fcfa}')::integer
    = (pg_temp.e('accueil2') #>> '{ventes,a_encaisser_fcfa}')::integer
      + (select total_fcfa - 1000 from public.commandes where id = pg_temp.id('commande')), 'boutique (C : 3 000) toujours comptée';
end $$;

-- Badge public : 2 unités en boutique + 1 en ligne = 3 → le baume (publié) devient « Meilleure vente ».
-- Le sérum, non publié, n'apparaît jamais, même à 3 unités (2 nettes après retour + 1).
select public.enregistrer_vente(jsonb_build_object('cle_idempotence', 'cs-vente-F',
  'lignes', jsonb_build_array(jsonb_build_object('variante_id', pg_temp.id('cache'), 'quantite', 1)),
  'paiements', jsonb_build_array(jsonb_build_object('mode', 'especes', 'montant_fcfa', 8000))));
reset role;
set local role anon;
do $$ begin
  assert (select count(*) from public.meilleures_ventes() m
          where m = (select produit_id from public.variantes where id = pg_temp.id('visible'))) = 1, 'baume : badge (boutique + en ligne)';
  assert (select count(*) from public.meilleures_ventes() m
          where m = (select produit_id from public.variantes where id = pg_temp.id('cache'))) = 0, 'produit non publié : jamais de badge';
  assert (select count(*) from public.meilleures_ventes()) <= 3, 'trois au plus';
end $$;
select pg_temp.attendre_erreur('select * from private.lignes_vendues', 'permission denied');
select pg_temp.attendre_erreur('select * from private.restes_a_encaisser', 'permission denied');
reset role;
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000024a1';
-- Annulation du versement (pour l'inventaire ci-dessous) : la commande redevient due en entier.
select public.annuler_paiement(pg_temp.id('versement'), 'Test caisse : annulation', 'cs-annulation-versement');
do $$ begin
  assert pg_temp.ecart('accueil2', '{ventes,a_encaisser_fcfa}')
    = (select total_fcfa from public.commandes where id = pg_temp.id('commande')), 'versement annulé : total dû';
end $$;

-- ===========================================================================
-- Une seule définition : les vues et la table des ventes concordent
-- ===========================================================================
reset role;
do $$ begin
  -- Badge : uniquement des identifiants de produits, aucune donnée financière.
  assert pg_get_function_result('public.meilleures_ventes()'::regprocedure) = 'SETOF uuid', 'badge : identifiants seulement';
  assert has_function_privilege('anon', 'public.meilleures_ventes()', 'execute'), 'badge public';
  assert not has_table_privilege('anon', 'private.lignes_vendues', 'select')
     and not has_table_privilege('authenticated', 'private.restes_a_encaisser', 'select'), 'vues internes fermées';
  -- Reste à encaisser = ce que les fonctions de paiement considèrent comme dû :
  -- reste nul ⇔ « payé », reste positif ⇔ « non payé » ou « partiel ».
  assert not exists (
    select 1 from private.restes_a_encaisser r
    left join public.commandes o on r.source = 'en_ligne' and o.id = r.document_id
    left join public.ventes v on r.source = 'boutique' and v.id = r.document_id
    where r.du_fcfa > 0 and coalesce(o.statut_paiement, v.statut_paiement) in ('non_paye', 'partiel', 'paye')
      and (r.reste_fcfa = 0) <> (coalesce(o.statut_paiement, v.statut_paiement) = 'paye')), 'reste = statut de paiement';
  assert not exists (select 1 from private.restes_a_encaisser where reste_fcfa < 0 or reste_fcfa > du_fcfa), 'reste entre 0 et le dû';
  assert (select reste_fcfa from private.restes_a_encaisser where document_id = pg_temp.id('venteC')) = 3000, 'vente C : 3 000';
  -- Net d'une vente = total − montant retourné (même arrondi que retourner_vente).
  assert not exists (
    select 1 from public.ventes v
    left join private.ventes_reconnues r on r.source = 'boutique' and r.document_id = v.id
    where v.statut = 'validee' and coalesce(r.ca_fcfa, 0) <> v.total_fcfa - v.montant_retourne_fcfa), 'ventes : net = total − retourné';
  assert not exists (select 1 from private.ventes_reconnues r join public.ventes v on v.id = r.document_id where v.statut = 'annulee'), 'annulées exclues';
  assert (select ca_fcfa from private.ventes_reconnues where document_id = pg_temp.id('venteA')) = 14667, 'vente A : 14 667';
  -- Commandes : même calcul qu'avant la migration.
  assert not exists (
    select 1 from public.commandes o
    join private.ventes_reconnues r on r.source = 'en_ligne' and r.document_id = o.id
    where r.ca_fcfa <> (select sum(cl.total_ligne_fcfa - cl.quantite_retournee * cl.prix_unitaire_snapshot_fcfa)
                        from public.commande_lignes cl where cl.commande_id = o.id)), 'commandes : même CA';
  -- Arrondi : retours successifs d'une ligne = net exact, au franc près.
  assert private.net_apres_retours(10000, 3, 0) = 10000 and private.net_apres_retours(10000, 3, 1) = 6667
     and private.net_apres_retours(10000, 3, 2) = 3333 and private.net_apres_retours(10000, 3, 3) = 0, 'arrondi';
  assert private.net_apres_retours(0, 5, 2) = 0, 'ligne offerte';
  -- Les types de vente comptés par vue_stock et tableau_stock sont ceux que posent les fonctions de vente.
  assert (select count(*) from pg_views where schemaname = 'public' and viewname = 'vue_stock'
          and definition like '%''vente_comptoir''%') = 1, 'vue_stock : vente_comptoir';
  assert (select prosrc like '%''vente'', ''vente_comptoir'', ''retour''%' from pg_proc where oid = 'public.tableau_stock()'::regprocedure), 'tableau_stock : vente_comptoir';
end $$;

-- ===========================================================================
-- Droits
-- ===========================================================================
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000024a3';
select pg_temp.attendre_erreur('select * from public.articles_caisse()', 'ACCES_REFUSE');
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000024a4';
select pg_temp.attendre_erreur('select * from public.articles_caisse()', 'ACCES_REFUSE');
select pg_temp.attendre_erreur('select * from private.lignes_vendues', 'permission denied');
select pg_temp.attendre_erreur('select * from private.ventes_reconnues', 'permission denied');
reset role;
set local role anon;
select pg_temp.attendre_erreur('select * from public.articles_caisse()', 'permission denied');
reset role;

-- ===========================================================================
-- Inventaire d'ouverture en cours : articles pas encore comptés signalés
-- ===========================================================================
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000024a1';
select public.annuler_commande(id, 'Test caisse : avant inventaire') from public.commandes where statut in ('nouvelle', 'confirmee');
select public.ouvrir_inventaire_ouverture('cs-ouverture-inventaire');
do $$ begin
  assert pg_temp.article('cache') ->> 'en_inventaire' = 'true', 'en inventaire tant que non compté';
  assert (select count(*) from public.articles_caisse() where en_inventaire)
       = (select count(*) from public.articles_caisse() where variante_id = any(public.inventaire_ouverture_a_compter())), 'même liste que l''inventaire';
end $$;
select public.saisir_inventaire_ouverture(jsonb_build_object('variante_id', pg_temp.id('cache'), 'quantite', 7,
  'cout_unitaire_fcfa', 4000, 'cle_idempotence', 'cs-saisie-inventaire'));
do $$ begin
  assert pg_temp.article('cache') ->> 'en_inventaire' = 'false', 'compté : vendable à nouveau';
end $$;

select 'TESTS CAISSE ET STATISTIQUES PASSÉS' as resultat;
rollback;
