-- Tarifs et formats exacts du catalogue après la migration de décembre.
\set ON_ERROR_STOP 1
begin;
do $$
declare
  prix_variantes jsonb := '{"GD-LG-STD":4000,"GD-LG-60":7000,"GD-LG-150":13000,
    "GD-LMS-STD":3500,"GD-LMS-180":5000,"GD-LGRS-30":1000,"GD-LGRS-STD":2000,
    "GD-WS-STD":1000,"GD-WS-GF":2000,"GD-GLG-STD":3500,"GD-SM-STD":3000,
    "GD-HSG-STD":3000,"GD-CEC-STD":8000,"GD-CEC-GRAND":5000,"GD-GAMME-STD":25000,
    "GD-SL10-STD":1000,"GD-CLB-STD":4000,"GD-FLC-1226-STD":4000,
    "GD-FLC-200D-STD":3000,"GD-LEK-STD":4000,"GD-FLC-CAT-STD":3000,"GD-FLC-80D-STD":2500}';
  libelles_variantes jsonb := '{"GD-LG-STD":"38 ml","GD-LG-60":"60 ml","GD-LG-150":"150 ml",
    "GD-LMS-STD":"130 ml","GD-LMS-180":"180 ml","GD-LGRS-30":"30 ml","GD-LGRS-STD":"50 ml",
    "GD-WS-STD":"Petit","GD-WS-GF":"Grand","GD-GLG-STD":"Standard","GD-SM-STD":"Standard",
    "GD-HSG-STD":"Standard","GD-CEC-STD":"Petit","GD-CEC-GRAND":"Grand",
    "GD-GAMME-STD":"Ensemble complet"}';
  prix_produits jsonb := '{"lace-glue":4000,"lace-melting-spray":3500,"lace-glue-remover-spray":1000,
    "wax-stick":1000,"glue-liquid-gel":3500,"silkening-mist":3000,"hair-styling-gel":3000,
    "colle-extension-cils":8000,"la-gamme":25000}';
  k text;
  prix int;
  libelle text;
begin
  for k in select jsonb_object_keys(prix_variantes) loop
    select coalesce(v.prix_fcfa, p.prix_fcfa) into prix
    from public.variantes v join public.produits p on p.id = v.produit_id where v.sku = k;
    assert prix = (prix_variantes ->> k)::int,
      format('prix de %s : %s au lieu de %s', k, prix, prix_variantes ->> k);
  end loop;

  for k in select jsonb_object_keys(libelles_variantes) loop
    select v.libelle into libelle from public.variantes v where v.sku = k;
    assert libelle = libelles_variantes ->> k,
      format('format de %s : %s au lieu de %s', k, libelle, libelles_variantes ->> k);
  end loop;

  for k in select jsonb_object_keys(prix_produits) loop
    select p.prix_fcfa into prix from public.produits p where p.slug = k;
    assert prix = (prix_produits ->> k)::int,
      format('prix de référence produit %s : %s au lieu de %s', k, prix, prix_produits ->> k);
  end loop;

  assert (select nom from public.produits where slug = 'la-gamme') = 'La Gamme',
    'nom du coffret';
  assert (select v.produit_id = p.id from public.variantes v
          join public.produits p on p.id = v.produit_id
          where v.sku = 'GD-CEC-GRAND' and p.slug = 'colle-extension-cils'),
    'variante Grand rattachée à la colle pour extension de cils';
  assert not exists (select 1 from public.stocks s
          join public.variantes v on v.id = s.variante_id where v.sku = 'GD-CEC-GRAND'),
    'aucun stock inventé pour le nouveau format Grand';
  assert (select count(*) from public.produits where type = 'accessoire_cils' and publie) = 8,
    '7 cils + colle';
  assert (select min(s.physique) from public.stocks s join public.variantes v on v.id = s.variante_id
          where v.sku in (select jsonb_object_keys(prix_variantes))
            and v.sku not in ('GD-LG-STD','GD-LMS-STD','GD-LGRS-STD','GD-WS-STD','GD-CEC-GRAND')) = 40,
    'stock initial des formats précédemment stockés inchangé';
  assert (select publie from public.produits where slug = 'silkening-mist'),
    'Silkening Mist publié (confirmation antérieure)';
  assert not exists (select 1 from public.produits where sku like 'GD-%' and publie
                     and (fiche = '{}'::jsonb or fiche ->> 'accroche' is null)),
    'chaque produit publié a sa fiche';
  assert not exists (select 1 from public.notifications where type = 'retour_stock'),
    'pas de fausse alerte de retour en stock';
end $$;
select 'TESTS CATALOGUE PRIX PASSÉS' as resultat;
rollback;
