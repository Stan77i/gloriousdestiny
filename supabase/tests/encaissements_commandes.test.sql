-- Tests lot 2.0 — versements reçus sur les commandes en ligne (aucun paiement en ligne).
-- Partiel puis soldé, dépassement refusé, rejeu idempotent, référence obligatoire et unique pour Wave,
-- Orange Money et MTN MoMo, remboursement réservé à la propriétaire et à l'administration,
-- trop-perçu visible après annulation ou retour, lecture paiements_commande protégée.
\set ON_ERROR_STOP 1
begin;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000020a1', 'l20-proprietaire@test.local'),
  ('00000000-0000-0000-0000-0000000020a2', 'l20-admin@test.local'),
  ('00000000-0000-0000-0000-0000000020a3', 'l20-ventes@test.local'),
  ('00000000-0000-0000-0000-0000000020a4', 'l20-logistique@test.local'),
  ('00000000-0000-0000-0000-0000000020a5', 'l20-stock@test.local');
insert into public.profiles (id, nom, role) values
  ('00000000-0000-0000-0000-0000000020a1', 'Propriétaire L20', 'owner'),
  ('00000000-0000-0000-0000-0000000020a2', 'Admin L20', 'admin'),
  ('00000000-0000-0000-0000-0000000020a3', 'Vendeuse L20', 'ventes'),
  ('00000000-0000-0000-0000-0000000020a4', 'Livreur L20', 'logistique'),
  ('00000000-0000-0000-0000-0000000020a5', 'Stock L20', 'stock');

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
grant select, insert, update on ids to authenticated, anon;
create function pg_temp.id(n text) returns uuid language sql stable as $$ select id from ids where nom = n $$;
grant execute on function pg_temp.id(text) to anon, authenticated;
create function pg_temp.qui(r text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', case r
    when 'owner' then '00000000-0000-0000-0000-0000000020a1' when 'admin' then '00000000-0000-0000-0000-0000000020a2'
    when 'ventes' then '00000000-0000-0000-0000-0000000020a3' when 'logistique' then '00000000-0000-0000-0000-0000000020a4'
    else '00000000-0000-0000-0000-0000000020a5' end, true);
end $$;
grant execute on function pg_temp.qui(text) to authenticated;
create function pg_temp.commande(cle text, n integer) returns uuid language sql as $$
  select (public.creer_commande(jsonb_build_object(
    'cle_idempotence', cle,
    'cliente', jsonb_build_object('nom', 'Cliente ' || cle, 'telephone', '+23769100' || lpad((abs(hashtext(cle)) % 10000)::text, 4, '0')),
    'adresse', jsonb_build_object('ville_id', (select id from public.villes where nom = 'Douala'),
      'quartier', 'Akwa', 'point_de_repere', 'Rond-point'),
    'lignes', jsonb_build_array(jsonb_build_object('variante_id', pg_temp.id('p'), 'quantite', n))
  )) ->> 'id')::uuid $$;
grant execute on function pg_temp.commande(text, integer) to anon;
-- Versement : { commande, montant, mode, reference, sens, clé }.
create function pg_temp.verser(c text, montant integer, mode text, ref text, sens text, cle text) returns jsonb language sql as $$
  select public.ajouter_paiement(jsonb_build_object('commande_id', pg_temp.id(c), 'montant_fcfa', montant, 'mode', mode,
    'reference', ref, 'sens', sens, 'cle_idempotence', cle)) $$;
grant execute on function pg_temp.verser(text, integer, text, text, text, text) to authenticated;
create function pg_temp.etat(c text) returns jsonb language sql as $$ select public.paiements_commande(pg_temp.id(c)) $$;
grant execute on function pg_temp.etat(text) to authenticated, anon;

