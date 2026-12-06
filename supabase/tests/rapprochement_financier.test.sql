-- Rapprochement financier PAR PÉRIODE (règle de la future page finances).
-- Le chiffre d'affaires et l'argent ne tombent pas à la même date : une vente de novembre peut être payée
-- en partie en novembre et soldée en décembre ; une commande en ligne peut être payée avant son expédition.
-- On ne pose donc JAMAIS « CA − encaissé = reste dû » sur une période. On distingue :
--   CA(période)            = ventes boutique datées de la période (date_vente)
--                          + commandes en ligne expédiées dans la période (livraisons.expediee_at)
--                          − retours et annulations de ventes à LEUR date (vente_retours.created_at)
--                          − retours de commandes à LEUR date (commande_retours.created_at)
--                            (une commande ne s'annule qu'avant expédition : elle n'entre jamais dans le CA)
--   Encaissements(période)  = paiements valides « encaissement » reçus dans la période (recu_at)
--   Remboursements(période) = paiements valides « remboursement » effectués dans la période (recu_at)
--   Solde d'un document à une date = CA reconnu avant cette date − (encaissé − remboursé) avant cette date
--     > 0 : créance (la cliente doit encore)       < 0 : avance (argent reçu, rien encore facturé ou trop-perçu)
-- Seule identité vraie sur toute période :
--   (créances − avances)(fin) − (créances − avances)(début) = CA − encaissements + remboursements.
-- Les dates passées sont saisies comme le ferait un téléphone hors ligne (date_vente, recu_at : 30 jours au plus) ;
-- seule la date d'expédition d'une commande, sans paramètre, est antidatée directement (test uniquement).
\set ON_ERROR_STOP 1
begin;

insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000003c1', 'r-proprietaire@test.local');
insert into public.profiles (id, nom, role) values ('00000000-0000-0000-0000-0000000003c1', 'Propriétaire', 'owner');

create temp table ids (nom text primary key, id uuid);
grant select, insert, update on ids to authenticated, anon;
create function pg_temp.id(n text) returns uuid language sql stable as $$ select id from ids where nom = n $$;
grant execute on function pg_temp.id(text) to anon, authenticated;
create temp table bornes as select now() - interval '25 days' as d1, now() - interval '10 days' as d2, now() + interval '1 day' as d3;
grant select on bornes to anon, authenticated;
create function pg_temp.il_y_a(j integer) returns text language sql stable as $$ select (now() - make_interval(days => j))::text $$;
grant execute on function pg_temp.il_y_a(integer) to authenticated;

-- Indicateurs, limités aux documents du scénario (la base de test contient d'autres données).
create function pg_temp.ventes() returns uuid[] language sql stable as $$
  select array_agg(id) from ids where nom like 'V%' $$;
create function pg_temp.commandes() returns uuid[] language sql stable as $$
  select array_agg(id) from ids where nom like 'C%' $$;
create function pg_temp.ca(du timestamptz, au timestamptz) returns bigint language sql stable as $$
  select coalesce((select sum(total_fcfa) from public.ventes
                   where id = any (pg_temp.ventes()) and date_vente >= du and date_vente < au), 0)
       - coalesce((select sum(montant_fcfa) from public.vente_retours
                   where vente_id = any (pg_temp.ventes()) and created_at >= du and created_at < au), 0)
       + coalesce((select sum(c.total_fcfa) from public.commandes c
                   join (select commande_id, min(expediee_at) as le from public.livraisons group by commande_id) l
                     on l.commande_id = c.id
                   where c.id = any (pg_temp.commandes()) and l.le >= du and l.le < au), 0)
       - coalesce((select sum(montant_fcfa) from public.commande_retours
                   where commande_id = any (pg_temp.commandes()) and created_at >= du and created_at < au), 0) $$;
create function pg_temp.argent(sens text, du timestamptz, au timestamptz) returns bigint language sql stable as $$
  select coalesce(sum(montant_fcfa), 0) from public.paiements
  where statut = 'valide' and paiements.sens = argent.sens and recu_at >= du and recu_at < au
    and (vente_id = any (pg_temp.ventes()) or commande_id = any (pg_temp.commandes())) $$;
-- Solde de chaque document à la date a : CA reconnu avant a − argent net reçu avant a.
create function pg_temp.soldes(a timestamptz) returns table (doc uuid, solde bigint) language sql stable as $$
  with docs as (
    select unnest(pg_temp.ventes()) as doc, 'v' as k union all select unnest(pg_temp.commandes()), 'c'
  )
  select d.doc,
    case d.k
      when 'v' then
        coalesce((select total_fcfa from public.ventes where id = d.doc and date_vente < a), 0)
        - coalesce((select sum(montant_fcfa) from public.vente_retours where vente_id = d.doc and created_at < a), 0)
      else
        coalesce((select c.total_fcfa from public.commandes c where c.id = d.doc
                  and (select min(expediee_at) from public.livraisons where commande_id = d.doc) < a), 0)
        - coalesce((select sum(montant_fcfa) from public.commande_retours where commande_id = d.doc and created_at < a), 0)
    end
    - coalesce((select sum(case sens when 'encaissement' then montant_fcfa else -montant_fcfa end) from public.paiements
                where statut = 'valide' and recu_at < a and (vente_id = d.doc or commande_id = d.doc)), 0)
  from docs d $$;
create function pg_temp.creances(a timestamptz) returns bigint language sql stable as $$
  select coalesce(sum(solde), 0) from pg_temp.soldes(a) where solde > 0 $$;
create function pg_temp.avances(a timestamptz) returns bigint language sql stable as $$
  select coalesce(-sum(solde), 0) from pg_temp.soldes(a) where solde < 0 $$;

create function pg_temp.commande(cle text, n integer) returns uuid language sql as $$
  select (public.creer_commande(jsonb_build_object(
    'cle_idempotence', cle,
    'cliente', jsonb_build_object('nom', 'Cliente ' || cle, 'telephone', '+23769000' || lpad((abs(hashtext(cle)) % 10000)::text, 4, '0')),
    'adresse', jsonb_build_object('ville_id', (select id from public.villes where nom = 'Douala'),
      'quartier', 'Akwa', 'point_de_repere', 'Rond-point'),
    'lignes', jsonb_build_array(jsonb_build_object('variante_id', pg_temp.id('p'), 'quantite', n))
  )) ->> 'id')::uuid $$;
grant execute on function pg_temp.commande(text, integer) to anon;
create function pg_temp.payer(cle text, cible text, id uuid, montant integer, sens text, jours integer) returns void language sql as $$
  select public.ajouter_paiement(jsonb_build_object(cible, id, 'mode', 'especes', 'montant_fcfa', montant, 'sens', sens,
    'reference', case when sens = 'remboursement' then 'Remboursement' end,
    'recu_at', case when jours > 0 then pg_temp.il_y_a(jours) end, 'cle_idempotence', cle)) $$;
grant execute on function pg_temp.payer(text, text, uuid, integer, text, integer) to authenticated;

-- ---------------------------------------------------------------------------
-- Préparation (propriétaire) : produit à 10 000 FCFA, 50 unités.
-- ---------------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000003c1';
insert into ids select 'p', public.creer_produit(jsonb_build_object(
  'nom', 'Produit rapprochement', 'nouvelle_categorie', 'Rapprochement', 'type_categorie', 'produit',
  'unite', 'Pièce', 'prix_fcfa', 10000, 'stock_initial', 0, 'publie', true, 'cle_idempotence', 'rf-creation-p'));
select public.receptionner(jsonb_build_object('cle_idempotence', 'rf-reception-p',
  'lignes', jsonb_build_array(jsonb_build_object('variante_id', pg_temp.id('p'), 'quantite', 50, 'cout_unitaire_fcfa', 6000))));

-- Période 1 (il y a 25 à 10 jours) -------------------------------------------
-- V1 : 3 unités il y a 20 jours, 10 000 reçus le jour même (le solde viendra en période 2).
insert into ids select 'V1', (public.enregistrer_vente(jsonb_build_object('cle_idempotence', 'rf-vente-V1', 'nom_client', 'Awa',
  'date_vente', pg_temp.il_y_a(20), 'lignes', jsonb_build_array(jsonb_build_object('variante_id', pg_temp.id('p'), 'quantite', 3)),
  'paiements', jsonb_build_array(jsonb_build_object('mode', 'especes', 'montant_fcfa', 10000)))) ->> 'id')::uuid;
-- V2 : 2 unités payées il y a 20 jours (1 sera retournée en période 2).
insert into ids select 'V2', (public.enregistrer_vente(jsonb_build_object('cle_idempotence', 'rf-vente-V2',
  'date_vente', pg_temp.il_y_a(20), 'lignes', jsonb_build_array(jsonb_build_object('variante_id', pg_temp.id('p'), 'quantite', 2)),
  'paiements', jsonb_build_array(jsonb_build_object('mode', 'especes', 'montant_fcfa', 20000)))) ->> 'id')::uuid;
-- V3 : 1 unité payée il y a 20 jours (annulée en période 2).
insert into ids select 'V3', (public.enregistrer_vente(jsonb_build_object('cle_idempotence', 'rf-vente-V3',
  'date_vente', pg_temp.il_y_a(20), 'lignes', jsonb_build_array(jsonb_build_object('variante_id', pg_temp.id('p'), 'quantite', 1)),
  'paiements', jsonb_build_array(jsonb_build_object('mode', 'especes', 'montant_fcfa', 10000)))) ->> 'id')::uuid;
reset role;
set local role anon;
insert into ids select 'C1', pg_temp.commande('rf-commande-C1', 1);
insert into ids select 'C2', pg_temp.commande('rf-commande-C2', 2);
insert into ids select 'C3', pg_temp.commande('rf-commande-C3', 1);
reset role;
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000003c1';
select public.confirmer_commande(pg_temp.id(c)) from unnest(array['C1', 'C2', 'C3']) c;
-- C1 payée d'avance il y a 15 jours ; C2 acompte de 5 000 ; C3 payée d'avance (annulée en période 2).
select pg_temp.payer('rf-paiement-C1', 'commande_id', pg_temp.id('C1'), 10000, 'encaissement', 15);
select pg_temp.payer('rf-paiement-C2-acompte', 'commande_id', pg_temp.id('C2'), 5000, 'encaissement', 15);
select pg_temp.payer('rf-paiement-C3', 'commande_id', pg_temp.id('C3'), 10000, 'encaissement', 15);
-- C2 expédiée il y a 12 jours (date antidatée : test uniquement), puis livrée.
select public.expedier_commande(pg_temp.id('C2'));
reset role;
update public.livraisons set expediee_at = now() - interval '12 days' where commande_id = pg_temp.id('C2');
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000003c1';
select public.livrer_commande(pg_temp.id('C2'));

-- Période 2 (aujourd'hui) -----------------------------------------------------
-- V1 soldée ; V2 : 1 unité retournée et remboursée ; V3 annulée (tardive, propriétaire) et remboursée.
select pg_temp.payer('rf-paiement-V1-solde', 'vente_id', pg_temp.id('V1'), 20000, 'encaissement', 0);
select public.retourner_vente(jsonb_build_object('vente_id', pg_temp.id('V2'), 'motif', 'Retour cliente', 'cle_idempotence', 'rf-retour-V2',
  'mode_remboursement', 'especes', 'lignes', jsonb_build_array(jsonb_build_object(
    'ligne_id', (select id from public.vente_lignes where vente_id = pg_temp.id('V2')), 'quantite', 1, 'remis_en_stock', true))));
select public.annuler_vente(pg_temp.id('V3'), 'Erreur de saisie', 'rf-annulation-V3', 'especes');
-- C1 expédiée aujourd'hui (le CA entre maintenant, l'argent était là depuis 15 jours).
select public.expedier_commande(pg_temp.id('C1'));
-- C2 soldée, puis 1 unité retournée et remboursée.
select pg_temp.payer('rf-paiement-C2-solde', 'commande_id', pg_temp.id('C2'), 15000, 'encaissement', 0);
select public.retourner_commande(pg_temp.id('C2'),
  jsonb_build_array(jsonb_build_object('variante_id', pg_temp.id('p'), 'quantite', 1, 'revendable', false)), 'Flacon ouvert');
select pg_temp.payer('rf-remboursement-C2', 'commande_id', pg_temp.id('C2'), 10000, 'remboursement', 0);
-- C3 annulée avant expédition, puis remboursée.
select public.annuler_commande(pg_temp.id('C3'), 'Cliente injoignable');
select pg_temp.payer('rf-remboursement-C3', 'commande_id', pg_temp.id('C3'), 10000, 'remboursement', 0);
reset role;

-- ---------------------------------------------------------------------------
-- Vérifications
-- ---------------------------------------------------------------------------
do $$
declare
  b bornes := (select x from bornes x);
  p record;
begin
  -- Période 1 : CA 30 000 + 20 000 + 10 000 (V1 V2 V3) + 20 000 (C2 expédiée) ; C1 et C3 payées mais non expédiées.
  assert pg_temp.ca(b.d1, b.d2) = 80000, 'CA P1 ' || pg_temp.ca(b.d1, b.d2);
  assert pg_temp.argent('encaissement', b.d1, b.d2) = 65000, 'encaissements P1 ' || pg_temp.argent('encaissement', b.d1, b.d2);
  assert pg_temp.argent('remboursement', b.d1, b.d2) = 0, 'remboursements P1';
  -- Fin de P1 : V1 doit 20 000, C2 doit 15 000 → créances 35 000 ; C1 et C3 ont payé d'avance → avances 20 000.
  assert pg_temp.creances(b.d2) = 35000, 'créances fin P1 ' || pg_temp.creances(b.d2);
  assert pg_temp.avances(b.d2) = 20000, 'avances fin P1 ' || pg_temp.avances(b.d2);
  -- Période 2 : C1 expédiée +10 000 ; retour V2 −10 000 ; annulation V3 −10 000 ; retour C2 (non revendable) −10 000.
  assert pg_temp.ca(b.d2, b.d3) = -20000, 'CA P2 ' || pg_temp.ca(b.d2, b.d3);
  assert pg_temp.argent('encaissement', b.d2, b.d3) = 35000, 'encaissements P2';
  assert pg_temp.argent('remboursement', b.d2, b.d3) = 40000, 'remboursements P2';
  assert pg_temp.creances(b.d3) = 0 and pg_temp.avances(b.d3) = 0, 'tout est réglé en fin de P2';
  -- Le reste dû des ventes et des commandes (tables) concorde avec les créances calculées aujourd'hui.
  assert (select coalesce(sum(total_fcfa - montant_retourne_fcfa - encaisse_fcfa), 0) from public.ventes
          where id = any (pg_temp.ventes()) and statut = 'validee') = 0, 'reste dû des ventes';
  -- La formule « CA − encaissé = reste dû » est FAUSSE par période (80 000 − 65 000 = 15 000 ≠ 35 000 de créances)…
  assert pg_temp.ca(b.d1, b.d2) - pg_temp.argent('encaissement', b.d1, b.d2) <> pg_temp.creances(b.d2), 'pas de règle par période';
  -- … seule tient la variation du solde net (créances − avances), période par période et sur l'ensemble.
  for p in select * from (values (b.d1, b.d2), (b.d2, b.d3), (b.d1, b.d3)) v(du, au) loop
    assert (pg_temp.creances(p.au) - pg_temp.avances(p.au)) - (pg_temp.creances(p.du) - pg_temp.avances(p.du))
         = pg_temp.ca(p.du, p.au) - pg_temp.argent('encaissement', p.du, p.au) + pg_temp.argent('remboursement', p.du, p.au),
      'rapprochement ' || p.du || ' → ' || p.au;
  end loop;
  -- Les retours de commandes sont datés (y compris non revendables) ; une commande annulée n'entre jamais dans le CA.
  assert (select count(*) || '/' || sum(montant_fcfa) from public.commande_retours where commande_id = pg_temp.id('C2')) = '1/10000',
    'retour de commande daté';
  assert not exists (select 1 from public.livraisons where commande_id = pg_temp.id('C3') and expediee_at is not null), 'C3 jamais expédiée';
  assert (select statut from public.commandes where id = pg_temp.id('C3')) = 'annulee', 'C3 annulée';
  -- Un paiement annulé (erreur de saisie) ne compte ni comme encaissement ni comme remboursement.
  assert not exists (select 1 from public.paiements where statut = 'annule'
                     and (vente_id = any (pg_temp.ventes()) or commande_id = any (pg_temp.commandes()))), 'aucun paiement annulé ici';
end $$;

-- Un paiement annulé sort des encaissements de sa période, et la créance réapparaît.
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000003c1';
select public.annuler_paiement((select id from public.paiements where cle_idempotence = 'rf-paiement-V1-solde'),
  'Erreur de saisie', 'rf-annul-paiement-V1');
reset role;
do $$
declare b bornes := (select x from bornes x);
begin
  assert pg_temp.argent('encaissement', b.d2, b.d3) = 15000, 'encaissements P2 sans le paiement annulé';
  assert pg_temp.creances(b.d3) = 20000, 'V1 doit de nouveau 20 000';
  assert (pg_temp.creances(b.d3) - pg_temp.avances(b.d3)) - (pg_temp.creances(b.d2) - pg_temp.avances(b.d2))
       = pg_temp.ca(b.d2, b.d3) - pg_temp.argent('encaissement', b.d2, b.d3) + pg_temp.argent('remboursement', b.d2, b.d3),
    'rapprochement après annulation';
end $$;

select 'TESTS RAPPROCHEMENT FINANCIER PASSÉS' as resultat;
rollback;
