-- Vérification ciblée de la phase 1 (demandée avant validation) :
--   1. ventes sans cliente          2. fuseau horaire du salon      3. idempotence et rejeu de toutes les RPC
--   4. remboursement des annulations 5. comptabilité (CA, encaissé, dû, marge)   6. confidentialité des coûts et finances
-- Le point 7 (retour arrière) est vérifié par scripts/test-rollback.sh.
\set ON_ERROR_STOP 1
begin;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000002b1', 'v-proprietaire@test.local'),
  ('00000000-0000-0000-0000-0000000002b2', 'v-admin@test.local'),
  ('00000000-0000-0000-0000-0000000002b3', 'v-vendeuse@test.local'),
  ('00000000-0000-0000-0000-0000000002b4', 'v-stock@test.local'),
  ('00000000-0000-0000-0000-0000000002b5', 'v-logistique@test.local');
insert into public.profiles (id, nom, role) values
  ('00000000-0000-0000-0000-0000000002b1', 'Propriétaire', 'owner'),
  ('00000000-0000-0000-0000-0000000002b2', 'Admin', 'admin'),
  ('00000000-0000-0000-0000-0000000002b3', 'Vendeuse', 'ventes'),
  ('00000000-0000-0000-0000-0000000002b4', 'Stock', 'stock'),
  ('00000000-0000-0000-0000-0000000002b5', 'Logistique', 'logistique');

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
create function pg_temp.physique(n text) returns integer language sql stable as $$
  select physique from public.stocks where variante_id = (select id from ids where nom = n) $$;
grant execute on function pg_temp.physique(text) to anon, authenticated;
create function pg_temp.qui(u text) returns void language plpgsql as $$
begin perform set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000002' || u, true); end $$;
grant execute on function pg_temp.qui(text) to authenticated;
-- Vente de n unités du produit « p » (10 000 FCFA), payée « paye » (0 = rien), nom facultatif.
create function pg_temp.vendre(cle text, n integer, paye integer, nom text default null) returns uuid language sql as $$
  select (public.enregistrer_vente(jsonb_build_object('cle_idempotence', cle, 'nom_client', nom,
    'lignes', jsonb_build_array(jsonb_build_object('variante_id', pg_temp.id('p'), 'quantite', n)),
    'paiements', case when paye > 0 then jsonb_build_array(jsonb_build_object('mode', 'especes', 'montant_fcfa', paye)) end
  )) ->> 'id')::uuid $$;
grant execute on function pg_temp.vendre(text, integer, integer, text) to authenticated;
create function pg_temp.ligne(v uuid) returns uuid language sql stable as $$
  select id from public.vente_lignes where vente_id = v $$;
grant execute on function pg_temp.ligne(uuid) to authenticated;
create function pg_temp.retourner(cle text, v uuid, q integer, en_stock boolean, mode text default 'especes') returns jsonb
language sql as $$
  select public.retourner_vente(jsonb_build_object('vente_id', v, 'motif', 'Retour cliente', 'cle_idempotence', cle,
    'mode_remboursement', mode, 'lignes', jsonb_build_array(jsonb_build_object(
      'ligne_id', pg_temp.ligne(v), 'quantite', q, 'remis_en_stock', en_stock)))) $$;
grant execute on function pg_temp.retourner(text, uuid, integer, boolean, text) to authenticated;
create function pg_temp.etat(v uuid) returns text language sql stable as $$
  select total_fcfa || '/' || montant_retourne_fcfa || '/' || encaisse_fcfa || '/'
         || (case when statut = 'annulee' then 0 else total_fcfa - montant_retourne_fcfa - encaisse_fcfa end) || '/'
         || statut_paiement
  from public.ventes where id = v $$;
grant execute on function pg_temp.etat(uuid) to authenticated;

