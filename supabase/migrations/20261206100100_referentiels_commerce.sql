-- Phase 1 — Référentiels commerciaux : modes de paiement, catégories de dépenses, plafond de remise,
-- élargissement des contraintes (aucune donnée modifiée : les valeurs existantes restent valides).
-- Retour arrière : supabase/rollback/20261206100100_referentiels_commerce.down.sql

-- ---------------------------------------------------------------------------
-- Modes de paiement configurables.
-- ---------------------------------------------------------------------------
create table public.modes_paiement (
  code text primary key check (code ~ '^[a-z][a-z0-9_]{1,39}$'),
  libelle text not null check (length(trim(libelle)) between 1 and 60),
  exige_reference boolean not null default false,
  actif boolean not null default true,
  ordre smallint not null default 100,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
comment on table public.modes_paiement is
  'Modes de paiement. Jamais supprimés (désactivation). mobile_money : ancien mode générique des commandes, conservé pour l''historique.';

insert into public.modes_paiement (code, libelle, exige_reference, actif, ordre) values
  ('especes', 'Espèces', false, true, 10),
  ('wave', 'Wave', false, true, 20),
  ('orange_money', 'Orange Money', false, true, 30),
  ('mtn_momo', 'MTN MoMo', false, true, 40),
  ('virement', 'Virement bancaire', false, true, 50),
  ('autre', 'Autre', false, true, 90),
  ('mobile_money', 'Mobile Money', true, false, 99)
on conflict (code) do nothing;

-- ---------------------------------------------------------------------------
-- Catégories de dépenses (les achats de marchandises n'en font pas partie :
-- ils passent par les réceptions de stock et deviennent un coût à la vente).
-- ---------------------------------------------------------------------------
create table public.categories_depenses (
  code text primary key check (code ~ '^[a-z][a-z0-9_]{1,39}$'),
  libelle text not null check (length(trim(libelle)) between 1 and 60),
  actif boolean not null default true,
  ordre smallint not null default 100,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

insert into public.categories_depenses (code, libelle, ordre) values
  ('loyer', 'Loyer', 10),
  ('electricite', 'Électricité', 20),
  ('transport', 'Transport', 30),
  ('communication', 'Communication et Internet', 40),
  ('fournitures', 'Fournitures', 50),
  ('entretien', 'Entretien', 60),
  ('salaires', 'Salaires', 70),
  ('autre', 'Autre dépense', 90)
on conflict (code) do nothing;

do $$
declare t text;
begin
  foreach t in array array['modes_paiement', 'categories_depenses'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
    execute format('create policy %I on public.%I for select to authenticated using ((select private.est_staff()))',
      t || '_lecture_staff', t);
    execute format('create trigger %I before update on public.%I for each row execute function private.set_updated_at()',
      t || '_updated_at', t);
    execute format('create trigger %I before delete on public.%I for each row execute function private.interdire_modification()',
      t || '_sans_suppression', t);
    execute format('create trigger %I after insert or update on public.%I for each row execute function private.journaliser()',
      t || '_audit', t);
  end loop;
end;
$$;

-- ---------------------------------------------------------------------------
-- Plafond de remise accordable sans permission spéciale (20 % par défaut).
-- ---------------------------------------------------------------------------
insert into public.parametres (cle, valeur, public) values ('remise_max_pourcent', to_jsonb(20), false)
on conflict (cle) do nothing;

-- ---------------------------------------------------------------------------
-- Commandes : nouveaux modes de paiement et paiement partiel.
-- Le CHECK figé (especes, mobile_money) devient une clé étrangère vers modes_paiement.
-- ---------------------------------------------------------------------------
alter table public.commandes drop constraint commandes_mode_paiement_check;
alter table public.commandes add constraint commandes_mode_paiement_fk
  foreign key (mode_paiement) references public.modes_paiement (code);
alter table public.commandes drop constraint commandes_statut_paiement_check;
alter table public.commandes add constraint commandes_statut_paiement_check
  check (statut_paiement in ('non_paye', 'partiel', 'paye', 'rembourse'));

-- ---------------------------------------------------------------------------
-- Mouvements de stock : sorties typées (jamais mélangées) et référence aux ventes.
--   vente_comptoir   : vente en boutique, ne touche pas la réserve des commandes en ligne
--                      (la contrainte reserve <= physique interdit de vendre une unité réservée)
--   usage_prestation : produit consommé pendant une prestation
--   don, endommage   : sorties motivées
-- ---------------------------------------------------------------------------
alter table public.mouvements_stock drop constraint mouvements_stock_type_check;
alter table public.mouvements_stock add constraint mouvements_stock_type_check check (type in (
  'entree', 'reservation', 'annulation_reservation', 'vente', 'retour', 'perte', 'correction',
  'transfert', 'livraison', 'vente_comptoir', 'usage_prestation', 'don', 'endommage'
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
    when 'vente_comptoir' then delta_physique < 0 and delta_reserve = 0
    when 'usage_prestation' then delta_physique < 0 and delta_reserve = 0
    when 'don' then delta_physique < 0 and delta_reserve = 0
    when 'endommage' then delta_physique < 0 and delta_reserve = 0
  end
);
alter table public.mouvements_stock drop constraint mouvements_stock_reference_type_check;
alter table public.mouvements_stock add constraint mouvements_stock_reference_type_check
  check (reference_type in ('commande', 'reception', 'inventaire', 'manuel', 'vente', 'prestation'));
alter table public.mouvements_stock drop constraint mouvements_motif_obligatoire;
alter table public.mouvements_stock add constraint mouvements_motif_obligatoire check (
  type not in ('perte', 'correction', 'don', 'endommage', 'usage_prestation')
  or length(trim(coalesce(motif, ''))) > 0
);

-- ---------------------------------------------------------------------------
-- Réglage du plafond de remise : la propriétaire seule.
-- ---------------------------------------------------------------------------
create or replace function public.regler_remise_max(p_pourcent integer)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not private.peut('parametres.remise') then
    raise exception 'ACCES_REFUSE' using errcode = '42501';
  end if;
  if p_pourcent is null or p_pourcent not between 0 and 100 then
    raise exception 'VALIDATION: pourcentage' using errcode = '22023';
  end if;
  insert into public.parametres (cle, valeur, public, modifie_par)
  values ('remise_max_pourcent', to_jsonb(p_pourcent), false, (select auth.uid()))
  on conflict (cle) do update set valeur = excluded.valeur, modifie_par = excluded.modifie_par;
  return p_pourcent;
end;
$$;
revoke all on function public.regler_remise_max(integer) from public, anon;
grant execute on function public.regler_remise_max(integer) to authenticated;
