-- Glorious Destiny — actualisation ciblée des tarifs du catalogue (08/12/2026).
-- Ne modifie que public.produits / public.variantes ; ventes, commandes, reçus,
-- paiements, stock et promotions restent intacts. Les prix historiques sont des snapshots.
-- Aucun stock n'est créé pour GD-CEC-GRAND : aucune quantité n'a été fournie.

begin;

-- Garde-fous : si le catalogue réel ne correspond plus à la cartographie connue,
-- arrêter avant toute écriture plutôt que de toucher un produit ou un format ambigu.
do $prix_catalogue_preflight$
declare
  v_count integer;
  v_cles_cils uuid;
begin
  select count(*) into v_count
  from public.produits
  where slug in (
    'lace-glue', 'lace-melting-spray', 'lace-glue-remover-spray', 'wax-stick',
    'glue-liquid-gel', 'silkening-mist', 'hair-styling-gel',
    'colle-extension-cils', 'la-gamme'
  );
  if v_count <> 9 then
    raise exception 'PRIX_CATALOGUE: 9 produits attendus, % trouvés; aucune mise à jour effectuée', v_count;
  end if;

  select count(*) into v_count
  from public.produits
  where slug in (
    'lace-glue', 'lace-melting-spray', 'lace-glue-remover-spray', 'wax-stick',
    'glue-liquid-gel', 'silkening-mist', 'hair-styling-gel',
    'colle-extension-cils', 'la-gamme'
  ) and publie and archive_at is null;
  if v_count <> 9 then
    raise exception 'PRIX_CATALOGUE: les 9 produits doivent être publiés et non archivés (%/9)', v_count;
  end if;

  select count(*) into v_count
  from (values
    ('lace-glue', 'GD-LG-STD'), ('lace-glue', 'GD-LG-60'), ('lace-glue', 'GD-LG-150'),
    ('lace-melting-spray', 'GD-LMS-STD'), ('lace-melting-spray', 'GD-LMS-180'),
    ('lace-glue-remover-spray', 'GD-LGRS-30'), ('lace-glue-remover-spray', 'GD-LGRS-STD'),
    ('wax-stick', 'GD-WS-STD'), ('wax-stick', 'GD-WS-GF'),
    ('glue-liquid-gel', 'GD-GLG-STD'), ('silkening-mist', 'GD-SM-STD'),
    ('hair-styling-gel', 'GD-HSG-STD'), ('colle-extension-cils', 'GD-CEC-STD'),
    ('la-gamme', 'GD-GAMME-STD')
  ) as attendu(slug, sku)
  join public.produits p on p.slug = attendu.slug
  join public.variantes v on v.sku = attendu.sku and v.produit_id = p.id and v.actif;
  if v_count <> 14 then
    raise exception 'PRIX_CATALOGUE: 14 variantes existantes attendues, % correspondances trouvées; aucune mise à jour effectuée', v_count;
  end if;

  select id into v_cles_cils from public.produits where slug = 'colle-extension-cils';
  if exists (
    select 1 from public.variantes v
    where v.sku = 'GD-CEC-GRAND' and v.produit_id <> v_cles_cils
  ) then
    raise exception 'PRIX_CATALOGUE: le SKU GD-CEC-GRAND est déjà rattaché à un autre produit';
  end if;
  if exists (
    select 1 from public.variantes v
    where v.sku = 'GD-CEC-GRAND' and v.produit_id = v_cles_cils and not v.actif
  ) then
    raise exception 'PRIX_CATALOGUE: la variante GD-CEC-GRAND existe mais est inactive';
  end if;
  if exists (
    select 1
    from public.variantes v
    where v.produit_id = v_cles_cils
      and lower(trim(v.libelle)) in ('petit', 'petit format', 'grand', 'grand format')
      and v.sku not in ('GD-CEC-STD', 'GD-CEC-GRAND')
  ) then
    raise exception 'PRIX_CATALOGUE: variante Petit/Grand inattendue sur la colle pour extension de cils';
  end if;
  if exists (
    select 1
    from public.variantes v
    join public.produits p on p.id = v.produit_id
    where p.slug in (
      'lace-glue', 'lace-melting-spray', 'lace-glue-remover-spray', 'wax-stick',
      'glue-liquid-gel', 'silkening-mist', 'hair-styling-gel',
      'colle-extension-cils', 'la-gamme'
    )
      and v.actif
      and not exists (
        select 1
        from (values
          ('lace-glue', 'GD-LG-STD'), ('lace-glue', 'GD-LG-60'), ('lace-glue', 'GD-LG-150'),
          ('lace-melting-spray', 'GD-LMS-STD'), ('lace-melting-spray', 'GD-LMS-180'),
          ('lace-glue-remover-spray', 'GD-LGRS-30'), ('lace-glue-remover-spray', 'GD-LGRS-STD'),
          ('wax-stick', 'GD-WS-STD'), ('wax-stick', 'GD-WS-GF'),
          ('glue-liquid-gel', 'GD-GLG-STD'), ('silkening-mist', 'GD-SM-STD'),
          ('hair-styling-gel', 'GD-HSG-STD'), ('colle-extension-cils', 'GD-CEC-STD'),
          ('la-gamme', 'GD-GAMME-STD')
        ) as attendu(slug, sku)
        where attendu.slug = p.slug and attendu.sku = v.sku
      )
      and not (p.slug = 'colle-extension-cils' and v.sku = 'GD-CEC-GRAND')
  ) then
    raise exception 'PRIX_CATALOGUE: variante active supplémentaire sur un produit concerné; vérifier le catalogue avant modification';
  end if;

  if not exists (
    select 1 from public.produits p
    where p.slug = 'la-gamme'
      and p.nom in ('La gamme Glorious Destiny', 'La Gamme')
  ) then
    raise exception 'PRIX_CATALOGUE: nom du produit la-gamme inattendu';
  end if;
