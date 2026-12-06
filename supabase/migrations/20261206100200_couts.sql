-- Phase 1 — Coûts d'achat protégés, coût moyen pondéré (CMP), réception enrichie.
-- Les coûts ne vont JAMAIS dans produits ou variantes : ces tables sont lisibles par les visiteuses.
-- Retour arrière : supabase/rollback/20261206100200_couts.down.sql

-- ---------------------------------------------------------------------------
-- Coût moyen pondéré courant, par variante.
-- ---------------------------------------------------------------------------
create table public.couts_variantes (
  variante_id uuid primary key references public.variantes (id),
  cout_moyen_fcfa integer check (cout_moyen_fcfa is null or cout_moyen_fcfa >= 0),
  estime boolean not null default false,
  maj_at timestamptz not null default now()
);
comment on table public.couts_variantes is
  'Coût moyen pondéré (prix d''achat + frais) par variante. estime = calculé alors qu''une partie du stock n''avait pas de coût connu.';

create table public.couts_historique (
  id bigint generated always as identity primary key,
  variante_id uuid not null references public.variantes (id),
  ancien_cout_fcfa integer,
  nouveau_cout_fcfa integer not null check (nouveau_cout_fcfa >= 0),
  quantite_avant integer not null,
  quantite_entree integer not null check (quantite_entree >= 0),
  cout_entree_fcfa integer check (cout_entree_fcfa is null or cout_entree_fcfa >= 0),
  origine text not null check (origine in ('reception', 'cout_initial', 'correction', 'retour')),
  reference_id uuid,
  motif text,
  cle_idempotence text unique check (cle_idempotence is null or length(cle_idempotence) between 8 and 120),
  auteur_id uuid references auth.users (id),
  created_at timestamptz not null default now()
);
create index couts_historique_variante_idx on public.couts_historique (variante_id, created_at desc);

-- Coût unitaire figé de chaque sortie de stock (rempli automatiquement, voir 20261206100300).
create table public.mouvements_couts (
  mouvement_id bigint primary key references public.mouvements_stock (id),
  cout_unitaire_fcfa integer not null check (cout_unitaire_fcfa >= 0)
);

-- Coût figé des lignes de commande, posé à l'expédition (la sortie de stock).
create table public.commande_lignes_couts (
  ligne_id uuid primary key references public.commande_lignes (id),
  cout_unitaire_fige_fcfa integer not null check (cout_unitaire_fige_fcfa >= 0),
  created_at timestamptz not null default now()
);

