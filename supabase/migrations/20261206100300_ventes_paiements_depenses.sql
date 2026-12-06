-- Phase 1 — Ventes au comptoir, paiements multiples et partiels, retours, annulations, dépenses,
-- coûts figés à la sortie de stock. Un seul stock pour la boutique et le site.
-- Retour arrière : supabase/rollback/20261206100300_ventes_paiements_depenses.down.sql
--
-- Règles (détail : docs/PHASE_1_FONDATION_COMMERCIALE.md) :
--   total vente      = Σ (prix unitaire × quantité) − remise globale
--   dû               = total − montant retourné   (0 si la vente est annulée)
--   encaissé net     = Σ encaissements valides − Σ remboursements valides, toujours entre 0 et le dû
--   statut paiement  = non_paye (0) · partiel (< dû) · paye (= dû) · rembourse (0 après remboursement)
--   coût figé        = coût moyen au moment de la sortie de stock, jamais réécrit

-- ---------------------------------------------------------------------------
-- Ventes
-- ---------------------------------------------------------------------------
create sequence public.ventes_reference_seq;

create table public.ventes (
  id uuid primary key default gen_random_uuid(),
  reference text not null unique check (reference ~ '^GD-V-[0-9]{4}-[0-9]{4,}$'),
  canal text not null default 'comptoir' check (canal in ('comptoir', 'salon')),
  cliente_id uuid references public.clientes (id),
  nom_client_libre text check (nom_client_libre is null or length(trim(nom_client_libre)) between 1 and 120),
  statut text not null default 'validee' check (statut in ('validee', 'annulee')),
  sous_total_fcfa integer not null check (sous_total_fcfa >= 0),
  remise_fcfa integer not null default 0 check (remise_fcfa >= 0),
  total_fcfa integer not null check (total_fcfa >= 0),
  montant_retourne_fcfa integer not null default 0 check (montant_retourne_fcfa >= 0),
  encaisse_fcfa integer not null default 0 check (encaisse_fcfa >= 0),
  statut_paiement text not null default 'non_paye'
    check (statut_paiement in ('non_paye', 'partiel', 'paye', 'rembourse')),
  date_vente timestamptz not null,
  enregistree_at timestamptz not null default now(),
  auteur_id uuid references auth.users (id),
  appareil text check (appareil is null or length(appareil) <= 80),
  note text check (note is null or length(note) <= 500),
  cle_idempotence text not null unique check (length(cle_idempotence) between 8 and 100),
  annulee_at timestamptz,
  annulee_par uuid references auth.users (id),
  motif_annulation text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint ventes_total_coherent check (total_fcfa = sous_total_fcfa - remise_fcfa),
  constraint ventes_retour_borne check (montant_retourne_fcfa <= total_fcfa),
  constraint ventes_encaisse_borne check (
    encaisse_fcfa <= case when statut = 'annulee' then 0 else total_fcfa - montant_retourne_fcfa end
  ),
  constraint ventes_annulation_motivee check (
    statut <> 'annulee' or (annulee_at is not null and length(trim(coalesce(motif_annulation, ''))) > 0)
  )
);
create index ventes_date_idx on public.ventes (date_vente);
create index ventes_cliente_idx on public.ventes (cliente_id);
create index ventes_statut_paiement_idx on public.ventes (statut_paiement) where statut_paiement in ('non_paye', 'partiel');
comment on table public.ventes is 'Ventes en boutique (comptoir) et au salon. Jamais supprimées : annulation tracée.';

create table public.vente_lignes (
  id uuid primary key default gen_random_uuid(),
  vente_id uuid not null references public.ventes (id),
  position smallint not null check (position between 1 and 50),
  type text not null default 'produit' check (type in ('produit', 'prestation')),
  variante_id uuid references public.variantes (id),
  service_id uuid references public.services (id),
  nom_snapshot text not null,
  prix_catalogue_fcfa integer not null check (prix_catalogue_fcfa >= 0),
  prix_unitaire_fcfa integer not null check (prix_unitaire_fcfa >= 0),
  quantite integer not null check (quantite between 1 and 10000),
  total_ligne_fcfa integer not null,
  remise_repartie_fcfa integer not null default 0,
  quantite_retournee integer not null default 0,
  intervenante_id uuid references public.profiles (id),
  constraint vente_lignes_article check (
    (type = 'produit' and variante_id is not null and service_id is null)
    or (type = 'prestation' and service_id is not null and variante_id is null)
  ),
  constraint vente_lignes_total check (total_ligne_fcfa = prix_unitaire_fcfa * quantite),
  constraint vente_lignes_remise check (remise_repartie_fcfa between 0 and total_ligne_fcfa),
  constraint vente_lignes_retour check (quantite_retournee between 0 and quantite),
  unique (vente_id, position),
  unique (vente_id, variante_id),
  unique (vente_id, service_id)
);
create index vente_lignes_variante_idx on public.vente_lignes (variante_id);
comment on column public.vente_lignes.remise_repartie_fcfa is
  'Part de la remise globale portée par la ligne (plus grand reste). Valeur nette = total − remise répartie.';
comment on column public.vente_lignes.intervenante_id is 'Prévu pour plusieurs coiffeuses ; non utilisé pour l''instant.';

-- Coût figé de chaque ligne vendue : lecture réservée (couts.voir).
-- estime = coût provisoire : une partie des unités vendues n'avait pas encore de coût d'achat connu
-- (réception non valorisée) ou le coût moyen était lui-même estimé. La marge de la ligne est alors « estimée ».
-- Aucune ligne = coût inconnu (jamais 0).
create table public.vente_lignes_couts (
  ligne_id uuid primary key references public.vente_lignes (id),
  cout_unitaire_fige_fcfa integer not null check (cout_unitaire_fige_fcfa >= 0),
  estime boolean not null default false,
  created_at timestamptz not null default now()
);

create table public.vente_retours (
  id uuid primary key default gen_random_uuid(),
  vente_id uuid not null references public.ventes (id),
  type text not null check (type in ('retour', 'annulation')),
  motif text not null check (length(trim(motif)) >= 3),
  montant_fcfa integer not null check (montant_fcfa >= 0),
  rembourse_fcfa integer not null default 0 check (rembourse_fcfa >= 0),
  cle_idempotence text not null unique check (length(cle_idempotence) between 8 and 100),
  auteur_id uuid references auth.users (id),
  created_at timestamptz not null default now()
);
create index vente_retours_vente_idx on public.vente_retours (vente_id);

create table public.vente_retour_lignes (
  retour_id uuid not null references public.vente_retours (id),
  vente_ligne_id uuid not null references public.vente_lignes (id),
  quantite integer not null check (quantite > 0),
  valeur_fcfa integer not null check (valeur_fcfa >= 0),
  remis_en_stock boolean not null,
  primary key (retour_id, vente_ligne_id)
);

-- ---------------------------------------------------------------------------
-- Paiements (ventes ET commandes en ligne)
-- ---------------------------------------------------------------------------
create table public.paiements (
  id uuid primary key default gen_random_uuid(),
  vente_id uuid references public.ventes (id),
  commande_id uuid references public.commandes (id),
  sens text not null default 'encaissement' check (sens in ('encaissement', 'remboursement')),
  montant_fcfa integer not null check (montant_fcfa > 0),
  mode text not null references public.modes_paiement (code),
  reference text check (reference is null or length(reference) <= 80),
  recu_at timestamptz not null default now(),
  statut text not null default 'valide' check (statut in ('valide', 'annule')),
  annule_at timestamptz,
  annule_par uuid references auth.users (id),
  motif_annulation text,
  origine text not null default 'app' check (origine in ('app', 'reprise')),
  auteur_id uuid references auth.users (id),
  cle_idempotence text not null unique check (length(cle_idempotence) between 8 and 120),
  cle_annulation text unique check (cle_annulation is null or length(cle_annulation) between 8 and 120),
  created_at timestamptz not null default now(),
  constraint paiements_cible check (num_nonnulls(vente_id, commande_id) = 1),
  constraint paiements_annulation_motivee check (
    statut <> 'annule' or (annule_at is not null and length(trim(coalesce(motif_annulation, ''))) > 0)
  )
);
create index paiements_vente_idx on public.paiements (vente_id);
create index paiements_commande_idx on public.paiements (commande_id);
create index paiements_recu_idx on public.paiements (recu_at);

