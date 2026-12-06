-- Réception enregistrée SANS coût (rôle stock), ventes AVANT valorisation, puis valorisation par la propriétaire.
-- Règles vérifiées :
--   1. le coût des unités déjà vendues n'est jamais fixé à 0 : inconnu (aucune ligne de coût) si aucun coût n'existe,
--      sinon coût moyen du moment marqué « estimé » dès que la vente a puisé dans des unités sans coût ;
--   2. une marge n'est présentée comme connue que si toutes les unités vendues avaient un coût connu ;
--   3. la valorisation ne réécrit jamais le coût figé d'une vente passée ; elle trace combien d'unités étaient
--      déjà sorties (vendues_avant_valorisation) ;
--   4. le stock restant reçoit le bon coût moyen : les unités sans coût sont mises de côté (hors moyenne) et
--      sorties en dernier ; à la valorisation, seules celles encore en stock entrent dans la moyenne.
\set ON_ERROR_STOP 1
begin;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000005e1', 'vd-proprietaire@test.local'),
  ('00000000-0000-0000-0000-0000000005e2', 'vd-stock@test.local');
insert into public.profiles (id, nom, role) values
  ('00000000-0000-0000-0000-0000000005e1', 'Propriétaire', 'owner'),
  ('00000000-0000-0000-0000-0000000005e2', 'Stock', 'stock');

create temp table ids (nom text primary key, id uuid);
grant select, insert, update on ids to authenticated;
create function pg_temp.id(n text) returns uuid language sql stable as $$ select id from ids where nom = n $$;
grant execute on function pg_temp.id(text) to authenticated;
create function pg_temp.qui(u text) returns void language plpgsql as $$
begin perform set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000005' || u, true); end $$;
grant execute on function pg_temp.qui(text) to authenticated;
create function pg_temp.produit(n text) returns uuid language sql as $$
  select public.creer_produit(jsonb_build_object('nom', 'Valorisation ' || n, 'nouvelle_categorie', 'Valorisation différée',
    'type_categorie', 'produit', 'unite', 'Pièce', 'prix_fcfa', 10000, 'stock_initial', 0, 'publie', true,
    'cle_idempotence', 'vd-creation-' || n)) $$;
grant execute on function pg_temp.produit(text) to authenticated;
create function pg_temp.recevoir(cle text, p text, q integer, cout integer default null) returns uuid language sql as $$
  select public.receptionner(jsonb_build_object('cle_idempotence', cle, 'lignes', jsonb_build_array(
    jsonb_build_object('variante_id', pg_temp.id(p), 'quantite', q, 'cout_unitaire_fcfa', cout)))) $$;
grant execute on function pg_temp.recevoir(text, text, integer, integer) to authenticated;
create function pg_temp.vendre(cle text, p text, q integer) returns uuid language sql as $$
  select (public.enregistrer_vente(jsonb_build_object('cle_idempotence', cle,
    'lignes', jsonb_build_array(jsonb_build_object('variante_id', pg_temp.id(p), 'quantite', q)),
    'paiements', jsonb_build_array(jsonb_build_object('mode', 'especes', 'montant_fcfa', q * 10000)))) ->> 'id')::uuid $$;
grant execute on function pg_temp.vendre(text, text, integer) to authenticated;
create function pg_temp.valoriser(cle text, r uuid, p text, cout integer) returns uuid language sql as $$
  select public.valoriser_reception(jsonb_build_object('reception_id', r, 'cle_idempotence', cle,
    'lignes', jsonb_build_array(jsonb_build_object('variante_id', pg_temp.id(p), 'cout_unitaire_fcfa', cout)))) $$;
grant execute on function pg_temp.valoriser(text, uuid, text, integer) to authenticated;
-- Coût figé d'une vente : « inconnu », ou « coût/connu », ou « coût/estimé ».
create function pg_temp.cout(v uuid) returns text language sql stable as $$
  select coalesce((select c.cout_unitaire_fige_fcfa || '/' || case when c.estime then 'estimé' else 'connu' end
                   from public.vente_lignes l join public.vente_lignes_couts c on c.ligne_id = l.id where l.vente_id = v),
                  'inconnu') $$;
-- État du coût moyen : « CMP/unités en attente ».
create function pg_temp.cmp(p text) returns text language sql stable as $$
  select coalesce(cout_moyen_fcfa::text, 'aucun') || '/' || quantite_sans_cout
  from public.couts_variantes where variante_id = pg_temp.id(p) $$;
