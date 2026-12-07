-- Tests lot 2.1 — inventaire d'ouverture.
-- Droits, préparation et contrôles, remise à zéro traçable par les fonctions métier (verrous expirés compris),
-- rejeu sans double correction, saisie avec et sans coût, double clic, correction de saisie, inventaire partiel
-- puis reprise, commandes pendant l'inventaire (site et WhatsApp), stock physique / réservé / disponible,
-- clôture et réouverture (motivée), historique et prix intacts ; protection des articles non comptés contre
-- tout autre chemin (écran Stock, réception, perte, vente en boutique, rôle stock) ; notifications de stock
-- suspendues pour les seuls mouvements de l'inventaire, sauf « retour en stock » quand des clientes attendent
-- (liste « à prévenir ») ; indicateur public de la bannière.
\set ON_ERROR_STOP 1
begin;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000021a1', 'l21-proprietaire@test.local'),
  ('00000000-0000-0000-0000-0000000021a2', 'l21-admin@test.local'),
  ('00000000-0000-0000-0000-0000000021a3', 'l21-ventes@test.local'),
  ('00000000-0000-0000-0000-0000000021a4', 'l21-logistique@test.local'),
  ('00000000-0000-0000-0000-0000000021a5', 'l21-stock@test.local');
insert into public.profiles (id, nom, role) values
  ('00000000-0000-0000-0000-0000000021a1', 'Propriétaire L21', 'owner'),
  ('00000000-0000-0000-0000-0000000021a2', 'Admin L21', 'admin'),
  ('00000000-0000-0000-0000-0000000021a3', 'Vendeuse L21', 'ventes'),
  ('00000000-0000-0000-0000-0000000021a4', 'Livreur L21', 'logistique'),
  ('00000000-0000-0000-0000-0000000021a5', 'Stock L21', 'stock');

create function pg_temp.attendre_erreur(sql text, attendu text) returns void language plpgsql as $$
begin
  execute sql;
  raise exception 'ECHEC: aucune erreur pour [%]', sql;
exception when others then
  if sqlerrm like 'ECHEC:%' then raise; end if;
  if position(attendu in sqlerrm) = 0 then
    raise exception 'ECHEC: erreur inattendue pour [%] : % (attendu %)', sql, sqlerrm, attendu;
  end if;
end $$;
grant execute on function pg_temp.attendre_erreur(text, text) to anon, authenticated;
create function pg_temp.qui(r text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', case r
    when 'owner' then '00000000-0000-0000-0000-0000000021a1' when 'admin' then '00000000-0000-0000-0000-0000000021a2'
    when 'ventes' then '00000000-0000-0000-0000-0000000021a3' when 'logistique' then '00000000-0000-0000-0000-0000000021a4'
    else '00000000-0000-0000-0000-0000000021a5' end, true);
end $$;
grant execute on function pg_temp.qui(text) to authenticated;
create function pg_temp.v(sku text) returns uuid language sql stable as $$ select id from public.variantes where variantes.sku = v.sku $$;
grant execute on function pg_temp.v(text) to anon, authenticated;
-- Saisie : { sku, quantité, coût (null = inconnu), clé }.
create function pg_temp.saisir(sku text, q integer, cout integer, cle text) returns jsonb language sql as $$
  select public.saisir_inventaire_ouverture(jsonb_build_object('variante_id', pg_temp.v(sku), 'quantite', q,
    'cout_unitaire_fcfa', cout, 'cle_idempotence', cle)) $$;
grant execute on function pg_temp.saisir(text, integer, integer, text) to authenticated;
create function pg_temp.physique(sku text) returns integer language sql stable security definer as $$
  select physique from public.stocks where variante_id = pg_temp.v(sku) and emplacement_id = private.emplacement_principal() $$;
create function pg_temp.reserve(sku text) returns integer language sql stable security definer as $$
  select reserve from public.stocks where variante_id = pg_temp.v(sku) and emplacement_id = private.emplacement_principal() $$;
create function pg_temp.cout(sku text) returns integer language sql stable security definer as $$
  select cout_moyen_fcfa from public.couts_variantes where variante_id = pg_temp.v(sku) $$;
grant execute on function pg_temp.physique(text), pg_temp.reserve(text), pg_temp.cout(text) to anon, authenticated;
create function pg_temp.ligne(sku text) returns jsonb language sql as $$
  select x from jsonb_array_elements(public.inventaire_ouverture() -> 'lignes') x where x ->> 'sku' = sku $$;
