-- Tests ciblés du journal centralisé (sans refaire les audits métier existants).
\set ON_ERROR_STOP 1
begin;

insert into auth.users (id, email) values ('f0000000-0000-0000-0000-000000000001', 'audit-owner@test.local');
insert into public.profiles (id, nom, role) values
  ('f0000000-0000-0000-0000-000000000001', 'Propriétaire audit', 'owner');
set local request.jwt.claim.sub = 'f0000000-0000-0000-0000-000000000001';
set local request.jwt.claim.role = 'authenticated';
insert into public.clientes (id, nom, telephone, email, notes_internes) values
  ('f0100000-0000-0000-0000-000000000001', 'Nom cliente privé', '+237690009999', 'cliente-privee@test.local', 'Note personnelle privée');
insert into public.adresses_clientes (id, cliente_id, ville_id, quartier, adresse, point_de_repere, telephone_alternatif)
select 'f0200000-0000-0000-0000-000000000001', 'f0100000-0000-0000-0000-000000000001', v.id,
       'Quartier privé', 'Adresse privée', 'Repère privé', '+237690009998'
  from public.villes v where v.nom = 'Douala';
insert into public.services (id, slug, nom, type, duree_minutes, prix_fcfa, publie) values
  ('f6000000-0000-0000-0000-000000000001', 'audit-centralise-service', 'Prestation audit', 'autre', 30, 5000, true);
insert into public.rendez_vous (
  id, cliente_id, service_id, debut, fin, occupe_debut, occupe_fin, statut, notes,
  service_nom_snapshot, prix_snapshot_fcfa
) values (
  'f6100000-0000-0000-0000-000000000001', 'f0100000-0000-0000-0000-000000000001',
  'f6000000-0000-0000-0000-000000000001', '2040-10-10 10:00+00', '2040-10-10 10:30+00',
  '2040-10-10 10:00+00', '2040-10-10 10:30+00', 'demande', 'Détail personnel privé',
  'Prestation audit', 5000
);
select private.journal_rendez_vous('f6100000-0000-0000-0000-000000000001', 'creation', null, 'demande');

insert into public.categories (id, slug, nom, type, publiee) values
  ('f1000000-0000-0000-0000-000000000001', 'audit-centralise-test', 'Catégorie audit initiale', 'produit', true);
update public.categories set nom = 'Catégorie audit mise à jour'
 where id = 'f1000000-0000-0000-0000-000000000001';
insert into public.produits (id, sku, slug, nom, categorie_id, type, prix_fcfa, publie) values
  ('f1100000-0000-0000-0000-000000000001', 'AUDIT-STOCK-1', 'audit-stock-test', 'Produit audit stock',
   'f1000000-0000-0000-0000-000000000001', 'produit', 1000, true);
insert into public.variantes (id, produit_id, sku, libelle) values
  ('f1200000-0000-0000-0000-000000000001', 'f1100000-0000-0000-0000-000000000001', 'AUDIT-STOCK-1-UNIQUE', 'Unique');
select public.entree_stock('f1200000-0000-0000-0000-000000000001', 2, 'audit-stock-test-0001');

insert into public.fournisseurs (id, nom, telephone, ville) values
  ('f2000000-0000-0000-0000-000000000001', 'Fournisseur audit', '+237690001234', 'Douala');
insert into public.disponibilites_services (id, jour_semaine, heure_debut, heure_fin) values
  ('f3000000-0000-0000-0000-000000000001', 2, '09:00', '17:00');
insert into public.exceptions_disponibilite (id, date, ferme, motif) values
  ('f4000000-0000-0000-0000-000000000001', '2040-06-12', true, 'Fermeture de test');
delete from public.exceptions_disponibilite where id = 'f4000000-0000-0000-0000-000000000001';
insert into public.blocages_agenda (id, debut, fin, motif, cree_par) values
  ('f5000000-0000-0000-0000-000000000001', '2040-06-12 09:00+00', '2040-06-12 10:00+00', 'Blocage test agenda',
   'f0000000-0000-0000-0000-000000000001');
update public.blocages_agenda set retire_at = now(), retire_par = 'f0000000-0000-0000-0000-000000000001'
 where id = 'f5000000-0000-0000-0000-000000000001';
insert into public.preferences_notifications (user_id, types_coupes)
values ('f0000000-0000-0000-0000-000000000001', array['stock_bas']);
insert into public.campagnes_marketing (nom, titre, message, categorie, cree_par)
values ('Campagne test audit', 'Nouveautés audit', 'Message de test', 'actualites', 'f0000000-0000-0000-0000-000000000001');
update public.campagnes_marketing set statut = 'programmee', envoi_prevu_at = '2040-06-12 08:00+00'
 where nom = 'Campagne test audit';

