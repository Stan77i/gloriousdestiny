-- Retour arrière de 20261206100200_couts.sql.
-- Aucune donnée supprimée : les tables de coûts sont archivées dans archive_phase1_<horodatage> ;
-- les nouvelles colonnes des réceptions sont supprimées si elles sont vides, sinon renommées
-- (suffixe _phase1) pour garder les montants saisis. receptionner() reprend sa définition d'origine.
-- À appliquer après 20261206100300_ventes_paiements_depenses.down.sql.
begin;

drop trigger if exists mouvements_stock_couche_sans_cout on public.mouvements_stock;
drop function if exists private.consommer_sans_cout();
drop function if exists public.valoriser_reception(jsonb);
drop function if exists public.lister_receptions(integer);
drop function if exists public.definir_cout(uuid, integer, text, text);
drop function if exists private.integrer_cout(uuid, integer, integer, integer, text, uuid, text, text);
drop function if exists private.cout_actuel(uuid);

-- Ancienne RPC de réception, telle qu'avant la phase 1.
CREATE OR REPLACE FUNCTION public.receptionner(p_reception jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_cle text := p_reception ->> 'cle_idempotence';
  v_fournisseur uuid;
  v_id uuid;
  v_ligne record;
  v_cout integer;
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
  exception when invalid_text_representation then
    raise exception 'VALIDATION: fournisseur' using errcode = '22023';
  end;
  if v_fournisseur is not null and not exists (select 1 from public.fournisseurs where id = v_fournisseur) then
    raise exception 'VALIDATION: fournisseur' using errcode = '22023';
  end if;

  insert into public.receptions (fournisseur_id, reference_fournisseur, date_reception, auteur_id)
  values (
    v_fournisseur,
    nullif(trim(coalesce(p_reception ->> 'reference_fournisseur', '')), ''),
    coalesce((p_reception ->> 'date_reception')::date, current_date),
    (select auth.uid())
  )
  returning id into v_id;

  for v_ligne in
    select row_number() over (order by x ->> 'variante_id') as n,
           (x ->> 'variante_id') as variante_id,
           (x ->> 'quantite') as quantite,
           (x ->> 'cout_unitaire_fcfa') as cout
    from jsonb_array_elements(p_reception -> 'lignes') x
    order by x ->> 'variante_id'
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
    insert into public.reception_lignes (reception_id, variante_id, quantite, cout_unitaire_fcfa)
    values (v_id, v_ligne.variante_id::uuid, v_ligne.quantite::integer, v_cout);
    perform private.appliquer_mouvement_stock(
      v_ligne.variante_id::uuid, 'entree', v_ligne.quantite::integer, 0, 'reception', v_id,
      'Réception fournisseur', v_cle || ':' || v_ligne.n
    );
  end loop;
  return v_id;
end;
$function$

;
revoke all on function public.receptionner(jsonb) from public, anon;
grant execute on function public.receptionner(jsonb) to authenticated;
drop function if exists private.repartir_frais(integer, jsonb);

-- Droits de lecture d'avant : toute la table (colonnes comprises) pour le personnel autorisé par la RLS.
revoke all on public.receptions, public.reception_lignes from authenticated;
grant select on public.receptions, public.reception_lignes to authenticated;

do $$
declare
  v_schema text := 'archive_phase1_' || to_char(clock_timestamp(), 'YYYYMMDDHH24MISSMS') || '_couts';
  t text;
  p record;
  c record;
  v_donnees boolean;
begin
  execute format('create schema %I', v_schema);
  execute format('revoke all on schema %I from public', v_schema);
  foreach t in array array['couts_variantes', 'couts_historique', 'mouvements_couts', 'commande_lignes_couts',
                           'mouvements_sans_cout'] loop
    continue when to_regclass('public.' || t) is null;
    for p in select policyname from pg_policies where schemaname = 'public' and tablename = t loop
      execute format('drop policy %I on public.%I', p.policyname, t);
    end loop;
    execute format('revoke all on public.%I from public, anon, authenticated', t);
    execute format('alter table public.%I set schema %I', t, v_schema);
  end loop;

  for c in select * from (values
      ('receptions', 'frais_annexes_fcfa', 'frais_annexes_fcfa <> 0'),
      ('receptions', 'mode_paiement', 'mode_paiement is not null'),
      ('receptions', 'note', 'note is not null'),
      ('receptions', 'total_fcfa', 'total_fcfa is not null'),
      ('receptions', 'valorisee_at', 'valorisee_at is not null'),
      ('receptions', 'valorisee_par', 'valorisee_par is not null'),
      ('receptions', 'cle_valorisation', 'cle_valorisation is not null'),
      ('reception_lignes', 'part_frais_fcfa', 'part_frais_fcfa <> 0'),
      ('reception_lignes', 'cout_revient_unitaire_fcfa', 'cout_revient_unitaire_fcfa is not null'),
      ('reception_lignes', 'quantite_sans_cout', 'quantite_sans_cout is not null'),
      ('reception_lignes', 'vendues_avant_valorisation', 'vendues_avant_valorisation is not null')
    ) x(tbl, col, rempli) loop
    continue when not exists (select 1 from information_schema.columns
                              where table_schema = 'public' and table_name = c.tbl and column_name = c.col);
    execute format('select exists (select 1 from public.%I where %s)', c.tbl, c.rempli) into v_donnees;
    if v_donnees then
      execute format('alter table public.%I rename column %I to %I', c.tbl, c.col,
                     c.col || '_phase1_' || to_char(clock_timestamp(), 'YYYYMMDDHH24MISS'));
      raise notice 'Colonne %.% conservée (renommée) : elle contient des données', c.tbl, c.col;
    else
      execute format('alter table public.%I drop column %I', c.tbl, c.col);
    end if;
  end loop;
  raise notice 'Tables de coûts archivées dans le schéma %', v_schema;
end;
$$;

commit;