-- ---------------------------------------------------------------------------
-- 0. Données de référence et droits.
-- ---------------------------------------------------------------------------
do $$ begin
  assert (select string_agg(code || '=' || exige_reference, ',' order by code) from public.modes_paiement
          where code in ('autre', 'especes', 'mtn_momo', 'orange_money', 'virement', 'wave'))
    = 'autre=false,especes=false,mtn_momo=true,orange_money=true,virement=false,wave=true', 'références exigées';
  assert not has_function_privilege('anon', 'public.paiements_commande(uuid)', 'execute'), 'anon sans paiements_commande';
  assert has_function_privilege('authenticated', 'public.paiements_commande(uuid)', 'execute'), 'personnel : lecture';
  assert not has_function_privilege('anon', 'public.ajouter_paiement(jsonb)', 'execute'), 'anon sans ajouter_paiement';
  assert (select prosecdef and 'search_path=""' = any (proconfig) from pg_proc
          where oid = 'public.paiements_commande(uuid)'::regprocedure), 'security definer, search_path vide';
end $$;

-- Produit à 10 000 FCFA ; commande de 5 unités = 50 000 FCFA (livraison Douala gratuite).
set local role authenticated;
select pg_temp.qui('owner');
insert into ids select 'p', public.creer_produit(jsonb_build_object(
  'nom', 'Produit versements', 'nouvelle_categorie', 'Versements', 'type_categorie', 'produit',
  'unite', 'Pièce', 'prix_fcfa', 10000, 'stock_initial', 0, 'publie', true, 'cle_idempotence', 'l20-creation-p'));
select public.receptionner(jsonb_build_object('cle_idempotence', 'l20-reception-p',
  'lignes', jsonb_build_array(jsonb_build_object('variante_id', pg_temp.id('p'), 'quantite', 50, 'cout_unitaire_fcfa', 6000))));
reset role;
set local role anon;
insert into ids select 'A', pg_temp.commande('l20-commande-A', 5);
insert into ids select 'B', pg_temp.commande('l20-commande-B', 1);
insert into ids select 'C', pg_temp.commande('l20-commande-C', 5);
-- anon ne lit jamais les versements.
select pg_temp.attendre_erreur($$select pg_temp.etat('A')$$, 'permission denied');
select pg_temp.attendre_erreur(format($f$select public.ajouter_paiement(jsonb_build_object('commande_id', %L,
  'montant_fcfa', 1000, 'mode', 'especes', 'cle_idempotence', 'l20-anon-0001'))$f$, pg_temp.id('A')), 'permission denied');
reset role;
set local role authenticated;
select pg_temp.qui('ventes');
select public.confirmer_commande(pg_temp.id(c)) from unnest(array['A', 'B', 'C']) c;
do $$ begin
  assert (select total_fcfa from public.commandes where id = pg_temp.id('A')) = 50000, 'commande A : 50 000';
  assert (pg_temp.etat('A') ->> 'solde_fcfa')::integer = 50000 and (pg_temp.etat('A') ->> 'peut_encaisser')::boolean,
    'A : tout reste à recevoir';
end $$;

-- ---------------------------------------------------------------------------
-- 1. Versements successifs : 20 000 (partiel), 60 000 refusé, rejeu, 30 000 (payé).
-- ---------------------------------------------------------------------------
select pg_temp.attendre_erreur($$select pg_temp.verser('A', 20000, 'wave', null, null, 'l20-A-wave-sansref')$$,
  'VALIDATION: reference_paiement');
select pg_temp.attendre_erreur($$select pg_temp.verser('A', 20000, 'orange_money', '  ', null, 'l20-A-om-sansref')$$,
  'VALIDATION: reference_paiement');
select pg_temp.attendre_erreur($$select pg_temp.verser('A', 20000, 'mtn_momo', null, null, 'l20-A-momo-sansref')$$,
  'VALIDATION: reference_paiement');
select pg_temp.attendre_erreur($$select pg_temp.verser('A', 20000, 'mobile_money', 'MM-1', null, 'l20-A-mm-inactif')$$,
  'VALIDATION: mode_paiement');