-- Auteur, module, snapshots utiles et coordonnées personnelles exclues.
do $$
declare v_id bigint; v_mouvement bigint; v_client jsonb; v_agenda jsonb; v_page jsonb;
begin
  select apres into v_client from public.audit_logs
   where entite = 'clientes' and entite_id = 'f0100000-0000-0000-0000-000000000001' and action = 'insert'
   order by id desc limit 1;
  assert not (v_client ?| array['nom', 'telephone', 'email', 'notes_internes', 'auth_user_id']),
    'clientes : nom, coordonnées et note libre exclus du snapshot';
  assert v_client ? 'created_at', 'clientes : métadonnée métier conservée';
  select apres into v_client from public.audit_logs
   where entite = 'adresses_clientes' and entite_id = 'f0200000-0000-0000-0000-000000000001' and action = 'insert'
   order by id desc limit 1;
  assert not (v_client ?| array['cliente_id', 'ville_id', 'quartier', 'adresse', 'point_de_repere', 'telephone_alternatif']),
    'adresses clientes : coordonnées et lien client exclus du snapshot';
  v_client := private.audit_sans_donnees_sensibles(
    '{"lignes":[{"nom":"Nom cliente privé","telephone":"+237690009999","prix_fcfa":5000}]}'::jsonb,
    'clientes'
  );
  assert not ((v_client -> 'lignes' -> 0) ? 'nom')
     and not ((v_client -> 'lignes' -> 0) ? 'telephone')
     and (v_client -> 'lignes' -> 0 ->> 'prix_fcfa')::integer = 5000,
    'expurgation récursive : données personnelles supprimées, valeur métier préservée';

  assert exists (
    select 1 from public.audit_logs
     where entite = 'categories' and entite_id = 'f1000000-0000-0000-0000-000000000001'
       and action = 'update' and auteur_id = 'f0000000-0000-0000-0000-000000000001'
       and module = 'catalogue' and origine = 'humaine'
       and avant ->> 'nom' = 'Catégorie audit initiale'
       and apres ->> 'nom' = 'Catégorie audit mise à jour'
  ), 'catégorie : anciennes/nouvelles valeurs, module et auteur capturés';
  assert exists (
    select 1 from public.audit_logs
     where entite = 'fournisseurs' and entite_id = 'f2000000-0000-0000-0000-000000000001'
       and module = 'stock' and not (apres ? 'telephone')
  ), 'fournisseur : journalisé sans conserver le téléphone';
  assert exists (select 1 from public.audit_logs where entite = 'disponibilites_services' and module = 'agenda'),
    'horaires hebdomadaires journalisés';
  assert exists (select 1 from public.audit_logs where entite = 'exceptions_disponibilite' and module = 'agenda'),
    'exception de disponibilité journalisée';
  assert (select count(*) from public.audit_logs where entite = 'blocages_agenda'
          and entite_id = 'f5000000-0000-0000-0000-000000000001') = 2,
    'création et retrait de blocage sont deux événements persistants';
  assert exists (select 1 from public.audit_logs where entite = 'preferences_notifications' and module = 'notifications'),
    'préférences journalisées séparément des consultations';
  assert exists (select 1 from public.audit_logs where entite = 'campagnes_marketing' and module = 'marketing'),
    'modification de campagne journalisée';
  assert exists (
    select 1 from public.audit_logs
     where entite = 'campagnes_marketing' and action = 'update'
       and avant ->> 'statut' = 'brouillon' and apres ->> 'statut' = 'programmee'
  ), 'transition de campagne capturée avec les anciennes/nouvelles valeurs';
  assert (select count(*) from public.audit_logs where entite = 'mouvements_stock') = 0,
    'aucune duplication du journal de stock dans audit_logs';
  assert not exists (select 1 from public.audit_logs where entite = 'rendez_vous'),
    'rendez-vous : aucun doublon dans audit_logs';
  assert not exists (
    select 1 from pg_trigger t join pg_class c on c.oid = t.tgrelid
     where c.oid = 'public.rendez_vous'::regclass and t.tgname = 'rendez_vous_audit' and not t.tgisinternal
  ), 'trigger générique rendez-vous supprimé au profit de l’historique spécialisé';
  assert (select count(*) from public.rendez_vous_historique
           where rendez_vous_id = 'f6100000-0000-0000-0000-000000000001') = 1,
    'transition rendez-vous enregistrée une seule fois dans son historique spécialisé';
  select e into v_agenda from jsonb_array_elements(public.journal_centralise(
    p_vue => 'nouvelles', p_module => 'agenda'
  ) -> 'evenements') e where e ->> 'source' = 'agenda'
    and e ->> 'entite_id' = 'f6100000-0000-0000-0000-000000000001';
  assert v_agenda ->> 'action' = 'creation'
     and v_agenda -> 'apres' ->> 'statut' = 'demande'
     and v_agenda::text not like '%Détail personnel privé%',
    'journal central : historique agenda exposé sans notes personnelles';
  assert not exists (
    select 1 from jsonb_array_elements(public.journal_centralise(
      p_vue => 'nouvelles', p_module => 'agenda'
    ) -> 'evenements') e where e ->> 'source' <> 'agenda'
      and e ->> 'entite_id' = 'f6100000-0000-0000-0000-000000000001'
  ), 'aucun doublon rendez-vous dans le flux central';
  assert exists (select 1 from public.audit_logs where entite = 'exceptions_disponibilite'
                 and entite_id = 'f4000000-0000-0000-0000-000000000001'
                 and action = 'delete' and avant ->> 'ferme' = 'true' and apres is null),
    'suppression : ancien snapshot conservé dans le journal append-only';

  select id into v_id from public.audit_logs
   where entite = 'categories' and entite_id = 'f1000000-0000-0000-0000-000000000001' and action = 'update'
   order by created_at desc limit 1;
  assert exists (
    select 1 from jsonb_array_elements(public.journal_centralise(
      p_vue => 'nouvelles', p_module => 'catalogue', p_auteur => 'f0000000-0000-0000-0000-000000000001'
    ) -> 'evenements') e where e ->> 'source' = 'audit' and e ->> 'evenement_id' = v_id::text
  ), 'vue nouvelles : filtre de module et auteur';

  perform public.journal_marquer_consulte('audit', v_id::text);
  assert exists (
    select 1 from jsonb_array_elements(public.journal_centralise(
      p_vue => 'consultees', p_module => 'catalogue'
    ) -> 'evenements') e where e ->> 'evenement_id' = v_id::text and e ->> 'lu_at' is not null
  ), 'consultation enregistrée à part et événement conservé';
  assert not exists (
    select 1 from jsonb_array_elements(public.journal_centralise(
      p_vue => 'nouvelles', p_module => 'catalogue'
    ) -> 'evenements') e where e ->> 'evenement_id' = v_id::text
  ), 'un événement consulté ne reste pas dans la vue nouvelles';
  for v_id in
    select id from public.audit_logs
     where coalesce(module, private.module_audit(entite)) = 'catalogue'
  loop
    perform public.journal_marquer_consulte('audit', v_id::text);
  end loop;
  v_page := public.journal_centralise(p_vue => 'nouvelles', p_module => 'catalogue', p_page => 999);
  assert (v_page ->> 'page')::integer = 1
     and (v_page ->> 'total')::integer = 0
     and jsonb_array_length(v_page -> 'evenements') = 0,
    'page hors plage recalée à 1 lorsque les événements consultés disparaissent de la vue';

  select id into v_mouvement from public.mouvements_stock where cle_idempotence = 'audit-stock-test-0001';
  assert exists (
    select 1 from jsonb_array_elements(public.journal_centralise(
      p_vue => 'nouvelles', p_module => 'stock', p_auteur => 'f0000000-0000-0000-0000-000000000001'
    ) -> 'evenements') e where e ->> 'source' = 'stock' and e ->> 'evenement_id' = v_mouvement::text
      and e -> 'avant' ->> 'physique' = '0' and e -> 'apres' ->> 'physique' = '2'
  ), 'mouvement de stock réutilisé avec quantités avant/après';
  perform public.journal_marquer_consulte('stock', v_mouvement::text);
  assert exists (
    select 1 from jsonb_array_elements(public.journal_centralise(
      p_vue => 'consultees', p_module => 'stock'
    ) -> 'evenements') e where e ->> 'source' = 'stock' and e ->> 'evenement_id' = v_mouvement::text
  ), 'statut consulté séparé également pour les mouvements réutilisés';