-- ---------------------------------------------------------------------------
-- Dépenses (hors achats de marchandises)
-- ---------------------------------------------------------------------------
create table public.depenses (
  id uuid primary key default gen_random_uuid(),
  categorie text not null references public.categories_depenses (code),
  montant_fcfa integer not null check (montant_fcfa between 1 and 1000000000),
  date_depense date not null,
  mode text not null references public.modes_paiement (code),
  description text check (description is null or length(description) <= 300),
  justificatif_chemin text check (justificatif_chemin is null or length(justificatif_chemin) <= 300),
  statut text not null default 'validee' check (statut in ('validee', 'annulee')),
  annulee_at timestamptz,
  annulee_par uuid references auth.users (id),
  motif_annulation text,
  auteur_id uuid references auth.users (id),
  cle_idempotence text not null unique check (length(cle_idempotence) between 8 and 120),
  cle_annulation text unique check (cle_annulation is null or length(cle_annulation) between 8 and 120),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint depenses_annulation_motivee check (
    statut <> 'annulee' or (annulee_at is not null and length(trim(coalesce(motif_annulation, ''))) > 0)
  )
);
create index depenses_date_idx on public.depenses (date_depense);

-- Retours des commandes en ligne, datés : le chiffre d'affaires d'une période en déduit le montant
-- à la date du retour (revendable ou non). Alimenté par un déclencheur sur commande_lignes.quantite_retournee,
-- sans modifier retourner_commande. Les retours antérieurs à cette migration restent lisibles dans
-- commande_historique (aucune reprise de données).
create table public.commande_retours (
  id uuid primary key default gen_random_uuid(),
  commande_id uuid not null references public.commandes (id),
  commande_ligne_id uuid not null references public.commande_lignes (id),
  quantite integer not null check (quantite > 0),
  montant_fcfa integer not null check (montant_fcfa >= 0),
  auteur_id uuid references auth.users (id),
  created_at timestamptz not null default now()
);
create index commande_retours_commande_idx on public.commande_retours (commande_id);
create index commande_retours_date_idx on public.commande_retours (created_at);

-- ---------------------------------------------------------------------------
-- Sécurité : RLS, aucune écriture directe (RPC uniquement), aucune suppression.
-- ---------------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array[
    'ventes', 'vente_lignes', 'vente_lignes_couts', 'vente_retours', 'vente_retour_lignes', 'paiements', 'depenses',
    'commande_retours'
  ] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
    execute format('create trigger %I before delete on public.%I for each row execute function private.interdire_modification()',
      t || '_sans_suppression', t);
  end loop;
  foreach t in array array['ventes', 'paiements', 'depenses'] loop
    execute format('create trigger %I after insert or update on public.%I for each row execute function private.journaliser()',
      t || '_audit', t);
  end loop;
end;
$$;
revoke all on sequence public.ventes_reference_seq from anon, authenticated;

create policy ventes_lecture on public.ventes for select to authenticated
  using ((select private.peut('ventes.voir')));
create policy vente_lignes_lecture on public.vente_lignes for select to authenticated
  using ((select private.peut('ventes.voir')));
create policy vente_retours_lecture on public.vente_retours for select to authenticated
  using ((select private.peut('ventes.voir')));
create policy vente_retour_lignes_lecture on public.vente_retour_lignes for select to authenticated
  using ((select private.peut('ventes.voir')));
create policy vente_lignes_couts_lecture on public.vente_lignes_couts for select to authenticated
  using ((select private.peut('couts.voir')));
-- Paiements : la logistique (paiements.enregistrer sans ventes.voir) ne voit que ceux des commandes en ligne.
create policy paiements_lecture on public.paiements for select to authenticated
  using ((select private.peut('ventes.voir')) or (commande_id is not null and (select private.peut('paiements.enregistrer'))));
create policy depenses_lecture on public.depenses for select to authenticated
  using ((select private.peut('finances.voir')));
create policy commande_retours_lecture on public.commande_retours for select to authenticated
  using ((select private.peut('ventes.voir')));

create trigger ventes_updated_at before update on public.ventes
  for each row execute function private.set_updated_at();
create trigger depenses_updated_at before update on public.depenses
  for each row execute function private.set_updated_at();
create trigger vente_lignes_couts_immuable before update on public.vente_lignes_couts
  for each row execute function private.interdire_modification();
create trigger vente_retours_immuable before update on public.vente_retours
  for each row execute function private.interdire_modification();
create trigger vente_retour_lignes_immuable before update on public.vente_retour_lignes
  for each row execute function private.interdire_modification();
create trigger commande_retours_immuable before update on public.commande_retours
  for each row execute function private.interdire_modification();

create or replace function private.tracer_retour_commande()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.quantite_retournee > old.quantite_retournee then
    insert into public.commande_retours (commande_id, commande_ligne_id, quantite, montant_fcfa, auteur_id)
    values (new.commande_id, new.id, new.quantite_retournee - old.quantite_retournee,
            (new.quantite_retournee - old.quantite_retournee) * new.prix_unitaire_snapshot_fcfa, (select auth.uid()));
  end if;
  return new;
end;
$$;
create trigger commande_lignes_tracer_retour after update of quantite_retournee on public.commande_lignes
  for each row execute function private.tracer_retour_commande();

-- Un paiement ou une dépense validés ne changent plus, sauf leur passage à « annulé(e) ».
create or replace function private.controler_annulation_seule()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_ancien jsonb := to_jsonb(old) - array['statut', 'annule_at', 'annulee_at', 'annule_par', 'annulee_par', 'motif_annulation', 'cle_annulation', 'updated_at'];
  v_nouveau jsonb := to_jsonb(new) - array['statut', 'annule_at', 'annulee_at', 'annule_par', 'annulee_par', 'motif_annulation', 'cle_annulation', 'updated_at'];
begin
  if v_ancien is distinct from v_nouveau or old.statut not in ('valide', 'validee') or new.statut not in ('annule', 'annulee') then
    raise exception 'HISTORIQUE_IMMUABLE: % sur % est interdit', tg_op, tg_table_name using errcode = 'P0001';
  end if;
  return new;
end;
$$;
create trigger paiements_annulation_seule before update on public.paiements
  for each row execute function private.controler_annulation_seule();
create trigger depenses_annulation_seule before update on public.depenses
  for each row execute function private.controler_annulation_seule();

-- ---------------------------------------------------------------------------
-- Coûts figés à chaque mouvement de stock (déclencheur, aucune RPC existante réécrite) :
--   sortie   → coût moyen courant enregistré ; vente en ligne (expédition) ou comptoir → coût figé sur la ligne
--   retour   → le produit revient au coût auquel il était sorti, et ce coût rejoint le coût moyen
-- ---------------------------------------------------------------------------
create or replace function private.figer_cout_mouvement()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_cout integer;
  v_estime boolean;