-- Bilan CUMULÉ depuis l'origine (toutes dates confondues) : CA, encaissé net, dû, coût des ventes, marge.
-- Par période, le CA et les encaissements ne coïncident pas (voir rapprochement_financier.test.sql).
create function pg_temp.bilan(p_ventes uuid[]) returns jsonb language sql stable as $$
  with v as (select * from public.ventes where id = any (p_ventes)),
  ca as (
    select (select coalesce(sum(total_fcfa), 0) from v)
         - (select coalesce(sum(r.montant_fcfa), 0) from public.vente_retours r where r.vente_id = any (p_ventes)) as net
  ),
  enc as (
    select coalesce(sum(case sens when 'encaissement' then montant_fcfa else -montant_fcfa end), 0) as net
    from public.paiements where vente_id = any (p_ventes) and statut = 'valide'
  ),
  sorties as (
    select coalesce(sum(c.cout_unitaire_fige_fcfa * l.quantite), 0) as cout
    from public.vente_lignes l join public.vente_lignes_couts c on c.ligne_id = l.id where l.vente_id = any (p_ventes)
  ),
  retours as (
    select coalesce(sum(c.cout_unitaire_fige_fcfa * rl.quantite) filter (where rl.remis_en_stock), 0) as revenu_en_stock,
           coalesce(sum(c.cout_unitaire_fige_fcfa * rl.quantite) filter (where not rl.remis_en_stock), 0) as pertes
    from public.vente_retour_lignes rl
    join public.vente_lignes l on l.id = rl.vente_ligne_id
    join public.vente_lignes_couts c on c.ligne_id = l.id
    where l.vente_id = any (p_ventes)
  )
  select jsonb_build_object(
    'ca', ca.net,
    'encaisse', enc.net,
    'du', (select coalesce(sum(total_fcfa - montant_retourne_fcfa - encaisse_fcfa), 0) from v where statut = 'validee'),
    'cout_ventes', sorties.cout - retours.revenu_en_stock,
    'dont_pertes', retours.pertes,
    'marge', ca.net - (sorties.cout - retours.revenu_en_stock)
  )
  from ca, enc, sorties, retours $$;
grant execute on function pg_temp.bilan(uuid[]) to authenticated;

-- ---------------------------------------------------------------------------
-- Préparation (propriétaire) : produit à 10 000 FCFA, 100 unités reçues à 6 000 FCFA.
-- ---------------------------------------------------------------------------
set local role authenticated;
select pg_temp.qui('b1');
insert into ids select 'p', public.creer_produit(jsonb_build_object(
  'nom', 'Produit vérification', 'nouvelle_categorie', 'Vérification phase 1', 'type_categorie', 'produit',
  'unite', 'Pièce', 'prix_fcfa', 10000, 'stock_initial', 0, 'publie', true, 'cle_idempotence', 'v1-creation-p'));
select public.receptionner(jsonb_build_object('cle_idempotence', 'v1-reception-p',
  'lignes', jsonb_build_array(jsonb_build_object('variante_id', pg_temp.id('p'), 'quantite', 100, 'cout_unitaire_fcfa', 6000))));

-- ===========================================================================
-- 1. Ventes sans cliente (vendeuse)
-- ===========================================================================
select pg_temp.qui('b3');
-- Au comptant : ni nom ni fiche.
insert into ids select 'A', pg_temp.vendre('v1-vente-A-comptant', 2, 20000);
-- Au comptant en deux modes (espèces + Wave) : ni nom ni fiche.
insert into ids select 'A2', (public.enregistrer_vente(jsonb_build_object('cle_idempotence', 'v1-vente-A2-deux-modes',
  'lignes', jsonb_build_array(jsonb_build_object('variante_id', pg_temp.id('p'), 'quantite', 1)),
  'paiements', jsonb_build_array(jsonb_build_object('mode', 'especes', 'montant_fcfa', 4000),
                                 jsonb_build_object('mode', 'wave', 'montant_fcfa', 6000, 'reference', 'V1-WAVE-A2')))) ->> 'id')::uuid;
do $$ begin
  assert (select count(*) from public.ventes where id in (pg_temp.id('A'), pg_temp.id('A2'))
          and cliente_id is null and nom_client_libre is null and statut_paiement = 'paye') = 2, 'comptant sans cliente';
end $$;
-- Non soldée : un simple nom suffit (aucune fiche cliente) ; sans aucun nom, refus explicite.
select pg_temp.attendre_erreur($f$select pg_temp.vendre('v1-vente-sans-nom', 3, 10000)$f$, 'nom de la cliente requis');
select pg_temp.attendre_erreur($f$select pg_temp.vendre('v1-vente-sans-nom2', 1, 0)$f$, 'nom de la cliente requis');
insert into ids select 'B', pg_temp.vendre('v1-vente-B-partiel', 3, 10000, 'Mariam');
insert into ids select 'G', pg_temp.vendre('v1-vente-G-credit', 2, 0, 'Maman Rose');
do $$ begin
  assert (select cliente_id is null and nom_client_libre = 'Mariam' from public.ventes where id = pg_temp.id('B')), 'nom seul, pas de fiche';
  assert pg_temp.etat(pg_temp.id('B')) = '30000/0/10000/20000/partiel', 'B partielle';
  assert pg_temp.etat(pg_temp.id('G')) = '20000/0/0/20000/non_paye', 'G à crédit';
