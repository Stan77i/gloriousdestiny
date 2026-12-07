-- Tests marketing (lot B) : consentement, désabonnement, rôles, cycle d'une campagne sans
-- suppression, statut « envoyé » uniquement sur réponse 201, abonnements expirés révoqués.
\set ON_ERROR_STOP 1
begin;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000c1', 'owner-mkt@test.local'),
  ('00000000-0000-0000-0000-0000000000c2', 'ventes-mkt@test.local');
insert into public.profiles (id, nom, role) values
  ('00000000-0000-0000-0000-0000000000c1', 'Destiny', 'owner'),
  ('00000000-0000-0000-0000-0000000000c2', 'Ventes', 'ventes');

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

-- 1. Visiteuse : consentement obligatoire, puis abonnement ↔ désabonnement ↔ réabonnement.
set local role anon;
select pg_temp.attendre_erreur(
  $q$select public.abonner_push_public('https://push.example/a', repeat('k', 40), repeat('s', 16), false)$q$,
  'Consentement requis');
select public.abonner_push_public('https://push.example/a', repeat('k', 40), repeat('s', 16), true);
select public.abonner_push_public('https://push.example/b', repeat('k', 40), repeat('s', 16), true);
select public.desabonner_push_public('https://push.example/b');
select pg_temp.attendre_erreur($q$select count(*) from public.abonnements_push_publics$q$, 'permission denied');
reset role;
do $$ begin
  assert (select count(*) from public.abonnements_push_publics where revoque_at is null) = 1, 'un abonnement actif';
end $$;
set local role anon;
select public.abonner_push_public('https://push.example/b', repeat('k', 40), repeat('s', 16), true);
select public.desabonner_push_public('https://push.example/b');
reset role;
do $$ begin
  assert (select count(*) from public.abonnements_push_publics) = 2, 'réabonnement sans doublon';
end $$;

-- 2. Vendeuse : aucun accès aux campagnes.
set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000c2', true) is not null as ok \gset
select pg_temp.attendre_erreur($q$select public.campagnes_marketing_liste()$q$, 'Réservé à la propriétaire');
select pg_temp.attendre_erreur($q$select public.enregistrer_campagne(null, 'Nouveautés', 'Les nouvelles perruques sont là', '/perruques')$q$, 'Réservé à la propriétaire');
select pg_temp.attendre_erreur($q$select public.preparer_envois_campagne(gen_random_uuid())$q$, 'permission denied');

-- 3. Propriétaire : brouillon → programmée ↔ brouillon → programmée.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000c1', true) is not null as ok \gset
create temp table cmp as select public.enregistrer_campagne(null, 'Nouveautés', 'Les nouvelles perruques sont là', '/perruques') as id;
grant select on cmp to service_role;
select pg_temp.attendre_erreur($q$select public.enregistrer_campagne(null, 'Lien', 'Vers l espace équipe', '/admin/stock')$q$, 'check');
select public.enregistrer_campagne((select id from cmp), 'Nouveautés', 'Les nouvelles perruques arrivent', '/perruques');
select pg_temp.attendre_erreur($q$select public.programmer_campagne((select id from cmp), now() - interval '1 day')$q$, 'dans le futur');
select public.programmer_campagne((select id from cmp), now() + interval '1 hour');
select pg_temp.attendre_erreur($q$select public.enregistrer_campagne((select id from cmp), 'X titre', 'Modif interdite', '/')$q$, 'Seul un brouillon');
select public.deprogrammer_campagne((select id from cmp));
select public.programmer_campagne((select id from cmp), now() + interval '1 hour');
do $$ begin
  assert public.audience_push_publique() = 1, 'audience réelle';
  assert (public.campagnes_marketing_liste() -> 0 ->> 'statut') = 'programmee', 'programmée';
end $$;
reset role;

-- 4. Serveur : rien avant l'échéance ; à l'échéance, destinataires figés ; 201 seul = envoyé.
set local role service_role;
do $$ begin
  assert public.preparer_envois_campagne((select id from cmp)) = 0, 'pas avant l''échéance';
end $$;
reset role;
update public.campagnes_marketing set envoi_prevu_at = now() - interval '1 minute' where id = (select id from cmp);
set local role service_role;
do $$
declare a uuid := (select id from public.abonnements_push_publics where endpoint = 'https://push.example/a');
begin
  assert public.preparer_envois_campagne((select id from cmp)) = 1, 'un destinataire actif';
  assert public.preparer_envois_campagne((select id from cmp)) = 0, 'idempotent';
  assert public.noter_envoi_campagne((select id from cmp), a, 500) = 'echec', '500 = échec';
  assert public.noter_envoi_campagne((select id from cmp), a, 201) = 'envoye', '201 = envoyé';
  assert public.noter_envoi_campagne((select id from cmp), a, 201) is null, 'déjà envoyé : rien';
end $$;
reset role;
select pg_temp.attendre_erreur(
  $q$update public.envois_campagne set statut = 'envoye', code_http = 200$q$, 'check');

-- 5. Envoi commencé : plus de retour en brouillon ; annulation = archivage, jamais suppression.
set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000c1', true) is not null as ok \gset
select pg_temp.attendre_erreur($q$select public.deprogrammer_campagne((select id from cmp))$q$, 'Envoi déjà commencé');
select public.annuler_campagne((select id from cmp));
do $$ begin
  assert (public.campagnes_marketing_liste() -> 0 ->> 'statut') = 'annulee', 'annulée, toujours listée';
  assert (public.campagnes_marketing_liste() -> 0 -> 'envois' ->> 'envoye') = '1', 'bilan réel conservé';
end $$;
reset role;

-- 6. Abonnement expiré (410) : révoqué automatiquement.
insert into public.campagnes_marketing (titre, message, lien, statut, envoi_prevu_at, cree_par)
values ('Deuxième', 'Deuxième campagne', '/', 'programmee', now() - interval '1 minute',
        '00000000-0000-0000-0000-0000000000c1');
set local role service_role;
do $$
declare
  c uuid := (select id from public.campagnes_marketing where titre = 'Deuxième');
  a uuid := (select id from public.abonnements_push_publics where endpoint = 'https://push.example/a');
begin
  perform public.preparer_envois_campagne(c);
  assert public.noter_envoi_campagne(c, a, 410) = 'expire', '410 = expiré';
end $$;
reset role;
do $$ begin
  assert (select revoque_at is not null from public.abonnements_push_publics where endpoint = 'https://push.example/a'), 'révoqué';
end $$;

rollback;
\echo marketing : OK