select pg_temp.verser('A', 20000, 'wave', 'WV-TX-0001', null, 'l20-A-versement-1');
do $$ declare e jsonb := pg_temp.etat('A'); begin
  assert e ->> 'statut_paiement' = 'partiel', 'A : partiel';
  assert (e ->> 'recu_fcfa')::integer = 20000 and (e ->> 'solde_fcfa')::integer = 30000, 'A : reçu 20 000, solde 30 000';
  assert (select statut_paiement || '/' || montant_encaisse_fcfa from public.commandes where id = pg_temp.id('A')) = 'partiel/20000',
    'colonnes historiques synchronisées';
end $$;
-- Double clic / rejeu réseau : même clé, un seul versement.
select pg_temp.verser('A', 20000, 'wave', 'WV-TX-0001', null, 'l20-A-versement-1');
select pg_temp.verser('A', 20000, 'wave', 'WV-TX-0001', null, 'l20-A-versement-1');
do $$ begin
  assert (select count(*) from public.paiements where commande_id = pg_temp.id('A')) = 1, 'un seul versement malgré le rejeu';
  assert (pg_temp.etat('A') ->> 'recu_fcfa')::integer = 20000, 'toujours 20 000';
end $$;
-- Même clé pour une autre commande : conflit.
select pg_temp.attendre_erreur($$select pg_temp.verser('B', 20000, 'wave', 'WV-TX-0001', null, 'l20-A-versement-1')$$,
  'CONFLIT_IDEMPOTENCE');
-- Dépassement du solde (30 000) : refusé, rien n'est écrit.
select pg_temp.attendre_erreur($$select pg_temp.verser('A', 60000, 'especes', null, null, 'l20-A-trop-60000')$$,
  'dépasserait le montant dû');
select pg_temp.attendre_erreur($$select pg_temp.verser('A', 30001, 'especes', null, null, 'l20-A-trop-30001')$$,
  'dépasserait le montant dû');
do $$ begin
  assert (select count(*) from public.paiements where commande_id = pg_temp.id('A')) = 1, 'refus sans écriture';
end $$;
-- Complément par la logistique (à la livraison) : payé.
select pg_temp.qui('logistique');
select pg_temp.verser('A', 30000, 'especes', null, null, 'l20-A-versement-2');
do $$ declare e jsonb := pg_temp.etat('A'); begin
  assert e ->> 'statut_paiement' = 'paye', 'A : payé';
  assert (e ->> 'solde_fcfa')::integer = 0 and (e ->> 'trop_percu_fcfa')::integer = 0, 'A : soldé';
  assert not (e ->> 'peut_encaisser')::boolean, 'A : plus rien à recevoir';
  assert jsonb_array_length(e -> 'versements') = 2, 'A : deux versements listés';
  assert (e -> 'versements' -> 0 ->> 'auteur') = 'Vendeuse L20' and (e -> 'versements' -> 0 ->> 'reference') = 'WV-TX-0001'
     and (e -> 'versements' -> 1 ->> 'auteur') = 'Livreur L20', 'auteurs et références visibles';
  assert not (e ->> 'peut_rembourser')::boolean and not (e ->> 'peut_annuler')::boolean, 'logistique : ni remboursement ni annulation';
end $$;
select pg_temp.attendre_erreur($$select pg_temp.verser('A', 1, 'especes', null, null, 'l20-A-trop-1')$$, 'dépasserait le montant dû');

-- ---------------------------------------------------------------------------
-- 2. Référence Mobile Money : unique parmi les encaissements valides.
-- ---------------------------------------------------------------------------
select pg_temp.attendre_erreur($$select pg_temp.verser('B', 5000, 'wave', ' wv-tx-0001 ', null, 'l20-B-wave-doublon')$$,
  'REFERENCE_DEJA_UTILISEE');
-- Même numéro chez un autre opérateur : transaction différente, accepté.
select pg_temp.verser('B', 2000, 'orange_money', 'WV-TX-0001', null, 'l20-B-om-meme-numero');
-- Espèces, virement, autre : aucune règle d'unicité (référence libre, non obligatoire).
select pg_temp.verser('B', 1000, 'virement', 'VIR-1', null, 'l20-B-virement-1');
select pg_temp.verser('B', 1000, 'virement', 'VIR-1', null, 'l20-B-virement-2');
-- Un versement annulé (erreur de saisie) libère sa référence.
select pg_temp.verser('B', 1000, 'mtn_momo', 'MOMO-TX-9', null, 'l20-B-momo-1');
select pg_temp.qui('owner');
select public.annuler_paiement((select id from public.paiements where cle_idempotence = 'l20-B-momo-1'),
  'Saisi sur la mauvaise commande', 'l20-B-momo-1-annul');