begin
  if new.delta_physique < 0 then
    v_cout := private.cout_actuel(new.variante_id);
    if v_cout is null then
      return null;
    end if;
    -- Provisoire si la sortie a puisé dans des unités reçues sans coût (mouvements_sans_cout, rempli juste avant
    -- par mouvements_stock_couche_sans_cout) ou si le coût moyen est lui-même estimé.
    v_estime := exists (select 1 from public.mouvements_sans_cout where mouvement_id = new.id)
             or coalesce((select estime from public.couts_variantes where variante_id = new.variante_id), false);
    insert into public.mouvements_couts (mouvement_id, cout_unitaire_fcfa) values (new.id, v_cout);
    if new.type = 'vente' and new.reference_type = 'commande' then
      insert into public.commande_lignes_couts (ligne_id, cout_unitaire_fige_fcfa, estime)
      select l.id, v_cout, v_estime from public.commande_lignes l
      where l.commande_id = new.reference_id and l.variante_id = new.variante_id
      on conflict do nothing;
    elsif new.type = 'vente_comptoir' and new.reference_type = 'vente' then
      insert into public.vente_lignes_couts (ligne_id, cout_unitaire_fige_fcfa, estime)
      select l.id, v_cout, v_estime from public.vente_lignes l
      where l.vente_id = new.reference_id and l.variante_id = new.variante_id
      on conflict do nothing;
    end if;
  elsif new.type = 'retour' then
    if new.reference_type = 'vente' then
      select c.cout_unitaire_fige_fcfa into v_cout
      from public.vente_lignes l join public.vente_lignes_couts c on c.ligne_id = l.id
      where l.vente_id = new.reference_id and l.variante_id = new.variante_id;
    elsif new.reference_type = 'commande' then
      select c.cout_unitaire_fige_fcfa into v_cout
      from public.commande_lignes l join public.commande_lignes_couts c on c.ligne_id = l.id
      where l.commande_id = new.reference_id and l.variante_id = new.variante_id
      limit 1;
    end if;
    if v_cout is not null then
      insert into public.mouvements_couts (mouvement_id, cout_unitaire_fcfa) values (new.id, v_cout);
      perform private.integrer_cout(
        new.variante_id, new.physique_avant, new.delta_physique, v_cout, 'retour', new.reference_id
      );
    end if;
  end if;
  return null;
end;
$$;
create trigger mouvements_stock_figer_cout after insert on public.mouvements_stock
  for each row execute function private.figer_cout_mouvement();

-- ---------------------------------------------------------------------------
-- Outils internes
-- ---------------------------------------------------------------------------
create or replace function private.generer_reference_vente()
returns text
language sql
volatile
security definer
set search_path = ''
as $$
  select 'GD-V-' || to_char(now() at time zone private.fuseau_salon(), 'YYMM') || '-'
         || lpad(nextval('public.ventes_reference_seq')::text, 4, '0');
$$;

-- Contrôle commun d'un mode de paiement et de sa référence.
create or replace function private.controler_mode_paiement(p_mode text, p_reference text)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
declare m public.modes_paiement;
begin
  select * into m from public.modes_paiement where code = p_mode;
  if not found or not m.actif then
    raise exception 'VALIDATION: mode_paiement' using errcode = '22023';
  end if;
  if m.exige_reference and length(trim(coalesce(p_reference, ''))) = 0 then
    raise exception 'VALIDATION: reference_paiement' using errcode = '22023';
  end if;
  if length(coalesce(p_reference, '')) > 80 then
    raise exception 'VALIDATION: reference_paiement' using errcode = '22023';
  end if;
end;
$$;

-- Instant fourni par l'appareil (vente saisie hors ligne) : borné à 30 jours en arrière, 10 min en avant.
create or replace function private.instant_appareil(p_valeur text)
returns timestamptz
language plpgsql
stable
set search_path = ''
as $$
declare v timestamptz;
begin
  if p_valeur is null or p_valeur = '' then
    return now();
  end if;
  begin
    v := p_valeur::timestamptz;
  exception when others then
    raise exception 'VALIDATION: date' using errcode = '22023';
  end;
  if v < now() - interval '30 days' or v > now() + interval '10 minutes' then
    raise exception 'VALIDATION: date (heure du téléphone à vérifier)' using errcode = '22023';
  end if;
  return v;
end;
$$;

-- Recalcul du statut de paiement d'une vente à partir des paiements valides.
create or replace function private.recalculer_paiement_vente(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.ventes;
  v_net integer;
  v_remb boolean;
  v_du integer;
begin
  select * into v from public.ventes where id = p_id;
  select coalesce(sum(case sens when 'encaissement' then montant_fcfa else -montant_fcfa end), 0)::integer,
         coalesce(bool_or(sens = 'remboursement'), false)
  into v_net, v_remb
  from public.paiements where vente_id = p_id and statut = 'valide';
  v_du := case when v.statut = 'annulee' then 0 else v.total_fcfa - v.montant_retourne_fcfa end;
  if v_net < 0 then
    raise exception 'TRANSITION_IMPOSSIBLE: les remboursements dépasseraient l''argent reçu' using errcode = 'P0001';
  end if;
  if v_net > v_du then
    raise exception 'TRANSITION_IMPOSSIBLE: l''argent reçu dépasserait le montant dû (%)', private.fcfa(v_du)
      using errcode = 'P0001';
  end if;
  update public.ventes
  set encaisse_fcfa = v_net,
      statut_paiement = case
        when v_net = 0 then case when v_remb then 'rembourse' else 'non_paye' end
        when v_net >= v_du then 'paye'
        else 'partiel'
      end
  where id = p_id;
end;
$$;

-- Recalcul pour une commande en ligne : met aussi à jour les colonnes historiques
-- (montant_encaisse_fcfa, mode_paiement, reference_paiement, paye_at, encaisse_par) lues par l'existant.
create or replace function private.recalculer_paiement_commande(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  o public.commandes;
  v_net integer;
  v_remb boolean;
  v_du integer;
  d public.paiements;
  v_statut text;
begin
  select * into o from public.commandes where id = p_id;
  select coalesce(sum(case sens when 'encaissement' then montant_fcfa else -montant_fcfa end), 0)::integer,
         coalesce(bool_or(sens = 'remboursement'), false)
  into v_net, v_remb
  from public.paiements where commande_id = p_id and statut = 'valide';
  v_du := case when o.statut = 'annulee' then 0 else o.total_fcfa - coalesce((
    select sum(quantite_retournee * prix_unitaire_snapshot_fcfa) from public.commande_lignes where commande_id = p_id
  ), 0)::integer end;
  if v_net < 0 then
    raise exception 'TRANSITION_IMPOSSIBLE: les remboursements dépasseraient l''argent reçu' using errcode = 'P0001';
  end if;
  if v_net > v_du then
    raise exception 'TRANSITION_IMPOSSIBLE: l''argent reçu dépasserait le montant dû (%)', private.fcfa(v_du)
      using errcode = 'P0001';
  end if;
  v_statut := case
    when v_net = 0 then case when v_remb then 'rembourse' else 'non_paye' end
    when v_net >= v_du then 'paye'
    else 'partiel'
  end;
  select * into d from public.paiements
  where commande_id = p_id and statut = 'valide' and sens = 'encaissement'
  order by recu_at desc, created_at desc limit 1;

  if v_statut = 'non_paye' then
    update public.commandes
    set statut_paiement = 'non_paye', mode_paiement = null, montant_encaisse_fcfa = null,
        reference_paiement = null, paye_at = null, encaisse_par = null
    where id = p_id;
  else
    update public.commandes
    set statut_paiement = v_statut,
        mode_paiement = coalesce(d.mode, o.mode_paiement, 'especes'),
        montant_encaisse_fcfa = v_net,
        reference_paiement = coalesce(d.reference, o.reference_paiement),
        paye_at = coalesce(d.recu_at, o.paye_at, now()),
        encaisse_par = coalesce(d.auteur_id, o.encaisse_par)
    where id = p_id;
  end if;
end;
$$;

create or replace function private.liste_paiements(p_vente_id uuid, p_commande_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', p.id, 'sens', p.sens, 'montant_fcfa', p.montant_fcfa, 'mode', p.mode, 'mode_libelle', m.libelle,
    'reference', p.reference, 'recu_at', p.recu_at, 'statut', p.statut, 'motif_annulation', p.motif_annulation
  ) order by p.recu_at, p.created_at), '[]'::jsonb)
  from public.paiements p join public.modes_paiement m on m.code = p.mode
  where (p_vente_id is not null and p.vente_id = p_vente_id)
     or (p_commande_id is not null and p.commande_id = p_commande_id);
$$;