do $$
declare t text;
begin
  foreach t in array array['couts_variantes', 'couts_historique', 'mouvements_couts', 'commande_lignes_couts'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
    execute format('create policy %I on public.%I for select to authenticated using ((select private.peut(''couts.voir'')))',
      t || '_lecture', t);
    execute format('create trigger %I before delete on public.%I for each row execute function private.interdire_modification()',
      t || '_sans_suppression', t);
  end loop;
end;
$$;
create trigger couts_historique_immuable before update on public.couts_historique
  for each row execute function private.interdire_modification();
create trigger mouvements_couts_immuable before update on public.mouvements_couts
  for each row execute function private.interdire_modification();
create trigger commande_lignes_couts_immuable before update on public.commande_lignes_couts
  for each row execute function private.interdire_modification();

-- ---------------------------------------------------------------------------
-- Réceptions : frais annexes, mode de règlement, note, total.
-- ---------------------------------------------------------------------------
alter table public.receptions
  add column frais_annexes_fcfa integer not null default 0 check (frais_annexes_fcfa >= 0),
  add column mode_paiement text references public.modes_paiement (code),
  add column note text check (note is null or length(note) <= 500),
  add column total_fcfa integer check (total_fcfa is null or total_fcfa >= 0);
comment on column public.receptions.total_fcfa is
  'Σ quantité × coût unitaire + frais annexes. Null si un coût de ligne manque.';
alter table public.reception_lignes
  add column part_frais_fcfa integer not null default 0 check (part_frais_fcfa >= 0),
  add column cout_revient_unitaire_fcfa integer check (cout_revient_unitaire_fcfa is null or cout_revient_unitaire_fcfa >= 0);
comment on column public.reception_lignes.cout_revient_unitaire_fcfa is
  'Coût unitaire + part des frais annexes (arrondi au FCFA). Sert au coût moyen pondéré.';

-- ---------------------------------------------------------------------------
-- Coût courant et intégration d'une entrée valorisée dans le CMP.
--   nouveau = (quantité_avant × cmp + quantité × coût) / (quantité_avant + quantité)
--   cmp inconnu ou stock vide → nouveau = coût de l'entrée (estimé si du stock sans coût existait).
-- ---------------------------------------------------------------------------
create or replace function private.cout_actuel(p_variante_id uuid)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select cout_moyen_fcfa from public.couts_variantes where variante_id = p_variante_id;
$$;

create or replace function private.integrer_cout(
  p_variante_id uuid, p_quantite_avant integer, p_quantite integer, p_cout integer,
  p_origine text, p_reference_id uuid default null, p_motif text default null, p_cle text default null
)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  c public.couts_variantes;
  v_nouveau integer;
  v_estime boolean;
  v_avant integer := greatest(coalesce(p_quantite_avant, 0), 0);
begin
  if p_cout is null or p_quantite is null or p_quantite <= 0 then
    return private.cout_actuel(p_variante_id);
  end if;
  insert into public.couts_variantes (variante_id) values (p_variante_id) on conflict do nothing;
  select * into c from public.couts_variantes where variante_id = p_variante_id for update;

  if c.cout_moyen_fcfa is null or v_avant = 0 then
    v_nouveau := p_cout;
    v_estime := c.cout_moyen_fcfa is null and v_avant > 0;
  else
    v_nouveau := round((v_avant::numeric * c.cout_moyen_fcfa + p_quantite::numeric * p_cout) / (v_avant + p_quantite))::integer;
    v_estime := c.estime;
  end if;

  update public.couts_variantes
  set cout_moyen_fcfa = v_nouveau, estime = v_estime, maj_at = now()
  where variante_id = p_variante_id;
  insert into public.couts_historique (
    variante_id, ancien_cout_fcfa, nouveau_cout_fcfa, quantite_avant, quantite_entree, cout_entree_fcfa,
    origine, reference_id, motif, cle_idempotence, auteur_id
  ) values (
    p_variante_id, c.cout_moyen_fcfa, v_nouveau, v_avant, p_quantite, p_cout,
    p_origine, p_reference_id, nullif(trim(coalesce(p_motif, '')), ''), p_cle, (select auth.uid())
  );
  return v_nouveau;
end;
$$;

-- ---------------------------------------------------------------------------
-- Coût initial (stock déjà présent sans coût) ou correction motivée du coût moyen.
-- ---------------------------------------------------------------------------
create or replace function public.definir_cout(
  p_variante_id uuid, p_cout_fcfa integer, p_motif text, p_cle_idempotence text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  c public.couts_variantes;
  v_quantite integer;
begin
  if not private.peut('couts.modifier') then
    raise exception 'ACCES_REFUSE' using errcode = '42501';
  end if;
  if p_cle_idempotence is null or length(p_cle_idempotence) not between 8 and 120 then
    raise exception 'VALIDATION: identifiant' using errcode = '22023';
  end if;
  if exists (select 1 from public.couts_historique where cle_idempotence = p_cle_idempotence) then
    if not exists (select 1 from public.couts_historique
                   where cle_idempotence = p_cle_idempotence and variante_id = p_variante_id) then
      raise exception 'CONFLIT_IDEMPOTENCE: identifiant déjà utilisé pour une autre opération' using errcode = '23505';
    end if;
    return (select jsonb_build_object('variante_id', variante_id, 'cout_moyen_fcfa', cout_moyen_fcfa, 'estime', estime)
            from public.couts_variantes where variante_id = p_variante_id);
  end if;
  if p_cout_fcfa is null or p_cout_fcfa not between 0 and 100000000 then
    raise exception 'VALIDATION: cout' using errcode = '22023';
  end if;
  if not exists (select 1 from public.variantes where id = p_variante_id) then
    raise exception 'VARIANTE_INCONNUE' using errcode = 'P0002';
  end if;

  insert into public.couts_variantes (variante_id) values (p_variante_id) on conflict do nothing;
  select * into c from public.couts_variantes where variante_id = p_variante_id for update;
  if c.cout_moyen_fcfa is not null and length(trim(coalesce(p_motif, ''))) < 3 then
    raise exception 'VALIDATION: motif' using errcode = '22023';
  end if;
  select coalesce(sum(physique), 0) into v_quantite from public.stocks where variante_id = p_variante_id;

  update public.couts_variantes
  set cout_moyen_fcfa = p_cout_fcfa, estime = false, maj_at = now()
  where variante_id = p_variante_id;
  insert into public.couts_historique (
    variante_id, ancien_cout_fcfa, nouveau_cout_fcfa, quantite_avant, quantite_entree, cout_entree_fcfa,
    origine, motif, cle_idempotence, auteur_id
  ) values (
    p_variante_id, c.cout_moyen_fcfa, p_cout_fcfa, v_quantite, 0, p_cout_fcfa,
    case when c.cout_moyen_fcfa is null then 'cout_initial' else 'correction' end,
    nullif(trim(coalesce(p_motif, '')), ''), p_cle_idempotence, (select auth.uid())
  );
  return jsonb_build_object('variante_id', p_variante_id, 'cout_moyen_fcfa', p_cout_fcfa, 'estime', false);
end;
$$;

-- ---------------------------------------------------------------------------
-- receptionner() : même signature, mêmes clés qu'avant (compatibilité totale) + clés facultatives :
--   frais_annexes_fcfa, mode_paiement, note. Frais répartis au prorata de la valeur des lignes
--   (méthode du plus grand reste : la somme des parts = frais exactement). Met à jour le CMP.
-- ---------------------------------------------------------------------------
create or replace function public.receptionner(p_reception jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_cle text := p_reception ->> 'cle_idempotence';
  v_fournisseur uuid;
  v_mode text := nullif(trim(coalesce(p_reception ->> 'mode_paiement', '')), '');
  v_frais integer;
  v_id uuid;
  v_ligne record;
  v_cout integer;
  v_valeur bigint := 0;
  v_couts_complets boolean := true;
  v_parts jsonb := '{}'::jsonb;
  v_part integer;
  v_revient integer;
  v_mouvement bigint;
  v_apres integer;
begin
  if not private.a_role(array['stock']) then
    raise exception 'ACCES_REFUSE' using errcode = '42501';
  end if;
  if v_cle is null or length(v_cle) not between 8 and 120 then
    raise exception 'VALIDATION: identifiant de réception' using errcode = '22023';
  end if;
  -- Idempotence : la réception déjà enregistrée sous cette clé est renvoyée.
  select reference_id into v_id from public.mouvements_stock
  where cle_idempotence = v_cle || ':1' and reference_type = 'reception';
  if found then
    return v_id;
  end if;
  if jsonb_typeof(p_reception -> 'lignes') is distinct from 'array'
     or jsonb_array_length(p_reception -> 'lignes') not between 1 and 50 then
    raise exception 'VALIDATION: lignes' using errcode = '22023';
  end if;
  begin
    v_fournisseur := nullif(p_reception ->> 'fournisseur_id', '')::uuid;
    v_frais := coalesce(nullif(p_reception ->> 'frais_annexes_fcfa', '')::integer, 0);
  exception when invalid_text_representation or numeric_value_out_of_range then
    raise exception 'VALIDATION: reception' using errcode = '22023';
  end;
  if v_fournisseur is not null and not exists (select 1 from public.fournisseurs where id = v_fournisseur) then
    raise exception 'VALIDATION: fournisseur' using errcode = '22023';
  end if;
  if v_frais not between 0 and 1000000000 then
    raise exception 'VALIDATION: frais' using errcode = '22023';
  end if;
  if v_mode is not null and not exists (select 1 from public.modes_paiement where code = v_mode and actif) then
    raise exception 'VALIDATION: mode_paiement' using errcode = '22023';
  end if;

  -- 1. Validation complète avant toute écriture.
  for v_ligne in
    select (x ->> 'variante_id') as variante_id, (x ->> 'quantite') as quantite, (x ->> 'cout_unitaire_fcfa') as cout
    from jsonb_array_elements(p_reception -> 'lignes') x
  loop
    begin
      if v_ligne.quantite::integer not between 1 and 100000 then
        raise exception 'VALIDATION: quantite' using errcode = '22023';
      end if;
      v_cout := nullif(v_ligne.cout, '')::integer;
      if v_cout is not null and v_cout < 0 then
        raise exception 'VALIDATION: cout' using errcode = '22023';
      end if;
      if not exists (select 1 from public.variantes where id = v_ligne.variante_id::uuid) then
        raise exception 'VARIANTE_INCONNUE' using errcode = 'P0002';
      end if;
    exception when invalid_text_representation or numeric_value_out_of_range then
      raise exception 'VALIDATION: ligne' using errcode = '22023';
    end;
    if v_cout is null then
      v_couts_complets := false;
    else
      v_valeur := v_valeur + v_ligne.quantite::bigint * v_cout;
    end if;
  end loop;
  if v_frais > 0 and not v_couts_complets then
    raise exception 'VALIDATION: cout requis pour répartir les frais' using errcode = '22023';
  end if;

  -- 2. Répartition des frais (plus grand reste ; au prorata des quantités si la valeur est nulle).
  if v_frais > 0 then
    with l as (
      select row_number() over (order by x ->> 'variante_id') as n,
             (x ->> 'quantite')::numeric as q, (x ->> 'cout_unitaire_fcfa')::numeric as c
      from jsonb_array_elements(p_reception -> 'lignes') x
    ),
    w as (select n, case when v_valeur > 0 then q * c else q end as poids from l),
    b as (
      select n, v_frais * poids / sum(poids) over () as exact from w
    ),
    f as (select n, floor(exact)::integer as base, exact - floor(exact) as reste from b),
    r as (
      select n, base + case
        when row_number() over (order by reste desc, n) <= v_frais - sum(base) over () then 1 else 0
      end as part
      from f
    )
    select jsonb_object_agg(n::text, part) into v_parts from r;
  end if;

  insert into public.receptions (
    fournisseur_id, reference_fournisseur, date_reception, auteur_id, frais_annexes_fcfa, mode_paiement, note, total_fcfa
  )
  values (
    v_fournisseur,
    nullif(trim(coalesce(p_reception ->> 'reference_fournisseur', '')), ''),
    coalesce((p_reception ->> 'date_reception')::date, current_date),
    (select auth.uid()),
    v_frais,
    v_mode,
    nullif(trim(coalesce(p_reception ->> 'note', '')), ''),
    case when v_couts_complets then (v_valeur + v_frais)::integer end
  )
  returning id into v_id;

  -- 3. Lignes, mouvements (mêmes clés qu'avant : <clé>:<n>) et coût moyen.
  for v_ligne in
    select row_number() over (order by x ->> 'variante_id') as n,
           (x ->> 'variante_id')::uuid as variante_id,
           (x ->> 'quantite')::integer as quantite,
           nullif(x ->> 'cout_unitaire_fcfa', '')::integer as cout
    from jsonb_array_elements(p_reception -> 'lignes') x
    order by x ->> 'variante_id'
  loop
    v_part := coalesce((v_parts ->> v_ligne.n::text)::integer, 0);
    v_revient := case when v_ligne.cout is not null
      then round((v_ligne.quantite::numeric * v_ligne.cout + v_part) / v_ligne.quantite)::integer end;
    insert into public.reception_lignes (
      reception_id, variante_id, quantite, cout_unitaire_fcfa, part_frais_fcfa, cout_revient_unitaire_fcfa
    )
    values (v_id, v_ligne.variante_id, v_ligne.quantite, v_ligne.cout, v_part, v_revient);
    v_mouvement := private.appliquer_mouvement_stock(
      v_ligne.variante_id, 'entree', v_ligne.quantite, 0, 'reception', v_id,
      'Réception fournisseur', v_cle || ':' || v_ligne.n
    );
    select physique_apres into v_apres from public.mouvements_stock where id = v_mouvement;
    perform private.integrer_cout(
      v_ligne.variante_id, v_apres - v_ligne.quantite, v_ligne.quantite, v_revient, 'reception', v_id
    );
  end loop;
  return v_id;
end;
$$;

revoke all on function public.receptionner(jsonb) from public, anon;
grant execute on function public.receptionner(jsonb) to authenticated;
revoke all on function public.definir_cout(uuid, integer, text, text) from public, anon;
grant execute on function public.definir_cout(uuid, integer, text, text) to authenticated;
revoke all on function private.cout_actuel(uuid), private.integrer_cout(uuid, integer, integer, integer, text, uuid, text, text)
  from public, anon, authenticated;
