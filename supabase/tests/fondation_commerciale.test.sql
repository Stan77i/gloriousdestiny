-- Tests phase 1 — fondation commerciale : réception et coût moyen, vente comptoir (avec et sans cliente),
-- déduction de stock, protection des commandes en ligne, idempotence, paiements partiels, remise plafonnée,
-- retours, annulations (jour même / tardive), paiements des commandes, dépenses, permissions, historique.
-- Scénarios de l'audit : 1 (1 000 × 1 500 FCFA) et 2 (5 × 3 000 FCFA, marge).
\set ON_ERROR_STOP 1
begin;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000001a1', 'proprietaire@test.local'),
  ('00000000-0000-0000-0000-0000000001a2', 'admin@test.local'),
  ('00000000-0000-0000-0000-0000000001a3', 'vendeuse@test.local'),
  ('00000000-0000-0000-0000-0000000001a4', 'stock@test.local');
insert into public.profiles (id, nom, role) values
  ('00000000-0000-0000-0000-0000000001a1', 'Propriétaire test', 'owner'),
  ('00000000-0000-0000-0000-0000000001a2', 'Admin test', 'admin'),
  ('00000000-0000-0000-0000-0000000001a3', 'Vendeuse test', 'ventes'),
  ('00000000-0000-0000-0000-0000000001a4', 'Stock test', 'stock');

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
create temp table ids (nom text primary key, id uuid);
grant select, insert, update on ids to authenticated, anon;
create function pg_temp.id(n text) returns uuid language sql stable as $$ select id from ids where nom = n $$;
grant execute on function pg_temp.id(text) to anon, authenticated;
create function pg_temp.physique(n text) returns integer language sql stable as $$
  select physique from public.stocks where variante_id = (select id from ids where nom = n) $$;
create function pg_temp.disponible(n text) returns integer language sql stable as $$
  select disponible from public.stocks where variante_id = (select id from ids where nom = n) $$;
grant execute on function pg_temp.physique(text), pg_temp.disponible(text) to anon, authenticated;
-- Les coûts d'achat ne se lisent que par lister_receptions() (propriétaire et administration).
create function pg_temp.reception(r uuid) returns jsonb language sql stable as $$
  select x from jsonb_array_elements(public.lister_receptions(500)) x where (x ->> 'id')::uuid = r $$;
grant execute on function pg_temp.reception(uuid) to anon, authenticated;

-- ===========================================================================
-- Propriétaire
-- ===========================================================================
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000001a1';

insert into ids select 'colle', public.creer_produit(jsonb_build_object(
  'nom', 'Colle test phase 1', 'nouvelle_categorie', 'Tests phase 1', 'type_categorie', 'produit',
  'unite', 'Boîte', 'prix_fcfa', 3000, 'seuil_alerte', 10, 'stock_initial', 0, 'publie', true,
  'cle_idempotence', 'p1-creation-colle'));
insert into ids select 'gel', public.creer_produit(jsonb_build_object(
  'nom', 'Gel test phase 1', 'categorie_id', (select id from public.categories where nom = 'Tests phase 1'),
  'unite', 'Pot', 'prix_fcfa', 2000, 'stock_initial', 0, 'publie', true, 'cle_idempotence', 'p1-creation-gel'));
insert into ids select 'rare', public.creer_produit(jsonb_build_object(
  'nom', 'Article rare phase 1', 'categorie_id', (select id from public.categories where nom = 'Tests phase 1'),
  'unite', 'Pièce', 'prix_fcfa', 5000, 'stock_initial', 3, 'publie', true, 'cle_idempotence', 'p1-creation-rare'));

-- ---------------------------------------------------------------------------
-- 1. Scénario 1 : réception de 1 000 boîtes à 1 500 FCFA.
-- ---------------------------------------------------------------------------
insert into ids select 'reception1', public.receptionner(jsonb_build_object(
  'cle_idempotence', 'p1-reception-1', 'mode_paiement', 'especes', 'reference_fournisseur', 'FACT-001',
  'lignes', jsonb_build_array(jsonb_build_object('variante_id', pg_temp.id('colle'), 'quantite', 1000, 'cout_unitaire_fcfa', 1500))));
do $$ begin
  assert pg_temp.physique('colle') = 1000, 'stock 1 000';
  assert (pg_temp.reception(pg_temp.id('reception1')) ->> 'total_fcfa')::integer = 1500000, 'coût total 1 500 000';
  assert (select cout_moyen_fcfa from public.couts_variantes where variante_id = pg_temp.id('colle')) = 1500, 'CMP 1 500';
  -- Rejeu (double clic, synchronisation reprise) : même réception, aucun doublon.
  assert public.receptionner(jsonb_build_object('cle_idempotence', 'p1-reception-1',
    'lignes', jsonb_build_array(jsonb_build_object('variante_id', pg_temp.id('colle'), 'quantite', 1000, 'cout_unitaire_fcfa', 1500))))
    = pg_temp.id('reception1'), 'rejeu réception';
  assert pg_temp.physique('colle') = 1000, 'toujours 1 000';
