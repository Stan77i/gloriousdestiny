-- Retour arrière de 20261207090000_lot_2_0_encaissements.sql.
-- Aucune donnée supprimée : les versements enregistrés restent dans public.paiements.
-- ajouter_paiement reprend sa définition de la phase 1 (20261206100300), mot pour mot ;
-- l'index anti-doublon et la RPC de lecture sont retirés ; les modes mobiles redeviennent sans référence obligatoire.
begin;

drop function if exists public.paiements_commande(uuid);
drop index if exists public.paiements_reference_mobile_unique;
update public.modes_paiement
set exige_reference = false
where code in ('wave', 'orange_money', 'mtn_momo') and exige_reference;

-- ---------------------------------------------------------------------------
create or replace function public.ajouter_paiement(p_paiement jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_cle text := p_paiement ->> 'cle_idempotence';
  v_sens text := coalesce(nullif(p_paiement ->> 'sens', ''), 'encaissement');
  v_mode text := p_paiement ->> 'mode';
  v_ref text := nullif(trim(coalesce(p_paiement ->> 'reference', '')), '');
  v_vente uuid;
  v_commande uuid;
  v_montant integer;
  v_recu timestamptz;
  d public.paiements;
  v public.ventes;
  o public.commandes;
begin
  if not private.peut('paiements.enregistrer') then
    raise exception 'ACCES_REFUSE' using errcode = '42501';
  end if;
  if v_cle is null or length(v_cle) not between 8 and 120 then
    raise exception 'VALIDATION: identifiant' using errcode = '22023';
  end if;
  select * into d from public.paiements where cle_idempotence = v_cle;
  if found then
    if coalesce(d.vente_id::text, '') <> coalesce(nullif(p_paiement ->> 'vente_id', ''), '')
       or coalesce(d.commande_id::text, '') <> coalesce(nullif(p_paiement ->> 'commande_id', ''), '') then
      raise exception 'CONFLIT_IDEMPOTENCE: identifiant déjà utilisé pour une autre opération' using errcode = '23505';
    end if;
    return case when d.vente_id is not null then private.resume_vente(d.vente_id)
      else private.resume_commande(d.commande_id) || jsonb_build_object('paiements', private.liste_paiements(null, d.commande_id)) end;
  end if;
  begin
    v_vente := nullif(p_paiement ->> 'vente_id', '')::uuid;
    v_commande := nullif(p_paiement ->> 'commande_id', '')::uuid;
    v_montant := (p_paiement ->> 'montant_fcfa')::integer;
  exception when invalid_text_representation or numeric_value_out_of_range then
    raise exception 'VALIDATION: paiement' using errcode = '22023';
  end;
  if num_nonnulls(v_vente, v_commande) <> 1 then
    raise exception 'VALIDATION: vente ou commande' using errcode = '22023';
  end if;
  if v_sens not in ('encaissement', 'remboursement') or v_montant is null or v_montant not between 1 and 1000000000 then
    raise exception 'VALIDATION: paiement' using errcode = '22023';
  end if;
  perform private.controler_mode_paiement(v_mode, case when v_sens = 'remboursement' then coalesce(v_ref, 'remboursement') else v_ref end);
  v_recu := private.instant_appareil(p_paiement ->> 'recu_at');

  if v_vente is not null then
    select * into v from public.ventes where id = v_vente for update;
    if not found then
      raise exception 'VENTE_INTROUVABLE' using errcode = 'P0002';
    end if;
    if v.statut <> 'validee' then
      raise exception 'TRANSITION_IMPOSSIBLE: vente annulée' using errcode = 'P0001';
    end if;
  else
    o := private.commande_verrouillee(v_commande);
    if v_sens = 'encaissement' and o.statut in ('nouvelle', 'annulee') then
      raise exception 'TRANSITION_IMPOSSIBLE: commande % : encaissement impossible', o.statut using errcode = 'P0001';
    end if;
  end if;

  insert into public.paiements (vente_id, commande_id, sens, montant_fcfa, mode, reference, recu_at, auteur_id, cle_idempotence)
  values (v_vente, v_commande, v_sens, v_montant, v_mode, v_ref, v_recu, (select auth.uid()), v_cle);

  if v_vente is not null then
    perform private.recalculer_paiement_vente(v_vente);
    return private.resume_vente(v_vente);
  end if;
  perform private.recalculer_paiement_commande(v_commande);
  perform private.journal_commande(
    v_commande, 'paiement', o.statut, o.statut,
    case v_sens when 'encaissement' then 'Encaissement' else 'Remboursement' end || ' · '
      || (select libelle from public.modes_paiement where code = v_mode) || ' · ' || private.fcfa(v_montant)
  );
  return private.resume_commande(v_commande) || jsonb_build_object('paiements', private.liste_paiements(null, v_commande));
end;
$$;

comment on function public.ajouter_paiement(jsonb) is null;

commit;
