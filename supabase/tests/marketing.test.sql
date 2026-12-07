-- Tests marketing (lot B) : consentement par catégorie, désabonnement, rôles, garde-fous de
-- programmation, audiences réelles, cycle sans suppression, envois réservés une seule fois,
-- « envoyé » uniquement sur 201, expirés révoqués, plafond par appareil, clôture.
\set ON_ERROR_STOP 1
begin;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000c1', 'owner-mkt@test.local'),
  ('00000000-0000-0000-0000-0000000000c2', 'ventes-mkt@test.local'),
  ('00000000-0000-0000-0000-0000000000c3', 'stock-mkt@test.local');
insert into public.profiles (id, nom, role) values
  ('00000000-0000-0000-0000-0000000000c1', 'Destiny', 'owner'),
  ('00000000-0000-0000-0000-0000000000c2', 'Ventes', 'ventes'),
  ('00000000-0000-0000-0000-0000000000c3', 'Stock', 'stock');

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
grant execute on function pg_temp.attendre_erreur(text, text) to anon, authenticated, service_role;

-- Demain 10 h et 22 h, heure du salon.
create temp table h as select
  (date_trunc('day', now() at time zone 'Africa/Douala') + interval '1 day 10 hours') at time zone 'Africa/Douala' as demain10,
  (date_trunc('day', now() at time zone 'Africa/Douala') + interval '1 day 22 hours') at time zone 'Africa/Douala' as demain22,
  (date_trunc('day', now() at time zone 'Africa/Douala') + interval '2 days 10 hours') at time zone 'Africa/Douala' as apres10;
grant select on h to anon, authenticated, service_role;

-- 1. Visiteuses : consentement et sujet obligatoires ; abonnement ↔ désabonnement ↔ réabonnement.
set local role anon;
select pg_temp.attendre_erreur(
  $q$select public.abonner_push_public('https://push.example/a', repeat('k', 40), repeat('s', 16), array['nouveautes'], false)$q$,
  'Consentement requis');
select pg_temp.attendre_erreur(
  $q$select public.abonner_push_public('https://push.example/a', repeat('k', 40), repeat('s', 16), array[]::text[], true)$q$,
  'au moins un sujet');
select pg_temp.attendre_erreur(
  $q$select public.abonner_push_public('https://push.example/a', repeat('k', 40), repeat('s', 16), array['inconnu'], true)$q$,
  'check');
select public.abonner_push_public('https://push.example/a', repeat('k', 40), repeat('s', 16), array['nouveautes', 'offres'], true);
select public.abonner_push_public('https://push.example/b', repeat('k', 40), repeat('s', 16), array['salon'], true);
select public.abonner_push_public('https://push.example/c', repeat('k', 40), repeat('s', 16), array['nouveautes'], true);
select public.desabonner_push_public('https://push.example/c');
select pg_temp.attendre_erreur($q$select count(*) from public.abonnements_push_publics$q$, 'permission denied');
select pg_temp.attendre_erreur($q$select public.moteur_campagnes_echues()$q$, 'permission denied');
reset role;
do $$ begin
  assert (select count(*) from public.abonnements_push_publics where revoque_at is null) = 2, 'deux abonnements actifs';
end $$;

-- Équipe : abonnement push de la vendeuse (alerte active) et du stock (alerte coupée).
insert into public.abonnements_push (user_id, endpoint, p256dh, auth) values
  ('00000000-0000-0000-0000-0000000000c2', 'https://push.example/v', repeat('k', 40), repeat('s', 16)),
  ('00000000-0000-0000-0000-0000000000c3', 'https://push.example/s', repeat('k', 40), repeat('s', 16));
insert into public.preferences_notifications (user_id, push_actif) values
  ('00000000-0000-0000-0000-0000000000c2', true),
  ('00000000-0000-0000-0000-0000000000c3', false);

-- 2. Vendeuse : aucun accès.
set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000c2', true) is not null as ok \gset
select pg_temp.attendre_erreur($q$select public.campagnes_marketing_liste()$q$, 'Réservé à la propriétaire');
select pg_temp.attendre_erreur($q$select public.etat_moteur_push()$q$, 'Réservé à la propriétaire');
select pg_temp.attendre_erreur($q$select public.audience_marketing('nouveautes', 'abonnees', '{}')$q$, 'Réservé à la propriétaire');