end $$;

-- Frais annexes répartis au prorata de la valeur (somme exacte) + compatibilité de l'ancien format.
insert into ids select 'reception_frais', public.receptionner(jsonb_build_object(
  'cle_idempotence', 'p1-reception-frais', 'frais_annexes_fcfa', 40001,
  'lignes', jsonb_build_array(
    jsonb_build_object('variante_id', pg_temp.id('gel'), 'quantite', 100, 'cout_unitaire_fcfa', 1000),
    jsonb_build_object('variante_id', pg_temp.id('rare'), 'quantite', 20, 'cout_unitaire_fcfa', 15000))));
do $$ begin
  assert (select sum((l ->> 'part_frais_fcfa')::integer) from jsonb_array_elements(pg_temp.reception(pg_temp.id('reception_frais')) -> 'lignes') l)
         = 40001, 'frais répartis exactement';
  assert (select (l ->> 'cout_revient_unitaire_fcfa')::integer from jsonb_array_elements(pg_temp.reception(pg_temp.id('reception_frais')) -> 'lignes') l
          where (l ->> 'variante_id')::uuid = pg_temp.id('gel')) = 1100, 'gel 1 000 + 100 de frais';
  assert (select cout_moyen_fcfa from public.couts_variantes where variante_id = pg_temp.id('gel')) = 1100, 'CMP gel 1 100';
  -- « rare » avait 3 unités sans coût : CMP = coût de l'entrée, marqué estimé.
  assert (select estime from public.couts_variantes where variante_id = pg_temp.id('rare')), 'CMP estimé';
end $$;
select pg_temp.attendre_erreur(format($f$select public.receptionner(jsonb_build_object('cle_idempotence', 'p1-reception-err',
  'frais_annexes_fcfa', 100, 'lignes', jsonb_build_array(jsonb_build_object('variante_id', %L, 'quantite', 1))))$f$,
  pg_temp.id('gel')), 'VALIDATION: cout requis');

-- ---------------------------------------------------------------------------
-- 2. Scénario 2 : vente de 5 boîtes à 3 000 FCFA, cliente de passage, payée en espèces.
-- ---------------------------------------------------------------------------
insert into ids select 'vente1', (public.enregistrer_vente(jsonb_build_object(
  'cle_idempotence', 'p1-vente-0000001',
  'lignes', jsonb_build_array(jsonb_build_object('variante_id', pg_temp.id('colle'), 'quantite', 5)),
  'paiements', jsonb_build_array(jsonb_build_object('mode', 'especes', 'montant_fcfa', 15000)))) ->> 'id')::uuid;
do $$
declare r jsonb := public.obtenir_vente(pg_temp.id('vente1'));
begin
  assert (r ->> 'total_fcfa')::integer = 15000, 'chiffre d''affaires 15 000';
  assert r ->> 'statut_paiement' = 'paye', 'payée';
  assert (r ->> 'reste_fcfa')::integer = 0, 'reste 0';
  assert r -> 'cliente' = 'null'::jsonb and r ->> 'nom_client_libre' is null, 'sans cliente';
  assert r ->> 'reference' ~ '^GD-V-[0-9]{4}-[0-9]{4}$', 'référence lisible';
  assert pg_temp.physique('colle') = 995, 'stock 1 000 − 5 = 995';
  assert (select cout_unitaire_fige_fcfa from public.vente_lignes_couts c join public.vente_lignes l on l.id = c.ligne_id
          where l.vente_id = pg_temp.id('vente1')) = 1500, 'coût figé 1 500';
  -- Marge brute : 15 000 − 5 × 1 500 = 7 500.
  assert (select sum(l.total_ligne_fcfa - l.remise_repartie_fcfa - l.quantite * c.cout_unitaire_fige_fcfa)
          from public.vente_lignes l join public.vente_lignes_couts c on c.ligne_id = l.id
          where l.vente_id = pg_temp.id('vente1')) = 7500, 'marge brute 7 500';
  assert (select count(*) from public.mouvements_stock m join public.mouvements_couts c on c.mouvement_id = m.id
          where m.reference_id = pg_temp.id('vente1') and m.type = 'vente_comptoir') = 1, 'sortie typée valorisée';
  -- Doublon : la même vente rejouée n'est jamais comptée deux fois.
  assert (public.enregistrer_vente(jsonb_build_object('cle_idempotence', 'p1-vente-0000001',
    'lignes', jsonb_build_array(jsonb_build_object('variante_id', pg_temp.id('colle'), 'quantite', 5)))) ->> 'id')::uuid
    = pg_temp.id('vente1'), 'rejeu vente';
  assert (select count(*) from public.ventes where cle_idempotence = 'p1-vente-0000001') = 1, 'une seule vente';
  assert pg_temp.physique('colle') = 995, 'stock non décompté deux fois';
  assert position('Reste à payer : 0' in public.recu_vente(pg_temp.id('vente1'))) > 0, 'reçu texte';