-- Résumé d'une vente, sans aucun coût d'achat.
create or replace function private.resume_vente(p_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'id', v.id, 'reference', v.reference, 'canal', v.canal, 'statut', v.statut,
    'cliente', case when c.id is not null then jsonb_build_object('id', c.id, 'nom', c.nom, 'telephone', c.telephone) end,
    'nom_client_libre', v.nom_client_libre,
    'date_vente', v.date_vente,
    'sous_total_fcfa', v.sous_total_fcfa, 'remise_fcfa', v.remise_fcfa, 'total_fcfa', v.total_fcfa,
    'montant_retourne_fcfa', v.montant_retourne_fcfa,
    'du_fcfa', case when v.statut = 'annulee' then 0 else v.total_fcfa - v.montant_retourne_fcfa end,
    'encaisse_fcfa', v.encaisse_fcfa,
    'reste_fcfa', case when v.statut = 'annulee' then 0 else v.total_fcfa - v.montant_retourne_fcfa end - v.encaisse_fcfa,
    'statut_paiement', v.statut_paiement,
    'note', v.note, 'motif_annulation', v.motif_annulation, 'annulee_at', v.annulee_at,
    'lignes', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'id', l.id, 'position', l.position, 'type', l.type, 'variante_id', l.variante_id, 'service_id', l.service_id,
        'nom', l.nom_snapshot, 'prix_catalogue_fcfa', l.prix_catalogue_fcfa, 'prix_unitaire_fcfa', l.prix_unitaire_fcfa,
        'quantite', l.quantite, 'total_ligne_fcfa', l.total_ligne_fcfa, 'remise_repartie_fcfa', l.remise_repartie_fcfa,
        'net_fcfa', l.total_ligne_fcfa - l.remise_repartie_fcfa, 'quantite_retournee', l.quantite_retournee
      ) order by l.position), '[]'::jsonb)
      from public.vente_lignes l where l.vente_id = v.id
    ),
    'paiements', private.liste_paiements(v.id, null)
  )
  from public.ventes v
  left join public.clientes c on c.id = v.cliente_id
  where v.id = p_id;
$$;