grant execute on function pg_temp.ligne(text) to authenticated;
create function pg_temp.commande(cle text, sku text, n integer) returns jsonb language sql as $$
  select public.creer_commande(jsonb_build_object(
    'cle_idempotence', cle,
    'cliente', jsonb_build_object('nom', 'Cliente ' || cle, 'telephone', '+23769200' || lpad((abs(hashtext(cle)) % 10000)::text, 4, '0')),
    'adresse', jsonb_build_object('ville_id', (select id from public.villes where nom = 'Douala'),
      'quartier', 'Akwa', 'point_de_repere', 'Rond-point'),
    'lignes', jsonb_build_array(jsonb_build_object('variante_id', pg_temp.v(sku), 'quantite', n)))) $$;
grant execute on function pg_temp.commande(text, text, integer) to anon;

-- Comme en production : chaque article a déjà été modifié à la main il y a longtemps (verrou expiré).
insert into public.verrous_stock (variante_id, modifie_at, modifiable_jusqu_a)
select id, now() - interval '30 days', now() - interval '30 days' from public.variantes
on conflict (variante_id) do update set modifiable_jusqu_a = excluded.modifiable_jusqu_a;

-- Témoins : prix, ancien historique et stock provisoire, figés avant toute opération.
create temp table temoin as
select
  (select md5(string_agg(p.id || '/' || p.prix_fcfa, ',' order by p.id)) from public.produits p) as prix_produits,
  (select md5(string_agg(v.id || '/' || coalesce(v.prix_fcfa, -1), ',' order by v.id)) from public.variantes v) as prix_variantes,
  (select max(id) from public.mouvements_stock) as dernier_mouvement,
  (select md5(string_agg(m::text, '' order by m.id)) from public.mouvements_stock m) as historique,
  (select sum(physique) from public.stocks) as provisoire,
  (select count(*) from public.variantes v join public.produits p on p.id = v.produit_id where v.actif and p.archive_at is null) as articles,
  (select count(*) from public.notifications where type in ('stock_epuise', 'stock_bas', 'retour_stock')) as notif_stock;
create function pg_temp.notif_stock() returns bigint language sql stable security definer as $$
  select count(*) from public.notifications where type in ('stock_epuise', 'stock_bas', 'retour_stock') $$;
grant execute on function pg_temp.notif_stock() to anon, authenticated;
create temp table provisoire as
select v.sku, s.physique from public.variantes v join public.stocks s on s.variante_id = v.id;
grant select on temoin, provisoire to authenticated, anon;
create temp table cmd (nom text primary key, c jsonb);
grant select, insert on cmd to anon, authenticated;

-- ---------------------------------------------------------------------------
-- 1. Droits : propriétaire et administration seulement.
-- ---------------------------------------------------------------------------
set local role anon;
select pg_temp.attendre_erreur('select public.inventaire_ouverture()', 'permission denied');
select pg_temp.attendre_erreur($$select public.ouvrir_inventaire_ouverture('anon-ouverture')$$, 'permission denied');
select pg_temp.attendre_erreur($$select public.saisir_inventaire_ouverture('{}')$$, 'permission denied');
select pg_temp.attendre_erreur('select public.inventaire_ouverture_a_compter()', 'permission denied');
do $$ begin
  assert public.inventaire_en_cours() = false, 'bannière : absente avant la séance';
end $$;
reset role;
set local role authenticated;
select pg_temp.qui(r) from unnest(array['stock']) r;
select pg_temp.attendre_erreur('select public.inventaire_ouverture()', 'ACCES_REFUSE');
select pg_temp.attendre_erreur($$select public.ouvrir_inventaire_ouverture('stock-ouverture')$$, 'ACCES_REFUSE');
select pg_temp.qui('ventes');
select pg_temp.attendre_erreur($$select public.ouvrir_inventaire_ouverture('ventes-ouverture')$$, 'ACCES_REFUSE');
select pg_temp.qui('logistique');
select pg_temp.attendre_erreur('select public.cloturer_inventaire_ouverture()', 'ACCES_REFUSE');
select pg_temp.attendre_erreur($$insert into public.inventaire_ouverture_lignes (variante_id, stock_provisoire) values (pg_temp.v('GD-LG-60'), 1)$$,
  'permission denied');
select pg_temp.attendre_erreur($$update public.stocks set physique = 0$$, 'permission denied');