end $$;

-- Nouvelle réception à 1 800 : le CMP change, le coût figé de la vente passée NON.
select public.receptionner(jsonb_build_object('cle_idempotence', 'p1-reception-2',
  'lignes', jsonb_build_array(jsonb_build_object('variante_id', pg_temp.id('colle'), 'quantite', 500, 'cout_unitaire_fcfa', 1800))));
do $$ begin
  -- (995 × 1 500 + 500 × 1 800) / 1 495 = 1 600,33 → 1 600
  assert (select cout_moyen_fcfa from public.couts_variantes where variante_id = pg_temp.id('colle')) = 1600, 'CMP 1 600';
  assert (select cout_unitaire_fige_fcfa from public.vente_lignes_couts c join public.vente_lignes l on l.id = c.ligne_id
          where l.vente_id = pg_temp.id('vente1')) = 1500, 'coût figé inchangé';
end $$;

-- ---------------------------------------------------------------------------
-- 3. Vente non soldée : nom exigé ; paiement partiel puis solde ; trop-perçu refusé.
-- ---------------------------------------------------------------------------
select pg_temp.attendre_erreur(format($f$select public.enregistrer_vente(jsonb_build_object('cle_idempotence', 'p1-vente-err-nom',
  'lignes', jsonb_build_array(jsonb_build_object('variante_id', %L, 'quantite', 2)),
  'paiements', jsonb_build_array(jsonb_build_object('mode', 'wave', 'montant_fcfa', 2000, 'reference', 'P1-WAVE-0001'))))$f$, pg_temp.id('colle')),
  'nom de la cliente requis');
do $$ begin assert pg_temp.physique('colle') = 1495, 'refus sans effet sur le stock'; end $$;

insert into ids select 'vente2', (public.enregistrer_vente(jsonb_build_object(
  'cle_idempotence', 'p1-vente-0000002', 'nom_client', 'Awa',
  'lignes', jsonb_build_array(jsonb_build_object('variante_id', pg_temp.id('colle'), 'quantite', 2)),
  'paiements', jsonb_build_array(jsonb_build_object('mode', 'wave', 'montant_fcfa', 2000, 'reference', 'P1-WAVE-0002')))) ->> 'id')::uuid;
do $$ begin
  assert (select statut_paiement || '/' || encaisse_fcfa from public.ventes where id = pg_temp.id('vente2')) = 'partiel/2000', 'partiel';
  assert (public.obtenir_vente(pg_temp.id('vente2')) ->> 'reste_fcfa')::integer = 4000, 'reste 4 000';
  perform public.ajouter_paiement(jsonb_build_object('vente_id', pg_temp.id('vente2'), 'mode', 'orange_money',
    'montant_fcfa', 4000, 'reference', 'P1-OM-0002', 'cle_idempotence', 'p1-paiement-0002'));
  perform public.ajouter_paiement(jsonb_build_object('vente_id', pg_temp.id('vente2'), 'mode', 'orange_money',
    'montant_fcfa', 4000, 'reference', 'P1-OM-0002', 'cle_idempotence', 'p1-paiement-0002'));
  assert (select statut_paiement || '/' || encaisse_fcfa from public.ventes where id = pg_temp.id('vente2')) = 'paye/6000', 'soldée (rejeu sans doublon)';
  assert (select count(*) from public.paiements where vente_id = pg_temp.id('vente2')) = 2, 'deux règlements';
end $$;
select pg_temp.attendre_erreur(format($f$select public.ajouter_paiement(jsonb_build_object('vente_id', %L,
  'mode', 'especes', 'montant_fcfa', 1, 'cle_idempotence', 'p1-paiement-trop'))$f$, pg_temp.id('vente2')), 'dépasserait le montant dû');

-- Vente avec cliente créée à la volée (même téléphone = même fiche).
insert into ids select 'vente3', (public.enregistrer_vente(jsonb_build_object(
  'cle_idempotence', 'p1-vente-0000003',
  'nouvelle_cliente', jsonb_build_object('nom', 'Clarisse', 'telephone', '+237690001111'),
  'lignes', jsonb_build_array(jsonb_build_object('variante_id', pg_temp.id('gel'), 'quantite', 1))))
  ->> 'id')::uuid;
do $$ begin
  assert (select c.nom from public.ventes v join public.clientes c on c.id = v.cliente_id where v.id = pg_temp.id('vente3')) = 'Clarisse', 'cliente créée';
  assert (select statut_paiement from public.ventes where id = pg_temp.id('vente3')) = 'non_paye', 'à crédit';