select pg_temp.qui('logistique');
select pg_temp.verser('B', 1000, 'mtn_momo', 'MOMO-TX-9', null, 'l20-B-momo-2');
do $$ begin
  assert (pg_temp.etat('B') ->> 'recu_fcfa')::integer = 5000, 'B : 2 000 + 1 000 + 1 000 + 1 000 reçus';
  assert (pg_temp.etat('B') -> 'versements' -> 3 ->> 'statut') = 'annule', 'B : versement annulé conservé et visible';
end $$;
-- L'index protège aussi contre une écriture concurrente qui passerait le contrôle (simulée sans la fonction).
reset role;
select pg_temp.attendre_erreur(format($f$insert into public.paiements (commande_id, montant_fcfa, mode, reference, cle_idempotence)
  values (%L, 1000, 'mtn_momo', 'momo-tx-9', 'l20-B-direct-doublon')$f$, pg_temp.id('B')), 'paiements_reference_mobile_unique');
set local role authenticated;

-- ---------------------------------------------------------------------------
-- 3. Remboursement : refusé aux rôles ventes et logistique, même sur un trop-perçu.
-- ---------------------------------------------------------------------------
select pg_temp.qui('ventes');
select pg_temp.verser('C', 50000, 'mtn_momo', 'MOMO-TX-C', null, 'l20-C-versement');
select public.annuler_commande(pg_temp.id('C'), 'La cliente renonce');
do $$ declare e jsonb := pg_temp.etat('C'); begin
  assert (e ->> 'du_fcfa')::integer = 0 and (e ->> 'recu_fcfa')::integer = 50000, 'C annulée : dû 0, reçu 50 000';
  assert (e ->> 'trop_percu_fcfa')::integer = 50000, 'C : trop-perçu de 50 000 détecté';
  assert not (e ->> 'peut_encaisser')::boolean and not (e ->> 'peut_rembourser')::boolean, 'C : la vendeuse ne rembourse pas';
end $$;
select pg_temp.attendre_erreur($$select pg_temp.verser('C', 50000, 'especes', null, 'remboursement', 'l20-C-remb-ventes')$$,
  'ACCES_REFUSE');
select pg_temp.qui('logistique');
select pg_temp.attendre_erreur($$select pg_temp.verser('C', 50000, 'especes', null, 'remboursement', 'l20-C-remb-logist')$$,
  'ACCES_REFUSE');
select pg_temp.qui('stock');
select pg_temp.attendre_erreur($$select pg_temp.etat('C')$$, 'ACCES_REFUSE');
select pg_temp.attendre_erreur($$select pg_temp.verser('C', 50000, 'especes', null, 'remboursement', 'l20-C-remb-stock')$$,
  'ACCES_REFUSE');
-- L'administration rembourse (le mode mobile n'exige pas de référence pour une sortie d'argent).
select pg_temp.qui('admin');
do $$ begin
  assert (select count(*) from public.paiements where commande_id = pg_temp.id('C')) = 1, 'aucun remboursement écrit';
end $$;
do $$ begin assert (pg_temp.etat('C') ->> 'peut_rembourser')::boolean, 'admin : remboursement proposé'; end $$;
-- Rembourser une partie seulement laisserait un trop-perçu : refusé (règle existante, inchangée).
select pg_temp.attendre_erreur($$select pg_temp.verser('C', 20000, 'mtn_momo', null, 'remboursement', 'l20-C-remb-partiel')$$,
  'dépasserait le montant dû');
