-- Glorious Destiny — marketing (chantier tutoriels & notifications, lot B).
-- PRÉPARÉE LOCALEMENT, NON APPLIQUÉE. Aucun envoi n'existe tant que la fonction serveur
-- supabase/functions/envoyer-campagnes n'est pas déployée avec ses secrets (clé VAPID privée
-- côté serveur uniquement) ET son interrupteur d'envoi activé : l'interface l'affiche.
--
-- Principes :
-- - Visiteuses (sans compte) : abonnement Web Push avec consentement explicite PAR CATÉGORIE,
--   horodaté, révocable par le même appareil (geste inverse : se désabonner). Aucune donnée
--   personnelle. Une visiteuse n'est jamais comptée hors des catégories qu'elle a acceptées.
-- - Équipe : abonnements push existants (public.abonnements_push, consentement déjà recueilli),
--   membres actifs ayant laissé l'alerte push active (preferences_notifications.push_actif).
-- - Campagnes gérées par la propriétaire et l'administration seulement (private.a_role(array[])).
--   Aucune nouvelle permission nommée : private.peut() et src/domain/roles.ts restent inchangés.
-- - Une campagne n'est jamais supprimée : brouillon → programmée ↔ brouillon → envoyée, ou
--   annulée. « Envoyé » n'existe que par destinataire et seulement sur réponse 201.
-- - Garde-fous : pas d'envoi la nuit (21 h – 8 h, heure du salon), une campagne par audience
--   sur 20 h, un même appareil reçoit au plus un message marketing sur 20 h, 3 tentatives
--   au plus, envois réservés un à un (jamais deux fois le même).