-- ---------------------------------------------------------------------------
-- 2. Préparation : contrôles et corrections prévues, rien n'est écrit.
-- ---------------------------------------------------------------------------
select pg_temp.qui('owner');
do $$
declare e jsonb := public.inventaire_ouverture();
begin
  assert e ->> 'etat' = 'a_preparer', 'préparation : état';
  assert jsonb_array_length(e -> 'lignes') = (select articles from temoin), 'préparation : tous les articles';
  assert (select sum((x ->> 'stock_provisoire')::integer) from jsonb_array_elements(e -> 'lignes') x) = (select provisoire from temoin),
    'préparation : stock provisoire affiché';
  assert (select bool_and(x ->> 'statut' = 'a_inventorier' and not (x ->> 'cout_connu')::boolean) from jsonb_array_elements(e -> 'lignes') x),
    'préparation : tout à inventorier, coût inconnu';
  assert (e -> 'controles' ->> 'reservations')::integer = 0 and (e -> 'controles' ->> 'commandes_a_traiter')::integer = 0,
    'préparation : contrôles';
end $$;

-- 3. Une commande en cours bloque l'ouverture (ses unités sont réservées).
reset role;
set local role anon;
insert into cmd select 'avant', pg_temp.commande('l21-avant', 'GD-LG-60', 2);
reset role;
set local role authenticated;
select pg_temp.qui('owner');
select pg_temp.attendre_erreur($$select public.ouvrir_inventaire_ouverture('owner-ouverture-1')$$, 'RESERVATIONS_EN_COURS');
select public.annuler_commande((select (c ->> 'id')::uuid from cmd where nom = 'avant'), 'Test : commande annulée avant inventaire');
do $$ begin
  assert (select count(*) from public.inventaire_ouverture) = 0, 'refus : aucune séance créée';
  assert pg_temp.reserve('GD-LG-60') = 0, 'réservation libérée';
end $$;

-- ---------------------------------------------------------------------------
-- 4. Ouverture : stock provisoire figé, remise à zéro par corriger_inventaire, traçable.
-- ---------------------------------------------------------------------------
select public.ouvrir_inventaire_ouverture('owner-ouverture-1') ->> 'etat';
do $$
declare e jsonb := public.inventaire_ouverture();
begin
  assert e ->> 'etat' = 'en_cours', 'ouverture : en cours';
  assert (select coalesce(sum(physique), 0) from public.stocks) = 0, 'ouverture : stock provisoire à zéro';
  assert (select count(*) from public.inventaire_ouverture_lignes) = (select articles from temoin), 'ouverture : une ligne par article';
  assert not exists (select 1 from public.inventaire_ouverture_lignes l join provisoire p on p.sku = (select sku from public.variantes where id = l.variante_id)
                     where l.stock_provisoire <> p.physique), 'ouverture : ancien stock provisoire conservé';
  assert (select unites_provisoires from public.inventaire_ouverture) = (select provisoire from temoin), 'ouverture : total provisoire';
  assert (select count(*) from public.mouvements_stock where type = 'correction' and reference_type = 'inventaire'
          and motif like 'Remise à zéro du stock provisoire avant inventaire physique réel (comptage : 0, théorique : %'
          and cle_idempotence like 'inv-ouverture-zero:%' and auteur_id = '00000000-0000-0000-0000-0000000021a1')
         = (select count(*) from provisoire where physique > 0), 'ouverture : un mouvement motivé par article';
  assert (select count(*) from public.deverrouillages_stock where motif like 'Inventaire d''ouverture%')
         = (select count(*) from provisoire where physique > 0), 'ouverture : déverrouillages motivés et journalisés';
  assert (select md5(string_agg(m::text, '' order by m.id)) from public.mouvements_stock m where m.id <= (select dernier_mouvement from temoin))
         = (select historique from temoin), 'ouverture : ancien historique intact';
  assert (select bool_and(x ->> 'statut' = 'a_inventorier') from jsonb_array_elements(e -> 'lignes') x), 'ouverture : tout à inventorier';
end $$;

-- Rejeu (double clic, autre appareil, autre clé) : aucune double correction.
select public.ouvrir_inventaire_ouverture('owner-ouverture-1') ->> 'etat';
select pg_temp.qui('admin');
select public.ouvrir_inventaire_ouverture('admin-ouverture-2') ->> 'etat';
do $$ begin
  assert (select count(*) from public.mouvements_stock where cle_idempotence like 'inv-ouverture-zero:%')
         = (select count(*) from provisoire where physique > 0), 'rejeu : pas de seconde remise à zéro';
  assert (select cle_idempotence from public.inventaire_ouverture) = 'owner-ouverture-1', 'rejeu : séance unique';
  assert pg_temp.notif_stock() = (select notif_stock from temoin), 'notifications : aucune « épuisé » pour la remise à zéro';
end $$;

-- ---------------------------------------------------------------------------
-- 4 bis. Article non compté : aucun autre chemin ne peut le modifier, quel que soit le rôle.
-- ---------------------------------------------------------------------------
select pg_temp.qui('stock');
do $$ begin
  assert cardinality(public.inventaire_ouverture_a_compter()) = (select articles from temoin), 'écran Stock : liste des articles bloqués';