end $$;

-- Un rôle ordinaire ne peut ni lire le flux central ni falsifier son journal/son statut.
insert into auth.users (id, email) values ('f0000000-0000-0000-0000-000000000002', 'audit-sales@test.local');
insert into public.profiles (id, nom, role) values
  ('f0000000-0000-0000-0000-000000000002', 'Ventes audit', 'ventes');
insert into auth.users (id, email) values ('f0000000-0000-0000-0000-000000000003', 'audit-owner-2@test.local');
insert into public.profiles (id, nom, role) values
  ('f0000000-0000-0000-0000-000000000003', 'Second propriétaire audit', 'owner');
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
create function pg_temp.assertion(condition boolean, attendu text) returns void language plpgsql as $$
begin
  if not coalesce(condition, false) then raise exception 'ECHEC assertion : %', attendu; end if;
end $$;
grant execute on function pg_temp.attendre_erreur(text, text), pg_temp.assertion(boolean, text) to authenticated, anon;

select set_config('request.jwt.claim.sub', '', true);
select set_config('request.jwt.claim.role', 'service_role', true);
insert into public.categories (id, slug, nom, type, publiee) values
  ('f1000000-0000-0000-0000-000000000002', 'audit-centralise-systeme', 'Catégorie système', 'produit', true);