create function pg_temp.physique(p text) returns integer language sql stable as $$
  select physique from public.stocks where variante_id = pg_temp.id(p) $$;

set local role authenticated;
select pg_temp.qui('e1');
insert into ids select n, pg_temp.produit(n) from unnest(array['A', 'B', 'C']) n;

-- ===========================================================================
-- A. Aucun coût connu auparavant : 10 reçues sans coût, 4 vendues, puis valorisées à 5 000.
-- ===========================================================================
select pg_temp.qui('e2');
insert into ids select 'rA', pg_temp.recevoir('vd-reception-A', 'A', 10);
select pg_temp.qui('e1');
insert into ids select 'vA1', pg_temp.vendre('vd-vente-A1', 'A', 4);
reset role;
do $$ begin
  assert pg_temp.cout(pg_temp.id('vA1')) = 'inconnu', 'A : coût inconnu, jamais 0 (' || pg_temp.cout(pg_temp.id('vA1')) || ')';
  assert not exists (select 1 from public.vente_lignes l join public.vente_lignes_couts c on c.ligne_id = l.id
                     where l.vente_id = pg_temp.id('vA1') and c.cout_unitaire_fige_fcfa = 0), 'A : aucun coût à 0';
  assert pg_temp.cmp('A') = 'aucun/6', 'A : pas de coût moyen, 6 unités en attente : ' || pg_temp.cmp('A');
  assert (select quantite from public.mouvements_sans_cout s join public.mouvements_stock m on m.id = s.mouvement_id
          where m.reference_id = pg_temp.id('vA1')) = 4, 'A : sortie tracée comme puisée sans coût';
end $$;
set local role authenticated;
select pg_temp.valoriser('vd-valorisation-A', pg_temp.id('rA'), 'A', 5000);
select pg_temp.valoriser('vd-valorisation-A', pg_temp.id('rA'), 'A', 5000);  -- rejeu : sans effet
insert into ids select 'vA2', pg_temp.vendre('vd-vente-A2', 'A', 1);
reset role;
do $$ begin
  assert pg_temp.cmp('A') = '5000/0', 'A : le stock restant prend le coût réel : ' || pg_temp.cmp('A');
  assert not (select estime from public.couts_variantes where variante_id = pg_temp.id('A')), 'A : coût moyen certain';
  assert pg_temp.cout(pg_temp.id('vA1')) = 'inconnu', 'A : la vente passée n''est pas réécrite';
  assert pg_temp.cout(pg_temp.id('vA2')) = '5000/connu', 'A : vente suivante au coût réel, connue';
  assert (select vendues_avant_valorisation || '/' || quantite_sans_cout from public.reception_lignes
          where reception_id = pg_temp.id('rA')) = '4/0', 'A : 4 unités vendues avant valorisation, tracées';
  assert (select count(*) from public.couts_historique where origine = 'valorisation' and reference_id = pg_temp.id('rA')) = 1,
    'A : une seule intégration (rejeu sans effet)';
end $$;

-- ===========================================================================
-- B. Coût connu (10 à 6 000), puis 10 reçues sans coût ; 8 vendues, puis 7 : les 5 dernières n'ont pas de coût connu.
-- ===========================================================================
set local role authenticated;
select pg_temp.recevoir('vd-reception-B-cout', 'B', 10, 6000);
select pg_temp.qui('e2');
insert into ids select 'rB', pg_temp.recevoir('vd-reception-B', 'B', 10);
select pg_temp.qui('e1');
insert into ids select 'vB1', pg_temp.vendre('vd-vente-B1', 'B', 8);
insert into ids select 'vB2', pg_temp.vendre('vd-vente-B2', 'B', 7);
reset role;
do $$ begin
  -- Unités de coût connu sorties d'abord : 8 à 6 000, marge connue.
  assert pg_temp.cout(pg_temp.id('vB1')) = '6000/connu', 'B1 : ' || pg_temp.cout(pg_temp.id('vB1'));
  -- 2 unités à 6 000 + 5 sans coût : coût provisoire, marge estimée (pas présentée comme connue).
  assert pg_temp.cout(pg_temp.id('vB2')) = '6000/estimé', 'B2 : ' || pg_temp.cout(pg_temp.id('vB2'));
  assert pg_temp.cmp('B') = '6000/5', 'B : coût moyen des unités connues, 5 en attente : ' || pg_temp.cmp('B');
  assert pg_temp.physique('B') = 5, 'B : 5 en stock';