end $$;

-- ===========================================================================
-- 2. Fuseau horaire : la règle « le jour même » suit le paramètre fuseau_salon.
-- ===========================================================================
reset role;
do $$ begin
  -- Valeur actuelle (aucun paramètre en base) : Africa/Douala, comme les rendez-vous et le tableau de bord.
  assert private.fuseau_salon() = 'Africa/Douala', 'fuseau actuel du salon';
end $$;
set local role authenticated;
select pg_temp.qui('b3');
-- Vente datée de 23 h 59 UTC hier : la veille à Abidjan (UTC+0), mais aujourd'hui 0 h 59 à Douala (UTC+1).
insert into ids select 'H', (public.enregistrer_vente(jsonb_build_object('cle_idempotence', 'v1-vente-H-minuit',
  'date_vente', (((now() at time zone 'UTC')::date)::timestamp at time zone 'UTC' - interval '1 minute')::text,
  'lignes', jsonb_build_array(jsonb_build_object('variante_id', pg_temp.id('p'), 'quantite', 1)),
  'paiements', jsonb_build_array(jsonb_build_object('mode', 'especes', 'montant_fcfa', 10000)))) ->> 'id')::uuid;
reset role;
insert into public.parametres (cle, valeur, public) values ('fuseau_salon', to_jsonb('Africa/Abidjan'::text), false)
on conflict (cle) do update set valeur = excluded.valeur;
set local role authenticated;
select pg_temp.qui('b3');
-- Avec Abidjan, la vente est d'hier : la vendeuse ne peut ni l'annuler ni la retourner.
select pg_temp.attendre_erreur(format($f$select public.annuler_vente(%L, 'Erreur', 'v1-annul-H-abidjan', 'especes')$f$,
  pg_temp.id('H')), 'seule la propriétaire');
select pg_temp.attendre_erreur(format($f$select pg_temp.retourner('v1-retour-H-abidjan', %L, 1, true)$f$, pg_temp.id('H')),
  'seule la propriétaire');
-- Avec Douala, la même vente est d'aujourd'hui (sauf entre 23 h et minuit UTC, où les deux jours diffèrent).
reset role;
update public.parametres set valeur = to_jsonb('Africa/Douala'::text) where cle = 'fuseau_salon';
set local role authenticated;
select pg_temp.qui('b3');
do $$ begin
  if (now() at time zone 'Africa/Douala')::date = (now() at time zone 'UTC')::date then
    perform public.annuler_vente(pg_temp.id('H'), 'Erreur de saisie', 'v1-annul-H-douala', 'especes');
    assert (select statut from public.ventes where id = pg_temp.id('H')) = 'annulee', 'annulable le jour même à Douala';
  end if;
end $$;
select pg_temp.qui('b3');

-- ===========================================================================
-- 3. Idempotence : chaque écriture rejouée avec la même clé ne s'applique qu'une fois ;
--    une clé réutilisée pour une AUTRE opération est refusée (jamais un faux succès).
-- ===========================================================================
do $$ begin
  -- enregistrer_vente
  assert pg_temp.vendre('v1-vente-A-comptant', 2, 20000) = pg_temp.id('A'), 'rejeu vente';
  assert (select count(*) from public.ventes where cle_idempotence = 'v1-vente-A-comptant') = 1, 'une vente';
  -- ajouter_paiement
  perform public.ajouter_paiement(jsonb_build_object('vente_id', pg_temp.id('B'), 'mode', 'orange_money',
    'montant_fcfa', 5000, 'reference', 'V1-OM-B-0001', 'cle_idempotence', 'v1-paie-B-0001'));
  perform public.ajouter_paiement(jsonb_build_object('vente_id', pg_temp.id('B'), 'mode', 'orange_money',
    'montant_fcfa', 5000, 'reference', 'V1-OM-B-0001', 'cle_idempotence', 'v1-paie-B-0001'));
  assert pg_temp.etat(pg_temp.id('B')) = '30000/0/15000/15000/partiel', 'paiement ajouté une seule fois';
end $$;
select pg_temp.attendre_erreur(format($f$select public.ajouter_paiement(jsonb_build_object('vente_id', %L, 'mode', 'especes',
  'montant_fcfa', 5000, 'cle_idempotence', 'v1-paie-B-0001'))$f$, pg_temp.id('G')), 'CONFLIT_IDEMPOTENCE');