select pg_temp.verser('C', 50000, 'mtn_momo', null, 'remboursement', 'l20-C-remb-admin');
do $$ declare e jsonb := pg_temp.etat('C'); begin
  assert e ->> 'statut_paiement' = 'rembourse', 'C : remboursée';
  assert (e ->> 'trop_percu_fcfa')::integer = 0 and (e ->> 'rembourse_fcfa')::integer = 50000, 'C : plus de trop-perçu';
end $$;
-- Commande annulée : aucun nouvel encaissement possible.
select pg_temp.qui('ventes');
select pg_temp.attendre_erreur($$select pg_temp.verser('C', 1000, 'especes', null, null, 'l20-C-apres-annulation')$$,
  'encaissement impossible');

-- ---------------------------------------------------------------------------
-- 4. Retour après livraison : trop-perçu de l'article rendu, remboursé par la propriétaire.
-- ---------------------------------------------------------------------------
select pg_temp.qui('logistique');
select public.expedier_commande(pg_temp.id('A'));
select public.livrer_commande(pg_temp.id('A'));
select public.retourner_commande(pg_temp.id('A'),
  jsonb_build_array(jsonb_build_object('variante_id', pg_temp.id('p'), 'quantite', 1, 'revendable', true)), 'Teinte non souhaitée');
do $$ declare e jsonb := pg_temp.etat('A'); begin
  assert (e ->> 'du_fcfa')::integer = 40000 and (e ->> 'retourne_fcfa')::integer = 10000, 'A : dû 40 000 après retour';
  assert (e ->> 'trop_percu_fcfa')::integer = 10000 and (e ->> 'solde_fcfa')::integer = 0, 'A : 10 000 à rembourser';
end $$;
select pg_temp.qui('owner');
do $$ begin assert (pg_temp.etat('A') ->> 'peut_rembourser')::boolean and (pg_temp.etat('A') ->> 'peut_annuler')::boolean,
  'propriétaire : remboursement et annulation proposés'; end $$;
select pg_temp.verser('A', 10000, 'especes', null, 'remboursement', 'l20-A-remb-owner');
do $$ declare e jsonb := pg_temp.etat('A'); begin
  assert e ->> 'statut_paiement' = 'paye' and (e ->> 'trop_percu_fcfa')::integer = 0 and (e ->> 'recu_fcfa')::integer = 40000,
    'A : payé, 40 000 conservés';
  assert jsonb_array_length(e -> 'versements') = 3 and (e -> 'versements' -> 2 ->> 'sens') = 'remboursement', 'remboursement listé';
end $$;

-- ---------------------------------------------------------------------------
-- 5. Compatibilité : l'ancienne RPC fonctionne toujours et respecte l'unicité des références.
-- ---------------------------------------------------------------------------
reset role;
set local role anon;
insert into ids select 'D', pg_temp.commande('l20-commande-D', 1);
insert into ids select 'E', pg_temp.commande('l20-commande-E', 1);
reset role;
set local role authenticated;
select pg_temp.qui('ventes');
select public.confirmer_commande(pg_temp.id('D'));
select public.confirmer_commande(pg_temp.id('E'));
select public.enregistrer_paiement(pg_temp.id('D'), 'mobile_money', 10000, 'MM-ANCIEN-1');
select pg_temp.attendre_erreur(format($$select public.enregistrer_paiement(%L, 'mobile_money', 10000, 'mm-ancien-1')$$,
  pg_temp.id('E')), 'paiements_reference_mobile_unique');
do $$ begin
  assert (pg_temp.etat('D') ->> 'statut_paiement') = 'paye' and jsonb_array_length(pg_temp.etat('D') -> 'versements') = 1,
    'ancienne RPC : versement tracé et lisible';
  assert (select count(*) from public.paiements where commande_id = pg_temp.id('E')) = 0, 'E : rien écrit';
end $$;
reset role;
-- Journal : chaque versement apparaît dans l'historique de la commande.
do $$ begin
  assert (select count(*) from public.commande_historique where commande_id = pg_temp.id('A') and evenement = 'paiement') = 3,
    'A : 2 encaissements + 1 remboursement au journal';
end $$;

select 'TESTS ENCAISSEMENTS COMMANDES (LOT 2.0) PASSÉS' as resultat;
rollback;
