-- Glorious Destiny — journal métier centralisé.
-- Additif : réutilise audit_logs et les historiques métier append-only existants.
-- Les consultations restent dans une table séparée et ne modifient jamais les événements.

alter table public.audit_logs
  add column module text,
  add column origine text check (origine is null or origine in ('humaine', 'systeme'));

create index audit_logs_module_date_idx on public.audit_logs (module, created_at desc);

create or replace function private.module_audit(p_entite text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
    when p_entite in ('produits', 'categories', 'variantes', 'images_produits', 'promotions') then 'catalogue'
    when p_entite in ('stocks', 'mouvements_stock', 'receptions', 'reception_lignes', 'fournisseurs',
                      'inventaire_ouverture', 'inventaire_ouverture_lignes', 'inventaire_ouverture_saisies',
                      'deverrouillages_stock') then 'stock'
    when p_entite in ('commandes', 'commande_lignes', 'livraisons', 'commande_retours') then 'commandes'
    when p_entite in ('ventes', 'vente_lignes', 'vente_retours', 'vente_retour_lignes') then 'ventes'
    when p_entite in ('paiements', 'depenses', 'categories_depenses', 'modes_paiement') then 'finances'
    when p_entite in ('clientes', 'adresses_clientes') then 'clientes'
    when p_entite in ('services', 'demandes_prestations') then 'prestations'
    when p_entite in ('rendez_vous', 'exceptions_disponibilite', 'disponibilites_services', 'blocages_agenda') then 'agenda'
    when p_entite in ('profiles', 'utilisateurs') then 'equipe'
    when p_entite in ('parametres', 'pays', 'villes', 'emplacements') then 'parametres'
    when p_entite = 'contenus' then 'contenus'
    when p_entite = 'campagnes_marketing' then 'marketing'
    when p_entite in ('preferences_notifications') then 'notifications'
    else 'autres'
  end;
$$;

-- Les anciennes lignes restent inchangées (immuabilité du journal) : leurs nouvelles colonnes
-- restent NULL et l'API leur attribue un module calculé et une origine « indéterminée ».
drop function if exists private.audit_sans_donnees_sensibles(jsonb);
create function private.audit_sans_donnees_sensibles(p_valeur jsonb, p_entite text default null)
returns jsonb
language plpgsql
immutable
set search_path = ''
as $$
declare v jsonb;
begin
  if p_valeur is null then return null; end if;
  if jsonb_typeof(p_valeur) = 'object' then
    select coalesce(jsonb_object_agg(e.key, private.audit_sans_donnees_sensibles(e.value, p_entite)), '{}'::jsonb)
      into v
      from jsonb_each(p_valeur) e
     where e.key !~* '(pass(word)?|mot_de_passe|secret|token|api.?key|authorization|cookie|p256dh|(^auth$)|endpoint|e.?mail|telephone|phone|adresse|encrypted|cle_idempotence)'
       and not case p_entite
         when 'clientes' then e.key ~* '^(nom|notes_internes|auth_user_id|fusionnee_dans)$'
         when 'profiles' then e.key ~* '^(nom)$'
         when 'adresses_clientes' then e.key ~* '^(cliente_id|ville_id|quartier|point_de_repere)$'
         when 'rendez_vous' then e.key ~* '^(cliente_id|notes|motif_annulation)$'
         when 'commandes' then e.key ~* '^(cliente_id|notes_internes|motif_annulation|reference_paiement)$'
         when 'livraisons' then e.key ~* '^(commande_id|ville_id|quartier|point_de_repere|motif_echec)$'
         when 'demandes_prestations' then e.key ~* '^(nom_cliente|precision|traitee_par)$'
         else false
       end;
    return v;
  elsif jsonb_typeof(p_valeur) = 'array' then
    select coalesce(jsonb_agg(private.audit_sans_donnees_sensibles(e.value, p_entite)), '[]'::jsonb)
      into v
      from jsonb_array_elements(p_valeur) e;
    return v;
  end if;
  return p_valeur;
end;
$$;
revoke all on function private.audit_sans_donnees_sensibles(jsonb, text) from public, anon, authenticated;

create or replace function private.journaliser()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_auteur uuid := (select auth.uid());
  v_role text := coalesce(
    nullif(current_setting('request.jwt.claim.role', true), ''),
    nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role'
  );
  v_ancienne jsonb;
  v_nouvelle jsonb;
begin
  v_ancienne := case when tg_op in ('UPDATE', 'DELETE')
    then private.audit_sans_donnees_sensibles(to_jsonb(old), tg_table_name) end;
  v_nouvelle := case when tg_op in ('INSERT', 'UPDATE')
    then private.audit_sans_donnees_sensibles(to_jsonb(new), tg_table_name) end;
  insert into public.audit_logs (auteur_id, action, entite, entite_id, avant, apres, module, origine)
  values (
    v_auteur,
    lower(tg_op),
    tg_table_name,
    coalesce(to_jsonb(new) ->> 'id', to_jsonb(old) ->> 'id', to_jsonb(new) ->> 'cle', to_jsonb(old) ->> 'cle'),
    v_ancienne,
    v_nouvelle,
    private.module_audit(tg_table_name),
    case when v_auteur is not null or v_role in ('anon', 'authenticated') then 'humaine' else 'systeme' end
  );
  return coalesce(new, old);
end;
$$;

-- Tables métier modifiables non couvertes par un historique append-only existant.
-- Les mouvements de stock et les historiques commande/RDV gardent leur journal spécialisé :
-- on ne leur ajoute pas un deuxième trigger d'audit.
do $$
declare t text;
begin
  -- Les transitions de rendez-vous ont déjà leur journal append-only spécialisé.
  if to_regclass('public.rendez_vous') is not null then
    execute 'drop trigger if exists rendez_vous_audit on public.rendez_vous';
  end if;
  foreach t in array array[
    'categories', 'fournisseurs', 'adresses_clientes', 'images_produits',
    'receptions', 'reception_lignes', 'disponibilites_services', 'exceptions_disponibilite',
    'blocages_agenda', 'preferences_notifications', 'campagnes_marketing',
    'villes', 'emplacements'
  ] loop
    if to_regclass(format('public.%I', t)) is not null then
      execute format('drop trigger if exists %I on public.%I', t || '_audit', t);
      execute format('create trigger %I after insert or update or delete on public.%I for each row execute function private.journaliser()', t || '_audit', t);
    end if;
  end loop;
end;
$$;

-- Un statut de lecture par utilisateur et par source historique, totalement distinct de l'événement.
create table public.audit_logs_lues (
  source text not null check (source in ('audit', 'stock', 'agenda')),
  evenement_id text not null check (evenement_id ~ '^[0-9]{1,19}$'),
  user_id uuid not null references auth.users (id) on delete cascade,
  lu_at timestamptz not null default now(),
  primary key (source, evenement_id, user_id)
);
create index audit_logs_lues_user_idx on public.audit_logs_lues (user_id, lu_at desc);
alter table public.audit_logs_lues enable row level security;
revoke all on public.audit_logs_lues from anon, authenticated;
grant select on public.audit_logs_lues to authenticated;
create policy audit_logs_lues_lecture_propre on public.audit_logs_lues
  for select to authenticated using (user_id = (select auth.uid()));

create or replace function public.journal_centralise(
  p_vue text default 'nouvelles',
  p_module text default null,
  p_auteur uuid default null,
  p_du date default null,
  p_au date default null,
  p_recherche text default null,
  p_page integer default 1,
  p_limite integer default 30
)
returns jsonb
language plpgsql
security definer
stable
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_page integer := least(greatest(coalesce(p_page, 1), 1), 100000);
  v_limite integer := least(greatest(coalesce(p_limite, 30), 1), 100);
begin
  if not private.a_role(array[]::text[]) then
    raise exception 'ACCES_REFUSE' using errcode = '42501';
  end if;
  if p_vue is null or p_vue not in ('nouvelles', 'consultees', 'complet') then
    raise exception 'VALIDATION: vue' using errcode = '22023';
  end if;
  if (p_du is not null and not isfinite(p_du)) or (p_au is not null and not isfinite(p_au))
     or (p_du is not null and p_au is not null and p_du > p_au) then
    raise exception 'VALIDATION: dates' using errcode = '22023';
  end if;
  if p_recherche is not null and length(p_recherche) > 200 then
    raise exception 'VALIDATION: recherche' using errcode = '22023';
  end if;
  return (
    with evenements as (
      select 'audit'::text as source, a.id::text as evenement_id, a.action,
             coalesce(a.module, private.module_audit(a.entite)) as module,
             a.entite, a.entite_id, a.auteur_id, pr.nom as auteur_nom,
             coalesce(a.origine, case when a.auteur_id is null then 'indeterminee' else 'humaine' end) as origine,
             private.audit_sans_donnees_sensibles(a.avant, a.entite) as avant,
             private.audit_sans_donnees_sensibles(a.apres, a.entite) as apres, a.created_at, lu.lu_at
        from public.audit_logs a
        left join public.profiles pr on pr.id = a.auteur_id
        left join public.audit_logs_lues lu
          on lu.source = 'audit' and lu.evenement_id = a.id::text and lu.user_id = v_uid
       where a.entite <> 'rendez_vous'
      union all
      select 'stock'::text, m.id::text, m.type, 'stock'::text, 'mouvements_stock'::text,
             m.id::text, m.auteur_id, pr.nom,
             case when m.auteur_id is null then 'indeterminee' else 'humaine' end,
             jsonb_build_object('physique', m.physique_avant),
             jsonb_build_object('physique', m.physique_apres, 'delta_physique', m.delta_physique,
                                'delta_reserve', m.delta_reserve, 'motif', m.motif),
             m.created_at, lu.lu_at
        from public.mouvements_stock m
        left join public.profiles pr on pr.id = m.auteur_id
        left join public.audit_logs_lues lu
          on lu.source = 'stock' and lu.evenement_id = m.id::text and lu.user_id = v_uid
      union all
      select 'agenda'::text, h.id::text, h.evenement, 'agenda'::text, 'rendez_vous'::text,
             h.rendez_vous_id::text, h.auteur_id, pr.nom,
             case when h.auteur_id is null then 'indeterminee' else 'humaine' end,
             jsonb_build_object('statut', h.statut_avant),
             jsonb_build_object('statut', h.statut_apres),
             h.created_at, lu.lu_at
        from public.rendez_vous_historique h
        left join public.profiles pr on pr.id = h.auteur_id
        left join public.audit_logs_lues lu
          on lu.source = 'agenda' and lu.evenement_id = h.id::text and lu.user_id = v_uid
    ), filtres as (
      select e.*
        from evenements e
       where (p_module is null or e.module = p_module)
         and (p_auteur is null or e.auteur_id = p_auteur)
         and (p_du is null or e.created_at >= (p_du::timestamp at time zone 'UTC'))
         and (p_au is null or e.created_at < ((p_au + 1)::timestamp at time zone 'UTC'))
         and (p_recherche is null or btrim(p_recherche) = '' or
              concat_ws(' ', e.action, e.entite, e.entite_id, e.module, e.auteur_nom,
                        e.avant::text, e.apres::text) ilike '%' || btrim(p_recherche) || '%')
         and (p_vue = 'complet' or (p_vue = 'nouvelles' and e.lu_at is null)
                                or (p_vue = 'consultees' and e.lu_at is not null))
    ), total AS (
      select count(*)::bigint as nombre from filtres
    ), page_effective AS (
      select least(v_page, greatest(ceil(total.nombre::numeric / v_limite)::integer, 1)) as numero
        from total
    )
    select jsonb_build_object(
      'total', total.nombre,
      'page', page_effective.numero,
      'limite', v_limite,
      'evenements', coalesce((
        select jsonb_agg(to_jsonb(page_lignes) order by page_lignes.created_at desc, page_lignes.source, page_lignes.evenement_id)
          from (
            select source, evenement_id, action, module, entite, entite_id, auteur_id, auteur_nom,
                   origine, avant, apres, created_at, lu_at
              from filtres
             order by created_at desc, source, evenement_id
             limit v_limite offset (page_effective.numero - 1) * v_limite
          ) page_lignes
      ), '[]'::jsonb),
      'auteurs', coalesce((
        select jsonb_agg(jsonb_build_object('id', x.auteur_id, 'nom', x.auteur_nom) order by x.auteur_nom)
          from (select distinct auteur_id, auteur_nom from evenements where auteur_id is not null) x
      ), '[]'::jsonb)
    )
    from total cross join page_effective
  );
end;
$$;

create or replace function public.journal_marquer_consulte(p_source text, p_evenement_id text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare v_uid uuid := (select auth.uid());
begin
  if not private.a_role(array[]::text[]) or v_uid is null then
    raise exception 'ACCES_REFUSE' using errcode = '42501';
  end if;
  if p_source = 'audit' and p_evenement_id ~ '^[0-9]{1,19}$'
     and exists (select 1 from public.audit_logs where id = p_evenement_id::bigint) then
    insert into public.audit_logs_lues (source, evenement_id, user_id)
    values ('audit', p_evenement_id, v_uid) on conflict do nothing;
  elsif p_source = 'stock' and p_evenement_id ~ '^[0-9]{1,19}$'
     and exists (select 1 from public.mouvements_stock where id = p_evenement_id::bigint) then
    insert into public.audit_logs_lues (source, evenement_id, user_id)
    values ('stock', p_evenement_id, v_uid) on conflict do nothing;
  elsif p_source = 'agenda' and p_evenement_id ~ '^[0-9]{1,19}$'
     and exists (select 1 from public.rendez_vous_historique where id = p_evenement_id::bigint) then
    insert into public.audit_logs_lues (source, evenement_id, user_id)
    values ('agenda', p_evenement_id, v_uid) on conflict do nothing;
  else
    raise exception 'EVENEMENT_INTROUVABLE' using errcode = '22023';
  end if;
end;
$$;

revoke all on function public.journal_centralise(text, text, uuid, date, date, text, integer, integer) from public, anon;
revoke all on function public.journal_marquer_consulte(text, text) from public, anon;
grant execute on function public.journal_centralise(text, text, uuid, date, date, text, integer, integer) to authenticated;
grant execute on function public.journal_marquer_consulte(text, text) to authenticated;

-- Active le flux temps réel seulement si la publication Supabase existe dans cet environnement.
do $$
declare t text;
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach t in array array['audit_logs', 'mouvements_stock', 'rendez_vous_historique', 'audit_logs_lues'] loop
      if to_regclass(format('public.%I', t)) is not null
         and not exists (
           select 1 from pg_publication_tables
            where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t
         ) then
        execute format('alter publication supabase_realtime add table public.%I', t);
      end if;
    end loop;
  end if;
end;
$$;