-- retourner_vente et annuler_vente
insert into ids select 'D', pg_temp.vendre('v1-vente-D-total', 2, 20000);
do $$ begin
  perform pg_temp.retourner('v1-retour-D-total', pg_temp.id('D'), 2, true);
  perform pg_temp.retourner('v1-retour-D-total', pg_temp.id('D'), 2, true);
  assert (select count(*) from public.vente_retours where vente_id = pg_temp.id('D')) = 1, 'un seul retour';
  assert (select count(*) from public.paiements where vente_id = pg_temp.id('D') and sens = 'remboursement') = 1, 'un remboursement';
end $$;
select pg_temp.attendre_erreur(format($f$select pg_temp.retourner('v1-retour-D-total', %L, 1, true)$f$, pg_temp.id('A')),
  'CONFLIT_IDEMPOTENCE');
select pg_temp.attendre_erreur(format($f$select public.annuler_vente(%L, 'Erreur', 'v1-retour-D-total', 'especes')$f$,
  pg_temp.id('D')), 'CONFLIT_IDEMPOTENCE');
insert into ids select 'E', pg_temp.vendre('v1-vente-E-annulee', 1, 4000, 'Awa');
do $$ begin
  perform public.annuler_vente(pg_temp.id('E'), 'Cliente partie', 'v1-annul-E-0001', 'wave');
  perform public.annuler_vente(pg_temp.id('E'), 'Cliente partie', 'v1-annul-E-0001', 'wave');
  assert (select count(*) from public.paiements where vente_id = pg_temp.id('E') and sens = 'remboursement') = 1, 'un remboursement';
end $$;
select pg_temp.attendre_erreur(format($f$select public.annuler_vente(%L, 'Erreur', 'v1-annul-E-0001', 'especes')$f$,
  pg_temp.id('A')), 'CONFLIT_IDEMPOTENCE');
select pg_temp.attendre_erreur(format($f$select public.annuler_vente(%L, 'Encore', 'v1-annul-E-0002', 'especes')$f$,
  pg_temp.id('E')), 'déjà annulée');
-- annuler_paiement (propriétaire)
select pg_temp.qui('b1');
insert into ids select 'paieB', (select id from public.paiements where cle_idempotence = 'v1-paie-B-0001');
insert into ids select 'paieA2', (select id from public.paiements where vente_id = pg_temp.id('A2') and mode = 'wave');
do $$ begin
  perform public.annuler_paiement(pg_temp.id('paieB'), 'Saisi sur la mauvaise vente', 'v1-annul-paie-B');
  perform public.annuler_paiement(pg_temp.id('paieB'), 'Saisi sur la mauvaise vente', 'v1-annul-paie-B');
  assert pg_temp.etat(pg_temp.id('B')) = '30000/0/10000/20000/partiel', 'annulé une seule fois';
  assert (select statut || '/' || cle_annulation from public.paiements where id = pg_temp.id('paieB')) = 'annule/v1-annul-paie-B', 'clé tracée';
end $$;
select pg_temp.attendre_erreur(format($f$select public.annuler_paiement(%L, 'Encore', 'v1-annul-paie-B2')$f$,
  pg_temp.id('paieB')), 'déjà annulé');
select pg_temp.attendre_erreur(format($f$select public.annuler_paiement(%L, 'Autre', 'v1-annul-paie-B')$f$,
  pg_temp.id('paieA2')), 'CONFLIT_IDEMPOTENCE');
select pg_temp.attendre_erreur($f$select public.annuler_paiement(gen_random_uuid(), 'Motif', null)$f$, 'VALIDATION: identifiant');
-- enregistrer_depense et annuler_depense
insert into ids select 'dep1', (public.enregistrer_depense(jsonb_build_object('categorie', 'transport', 'montant_fcfa', 3000,
  'mode', 'especes', 'cle_idempotence', 'v1-depense-0001')) ->> 'id')::uuid;
insert into ids select 'dep2', (public.enregistrer_depense(jsonb_build_object('categorie', 'transport', 'montant_fcfa', 2000,
  'mode', 'especes', 'cle_idempotence', 'v1-depense-0002')) ->> 'id')::uuid;
do $$ begin
  assert (public.enregistrer_depense(jsonb_build_object('categorie', 'transport', 'montant_fcfa', 3000,
    'mode', 'especes', 'cle_idempotence', 'v1-depense-0001')) ->> 'id')::uuid = pg_temp.id('dep1'), 'rejeu dépense';
  perform public.annuler_depense(pg_temp.id('dep1'), 'Doublon', 'v1-annul-dep-01');
  perform public.annuler_depense(pg_temp.id('dep1'), 'Doublon', 'v1-annul-dep-01');
  assert (select statut || '/' || cle_annulation from public.depenses where id = pg_temp.id('dep1')) = 'annulee/v1-annul-dep-01', 'annulée une fois';