-- ---------------------------------------------------------------------------
-- Abonnements push des visiteuses
-- ---------------------------------------------------------------------------
create table public.abonnements_push_publics (
  id uuid primary key default gen_random_uuid(),
  endpoint text not null unique check (endpoint ~ '^https://' and length(endpoint) <= 1000),
  p256dh text not null check (length(p256dh) between 20 and 200),
  auth text not null check (length(auth) between 10 and 100),
  -- Catégories acceptées explicitement (au moins une).
  sujets text[] not null check (cardinality(sujets) between 1 and 4
    and sujets <@ array['nouveautes', 'offres', 'salon', 'conseils']::text[]),
  consentement_at timestamptz not null,
  revoque_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index abonnements_push_publics_actifs_idx
  on public.abonnements_push_publics using gin (sujets) where revoque_at is null;

-- ---------------------------------------------------------------------------
-- Campagnes
-- ---------------------------------------------------------------------------
create table public.campagnes_marketing (
  id uuid primary key default gen_random_uuid(),
  nom text not null check (length(trim(nom)) between 3 and 80),
  titre text not null check (length(trim(titre)) between 3 and 60),
  message text not null check (length(trim(message)) between 3 and 180),
  -- Destination : une page du site public uniquement (jamais l'espace équipe, jamais un autre domaine).
  lien text not null default '/' check (lien ~ '^/[a-z0-9/_-]*$' and lien !~ '^/admin'),
  image_contenu_id uuid references public.contenus (id),
  categorie text not null check (categorie = any (array['nouveautes', 'offres', 'salon', 'conseils'])),
  audience text not null default 'abonnees' check (audience in ('abonnees', 'equipe')),
  -- Audience « equipe » : rôles visés (vide = tout le personnel). Interdit pour « abonnees ».
  roles_cibles text[] not null default '{}'
    check (roles_cibles <@ array['owner', 'admin', 'ventes', 'stock', 'logistique']::text[]),
  check (audience = 'equipe' or cardinality(roles_cibles) = 0),
  statut text not null default 'brouillon'
    check (statut in ('brouillon', 'programmee', 'envoyee', 'annulee')),
  envoi_prevu_at timestamptz,
  envoyee_at timestamptz,
  -- Programmée ou envoyée : date obligatoire ; brouillon : aucune ; annulée : la date reste.
  check (statut not in ('programmee', 'envoyee') or envoi_prevu_at is not null),
  check (statut <> 'brouillon' or envoi_prevu_at is null),
  check ((statut = 'envoyee') = (envoyee_at is not null)),
  cree_par uuid not null references auth.users (id),
  modifie_par uuid references auth.users (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index campagnes_marketing_date_idx on public.campagnes_marketing (created_at desc);
create index campagnes_marketing_a_envoyer_idx
  on public.campagnes_marketing (envoi_prevu_at) where statut = 'programmee';

-- Une ligne par appareil visé, figée à l'échéance.
create table public.envois_campagne (
  id bigint generated always as identity primary key,
  campagne_id uuid not null references public.campagnes_marketing (id),
  abonnement_public_id uuid references public.abonnements_push_publics (id),
  abonnement_equipe_id uuid references public.abonnements_push (id),
  check (num_nonnulls(abonnement_public_id, abonnement_equipe_id) = 1),
  statut text not null default 'en_attente'
    check (statut in ('en_attente', 'en_cours', 'envoye', 'echec', 'expire', 'limite')),
  tentatives smallint not null default 0 check (tentatives between 0 and 3),
  code_http integer,
  tente_at timestamptz,
  check (statut <> 'envoye' or code_http = 201),
  check (statut <> 'expire' or code_http in (404, 410)),
  check (statut not in ('en_cours', 'envoye', 'echec', 'expire') or tente_at is not null)
);
create unique index envois_campagne_public_uidx
  on public.envois_campagne (campagne_id, abonnement_public_id) where abonnement_public_id is not null;
create unique index envois_campagne_equipe_uidx
  on public.envois_campagne (campagne_id, abonnement_equipe_id) where abonnement_equipe_id is not null;
create index envois_campagne_recus_public_idx
  on public.envois_campagne (abonnement_public_id, tente_at) where statut = 'envoye';
create index envois_campagne_recus_equipe_idx
  on public.envois_campagne (abonnement_equipe_id, tente_at) where statut = 'envoye';

-- Passage de la fonction serveur : seule preuve que l'envoi est réellement en service.
create table public.marketing_moteur (
  id boolean primary key default true check (id),
  dernier_passage_at timestamptz not null,
  envoi_actif boolean not null,
  vapid_publique text check (vapid_publique is null or vapid_publique ~ '^[A-Za-z0-9_-]{80,100}$')
);

-- ---------------------------------------------------------------------------
-- Sécurité : aucune lecture directe par le navigateur, tout passe par les fonctions.
-- ---------------------------------------------------------------------------
alter table public.abonnements_push_publics enable row level security;
alter table public.campagnes_marketing enable row level security;
alter table public.envois_campagne enable row level security;
alter table public.marketing_moteur enable row level security;
revoke all on public.abonnements_push_publics, public.campagnes_marketing, public.envois_campagne,
  public.marketing_moteur from anon, authenticated;

-- ---------------------------------------------------------------------------
-- Visiteuses : s'abonner ↔ se désabonner (même appareil, identifié par son endpoint)
-- ---------------------------------------------------------------------------
create or replace function public.abonner_push_public(
  p_endpoint text, p_p256dh text, p_auth text, p_sujets text[], p_consentement boolean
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
  if coalesce(cardinality(p_sujets), 0) = 0 then
    raise exception 'Choisissez au moins un sujet' using errcode = '22023';
  end if;
  insert into public.abonnements_push_publics (endpoint, p256dh, auth, sujets, consentement_at)
  values (p_endpoint, p_p256dh, p_auth, p_sujets, now())
  on conflict (endpoint) do update
    set p256dh = excluded.p256dh, auth = excluded.auth, sujets = excluded.sujets,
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
-- Ciblage (interne) : appareils consentants d'une audience, à l'instant présent.
-- ---------------------------------------------------------------------------
create or replace function private.cibles_marketing(p_categorie text, p_audience text, p_roles text[])
returns table (abonnement_public_id uuid, abonnement_equipe_id uuid)
language sql
stable
security definer
set search_path = ''
as $$
  select a.id, null::uuid
    from public.abonnements_push_publics a
   where p_audience = 'abonnees' and a.revoque_at is null and p_categorie = any (a.sujets)
  union all
  select null::uuid, a.id
    from public.abonnements_push a
    join public.profiles p on p.id = a.user_id and p.actif
    join public.preferences_notifications pr on pr.user_id = a.user_id and pr.push_actif
   where p_audience = 'equipe' and a.revoque_at is null
     and (coalesce(cardinality(p_roles), 0) = 0 or p.role = any (p_roles));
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

-- Créer (p_id null) ou modifier un brouillon. p : nom, titre, message, lien, categorie,
-- audience, roles_cibles, image_contenu_id (facultatif : une image PUBLIÉE de Contenus).
create or replace function public.enregistrer_campagne(p_id uuid, p jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
  v_image uuid := nullif(p ->> 'image_contenu_id', '')::uuid;
  v_roles text[] := coalesce(array(select jsonb_array_elements_text(coalesce(p -> 'roles_cibles', '[]'::jsonb))), '{}');
begin
  perform private.exiger_marketing();
  if v_image is not null and not exists (
    select 1 from public.contenus c
     where c.id = v_image and c.statut = 'publie' and c.type_fichier = 'image' and c.fichier is not null
  ) then
    raise exception 'Image introuvable ou non publiée' using errcode = '22023';
  end if;
  if p_id is null then
    insert into public.campagnes_marketing
      (nom, titre, message, lien, image_contenu_id, categorie, audience, roles_cibles, cree_par)
    values (trim(p ->> 'nom'), trim(p ->> 'titre'), trim(p ->> 'message'),
            coalesce(nullif(p ->> 'lien', ''), '/'), v_image, p ->> 'categorie',
            coalesce(p ->> 'audience', 'abonnees'), v_roles, auth.uid())
    returning id into v_id;
  else
    update public.campagnes_marketing
       set nom = trim(p ->> 'nom'), titre = trim(p ->> 'titre'), message = trim(p ->> 'message'),
           lien = coalesce(nullif(p ->> 'lien', ''), '/'), image_contenu_id = v_image,
           categorie = p ->> 'categorie', audience = coalesce(p ->> 'audience', 'abonnees'),
           roles_cibles = v_roles, modifie_par = auth.uid(), updated_at = now()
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
declare
  v_heure integer := extract(hour from p_envoi_prevu_at at time zone 'Africa/Douala');
  v_audience text;
begin
  perform private.exiger_marketing();
  if p_envoi_prevu_at is null or p_envoi_prevu_at < now() + interval '5 minutes' then
    raise exception 'La date d''envoi doit être au moins 5 minutes plus tard' using errcode = '22023';
  end if;
  if p_envoi_prevu_at > now() + interval '60 days' then
    raise exception 'Programmation limitée à 60 jours' using errcode = '22023';
  end if;
  if v_heure < 8 or v_heure >= 21 then
    raise exception 'Pas d''envoi entre 21 h et 8 h (heure du salon)' using errcode = '22023';
  end if;
  select audience into v_audience from public.campagnes_marketing where id = p_id and statut = 'brouillon'
    for update;
  if v_audience is null then
    raise exception 'Seul un brouillon peut être programmé' using errcode = '22023';
  end if;
  if exists (
    select 1 from public.campagnes_marketing c
     where c.id <> p_id and c.audience = v_audience and c.statut in ('programmee', 'envoyee')
       and abs(extract(epoch from c.envoi_prevu_at - p_envoi_prevu_at)) < 20 * 3600
  ) then
    raise exception 'Une autre campagne vers cette audience est prévue à moins de 20 h' using errcode = '22023';
  end if;
  update public.campagnes_marketing
     set statut = 'programmee', envoi_prevu_at = p_envoi_prevu_at, modifie_par = auth.uid(), updated_at = now()
   where id = p_id;
end $$;

create or replace function public.deprogrammer_campagne(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.exiger_marketing();
  if exists (select 1 from public.envois_campagne where campagne_id = p_id) then
    raise exception 'Envoi déjà commencé : la campagne ne peut plus revenir en brouillon' using errcode = '22023';
  end if;
  update public.campagnes_marketing
     set statut = 'brouillon', envoi_prevu_at = null, modifie_par = auth.uid(), updated_at = now()
   where id = p_id and statut = 'programmee';
  if not found then
    raise exception 'Cette campagne n''est pas programmée' using errcode = '22023';
  end if;
end $$;

-- Annuler : archivée, jamais supprimée. Les envois non partis sont abandonnés.
create or replace function public.annuler_campagne(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.exiger_marketing();
  update public.campagnes_marketing
     set statut = 'annulee', modifie_par = auth.uid(), updated_at = now()
   where id = p_id and statut in ('brouillon', 'programmee');
  if not found then
    raise exception 'Seule une campagne en brouillon ou programmée peut être annulée' using errcode = '22023';
  end if;
end $$;

-- Nombre RÉEL d'appareils consentants pour une audience, maintenant (aide à la saisie).
create or replace function public.audience_marketing(p_categorie text, p_audience text, p_roles text[])
returns integer
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.exiger_marketing();
  return (select count(*)::integer from private.cibles_marketing(p_categorie, p_audience, p_roles));
end $$;

-- Liste : destinataires figés (une fois l'envoi commencé) ou audience actuelle, et résultats réels.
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
      'id', c.id, 'nom', c.nom, 'titre', c.titre, 'message', c.message, 'lien', c.lien,
      'image_contenu_id', c.image_contenu_id, 'image_fichier', i.fichier,
      'categorie', c.categorie, 'audience', c.audience, 'roles_cibles', to_jsonb(c.roles_cibles),
      'statut', c.statut, 'envoi_prevu_at', c.envoi_prevu_at, 'envoyee_at', c.envoyee_at,
      'created_at', c.created_at,
      'audience_actuelle', case when c.statut in ('brouillon', 'programmee')
        then (select count(*) from private.cibles_marketing(c.categorie, c.audience, c.roles_cibles)) end,
      'envois', (
        select jsonb_build_object(
          'destinataires', count(*),
          'en_attente', count(*) filter (where e.statut in ('en_attente', 'en_cours')),
          'envoye', count(*) filter (where e.statut = 'envoye'),
          'echec', count(*) filter (where e.statut = 'echec'),
          'expire', count(*) filter (where e.statut = 'expire'),
          'limite', count(*) filter (where e.statut = 'limite')
        )
        from public.envois_campagne e where e.campagne_id = c.id
      )
    ) order by c.created_at desc)
    from public.campagnes_marketing c
    left join public.contenus i on i.id = c.image_contenu_id
  ), '[]'::jsonb);
end $$;

-- État réel de l'envoi : actif seulement si la fonction serveur est passée depuis moins de
-- 2 heures avec son interrupteur d'envoi ouvert.
create or replace function public.etat_moteur_push()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.exiger_marketing();
  return coalesce((
    select jsonb_build_object(
      'actif', m.envoi_actif and m.dernier_passage_at > now() - interval '2 hours',
      'dernier_passage_at', m.dernier_passage_at, 'envoi_actif', m.envoi_actif
    ) from public.marketing_moteur m
  ), jsonb_build_object('actif', false, 'dernier_passage_at', null, 'envoi_actif', false));
end $$;

-- ---------------------------------------------------------------------------
-- Serveur (fonction supabase/functions/envoyer-campagnes, rôle service_role UNIQUEMENT).
-- Schéma public pour être appelables par l'API, jamais par anon ni authenticated.
-- ---------------------------------------------------------------------------
create or replace function public.moteur_marketing_passage(p_envoi_actif boolean, p_vapid_publique text)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.marketing_moteur (id, dernier_passage_at, envoi_actif, vapid_publique)
  values (true, now(), p_envoi_actif, p_vapid_publique)
  on conflict (id) do update
    set dernier_passage_at = now(), envoi_actif = excluded.envoi_actif, vapid_publique = excluded.vapid_publique;
$$;

-- Campagnes arrivées à échéance (au plus 5 par passage).
create or replace function public.moteur_campagnes_echues()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select id from public.campagnes_marketing
   where statut = 'programmee' and envoi_prevu_at <= now()
   order by envoi_prevu_at limit 5;
$$;

-- Contenu d'une campagne programmée, pour composer le message (jamais de donnée personnelle).
create or replace function public.moteur_campagne(p_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object('id', c.id, 'titre', c.titre, 'message', c.message, 'lien', c.lien,
                            'categorie', c.categorie, 'image_fichier', i.fichier)
    from public.campagnes_marketing c
    left join public.contenus i on i.id = c.image_contenu_id and i.statut = 'publie'
   where c.id = p_id and c.statut = 'programmee';
$$;

-- Fige les destinataires (idempotent). Plafond : un appareil qui a reçu un message marketing
-- depuis moins de 20 h est noté « limite » et ne reçoit rien.
create or replace function public.moteur_preparer_envois(p_id uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  c public.campagnes_marketing;
  v_n integer;
begin
  select * into c from public.campagnes_marketing
   where id = p_id and statut = 'programmee' and envoi_prevu_at <= now()
   for update;
  if not found then return 0; end if;
  insert into public.envois_campagne (campagne_id, abonnement_public_id, abonnement_equipe_id, statut)
  select p_id, t.abonnement_public_id, t.abonnement_equipe_id,
         case when exists (
           select 1 from public.envois_campagne r
            where r.statut = 'envoye' and r.tente_at > now() - interval '20 hours'
              and (r.abonnement_public_id = t.abonnement_public_id or r.abonnement_equipe_id = t.abonnement_equipe_id)
         ) then 'limite' else 'en_attente' end
    from private.cibles_marketing(c.categorie, c.audience, c.roles_cibles) t
  on conflict do nothing;
  get diagnostics v_n = row_count;
  return v_n;
end $$;

-- Réserve un lot d'envois (jamais deux fois le même : verrou + statut « en_cours »). Un envoi
-- resté « en_cours » plus de 10 minutes (passage interrompu) est repris ; 3 tentatives au plus.
create or replace function public.moteur_reserver_envois(p_id uuid, p_limite integer)
returns table (envoi_id bigint, endpoint text, p256dh text, auth text)
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (select 1 from public.campagnes_marketing where id = p_id and statut = 'programmee') then
    return;
  end if;
  return query
  with lot as (
    select e.id from public.envois_campagne e
     where e.campagne_id = p_id and e.tentatives < 3
       and (e.statut = 'en_attente'
            or (e.statut = 'echec' and (e.code_http is null or e.code_http = 429 or e.code_http >= 500))
            or (e.statut = 'en_cours' and e.tente_at < now() - interval '10 minutes'))
     order by e.id
     limit least(greatest(coalesce(p_limite, 0), 0), 200)
     for update skip locked
  ), maj as (
    update public.envois_campagne e
       set statut = 'en_cours', tentatives = e.tentatives + 1, tente_at = now()
      from lot where e.id = lot.id
    returning e.id, e.abonnement_public_id, e.abonnement_equipe_id
  )
  select m.id, coalesce(ap.endpoint, ae.endpoint), coalesce(ap.p256dh, ae.p256dh), coalesce(ap.auth, ae.auth)
    from maj m
    left join public.abonnements_push_publics ap on ap.id = m.abonnement_public_id and ap.revoque_at is null
    left join public.abonnements_push ae on ae.id = m.abonnement_equipe_id and ae.revoque_at is null
   where coalesce(ap.id, ae.id) is not null;
end $$;

-- Note le résultat d'une tentative à partir du code HTTP du service push (null : erreur réseau).
-- 201 → envoyé ; 404/410 → abonnement expiré et révoqué ; autre → échec.
create or replace function public.moteur_noter_envoi(p_envoi_id bigint, p_code integer)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_statut text := case when p_code = 201 then 'envoye' when p_code in (404, 410) then 'expire' else 'echec' end;
  e public.envois_campagne;
begin
  update public.envois_campagne
     set statut = v_statut, code_http = p_code, tente_at = now()
   where id = p_envoi_id and statut = 'en_cours'
  returning * into e;
  if not found then return null; end if;
  if v_statut = 'expire' then
    update public.abonnements_push_publics set revoque_at = now(), updated_at = now()
     where id = e.abonnement_public_id and revoque_at is null;
    update public.abonnements_push set revoque_at = now()
     where id = e.abonnement_equipe_id and revoque_at is null;
  end if;
  return v_statut;
end $$;

-- Clôt la campagne quand plus rien n'est à tenter (« envoyée », même si certains ont échoué :
-- le bilan le dit). Renvoie vrai si la campagne vient d'être close.
create or replace function public.moteur_terminer_campagne(p_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (
    select 1 from public.envois_campagne e
     where e.campagne_id = p_id and e.tentatives < 3
       and (e.statut in ('en_attente', 'en_cours')
            or (e.statut = 'echec' and (e.code_http is null or e.code_http = 429 or e.code_http >= 500)))
  ) then
    return false;
  end if;
  update public.campagnes_marketing
     set statut = 'envoyee', envoyee_at = now(), updated_at = now()
   where id = p_id and statut = 'programmee' and envoi_prevu_at <= now();
  return found;
end $$;

-- ---------------------------------------------------------------------------
-- Droits d'exécution
-- ---------------------------------------------------------------------------
revoke all on function public.abonner_push_public(text, text, text, text[], boolean),
  public.desabonner_push_public(text),
  private.cibles_marketing(text, text, text[]),
  private.exiger_marketing(),
  public.enregistrer_campagne(uuid, jsonb),
  public.programmer_campagne(uuid, timestamptz),
  public.deprogrammer_campagne(uuid),
  public.annuler_campagne(uuid),
  public.audience_marketing(text, text, text[]),
  public.campagnes_marketing_liste(),
  public.etat_moteur_push(),
  public.moteur_marketing_passage(boolean, text),
  public.moteur_campagnes_echues(),
  public.moteur_campagne(uuid),
  public.moteur_preparer_envois(uuid),
  public.moteur_reserver_envois(uuid, integer),
  public.moteur_noter_envoi(bigint, integer),
  public.moteur_terminer_campagne(uuid)
  from public, anon, authenticated;

grant execute on function public.abonner_push_public(text, text, text, text[], boolean),
  public.desabonner_push_public(text) to anon, authenticated;
grant execute on function public.enregistrer_campagne(uuid, jsonb),
  public.programmer_campagne(uuid, timestamptz),
  public.deprogrammer_campagne(uuid),
  public.annuler_campagne(uuid),
  public.audience_marketing(text, text, text[]),
  public.campagnes_marketing_liste(),
  public.etat_moteur_push() to authenticated;
grant execute on function public.moteur_marketing_passage(boolean, text),
  public.moteur_campagnes_echues(),
  public.moteur_campagne(uuid),
  public.moteur_preparer_envois(uuid),
  public.moteur_reserver_envois(uuid, integer),
  public.moteur_noter_envoi(bigint, integer),
  public.moteur_terminer_campagne(uuid) to service_role;