end $$;
select public.deverrouiller_stock(pg_temp.v('GD-LMS-180'), 'Test : tentative depuis l''écran Stock habituel');
select pg_temp.attendre_erreur($$select public.ajuster_stock(pg_temp.v('GD-LMS-180'), 3, 'Test écran Stock', 'l21-contournement-ajuster')$$,
  'ARTICLE_EN_INVENTAIRE');
select pg_temp.attendre_erreur($$select public.corriger_inventaire(pg_temp.v('GD-LMS-180'), 5, 'Test recomptage écran Stock', 'l21-contournement-recompte')$$,
  'ARTICLE_EN_INVENTAIRE');
select pg_temp.attendre_erreur($$select public.declarer_perte(pg_temp.v('GD-LMS-180'), 1, 'Test perte', 'l21-contournement-perte')$$,
  'ARTICLE_EN_INVENTAIRE');
select pg_temp.attendre_erreur($$select public.receptionner(jsonb_build_object('cle_idempotence', 'l21-contournement-reception',
  'lignes', jsonb_build_array(jsonb_build_object('variante_id', pg_temp.v('GD-LMS-180'), 'quantite', 4))))$$,
  'ARTICLE_EN_INVENTAIRE');
-- Propriétaire depuis l'écran Stock habituel : même refus (seul l'écran Inventaire d'ouverture compte).
select pg_temp.qui('owner');
select pg_temp.attendre_erreur($$select public.ajuster_stock(pg_temp.v('GD-LMS-180'), 3, 'Test écran Stock propriétaire', 'l21-contournement-owner')$$,
  'ARTICLE_EN_INVENTAIRE');
-- Vente en boutique d'un article non compté : refusée.
select pg_temp.qui('ventes');
select pg_temp.attendre_erreur($$select public.enregistrer_vente(jsonb_build_object('cle_idempotence', 'l21-contournement-vente', 'nom_client', 'Cliente boutique',
  'lignes', jsonb_build_array(jsonb_build_object('variante_id', pg_temp.v('GD-LMS-180'), 'quantite', 1)),
  'paiements', jsonb_build_array(jsonb_build_object('mode', 'especes', 'montant_fcfa', 1000))))$$, 'ARTICLE_EN_INVENTAIRE');
select pg_temp.qui('owner');
do $$ begin
  assert pg_temp.physique('GD-LMS-180') = 0 and pg_temp.reserve('GD-LMS-180') = 0, 'contournements : stock inchangé';
  assert not exists (select 1 from public.mouvements_stock where cle_idempotence like 'l21-contournement-%'), 'contournements : aucun mouvement';
  assert (pg_temp.ligne('GD-LMS-180') ->> 'statut') = 'a_inventorier', 'contournements : toujours à inventorier';
end $$;
reset role;
set local role anon;
do $$ begin
  assert public.inventaire_en_cours() = true, 'bannière : affichée pendant la séance';
end $$;
reset role;
set local role authenticated;