-- 3. Propriétaire : audiences réelles (consentement par catégorie, rôles, alerte push).
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000c1', true) is not null as ok \gset
do $$ begin
  assert public.audience_marketing('nouveautes', 'abonnees', '{}') = 1, 'nouveautés : a seulement (c révoqué)';
  assert public.audience_marketing('salon', 'abonnees', '{}') = 1, 'salon : b';
  assert public.audience_marketing('conseils', 'abonnees', '{}') = 0, 'conseils : personne';
  assert public.audience_marketing('salon', 'equipe', '{}') = 1, 'équipe : la vendeuse seulement (alerte push active)';
  assert public.audience_marketing('salon', 'equipe', array['stock']) = 0, 'rôle stock : alerte coupée';
  assert (public.etat_moteur_push() ->> 'actif')::boolean = false, 'envoi non activé';
end $$;

-- 4. Saisie : destination, image, rôles.
select pg_temp.attendre_erreur($q$select public.enregistrer_campagne(null, '{"nom":"Interne","titre":"Lien","message":"Vers l espace équipe","lien":"/admin/stock","categorie":"nouveautes"}')$q$, 'check');
select pg_temp.attendre_erreur($q$select public.enregistrer_campagne(null, '{"nom":"Interne","titre":"Lien","message":"Autre domaine","lien":"https://x.y","categorie":"nouveautes"}')$q$, 'check');
select pg_temp.attendre_erreur(format($q$select public.enregistrer_campagne(null, '{"nom":"Image","titre":"Image","message":"Image absente","categorie":"nouveautes","image_contenu_id":"%s"}')$q$, gen_random_uuid()), 'Image introuvable');
select pg_temp.attendre_erreur($q$select public.enregistrer_campagne(null, '{"nom":"Rôles","titre":"Rôles","message":"Rôles pour abonnées","categorie":"nouveautes","roles_cibles":["ventes"]}')$q$, 'check');
create temp table cmp as select public.enregistrer_campagne(null,
  '{"nom":"Arrivage décembre","titre":"Nouveautés","message":"Les nouvelles perruques sont là","lien":"/perruques","categorie":"nouveautes"}') as id;
grant select on cmp to service_role;
select public.enregistrer_campagne((select id from cmp),
  '{"nom":"Arrivage décembre","titre":"Nouveautés","message":"Les nouvelles perruques arrivent","lien":"/perruques","categorie":"nouveautes"}');

-- 5. Programmation : garde-fous, retour en brouillon, espacement par audience.
select pg_temp.attendre_erreur($q$select public.programmer_campagne((select id from cmp), now() - interval '1 day')$q$, 'au moins 5 minutes');
select pg_temp.attendre_erreur($q$select public.programmer_campagne((select id from cmp), now() + interval '90 days')$q$, '60 jours');
select pg_temp.attendre_erreur($q$select public.programmer_campagne((select id from cmp), (select demain22 from h))$q$, 'entre 21 h et 8 h');
select public.programmer_campagne((select id from cmp), (select demain10 from h));
select pg_temp.attendre_erreur($q$select public.enregistrer_campagne((select id from cmp), '{"nom":"X nom","titre":"X titre","message":"Modif interdite","categorie":"offres"}')$q$, 'Seul un brouillon');
select public.deprogrammer_campagne((select id from cmp));
select public.programmer_campagne((select id from cmp), (select demain10 from h));
create temp table cmp2 as select public.enregistrer_campagne(null,
  '{"nom":"Deuxième","titre":"Offre","message":"Deuxième campagne","categorie":"offres"}') as id;
grant select on cmp2 to service_role;
select pg_temp.attendre_erreur($q$select public.programmer_campagne((select id from cmp2), (select demain10 from h) + interval '2 hours')$q$, 'moins de 20 h');
select public.programmer_campagne((select id from cmp2), (select apres10 from h));
do $$ begin
  assert (select count(*) from jsonb_array_elements(public.campagnes_marketing_liste()) x where x ->> 'statut' = 'programmee') = 2, 'deux programmées';
  assert (select (x ->> 'audience_actuelle')::int from jsonb_array_elements(public.campagnes_marketing_liste()) x where x ->> 'nom' = 'Arrivage décembre') = 1, 'audience actuelle réelle';
end $$;
reset role;

-- 6. Serveur : rien avant l'échéance ; à l'échéance, destinataires figés une seule fois.
set local role service_role;
do $$ begin
  assert public.moteur_preparer_envois((select id from cmp)) = 0, 'pas avant l''échéance';
