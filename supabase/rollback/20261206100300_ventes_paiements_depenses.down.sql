-- Retour arrière de 20261206100300_ventes_paiements_depenses.sql.
-- Aucune donnée supprimée : les tables de la phase 1 (ventes, paiements, dépenses…) sont déplacées,
-- avec leur contenu, dans un schéma d'archive privé archive_phase1_<horodatage>, sans aucun accès API.
-- Les anciennes RPC (enregistrer_paiement) reprennent leur définition d'avant la phase 1.
-- À appliquer AVANT les retours arrière 100200, 100100 et 100000 (ordre inverse des migrations).
begin;

drop trigger if exists mouvements_stock_figer_cout on public.mouvements_stock;
drop trigger if exists commande_lignes_tracer_retour on public.commande_lignes;
drop function if exists private.tracer_retour_commande();

-- Nouvelles RPC.
drop function if exists public.enregistrer_vente(jsonb);
drop function if exists public.annuler_vente(uuid, text, text, text);
drop function if exists public.retourner_vente(jsonb);
drop function if exists public.ajouter_paiement(jsonb);
drop function if exists public.annuler_paiement(uuid, text, text);
drop function if exists public.enregistrer_depense(jsonb);
drop function if exists public.annuler_depense(uuid, text, text);
drop function if exists public.obtenir_vente(uuid);
drop function if exists public.recu_vente(uuid);

-- Fonctions internes (les déclencheurs qui les utilisent d'abord).
drop trigger if exists paiements_annulation_seule on public.paiements;
drop trigger if exists depenses_annulation_seule on public.depenses;
drop function if exists private.controler_annulation_seule();
drop function if exists private.figer_cout_mouvement();
drop function if exists private.generer_reference_vente();
drop function if exists private.controler_mode_paiement(text, text);
drop function if exists private.instant_appareil(text);
drop function if exists private.recalculer_paiement_vente(uuid);
drop function if exists private.recalculer_paiement_commande(uuid);
drop function if exists private.liste_paiements(uuid, uuid);
drop function if exists private.resume_vente(uuid);
drop function if exists private.controler_correction_vente(public.ventes);

-- Ancienne RPC d'encaissement, telle qu'avant la phase 1.
CREATE OR REPLACE FUNCTION public.enregistrer_paiement(p_id uuid, p_mode text, p_montant_fcfa integer, p_reference text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v public.commandes;
begin
  if not private.a_role(array['ventes', 'logistique']) then
    raise exception 'ACCES_REFUSE' using errcode = '42501';
  end if;
  v := private.commande_verrouillee(p_id);
  if v.statut in ('nouvelle', 'annulee') then
    raise exception 'TRANSITION_IMPOSSIBLE: commande % : encaissement impossible', v.statut using errcode = 'P0001';
  end if;
  if v.statut_paiement <> 'non_paye' then
    raise exception 'TRANSITION_IMPOSSIBLE: paiement déjà enregistré' using errcode = 'P0001';
  end if;
  if p_mode not in ('especes', 'mobile_money') or p_montant_fcfa is null or p_montant_fcfa <= 0 then
    raise exception 'VALIDATION: paiement' using errcode = '22023';
  end if;
  if p_mode = 'mobile_money' and length(trim(coalesce(p_reference, ''))) = 0 then
    raise exception 'VALIDATION: reference_paiement' using errcode = '22023';
  end if;
  update public.commandes
  set statut_paiement = 'paye', mode_paiement = p_mode, montant_encaisse_fcfa = p_montant_fcfa,
      reference_paiement = nullif(trim(p_reference), ''), paye_at = now(), encaisse_par = (select auth.uid())
  where id = p_id;
  perform private.journal_commande(
    p_id, 'paiement', v.statut, v.statut,
    case p_mode when 'especes' then 'Espèces' else 'Mobile Money' end || ' · ' || p_montant_fcfa || ' FCFA'
  );
  return private.resume_commande(p_id);
end;
$function$

;
revoke all on function public.enregistrer_paiement(uuid, text, integer, text) from public, anon;
grant execute on function public.enregistrer_paiement(uuid, text, integer, text) to authenticated;

-- Archivage des tables (données conservées, accès retiré, politiques supprimées).
do $$
declare
  v_schema text := 'archive_phase1_' || to_char(clock_timestamp(), 'YYYYMMDDHH24MISSMS');
  t text;
  p record;
begin
  execute format('create schema %I', v_schema);
  execute format('revoke all on schema %I from public', v_schema);
  foreach t in array array['ventes', 'vente_lignes', 'vente_lignes_couts', 'vente_retours', 'vente_retour_lignes',
                           'paiements', 'depenses', 'commande_retours'] loop
    continue when to_regclass('public.' || t) is null;
    for p in select policyname from pg_policies where schemaname = 'public' and tablename = t loop
      execute format('drop policy %I on public.%I', p.policyname, t);
    end loop;
    execute format('revoke all on public.%I from public, anon, authenticated', t);
    execute format('alter table public.%I set schema %I', t, v_schema);
  end loop;
  if to_regclass('public.ventes_reference_seq') is not null then
    execute 'revoke all on sequence public.ventes_reference_seq from public, anon, authenticated';
    execute format('alter sequence public.ventes_reference_seq set schema %I', v_schema);
  end if;
  raise notice 'Tables de la phase 1 archivées dans le schéma %', v_schema;
end;
$$;

commit;