-- Site : un article non compté est épuisé et ne peut pas être commandé (rien n'est inventé).
reset role;
set local role anon;
do $$ begin
  assert (select statut from public.disponibilite_variantes(array[pg_temp.v('GD-LG-60')])) = 'epuise', 'site : non compté = épuisé';
end $$;
select pg_temp.attendre_erreur($$select pg_temp.commande('l21-non-compte', 'GD-LG-60', 1)$$, 'STOCK_INSUFFISANT');
reset role;
set local role authenticated;

-- ---------------------------------------------------------------------------
-- 5. Saisies : quantité + coût, sans coût, double clic, zéro, correction de saisie.
-- ---------------------------------------------------------------------------
select pg_temp.qui('owner');
select pg_temp.saisir('GD-LG-60', 7, 3500, 'l21-saisie-lg60-a');
select pg_temp.saisir('GD-LG-60', 7, 3500, 'l21-saisie-lg60-a'); -- double clic
select pg_temp.saisir('GD-LG-150', 4, null, 'l21-saisie-lg150-a'); -- coût inconnu
select pg_temp.saisir('GD-WS-STD', 0, null, 'l21-saisie-ws-a'); -- compté : aucun
do $$
declare l jsonb := pg_temp.ligne('GD-LG-60');
begin
  assert pg_temp.physique('GD-LG-60') = 7 and l ->> 'statut' = 'inventorie' and (l ->> 'quantite_comptee')::integer = 7,
    'saisie : quantité comptée appliquée';
  assert (l ->> 'cout_unitaire_fcfa')::integer = 3500 and (l ->> 'cout_connu')::boolean, 'saisie : coût d''achat enregistré';
  assert (select count(*) from public.inventaire_ouverture_saisies where variante_id = pg_temp.v('GD-LG-60')) = 1, 'double clic : une saisie';
  assert (select count(*) from public.mouvements_stock where variante_id = pg_temp.v('GD-LG-60')
          and motif like 'Inventaire d''ouverture : quantité réellement comptée%') = 1, 'double clic : un mouvement';
  assert (select count(*) from public.couts_historique where variante_id = pg_temp.v('GD-LG-60') and origine = 'cout_initial') = 1,
    'coût : historique « coût initial »';
  l := pg_temp.ligne('GD-LG-150');
  assert pg_temp.physique('GD-LG-150') = 4 and l ->> 'statut' = 'inventorie', 'sans coût : quantité appliquée';
  assert not (l ->> 'cout_connu')::boolean and l ->> 'cout_unitaire_fcfa' is null, 'sans coût : coût inconnu';
  assert not exists (select 1 from public.couts_variantes where variante_id = pg_temp.v('GD-LG-150') and cout_moyen_fcfa is not null),
    'sans coût : aucun coût inventé (ni le prix de vente)';
  l := pg_temp.ligne('GD-WS-STD');
  assert pg_temp.physique('GD-WS-STD') = 0 and l ->> 'statut' = 'inventorie', 'zéro compté : inventorié, toujours épuisé';
  assert (public.inventaire_ouverture() -> 'lignes') @> '[{"statut": "a_inventorier"}]', 'partiel : il reste des articles à inventorier';
  assert pg_temp.notif_stock() = (select notif_stock from temoin), 'notifications : aucun « retour en stock » pour les comptages';
  assert not (pg_temp.v('GD-LG-60') = any (public.inventaire_ouverture_a_compter())), 'écran Stock : article compté débloqué';
end $$;

-- Article compté : règles normales (perte) ; les notifications habituelles reprennent pour ce mouvement.
select pg_temp.saisir('GD-LGRS-30', 2, null, 'l21-saisie-lgrs30-a');
select pg_temp.qui('stock');
select public.declarer_perte(pg_temp.v('GD-LGRS-30'), 2, 'Test : deux pièces abîmées', 'l21-perte-lgrs30');
select pg_temp.qui('owner');
do $$ begin
  assert pg_temp.physique('GD-LGRS-30') = 0, 'compté : perte acceptée';
  assert pg_temp.notif_stock() = (select notif_stock from temoin) + 1, 'notifications : « épuisé » normal hors inventaire';
end $$;
-- Une nouvelle saisie écraserait la perte : refusée, la correction passe par l'écran Stock (tracée).
select pg_temp.attendre_erreur($$select pg_temp.saisir('GD-LGRS-30', 2, null, 'l21-saisie-lgrs30-b')$$, 'MOUVEMENTS_POSTERIEURS');

-- Correction de saisie (nouvelle clé) : la quantité et le coût sont corrigés, tout reste tracé.
select pg_temp.saisir('GD-LG-60', 9, 3600, 'l21-saisie-lg60-b');
select pg_temp.saisir('GD-LG-60', 9, 3600, 'l21-saisie-lg60-b');
do $$ begin
  assert pg_temp.physique('GD-LG-60') = 9, 'correction : nouvelle quantité';
  assert (select count(*) from public.inventaire_ouverture_saisies where variante_id = pg_temp.v('GD-LG-60')) = 2, 'correction : 2 saisies tracées';
  assert pg_temp.cout('GD-LG-60') = 3600, 'correction : coût corrigé';
  assert (select count(*) from public.couts_historique where variante_id = pg_temp.v('GD-LG-60') and origine = 'correction'
          and motif = 'Inventaire d''ouverture : coût d''achat corrigé') = 1, 'correction : coût corrigé motivé';
end $$;
-- Même coût : rien de nouveau dans l'historique des coûts.
select pg_temp.saisir('GD-LG-60', 9, 3600, 'l21-saisie-lg60-c');
do $$ begin
  assert (select count(*) from public.couts_historique where variante_id = pg_temp.v('GD-LG-60')) = 2, 'même coût : pas de nouvelle ligne';
end $$;

-- Saisies refusées : clé réutilisée pour un autre article, quantité invalide, rôle non autorisé.
select pg_temp.attendre_erreur($$select pg_temp.saisir('GD-LG-150', 5, null, 'l21-saisie-lg60-a')$$, 'CONFLIT_IDEMPOTENCE');
select pg_temp.attendre_erreur($$select pg_temp.saisir('GD-LG-150', -1, null, 'l21-saisie-neg')$$, 'VALIDATION');
select pg_temp.attendre_erreur($$select pg_temp.saisir('GD-LG-150', 2, -5, 'l21-saisie-cout-neg')$$, 'VALIDATION');
select pg_temp.attendre_erreur($$select public.saisir_inventaire_ouverture(jsonb_build_object('variante_id', pg_temp.v('GD-LG-150'),
  'quantite', 'douze', 'cle_idempotence', 'l21-saisie-texte'))$$, 'VALIDATION');
select pg_temp.qui('stock');
select pg_temp.attendre_erreur($$select pg_temp.saisir('GD-LG-150', 50, null, 'l21-saisie-stock')$$, 'ACCES_REFUSE');
select pg_temp.qui('ventes');
select pg_temp.attendre_erreur($$select pg_temp.saisir('GD-LG-150', 50, null, 'l21-saisie-ventes')$$, 'ACCES_REFUSE');
select pg_temp.qui('owner');
do $$ begin
  assert pg_temp.physique('GD-LG-150') = 4, 'refus : rien écrit';
end $$;

-- ---------------------------------------------------------------------------
-- 5 bis. Clientes en attente (« me prévenir ») : seule exception à la suspension des notifications.
-- ---------------------------------------------------------------------------
-- Pendant la séance, un article non compté est épuisé : des clientes demandent à être prévenues.
reset role;
set local role anon;
do $$ begin
  assert public.demander_alerte_retour_stock(pg_temp.v('GD-BG-STD'), 'Aïcha Attente', '+237690001101', true) = 'enregistree',
    'attente : demande enregistrée pendant la séance';
  assert public.demander_alerte_retour_stock(pg_temp.v('GD-BG-STD'), 'Brigitte Attente', '+237690001102', true) = 'enregistree',
    'attente : seconde demande';
  assert public.demander_alerte_retour_stock(pg_temp.v('GD-CEC-STD'), 'Carine Attente', '+237690001103', true) = 'enregistree',
    'attente : demande sur un article qui sera compté à zéro';
end $$;
reset role;
create temp table notif_avant as select pg_temp.notif_stock() as n;
grant select on notif_avant to authenticated;
set local role authenticated;
select pg_temp.qui('owner');
select pg_temp.saisir('GD-BG-STD', 3, null, 'l21-attente-bg-a');
select pg_temp.saisir('GD-BG-STD', 3, null, 'l21-attente-bg-a'); -- double clic : rien de plus
select pg_temp.saisir('GD-CEC-STD', 0, null, 'l21-attente-cec-a'); -- compté à zéro : toujours épuisé
select pg_temp.saisir('GD-GLG-STD', 5, null, 'l21-attente-glg-a'); -- disponible, mais personne n'attend
reset role;
do $$
declare
  nt record;
  v_jour text := to_char(now() at time zone private.fuseau_salon(), 'YYYY-MM-DD');
begin
  select * into nt from public.notifications
  where type = 'retour_stock' and donnees ->> 'variante_id' = pg_temp.v('GD-BG-STD')::text;
  assert found, 'attente : « retour en stock » envoyé à l''équipe';
  assert (select count(*) from public.notifications
          where type = 'retour_stock' and donnees ->> 'variante_id' = pg_temp.v('GD-BG-STD')::text) = 1, 'attente : une seule notification';
  assert nt.role_cible = 'ventes' and nt.lien = '/admin/clientes' and (nt.donnees ->> 'attente')::integer = 2,
    'attente : équipe ventes, lien vers les clientes, 2 en attente';
  assert nt.cle_dedup = 'retour_stock:' || pg_temp.v('GD-BG-STD') || ':' || v_jour, 'attente : clé du déclencheur stocks_notifier';
  assert nt.titre = private.nom_variante(pg_temp.v('GD-BG-STD')) || ' est de retour en stock', 'attente : titre du déclencheur';
  assert nt.corps like '3 disponible(s). 2 cliente(s) ont demandé à être prévenue(s) : le message est prêt.%', 'attente : texte du déclencheur';
  assert not exists (select 1 from public.notifications where type = 'retour_stock'
                     and donnees ->> 'variante_id' in (pg_temp.v('GD-CEC-STD')::text, pg_temp.v('GD-GLG-STD')::text)),
    'attente : rien pour un comptage à zéro ni pour un article sans demande';
  assert pg_temp.notif_stock() = (select n from notif_avant) + 1, 'attente : aucune autre notification de stock';
end $$;
-- Nouvelle saisie d'un article déjà disponible : pas de « retour en stock ».
-- Repassage par zéro puis retour le même jour : même clé, aucun doublon.
set local role authenticated;
select pg_temp.saisir('GD-BG-STD', 4, null, 'l21-attente-bg-b');
select pg_temp.saisir('GD-BG-STD', 0, null, 'l21-attente-bg-c');
select pg_temp.saisir('GD-BG-STD', 2, null, 'l21-attente-bg-d');
reset role;
do $$ begin
  assert pg_temp.physique('GD-BG-STD') = 2, 'attente : dernière quantité comptée';
  assert (select count(*) from public.notifications
          where type = 'retour_stock' and donnees ->> 'variante_id' = pg_temp.v('GD-BG-STD')::text) = 1,
    'attente : dédoublonnage par jour, aucune notification en double';
  assert pg_temp.notif_stock() = (select n from notif_avant) + 1, 'attente : aucune « épuisé » pour le repassage à zéro';
end $$;
-- Liste « à prévenir » de l'équipe ventes : les deux clientes de l'article compté, pas celle de l'article à zéro.
set local role authenticated;
select pg_temp.qui('ventes');
do $$
declare a jsonb := public.alertes_a_prevenir();
begin
  assert jsonb_array_length(a) = 2, 'à prévenir : 2 clientes';
  assert (select bool_and(x ->> 'telephone' in ('+237690001101', '+237690001102') and (x ->> 'disponible')::integer = 2)
          from jsonb_array_elements(a) x), 'à prévenir : les clientes de l''article compté, disponible 2';
  assert not a @> '[{"telephone": "+237690001103"}]', 'à prévenir : article compté à zéro absent';
end $$;
select pg_temp.qui('owner');

-- ---------------------------------------------------------------------------
-- 6. Pendant l'inventaire : un article compté se commande (WhatsApp) ; cohérence physique / réservé / disponible.
-- ---------------------------------------------------------------------------
reset role;
set local role anon;
insert into cmd select 'apres', pg_temp.commande('l21-apres', 'GD-LG-60', 3);
do $$ begin
  assert (select c ->> 'reference' from cmd where nom = 'apres') like 'GD-%', 'commande : référence créée';
  assert (select statut from public.disponibilite_variantes(array[pg_temp.v('GD-LG-60')])) <> 'epuise', 'site : compté = disponible';
end $$;
reset role;
set local role authenticated;
select pg_temp.qui('owner');
do $$ begin
  assert exists (select 1 from public.commandes where reference = (select c ->> 'reference' from cmd where nom = 'apres')
                 and canal = 'whatsapp' and statut = 'nouvelle'), 'commande : parcours WhatsApp inchangé';
end $$;
select pg_temp.attendre_erreur($$select pg_temp.saisir('GD-LG-60', 2, null, 'l21-sous-reserve')$$, 'SOUS_RESERVE');
select pg_temp.saisir('GD-LG-60', 8, null, 'l21-saisie-lg60-d');
do $$
declare l jsonb := pg_temp.ligne('GD-LG-60');
begin
  assert pg_temp.physique('GD-LG-60') = 8 and pg_temp.reserve('GD-LG-60') = 3, 'cohérence : physique compté, réservé conservé';
  assert (l ->> 'disponible')::integer = 5 and (l ->> 'physique')::integer - (l ->> 'reserve')::integer = 5, 'cohérence : disponible = physique − réservé';
  assert pg_temp.cout('GD-LG-60') = 3600, 'saisie sans coût : le coût connu n''est pas effacé';
end $$;

-- ---------------------------------------------------------------------------
-- 7. Clôture (incomplète refusée), reprise, clôture, réouverture.
-- ---------------------------------------------------------------------------
select pg_temp.attendre_erreur('select public.cloturer_inventaire_ouverture()', 'INVENTAIRE_INCOMPLET');
-- Reprise de l'inventaire partiel : on compte tout ce qui reste (l'administration aussi peut saisir).
select pg_temp.qui('admin');
select pg_temp.saisir(v.sku, 1, null, 'l21-reste-' || v.sku)
from public.inventaire_ouverture_lignes l join public.variantes v on v.id = l.variante_id
where l.quantite_comptee is null;
do $$
declare e jsonb := public.inventaire_ouverture();
begin
  assert not (e -> 'lignes') @> '[{"statut": "a_inventorier"}]', 'reprise : tout est inventorié';