set local request.jwt.claim.sub = 'f0000000-0000-0000-0000-000000000001';
set local request.jwt.claim.role = 'authenticated';
do $$
begin
  assert exists (select 1 from public.audit_logs
    where entite = 'categories' and entite_id = 'f1000000-0000-0000-0000-000000000002'
      and auteur_id is null and origine = 'systeme'), 'événement automatique identifié comme système';
  assert has_function_privilege('authenticated', 'public.journal_centralise(text,text,uuid,date,date,text,integer,integer)', 'EXECUTE'),
    'RPC journal accordée au rôle authentifié';
  assert not has_function_privilege('anon', 'public.journal_centralise(text,text,uuid,date,date,text,integer,integer)', 'EXECUTE'),
    'RPC journal interdite au rôle anon';
  assert has_function_privilege('authenticated', 'public.journal_marquer_consulte(text,text)', 'EXECUTE')
     and not has_function_privilege('anon', 'public.journal_marquer_consulte(text,text)', 'EXECUTE'),
    'RPC de lecture personnelle réservée aux authentifiés';
  assert not has_function_privilege('authenticated', 'private.audit_sans_donnees_sensibles(jsonb,text)', 'EXECUTE'),
    'fonction interne d’expurgation non appelable directement';
  assert not has_table_privilege('anon', 'public.audit_logs', 'SELECT'),
    'lecture directe des journaux refusée à anon';
end $$;

set local role anon;
set local request.jwt.claim.sub = '';
set local request.jwt.claim.role = 'anon';
select pg_temp.attendre_erreur($q$select public.journal_centralise()$q$, 'permission denied');
select pg_temp.attendre_erreur($q$select public.journal_marquer_consulte('audit','1')$q$, 'permission denied');
reset role;

set local role authenticated;
set local request.jwt.claim.sub = 'f0000000-0000-0000-0000-000000000002';
set local request.jwt.claim.role = 'authenticated';
select pg_temp.assertion((select count(*) = 0 from public.audit_logs), 'RLS masque les événements aux rôles non administrateurs');
select pg_temp.assertion((select count(*) = 0 from public.audit_logs_lues), 'RLS masque les lectures personnelles des autres utilisateurs');
select pg_temp.attendre_erreur($q$select public.journal_centralise()$q$, 'ACCES_REFUSE');
select pg_temp.attendre_erreur($q$select public.journal_marquer_consulte('audit','1')$q$, 'ACCES_REFUSE');
select pg_temp.attendre_erreur($q$update public.audit_logs set action = 'falsifie'$q$, 'permission denied');
select pg_temp.attendre_erreur($q$delete from public.audit_logs$q$, 'permission denied');
select pg_temp.attendre_erreur($q$insert into public.audit_logs_lues (source, evenement_id, user_id) values ('audit','1','f0000000-0000-0000-0000-000000000001')$q$, 'permission denied');
reset role;

set local role authenticated;
set local request.jwt.claim.sub = 'f0000000-0000-0000-0000-000000000003';
select pg_temp.assertion(exists (
  select 1 from jsonb_array_elements(public.journal_centralise(p_vue => 'nouvelles', p_module => 'catalogue') -> 'evenements') e
   where e ->> 'source' = 'audit'
     and e ->> 'entite_id' = 'f1000000-0000-0000-0000-000000000001'
     and e ->> 'action' = 'update'
), 'un autre propriétaire voit l’événement comme non consulté');
select pg_temp.assertion((select count(*) = 0 from public.audit_logs_lues),
  'le statut consulté du premier propriétaire reste invisible au second');
reset role;

rollback;
