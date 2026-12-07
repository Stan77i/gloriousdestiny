-- Retour arrière du lot 2.1 (inventaire d'ouverture). À appliquer seul, comme la migration.
-- Ne supprime AUCUNE donnée :
--   • les mouvements de stock (remise à zéro, comptages) et les coûts saisis restent : ce sont l'historique
--     et l'état réel du stock, gérés par les fonctions existantes ;
--   • le stock n'est PAS remis à ses anciennes valeurs provisoires (ce serait réinventer un stock) ;
--   • si une séance a eu lieu, ses tables sont déplacées dans un schéma d'archive (archive_lot21_<horodatage>),
--     non exposé, au lieu d'être supprimées. Sans séance, les tables vides sont supprimées.
begin;

-- Notifications de stock : déclencheur d'origine (sans condition), comme avant le lot.
drop trigger if exists stocks_notifier on public.stocks;
create trigger stocks_notifier
  after update of physique, reserve on public.stocks
  for each row execute function private.notifier_stock();
drop trigger if exists stocks_proteger_inventaire_ouverture on public.stocks;
drop function if exists private.proteger_inventaire_ouverture();
drop function if exists public.inventaire_en_cours();
drop function if exists public.inventaire_ouverture_a_compter();
drop function if exists public.rouvrir_inventaire_ouverture(text);
drop function if exists public.cloturer_inventaire_ouverture();
drop function if exists public.saisir_inventaire_ouverture(jsonb);
drop function if exists public.ouvrir_inventaire_ouverture(text);
drop function if exists public.inventaire_ouverture();

do $$
declare
  v_schema text := 'archive_lot21_' || to_char(clock_timestamp(), 'YYYYMMDD_HH24MISS');
  t text;
begin
  if exists (select 1 from public.inventaire_ouverture)
     or exists (select 1 from public.inventaire_ouverture_lignes)
     or exists (select 1 from public.inventaire_ouverture_saisies) then
    execute format('create schema %I', v_schema);
    execute format('revoke all on schema %I from public, anon, authenticated', v_schema);
    foreach t in array array['inventaire_ouverture_saisies', 'inventaire_ouverture_lignes', 'inventaire_ouverture'] loop
      execute format('alter table public.%I set schema %I', t, v_schema);
      execute format('revoke all on %I.%I from anon, authenticated', v_schema, t);
    end loop;
    raise notice 'Lot 2.1 : tables d''inventaire archivées dans le schéma %', v_schema;
  else
    drop table public.inventaire_ouverture_saisies;
    drop table public.inventaire_ouverture_lignes;
    drop table public.inventaire_ouverture;
  end if;
end;
$$;

commit;
