-- Tests ciblés du journal centralisé (sans refaire les audits métier existants).
\set ON_ERROR_STOP 1
begin;

insert into auth.users (id, email) values ('f0000000-0000-0000-0000-000000000001', 'audit-owner@test.local');
insert into public.profiles (id, nom, role) values
  ('f0000000-0000-0000-0000-000000000001', 'Propriétaire audit', 'owner');
set local request.jwt.claim.sub = 'f0000000-0000-0000-0000-000000000001';
set local request.jwt.claim.role = 'authenticated';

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
declare v_id bigint; v_mouvement bigint;
begin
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
grant execute on function pg_temp.attendre_erreur(text, text) to authenticated;
set local role authenticated;
set local request.jwt.claim.sub = 'f0000000-0000-0000-0000-000000000002';
select pg_temp.attendre_erreur($q$select public.journal_centralise()$q$, 'ACCES_REFUSE');
select pg_temp.attendre_erreur($q$update public.audit_logs set action = 'falsifie'$q$, 'permission denied');
select pg_temp.attendre_erreur($q$delete from public.audit_logs$q$, 'permission denied');
select pg_temp.attendre_erreur($q$insert into public.audit_logs_lues (source, evenement_id, user_id) values ('audit','1','f0000000-0000-0000-0000-000000000001')$q$, 'permission denied');
reset role;

rollback;
