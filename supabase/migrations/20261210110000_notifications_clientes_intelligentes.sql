-- Glorious Destiny — notifications clientes intelligentes (noyau transactionnel).
-- Additif : ne modifie ni le Web Push ni les campagnes marketing existantes.

create table public.notifications_clientes (
  id bigint generated always as identity primary key,
  cliente_id uuid not null references public.clientes(id) on delete cascade,
  telephone text not null check (telephone ~ '^\\+[1-9][0-9]{7,14}$'),
  type text not null check (type in ('commande','paiement','rendez_vous','prestation','stock','suivi')),
  categorie text not null check (categorie in ('transactionnelle','engagement','stock')),
  priorite text not null default 'normale' check (priorite in ('haute','normale','basse')),
  titre text not null check (length(titre) between 1 and 160),
  corps text not null check (length(corps) between 1 and 600),
  lien text not null check (lien ~ '^/[a-z0-9/_?=&.-]*$' and lien !~ '^/admin'),
  donnees jsonb not null default '{}'::jsonb check (jsonb_typeof(donnees) = 'object'),
  cle_dedup text not null unique check (length(cle_dedup) between 3 and 240),
  statut text not null default 'non_lue' check (statut in ('non_lue','lue','annulee')),
  lu_at timestamptz,
  created_at timestamptz not null default now(),
  check ((statut = 'lue') = (lu_at is not null))
);
create index notifications_clientes_telephone_idx on public.notifications_clientes (telephone, created_at desc);
create index notifications_clientes_cliente_idx on public.notifications_clientes (cliente_id, created_at desc);

alter table public.notifications_clientes enable row level security;
revoke all on public.notifications_clientes from anon, authenticated;

