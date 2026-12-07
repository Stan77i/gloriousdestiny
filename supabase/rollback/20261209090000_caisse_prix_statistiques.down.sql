-- Retour arrière de 20261209090000_caisse_prix_statistiques.sql.
-- Restaure à l'identique les définitions d'avant (vue_stock, tableau_stock, tableau de bord, analyse,
-- meilleures_ventes),
-- puis supprime articles_caisse et les vues de ventes. Aucune donnée n'est touchée.
begin;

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
  -- Ventes nettes des retours : une vente n'est comptée qu'une fois (mouvement « vente » à l'expédition).
  select
    sum(case when m.type = 'vente' then -m.delta_physique when m.type = 'retour' then -m.delta_physique else 0 end) as vendus,
    sum(case when m.created_at > now() - interval '30 days' then
      case when m.type = 'vente' then -m.delta_physique when m.type = 'retour' then -m.delta_physique else 0 end
    else 0 end) as vendus_30j
  from public.mouvements_stock m
  where m.variante_id = v.id and m.type in ('vente', 'retour')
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
      where m.type in ('vente', 'retour')
      group by m.variante_id
    ),
    ventes_30 as (
      select m.variante_id, sum(-m.delta_physique) as quantite
      from public.mouvements_stock m
      where m.type in ('vente', 'retour') and m.created_at > now() - interval '30 days'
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
    select
      o.id, o.cliente_id, o.ville_id, o.confirmee_at,
      (o.confirmee_at at time zone v_tz)::date as jour,
      (
        select coalesce(sum(cl.total_ligne_fcfa - cl.quantite_retournee * cl.prix_unitaire_snapshot_fcfa), 0)
        from public.commande_lignes cl where cl.commande_id = o.id
      )::integer as ca
    from public.commandes o
    where o.confirmee_at is not null and o.statut <> 'annulee'
  ),
  periode as (select * from ventes where jour between p_du and p_au),
  precedente as (select * from ventes where jour between v_prec_du and v_prec_au),
  premieres as (select cliente_id, min(jour) as premier_jour from ventes group by cliente_id)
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
      ),
      'a_encaisser_fcfa', (
        select coalesce(sum(o.total_fcfa), 0) from public.commandes o
        where o.statut in ('confirmee', 'expediee', 'livree') and o.statut_paiement = 'non_paye'
      )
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
        select cl.variante_id,
               sum(cl.quantite - cl.quantite_retournee) as q,
               sum(cl.total_ligne_fcfa - cl.quantite_retournee * cl.prix_unitaire_snapshot_fcfa) as ca
        from periode pe join public.commande_lignes cl on cl.commande_id = pe.id
        group by cl.variante_id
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
    select cl.variante_id, (o.confirmee_at at time zone v_tz)::date as jour, o.id as commande_id,
           (cl.quantite - cl.quantite_retournee) as quantite
    from public.commandes o
    join public.commande_lignes cl on cl.commande_id = o.id
    where o.confirmee_at is not null and o.statut <> 'annulee'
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
        select date_trunc('week', (o.confirmee_at at time zone v_tz))::date as debut, count(distinct o.id) as n,
               sum(cl.total_ligne_fcfa - cl.quantite_retournee * cl.prix_unitaire_snapshot_fcfa) as ca,
               sum(cl.quantite - cl.quantite_retournee) as u
        from public.commandes o join public.commande_lignes cl on cl.commande_id = o.id
        where o.confirmee_at is not null and o.statut <> 'annulee'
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
        select date_trunc('month', (o.confirmee_at at time zone v_tz))::date as debut, count(distinct o.id) as n,
               sum(cl.total_ligne_fcfa - cl.quantite_retournee * cl.prix_unitaire_snapshot_fcfa) as ca,
               sum(cl.quantite - cl.quantite_retournee) as u
        from public.commandes o join public.commande_lignes cl on cl.commande_id = o.id
        where o.confirmee_at is not null and o.statut <> 'annulee'
        group by 1
      ) x on x.debut = s.debut
    )
  )
  into v_resultat;

  return v_resultat;
end;
$$;

create or replace function public.meilleures_ventes()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select v.produit_id
  from public.commande_lignes l
  join public.commandes c on c.id = l.commande_id
  join public.variantes v on v.id = l.variante_id
  join public.produits p on p.id = v.produit_id
  where c.statut in ('confirmee', 'expediee', 'livree')
    and c.created_at > now() - interval '90 days'
    and p.publie and p.archive_at is null
  group by v.produit_id
  having sum(l.quantite - l.quantite_retournee) >= 3
  order by sum(l.quantite - l.quantite_retournee) desc, v.produit_id
  limit 3;
$$;

drop function public.articles_caisse();
drop view private.restes_a_encaisser;
drop view private.ventes_reconnues;
drop view private.lignes_vendues;
drop function private.net_apres_retours(integer, integer, integer);

commit;