end $$;
select pg_temp.attendre_erreur(format($f$select public.annuler_depense(%L, 'Encore', 'v1-annul-dep-02')$f$, pg_temp.id('dep1')),
  'déjà annulée');
select pg_temp.attendre_erreur(format($f$select public.annuler_depense(%L, 'Autre', 'v1-annul-dep-01')$f$, pg_temp.id('dep2')),
  'CONFLIT_IDEMPOTENCE');
-- definir_cout et receptionner
do $$ begin
  perform public.definir_cout(pg_temp.id('p'), 6000, 'Facture vérifiée', 'v1-cout-p-0001');
  perform public.definir_cout(pg_temp.id('p'), 6000, 'Facture vérifiée', 'v1-cout-p-0001');
  assert (select count(*) from public.couts_historique where cle_idempotence = 'v1-cout-p-0001') = 1, 'un seul changement de coût';
  perform public.receptionner(jsonb_build_object('cle_idempotence', 'v1-reception-p',
    'lignes', jsonb_build_array(jsonb_build_object('variante_id', pg_temp.id('p'), 'quantite', 100, 'cout_unitaire_fcfa', 6000))));
  assert (select count(*) from public.receptions r join public.reception_lignes l on l.reception_id = r.id
          where l.variante_id = pg_temp.id('p')) = 1, 'une seule réception';
end $$;
insert into ids select 'autre', public.creer_produit(jsonb_build_object(
  'nom', 'Autre produit vérification', 'categorie_id', (select id from public.categories where nom = 'Vérification phase 1'),
  'unite', 'Pièce', 'prix_fcfa', 1000, 'stock_initial', 0, 'publie', true, 'cle_idempotence', 'v1-creation-autre'));
select pg_temp.attendre_erreur(format($f$select public.definir_cout(%L, 500, null, 'v1-cout-p-0001')$f$, pg_temp.id('autre')),
  'CONFLIT_IDEMPOTENCE');
-- enregistrer_paiement (ancienne RPC, signature inchangée sans clé) : protégée par l'état de la commande.
reset role;
set local role anon;
insert into ids select 'cmd', (public.creer_commande(jsonb_build_object('cle_idempotence', 'v1-commande-0001',
  'cliente', jsonb_build_object('nom', 'Cliente en ligne', 'telephone', '+237690004444'),
  'adresse', jsonb_build_object('ville_id', (select id from public.villes where nom = 'Douala'),
    'quartier', 'Akwa', 'point_de_repere', 'Rond-point'),
  'lignes', jsonb_build_array(jsonb_build_object('variante_id', pg_temp.id('p'), 'quantite', 1)))) ->> 'id')::uuid;
reset role;
set local role authenticated;
select pg_temp.qui('b1');
select public.confirmer_commande(pg_temp.id('cmd'));
select public.enregistrer_paiement(pg_temp.id('cmd'), 'especes', (select total_fcfa from public.commandes where id = pg_temp.id('cmd')));
select pg_temp.attendre_erreur(format($f$select public.enregistrer_paiement(%L, 'especes', 10000)$f$, pg_temp.id('cmd')),
  'paiement déjà enregistré');
do $$ begin
  assert (select count(*) from public.paiements where commande_id = pg_temp.id('cmd')) = 1, 'un seul encaissement';
end $$;
-- regler_remise_max : réglage d'une valeur (rejouer la même valeur ne change rien).
do $$ begin
  assert public.regler_remise_max(20) = 20 and public.regler_remise_max(20) = 20, 'réglage rejouable';
end $$;

-- ===========================================================================
-- 4. Annulation d'une vente payée : remboursement obligatoire, tracé (mode, montant, auteur, date, clé, journal).
-- ===========================================================================
select pg_temp.qui('b3');
insert into ids select 'I', pg_temp.vendre('v1-vente-I-payee', 1, 10000);
select pg_temp.attendre_erreur(format($f$select public.annuler_vente(%L, 'Erreur de saisie', 'v1-annul-I-0001')$f$,
  pg_temp.id('I')), 'mode de remboursement requis');
