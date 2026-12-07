-- Glorious Destiny — prix de la caisse et ventes en boutique dans les statistiques (avant le lot 2.4).
--
-- 1. public.articles_caisse() : les articles vendables en boutique, au prix que la base facturera.
--    Le prix vient de private.prix_effectif(), la fonction même qu'utilise enregistrer_vente :
--    promotion comprise, y compris pour un produit non publié sur le site.
-- 2. Une seule définition des ventes, pour toutes les statistiques :
--    • private.lignes_vendues : chaque ligne vendue, en ligne (commande confirmée, non annulée,
--      datée de sa confirmation) ou en boutique (vente validée, datée de date_vente), quantités et
--      chiffre d'affaires nets des retours. En boutique, le net d'une ligne tient compte de la remise
--      répartie, avec le même arrondi que retourner_vente (private.net_apres_retours).
--    • private.ventes_reconnues : les mêmes ventes, une ligne par commande ou par vente.
--    Elles alimentent l'accueil (tableau_de_bord) et l'Analyse (analyse_produits).
-- 3. Reste à encaisser : même règle en ligne et en boutique, paiements partiels compris
--    (private.restes_a_encaisser). Badge public meilleures_ventes : ventes des deux canaux.
-- 4. vue_stock et tableau_stock comptent les sorties « vente_comptoir » comme des ventes : leurs retours
--    (mouvements « retour ») étaient déjà déduits, d'où des ventes sous-estimées, voire négatives.
--
-- Rien n'est supprimé ni modifié dans les données ; l'inventaire d'ouverture n'est pas touché.
-- Les fonctions publiques gardent leur nom, leurs paramètres et leurs droits ; la seule clé ajoutée
-- au tableau de bord est « par_canal » ; meilleures_ventes ne renvoie toujours que des identifiants. Retour arrière : supabase/rollback/20261209090000_caisse_prix_statistiques.down.sql.

-- ---------------------------------------------------------------------------
-- 1. Ventes reconnues : une seule définition
-- ---------------------------------------------------------------------------
-- Net d'une ligne après retours. Même calcul que retourner_vente, qui retire à chaque retour
-- round(net × (déjà retourné + q) / quantité) − round(net × déjà retourné / quantité).
create function private.net_apres_retours(p_net integer, p_quantite integer, p_retournee integer)
returns integer
language sql
immutable
set search_path = ''
as $$
  select p_net - round(p_net::numeric * p_retournee / p_quantite)::integer;
$$;
revoke all on function private.net_apres_retours(integer, integer, integer) from public, anon, authenticated;

create view private.lignes_vendues as
select
  'en_ligne'::text as source,
  o.id as document_id,
  o.cliente_id,
  o.ville_id,
  o.confirmee_at as instant,
  cl.variante_id,
  null::uuid as service_id,
  cl.quantite - cl.quantite_retournee as quantite,
  cl.total_ligne_fcfa - cl.quantite_retournee * cl.prix_unitaire_snapshot_fcfa as ca_fcfa
from public.commandes o
join public.commande_lignes cl on cl.commande_id = o.id
where o.confirmee_at is not null and o.statut <> 'annulee'
union all
select
  'boutique'::text,
  v.id,
  v.cliente_id,
  null::smallint,
  v.date_vente,
  l.variante_id,
  l.service_id,
  l.quantite - l.quantite_retournee,
  private.net_apres_retours(l.total_ligne_fcfa - l.remise_repartie_fcfa, l.quantite, l.quantite_retournee)
from public.ventes v
join public.vente_lignes l on l.vente_id = v.id
where v.statut = 'validee';
comment on view private.lignes_vendues is
  'Lignes vendues, en ligne et en boutique, nettes des retours. Source unique des statistiques de ventes.';

create view private.ventes_reconnues as
select source, document_id, cliente_id, ville_id, instant, sum(ca_fcfa)::integer as ca_fcfa
from private.lignes_vendues
group by source, document_id, cliente_id, ville_id, instant;
comment on view private.ventes_reconnues is
  'Une ligne par commande confirmée ou vente en boutique validée : chiffre d''affaires net des retours.';

-- Reste à encaisser : une seule règle pour les deux canaux, celle qui fixe déjà le statut de paiement
-- (private.recalculer_paiement_vente / recalculer_paiement_commande) :
--   dû = total − retours ; reste = dû − encaissé net, jamais négatif ; paiements partiels compris.
-- En ligne : commandes confirmées, expédiées ou livrées (comme avant). En boutique : ventes validées.
create view private.restes_a_encaisser as
select
  'en_ligne'::text as source,
  o.id as document_id,
  d.du as du_fcfa,
  coalesce(o.montant_encaisse_fcfa, 0) as encaisse_fcfa,
  greatest(d.du - coalesce(o.montant_encaisse_fcfa, 0), 0) as reste_fcfa