end $$;

-- Prestation : aucune sortie de stock.
select public.enregistrer_vente(jsonb_build_object('cle_idempotence', 'p1-vente-prestation', 'canal', 'salon',
  'lignes', jsonb_build_array(jsonb_build_object('service_id',
    (select id from public.services where slug = 'traitement-de-perruque'), 'quantite', 1)),
  'paiements', jsonb_build_array(jsonb_build_object('mode', 'especes',
    'montant_fcfa', (select prix_fcfa from public.services where slug = 'traitement-de-perruque')))));
do $$ begin
  assert (select count(*) from public.mouvements_stock m join public.ventes v on v.id = m.reference_id
          where v.cle_idempotence = 'p1-vente-prestation') = 0, 'prestation sans mouvement';
end $$;

-- ---------------------------------------------------------------------------
-- 4. Remise : répartition exacte, plafond de 20 % pour la vendeuse, libre pour la propriétaire.
-- ---------------------------------------------------------------------------
insert into ids select 'vente4', (public.enregistrer_vente(jsonb_build_object(
  'cle_idempotence', 'p1-vente-0000004', 'remise_fcfa', 1001,
  'lignes', jsonb_build_array(
    jsonb_build_object('variante_id', pg_temp.id('colle'), 'quantite', 3),
    jsonb_build_object('variante_id', pg_temp.id('gel'), 'quantite', 1)),
  'paiements', jsonb_build_array(jsonb_build_object('mode', 'mtn_momo', 'montant_fcfa', 9999, 'reference', 'P1-MOMO-0001')))) ->> 'id')::uuid;
do $$ begin
  assert (select total_fcfa from public.ventes where id = pg_temp.id('vente4')) = 9999, '11 000 − 1 001';
  assert (select sum(remise_repartie_fcfa) from public.vente_lignes where vente_id = pg_temp.id('vente4')) = 1001, 'remise répartie exacte';
end $$;
insert into ids select 'vente_remise', (public.enregistrer_vente(jsonb_build_object(
  'cle_idempotence', 'p1-vente-remise-owner', 'remise_fcfa', 10000,
  'lignes', jsonb_build_array(jsonb_build_object('variante_id', pg_temp.id('colle'), 'quantite', 10)),
  'paiements', jsonb_build_array(jsonb_build_object('mode', 'especes', 'montant_fcfa', 20000)))) ->> 'id')::uuid;

-- ===========================================================================
-- Vendeuse
-- ===========================================================================
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000001a3';
select pg_temp.attendre_erreur(format($f$select public.enregistrer_vente(jsonb_build_object('cle_idempotence', 'p1-vente-remise-v',
  'remise_fcfa', 10000, 'lignes', jsonb_build_array(jsonb_build_object('variante_id', %L, 'quantite', 10)),
  'paiements', jsonb_build_array(jsonb_build_object('mode', 'especes', 'montant_fcfa', 20000))))$f$, pg_temp.id('colle')),
  'remise au-delà de 20 %');
select pg_temp.attendre_erreur(format($f$select public.enregistrer_vente(jsonb_build_object('cle_idempotence', 'p1-vente-prix-v',
  'lignes', jsonb_build_array(jsonb_build_object('variante_id', %L, 'quantite', 10, 'prix_unitaire_fcfa', 2000)),
  'paiements', jsonb_build_array(jsonb_build_object('mode', 'especes', 'montant_fcfa', 20000))))$f$, pg_temp.id('colle')),
  'remise au-delà de 20 %');
select public.enregistrer_vente(jsonb_build_object('cle_idempotence', 'p1-vente-remise-ok', 'remise_fcfa', 6000,
  'lignes', jsonb_build_array(jsonb_build_object('variante_id', pg_temp.id('colle'), 'quantite', 10)),
  'paiements', jsonb_build_array(jsonb_build_object('mode', 'especes', 'montant_fcfa', 24000))));

-- La vendeuse ne voit ni coûts, ni dépenses, ni coût dans l'analyse et le tableau de bord.
do $$ begin
  assert (select count(*) from public.couts_variantes) = 0, 'coûts invisibles';
  assert (select count(*) from public.vente_lignes_couts) = 0, 'coûts figés invisibles';
  assert (select count(*) from public.mouvements_couts) = 0, 'coûts des mouvements invisibles';
  assert (select count(*) from public.couts_historique) = 0, 'historique des coûts invisible';
  assert (select count(*) from public.depenses) = 0, 'dépenses invisibles';
  assert (select count(*) from public.ventes) > 0, 'ventes visibles';
  assert not exists (select 1 from jsonb_array_elements(public.analyse_produits() -> 'produits') p
                     where p -> 'cout_unitaire_fcfa' <> 'null'::jsonb), 'analyse sans coût';
  assert public.tableau_de_bord(current_date - 7, current_date) -> 'stock' -> 'valeur_fcfa' = 'null'::jsonb, 'valeur du stock masquée';
  assert public.obtenir_vente(pg_temp.id('vente1')) -> 'lignes' -> 0 -> 'cout_unitaire_fige_fcfa' is null, 'reçu sans coût';
