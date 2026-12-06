-- Phase 1 — Permissions nommées et masquage des coûts.
-- Additive : les 5 rôles existants et private.a_role() restent inchangés.
-- Retour arrière : supabase/rollback/20261206100000_permissions.down.sql

-- ---------------------------------------------------------------------------
-- private.peut(permission) : couche de permissions au-dessus des rôles.
-- Destiny (owner) a tout ; les rôles employés n'ont que ce qui leur est listé.
-- Les nouvelles RPC utilisent peut() ; les anciennes gardent a_role().
-- ---------------------------------------------------------------------------
create or replace function private.peut(p_permission text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((
    select case
      when r = 'owner' then true
      -- Réservé à la propriétaire, même pour l'administration.
      when p_permission in ('ventes.annuler_tardive', 'parametres.remise') then false
      when r = 'admin' then true
      when r = 'ventes' then p_permission in (
        'ventes.enregistrer', 'ventes.voir', 'paiements.enregistrer', 'clientes.creer'
      )
      when r = 'stock' then p_permission in ('stock.sortir', 'approvisionnements.enregistrer')
      when r = 'logistique' then p_permission in ('paiements.enregistrer')
      else false
    end
    from (select private.role_actuel() as r) x
    where r is not null
  ), false);
$$;
comment on function private.peut(text) is
  'Permission nommée du membre connecté. owner : tout ; admin : tout sauf ventes.annuler_tardive et parametres.remise ; '
  'ventes : ventes.enregistrer, ventes.voir, paiements.enregistrer, clientes.creer ; stock : stock.sortir, '
  'approvisionnements.enregistrer ; logistique : paiements.enregistrer. Réservé owner/admin : couts.voir, couts.modifier, '
  'finances.voir, depenses.enregistrer, ventes.remise_libre, paiements.annuler.';

revoke all on function private.peut(text) from public, anon;
grant execute on function private.peut(text) to authenticated;

-- ---------------------------------------------------------------------------
-- Masquage des coûts dans deux fonctions existantes.
-- La fonction d'origine est déplacée (intacte) dans le schéma private ; une fonction
-- publique de même signature l'appelle et retire les coûts sans la permission couts.voir.
-- ---------------------------------------------------------------------------
alter function public.analyse_produits() set schema private;
alter function private.analyse_produits() rename to analyse_produits_complete;
revoke all on function private.analyse_produits_complete() from public, anon, authenticated;

create function public.analyse_produits()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v jsonb := private.analyse_produits_complete();
begin
  if v is null or private.peut('couts.voir') then
    return v;
  end if;
  return jsonb_set(v, '{produits}', coalesce((
    select jsonb_agg(p || jsonb_build_object('cout_unitaire_fcfa', null) order by o)
    from jsonb_array_elements(v -> 'produits') with ordinality e(p, o)
  ), '[]'::jsonb));
end;
$$;
revoke all on function public.analyse_produits() from public, anon;
grant execute on function public.analyse_produits() to authenticated;

alter function public.tableau_de_bord(date, date) set schema private;
alter function private.tableau_de_bord(date, date) rename to tableau_de_bord_complet;
revoke all on function private.tableau_de_bord_complet(date, date) from public, anon, authenticated;

create function public.tableau_de_bord(p_du date, p_au date)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v jsonb := private.tableau_de_bord_complet(p_du, p_au);
begin
  if v is null or v -> 'stock' is null or private.peut('couts.voir') then
    return v;
  end if;
  return jsonb_set(v, '{stock,valeur_fcfa}', 'null'::jsonb);
end;
$$;
revoke all on function public.tableau_de_bord(date, date) from public, anon;
grant execute on function public.tableau_de_bord(date, date) to authenticated;
