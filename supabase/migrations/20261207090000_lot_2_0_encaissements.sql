-- Lot 2.0 — Versements reçus sur les commandes en ligne (aucun paiement en ligne : l'application
-- enregistre l'argent reçu par l'entreprise, hors application, après l'échange WhatsApp).
-- Retour arrière : supabase/rollback/20261207090000_lot_2_0_encaissements.down.sql
--
--   1. Référence de transaction obligatoire pour Wave, Orange Money et MTN MoMo (données de référence).
--   2. Une même référence Mobile Money ne peut servir qu'à un seul encaissement valide (index unique partiel).
--      Hors périmètre : remboursements, paiements annulés, espèces, virement, autre.
--   3. ajouter_paiement : remboursement réservé à la propriétaire et à l'administration
--      (permission paiements.rembourser, que private.peut() n'accorde qu'aux rôles owner et admin) ;
--      référence déjà utilisée refusée avec un message clair. Tout le reste est inchangé.
--   4. paiements_commande(p_id) : lecture du dû, du reçu, du solde, du trop-perçu et des versements.
--   enregistrer_paiement est conservée sans changement (compatibilité) ; le front ne l'appelle plus.

-- ---------------------------------------------------------------------------
-- 1. Référence obligatoire pour les paiements mobiles.
-- ---------------------------------------------------------------------------
update public.modes_paiement
set exige_reference = true
where code in ('wave', 'orange_money', 'mtn_momo') and not exige_reference;

-- ---------------------------------------------------------------------------
-- 2. Anti-doublon : une transaction Mobile Money = un seul encaissement valide.
--    La liste des modes est figée ici (un prédicat d'index ne peut pas lire modes_paiement) ;
--    mobile_money (ancien mode générique, inactif) est inclus pour l'historique.
-- ---------------------------------------------------------------------------
create unique index paiements_reference_mobile_unique
  on public.paiements (mode, lower(btrim(reference)))
  where sens = 'encaissement' and statut = 'valide' and reference is not null
    and mode in ('wave', 'orange_money', 'mtn_momo', 'mobile_money');
comment on index public.paiements_reference_mobile_unique is
  'Lot 2.0 : une référence de transaction Mobile Money ne sert qu''à un seul encaissement valide.';

-- ---------------------------------------------------------------------------
-- 3. ajouter_paiement : remboursement réservé ; référence Mobile Money unique.
-- { vente_id | commande_id, sens?, montant_fcfa, mode, reference?, recu_at?, cle_idempotence }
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
  -- Lot 2.0 : rembourser = sortir de l'argent ; réservé à la propriétaire et à l'administration.
  if v_sens = 'remboursement' and not private.peut('paiements.rembourser') then
    raise exception 'ACCES_REFUSE: remboursement réservé à la propriétaire et à l''administration' using errcode = '42501';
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

  -- Lot 2.0 : la même transaction Mobile Money ne peut pas être enregistrée deux fois
  -- (l'index paiements_reference_mobile_unique garantit la règle même en cas d'accès simultanés).
  if v_sens = 'encaissement' and v_ref is not null
     and v_mode in ('wave', 'orange_money', 'mtn_momo', 'mobile_money')
     and exists (
       select 1 from public.paiements
       where mode = v_mode and lower(btrim(reference)) = lower(v_ref)
         and sens = 'encaissement' and statut = 'valide'
     ) then
    raise exception 'REFERENCE_DEJA_UTILISEE: % déjà enregistrée', v_ref using errcode = '23505';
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
comment on function public.ajouter_paiement(jsonb) is
  'Enregistre un versement reçu (ou un remboursement, réservé owner/admin) sur une vente ou une commande. '
  'Idempotente par cle_idempotence. Aucun paiement en ligne : l''argent est reçu hors application.';

-- ---------------------------------------------------------------------------
-- 4. paiements_commande : état des versements d'une commande (lecture seule).
--    Mêmes personnes que la lecture des commandes : propriétaire, administration, ventes, logistique.
--    dû = total − articles retournés (0 si annulée) ; reçu = encaissements − remboursements valides ;
--    solde = dû − reçu (≥ 0) ; trop-perçu = reçu − dû (≥ 0), à rembourser.
-- ---------------------------------------------------------------------------
create or replace function public.paiements_commande(p_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  o public.commandes;
  v_retourne integer;
  v_du integer;
  v_encaisse integer;
  v_rembourse integer;
  v_recu integer;
begin
  if not private.a_role(array['ventes', 'logistique']) then
    raise exception 'ACCES_REFUSE' using errcode = '42501';
  end if;
  select * into o from public.commandes where id = p_id;
  if not found then
    raise exception 'COMMANDE_INTROUVABLE' using errcode = 'P0002';
  end if;
  v_retourne := coalesce((
    select sum(quantite_retournee * prix_unitaire_snapshot_fcfa) from public.commande_lignes where commande_id = p_id
  ), 0)::integer;
  v_du := case when o.statut = 'annulee' then 0 else o.total_fcfa - v_retourne end;
  select coalesce(sum(montant_fcfa) filter (where sens = 'encaissement'), 0)::integer,
         coalesce(sum(montant_fcfa) filter (where sens = 'remboursement'), 0)::integer
  into v_encaisse, v_rembourse
  from public.paiements where commande_id = p_id and statut = 'valide';
  v_recu := v_encaisse - v_rembourse;
  return jsonb_build_object(
    'commande_id', o.id,
    'statut', o.statut,
    'statut_paiement', o.statut_paiement,
    'total_fcfa', o.total_fcfa,
    'retourne_fcfa', case when o.statut = 'annulee' then 0 else v_retourne end,
    'du_fcfa', v_du,
    'encaisse_fcfa', v_encaisse,
    'rembourse_fcfa', v_rembourse,
    'recu_fcfa', v_recu,
    'solde_fcfa', greatest(v_du - v_recu, 0),
    'trop_percu_fcfa', greatest(v_recu - v_du, 0),
    'peut_encaisser', private.peut('paiements.enregistrer') and o.statut not in ('nouvelle', 'annulee') and v_du > v_recu,
    'peut_rembourser', private.peut('paiements.rembourser') and v_recu > 0,
    'peut_annuler', private.peut('paiements.annuler'),
    'versements', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', p.id, 'sens', p.sens, 'montant_fcfa', p.montant_fcfa, 'mode', p.mode, 'mode_libelle', m.libelle,
        'reference', p.reference, 'recu_at', p.recu_at, 'statut', p.statut, 'origine', p.origine,
        'motif_annulation', p.motif_annulation, 'annule_at', p.annule_at, 'auteur', a.nom
      ) order by p.recu_at, p.created_at)
      from public.paiements p
      join public.modes_paiement m on m.code = p.mode
      left join public.profiles a on a.id = p.auteur_id
      where p.commande_id = p_id
    ), '[]'::jsonb)
  );
end;
$$;
comment on function public.paiements_commande(uuid) is
  'Lot 2.0 : dû, reçu, solde, trop-perçu et versements d''une commande. Lecture seule, personnel autorisé uniquement.';
revoke all on function public.paiements_commande(uuid) from public, anon;
grant execute on function public.paiements_commande(uuid) to authenticated;