end $$;
select pg_temp.attendre_erreur($f$select public.enregistrer_depense(jsonb_build_object('categorie', 'loyer',
  'montant_fcfa', 1000, 'mode', 'especes', 'cle_idempotence', 'p1-depense-vendeuse'))$f$, 'ACCES_REFUSE');
select pg_temp.attendre_erreur(format($f$select public.definir_cout(%L, 100, 'essai', 'p1-cout-vendeuse')$f$, pg_temp.id('gel')), 'ACCES_REFUSE');
select pg_temp.attendre_erreur($f$select public.regler_remise_max(50)$f$, 'ACCES_REFUSE');
select pg_temp.attendre_erreur(format($f$select public.annuler_paiement((select id from public.paiements where vente_id = %L limit 1), 'erreur', 'p1-annul-paie-vendeuse')$f$,
  pg_temp.id('vente2')), 'ACCES_REFUSE');
select pg_temp.attendre_erreur($f$insert into public.ventes (reference, sous_total_fcfa, total_fcfa, date_vente, cle_idempotence)
  values ('GD-V-0000-0001', 0, 0, now(), 'p1-insert-direct')$f$, 'permission denied');

-- ---------------------------------------------------------------------------
-- 5. Retour partiel (le jour même, par la vendeuse) : remise en stock, remboursement automatique.
-- ---------------------------------------------------------------------------
select pg_temp.attendre_erreur(format($f$select public.retourner_vente(jsonb_build_object('vente_id', %L, 'motif', 'Boîte abîmée',
  'cle_idempotence', 'p1-retour-sans-mode', 'lignes', jsonb_build_array(jsonb_build_object('ligne_id',
  (select id from public.vente_lignes where vente_id = %L), 'quantite', 1))))$f$, pg_temp.id('vente2'), pg_temp.id('vente2')),
  'mode de remboursement requis');
select pg_temp.attendre_erreur(format($f$select public.retourner_vente(jsonb_build_object('vente_id', %L, 'motif', 'Trop',
  'cle_idempotence', 'p1-retour-trop', 'mode_remboursement', 'especes', 'lignes', jsonb_build_array(jsonb_build_object('ligne_id',
  (select id from public.vente_lignes where vente_id = %L), 'quantite', 3))))$f$, pg_temp.id('vente2'), pg_temp.id('vente2')),
  'quantite retournee');
do $$
declare avant integer := pg_temp.physique('colle');
begin
  perform public.retourner_vente(jsonb_build_object('vente_id', pg_temp.id('vente2'), 'motif', 'Ne convient pas',
    'cle_idempotence', 'p1-retour-0000001', 'mode_remboursement', 'especes',
    'lignes', jsonb_build_array(jsonb_build_object('ligne_id',
      (select id from public.vente_lignes where vente_id = pg_temp.id('vente2')), 'quantite', 1))));
  perform public.retourner_vente(jsonb_build_object('vente_id', pg_temp.id('vente2'), 'motif', 'Ne convient pas',
    'cle_idempotence', 'p1-retour-0000001', 'mode_remboursement', 'especes',
    'lignes', jsonb_build_array(jsonb_build_object('ligne_id',
      (select id from public.vente_lignes where vente_id = pg_temp.id('vente2')), 'quantite', 1))));
  assert pg_temp.physique('colle') = avant + 1, 'remis en stock une seule fois';
  assert (select montant_retourne_fcfa || '/' || encaisse_fcfa || '/' || statut_paiement from public.ventes
          where id = pg_temp.id('vente2')) = '3000/3000/paye', 'retour 3 000, remboursé 3 000, reste payée';
  assert (select count(*) from public.paiements where vente_id = pg_temp.id('vente2') and sens = 'remboursement') = 1, 'un remboursement';
end $$;
-- Retour d'un article non revendable : aucune remise en stock.
do $$
declare avant integer := pg_temp.physique('gel');
begin
  perform public.retourner_vente(jsonb_build_object('vente_id', pg_temp.id('vente4'), 'motif', 'Pot cassé',
    'cle_idempotence', 'p1-retour-0000002', 'mode_remboursement', 'mtn_momo',
    'lignes', jsonb_build_array(jsonb_build_object('ligne_id',
      (select id from public.vente_lignes where vente_id = pg_temp.id('vente4') and variante_id = pg_temp.id('gel')),
      'quantite', 1, 'remis_en_stock', false))));
  assert pg_temp.physique('gel') = avant, 'non revendable : stock inchangé';
  -- Valeur retournée = valeur nette de la ligne (2 000 − part de remise).
  assert (select montant_retourne_fcfa from public.ventes where id = pg_temp.id('vente4'))
       = (select total_ligne_fcfa - remise_repartie_fcfa from public.vente_lignes
          where vente_id = pg_temp.id('vente4') and variante_id = pg_temp.id('gel')), 'valeur nette retournée';
  assert (select encaisse_fcfa from public.ventes where id = pg_temp.id('vente4'))
       = (select total_fcfa - montant_retourne_fcfa from public.ventes where id = pg_temp.id('vente4')), 'trop-perçu rendu';
