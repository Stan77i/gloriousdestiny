-- Retour arrière de 20261206100100_referentiels_commerce.sql.
-- Refuse de s'exécuter si des données n'entrent plus dans les anciennes contraintes
-- (mouvements de vente en boutique, commande partiellement payée, nouveau mode de paiement) :
-- rien n'est alors modifié. Sinon, les anciennes contraintes sont rétablies à l'identique et
-- les référentiels sont archivés (jamais supprimés). Le paramètre remise_max_pourcent est conservé
-- (inutilisé par l'ancienne version).
-- À appliquer après 20261206100200_couts.down.sql.
begin;

do $$
begin
  if exists (select 1 from public.mouvements_stock
             where type in ('vente_comptoir', 'usage_prestation', 'don', 'endommage')
                or reference_type in ('vente', 'prestation')) then
    raise exception 'RETOUR_IMPOSSIBLE: des mouvements de stock de la phase 1 existent ; ils ne respecteraient plus les anciennes contraintes';
  end if;
  if exists (select 1 from public.commandes
             where statut_paiement = 'partiel' or mode_paiement not in ('especes', 'mobile_money')) then
    raise exception 'RETOUR_IMPOSSIBLE: des commandes utilisent un paiement partiel ou un nouveau mode de paiement';
  end if;
end;
$$;

drop function if exists public.regler_remise_max(integer);

alter table public.commandes drop constraint if exists commandes_mode_paiement_fk;
alter table public.commandes add constraint commandes_mode_paiement_check
  check (mode_paiement in ('especes', 'mobile_money'));
alter table public.commandes drop constraint commandes_statut_paiement_check;
alter table public.commandes add constraint commandes_statut_paiement_check
  check (statut_paiement in ('non_paye', 'paye', 'rembourse'));

alter table public.mouvements_stock drop constraint mouvements_stock_type_check;
alter table public.mouvements_stock add constraint mouvements_stock_type_check check (type in (
  'entree', 'reservation', 'annulation_reservation', 'vente', 'retour', 'perte', 'correction', 'transfert', 'livraison'
));
alter table public.mouvements_stock drop constraint mouvements_signes_par_type;
alter table public.mouvements_stock add constraint mouvements_signes_par_type check (
  case type
    when 'entree' then delta_physique > 0 and delta_reserve = 0
    when 'reservation' then delta_physique = 0 and delta_reserve > 0
    when 'annulation_reservation' then delta_physique = 0 and delta_reserve < 0
    when 'vente' then delta_physique < 0 and delta_reserve = delta_physique
    when 'retour' then delta_physique > 0 and delta_reserve = 0
    when 'perte' then delta_physique < 0 and delta_reserve = 0
    when 'correction' then delta_physique <> 0 and delta_reserve = 0
    when 'transfert' then delta_physique <> 0 and delta_reserve = 0
    when 'livraison' then delta_physique = 0 and delta_reserve = 0
  end
);
alter table public.mouvements_stock drop constraint mouvements_stock_reference_type_check;
alter table public.mouvements_stock add constraint mouvements_stock_reference_type_check
  check (reference_type in ('commande', 'reception', 'inventaire', 'manuel'));
alter table public.mouvements_stock drop constraint mouvements_motif_obligatoire;
alter table public.mouvements_stock add constraint mouvements_motif_obligatoire check (
  type not in ('perte', 'correction') or length(trim(coalesce(motif, ''))) > 0
);

do $$
declare
  v_schema text := 'archive_phase1_' || to_char(clock_timestamp(), 'YYYYMMDDHH24MISSMS') || '_referentiels';
  t text;
  p record;
begin
  execute format('create schema %I', v_schema);
  execute format('revoke all on schema %I from public', v_schema);
  foreach t in array array['modes_paiement', 'categories_depenses'] loop
    continue when to_regclass('public.' || t) is null;
    for p in select policyname from pg_policies where schemaname = 'public' and tablename = t loop
      execute format('drop policy %I on public.%I', p.policyname, t);
    end loop;
    execute format('revoke all on public.%I from public, anon, authenticated', t);
    execute format('alter table public.%I set schema %I', t, v_schema);
  end loop;
  raise notice 'Référentiels archivés dans le schéma %', v_schema;
end;
$$;

commit;