select pg_temp.attendre_erreur(format($f$select public.annuler_vente(%L, 'Erreur de saisie', 'v1-annul-I-0001', 'inconnu')$f$,
  pg_temp.id('I')), 'VALIDATION: mode_paiement');
-- Mode désactivé (ancien mobile_money) : refusé.
select pg_temp.attendre_erreur(format($f$select public.annuler_vente(%L, 'Erreur de saisie', 'v1-annul-I-0001', 'mobile_money')$f$,
  pg_temp.id('I')), 'VALIDATION: mode_paiement');
do $$
declare r public.paiements;
begin
  assert (select statut from public.ventes where id = pg_temp.id('I')) = 'validee', 'refus : rien de modifié';
  perform public.annuler_vente(pg_temp.id('I'), 'Erreur de saisie', 'v1-annul-I-0001', 'mtn_momo');
  select * into r from public.paiements where vente_id = pg_temp.id('I') and sens = 'remboursement';
  assert r.montant_fcfa = 10000 and r.mode = 'mtn_momo' and r.statut = 'valide'
     and r.auteur_id = '00000000-0000-0000-0000-0000000002b3' and r.recu_at is not null
     and r.cle_idempotence = 'v1-annul-I-0001:r', 'remboursement complet et tracé';
  assert (select rembourse_fcfa || '/' || type from public.vente_retours where vente_id = pg_temp.id('I')) = '10000/annulation',
    'annulation liée au remboursement';
  assert pg_temp.etat(pg_temp.id('I')) = '10000/0/0/0/rembourse', 'vente annulée remboursée';
end $$;
reset role;
do $$ begin
  assert exists (select 1 from public.audit_logs where entite = 'paiements' and action ilike '%insert%'
                 and apres ->> 'vente_id' = pg_temp.id('I')::text and apres ->> 'sens' = 'remboursement'), 'remboursement au journal';
end $$;
set local role authenticated;
-- Le remboursement ne peut pas être effacé ensuite (même par la propriétaire) : l'argent serait « reçu » sur une vente annulée.
select pg_temp.qui('b1');
select pg_temp.attendre_erreur(format($f$select public.annuler_paiement(
  (select id from public.paiements where vente_id = %L and sens = 'remboursement'), 'Essai', 'v1-annul-remb-I')$f$,
  pg_temp.id('I')), 'dépasserait le montant dû');
-- L'encaissement d'origine non plus : l'encaissé deviendrait négatif.
select pg_temp.attendre_erreur(format($f$select public.annuler_paiement(
  (select id from public.paiements where vente_id = %L and sens = 'encaissement'), 'Essai', 'v1-annul-enc-I')$f$,
  pg_temp.id('I')), 'remboursements dépasseraient');
-- Vente non payée : annulation sans remboursement ni mode.
select pg_temp.qui('b3');
insert into ids select 'J', pg_temp.vendre('v1-vente-J-credit', 1, 0, 'Fatou');
select public.annuler_vente(pg_temp.id('J'), 'Cliente a renoncé', 'v1-annul-J-0001');
do $$ begin
  assert not exists (select 1 from public.paiements where vente_id = pg_temp.id('J')), 'rien à rembourser';
  assert pg_temp.etat(pg_temp.id('J')) = '10000/0/0/0/non_paye', 'annulée sans argent';
end $$;

