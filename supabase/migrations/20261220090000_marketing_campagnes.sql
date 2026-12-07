-- Glorious Destiny — marketing (chantier tutoriels & notifications, lot B).
-- PRÉPARÉE LOCALEMENT, NON APPLIQUÉE. Aucun envoi n'existe tant que la fonction serveur
-- (Edge Function, clé VAPID privée côté serveur) n'est pas déployée : l'interface doit le dire.
--
-- Principes :
-- - Abonnement des visiteuses (sans compte) au Web Push : consentement explicite, horodaté,
--   révocable par le même appareil (geste inverse : se désabonner). Aucune donnée personnelle.
-- - Campagnes gérées par la propriétaire et l'administration seulement (private.a_role(array[])).
--   Pas de nouvelle permission nommée : private.peut() et src/domain/roles.ts restent inchangés.
-- - Une campagne n'est jamais supprimée : brouillon → programmée ↔ (retour en brouillon),
--   annulée ; « envoyée » n'existe que ligne par ligne, et seulement sur réponse 201 du service push.
-- - Les envois sont écrits par le serveur seulement (service_role), jamais par le navigateur.

-- ---------------------------------------------------------------------------
-- Abonnements push des visiteuses
-- ---------------------------------------------------------------------------
create table public.abonnements_push_publics (
  id uuid primary key default gen_random_uuid(),
  endpoint text not null unique check (endpoint ~ '^https://' and length(endpoint) <= 1000),
  p256dh text not null check (length(p256dh) between 20 and 200),
  auth text not null check (length(auth) between 10 and 100),
  consentement_at timestamptz not null,
  revoque_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index abonnements_push_publics_actifs_idx
  on public.abonnements_push_publics (created_at) where revoque_at is null;

-- ---------------------------------------------------------------------------
-- Campagnes
-- ---------------------------------------------------------------------------
create table public.campagnes_marketing (
  id uuid primary key default gen_random_uuid(),
  titre text not null check (length(trim(titre)) between 3 and 60),
  message text not null check (length(trim(message)) between 3 and 180),
  -- Destination sur le site public uniquement (jamais l'espace équipe, jamais un autre domaine).
  lien text not null default '/' check (lien ~ '^/[a-z0-9/_-]*$' and lien !~ '^/admin'),
  statut text not null default 'brouillon'
    check (statut in ('brouillon', 'programmee', 'annulee')),
  envoi_prevu_at timestamptz,
  -- Programmée : date obligatoire ; brouillon : aucune ; annulée : la date reste (historique).
  check (statut <> 'programmee' or envoi_prevu_at is not null),
  check (statut <> 'brouillon' or envoi_prevu_at is null),
  cree_par uuid not null references auth.users (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index campagnes_marketing_date_idx on public.campagnes_marketing (created_at desc);

-- Une ligne par abonnement visé. Statut « envoye » seulement avec un code 201.
create table public.envois_campagne (
  campagne_id uuid not null references public.campagnes_marketing (id),
  abonnement_id uuid not null references public.abonnements_push_publics (id),
  statut text not null default 'en_attente'
    check (statut in ('en_attente', 'envoye', 'echec', 'expire')),
  code_http integer,
  tente_at timestamptz,
  primary key (campagne_id, abonnement_id),
  check (statut <> 'envoye' or code_http = 201),
  check (statut <> 'expire' or code_http in (404, 410)),
  check ((statut = 'en_attente') = (tente_at is null))
);

-- ---------------------------------------------------------------------------
-- Sécurité : aucune lecture directe par le navigateur, tout passe par les fonctions.
-- ---------------------------------------------------------------------------
alter table public.abonnements_push_publics enable row level security;
alter table public.campagnes_marketing enable row level security;
alter table public.envois_campagne enable row level security;
revoke all on public.abonnements_push_publics, public.campagnes_marketing, public.envois_campagne
  from anon, authenticated;
grant select, insert, update on public.abonnements_push_publics, public.envois_campagne to service_role;
grant select on public.campagnes_marketing to service_role;

-- ---------------------------------------------------------------------------
-- Visiteuses : s'abonner ↔ se désabonner (même appareil, identifié par son endpoint)
-- ---------------------------------------------------------------------------
create or replace function public.abonner_push_public(
  p_endpoint text, p_p256dh text, p_auth text, p_consentement boolean
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_consentement is distinct from true then
    raise exception 'Consentement requis pour recevoir les nouveautés' using errcode = '22023';
  end if;
  insert into public.abonnements_push_publics (endpoint, p256dh, auth, consentement_at)
  values (p_endpoint, p_p256dh, p_auth, now())
  on conflict (endpoint) do update
    set p256dh = excluded.p256dh, auth = excluded.auth,
        consentement_at = now(), revoque_at = null, updated_at = now();
end $$;

create or replace function public.desabonner_push_public(p_endpoint text)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.abonnements_push_publics
     set revoque_at = now(), updated_at = now()
   where endpoint = p_endpoint and revoque_at is null;
$$;

-- ---------------------------------------------------------------------------
-- Équipe (propriétaire, administration) : campagnes
-- ---------------------------------------------------------------------------
create or replace function private.exiger_marketing()
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not private.a_role(array[]::text[]) then
    raise exception 'Réservé à la propriétaire et à l''administration' using errcode = '42501';
  end if;
end $$;

-- Créer (p_id null) ou modifier un brouillon.
create or replace function public.enregistrer_campagne(
  p_id uuid, p_titre text, p_message text, p_lien text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  perform private.exiger_marketing();
  if p_id is null then
    insert into public.campagnes_marketing (titre, message, lien, cree_par)
    values (trim(p_titre), trim(p_message), coalesce(nullif(p_lien, ''), '/'), auth.uid())
    returning id into v_id;
  else
    update public.campagnes_marketing
       set titre = trim(p_titre), message = trim(p_message),
           lien = coalesce(nullif(p_lien, ''), '/'), updated_at = now()
     where id = p_id and statut = 'brouillon'
    returning id into v_id;
    if v_id is null then
      raise exception 'Seul un brouillon peut être modifié' using errcode = '22023';
    end if;
  end if;
  return v_id;
end $$;

-- Programmer ↔ remettre en brouillon (geste inverse, tant que rien n'est parti).
create or replace function public.programmer_campagne(p_id uuid, p_envoi_prevu_at timestamptz)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.exiger_marketing();
  if p_envoi_prevu_at is null or p_envoi_prevu_at < now() - interval '1 minute' then
    raise exception 'La date d''envoi doit être dans le futur' using errcode = '22023';
  end if;
  update public.campagnes_marketing
     set statut = 'programmee', envoi_prevu_at = p_envoi_prevu_at, updated_at = now()
   where id = p_id and statut = 'brouillon';
  if not found then
    raise exception 'Seul un brouillon peut être programmé' using errcode = '22023';
  end if;
end $$;

create or replace function public.deprogrammer_campagne(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.exiger_marketing();
  if exists (select 1 from public.envois_campagne where campagne_id = p_id and statut <> 'en_attente') then
    raise exception 'Envoi déjà commencé : la campagne ne peut plus revenir en brouillon' using errcode = '22023';
  end if;
  delete from public.envois_campagne where campagne_id = p_id;
  update public.campagnes_marketing
     set statut = 'brouillon', envoi_prevu_at = null, updated_at = now()
   where id = p_id and statut = 'programmee';
  if not found then
    raise exception 'Cette campagne n''est pas programmée' using errcode = '22023';
  end if;
end $$;

-- Annuler : archivée, jamais supprimée. Les envois non tentés ne partiront pas.
create or replace function public.annuler_campagne(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.exiger_marketing();
  update public.campagnes_marketing
     set statut = 'annulee', updated_at = now()
   where id = p_id and statut in ('brouillon', 'programmee');
  if not found then
    raise exception 'Campagne introuvable ou déjà annulée' using errcode = '22023';
  end if;
end $$;

-- Liste avec le bilan RÉEL des envois (aucun chiffre estimé).
create or replace function public.campagnes_marketing_liste()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.exiger_marketing();
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', c.id, 'titre', c.titre, 'message', c.message, 'lien', c.lien, 'statut', c.statut,
      'envoi_prevu_at', c.envoi_prevu_at, 'created_at', c.created_at,
      'envois', (
        select jsonb_build_object(
          'en_attente', count(*) filter (where e.statut = 'en_attente'),
          'envoye', count(*) filter (where e.statut = 'envoye'),
          'echec', count(*) filter (where e.statut = 'echec'),
          'expire', count(*) filter (where e.statut = 'expire')
        )
        from public.envois_campagne e where e.campagne_id = c.id
      )
    ) order by c.created_at desc)
    from public.campagnes_marketing c
  ), '[]'::jsonb);
end $$;

-- Audience réelle : nombre d'appareils abonnés actuellement (sans aucune donnée personnelle).
create or replace function public.audience_push_publique()
returns integer
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.exiger_marketing();
  return (select count(*)::integer from public.abonnements_push_publics where revoque_at is null);
end $$;

-- ---------------------------------------------------------------------------
-- Serveur (Edge Function, service_role uniquement) : préparer puis noter chaque tentative.
-- Schéma public pour être appelables par l'API, mais jamais par anon ni authenticated.
-- ---------------------------------------------------------------------------
-- Fige la liste des destinataires d'une campagne arrivée à échéance (idempotent).
create or replace function public.preparer_envois_campagne(p_id uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_n integer;
begin
  if not exists (
    select 1 from public.campagnes_marketing
     where id = p_id and statut = 'programmee' and envoi_prevu_at <= now()
  ) then
    return 0;
  end if;
  insert into public.envois_campagne (campagne_id, abonnement_id)
  select p_id, a.id from public.abonnements_push_publics a where a.revoque_at is null
  on conflict do nothing;
  get diagnostics v_n = row_count;
  return v_n;
end $$;

-- Note le résultat d'une tentative à partir du code HTTP du service push.
-- 201 → envoyé ; 404/410 → abonnement expiré (révoqué) ; autre → échec.
create or replace function public.noter_envoi_campagne(p_campagne uuid, p_abonnement uuid, p_code integer)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_statut text := case when p_code = 201 then 'envoye' when p_code in (404, 410) then 'expire' else 'echec' end;
begin
  update public.envois_campagne
     set statut = v_statut, code_http = p_code, tente_at = now()
   where campagne_id = p_campagne and abonnement_id = p_abonnement and statut in ('en_attente', 'echec')
     and exists (select 1 from public.campagnes_marketing c where c.id = p_campagne and c.statut = 'programmee');
  if not found then return null; end if;
  if v_statut = 'expire' then
    update public.abonnements_push_publics set revoque_at = now(), updated_at = now()
     where id = p_abonnement and revoque_at is null;
  end if;
  return v_statut;
end $$;

-- ---------------------------------------------------------------------------
-- Droits d'exécution
-- ---------------------------------------------------------------------------
revoke all on function public.abonner_push_public(text, text, text, boolean),
  public.desabonner_push_public(text),
  private.exiger_marketing(),
  public.enregistrer_campagne(uuid, text, text, text),
  public.programmer_campagne(uuid, timestamptz),
  public.deprogrammer_campagne(uuid),
  public.annuler_campagne(uuid),
  public.campagnes_marketing_liste(),
  public.audience_push_publique(),
  public.preparer_envois_campagne(uuid),
  public.noter_envoi_campagne(uuid, uuid, integer)
  from public, anon, authenticated;

grant execute on function public.abonner_push_public(text, text, text, boolean),
  public.desabonner_push_public(text) to anon, authenticated;
grant execute on function private.exiger_marketing(),
  public.enregistrer_campagne(uuid, text, text, text),
  public.programmer_campagne(uuid, timestamptz),
  public.deprogrammer_campagne(uuid),
  public.annuler_campagne(uuid),
  public.campagnes_marketing_liste(),
  public.audience_push_publique() to authenticated;
grant execute on function public.preparer_envois_campagne(uuid),
  public.noter_envoi_campagne(uuid, uuid, integer) to service_role;