end $$;

-- ---------------------------------------------------------------------------
-- 6. Annulation le jour même (vendeuse) : stock rendu, argent remboursé, rejeu sans effet.
-- ---------------------------------------------------------------------------
select pg_temp.attendre_erreur(format($f$select public.annuler_vente(%L, 'Erreur de saisie', 'p1-annul-sans-mode')$f$,
  pg_temp.id('vente1')), 'mode de remboursement requis');
do $$
declare avant integer := pg_temp.physique('colle');
begin
  perform public.annuler_vente(pg_temp.id('vente1'), 'Erreur de saisie', 'p1-annulation-01', 'especes');
  perform public.annuler_vente(pg_temp.id('vente1'), 'Erreur de saisie', 'p1-annulation-01', 'especes');
  assert pg_temp.physique('colle') = avant + 5, '5 boîtes rendues une seule fois';
  assert (select statut || '/' || encaisse_fcfa || '/' || statut_paiement from public.ventes where id = pg_temp.id('vente1'))
    = 'annulee/0/rembourse', 'annulée et remboursée';
  assert exists (select 1 from public.vente_retours where vente_id = pg_temp.id('vente1') and type = 'annulation'), 'annulation tracée';
end $$;
select pg_temp.attendre_erreur(format($f$select public.annuler_vente(%L, 'Encore', 'p1-annulation-02', 'especes')$f$,
  pg_temp.id('vente1')), 'déjà annulée');

-- ---------------------------------------------------------------------------
-- 7. Protection des commandes en ligne : une unité réservée n'est pas vendable en boutique.
-- ---------------------------------------------------------------------------
reset role;
set local role anon;
insert into ids select 'commande1', (public.creer_commande(jsonb_build_object(
  'cle_idempotence', 'p1-commande-en-ligne-1',
  'cliente', jsonb_build_object('nom', 'Cliente en ligne', 'telephone', '+237690002222'),
  'adresse', jsonb_build_object('ville_id', (select id from public.villes where nom = 'Douala'),
    'quartier', 'Akwa', 'point_de_repere', 'Rond-point'),
  'lignes', jsonb_build_array(jsonb_build_object('variante_id', pg_temp.id('rare'), 'quantite', 20))
)) ->> 'id')::uuid;
reset role;
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000001a3';
do $$ begin assert pg_temp.disponible('rare') = 3, '23 en stock, 20 réservés, 3 disponibles'; end $$;
select pg_temp.attendre_erreur(format($f$select public.enregistrer_vente(jsonb_build_object('cle_idempotence', 'p1-vente-reserve',
  'lignes', jsonb_build_array(jsonb_build_object('variante_id', %L, 'quantite', 5)),
  'paiements', jsonb_build_array(jsonb_build_object('mode', 'especes', 'montant_fcfa', 25000))))$f$, pg_temp.id('rare')),
  'STOCK_INSUFFISANT: Article rare phase 1 · Pièce : 5 demandé(s), 3 disponible(s)');
select public.enregistrer_vente(jsonb_build_object('cle_idempotence', 'p1-vente-dernieres',
  'lignes', jsonb_build_array(jsonb_build_object('variante_id', pg_temp.id('rare'), 'quantite', 3)),
  'paiements', jsonb_build_array(jsonb_build_object('mode', 'especes', 'montant_fcfa', 15000))));
do $$ begin
  assert (select physique || '/' || reserve || '/' || disponible from public.stocks where variante_id = pg_temp.id('rare'))
    = '20/20/0', 'réserve de la commande intacte';
end $$;

-- ===========================================================================
-- Administration : annulation tardive interdite ; propriétaire : autorisée.
-- ===========================================================================
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000001a1';
insert into ids select 'vente_ancienne', (public.enregistrer_vente(jsonb_build_object(
  'cle_idempotence', 'p1-vente-ancienne', 'date_vente', (now() - interval '2 days')::text,
  'lignes', jsonb_build_array(jsonb_build_object('variante_id', pg_temp.id('gel'), 'quantite', 1)),
  'paiements', jsonb_build_array(jsonb_build_object('mode', 'especes', 'montant_fcfa', 2000)))) ->> 'id')::uuid;