from public.commandes o
cross join lateral (
  select o.total_fcfa - coalesce((
    select sum(cl.quantite_retournee * cl.prix_unitaire_snapshot_fcfa) from public.commande_lignes cl where cl.commande_id = o.id
  ), 0)::integer as du
) d
where o.statut in ('confirmee', 'expediee', 'livree')
union all
select
  'boutique'::text,
  v.id,
  v.total_fcfa - v.montant_retourne_fcfa,
  v.encaisse_fcfa,
  greatest(v.total_fcfa - v.montant_retourne_fcfa - v.encaisse_fcfa, 0)
from public.ventes v
where v.statut = 'validee';
comment on view private.restes_a_encaisser is
  'Reste dû par commande confirmée et par vente en boutique validée : dû − encaissé net, paiements partiels compris.';

revoke all on private.lignes_vendues, private.ventes_reconnues, private.restes_a_encaisser from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 2. Articles de la caisse, au prix facturé
-- ---------------------------------------------------------------------------
create function public.articles_caisse()
returns table (
  variante_id uuid,
  produit text,
  libelle text,
  sku text,
  categorie text,
  publie boolean,
  prix_base_fcfa integer,
  prix_fcfa integer,
  reduction_pct integer,
  promotion_libelle text,
  promotion_fin timestamptz,
  disponible integer,
  en_inventaire boolean
)
language plpgsql
stable
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_a_compter uuid[];
begin
  if not private.peut('ventes.enregistrer') then
    raise exception 'ACCES_REFUSE' using errcode = '42501';
  end if;
  v_a_compter := public.inventaire_ouverture_a_compter();
  return query
  select
    va.id,
    p.nom::text,
    va.libelle::text,
    va.sku::text,
    c.nom::text,
    p.publie,
    coalesce(va.prix_fcfa, p.prix_fcfa)::integer,
    private.prix_effectif(va.id)::integer,
    case when pa.prix_promo is not null and pa.prix_base > 0
      then round(100.0 * (pa.prix_base - pa.prix_promo) / pa.prix_base)::integer end,
    pa.libelle,
    pa.fin,
    coalesce(s.disponible, 0)::integer,
    va.id = any(v_a_compter)
  from public.variantes va
  join public.produits p on p.id = va.produit_id
  join public.categories c on c.id = p.categorie_id
  left join public.stocks s on s.variante_id = va.id and s.emplacement_id = private.emplacement_principal()
  left join lateral private.promotion_active(va.id) pa on true
  -- Mêmes conditions que enregistrer_vente : publié ou non, mais actif et non archivé.
  where va.actif and p.archive_at is null
  order by p.nom, va.libelle, va.id;
end;
$$;
comment on function public.articles_caisse() is
  'Articles vendables en boutique : prix facturé par enregistrer_vente (private.prix_effectif), promotion, '
  'disponible à l''emplacement principal et article en cours d''inventaire. Permission ventes.enregistrer.';
revoke all on function public.articles_caisse() from public, anon;
grant execute on function public.articles_caisse() to authenticated;