end;
$prix_catalogue_preflight$;

-- Le prix produit reste le prix de référence du plus petit format; le nom du coffret
-- est harmonisé avec le libellé demandé. Aucun autre attribut de ces produits ne change.
update public.produits p
set prix_fcfa = cible.prix_fcfa,
    nom = coalesce(cible.nom, p.nom)
from (values
  ('lace-glue', 4000, null::text),
  ('lace-melting-spray', 3500, null::text),
  ('lace-glue-remover-spray', 1000, null::text),
  ('wax-stick', 1000, null::text),
  ('glue-liquid-gel', 3500, null::text),
  ('silkening-mist', 3000, null::text),
  ('hair-styling-gel', 3000, null::text),
  ('colle-extension-cils', 8000, null::text),
  ('la-gamme', 25000, 'La Gamme')
) as cible(slug, prix_fcfa, nom)
where p.slug = cible.slug
  and (p.prix_fcfa is distinct from cible.prix_fcfa
    or p.nom is distinct from coalesce(cible.nom, p.nom));

-- Prix et formats exacts demandés. Les SKU existants sont conservés afin de préserver
-- les références commerciales historiques qui pointent vers leurs UUID.
update public.variantes v
set libelle = cible.libelle,
    prix_fcfa = cible.prix_fcfa