create or replace function private.creer_notification_cliente(
  p_cliente_id uuid,
  p_type text,
  p_categorie text,
  p_priorite text,
  p_titre text,
  p_corps text,
  p_lien text,
  p_donnees jsonb,
  p_cle text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare v_tel text;
begin
  select telephone into v_tel from public.clientes where id = p_cliente_id and fusionnee_dans is null;
  if v_tel is null then return; end if;
  if p_categorie <> 'transactionnelle' and exists (
    select 1 from public.notifications_clientes n
     where n.telephone = v_tel and n.categorie = p_categorie and n.created_at > now() - interval '20 hours'
       and n.statut <> 'annulee'
  ) then return; end if;
  insert into public.notifications_clientes
    (cliente_id, telephone, type, categorie, priorite, titre, corps, lien, donnees, cle_dedup)
  values
    (p_cliente_id, v_tel, p_type, p_categorie, coalesce(p_priorite, 'normale'),
     left(p_titre, 160), left(p_corps, 600), p_lien, coalesce(p_donnees, '{}'::jsonb), p_cle)
  on conflict (cle_dedup) do nothing;
end;
$$;

create or replace function private.notifier_commande_cliente()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare c record; v_titre text; v_corps text; v_type text := 'commande';
begin
  if new.evenement not in ('creation','confirmation','expedition','livraison','annulation','expiration','paiement') then return new; end if;
  select o.reference, o.cliente_id, o.total_fcfa, c.nom as cliente into c
    from public.commandes o join public.clientes c on c.id = o.cliente_id where o.id = new.commande_id;
  if c.cliente_id is null then return new; end if;
  case new.evenement
    when 'creation' then v_titre := 'Commande reçue'; v_corps := 'Votre commande ' || c.reference || ' a bien été enregistrée.';
    when 'confirmation' then v_titre := 'Commande confirmée'; v_corps := 'Votre commande ' || c.reference || ' est confirmée.';
    when 'expedition' then v_titre := 'Commande expédiée'; v_corps := 'Votre commande ' || c.reference || ' est en cours d''acheminement.';
    when 'livraison' then v_titre := 'Commande livrée'; v_corps := 'Votre commande ' || c.reference || ' est indiquée comme livrée.';
    when 'annulation' then v_titre := 'Commande annulée'; v_corps := 'Votre commande ' || c.reference || ' a été annulée.';
    when 'expiration' then v_titre := 'Réservation expirée'; v_corps := 'La réservation de la commande ' || c.reference || ' a expiré.';
    else v_titre := 'Paiement enregistré'; v_corps := 'Le paiement de la commande ' || c.reference || ' a été enregistré.';
  end case;
  perform private.creer_notification_cliente(c.cliente_id, v_type, 'transactionnelle', 'haute', v_titre, v_corps,
    '/commande/' || c.reference, jsonb_build_object('commande_id', new.commande_id, 'reference', c.reference, 'evenement', new.evenement),
    'commande:' || new.commande_id || ':' || new.id);
  return new;
end;
$$;
create trigger commande_historique_notification_cliente
  after insert on public.commande_historique
  for each row execute function private.notifier_commande_cliente();

create or replace function private.notifier_rdv_cliente()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare r record; v_titre text; v_corps text;
begin
  if new.evenement not in ('creation','confirmation','annulation','termine') then return new; end if;
  select rv.reference, rv.cliente_id, rv.debut, coalesce(rv.service_nom_snapshot, s.nom) as service
    into r from public.rendez_vous rv join public.services s on s.id = rv.service_id where rv.id = new.rendez_vous_id;
  if r.cliente_id is null then return new; end if;
  case new.evenement
    when 'creation' then v_titre := 'Demande de rendez-vous reçue'; v_corps := 'Votre demande pour ' || r.service || ' a bien été reçue.';
    when 'confirmation' then v_titre := 'Rendez-vous confirmé'; v_corps := 'Votre rendez-vous pour ' || r.service || ' est confirmé.';
    when 'annulation' then v_titre := 'Rendez-vous annulé'; v_corps := 'Votre rendez-vous pour ' || r.service || ' a été annulé.';
    else v_titre := 'Prestation terminée'; v_corps := 'Merci pour votre visite. Votre prestation ' || r.service || ' est terminée.';
  end case;
  perform private.creer_notification_cliente(r.cliente_id, case when new.evenement = 'termine' then 'prestation' else 'rendez_vous' end,
    'transactionnelle', 'haute', v_titre, v_corps, '/rendez-vous/' || r.reference,
    jsonb_build_object('rendez_vous_id', new.rendez_vous_id, 'reference', r.reference, 'evenement', new.evenement),
    'rdv:' || new.rendez_vous_id || ':' || new.id);
  return new;
end;
$$;
create trigger rendez_vous_historique_notification_cliente
  after insert on public.rendez_vous_historique
  for each row execute function private.notifier_rdv_cliente();

create or replace function public.notifications_clientes_lire(p_telephone text, p_limite integer default 50)
returns jsonb
language plpgsql
security definer
stable
set search_path = ''
as $$
begin
  if p_telephone is null or p_telephone !~ '^\\+[1-9][0-9]{7,14}$' then
    raise exception 'VALIDATION: telephone' using errcode = '22023';
  end if;
  return coalesce((select jsonb_agg(jsonb_build_object(
    'id', n.id, 'type', n.type, 'categorie', n.categorie, 'priorite', n.priorite,
    'titre', n.titre, 'corps', n.corps, 'lien', n.lien, 'donnees', n.donnees,
    'created_at', n.created_at, 'lu_at', n.lu_at
  ) order by n.created_at desc)
  from (select id, type, categorie, priorite, titre, corps, lien, donnees, created_at, lu_at
          from public.notifications_clientes where telephone = p_telephone and statut <> 'annulee'
          order by created_at desc limit least(greatest(coalesce(p_limite, 50), 1), 100)) n), '[]'::jsonb);
end;
$$;

create or replace function public.notifications_clientes_marquer_lues(p_telephone text, p_ids bigint[] default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_telephone is null or p_telephone !~ '^\\+[1-9][0-9]{7,14}$' then
    raise exception 'VALIDATION: telephone' using errcode = '22023';
  end if;
  update public.notifications_clientes set statut = 'lue', lu_at = coalesce(lu_at, now())
   where telephone = p_telephone and statut = 'non_lue' and (p_ids is null or id = any(p_ids));
end;
$$;

revoke all on function public.notifications_clientes_lire(text, integer), public.notifications_clientes_marquer_lues(text, bigint[]) from public, anon;
grant execute on function public.notifications_clientes_lire(text, integer), public.notifications_clientes_marquer_lues(text, bigint[]) to anon, authenticated;
revoke all on function private.creer_notification_cliente(uuid,text,text,text,text,text,text,jsonb,text), private.notifier_commande_cliente(), private.notifier_rdv_cliente() from public, anon, authenticated;

-- Accès Realtime pour une future mise à jour live du centre client, sans lecture directe de la table.
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'notifications_clientes') then
    alter publication supabase_realtime add table public.notifications_clientes;
  end if;
end;
$$;
