-- Retour arrière de 20261206100000_permissions.sql.
-- Les fonctions analyse_produits() et tableau_de_bord() d'origine (intactes, déplacées dans private)
-- reprennent leur nom et leur place ; les fonctions de masquage et private.peut() sont retirées.
-- À appliquer en dernier (après 20261206100100_referentiels_commerce.down.sql).
begin;

drop function public.analyse_produits();
alter function private.analyse_produits_complete() rename to analyse_produits;
alter function private.analyse_produits() set schema public;
revoke all on function public.analyse_produits() from public, anon;
grant execute on function public.analyse_produits() to authenticated;

drop function public.tableau_de_bord(date, date);
alter function private.tableau_de_bord_complet(date, date) rename to tableau_de_bord;
alter function private.tableau_de_bord(date, date) set schema public;
revoke all on function public.tableau_de_bord(date, date) from public, anon;
grant execute on function public.tableau_de_bord(date, date) to authenticated;

drop function private.peut(text);

commit;