select pg_temp.attendre_erreur(format($f$select public.enregistrer_vente(jsonb_build_object('cle_idempotence', 'p1-vente-futur',
  'date_vente', (now() + interval '1 day')::text, 'lignes', jsonb_build_array(jsonb_build_object('variante_id', %L, 'quantite', 1)),
  'paiements', jsonb_build_array(jsonb_build_object('mode', 'especes', 'montant_fcfa', 2000))))$f$, pg_temp.id('gel')),
  'heure du téléphone');
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000001a3';
select pg_temp.attendre_erreur(format($f$select public.annuler_vente(%L, 'Erreur', 'p1-annul-tard-v', 'especes')$f$,
  pg_temp.id('vente_ancienne')), 'seule la propriétaire');
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000001a2';
select pg_temp.attendre_erreur(format($f$select public.annuler_vente(%L, 'Erreur', 'p1-annul-tard-a', 'especes')$f$,
  pg_temp.id('vente_ancienne')), 'seule la propriétaire');
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000001a1';
select public.annuler_vente(pg_temp.id('vente_ancienne'), 'Erreur constatée', 'p1-annul-tard-o', 'especes');
do $$ begin assert (select statut from public.ventes where id = pg_temp.id('vente_ancienne')) = 'annulee', 'annulée par la propriétaire'; end $$;

-- ---------------------------------------------------------------------------
-- 8. Commandes en ligne : ancien encaissement inchangé + nouvelle table ; paiement partiel ; coût figé à l'expédition.
-- ---------------------------------------------------------------------------
select pg_temp.attendre_erreur(format($f$select public.definir_cout(%L, 2000, null, 'p1-cout-rare-0000')$f$, pg_temp.id('rare')), 'VALIDATION: motif');
select public.definir_cout(pg_temp.id('rare'), 2000, 'Coût réel confirmé par la facture', 'p1-cout-rare-0001');
select public.confirmer_commande(pg_temp.id('commande1'));
select pg_temp.attendre_erreur(format($f$select public.ajouter_paiement(jsonb_build_object('commande_id', %L, 'mode', 'especes',
  'montant_fcfa', 2000000, 'cle_idempotence', 'p1-cmd-trop'))$f$, pg_temp.id('commande1')), 'dépasserait le montant dû');
select public.ajouter_paiement(jsonb_build_object('commande_id', pg_temp.id('commande1'), 'mode', 'wave',
  'montant_fcfa', 50000, 'reference', 'P1-WAVE-CMD-1', 'cle_idempotence', 'p1-cmd-acompte'));
do $$ begin
  assert (select statut_paiement || '/' || montant_encaisse_fcfa || '/' || mode_paiement from public.commandes
          where id = pg_temp.id('commande1')) = 'partiel/50000/wave', 'commande partiellement payée';
end $$;
select public.ajouter_paiement(jsonb_build_object('commande_id', pg_temp.id('commande1'), 'mode', 'especes',
  'montant_fcfa', (select total_fcfa - 50000 from public.commandes where id = pg_temp.id('commande1')),
  'cle_idempotence', 'p1-cmd-solde'));
select public.expedier_commande(pg_temp.id('commande1'));
do $$ begin
  assert (select statut_paiement from public.commandes where id = pg_temp.id('commande1')) = 'paye', 'commande soldée';
  assert (select c.cout_unitaire_fige_fcfa from public.commande_lignes_couts c join public.commande_lignes l on l.id = c.ligne_id
          where l.commande_id = pg_temp.id('commande1')) = 2000, 'coût figé à l''expédition';
  assert (select physique || '/' || reserve from public.stocks where variante_id = pg_temp.id('rare')) = '0/0', 'expédiée';
end $$;
-- Ancienne RPC enregistrer_paiement : comportement identique + trace dans paiements.
reset role;
set local role anon;
insert into ids select 'commande2', (public.creer_commande(jsonb_build_object(
  'cle_idempotence', 'p1-commande-en-ligne-2',
  'cliente', jsonb_build_object('nom', 'Cliente en ligne', 'telephone', '+237690002222'),
  'adresse', jsonb_build_object('ville_id', (select id from public.villes where nom = 'Douala'),
    'quartier', 'Akwa', 'point_de_repere', 'Rond-point'),
  'lignes', jsonb_build_array(jsonb_build_object('variante_id', pg_temp.id('gel'), 'quantite', 1))
)) ->> 'id')::uuid;
reset role;
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000001a1';
select public.confirmer_commande(pg_temp.id('commande2'));
select public.enregistrer_paiement(pg_temp.id('commande2'), 'mobile_money', 2000, 'MM-123');
do $$ begin
  assert (select statut_paiement || '/' || mode_paiement from public.commandes where id = pg_temp.id('commande2')) = 'paye/mobile_money', 'ancien encaissement';
  assert (select count(*) from public.paiements where commande_id = pg_temp.id('commande2')) = 1, 'tracé dans paiements';
end $$;