-- ===========================================================================
-- 5. Comptabilité : chaque opération, puis le bilan d'ensemble (prix 10 000, coût 6 000).
-- ===========================================================================
-- C : 4 vendues et payées ; 1 retour revendable puis 1 non revendable (remboursés).
insert into ids select 'C', pg_temp.vendre('v1-vente-C-retours', 4, 40000);
select pg_temp.retourner('v1-retour-C-revendable', pg_temp.id('C'), 1, true);
select pg_temp.retourner('v1-retour-C-casse', pg_temp.id('C'), 1, false);
-- F : payée en partie (25 000 sur 30 000), puis retour d'1 unité : le dû passe à 20 000, 5 000 rendus.
insert into ids select 'F', pg_temp.vendre('v1-vente-F-partiel-retour', 3, 25000, 'Nadège');
select pg_temp.retourner('v1-retour-F-0001', pg_temp.id('F'), 1, true);
-- G : à crédit, retour d'1 unité : rien à rendre, le dû baisse.
select pg_temp.retourner('v1-retour-G-0001', pg_temp.id('G'), 1, true, null);
-- Annulation du paiement de B côté vendeuse impossible ; B reste à 10 000 payés sur 30 000.
reset role;
set local role authenticated;
select pg_temp.qui('b1');
do $$
declare b jsonb;
begin
  -- Par vente : total / retourné / encaissé / dû / statut.
  assert pg_temp.etat(pg_temp.id('A')) = '20000/0/20000/0/paye', 'A comptant';
  assert pg_temp.etat(pg_temp.id('B')) = '30000/0/10000/20000/partiel', 'B paiement partiel';
  assert pg_temp.etat(pg_temp.id('C')) = '40000/20000/20000/0/paye', 'C retour partiel';
  assert pg_temp.etat(pg_temp.id('D')) = '20000/20000/0/0/rembourse', 'D retour total';
  assert pg_temp.etat(pg_temp.id('E')) = '10000/0/0/0/rembourse', 'E annulée après acompte';
  assert pg_temp.etat(pg_temp.id('F')) = '30000/10000/20000/0/paye', 'F trop-perçu rendu';
  assert pg_temp.etat(pg_temp.id('G')) = '20000/10000/0/10000/non_paye', 'G crédit réduit';
  -- Bilan : CA = ventes − retours − annulations ; encaissé = reçu − rendu ; marge = CA − coût des articles gardés.
  b := pg_temp.bilan(array[pg_temp.id('A'), pg_temp.id('B'), pg_temp.id('C'), pg_temp.id('D'), pg_temp.id('E'),
                           pg_temp.id('F'), pg_temp.id('G')]);
  assert (b ->> 'ca')::int = 20000 + 30000 + 20000 + 0 + 0 + 20000 + 10000, 'CA ' || (b ->> 'ca');
  assert (b ->> 'encaisse')::int = 20000 + 10000 + 20000 + 0 + 0 + 20000 + 0, 'encaissé ' || (b ->> 'encaisse');
  assert (b ->> 'du')::int = 20000 + 10000, 'reste dû ' || (b ->> 'du');
  -- Coût : A 2, B 3, C 3 (dont 1 cassé), F 2, G 1 unités gardées ou perdues, à 6 000.
  assert (b ->> 'cout_ventes')::int = (2 + 3 + 3 + 2 + 1) * 6000, 'coût des ventes ' || (b ->> 'cout_ventes');
  assert (b ->> 'dont_pertes')::int = 6000, 'perte sur retour non revendable';
  assert (b ->> 'marge')::int = 100000 - 66000, 'marge ' || (b ->> 'marge');
  -- En cumulé depuis l'origine seulement (aucune avance en cours) : CA − encaissé net = reste dû.
  -- Ce n'est PAS une règle par période : voir rapprochement_financier.test.sql.
  assert (b ->> 'ca')::int - (b ->> 'encaisse')::int = (b ->> 'du')::int, 'cumul : CA = encaissé + dû';
  -- Coût d'achat moyen inchangé : les retours revendables reviennent au coût auquel ils sont sortis.
  assert (select cout_moyen_fcfa from public.couts_variantes where variante_id = pg_temp.id('p')) = 6000, 'CMP stable';
  -- Stock physique : 100 reçus − 21 vendus (A 2, A2 1, B 3, G 2, H 1, D 2, E 1, I 1, J 1, C 4, F 3)
  -- + 8 revenus (D 2, E 1, I 1, J 1, C 1 revendable, F 1, G 1) + H si annulée ; la pièce cassée de C ne revient pas ;
  -- la commande en ligne réserve 1 unité sans la sortir avant l'expédition.
  assert pg_temp.physique('p') = 100 - 21 + 8
       + (select count(*) from public.ventes where id = pg_temp.id('H') and statut = 'annulee')::int, 'stock physique';
end $$;