-- ---------------------------------------------------------------------------
-- 3. Stock : ventes en boutique comptées (définitions d'origine, seule la liste des types change)
-- ---------------------------------------------------------------------------
create or replace view public.vue_stock
with (security_invoker = true)
as
select
  v.id as variante_id,
  v.sku,
  v.libelle,
  p.id as produit_id,
  p.nom as produit,
  p.slug,
  c.nom as categorie,
  p.publie,
  p.seuil_alerte,
  p.delai_appro_jours,
  p.stock_securite_jours,
  coalesce(s.physique, 0) as physique,
  coalesce(s.reserve, 0) as reserve,
  coalesce(s.disponible, 0) as disponible,
  case
    when coalesce(s.disponible, 0) <= 0 then 'epuise'
    when coalesce(s.disponible, 0) <= p.seuil_alerte then 'bientot_epuise'
    else 'disponible'
  end as statut,
  s.updated_at as mis_a_jour_le,
  p.categorie_id,
  coalesce(vd.vendus, 0)::integer as vendus,
  coalesce(vd.vendus_30j, 0)::integer as vendus_30j,
  vr.modifie_at,
  vr.modifie_par,
  vr.modifiable_jusqu_a,
  (vr.variante_id is not null and now() > vr.modifiable_jusqu_a) as verrouille,
  greatest(0, ceil(extract(epoch from (vr.modifiable_jusqu_a - now()))))::integer as secondes_restantes,
  coalesce(v.prix_fcfa, p.prix_fcfa) as prix_fcfa
from public.variantes v
join public.produits p on p.id = v.produit_id
join public.categories c on c.id = p.categorie_id
left join public.stocks s on s.variante_id = v.id and s.emplacement_id = private.emplacement_principal()
left join public.verrous_stock vr on vr.variante_id = v.id
left join lateral (
  -- Ventes nettes des retours : en ligne (mouvement « vente » à l'expédition) et en boutique (« vente_comptoir »).
  select
    sum(case when m.type in ('vente', 'vente_comptoir', 'retour') then -m.delta_physique else 0 end) as vendus,
    sum(case when m.created_at > now() - interval '30 days' then
      case when m.type in ('vente', 'vente_comptoir', 'retour') then -m.delta_physique else 0 end
    else 0 end) as vendus_30j
  from public.mouvements_stock m
  where m.variante_id = v.id and m.type in ('vente', 'vente_comptoir', 'retour')
) vd on true
where v.actif and p.archive_at is null;

create or replace function public.tableau_stock()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not private.est_staff() then
    raise exception 'ACCES_REFUSE' using errcode = '42501';
  end if;
  return (
    with articles as (
      select v.id, p.seuil_alerte,
             coalesce(s.physique, 0) as physique, coalesce(s.reserve, 0) as reserve,
             coalesce(s.disponible, 0) as disponible, v.created_at
      from public.variantes v
      join public.produits p on p.id = v.produit_id
      left join public.stocks s on s.variante_id = v.id and s.emplacement_id = private.emplacement_principal()
      where v.actif and p.archive_at is null
    ),
    ventes as (
      select m.variante_id, sum(-m.delta_physique) as quantite, max(m.created_at) as derniere
      from public.mouvements_stock m
      where m.type in ('vente', 'vente_comptoir', 'retour')
      group by m.variante_id
    ),
    ventes_30 as (
      select m.variante_id, sum(-m.delta_physique) as quantite
      from public.mouvements_stock m
      where m.type in ('vente', 'vente_comptoir', 'retour') and m.created_at > now() - interval '30 days'
      group by m.variante_id
    )
    select jsonb_build_object(
      'articles', (select count(*) from articles),
      'disponibles', (select count(*) from articles where disponible > seuil_alerte),
      'stock_faible', (select count(*) from articles where disponible > 0 and disponible <= seuil_alerte),
      'ruptures', (select count(*) from articles where disponible <= 0),
      'physique_total', (select coalesce(sum(physique), 0) from articles),
      'reserve_total', (select coalesce(sum(reserve), 0) from articles),
      'dernieres_entrees', coalesce((
        select jsonb_agg(x) from (
          select m.id, private.nom_variante(m.variante_id) as article, m.delta_physique as quantite,
                 m.physique_apres, m.created_at, pr.nom as auteur, m.motif
          from public.mouvements_stock m left join public.profiles pr on pr.id = m.auteur_id
          where m.type = 'entree'
          order by m.id desc limit 6
        ) x
      ), '[]'::jsonb),
      'dernieres_corrections', coalesce((
        select jsonb_agg(x) from (
          select m.id, private.nom_variante(m.variante_id) as article, m.type, m.delta_physique as quantite,
                 m.physique_avant, m.physique_apres, m.created_at, pr.nom as auteur, m.motif
          from public.mouvements_stock m left join public.profiles pr on pr.id = m.auteur_id
          where m.type in ('correction', 'perte')
          order by m.id desc limit 6
        ) x
      ), '[]'::jsonb),
      'plus_vendus', coalesce((
        select jsonb_agg(x) from (
          select v.variante_id, private.nom_variante(v.variante_id) as article, v.quantite::integer as quantite
          from ventes_30 v where v.quantite > 0
          order by v.quantite desc, 2 limit 5
        ) x
      ), '[]'::jsonb),
      -- Sans vente depuis 60 jours (ou jamais vendu) alors qu'il y a du stock, hors articles créés récemment.
      'dormants', coalesce((
        select jsonb_agg(x) from (
          select a.id as variante_id, private.nom_variante(a.id) as article, a.physique, v.derniere as derniere_vente
          from articles a left join ventes v on v.variante_id = a.id
          where a.physique > 0
            and coalesce(v.derniere, a.created_at) < now() - interval '60 days'
          order by coalesce(v.derniere, a.created_at), 2 limit 8
        ) x
      ), '[]'::jsonb)
    )
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- 4. Accueil : ventes en ligne et en boutique
--    Inchangé : règles d'accès, période, alertes, stock, rendez-vous, commandes par statut.
--    par_ville reste propre aux commandes en ligne (une vente en boutique n'a pas de ville).
--    Les clientes sans fiche (vente anonyme ou nom libre) ne comptent pas dans les statistiques clientes.
-- ---------------------------------------------------------------------------
create or replace function private.tableau_de_bord_complet(p_du date, p_au date)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_tz text := private.fuseau_salon();
  v_jours integer;
  v_prec_du date;
  v_prec_au date;
  v_aujourdhui date := (now() at time zone private.fuseau_salon())::date;
  v_alerte integer := private.parametre_entier('alerte_confirmation_heures', 12);
  v_resultat jsonb;
begin
  if not private.a_role(array['ventes']) then
    raise exception 'ACCES_REFUSE' using errcode = '42501';
  end if;
  if p_du is null or p_au is null or p_du > p_au or p_au - p_du > 366 then
    raise exception 'VALIDATION: periode' using errcode = '22023';
  end if;
  v_jours := p_au - p_du + 1;
  v_prec_au := p_du - 1;
  v_prec_du := p_du - v_jours;

  with ventes as (
    -- Ventes reconnues (private.ventes_reconnues) : en ligne et en boutique, retours déduits.
    select d.source, d.document_id as id, d.cliente_id, d.ville_id, d.instant,
           (d.instant at time zone v_tz)::date as jour, d.ca_fcfa as ca
    from private.ventes_reconnues d
  ),
  periode as (select * from ventes where jour between p_du and p_au),
  precedente as (select * from ventes where jour between v_prec_du and v_prec_au),
  premieres as (select cliente_id, min(jour) as premier_jour from ventes where cliente_id is not null group by cliente_id)
  select jsonb_build_object(
    'du', p_du,
    'au', p_au,
    'precedente', jsonb_build_object('du', v_prec_du, 'au', v_prec_au),

    'ventes', jsonb_build_object(
      'ca_fcfa', (select coalesce(sum(ca), 0) from periode),
      'nombre', (select count(*) from periode),
      'panier_moyen_fcfa', (select case when count(*) > 0 then round(sum(ca)::numeric / count(*))::integer end from periode),
      'ca_precedent_fcfa', (select coalesce(sum(ca), 0) from precedente),
      'nombre_precedent', (select count(*) from precedente),
      'encaisse_fcfa', (
        select coalesce(sum(o.montant_encaisse_fcfa), 0) from public.commandes o
        where o.paye_at is not null and (o.paye_at at time zone v_tz)::date between p_du and p_au
      ) + (
        -- Boutique : argent reçu dans la période, remboursements déduits.
        select coalesce(sum(case pa.sens when 'encaissement' then pa.montant_fcfa else -pa.montant_fcfa end), 0)
        from public.paiements pa
        where pa.vente_id is not null and pa.statut = 'valide'
          and (pa.recu_at at time zone v_tz)::date between p_du and p_au
      ),
      'a_encaisser_fcfa', (
        -- Tout ce qui reste dû, en ligne et en boutique, paiements partiels compris.
        select coalesce(sum(r.reste_fcfa), 0) from private.restes_a_encaisser r
      )
    ),

    -- Répartition par canal de la période (en ligne / boutique).
    'par_canal', jsonb_build_object(
      'en_ligne', (select jsonb_build_object('nombre', count(*), 'ca_fcfa', coalesce(sum(ca), 0)) from periode where source = 'en_ligne'),
      'boutique', (select jsonb_build_object('nombre', count(*), 'ca_fcfa', coalesce(sum(ca), 0)) from periode where source = 'boutique')
    ),

    'serie', (
      select jsonb_agg(jsonb_build_object(
        'jour', j.jour,
        'ca_fcfa', coalesce((select sum(ca) from periode p where p.jour = j.jour), 0),
        'nombre', (select count(*) from periode p where p.jour = j.jour)
      ) order by j.jour)
      from (select generate_series(p_du, p_au, interval '1 day')::date as jour) j
    ),

    -- Pouls des ventes, indépendant de la période : 7 derniers jours, 8 semaines, 6 mois.
    'pouls', jsonb_build_object(
      'jours', (
        select jsonb_agg(jsonb_build_object(
          'debut', d.debut,
          'ca_fcfa', coalesce((select sum(ca) from ventes v where v.jour = d.debut), 0),
          'nombre', (select count(*) from ventes v where v.jour = d.debut)
        ) order by d.debut)
        from (select v_aujourdhui - k as debut from generate_series(0, 6) k) d
      ),
      'semaines', (
        select jsonb_agg(jsonb_build_object(
          'debut', d.debut,
          'ca_fcfa', coalesce((select sum(ca) from ventes v where v.jour between d.debut and d.debut + 6), 0),
          'nombre', (select count(*) from ventes v where v.jour between d.debut and d.debut + 6)
        ) order by d.debut)
        from (
          select (date_trunc('week', v_aujourdhui::timestamp) - make_interval(weeks => k))::date as debut
          from generate_series(0, 7) k
        ) d
      ),
      'mois', (
        select jsonb_agg(jsonb_build_object(
          'debut', d.debut,
          'ca_fcfa', coalesce((select sum(ca) from ventes v where v.jour >= d.debut and v.jour < (d.debut + interval '1 month')::date), 0),
          'nombre', (select count(*) from ventes v where v.jour >= d.debut and v.jour < (d.debut + interval '1 month')::date)
        ) order by d.debut)
        from (
          select (date_trunc('month', v_aujourdhui::timestamp) - make_interval(months => k))::date as debut
          from generate_series(0, 5) k
        ) d
      )
    ),

    'commandes_par_statut', coalesce((
      select jsonb_object_agg(statut, n) from (
        select o.statut, count(*) as n from public.commandes o
        where (o.created_at at time zone v_tz)::date between p_du and p_au
        group by o.statut
      ) x
    ), '{}'::jsonb),

    'par_ville', coalesce((
      select jsonb_agg(jsonb_build_object(
        'ville', v.nom, 'nombre', coalesce(x.n, 0), 'ca_fcfa', coalesce(x.ca, 0)
      ) order by coalesce(x.ca, 0) desc, v.ordre)
      from public.villes v
      left join (select ville_id, count(*) as n, sum(ca) as ca from periode group by ville_id) x on x.ville_id = v.id
      where v.actif or x.n > 0
    ), '[]'::jsonb),

    -- Tous les articles en vente, même ceux qui ne se sont pas vendus (pour « les moins vendus »).
    'produits', coalesce((
      select jsonb_agg(jsonb_build_object(
        'variante_id', va.id,
        'produit', p.nom,
        'variante', va.libelle,
        'quantite', coalesce(x.q, 0),
        'ca_fcfa', coalesce(x.ca, 0)
      ) order by coalesce(x.q, 0) desc, coalesce(x.ca, 0) desc, p.nom)
      from public.variantes va
      join public.produits p on p.id = va.produit_id
      left join (
        select lv.variante_id, sum(lv.quantite) as q, sum(lv.ca_fcfa) as ca
        from private.lignes_vendues lv
        where lv.variante_id is not null and (lv.instant at time zone v_tz)::date between p_du and p_au
        group by lv.variante_id
      ) x on x.variante_id = va.id
      where (va.actif and p.publie and p.archive_at is null) or x.q is not null
    ), '[]'::jsonb),

    'clientes', jsonb_build_object(
      'actives', (select count(distinct cliente_id) from periode),
      'nouvelles', (select count(*) from premieres where premier_jour between p_du and p_au),
      'recurrentes', (
        select count(*) from (
          select pe.cliente_id from (select distinct cliente_id from periode) pe
          join ventes v on v.cliente_id = pe.cliente_id and v.jour <= p_au
          group by pe.cliente_id having count(*) >= 2
        ) r
      ),
      'meilleures', coalesce((
        select jsonb_agg(x order by x.ca_fcfa desc, x.nom) from (
          select c.id, c.nom, count(*)::integer as nombre, sum(pe.ca)::integer as ca_fcfa
          from periode pe join public.clientes c on c.id = pe.cliente_id
          group by c.id, c.nom
          order by sum(pe.ca) desc, c.nom
          limit 5
        ) x
      ), '[]'::jsonb)
    ),

    -- Alertes : état actuel, indépendant de la période.
    'alertes', jsonb_build_object(
      'seuil_heures', v_alerte,
      'commandes_en_attente', coalesce((
        select jsonb_agg(x order by x.created_at) from (
          select o.id, o.reference, c.nom as cliente, o.created_at, o.reservation_expire_at
          from public.commandes o join public.clientes c on c.id = o.cliente_id
          where o.statut = 'nouvelle' and o.created_at < now() - make_interval(hours => v_alerte)
          order by o.created_at
          limit 20
        ) x
      ), '[]'::jsonb),
      'expirations_proches', (
        select count(*) from public.commandes o
        where o.statut = 'nouvelle' and o.reservation_expire_at between now() and now() + interval '6 hours'
      ),
      'a_expedier', (select count(*) from public.commandes o where o.statut = 'confirmee'),
      'en_cours_de_livraison', (select count(*) from public.commandes o where o.statut = 'expediee')
    ),

    'stock', (
      select jsonb_build_object(
        'articles', count(*),
        'epuises', count(*) filter (where coalesce(s.disponible, 0) <= 0),
        'bientot_epuises', count(*) filter (where coalesce(s.disponible, 0) > 0 and s.disponible <= p.seuil_alerte),
        'unites_disponibles', coalesce(sum(greatest(coalesce(s.disponible, 0), 0)), 0),
        'valeur_fcfa', sum(greatest(coalesce(s.disponible, 0), 0) * cout.cout) filter (where cout.cout is not null),
        'articles_sans_cout', count(*) filter (where cout.cout is null)
      )
      from public.variantes va
      join public.produits p on p.id = va.produit_id
      left join public.stocks s on s.variante_id = va.id and s.emplacement_id = private.emplacement_principal()
      left join lateral (
        select rl.cout_unitaire_fcfa as cout
        from public.reception_lignes rl join public.receptions r on r.id = rl.reception_id
        where rl.variante_id = va.id and rl.cout_unitaire_fcfa is not null
        order by r.date_reception desc, r.created_at desc
        limit 1
      ) cout on true
      where va.actif and p.archive_at is null
    ),

    'rendez_vous', jsonb_build_object(
      'aujourdhui', (
        select count(*) from public.rendez_vous r
        where r.statut in ('demande', 'confirme') and (r.debut at time zone v_tz)::date = v_aujourdhui
      ),
      'sept_jours', (
        select count(*) from public.rendez_vous r
        where r.statut in ('demande', 'confirme')
          and (r.debut at time zone v_tz)::date between v_aujourdhui and v_aujourdhui + 6
      ),
      'a_confirmer', (
        select count(*) from public.rendez_vous r where r.statut = 'demande' and r.debut > now()
      ),
      'periode_confirmes', (
        select count(*) from public.rendez_vous r
        where r.statut = 'confirme' and (r.debut at time zone v_tz)::date between p_du and p_au
      ),
      'periode_demandes', (
        select count(*) from public.rendez_vous r
        where r.statut = 'demande' and (r.debut at time zone v_tz)::date between p_du and p_au
      ),
      'liste_jour', coalesce((
        select jsonb_agg(jsonb_build_object(
          'id', r.id, 'reference', r.reference, 'debut', r.debut, 'fin', r.fin, 'statut', r.statut,
          'service', coalesce(r.service_nom_snapshot, sv.nom), 'cliente', c.nom
        ) order by r.debut)
        from public.rendez_vous r
        join public.clientes c on c.id = r.cliente_id
        left join public.services sv on sv.id = r.service_id
        where r.statut in ('demande', 'confirme', 'termine', 'absent')
          and (r.debut at time zone v_tz)::date = v_aujourdhui
      ), '[]'::jsonb),
      'periode_termines', (
        select count(*) from public.rendez_vous r
        where r.statut = 'termine' and (r.debut at time zone v_tz)::date between p_du and p_au
      ),
      'periode_absentes', (
        select count(*) from public.rendez_vous r
        where r.statut = 'absent' and (r.debut at time zone v_tz)::date between p_du and p_au
      ),
      'periode_ca_fcfa', (
        select coalesce(sum(r.prix_snapshot_fcfa), 0) from public.rendez_vous r
        where r.statut = 'termine' and (r.debut at time zone v_tz)::date between p_du and p_au
      )
    )
  )
  into v_resultat;

  return v_resultat;
end;
$$;

-- ---------------------------------------------------------------------------
-- 5. Badge public « Meilleure vente » : ventes des deux canaux
--    Mêmes règles qu'avant : produits publiés, 90 jours, retours déduits, au moins 3 unités, 3 au plus.
--    Seuls les identifiants de produits sortent : jamais de quantité, de prix ni de chiffre d'affaires.
--    Les ventes sont datées de leur confirmation (en ligne) ou de la vente (boutique).
-- ---------------------------------------------------------------------------
create or replace function public.meilleures_ventes()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select v.produit_id
  from private.lignes_vendues l
  join public.variantes v on v.id = l.variante_id
  join public.produits p on p.id = v.produit_id
  where l.instant > now() - interval '90 days'
    and p.publie and p.archive_at is null
  group by v.produit_id
  having sum(l.quantite) >= 3
  order by sum(l.quantite) desc, v.produit_id
  limit 3;
$$;

-- ---------------------------------------------------------------------------
-- 6. Analyse : ventes en ligne et en boutique
-- ---------------------------------------------------------------------------
create or replace function private.analyse_produits_complete()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_tz text := private.fuseau_salon();
  v_auj date := (now() at time zone private.fuseau_salon())::date;
  v_fenetre integer := private.parametre_entier('analyse_fenetre_jours', 28);
  v_tendance integer := private.parametre_entier('analyse_tendance_jours', 30);
  v_seuil_tendance integer := private.parametre_entier('analyse_seuil_tendance_pct', 20);
  v_dormant integer := private.parametre_entier('analyse_dormant_jours', 60);
  v_min_ventes integer := private.parametre_entier('analyse_min_ventes', 3);
  v_min_hist integer := private.parametre_entier('analyse_min_historique_jours', 14);
  v_part_pop integer := private.parametre_entier('analyse_part_populaire_pct', 25);
  v_debut date;
  v_resultat jsonb;
begin
  if not private.a_role(array['ventes', 'stock']) then
    raise exception 'ACCES_REFUSE' using errcode = '42501';
  end if;
  v_debut := v_auj - greatest(v_fenetre, 2 * v_tendance) + 1;

  with
  articles as (
    select va.id as variante_id, va.libelle, p.id as produit_id, p.nom as produit,
           p.delai_appro_jours, p.stock_securite_jours, p.publie,
           coalesce(s.disponible, 0) as disponible
    from public.variantes va
    join public.produits p on p.id = va.produit_id
    left join public.stocks s on s.variante_id = va.id and s.emplacement_id = private.emplacement_principal()
    where va.actif and p.archive_at is null
  ),
  mvt as (
    select m.variante_id, (m.created_at at time zone v_tz)::date as jour,
           sum(m.delta_physique - m.delta_reserve) as delta
    from public.mouvements_stock m
    where m.emplacement_id = private.emplacement_principal()
    group by 1, 2
  ),
  premier as (select variante_id, min(jour) as premier_jour from mvt group by 1),
  ventes as (
    -- Lignes d'articles vendues en ligne et en boutique (private.lignes_vendues), retours déduits.
    select lv.variante_id, (lv.instant at time zone v_tz)::date as jour, lv.document_id as commande_id, lv.quantite
    from private.lignes_vendues lv
    where lv.variante_id is not null
  ),
  grille as (
    select a.variante_id, d::date as jour,
           (select coalesce(sum(m.delta), 0) from mvt m where m.variante_id = a.variante_id and m.jour <= d::date) as dispo_fin,
           (select coalesce(sum(v.quantite), 0) from ventes v where v.variante_id = a.variante_id and v.jour = d::date) as vendu,
           pr.premier_jour
    from articles a
    left join premier pr on pr.variante_id = a.variante_id
    cross join generate_series(v_debut, v_auj, interval '1 day') d
  ),
  jours as (
    select variante_id, jour, vendu,
           (premier_jour is not null and jour >= premier_jour and (dispo_fin > 0 or vendu > 0)) as dispo
    from grille
  ),
  calcul as (
    select
      a.*,
      pr.premier_jour,
      case when pr.premier_jour is null then 0 else v_auj - pr.premier_jour + 1 end as historique_jours,
      (select max(v.jour) from ventes v where v.variante_id = a.variante_id and v.quantite > 0) as derniere_vente,
      (select coalesce(sum(j.vendu), 0) from jours j where j.variante_id = a.variante_id and j.jour > v_auj - v_fenetre) as ventes_fenetre,
      (select count(*) from jours j where j.variante_id = a.variante_id and j.jour > v_auj - v_fenetre and j.dispo) as jours_dispo_fenetre,
      (select count(distinct v.commande_id) from ventes v where v.variante_id = a.variante_id and v.jour > v_auj - v_fenetre and v.quantite > 0) as nb_ventes_fenetre,
      (select coalesce(sum(j.vendu), 0) from jours j where j.variante_id = a.variante_id and j.jour > v_auj - v_tendance) as ventes_t1,
      (select count(*) from jours j where j.variante_id = a.variante_id and j.jour > v_auj - v_tendance and j.dispo) as jours_t1,
      (select coalesce(sum(j.vendu), 0) from jours j where j.variante_id = a.variante_id and j.jour between v_auj - 2 * v_tendance + 1 and v_auj - v_tendance) as ventes_t0,
      (select count(*) from jours j where j.variante_id = a.variante_id and j.jour between v_auj - 2 * v_tendance + 1 and v_auj - v_tendance and j.dispo) as jours_t0,
      (select count(distinct v.commande_id) from ventes v where v.variante_id = a.variante_id and v.jour between v_auj - 2 * v_tendance + 1 and v_auj - v_tendance and v.quantite > 0) as nb_ventes_t0,
      (
        select rl.cout_unitaire_fcfa
        from public.reception_lignes rl join public.receptions r on r.id = rl.reception_id
        where rl.variante_id = a.variante_id and rl.cout_unitaire_fcfa is not null
        order by r.date_reception desc, r.created_at desc limit 1
      ) as cout_unitaire_fcfa
    from articles a
    left join premier pr on pr.variante_id = a.variante_id
  ),
  total as (select greatest(sum(ventes_fenetre), 0) as unites from calcul),
  prevision as (
    select
      c.*,
      (c.historique_jours >= v_min_hist and c.nb_ventes_fenetre >= v_min_ventes and c.jours_dispo_fenetre > 0) as suffisant,
      case when c.jours_dispo_fenetre > 0 then c.ventes_fenetre::numeric / c.jours_dispo_fenetre end as vitesse_brute,
      case when c.jours_t1 > 0 then c.ventes_t1::numeric / c.jours_t1 end as v_t1,
      case when c.jours_t0 > 0 then c.ventes_t0::numeric / c.jours_t0 end as v_t0
    from calcul c
  ),
  final as (
    select
      p.*,
      case when p.suffisant then round(p.vitesse_brute, 2) end as vitesse,
      case when p.suffisant and p.vitesse_brute > 0 then floor(greatest(p.disponible, 0) / p.vitesse_brute)::integer end as jours_avant_rupture,
      case when p.suffisant and p.nb_ventes_t0 >= v_min_ventes and p.v_t0 > 0
        then round((p.v_t1 - p.v_t0) / p.v_t0 * 100)::integer end as tendance_pct
    from prevision p
  )
  select jsonb_build_object(
    'calcule_at', now(),
    'aujourdhui', v_auj,
    'regles', jsonb_build_object(
      'fenetre_jours', v_fenetre, 'tendance_jours', v_tendance, 'seuil_tendance_pct', v_seuil_tendance,
      'dormant_jours', v_dormant, 'min_ventes', v_min_ventes, 'min_historique_jours', v_min_hist,
      'part_populaire_pct', v_part_pop
    ),
    'produits', coalesce((
      select jsonb_agg(jsonb_build_object(
        'variante_id', f.variante_id,
        'produit', f.produit,
        'variante', f.libelle,
        'publie', f.publie,
        'disponible', f.disponible,
        'historique_jours', f.historique_jours,
        'derniere_vente', f.derniere_vente,
        'ventes_fenetre', f.ventes_fenetre,
        'nb_ventes_fenetre', f.nb_ventes_fenetre,
        'jours_dispo_fenetre', f.jours_dispo_fenetre,
        'suffisant', f.suffisant,
        'vitesse', f.vitesse,
        'jours_avant_rupture', f.jours_avant_rupture,
        'date_rupture', case when f.jours_avant_rupture is not null then v_auj + f.jours_avant_rupture end,
        'delai_appro_jours', f.delai_appro_jours,
        'stock_securite_jours', f.stock_securite_jours,
        'quantite_recommandee', case
          when f.suffisant and f.delai_appro_jours is not null and f.stock_securite_jours is not null
          then greatest(0, ceil(f.vitesse_brute * (f.delai_appro_jours + f.stock_securite_jours) - f.disponible))::integer
        end,
        'tendance_pct', f.tendance_pct,
        'cout_unitaire_fcfa', f.cout_unitaire_fcfa,
        'part_pct', case when t.unites > 0 then round(f.ventes_fenetre * 100.0 / t.unites)::integer end,
        'classes', to_jsonb(array_remove(array[
          case when f.disponible <= 0 then 'epuise' end,
          case when f.disponible > 0 and f.jours_avant_rupture is not null and f.delai_appro_jours is not null
                    and f.jours_avant_rupture < f.delai_appro_jours then 'risque_rupture' end,
          case when f.suffisant and t.unites > 0 and f.ventes_fenetre * 100 >= v_part_pop * t.unites then 'populaire' end,
          case when f.tendance_pct > v_seuil_tendance then 'en_croissance' end,
          case when f.tendance_pct < -v_seuil_tendance then 'en_baisse' end,
          case when f.disponible > 0 and f.historique_jours >= v_dormant
                    and (f.derniere_vente is null or f.derniere_vente <= v_auj - v_dormant) then 'dormant' end
        ], null))
      ) order by f.ventes_fenetre desc, f.produit)
      from final f cross join total t
    ), '[]'::jsonb),

    -- Agrégats directs : 12 dernières semaines (lundi) et 12 derniers mois.
    'hebdomadaire', (
      select jsonb_agg(jsonb_build_object('debut', s.debut, 'ca_fcfa', coalesce(x.ca, 0), 'ventes', coalesce(x.n, 0), 'unites', coalesce(x.u, 0)) order by s.debut)
      from (
        select (date_trunc('week', v_auj::timestamp) - make_interval(weeks => k))::date as debut
        from generate_series(0, 11) k
      ) s
      left join (
        select date_trunc('week', (lv.instant at time zone v_tz))::date as debut, count(distinct lv.document_id) as n,
               sum(lv.ca_fcfa) as ca,
               sum(lv.quantite) filter (where lv.variante_id is not null) as u
        from private.lignes_vendues lv
        group by 1
      ) x on x.debut = s.debut
    ),
    'mensuel', (
      select jsonb_agg(jsonb_build_object('debut', s.debut, 'ca_fcfa', coalesce(x.ca, 0), 'ventes', coalesce(x.n, 0), 'unites', coalesce(x.u, 0)) order by s.debut)
      from (
        select (date_trunc('month', v_auj::timestamp) - make_interval(months => k))::date as debut
        from generate_series(0, 11) k
      ) s
      left join (
        select date_trunc('month', (lv.instant at time zone v_tz))::date as debut, count(distinct lv.document_id) as n,
               sum(lv.ca_fcfa) as ca,
               sum(lv.quantite) filter (where lv.variante_id is not null) as u
        from private.lignes_vendues lv
        group by 1
      ) x on x.debut = s.debut
    )
  )
  into v_resultat;

  return v_resultat;
end;
$$;