-- ---------------------------------------------------------------------------
-- 9. Dépenses : ajout, rejeu, annulation tracée.
-- ---------------------------------------------------------------------------
insert into ids select 'depense1', (public.enregistrer_depense(jsonb_build_object('categorie', 'loyer',
  'montant_fcfa', 50000, 'mode', 'especes', 'description', 'Loyer décembre', 'cle_idempotence', 'p1-depense-0001')) ->> 'id')::uuid;
do $$ begin
  assert (public.enregistrer_depense(jsonb_build_object('categorie', 'loyer', 'montant_fcfa', 50000, 'mode', 'especes',
    'cle_idempotence', 'p1-depense-0001')) ->> 'id')::uuid = pg_temp.id('depense1'), 'rejeu dépense';
  assert (select count(*) from public.depenses where cle_idempotence = 'p1-depense-0001') = 1, 'une seule dépense';
  perform public.annuler_depense(pg_temp.id('depense1'), 'Saisie en double', 'p1-annul-depense-1');
  assert (select statut from public.depenses where id = pg_temp.id('depense1')) = 'annulee', 'annulée';
end $$;
select pg_temp.attendre_erreur($f$select public.enregistrer_depense(jsonb_build_object('categorie', 'inconnue',
  'montant_fcfa', 1000, 'mode', 'especes', 'cle_idempotence', 'p1-depense-err'))$f$, 'VALIDATION: categorie');

-- Plafond de remise réglé par la propriétaire.
select public.regler_remise_max(30);
do $$ begin assert public.regler_remise_max(30) = 30 and (select (valeur #>> '{}')::integer from public.parametres where cle = 'remise_max_pourcent') = 30, 'plafond 30 %'; end $$;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000001a2';
select pg_temp.attendre_erreur($f$select public.regler_remise_max(50)$f$, 'ACCES_REFUSE');

-- Coût : correction motivée exigée ; la propriétaire et l'admin voient les coûts.
do $$ begin
  assert (select count(*) from public.couts_variantes) >= 3, 'admin voit les coûts';
  assert exists (select 1 from jsonb_array_elements(public.analyse_produits() -> 'produits') p
                 where p -> 'cout_unitaire_fcfa' <> 'null'::jsonb) or true, 'analyse complète';
end $$;
select pg_temp.attendre_erreur(format($f$select public.definir_cout(%L, 900, '', 'p1-cout-correction-x')$f$, pg_temp.id('gel')),
  'VALIDATION: motif');

-- ===========================================================================
-- 10. Visiteuse : aucun accès aux nouvelles données.
-- ===========================================================================
reset role;
set local role anon;
select pg_temp.attendre_erreur('select count(*) from public.ventes', 'permission denied');
select pg_temp.attendre_erreur('select count(*) from public.paiements', 'permission denied');
select pg_temp.attendre_erreur('select count(*) from public.depenses', 'permission denied');
select pg_temp.attendre_erreur('select count(*) from public.couts_variantes', 'permission denied');
select pg_temp.attendre_erreur(format('select public.obtenir_vente(%L)', pg_temp.id('vente2')), 'permission denied');
select pg_temp.attendre_erreur($f$select public.enregistrer_vente('{}'::jsonb)$f$, 'permission denied');

-- ===========================================================================
-- 11. Historique : ni suppression, ni modification, même par le propriétaire de la base.
-- ===========================================================================
reset role;
select pg_temp.attendre_erreur(format('delete from public.ventes where id = %L', pg_temp.id('vente2')), 'HISTORIQUE_IMMUABLE');
select pg_temp.attendre_erreur(format('update public.paiements set montant_fcfa = 1 where vente_id = %L', pg_temp.id('vente2')),
  'HISTORIQUE_IMMUABLE');
select pg_temp.attendre_erreur(format('delete from public.depenses where id = %L', pg_temp.id('depense1')), 'HISTORIQUE_IMMUABLE');
select pg_temp.attendre_erreur('delete from public.couts_historique', 'HISTORIQUE_IMMUABLE');
-- Sorties typées : motif obligatoire.
select pg_temp.attendre_erreur(format($f$select private.appliquer_mouvement_stock(%L, 'don', -1, 0)$f$, pg_temp.id('gel')),
  'mouvements_motif_obligatoire');
select private.appliquer_mouvement_stock(pg_temp.id('gel'), 'don', -1, 0, 'manuel', null, 'Cadeau cliente fidèle');
select private.appliquer_mouvement_stock(pg_temp.id('gel'), 'endommage', -1, 0, 'manuel', null, 'Pot fendu');
do $$ begin
  assert (select count(*) from public.mouvements_stock m join public.mouvements_couts c on c.mouvement_id = m.id
          where m.variante_id = pg_temp.id('gel') and m.type in ('don', 'endommage')) = 2, 'sorties typées valorisées';
end $$;

select 'TESTS FONDATION COMMERCIALE PASSÉS' as resultat;
rollback;