-- ===========================================================================
-- 6. Confidentialité : coûts et finances invisibles sans permission.
-- ===========================================================================
do $$
declare u text;
begin
  foreach u in array array['b3', 'b4', 'b5'] loop
    perform pg_temp.qui(u);
    assert (select count(*) from public.couts_variantes) = 0, u || ' : coûts moyens';
    assert (select count(*) from public.couts_historique) = 0, u || ' : historique des coûts';
    assert (select count(*) from public.mouvements_couts) = 0, u || ' : coûts des mouvements';
    assert (select count(*) from public.vente_lignes_couts) = 0, u || ' : coûts figés des ventes';
    assert (select count(*) from public.commande_lignes_couts) = 0, u || ' : coûts figés des commandes';
    assert (select count(*) from public.depenses) = 0, u || ' : dépenses';
  end loop;
  -- Vendeuse : voit ses ventes, jamais un coût (ni dans les lectures, ni dans le reçu).
  perform pg_temp.qui('b3');
  assert (select count(*) from public.reception_lignes) = 0, 'vendeuse : coûts d''achat des réceptions';
  assert public.obtenir_vente(pg_temp.id('C'))::text !~* 'cout', 'détail de vente sans coût';
  assert public.recu_vente(pg_temp.id('C')) !~* 'co[uû]t|marge', 'reçu sans coût';
  assert not exists (select 1 from jsonb_array_elements(public.analyse_produits() -> 'produits') p
                     where p -> 'cout_unitaire_fcfa' <> 'null'::jsonb), 'analyse sans coût';
  assert public.tableau_de_bord(current_date - 7, current_date) -> 'stock' -> 'valeur_fcfa' = 'null'::jsonb, 'valeur du stock masquée';
  -- Stock : gère réceptions, quantités et mouvements, sans aucun coût d'achat, ni ventes, ni paiements.
  perform pg_temp.qui('b4');
  assert (select count(*) from public.reception_lignes where quantite > 0) > 0, 'stock : quantités des réceptions';
  perform pg_temp.attendre_erreur('select cout_unitaire_fcfa from public.reception_lignes', 'permission denied');
  perform pg_temp.attendre_erreur('select total_fcfa from public.receptions', 'permission denied');
  assert not exists (select 1 from jsonb_array_elements(public.lister_receptions()) r, jsonb_array_elements(r -> 'lignes') l
                     where l -> 'cout_unitaire_fcfa' <> 'null'::jsonb or r -> 'total_fcfa' <> 'null'::jsonb), 'stock : liste sans coût';
  assert (select count(*) from public.ventes) = 0 and (select count(*) from public.paiements) = 0, 'stock : ni ventes ni paiements';
  assert not exists (select 1 from jsonb_array_elements(public.analyse_produits() -> 'produits') p
                     where p -> 'cout_unitaire_fcfa' <> 'null'::jsonb), 'stock : analyse sans coût';
  -- Logistique : les paiements des commandes en ligne seulement, aucune vente boutique.
  perform pg_temp.qui('b5');
  assert (select count(*) from public.ventes) = 0, 'logistique : pas de ventes boutique';
  assert (select count(*) from public.paiements where vente_id is not null) = 0, 'logistique : pas d''encaissements boutique';
  assert (select count(*) from public.paiements where commande_id = pg_temp.id('cmd')) = 1, 'logistique : paiements des commandes';
  assert (select count(*) from public.reception_lignes) = 0, 'logistique : coûts d''achat';
  -- Propriétaire et administration : tout.
  foreach u in array array['b1', 'b2'] loop
    perform pg_temp.qui(u);
    assert (select count(*) from public.couts_variantes) > 0 and (select count(*) from public.vente_lignes_couts) > 0
       and (select count(*) from public.depenses) > 0, u || ' : accès complet';
  end loop;
end $$;
select pg_temp.qui('b3');
select pg_temp.attendre_erreur(format($f$select public.definir_cout(%L, 1, 'Essai', 'v1-cout-vendeuse')$f$, pg_temp.id('p')), 'ACCES_REFUSE');
select pg_temp.attendre_erreur($f$select public.enregistrer_depense(jsonb_build_object('categorie', 'loyer', 'montant_fcfa', 1,
  'mode', 'especes', 'cle_idempotence', 'v1-depense-vendeuse'))$f$, 'ACCES_REFUSE');
select pg_temp.attendre_erreur($f$select private.analyse_produits_complete()$f$, 'permission denied');
select pg_temp.attendre_erreur($f$select private.tableau_de_bord_complet(current_date, current_date)$f$, 'permission denied');
select pg_temp.qui('b5');
select pg_temp.attendre_erreur($f$select public.enregistrer_vente('{}'::jsonb)$f$, 'ACCES_REFUSE');
reset role;
set local role anon;
select pg_temp.attendre_erreur('select count(*) from public.vente_lignes_couts', 'permission denied');
select pg_temp.attendre_erreur('select count(*) from public.couts_historique', 'permission denied');
select pg_temp.attendre_erreur('select count(*) from public.depenses', 'permission denied');
select pg_temp.attendre_erreur('select count(*) from public.paiements', 'permission denied');
select pg_temp.attendre_erreur('select public.analyse_produits()', 'permission denied');
select pg_temp.attendre_erreur($f$select public.tableau_de_bord(current_date, current_date)$f$, 'permission denied');

reset role;
select 'TESTS VÉRIFICATION PHASE 1 PASSÉS' as resultat;
rollback;