from (values
  ('lace-glue', 'GD-LG-STD', '38 ml', 4000),
  ('lace-glue', 'GD-LG-60', '60 ml', 7000),
  ('lace-glue', 'GD-LG-150', '150 ml', 13000),
  ('lace-melting-spray', 'GD-LMS-STD', '130 ml', 3500),
  ('lace-melting-spray', 'GD-LMS-180', '180 ml', 5000),
  ('lace-glue-remover-spray', 'GD-LGRS-30', '30 ml', 1000),
  ('lace-glue-remover-spray', 'GD-LGRS-STD', '50 ml', 2000),
  ('wax-stick', 'GD-WS-STD', 'Petit', 1000),
  ('wax-stick', 'GD-WS-GF', 'Grand', 2000),
  ('glue-liquid-gel', 'GD-GLG-STD', 'Standard', 3500),
  ('silkening-mist', 'GD-SM-STD', 'Standard', 3000),
  ('hair-styling-gel', 'GD-HSG-STD', 'Standard', 3000),
  ('colle-extension-cils', 'GD-CEC-STD', 'Petit', 8000),
  ('la-gamme', 'GD-GAMME-STD', 'Ensemble complet', 25000)
) as cible(slug, sku, libelle, prix_fcfa)
join public.produits p on p.slug = cible.slug
where v.sku = cible.sku
  and v.produit_id = p.id
  and (v.libelle is distinct from cible.libelle
    or v.prix_fcfa is distinct from cible.prix_fcfa);

-- Le prix Grand (5 000 FCFA) de la colle pour extension de cils est une variante distincte.
-- Aucun stock n'est inventé : le stock reste géré par le parcours officiel de mouvements.
insert into public.variantes as cible (produit_id, sku, libelle, prix_fcfa)
select p.id, 'GD-CEC-GRAND', 'Grand', 5000
from public.produits p
where p.slug = 'colle-extension-cils'
on conflict (sku) do update
set libelle = excluded.libelle,
    prix_fcfa = excluded.prix_fcfa
where cible.produit_id = excluded.produit_id
  and (cible.libelle is distinct from excluded.libelle
    or cible.prix_fcfa is distinct from excluded.prix_fcfa);

-- Vérification interne avant COMMIT : tous les SKU et libellés visés doivent correspondre.
do $prix_catalogue_verify$
declare
  v_count integer;
begin
  select count(*) into v_count
  from (values
    ('lace-glue', 'GD-LG-STD', '38 ml', 4000),
    ('lace-glue', 'GD-LG-60', '60 ml', 7000),
    ('lace-glue', 'GD-LG-150', '150 ml', 13000),
    ('lace-melting-spray', 'GD-LMS-STD', '130 ml', 3500),
    ('lace-melting-spray', 'GD-LMS-180', '180 ml', 5000),
    ('lace-glue-remover-spray', 'GD-LGRS-30', '30 ml', 1000),
    ('lace-glue-remover-spray', 'GD-LGRS-STD', '50 ml', 2000),
    ('wax-stick', 'GD-WS-STD', 'Petit', 1000),
    ('wax-stick', 'GD-WS-GF', 'Grand', 2000),
    ('glue-liquid-gel', 'GD-GLG-STD', 'Standard', 3500),
    ('silkening-mist', 'GD-SM-STD', 'Standard', 3000),
    ('hair-styling-gel', 'GD-HSG-STD', 'Standard', 3000),
    ('colle-extension-cils', 'GD-CEC-STD', 'Petit', 8000),
    ('colle-extension-cils', 'GD-CEC-GRAND', 'Grand', 5000),
    ('la-gamme', 'GD-GAMME-STD', 'Ensemble complet', 25000)
  ) as attendu(slug, sku, libelle, prix_fcfa)
  join public.produits p on p.slug = attendu.slug
  join public.variantes v on v.sku = attendu.sku and v.produit_id = p.id
    and v.libelle = attendu.libelle and v.prix_fcfa = attendu.prix_fcfa and v.actif;
  if v_count <> 15 then
    raise exception 'PRIX_CATALOGUE: vérification échouée (%/15 variantes conformes)', v_count;
  end if;
  if not exists (
    select 1 from public.produits
    where slug = 'la-gamme' and nom = 'La Gamme' and prix_fcfa = 25000
  ) then
    raise exception 'PRIX_CATALOGUE: vérification du produit La Gamme échouée';
  end if;
end;
$prix_catalogue_verify$;

commit;