end $$;
reset role;
update public.campagnes_marketing set envoi_prevu_at = now() - interval '1 minute' where id = (select id from cmp);
set local role service_role;
select public.moteur_marketing_passage(false, null);
do $$
declare r record; n int := 0; v_id bigint;
begin
  assert (select count(*) from public.moteur_campagnes_echues()) = 1, 'une campagne échue';
  assert public.moteur_campagne((select id from cmp)) ->> 'lien' = '/perruques', 'contenu lisible par le serveur';
  assert public.moteur_preparer_envois((select id from cmp)) = 1, 'un destinataire (a)';
  assert public.moteur_preparer_envois((select id from cmp)) = 0, 'idempotent';
  for r in select * from public.moteur_reserver_envois((select id from cmp), 50) loop
    n := n + 1;
    assert r.endpoint = 'https://push.example/a', 'bon appareil';
    assert public.moteur_noter_envoi(r.envoi_id, 500) = 'echec', '500 = échec';
  end loop;
  assert n = 1, 'un envoi réservé';
  select envoi_id into v_id from public.moteur_reserver_envois((select id from cmp), 50);
  assert v_id is not null, 'nouvelle tentative après 500';
  assert public.moteur_terminer_campagne((select id from cmp)) = false, 'pas close : envoi en cours';
  assert (select count(*) from public.moteur_reserver_envois((select id from cmp), 50)) = 0, 'jamais deux fois le même';
  assert public.moteur_noter_envoi(v_id, 201) = 'envoye', '201 = envoyé';
  assert public.moteur_noter_envoi(v_id, 201) is null, 'déjà noté';
  assert public.moteur_terminer_campagne((select id from cmp)) = true, 'close';
end $$;
reset role;
select pg_temp.attendre_erreur($q$update public.envois_campagne set statut = 'envoye', code_http = 200$q$, 'check');

-- 7. Passage du moteur avec l'interrupteur fermé : l'interface dit toujours « non activé ».
set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000c1', true) is not null as ok \gset
do $$ begin
  assert (public.etat_moteur_push() ->> 'actif')::boolean = false, 'interrupteur fermé';
  assert (select x ->> 'statut' from jsonb_array_elements(public.campagnes_marketing_liste()) x where x ->> 'nom' = 'Arrivage décembre') = 'envoyee', 'envoyée';
  assert (select (x -> 'envois' ->> 'envoye')::int from jsonb_array_elements(public.campagnes_marketing_liste()) x where x ->> 'nom' = 'Arrivage décembre') = 1, 'bilan réel';
end $$;
select pg_temp.attendre_erreur($q$select public.annuler_campagne((select id from cmp))$q$, 'brouillon ou programmée');
select pg_temp.attendre_erreur($q$select public.deprogrammer_campagne((select id from cmp))$q$, 'Envoi déjà commencé');
reset role;

-- 8. Plafond par appareil et expiration : « a » a reçu il y a moins de 20 h → « limite ».
update public.campagnes_marketing set envoi_prevu_at = now() - interval '1 minute' where id = (select id from cmp2);
update public.abonnements_push_publics set sujets = array['nouveautes', 'offres'] where endpoint = 'https://push.example/b';
set local role service_role;
do $$
declare r record;
begin
  assert public.moteur_preparer_envois((select id from cmp2)) = 2, 'a et b';
  for r in select * from public.moteur_reserver_envois((select id from cmp2), 50) loop
    assert r.endpoint = 'https://push.example/b', 'seul b est tenté';
    assert public.moteur_noter_envoi(r.envoi_id, 410) = 'expire', '410 = expiré';
  end loop;
  assert public.moteur_terminer_campagne((select id from cmp2)) = true, 'close';
end $$;
reset role;
do $$ begin
  assert (select count(*) from public.envois_campagne where campagne_id = (select id from cmp2) and statut = 'limite') = 1, 'a plafonné';
  assert (select revoque_at is not null from public.abonnements_push_publics where endpoint = 'https://push.example/b'), 'b révoqué';
end $$;

-- 9. Annulation d'une campagne programmée : archivée, toujours listée.
set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000c1', true) is not null as ok \gset
create temp table cmp3 as select public.enregistrer_campagne(null,
  '{"nom":"Équipe","titre":"Réunion","message":"Message à l équipe","categorie":"salon","audience":"equipe","roles_cibles":["ventes"]}') as id;
select public.programmer_campagne((select id from cmp3), (select demain10 from h));
select public.annuler_campagne((select id from cmp3));
do $$ begin
  assert (select x ->> 'statut' from jsonb_array_elements(public.campagnes_marketing_liste()) x where x ->> 'nom' = 'Équipe') = 'annulee', 'annulée, toujours listée';
end $$;
reset role;

rollback;
\echo TESTS MARKETING PASSÉS
