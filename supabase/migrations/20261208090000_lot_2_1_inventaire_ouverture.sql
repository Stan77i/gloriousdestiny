-- Lot 2.1 — Inventaire d'ouverture : remplacer le stock provisoire par des quantités réellement comptées.
-- Retour arrière : supabase/rollback/20261208090000_lot_2_1_inventaire_ouverture.down.sql
--
-- Principe (aucune quantité ni aucun coût inventé) :
--   1. ouvrir_inventaire_ouverture() : après contrôle (aucune réservation, aucune commande à traiter,
--      un seul emplacement), le stock provisoire de chaque variante est figé dans une ligne d'inventaire
--      puis ramené à zéro, en une seule transaction, par les fonctions métier existantes :
--      deverrouiller_stock() puis corriger_inventaire() (motif « Remise à zéro du stock provisoire avant
--      inventaire physique réel », clé d'idempotence par variante). Aucune quantité n'est écrite directement.
--   2. saisir_inventaire_ouverture() : la quantité réellement comptée est enregistrée par corriger_inventaire() ;
--      le coût d'achat, facultatif, par definir_cout(). Sans coût : le coût reste inconnu (jamais le prix de vente).
--   3. Une variante non comptée reste « à inventorier » : stock 0, donc non commandable sur le site.
--   4. cloturer_inventaire_ouverture() / rouvrir_inventaire_ouverture(motif) : fin de séance et son geste inverse.
--   5. Pendant une séance, un article non compté ne peut être modifié par AUCUN autre chemin (écran Stock,
--      réception, vente, retour…) : déclencheur sur public.stocks, seule table où les quantités changent.
--   6. Les notifications de stock provoquées par l'inventaire lui-même (remise à zéro, comptages) ne sont pas
--      envoyées ; les autres notifications de la boutique continuent normalement. Seule exception : un article
--      compté qui redevient disponible alors que des clientes ont demandé à être prévenues déclenche la notification
--      « retour en stock » habituelle (équipe ventes, même clé de dédoublonnage que stocks_notifier).
--   7. inventaire_en_cours() : indicateur public pour la bannière du site (aucune autre donnée exposée).
-- Réservé à la propriétaire et à l'administration. Les anciens mouvements ne sont jamais modifiés.
--
-- Drapeau de transaction « gd.inventaire_ouverture » : posé (set_config local) uniquement par les fonctions
-- de ce lot pendant leurs propres mouvements, puis retiré. Aucune fonction exposée ne permet de le poser.

-- ---------------------------------------------------------------------------
-- 1. Séance unique d'inventaire d'ouverture
-- ---------------------------------------------------------------------------
create table public.inventaire_ouverture (
  id smallint primary key default 1 check (id = 1),
  statut text not null default 'en_cours' check (statut in ('en_cours', 'cloture')),
  ouvert_at timestamptz not null default now(),
  ouvert_par uuid references auth.users (id),
  cloture_at timestamptz,
  cloture_par uuid references auth.users (id),
  -- Réouverture après clôture : toujours motivée ; l'historique complet est dans le journal d'audit.
  reouvertures integer not null default 0 check (reouvertures >= 0),
  reouvert_at timestamptz,
  reouvert_par uuid references auth.users (id),
  motif_reouverture text check (motif_reouverture is null or length(trim(motif_reouverture)) between 5 and 300),
  variantes integer not null check (variantes >= 0),
  unites_provisoires integer not null check (unites_provisoires >= 0),
  cle_idempotence text not null unique check (length(cle_idempotence) between 8 and 120)
);
comment on table public.inventaire_ouverture is
  'Lot 2.1 : séance unique d''inventaire d''ouverture (remise à zéro du stock provisoire puis comptage réel).';

-- Une ligne par variante présente à l'ouverture : stock provisoire figé, dernier comptage.
create table public.inventaire_ouverture_lignes (
  id bigint generated always as identity primary key,
  variante_id uuid not null unique references public.variantes (id),
  stock_provisoire integer not null check (stock_provisoire >= 0),
  mouvement_remise_zero bigint references public.mouvements_stock (id),
  quantite_comptee integer check (quantite_comptee is null or quantite_comptee >= 0),
  compte_at timestamptz,
  compte_par uuid references auth.users (id),
  -- Dernier mouvement de l'article au moment du comptage : sert à repérer un mouvement physique ultérieur.
  dernier_mouvement_id bigint,
  statut text not null generated always as (
    case when quantite_comptee is null then 'a_inventorier' else 'inventorie' end
  ) stored,
  created_at timestamptz not null default now()
);
comment on table public.inventaire_ouverture_lignes is
  'Lot 2.1 : stock provisoire figé avant remise à zéro (non fiable, conservé pour mémoire) et dernière quantité comptée.';

-- Journal des saisies (chaque comptage, y compris les corrections de saisie) : immuable.
create table public.inventaire_ouverture_saisies (
  id bigint generated always as identity primary key,
  variante_id uuid not null references public.variantes (id),
  quantite_comptee integer not null check (quantite_comptee >= 0),
  physique_avant integer not null,
  cout_saisi boolean not null default false,
  mouvement_id bigint references public.mouvements_stock (id),
  cle_idempotence text not null unique check (length(cle_idempotence) between 8 and 110),
  auteur_id uuid references auth.users (id),
  created_at timestamptz not null default now()
);
create index inventaire_ouverture_saisies_variante_idx on public.inventaire_ouverture_saisies (variante_id, id desc);

create trigger inventaire_ouverture_saisies_immuable
  before update or delete on public.inventaire_ouverture_saisies
  for each row execute function private.interdire_modification();
create trigger inventaire_ouverture_lignes_sans_suppression
  before delete on public.inventaire_ouverture_lignes
  for each row execute function private.interdire_modification();
create trigger inventaire_ouverture_sans_suppression
  before delete on public.inventaire_ouverture
  for each row execute function private.interdire_modification();
create trigger inventaire_ouverture_audit after insert or update on public.inventaire_ouverture
  for each row execute function private.journaliser();
create trigger inventaire_ouverture_lignes_audit after insert or update on public.inventaire_ouverture_lignes
  for each row execute function private.journaliser();

-- Lecture : propriétaire et administration seulement ; écriture : uniquement par les fonctions ci-dessous.
do $$
declare t text;
begin
  foreach t in array array['inventaire_ouverture', 'inventaire_ouverture_lignes', 'inventaire_ouverture_saisies'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
    execute format('create policy %I on public.%I for select to authenticated using ((select private.a_role(array[]::text[])))',
      t || '_lecture', t);
  end loop;
end;
$$;

-- ---------------------------------------------------------------------------
-- 2. Lecture : préparation (contrôles et corrections prévues) ou séance en cours
-- ---------------------------------------------------------------------------
create or replace function public.inventaire_ouverture()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  s public.inventaire_ouverture;
  v_couts boolean := private.peut('couts.voir');
begin
  if not private.a_role(array[]::text[]) then
    raise exception 'ACCES_REFUSE' using errcode = '42501';
  end if;
  select * into s from public.inventaire_ouverture where id = 1;
  return jsonb_build_object(
    'etat', coalesce(s.statut, 'a_preparer'),
    'ouvert_at', s.ouvert_at,
    'ouvert_par', (select nom from public.profiles where id = s.ouvert_par),
    'cloture_at', s.cloture_at,
    'reouvertures', coalesce(s.reouvertures, 0),
    'motif_reouverture', s.motif_reouverture,
    'unites_provisoires', s.unites_provisoires,
    'controles', jsonb_build_object(
      'reservations', (select coalesce(sum(reserve), 0) from public.stocks),
      'commandes_a_traiter', (select count(*) from public.commandes where statut in ('nouvelle', 'confirmee')),
      'emplacements_secondaires', (select count(*) from public.stocks
                                   where emplacement_id <> private.emplacement_principal() and physique > 0)
    ),
    'lignes', coalesce((
      select jsonb_agg(x.l order by x.produit, x.libelle)
      from (
        select p.nom as produit, v.libelle, jsonb_build_object(
          'variante_id', v.id,
          'produit', p.nom,
          'libelle', v.libelle,
          'sku', v.sku,
          'publie', p.publie,
          -- Avant l'ouverture : stock actuel (provisoire) ; ensuite : valeur figée à l'ouverture.
          'stock_provisoire', coalesce(l.stock_provisoire, st.physique, 0),
          'physique', coalesce(st.physique, 0),
          'reserve', coalesce(st.reserve, 0),
          'disponible', coalesce(st.disponible, 0),
          'quantite_comptee', l.quantite_comptee,
          'compte_at', l.compte_at,
          'compte_par', (select nom from public.profiles where id = l.compte_par),
          'statut', case when s.id is null then 'a_inventorier' else coalesce(l.statut, 'hors_inventaire') end,
          'remise_a_zero', l.mouvement_remise_zero is not null or (l.id is not null and l.stock_provisoire = 0),
          'cout_connu', cv.cout_moyen_fcfa is not null,
          'cout_unitaire_fcfa', case when v_couts then cv.cout_moyen_fcfa end,
          'cout_estime', case when v_couts then cv.estime end,
          'saisies', (select count(*) from public.inventaire_ouverture_saisies z where z.variante_id = v.id)
        ) as l
        from public.variantes v
        join public.produits p on p.id = v.produit_id
        left join public.stocks st on st.variante_id = v.id and st.emplacement_id = private.emplacement_principal()
        left join public.inventaire_ouverture_lignes l on l.variante_id = v.id
        left join public.couts_variantes cv on cv.variante_id = v.id
        where case when s.id is null
                then (v.actif and p.archive_at is null) or coalesce(st.physique, 0) > 0
                else l.id is not null end
      ) x
    ), '[]'::jsonb)
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- 3. Ouverture : contrôles, stock provisoire figé, remise à zéro (une transaction)
-- ---------------------------------------------------------------------------
create or replace function public.ouvrir_inventaire_ouverture(p_cle_idempotence text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_reserve integer;
  v_commandes integer;
  v record;
  v_mouvement bigint;
  v_nb integer := 0;
  v_unites integer := 0;
  v_zero constant text := 'Remise à zéro du stock provisoire avant inventaire physique réel';
begin
  if not private.a_role(array[]::text[]) then
    raise exception 'ACCES_REFUSE: inventaire d''ouverture réservé à la propriétaire et à l''administration'
      using errcode = '42501';
  end if;
  if p_cle_idempotence is null or length(p_cle_idempotence) not between 8 and 120 then
    raise exception 'VALIDATION: identifiant' using errcode = '22023';
  end if;
  -- Séance déjà ouverte (double clic, second appareil) : rien n'est refait.
  if exists (select 1 from public.inventaire_ouverture where id = 1) then
    return public.inventaire_ouverture();
  end if;
  -- Une séance concurrente attend ici la fin de la première, puis repart par la branche ci-dessus.
  perform pg_advisory_xact_lock(hashtext('inventaire_ouverture'));
  if exists (select 1 from public.inventaire_ouverture where id = 1) then
    return public.inventaire_ouverture();
  end if;

  -- Mouvements de l'inventaire lui-même : ni blocage par la séance, ni notification « épuisé ».
  perform set_config('gd.inventaire_ouverture', 'on', true);
  -- Verrou de toutes les lignes de stock, dans un ordre stable : une commande ou une vente simultanée
  -- passe avant (et l'ouverture est alors refusée) ou après la remise à zéro (et ne trouve plus de stock).
  perform 1 from public.stocks order by variante_id, emplacement_id for update;
  select coalesce(sum(reserve), 0) into v_reserve from public.stocks;
  if v_reserve > 0 then
    raise exception 'RESERVATIONS_EN_COURS: % unité(s) réservée(s) par des commandes ; traitez-les avant l''inventaire', v_reserve
      using errcode = 'P0001';
  end if;
  select count(*) into v_commandes from public.commandes where statut in ('nouvelle', 'confirmee');
  if v_commandes > 0 then
    raise exception 'COMMANDES_EN_COURS: % commande(s) à traiter avant l''inventaire', v_commandes using errcode = 'P0001';
  end if;
  if exists (select 1 from public.stocks where emplacement_id <> private.emplacement_principal() and physique > 0) then
    raise exception 'EMPLACEMENT_SECONDAIRE: du stock existe hors de l''emplacement principal' using errcode = 'P0001';
  end if;

  for v in
    select va.id, coalesce(st.physique, 0) as physique
    from public.variantes va
    join public.produits p on p.id = va.produit_id
    left join public.stocks st on st.variante_id = va.id and st.emplacement_id = private.emplacement_principal()
    where (va.actif and p.archive_at is null) or coalesce(st.physique, 0) > 0
    order by va.id
  loop
    v_mouvement := null;
    if v.physique > 0 then
      -- Les fonctions métier existantes, avec leurs contrôles : déverrouillage motivé puis comptage à 0.
      if exists (select 1 from public.verrous_stock where variante_id = v.id and now() > modifiable_jusqu_a) then
        perform public.deverrouiller_stock(v.id, 'Inventaire d''ouverture : remise à zéro du stock provisoire');
      end if;
      perform public.corriger_inventaire(v.id, 0, v_zero, 'inv-ouverture-zero:' || v.id);
      select id into v_mouvement from public.mouvements_stock where cle_idempotence = 'inv-ouverture-zero:' || v.id;
      if (select physique from public.stocks where variante_id = v.id and emplacement_id = private.emplacement_principal()) <> 0 then
        raise exception 'REMISE_A_ZERO_IMPOSSIBLE: variante %', v.id using errcode = 'P0001';
      end if;
    end if;
    insert into public.inventaire_ouverture_lignes (variante_id, stock_provisoire, mouvement_remise_zero)
    values (v.id, v.physique, v_mouvement);
    v_nb := v_nb + 1;
    v_unites := v_unites + v.physique;
  end loop;

  insert into public.inventaire_ouverture (statut, ouvert_par, variantes, unites_provisoires, cle_idempotence)
  values ('en_cours', (select auth.uid()), v_nb, v_unites, p_cle_idempotence);
  perform set_config('gd.inventaire_ouverture', '', true);
  return public.inventaire_ouverture();
end;
$$;

-- ---------------------------------------------------------------------------
-- 4. Saisie d'une quantité réellement comptée (et, facultatif, du coût d'achat unitaire)
-- { variante_id, quantite, cout_unitaire_fcfa?, cle_idempotence }
-- ---------------------------------------------------------------------------
create or replace function public.saisir_inventaire_ouverture(p jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_cle text := p ->> 'cle_idempotence';
  v_variante uuid;
  v_quantite integer;
  v_cout integer;
  l public.inventaire_ouverture_lignes;
  st public.stocks;
  v_cout_actuel integer;
  v_mouvement bigint;
  v_dispo_apres integer;
  v_attente integer;
  v_accroche text;
begin
  if not private.a_role(array[]::text[]) then
    raise exception 'ACCES_REFUSE: inventaire d''ouverture réservé à la propriétaire et à l''administration'
      using errcode = '42501';
  end if;
  if v_cle is null or length(v_cle) not between 8 and 110 then
    raise exception 'VALIDATION: identifiant' using errcode = '22023';
  end if;
  begin
    v_variante := (p ->> 'variante_id')::uuid;
    v_quantite := (p ->> 'quantite')::integer;
    v_cout := nullif(p ->> 'cout_unitaire_fcfa', '')::integer;
  exception when invalid_text_representation or numeric_value_out_of_range then
    raise exception 'VALIDATION: saisie' using errcode = '22023';
  end;
  -- Rejeu (double clic, réseau) : la saisie déjà enregistrée n'est pas refaite.
  if exists (select 1 from public.inventaire_ouverture_saisies where cle_idempotence = v_cle) then
    if not exists (select 1 from public.inventaire_ouverture_saisies where cle_idempotence = v_cle and variante_id = v_variante) then
      raise exception 'CONFLIT_IDEMPOTENCE: identifiant déjà utilisé pour une autre opération' using errcode = '23505';
    end if;
    return (select x from jsonb_array_elements(public.inventaire_ouverture() -> 'lignes') x
            where x ->> 'variante_id' = v_variante::text);
  end if;
  if (select statut from public.inventaire_ouverture where id = 1) is distinct from 'en_cours' then
    raise exception 'INVENTAIRE_FERME: aucune séance d''inventaire d''ouverture en cours' using errcode = 'P0001';
  end if;
  if v_quantite is null or v_quantite not between 0 and 100000 then
    raise exception 'VALIDATION: quantite' using errcode = '22023';
  end if;
  if v_cout is not null and v_cout not between 0 and 100000000 then
    raise exception 'VALIDATION: cout' using errcode = '22023';
  end if;
  select * into l from public.inventaire_ouverture_lignes where variante_id = v_variante for update;
  if not found then
    raise exception 'VARIANTE_HORS_INVENTAIRE' using errcode = 'P0002';
  end if;
  select * into st from public.stocks
  where variante_id = v_variante and emplacement_id = private.emplacement_principal();
  if v_quantite < coalesce(st.reserve, 0) then
    raise exception 'SOUS_RESERVE: % unité(s) déjà réservée(s) par des commandes en cours', st.reserve using errcode = 'P0001';
  end if;

  -- Article déjà compté puis modifié par un autre mouvement (vente, réception, correction…) : la nouvelle saisie
  -- écraserait ce mouvement. La correction se fait alors depuis l'écran Stock (recomptage tracé).
  if l.quantite_comptee is not null and exists (
    select 1 from public.mouvements_stock m
    where m.variante_id = v_variante and m.id > coalesce(l.dernier_mouvement_id, 0) and m.delta_physique <> 0
  ) then
    raise exception 'MOUVEMENTS_POSTERIEURS: le stock de cet article a bougé depuis son comptage' using errcode = 'P0001';
  end if;
  -- Clé déjà prise par un autre mouvement : corriger_inventaire() ne ferait rien, la saisie serait fausse.
  if exists (select 1 from public.mouvements_stock where cle_idempotence = v_cle) then
    raise exception 'CONFLIT_IDEMPOTENCE: identifiant déjà utilisé pour une autre opération' using errcode = '23505';
  end if;
  perform set_config('gd.inventaire_ouverture', 'on', true);
  if exists (select 1 from public.verrous_stock where variante_id = v_variante and now() > modifiable_jusqu_a) then
    perform public.deverrouiller_stock(v_variante, 'Inventaire d''ouverture : saisie de la quantité comptée');
  end if;
  perform public.corriger_inventaire(v_variante, v_quantite, 'Inventaire d''ouverture : quantité réellement comptée', v_cle);
  perform set_config('gd.inventaire_ouverture', '', true);
  select id into v_mouvement from public.mouvements_stock where cle_idempotence = v_cle;
  if (select physique from public.stocks where variante_id = v_variante and emplacement_id = private.emplacement_principal())
     is distinct from v_quantite then
    raise exception 'SAISIE_NON_APPLIQUEE: variante %', v_variante using errcode = 'P0001';
  end if;

  -- Clientes en attente (demandes « me prévenir » non traitées) : seule exception à la suspension des
  -- notifications de stock. L'article redevient disponible (de 0 ou moins à plus de 0) : l'équipe ventes
  -- reçoit la même notification « retour en stock » que celle du déclencheur stocks_notifier
  -- (même texte, même lien, même clé de dédoublonnage par jour). Les autres saisies restent silencieuses.
  select disponible into v_dispo_apres from public.stocks
  where variante_id = v_variante and emplacement_id = private.emplacement_principal();
  if v_quantite > 0 and coalesce(st.disponible, 0) <= 0 and v_dispo_apres > 0 then
    select count(*) into v_attente from public.alertes_retour_stock a
    where a.variante_id = v_variante and a.prevenue_at is null and a.annulee_at is null;
    if v_attente > 0 then
      select pr.fiche ->> 'accroche' into v_accroche
      from public.variantes va join public.produits pr on pr.id = va.produit_id
      where va.id = v_variante;
      perform private.notifier(
        'retour_stock', 'ventes',
        private.nom_variante(v_variante) || ' est de retour en stock',
        v_dispo_apres || ' disponible(s).'
          || ' ' || v_attente || ' cliente(s) ont demandé à être prévenue(s) : le message est prêt.'
          || case when v_accroche is not null then ' « ' || v_accroche || ' »' else '' end,
        '/admin/clientes',
        jsonb_build_object('variante_id', v_variante, 'attente', v_attente),
        'retour_stock:' || v_variante || ':' || to_char(now() at time zone private.fuseau_salon(), 'YYYY-MM-DD')
      );
    end if;
  end if;

  -- Coût facultatif. Absent : rien n'est écrit, le coût reste inconnu. Jamais le prix de vente.
  if v_cout is not null then
    v_cout_actuel := private.cout_actuel(v_variante);
    if v_cout_actuel is distinct from v_cout then
      perform public.definir_cout(
        v_variante, v_cout,
        case when v_cout_actuel is null then 'Inventaire d''ouverture : coût d''achat réel'
             else 'Inventaire d''ouverture : coût d''achat corrigé' end,
        v_cle || ':cout'
      );
    end if;
  end if;

  insert into public.inventaire_ouverture_saisies (variante_id, quantite_comptee, physique_avant, cout_saisi, mouvement_id, cle_idempotence, auteur_id)
  values (v_variante, v_quantite, coalesce(st.physique, 0), v_cout is not null, v_mouvement, v_cle, (select auth.uid()));
  update public.inventaire_ouverture_lignes
  set quantite_comptee = v_quantite, compte_at = now(), compte_par = (select auth.uid()),
      dernier_mouvement_id = (select max(id) from public.mouvements_stock where variante_id = v_variante)
  where variante_id = v_variante;

  return (select x from jsonb_array_elements(public.inventaire_ouverture() -> 'lignes') x
          where x ->> 'variante_id' = v_variante::text);
end;
$$;

-- ---------------------------------------------------------------------------
-- 5. Clôture (toutes les variantes comptées) et son geste inverse
-- ---------------------------------------------------------------------------
create or replace function public.cloturer_inventaire_ouverture()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_restant integer;
begin
  if not private.a_role(array[]::text[]) then
    raise exception 'ACCES_REFUSE' using errcode = '42501';
  end if;
  perform 1 from public.inventaire_ouverture where id = 1 for update;
  if not found then
    raise exception 'INVENTAIRE_FERME: aucune séance d''inventaire d''ouverture' using errcode = 'P0001';
  end if;
  select count(*) into v_restant from public.inventaire_ouverture_lignes where quantite_comptee is null;
  if v_restant > 0 then
    raise exception 'INVENTAIRE_INCOMPLET: % article(s) encore à inventorier', v_restant using errcode = 'P0001';
  end if;
  update public.inventaire_ouverture
  set statut = 'cloture', cloture_at = now(), cloture_par = (select auth.uid())
  where id = 1 and statut = 'en_cours';
  return public.inventaire_ouverture();
end;
$$;

-- Réouverture : motif obligatoire (tracé dans la séance et le journal). Elle ne remet rien à zéro et ne donne
-- aucun droit nouveau : chaque correction repasse par saisir_inventaire_ouverture (mouvement motivé, saisie journalisée).
create or replace function public.rouvrir_inventaire_ouverture(p_motif text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not private.a_role(array[]::text[]) then
    raise exception 'ACCES_REFUSE' using errcode = '42501';
  end if;
  if p_motif is null or length(trim(p_motif)) not between 5 and 300 then
    raise exception 'VALIDATION: motif de réouverture (5 à 300 caractères)' using errcode = '22023';
  end if;
  update public.inventaire_ouverture
  set statut = 'en_cours', cloture_at = null, cloture_par = null,
      reouvertures = reouvertures + 1, reouvert_at = now(), reouvert_par = (select auth.uid()),
      motif_reouverture = trim(p_motif)
  where id = 1 and statut = 'cloture';
  if not found then
    raise exception 'INVENTAIRE_FERME: aucune séance clôturée à rouvrir' using errcode = 'P0001';
  end if;
  return public.inventaire_ouverture();
end;
$$;

-- ---------------------------------------------------------------------------
-- 6. Protection pendant la séance : article non compté = aucune modification hors inventaire
-- ---------------------------------------------------------------------------
-- Toutes les quantités passent par private.appliquer_mouvement_stock(), qui met à jour public.stocks :
-- ce déclencheur couvre donc chaque écran et chaque rôle (écran Stock, réceptions, pertes, ventes en boutique,
-- commandes, retours). Les droits directs sur public.stocks sont déjà refusés au personnel et au public.
create or replace function private.proteger_inventaire_ouverture()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.physique = old.physique and new.reserve = old.reserve then
    return new;
  end if;
  if coalesce(current_setting('gd.inventaire_ouverture', true), '') = 'on' then
    return new;
  end if;
  if exists (select 1 from public.inventaire_ouverture where id = 1 and statut = 'en_cours')
     and exists (select 1 from public.inventaire_ouverture_lignes
                 where variante_id = new.variante_id and quantite_comptee is null) then
    if new.reserve > old.reserve then
      -- Commande (site ou WhatsApp) : même réponse qu'un article épuisé.
      raise exception 'STOCK_INSUFFISANT: article en cours d''inventaire' using errcode = 'P0001';
    end if;
    raise exception 'ARTICLE_EN_INVENTAIRE: article en cours d''inventaire ; effectuez les modifications depuis l''écran Inventaire d''ouverture'
      using errcode = 'P0001';
  end if;
  return new;
end;
$$;
revoke all on function private.proteger_inventaire_ouverture() from public;

create trigger stocks_proteger_inventaire_ouverture
  before update of physique, reserve on public.stocks
  for each row execute function private.proteger_inventaire_ouverture();

-- Notifications « épuisé », « stock bas », « retour en stock » : pas pour les mouvements de l'inventaire
-- lui-même (sauf « retour en stock » avec des clientes en attente, envoyé par saisir_inventaire_ouverture).
-- Le déclencheur existant est recréé avec une condition ; sa fonction reste inchangée.
drop trigger stocks_notifier on public.stocks;
create trigger stocks_notifier
  after update of physique, reserve on public.stocks
  for each row
  when (coalesce(current_setting('gd.inventaire_ouverture', true), '') <> 'on')
  execute function private.notifier_stock();

-- ---------------------------------------------------------------------------
-- 7. Lectures pour les autres écrans
-- ---------------------------------------------------------------------------
-- Site public : une séance est-elle en cours ? (aucune autre information)
create or replace function public.inventaire_en_cours()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.inventaire_ouverture where id = 1 and statut = 'en_cours');
$$;

-- Personnel (tous rôles) : articles encore à compter, bloqués sur l'écran Stock.
create or replace function public.inventaire_ouverture_a_compter()
returns uuid[]
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not private.est_staff() then
    raise exception 'ACCES_REFUSE' using errcode = '42501';
  end if;
  return coalesce((
    select array_agg(l.variante_id order by l.variante_id)
    from public.inventaire_ouverture_lignes l
    where l.quantite_comptee is null
      and exists (select 1 from public.inventaire_ouverture where id = 1 and statut = 'en_cours')
  ), array[]::uuid[]);
end;
$$;

-- ---------------------------------------------------------------------------
-- Droits
-- ---------------------------------------------------------------------------
do $$
declare f text;
begin
  foreach f in array array[
    'public.inventaire_ouverture()',
    'public.ouvrir_inventaire_ouverture(text)',
    'public.saisir_inventaire_ouverture(jsonb)',
    'public.cloturer_inventaire_ouverture()',
    'public.rouvrir_inventaire_ouverture(text)',
    'public.inventaire_ouverture_a_compter()'
  ]
  loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end;
$$;

revoke all on function public.inventaire_en_cours() from public;
grant execute on function public.inventaire_en_cours() to anon, authenticated;