end $$;
select public.cloturer_inventaire_ouverture() ->> 'etat';
select pg_temp.attendre_erreur($$select pg_temp.saisir('GD-LG-150', 6, null, 'l21-apres-cloture')$$, 'INVENTAIRE_FERME');
do $$ begin
  assert public.inventaire_en_cours() = false, 'bannière : retirée à la clôture';
  assert cardinality(public.inventaire_ouverture_a_compter()) = 0, 'clôture : plus aucun article bloqué';
end $$;
-- Après clôture : règles normales et notifications habituelles (retour en stock).
select pg_temp.qui('stock');
select public.ajuster_stock(pg_temp.v('GD-LGRS-30'), 1, 'Test : pièce retrouvée après inventaire', 'l21-apres-cloture-ajuster');
select pg_temp.qui('owner');
do $$ begin
  assert pg_temp.physique('GD-LGRS-30') = 1, 'après clôture : ajustement normal';
  -- + 1 perte (§ 5), + 1 clientes en attente (§ 5 bis), + 1 retour en stock ici.
  assert pg_temp.notif_stock() = (select notif_stock from temoin) + 3, 'après clôture : « retour en stock » rétabli';
end $$;
-- Réouverture : motif obligatoire, tracée ; elle n'autorise aucune modification libre.
select pg_temp.attendre_erreur($$select public.rouvrir_inventaire_ouverture('')$$, 'VALIDATION');
select pg_temp.attendre_erreur($$select public.rouvrir_inventaire_ouverture(null)$$, 'VALIDATION');
select pg_temp.qui('stock');
select pg_temp.attendre_erreur($$select public.rouvrir_inventaire_ouverture('Tentative du rôle stock')$$, 'ACCES_REFUSE');
select pg_temp.qui('owner');
select public.rouvrir_inventaire_ouverture('Erreur de comptage sur la lace glue 150 ml') ->> 'etat';
select pg_temp.attendre_erreur($$select public.rouvrir_inventaire_ouverture('Deuxième réouverture')$$, 'INVENTAIRE_FERME');
do $$ begin
  assert (select reouvertures = 1 and motif_reouverture = 'Erreur de comptage sur la lace glue 150 ml'
            and reouvert_par = '00000000-0000-0000-0000-0000000021a1' from public.inventaire_ouverture), 'réouverture : motif et auteur';
  assert exists (select 1 from public.audit_logs where entite = 'inventaire_ouverture'
                 and apres ->> 'motif_reouverture' = 'Erreur de comptage sur la lace glue 150 ml'), 'réouverture : journalisée';
  assert public.inventaire_en_cours() = true, 'bannière : de retour pendant la réouverture';
  assert cardinality(public.inventaire_ouverture_a_compter()) = 0, 'réouverture : aucun article remis à inventorier';