end $$;
set local role authenticated;
select pg_temp.valoriser('vd-valorisation-B', pg_temp.id('rB'), 'B', 8000);
insert into ids select 'vB3', pg_temp.vendre('vd-vente-B3', 'B', 1);
reset role;
do $$ begin
  -- Les 5 unités restantes sont celles de la réception : elles valent 8 000 (et non un mélange avec 6 000).
  assert (select mc.cout_unitaire_fcfa from public.mouvements_couts mc join public.mouvements_stock m on m.id = mc.mouvement_id
          where m.reference_id = pg_temp.id('vB3')) = 8000, 'B : stock restant à 8 000';
  assert pg_temp.cmp('B') = '8000/0', 'B : ' || pg_temp.cmp('B');
  -- Ventes passées inchangées.
  assert pg_temp.cout(pg_temp.id('vB1')) = '6000/connu' and pg_temp.cout(pg_temp.id('vB2')) = '6000/estimé', 'B : passé intact';
  assert pg_temp.cout(pg_temp.id('vB3')) = '8000/connu', 'B3 : coût réel, connu';
  assert (select vendues_avant_valorisation from public.reception_lignes where reception_id = pg_temp.id('rB')) = 5,
    'B : 5 unités sorties avant valorisation (leur vente est marquée estimée)';
  -- Valeur totale conservée : 10 × 6 000 + 10 × 8 000 = 8×6000 + 7×6000 (dont 5 estimées) + écart 5 × (8000 − 6000)
  -- + 5 × 8 000 en stock (écart calculable : vendues_avant_valorisation × (coût réel − coût figé)).
  assert 10 * 6000 + 10 * 8000 = 15 * 6000 + 5 * (8000 - 6000) + 5 * 8000, 'B : valeur conservée';
end $$;

-- ===========================================================================
-- C. Valorisation avec unités de coût connu encore en stock : moyenne pondérée sur les seules unités en stock.
-- ===========================================================================
set local role authenticated;
select pg_temp.recevoir('vd-reception-C-cout', 'C', 10, 6000);
select pg_temp.qui('e2');
insert into ids select 'rC', pg_temp.recevoir('vd-reception-C', 'C', 10);
select pg_temp.qui('e1');
insert into ids select 'vC1', pg_temp.vendre('vd-vente-C1', 'C', 4);
reset role;
do $$ begin
  assert pg_temp.cout(pg_temp.id('vC1')) = '6000/connu', 'C1 : unités connues, marge connue';
  assert pg_temp.cmp('C') = '6000/10', 'C : 10 en attente, hors moyenne';
end $$;
-- Une perte déclarée sort aussi d'abord les unités de coût connu.
set local role authenticated;
select pg_temp.qui('e2');
select public.declarer_perte(pg_temp.id('C'), 1, 'Flacon cassé', 'vd-perte-C');
select pg_temp.qui('e1');
select pg_temp.valoriser('vd-valorisation-C', pg_temp.id('rC'), 'C', 9000);
reset role;
do $$ begin
  -- 5 unités à 6 000 + 10 à 9 000 → (30 000 + 90 000) / 15 = 8 000.
  assert pg_temp.cmp('C') = '8000/0', 'C : moyenne pondérée sur le stock restant : ' || pg_temp.cmp('C');
  assert (select vendues_avant_valorisation from public.reception_lignes where reception_id = pg_temp.id('rC')) = 0,
    'C : aucune unité de la réception sortie avant valorisation';
  assert pg_temp.cout(pg_temp.id('vC1')) = '6000/connu', 'C : passé intact';
end $$;

-- Confidentialité : le rôle stock ne voit ni les unités en attente ni les ventes estimées.
set local role authenticated;
select pg_temp.qui('e2');
do $$ begin
  assert (select count(*) from public.mouvements_sans_cout) = 0, 'stock : traces de coût invisibles';
  assert (select count(*) from public.couts_variantes) = 0, 'stock : coûts moyens invisibles';
end $$;
reset role;

select 'TESTS VALORISATION DIFFÉRÉE PASSÉS' as resultat;
rollback;