-- Contrôle commun « annulation / retour » : libre le jour même, ensuite réservé à la propriétaire.
create or replace function private.controler_correction_vente(v public.ventes)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if private.peut('ventes.annuler_tardive') then
    return;
  end if;
  if not private.peut('ventes.enregistrer') then
    raise exception 'ACCES_REFUSE' using errcode = '42501';
  end if;
  if (v.date_vente at time zone private.fuseau_salon())::date
     <> (now() at time zone private.fuseau_salon())::date then
    raise exception 'ACCES_REFUSE: après le jour de la vente, seule la propriétaire peut la corriger'
      using errcode = '42501';
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- enregistrer_vente(p jsonb) — transactionnelle et idempotente.
-- {
--   cle_idempotence (8–100, UUID de l'appareil), date_vente?, canal? ('comptoir'),
--   cliente_id? | nouvelle_cliente? {nom, telephone} | nom_client?,
--   lignes: [{variante_id | service_id, quantite, prix_unitaire_fcfa?}],
--   remise_fcfa?, note?, appareil?,
--   paiements?: [{mode, montant_fcfa, reference?}]
-- }
-- ---------------------------------------------------------------------------
create or replace function public.enregistrer_vente(p_vente jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_cle text := p_vente ->> 'cle_idempotence';
  v_id uuid;
  v_date timestamptz;
  v_canal text := coalesce(nullif(p_vente ->> 'canal', ''), 'comptoir');
  v_cliente uuid;
  v_nom_libre text := nullif(trim(coalesce(p_vente ->> 'nom_client', '')), '');
  v_nc jsonb := p_vente -> 'nouvelle_cliente';
  v_tel text;
  v_remise integer;
  v_lignes jsonb := '[]'::jsonb;
  x record;
  v_var record;
  v_srv record;
  v_q integer;
  v_prix integer;
  v_catalogue integer;
  v_sous_total bigint := 0;
  v_total_catalogue bigint := 0;
  v_total integer;
  v_plafond integer;
  v_payes bigint := 0;
  v_dispo integer;
  l record;
  pmt record;
begin
  if not private.peut('ventes.enregistrer') then
    raise exception 'ACCES_REFUSE' using errcode = '42501';
  end if;
  if v_cle is null or length(v_cle) not between 8 and 100 then
    raise exception 'VALIDATION: identifiant de vente' using errcode = '22023';
  end if;
  -- Idempotence : la même vente rejouée (double clic, synchronisation reprise) n'est jamais comptée deux fois.
  select id into v_id from public.ventes where cle_idempotence = v_cle;
  if found then
    return private.resume_vente(v_id);
  end if;

  if v_canal not in ('comptoir', 'salon') then
    raise exception 'VALIDATION: canal' using errcode = '22023';
  end if;
  v_date := private.instant_appareil(p_vente ->> 'date_vente');
  if v_nom_libre is not null and length(v_nom_libre) > 120 then
    raise exception 'VALIDATION: nom_client' using errcode = '22023';
  end if;
  if length(coalesce(p_vente ->> 'note', '')) > 500 or length(coalesce(p_vente ->> 'appareil', '')) > 80 then
    raise exception 'VALIDATION: note' using errcode = '22023';
  end if;
  begin
    v_remise := coalesce(nullif(p_vente ->> 'remise_fcfa', '')::integer, 0);
    v_cliente := nullif(p_vente ->> 'cliente_id', '')::uuid;
  exception when invalid_text_representation or numeric_value_out_of_range then
    raise exception 'VALIDATION: vente' using errcode = '22023';
  end;
  if v_remise < 0 then
    raise exception 'VALIDATION: remise' using errcode = '22023';
  end if;

  -- Cliente : facultative (cliente de passage), existante, ou créée à la volée.
  if v_cliente is not null then
    if not exists (select 1 from public.clientes where id = v_cliente and fusionnee_dans is null) then
      raise exception 'CLIENTE_INTROUVABLE' using errcode = 'P0002';
    end if;
  elsif jsonb_typeof(v_nc) = 'object' then
    if not private.peut('clientes.creer') then
      raise exception 'ACCES_REFUSE' using errcode = '42501';
    end if;
    v_tel := trim(coalesce(v_nc ->> 'telephone', ''));
    if length(trim(coalesce(v_nc ->> 'nom', ''))) not between 1 and 120 or v_tel !~ '^\+[1-9][0-9]{7,14}$' then
      raise exception 'VALIDATION: cliente' using errcode = '22023';
    end if;
    select id into v_cliente from public.clientes where telephone = v_tel and fusionnee_dans is null;
    if not found then
      insert into public.clientes (nom, telephone) values (trim(v_nc ->> 'nom'), v_tel) returning id into v_cliente;
    end if;
  end if;

  -- Lignes : validation, prix serveur (promotions comprises), doublons refusés.
  if jsonb_typeof(p_vente -> 'lignes') is distinct from 'array'
     or jsonb_array_length(p_vente -> 'lignes') not between 1 and 50 then
    raise exception 'VALIDATION: lignes' using errcode = '22023';
  end if;
  for x in
    select e as ligne from jsonb_array_elements(p_vente -> 'lignes') e
    order by coalesce(e ->> 'variante_id', e ->> 'service_id')
  loop
    begin
      v_q := (x.ligne ->> 'quantite')::integer;
      v_prix := nullif(x.ligne ->> 'prix_unitaire_fcfa', '')::integer;
      if nullif(x.ligne ->> 'variante_id', '') is not null then
        select va.id, va.actif, p.archive_at, private.nom_variante(va.id) as nom, private.prix_effectif(va.id) as prix
        into v_var
        from public.variantes va join public.produits p on p.id = va.produit_id
        where va.id = (x.ligne ->> 'variante_id')::uuid;
        if not found then
          raise exception 'VARIANTE_INCONNUE' using errcode = 'P0002';
        end if;
        if not v_var.actif or v_var.archive_at is not null then
          raise exception 'PRODUIT_INDISPONIBLE: %', v_var.nom using errcode = 'P0002';
        end if;
        if v_lignes @> jsonb_build_array(jsonb_build_object('variante_id', v_var.id)) then
          raise exception 'VALIDATION: article en double' using errcode = '22023';
        end if;
        v_catalogue := v_var.prix;
        v_lignes := v_lignes || jsonb_build_array(jsonb_build_object(
          'type', 'produit', 'variante_id', v_var.id, 'nom', v_var.nom, 'quantite', v_q,
          'prix_catalogue', v_catalogue, 'prix', coalesce(v_prix, v_catalogue)));
      elsif nullif(x.ligne ->> 'service_id', '') is not null then
        select s.id, s.nom, s.prix_fcfa, s.archive_at into v_srv
        from public.services s where s.id = (x.ligne ->> 'service_id')::uuid;
        if not found or v_srv.archive_at is not null then
          raise exception 'SERVICE_INDISPONIBLE' using errcode = 'P0002';
        end if;
        if v_lignes @> jsonb_build_array(jsonb_build_object('service_id', v_srv.id)) then
          raise exception 'VALIDATION: prestation en double' using errcode = '22023';
        end if;
        v_catalogue := v_srv.prix_fcfa;
        v_lignes := v_lignes || jsonb_build_array(jsonb_build_object(
          'type', 'prestation', 'service_id', v_srv.id, 'nom', v_srv.nom, 'quantite', v_q,
          'prix_catalogue', v_catalogue, 'prix', coalesce(v_prix, v_catalogue)));
      else
        raise exception 'VALIDATION: ligne sans article' using errcode = '22023';
      end if;
    exception when invalid_text_representation or numeric_value_out_of_range then
      raise exception 'VALIDATION: ligne' using errcode = '22023';
    end;
    if v_q is null or v_q not between 1 and 10000 then
      raise exception 'VALIDATION: quantite' using errcode = '22023';
    end if;
    if coalesce(v_prix, v_catalogue) not between 0 and 100000000 then
      raise exception 'VALIDATION: prix' using errcode = '22023';
    end if;
    v_sous_total := v_sous_total + v_q::bigint * coalesce(v_prix, v_catalogue);
    v_total_catalogue := v_total_catalogue + v_q::bigint * v_catalogue;
  end loop;

  if v_sous_total > 1000000000 then
    raise exception 'VALIDATION: montant trop élevé' using errcode = '22023';
  end if;
  if v_remise > v_sous_total then
    raise exception 'VALIDATION: remise supérieure au montant' using errcode = '22023';
  end if;
  v_total := (v_sous_total - v_remise)::integer;

  -- Plafond de remise (prix baissé ou remise globale), par rapport aux prix du catalogue.
  v_plafond := private.parametre_entier('remise_max_pourcent', 20);
  if v_total_catalogue > 0 and (v_total_catalogue - v_total) * 100 > v_plafond::bigint * v_total_catalogue
     and not private.peut('ventes.remise_libre') then
    raise exception 'VALIDATION: remise au-delà de % %% (autorisation de la propriétaire requise)', v_plafond
      using errcode = '22023';
  end if;

  -- Paiements reçus au moment de la vente.
  if p_vente -> 'paiements' is not null and jsonb_typeof(p_vente -> 'paiements') <> 'null' then
    if jsonb_typeof(p_vente -> 'paiements') <> 'array' or jsonb_array_length(p_vente -> 'paiements') > 5 then
      raise exception 'VALIDATION: paiements' using errcode = '22023';
    end if;
    for pmt in select e from jsonb_array_elements(p_vente -> 'paiements') e loop
      begin
        if (pmt.e ->> 'montant_fcfa')::integer is null or (pmt.e ->> 'montant_fcfa')::integer <= 0 then
          raise exception 'VALIDATION: montant du paiement' using errcode = '22023';
        end if;
        v_payes := v_payes + (pmt.e ->> 'montant_fcfa')::integer;
      exception when invalid_text_representation or numeric_value_out_of_range then
        raise exception 'VALIDATION: montant du paiement' using errcode = '22023';
      end;
      perform private.controler_mode_paiement(pmt.e ->> 'mode', pmt.e ->> 'reference');
    end loop;
  end if;
  if v_payes > v_total then
    raise exception 'VALIDATION: paiement supérieur au total (%)', private.fcfa(v_total) using errcode = '22023';
  end if;
  -- Une vente non soldée doit dire qui doit l'argent.
  if v_payes < v_total and v_cliente is null and v_nom_libre is null then
    raise exception 'VALIDATION: nom de la cliente requis pour une vente non soldée' using errcode = '22023';
  end if;

  insert into public.ventes (
    reference, canal, cliente_id, nom_client_libre, sous_total_fcfa, remise_fcfa, total_fcfa,
    date_vente, auteur_id, appareil, note, cle_idempotence
  ) values (
    private.generer_reference_vente(), v_canal, v_cliente, v_nom_libre, v_sous_total::integer, v_remise, v_total,
    v_date, (select auth.uid()), nullif(trim(coalesce(p_vente ->> 'appareil', '')), ''),
    nullif(trim(coalesce(p_vente ->> 'note', '')), ''), v_cle
  ) returning id into v_id;

  -- Lignes avec répartition exacte de la remise globale (plus grand reste).
  insert into public.vente_lignes (
    vente_id, position, type, variante_id, service_id, nom_snapshot, prix_catalogue_fcfa,
    prix_unitaire_fcfa, quantite, total_ligne_fcfa, remise_repartie_fcfa
  )
  with l as (
    select row_number() over () as n, e
    from jsonb_array_elements(v_lignes) e
  ),
  t as (
    select n, e, (e ->> 'prix')::bigint * (e ->> 'quantite')::bigint as total from l
  ),
  b as (
    select n, e, total,
      case when v_sous_total > 0 then v_remise::numeric * total / v_sous_total else 0 end as exact
    from t
  ),
  f as (select n, e, total, floor(exact)::bigint as base, exact - floor(exact) as reste from b),
  r as (
    select n, e, total, base + case
      when row_number() over (order by reste desc, n) <= v_remise - sum(base) over () then 1 else 0
    end as part
    from f
  )
  select v_id, n, e ->> 'type', nullif(e ->> 'variante_id', '')::uuid, nullif(e ->> 'service_id', '')::uuid,
         e ->> 'nom', (e ->> 'prix_catalogue')::integer, (e ->> 'prix')::integer, (e ->> 'quantite')::integer,
         total::integer, part::integer
  from r;

  -- Sorties de stock (réserve des commandes en ligne intouchable : refus si quantité > disponible).
  for l in
    select position, variante_id, quantite, nom_snapshot from public.vente_lignes
    where vente_id = v_id and type = 'produit' order by variante_id
  loop
    begin
      perform private.appliquer_mouvement_stock(
        l.variante_id, 'vente_comptoir', -l.quantite, 0, 'vente', v_id, null, v_cle || ':' || l.position
      );
    exception when sqlstate 'P0001' then
      if sqlerrm like 'STOCK_INSUFFISANT%' then
        select coalesce(sum(disponible), 0) into v_dispo from public.stocks where variante_id = l.variante_id;
        raise exception 'STOCK_INSUFFISANT: % : % demandé(s), % disponible(s)', l.nom_snapshot, l.quantite, v_dispo
          using errcode = 'P0001';
      end if;
      raise;
    end;
  end loop;

  -- Paiements.
  if v_payes > 0 then
    for pmt in select e, row_number() over () as k from jsonb_array_elements(p_vente -> 'paiements') e loop
      insert into public.paiements (vente_id, sens, montant_fcfa, mode, reference, recu_at, auteur_id, cle_idempotence)
      values (v_id, 'encaissement', (pmt.e ->> 'montant_fcfa')::integer, pmt.e ->> 'mode',
              nullif(trim(coalesce(pmt.e ->> 'reference', '')), ''), v_date, (select auth.uid()), v_cle || ':p' || pmt.k);
    end loop;
  end if;
  perform private.recalculer_paiement_vente(v_id);
  return private.resume_vente(v_id);
end;
$$;

-- ---------------------------------------------------------------------------
-- annuler_vente : tout revient en stock ; l'argent reçu est remboursé (mode exigé).
-- ---------------------------------------------------------------------------
create or replace function public.annuler_vente(
  p_id uuid, p_motif text, p_cle_idempotence text, p_mode_remboursement text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.ventes;
  v_retour uuid;
  v_deja record;
  l record;
begin
  if not private.peut('ventes.enregistrer') and not private.peut('ventes.annuler_tardive') then
    raise exception 'ACCES_REFUSE' using errcode = '42501';
  end if;
  if p_cle_idempotence is null or length(p_cle_idempotence) not between 8 and 100 then
    raise exception 'VALIDATION: identifiant' using errcode = '22023';
  end if;
  select vente_id, type into v_deja from public.vente_retours where cle_idempotence = p_cle_idempotence;
  if found then
    if v_deja.vente_id is distinct from p_id or v_deja.type <> 'annulation' then
      raise exception 'CONFLIT_IDEMPOTENCE: identifiant déjà utilisé pour une autre opération' using errcode = '23505';
    end if;
    return private.resume_vente(p_id);
  end if;
  if length(trim(coalesce(p_motif, ''))) < 3 then
    raise exception 'VALIDATION: motif' using errcode = '22023';
  end if;
  select * into v from public.ventes where id = p_id for update;
  if not found then
    raise exception 'VENTE_INTROUVABLE' using errcode = 'P0002';
  end if;
  perform private.controler_correction_vente(v);
  if v.statut = 'annulee' then
    raise exception 'TRANSITION_IMPOSSIBLE: vente déjà annulée' using errcode = 'P0001';
  end if;
  if v.encaisse_fcfa > 0 then
    if p_mode_remboursement is null then
      raise exception 'VALIDATION: mode de remboursement requis (% reçus)', private.fcfa(v.encaisse_fcfa)
        using errcode = '22023';
    end if;
    perform private.controler_mode_paiement(p_mode_remboursement, 'annulation');
  end if;

  insert into public.vente_retours (vente_id, type, motif, montant_fcfa, rembourse_fcfa, cle_idempotence, auteur_id)
  values (p_id, 'annulation', trim(p_motif), v.total_fcfa - v.montant_retourne_fcfa, v.encaisse_fcfa,
          p_cle_idempotence, (select auth.uid()))
  returning id into v_retour;

  for l in
    select id, position, type, variante_id, quantite - quantite_retournee as reste,
      round((total_ligne_fcfa - remise_repartie_fcfa)::numeric * quantite / quantite)::integer
      - round((total_ligne_fcfa - remise_repartie_fcfa)::numeric * quantite_retournee / quantite)::integer as valeur
    from public.vente_lignes
    where vente_id = p_id and quantite > quantite_retournee
    order by variante_id nulls last, position
  loop
    insert into public.vente_retour_lignes (retour_id, vente_ligne_id, quantite, valeur_fcfa, remis_en_stock)
    values (v_retour, l.id, l.reste, l.valeur, l.type = 'produit');
    if l.type = 'produit' then
      perform private.appliquer_mouvement_stock(
        l.variante_id, 'retour', l.reste, 0, 'vente', p_id, 'Annulation : ' || trim(p_motif),
        p_cle_idempotence || ':' || l.position
      );
    end if;
  end loop;

  if v.encaisse_fcfa > 0 then
    insert into public.paiements (vente_id, sens, montant_fcfa, mode, recu_at, auteur_id, cle_idempotence)
    values (p_id, 'remboursement', v.encaisse_fcfa, p_mode_remboursement, now(), (select auth.uid()),
            p_cle_idempotence || ':r');
  end if;
  -- Statut et argent rendu changent ensemble (une vente annulée n'a plus rien d'encaissé).
  update public.ventes
  set statut = 'annulee', annulee_at = now(), annulee_par = (select auth.uid()), motif_annulation = trim(p_motif),
      encaisse_fcfa = 0
  where id = p_id;
  perform private.recalculer_paiement_vente(p_id);
  return private.resume_vente(p_id);
end;
$$;

-- ---------------------------------------------------------------------------
-- retourner_vente : retour partiel ou total, remise en stock au choix, remboursement automatique
-- de ce qui a été payé au-delà du nouveau montant dû.
-- { vente_id, motif, cle_idempotence, mode_remboursement?, lignes: [{ligne_id, quantite, remis_en_stock?}] }
-- ---------------------------------------------------------------------------
create or replace function public.retourner_vente(p_retour jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_cle text := p_retour ->> 'cle_idempotence';
  v_motif text := trim(coalesce(p_retour ->> 'motif', ''));
  v_mode text := nullif(p_retour ->> 'mode_remboursement', '');
  v_id uuid;
  v public.ventes;
  v_retour uuid;
  x record;
  l public.vente_lignes;
  v_q integer;
  v_stock boolean;
  v_net integer;
  v_valeur integer;
  v_montant integer := 0;
  v_rembourse integer;
  v_vus uuid[] := '{}';
  v_calc jsonb := '[]'::jsonb;
  v_deja record;
begin
  if v_cle is null or length(v_cle) not between 8 and 100 then
    raise exception 'VALIDATION: identifiant' using errcode = '22023';
  end if;
  begin
    v_id := (p_retour ->> 'vente_id')::uuid;
  exception when invalid_text_representation then
    raise exception 'VALIDATION: vente' using errcode = '22023';
  end;
  if not private.peut('ventes.enregistrer') and not private.peut('ventes.annuler_tardive') then
    raise exception 'ACCES_REFUSE' using errcode = '42501';
  end if;
  select vente_id, type into v_deja from public.vente_retours where cle_idempotence = v_cle;
  if found then
    if v_deja.vente_id is distinct from v_id or v_deja.type <> 'retour' then
      raise exception 'CONFLIT_IDEMPOTENCE: identifiant déjà utilisé pour une autre opération' using errcode = '23505';
    end if;
    return private.resume_vente(v_id);
  end if;
  if length(v_motif) < 3 then
    raise exception 'VALIDATION: motif' using errcode = '22023';
  end if;
  if jsonb_typeof(p_retour -> 'lignes') is distinct from 'array' or jsonb_array_length(p_retour -> 'lignes') = 0 then
    raise exception 'VALIDATION: lignes' using errcode = '22023';
  end if;
  select * into v from public.ventes where id = v_id for update;
  if not found then
    raise exception 'VENTE_INTROUVABLE' using errcode = 'P0002';
  end if;
  perform private.controler_correction_vente(v);
  if v.statut <> 'validee' then
    raise exception 'TRANSITION_IMPOSSIBLE: vente annulée' using errcode = 'P0001';
  end if;

  -- 1. Contrôle et calcul de chaque ligne, sans rien écrire.
  for x in select e from jsonb_array_elements(p_retour -> 'lignes') e loop
    begin
      l := null;
      select * into l from public.vente_lignes where id = (x.e ->> 'ligne_id')::uuid and vente_id = v_id for update;
      v_q := (x.e ->> 'quantite')::integer;
      v_stock := coalesce((x.e ->> 'remis_en_stock')::boolean, true);
    exception when invalid_text_representation or numeric_value_out_of_range then
      raise exception 'VALIDATION: ligne' using errcode = '22023';
    end;
    if l.id is null then
      raise exception 'VALIDATION: article absent de la vente' using errcode = '22023';
    end if;
    if l.id = any (v_vus) then
      raise exception 'VALIDATION: article en double' using errcode = '22023';
    end if;
    v_vus := v_vus || l.id;
    if v_q is null or v_q <= 0 or v_q > l.quantite - l.quantite_retournee then
      raise exception 'VALIDATION: quantite retournee' using errcode = '22023';
    end if;
    -- Valeur exacte : la somme des retours successifs d'une ligne égale toujours sa valeur nette.
    v_net := l.total_ligne_fcfa - l.remise_repartie_fcfa;
    v_valeur := round(v_net::numeric * (l.quantite_retournee + v_q) / l.quantite)::integer
              - round(v_net::numeric * l.quantite_retournee / l.quantite)::integer;
    v_montant := v_montant + v_valeur;
    v_calc := v_calc || jsonb_build_array(jsonb_build_object(
      'ligne_id', l.id, 'quantite', v_q, 'valeur', v_valeur,
      'stock', l.type = 'produit' and v_stock, 'variante_id', l.variante_id, 'position', l.position));
  end loop;

  -- 2. Remboursement : ce qui a été reçu au-delà du nouveau montant dû.
  v_rembourse := greatest(0, v.encaisse_fcfa - (v.total_fcfa - v.montant_retourne_fcfa - v_montant));
  if v_rembourse > 0 then
    if v_mode is null then
      raise exception 'VALIDATION: mode de remboursement requis (% à rendre)', private.fcfa(v_rembourse)
        using errcode = '22023';
    end if;
    perform private.controler_mode_paiement(v_mode, 'retour');
  end if;

  -- 3. Écritures.
  insert into public.vente_retours (vente_id, type, motif, montant_fcfa, rembourse_fcfa, cle_idempotence, auteur_id)
  values (v_id, 'retour', v_motif, v_montant, v_rembourse, v_cle, (select auth.uid()))
  returning id into v_retour;
  for x in select e from jsonb_array_elements(v_calc) e loop
    update public.vente_lignes set quantite_retournee = quantite_retournee + (x.e ->> 'quantite')::integer
    where id = (x.e ->> 'ligne_id')::uuid;
    insert into public.vente_retour_lignes (retour_id, vente_ligne_id, quantite, valeur_fcfa, remis_en_stock)
    values (v_retour, (x.e ->> 'ligne_id')::uuid, (x.e ->> 'quantite')::integer, (x.e ->> 'valeur')::integer,
            (x.e ->> 'stock')::boolean);
    if (x.e ->> 'stock')::boolean then
      perform private.appliquer_mouvement_stock(
        (x.e ->> 'variante_id')::uuid, 'retour', (x.e ->> 'quantite')::integer, 0, 'vente', v_id,
        'Retour : ' || v_motif, v_cle || ':' || (x.e ->> 'position')
      );
    end if;
  end loop;
  -- Montant retourné et argent rendu changent ensemble (l'encaissé ne dépasse jamais le dû) ;
  -- recalculer_paiement_vente() le confirme ensuite à partir des paiements.
  update public.ventes
  set montant_retourne_fcfa = montant_retourne_fcfa + v_montant, encaisse_fcfa = encaisse_fcfa - v_rembourse
  where id = v_id;
  if v_rembourse > 0 then
    insert into public.paiements (vente_id, sens, montant_fcfa, mode, recu_at, auteur_id, cle_idempotence)
    values (v_id, 'remboursement', v_rembourse, v_mode, now(), (select auth.uid()), v_cle || ':r');
  end if;
  perform private.recalculer_paiement_vente(v_id);
  return private.resume_vente(v_id);
end;
$$;

-- ---------------------------------------------------------------------------
-- ajouter_paiement : encaissement ou remboursement, sur une vente OU une commande en ligne.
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

-- annuler_paiement : erreur de saisie corrigée (owner/admin), jamais d'effacement.
-- Idempotente : la même clé rejouée renvoie le même état ; une autre clé sur un paiement déjà annulé est refusée.
create or replace function public.annuler_paiement(p_id uuid, p_motif text, p_cle_idempotence text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare d public.paiements;
begin
  if not private.peut('paiements.annuler') then
    raise exception 'ACCES_REFUSE' using errcode = '42501';
  end if;
  if p_cle_idempotence is null or length(p_cle_idempotence) not between 8 and 120 then
    raise exception 'VALIDATION: identifiant' using errcode = '22023';
  end if;
  select * into d from public.paiements where cle_annulation = p_cle_idempotence;
  if found and d.id is distinct from p_id then
    raise exception 'CONFLIT_IDEMPOTENCE: identifiant déjà utilisé pour une autre opération' using errcode = '23505';
  end if;
  if not found then
    if length(trim(coalesce(p_motif, ''))) < 3 then
      raise exception 'VALIDATION: motif' using errcode = '22023';
    end if;
    select * into d from public.paiements where id = p_id;
    if not found then
      raise exception 'PAIEMENT_INTROUVABLE' using errcode = 'P0002';
    end if;
    -- Verrou de la vente ou de la commande d'abord (même ordre que les autres RPC), puis du paiement.
    if d.vente_id is not null then
      perform 1 from public.ventes where id = d.vente_id for update;
    else
      perform private.commande_verrouillee(d.commande_id);
    end if;
    select * into d from public.paiements where id = p_id for update;
    if d.statut <> 'valide' then
      raise exception 'TRANSITION_IMPOSSIBLE: paiement déjà annulé' using errcode = 'P0001';
    end if;
    update public.paiements
    set statut = 'annule', annule_at = now(), annule_par = (select auth.uid()), motif_annulation = trim(p_motif),
        cle_annulation = p_cle_idempotence
    where id = p_id;
    -- Le recalcul refuse toute annulation qui laisserait plus d'argent reçu que le montant dû
    -- (ex. annuler le remboursement d'une vente annulée) ou un encaissé négatif.
    if d.vente_id is not null then
      perform private.recalculer_paiement_vente(d.vente_id);
    else
      perform private.recalculer_paiement_commande(d.commande_id);
    end if;
  end if;
  if d.vente_id is not null then
    return private.resume_vente(d.vente_id);
  end if;
  return private.resume_commande(d.commande_id) || jsonb_build_object('paiements', private.liste_paiements(null, d.commande_id));
end;
$$;

-- ---------------------------------------------------------------------------
-- enregistrer_paiement (commandes, existante) : signature, contrôles et comportement inchangés ;
-- elle écrit en plus la ligne correspondante dans paiements. Modes : ceux de modes_paiement.
-- ---------------------------------------------------------------------------
create or replace function public.enregistrer_paiement(
  p_id uuid, p_mode text, p_montant_fcfa integer, p_reference text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.commandes;
  m public.modes_paiement;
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
  select * into m from public.modes_paiement where code = p_mode;
  -- especes et mobile_money restent acceptés (écrans existants), plus tout mode actif.
  if not found or not (m.actif or m.code in ('especes', 'mobile_money'))
     or p_montant_fcfa is null or p_montant_fcfa <= 0 then
    raise exception 'VALIDATION: paiement' using errcode = '22023';
  end if;
  if m.exige_reference and length(trim(coalesce(p_reference, ''))) = 0 then
    raise exception 'VALIDATION: reference_paiement' using errcode = '22023';
  end if;
  insert into public.paiements (commande_id, sens, montant_fcfa, mode, reference, recu_at, auteur_id, cle_idempotence)
  values (p_id, 'encaissement', p_montant_fcfa, p_mode, nullif(trim(p_reference), ''), now(), (select auth.uid()),
          'commande:' || p_id || ':' || gen_random_uuid());
  update public.commandes
  set statut_paiement = 'paye', mode_paiement = p_mode, montant_encaisse_fcfa = p_montant_fcfa,
      reference_paiement = nullif(trim(p_reference), ''), paye_at = now(), encaisse_par = (select auth.uid())
  where id = p_id;
  perform private.journal_commande(p_id, 'paiement', v.statut, v.statut, m.libelle || ' · ' || p_montant_fcfa || ' FCFA');
  return private.resume_commande(p_id);
end;
$$;

-- Reprise des encaissements déjà enregistrés sur les commandes (additive, repérée par origine = 'reprise').
insert into public.paiements (commande_id, sens, montant_fcfa, mode, reference, recu_at, auteur_id, origine, cle_idempotence)
select id, 'encaissement', montant_encaisse_fcfa, mode_paiement, reference_paiement, paye_at, encaisse_par, 'reprise',
       'reprise:' || id
from public.commandes
where statut_paiement in ('paye', 'rembourse') and coalesce(montant_encaisse_fcfa, 0) > 0
on conflict (cle_idempotence) do nothing;

-- ---------------------------------------------------------------------------
-- Dépenses
-- { categorie, montant_fcfa, date_depense?, mode, description?, justificatif_chemin?, cle_idempotence }
-- ---------------------------------------------------------------------------
create or replace function public.enregistrer_depense(p_depense jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_cle text := p_depense ->> 'cle_idempotence';
  v_montant integer;
  v_date date;
  v_auj date := (now() at time zone private.fuseau_salon())::date;
  d public.depenses;
begin
  if not private.peut('depenses.enregistrer') then
    raise exception 'ACCES_REFUSE' using errcode = '42501';
  end if;
  if v_cle is null or length(v_cle) not between 8 and 120 then
    raise exception 'VALIDATION: identifiant' using errcode = '22023';
  end if;
  select * into d from public.depenses where cle_idempotence = v_cle;
  if found then
    return to_jsonb(d);
  end if;
  begin
    v_montant := (p_depense ->> 'montant_fcfa')::integer;
    v_date := coalesce(nullif(p_depense ->> 'date_depense', '')::date, v_auj);
  exception when others then
    raise exception 'VALIDATION: depense' using errcode = '22023';
  end;
  if v_montant is null or v_montant not between 1 and 1000000000 then
    raise exception 'VALIDATION: montant' using errcode = '22023';
  end if;
  if v_date < v_auj - 366 or v_date > v_auj + 1 then
    raise exception 'VALIDATION: date' using errcode = '22023';
  end if;
  if not exists (select 1 from public.categories_depenses where code = p_depense ->> 'categorie' and actif) then
    raise exception 'VALIDATION: categorie' using errcode = '22023';
  end if;
  perform private.controler_mode_paiement(p_depense ->> 'mode', 'depense');
  if length(coalesce(p_depense ->> 'description', '')) > 300 or length(coalesce(p_depense ->> 'justificatif_chemin', '')) > 300 then
    raise exception 'VALIDATION: description' using errcode = '22023';
  end if;
  insert into public.depenses (categorie, montant_fcfa, date_depense, mode, description, justificatif_chemin, auteur_id, cle_idempotence)
  values (p_depense ->> 'categorie', v_montant, v_date, p_depense ->> 'mode',
          nullif(trim(coalesce(p_depense ->> 'description', '')), ''),
          nullif(trim(coalesce(p_depense ->> 'justificatif_chemin', '')), ''), (select auth.uid()), v_cle)
  returning * into d;
  return to_jsonb(d);
end;
$$;

create or replace function public.annuler_depense(p_id uuid, p_motif text, p_cle_idempotence text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare d public.depenses;
begin
  if not private.peut('depenses.enregistrer') then
    raise exception 'ACCES_REFUSE' using errcode = '42501';
  end if;
  if p_cle_idempotence is null or length(p_cle_idempotence) not between 8 and 120 then
    raise exception 'VALIDATION: identifiant' using errcode = '22023';
  end if;
  select * into d from public.depenses where cle_annulation = p_cle_idempotence;
  if found then
    if d.id is distinct from p_id then
      raise exception 'CONFLIT_IDEMPOTENCE: identifiant déjà utilisé pour une autre opération' using errcode = '23505';
    end if;
    return to_jsonb(d);
  end if;
  if length(trim(coalesce(p_motif, ''))) < 3 then
    raise exception 'VALIDATION: motif' using errcode = '22023';
  end if;
  select * into d from public.depenses where id = p_id for update;
  if not found then
    raise exception 'DEPENSE_INTROUVABLE' using errcode = 'P0002';
  end if;
  if d.statut <> 'validee' then
    raise exception 'TRANSITION_IMPOSSIBLE: dépense déjà annulée' using errcode = 'P0001';
  end if;
  update public.depenses
  set statut = 'annulee', annulee_at = now(), annulee_par = (select auth.uid()), motif_annulation = trim(p_motif),
      cle_annulation = p_cle_idempotence
  where id = p_id
  returning * into d;
  return to_jsonb(d);
end;
$$;

-- ---------------------------------------------------------------------------
-- Lecture d'une vente et reçu texte (WhatsApp / impression).
-- ---------------------------------------------------------------------------
create or replace function public.obtenir_vente(p_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare r jsonb;
begin
  if not private.peut('ventes.voir') then
    raise exception 'ACCES_REFUSE' using errcode = '42501';
  end if;
  r := private.resume_vente(p_id);
  if r is null then
    raise exception 'VENTE_INTROUVABLE' using errcode = 'P0002';
  end if;
  return r;
end;
$$;

create or replace function public.recu_vente(p_id uuid)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  r jsonb;
  v_texte text;
begin
  r := public.obtenir_vente(p_id);
  select concat_ws(E'\n',
    'GLORIOUS DESTINY',
    'Reçu ' || (r ->> 'reference'),
    private.date_longue((r ->> 'date_vente')::timestamptz),
    case when r ->> 'statut' = 'annulee' then '*** VENTE ANNULÉE ***' end,
    coalesce('Cliente : ' || coalesce(r -> 'cliente' ->> 'nom', r ->> 'nom_client_libre'), null),
    '',
    (select string_agg('• ' || (l ->> 'nom') || ' × ' || (l ->> 'quantite') || ' : '
                       || private.fcfa((l ->> 'total_ligne_fcfa')::integer)
                       || case when (l ->> 'quantite_retournee')::integer > 0
                          then ' (retourné : ' || (l ->> 'quantite_retournee') || ')' else '' end,
                       E'\n' order by (l ->> 'position')::integer)
     from jsonb_array_elements(r -> 'lignes') l),
    '',
    case when (r ->> 'remise_fcfa')::integer > 0 then 'Remise : −' || private.fcfa((r ->> 'remise_fcfa')::integer) end,
    case when (r ->> 'montant_retourne_fcfa')::integer > 0 then 'Retours : −' || private.fcfa((r ->> 'montant_retourne_fcfa')::integer) end,
    'Total : ' || private.fcfa((r ->> 'du_fcfa')::integer),
    (select string_agg(case p ->> 'sens' when 'encaissement' then 'Payé (' else 'Remboursé (' end
                       || (p ->> 'mode_libelle') || ') : ' || private.fcfa((p ->> 'montant_fcfa')::integer),
                       E'\n' order by p ->> 'recu_at')
     from jsonb_array_elements(r -> 'paiements') p where p ->> 'statut' = 'valide'),
    'Reste à payer : ' || private.fcfa((r ->> 'reste_fcfa')::integer),
    '',
    'Merci pour votre confiance !'
  ) into v_texte;
  return v_texte;
end;
$$;

-- ---------------------------------------------------------------------------
-- Droits d'exécution
-- ---------------------------------------------------------------------------
do $$
declare f text;
begin
  foreach f in array array[
    'public.enregistrer_vente(jsonb)', 'public.annuler_vente(uuid, text, text, text)', 'public.retourner_vente(jsonb)',
    'public.ajouter_paiement(jsonb)', 'public.annuler_paiement(uuid, text, text)',
    'public.enregistrer_paiement(uuid, text, integer, text)',
    'public.enregistrer_depense(jsonb)', 'public.annuler_depense(uuid, text, text)',
    'public.obtenir_vente(uuid)', 'public.recu_vente(uuid)'
  ] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
  foreach f in array array[
    'private.figer_cout_mouvement()', 'private.generer_reference_vente()', 'private.controler_mode_paiement(text, text)',
    'private.instant_appareil(text)', 'private.recalculer_paiement_vente(uuid)', 'private.recalculer_paiement_commande(uuid)',
    'private.liste_paiements(uuid, uuid)', 'private.resume_vente(uuid)', 'private.controler_correction_vente(public.ventes)',
    'private.controler_annulation_seule()', 'private.tracer_retour_commande()'
  ] loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
  end loop;
end;
$$;