end $$;
select pg_temp.attendre_erreur($$select pg_temp.saisir('GD-LGRS-30', 5, null, 'l21-reouverture-lgrs30')$$, 'MOUVEMENTS_POSTERIEURS');
select pg_temp.saisir('GD-LG-150', 6, null, 'l21-apres-reouverture');
select public.cloturer_inventaire_ouverture() ->> 'etat';
do $$ begin
  assert (select statut from public.inventaire_ouverture) = 'cloture', 'clôture';
  assert pg_temp.physique('GD-LG-150') = 6, 'réouverture : correction tracée possible';
  assert (select count(*) from public.inventaire_ouverture_saisies where variante_id = pg_temp.v('GD-LG-150')) = 2, 'réouverture : saisie journalisée';
  assert public.inventaire_en_cours() = false, 'bannière : retirée à la nouvelle clôture';
end $$;

-- ---------------------------------------------------------------------------
-- 8. Rien d'autre n'a changé : prix, ancien historique ; le journal ne peut être ni modifié ni effacé.
-- ---------------------------------------------------------------------------
reset role;
do $$ begin
  assert (select md5(string_agg(p.id || '/' || p.prix_fcfa, ',' order by p.id)) from public.produits p) = (select prix_produits from temoin),
    'prix des produits inchangés';
  assert (select md5(string_agg(v.id || '/' || coalesce(v.prix_fcfa, -1), ',' order by v.id)) from public.variantes v) = (select prix_variantes from temoin),
    'prix des formats inchangés';
  assert (select md5(string_agg(m::text, '' order by m.id)) from public.mouvements_stock m where m.id <= (select dernier_mouvement from temoin))
         = (select historique from temoin), 'ancien historique intact';
  assert (select count(*) from public.audit_logs where entite = 'inventaire_ouverture_lignes') > 0, 'lignes journalisées';
end $$;
select pg_temp.attendre_erreur('delete from public.inventaire_ouverture_saisies', 'HISTORIQUE_IMMUABLE');
select pg_temp.attendre_erreur('update public.inventaire_ouverture_saisies set quantite_comptee = 0', 'HISTORIQUE_IMMUABLE');
select pg_temp.attendre_erreur('delete from public.inventaire_ouverture_lignes', 'HISTORIQUE_IMMUABLE');

select 'TESTS INVENTAIRE D''OUVERTURE (LOT 2.1) PASSÉS' as resultat;
rollback;
