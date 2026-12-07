#!/usr/bin/env bash
# Deux commandes simultanées sur la DERNIÈRE unité : une seule doit réussir.
# Appelé par scripts/test-db.sh avec la commande psql en argument.
set -euo pipefail
PSQL=("$@")
"${PSQL[@]}" <<'SQL'
insert into public.produits (sku, slug, nom, categorie_id, type, prix_fcfa, publie)
select 'TEST-DERNIER', 'test-dernier', 'Produit test dernière unité', id, 'produit', 1000, true
from public.categories where slug = 'coiffage';
insert into public.variantes (produit_id, sku, libelle)
select id, 'TEST-DERNIER-1', 'Unique' from public.produits where sku = 'TEST-DERNIER';
select private.appliquer_mouvement_stock(id, 'entree', 1, 0, 'manuel', null, null, 'test-dernier-entree')
from public.variantes where sku = 'TEST-DERNIER-1';
SQL
commande() {
  "${PSQL[@]}" -t -A <<SQL 2>&1 || true
set role anon;
select public.creer_commande(jsonb_build_object(
  'cle_idempotence', 'test-concurrence-$1',
  'cliente', jsonb_build_object('nom', 'Cliente $1', 'telephone', '+23769000030$1'),
  'adresse', jsonb_build_object('ville_id', (select id from public.villes where nom = 'Douala'),
    'quartier', 'Akwa', 'point_de_repere', 'Rond-point'),
  'lignes', jsonb_build_array(jsonb_build_object(
    'variante_id', (select id from public.variantes where sku = 'TEST-DERNIER-1'), 'quantite', 1))
)) ->> 'reference';
SQL
}
commande 1 > /tmp/gd-concurrence-1 & commande 2 > /tmp/gd-concurrence-2 & wait
succes=$(grep -lE '^GD-' /tmp/gd-concurrence-1 /tmp/gd-concurrence-2 | wc -l)
refus=$(grep -l 'STOCK_INSUFFISANT' /tmp/gd-concurrence-1 /tmp/gd-concurrence-2 | wc -l)
etat=$("${PSQL[@]}" -t -A -c "select physique || '/' || reserve from public.stocks s join public.variantes v on v.id = s.variante_id where v.sku = 'TEST-DERNIER-1'")
rm -f /tmp/gd-concurrence-1 /tmp/gd-concurrence-2
if [ "$succes" = 1 ] && [ "$refus" = 1 ] && [ "$etat" = "1/1" ]; then
  echo " TEST CONCURRENCE PASSÉ (1 commande acceptée, 1 refusée, stock 1/1)"
else
  echo " ECHEC concurrence : succès=$succes refus=$refus stock=$etat" >&2
  exit 1
fi

# Deux réservations simultanées du MÊME créneau : une seule doit réussir
# (la contrainte d'exclusion tranche, même si les deux ont vu le créneau libre).
# Services à créneau archivés en production : restaurés pour tester le moteur d'agenda.
"${PSQL[@]}" -c "update public.services set publie = true, archive_at = null where slug = 'pose-de-cils'" >/dev/null
CRENEAU=$("${PSQL[@]}" -t -A -c "select min(c) from public.creneaux_disponibles((select id from public.services where slug = 'pose-de-cils'), (now() at time zone 'Africa/Douala')::date + 7, (now() at time zone 'Africa/Douala')::date + 13) c")
reservation() {
  "${PSQL[@]}" -t -A <<SQL 2>&1 || true
set role anon;
select public.reserver_rendez_vous(jsonb_build_object(
  'cle_idempotence', 'test-concurrence-rdv-$1',
  'service_id', (select id from public.services where slug = 'pose-de-cils'),
  'debut', '$CRENEAU',
  'cliente', jsonb_build_object('nom', 'Cliente $1', 'telephone', '+23769000050$1')
)) ->> 'reference';
SQL
}
reservation 1 > /tmp/gd-rdv-1 & reservation 2 > /tmp/gd-rdv-2 & wait
succes=$(grep -lE '^RDV-' /tmp/gd-rdv-1 /tmp/gd-rdv-2 | wc -l)
refus=$(grep -l 'CRENEAU_INDISPONIBLE' /tmp/gd-rdv-1 /tmp/gd-rdv-2 | wc -l)
rm -f /tmp/gd-rdv-1 /tmp/gd-rdv-2
if [ "$succes" = 1 ] && [ "$refus" = 1 ]; then
  echo " TEST CONCURRENCE RENDEZ-VOUS PASSÉ (1 réservation acceptée, 1 refusée)"
else
  echo " ECHEC concurrence rendez-vous : succès=$succes refus=$refus" >&2
  exit 1
fi

# Une réservation et un blocage SIMULTANÉS sur la même plage : jamais les deux.
"${PSQL[@]}" <<'SQL'
insert into auth.users (id, email) values ('00000000-0000-0000-0000-00000000c0c0', 'ventes-course@test.local') on conflict do nothing;
insert into public.profiles (id, nom, role) values ('00000000-0000-0000-0000-00000000c0c0', 'Ventes', 'ventes') on conflict do nothing;
SQL
CRENEAU2=$("${PSQL[@]}" -t -A -c "select max(c) from public.creneaux_disponibles((select id from public.services where slug = 'pose-de-cils'), (now() at time zone 'Africa/Douala')::date + 7, (now() at time zone 'Africa/Douala')::date + 13) c")
reserve() {
  "${PSQL[@]}" -t -A <<SQL 2>&1 || true
set role anon;
select public.reserver_rendez_vous(jsonb_build_object(
  'cle_idempotence', 'test-course-blocage-1',
  'service_id', (select id from public.services where slug = 'pose-de-cils'),
  'debut', '$CRENEAU2',
  'cliente', jsonb_build_object('nom', 'Cliente course', 'telephone', '+237690000777')
)) ->> 'reference';
SQL
}
bloque() {
  "${PSQL[@]}" -t -A <<SQL 2>&1 || true
set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000c0c0';
select 'BLOC-' || public.bloquer_creneau('$CRENEAU2'::timestamptz, '$CRENEAU2'::timestamptz + interval '1 hour', 'Course');
SQL
}
reserve > /tmp/gd-course-1 & bloque > /tmp/gd-course-2 & wait
rdv=$(grep -cE '^RDV-' /tmp/gd-course-1 || true)
bloc=$(grep -cE '^BLOC-' /tmp/gd-course-2 || true)
rm -f /tmp/gd-course-1 /tmp/gd-course-2
if [ $((rdv + bloc)) = 1 ]; then
  echo " TEST CONCURRENCE BLOCAGE PASSÉ (réservation=$rdv, blocage=$bloc : jamais les deux)"
else
  echo " ECHEC course blocage : réservation=$rdv blocage=$bloc" >&2
  exit 1
fi

# Phase 1 — Ventes en boutique simultanées sur la DERNIÈRE unité : une seule réussit,
# puis une vente en boutique et une commande en ligne simultanées : jamais les deux.
"${PSQL[@]}" <<'SQL'
insert into auth.users (id, email) values ('00000000-0000-0000-0000-00000000c0c1', 'vendeuse-course@test.local') on conflict do nothing;
insert into public.profiles (id, nom, role) values ('00000000-0000-0000-0000-00000000c0c1', 'Vendeuse', 'ventes') on conflict do nothing;
insert into public.produits (sku, slug, nom, categorie_id, type, prix_fcfa, publie)
select s, lower(s), 'Produit test ' || s, (select id from public.categories where slug = 'coiffage'), 'produit', 1000, true
from unnest(array['TEST-COMPTOIR', 'TEST-MIXTE']) s;
insert into public.variantes (produit_id, sku, libelle)
select id, sku || '-1', 'Unique' from public.produits where sku in ('TEST-COMPTOIR', 'TEST-MIXTE');
select private.appliquer_mouvement_stock(id, 'entree', 1, 0, 'manuel', null, null, 'test-entree-' || sku)
from public.variantes where sku in ('TEST-COMPTOIR-1', 'TEST-MIXTE-1');
SQL
vente() {
  "${PSQL[@]}" -t -A <<SQL 2>&1 || true
set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000c0c1';
select public.enregistrer_vente(jsonb_build_object(
  'cle_idempotence', 'test-concurrence-vente-$1',
  'lignes', jsonb_build_array(jsonb_build_object(
    'variante_id', (select id from public.variantes where sku = '$2'), 'quantite', 1)),
  'paiements', jsonb_build_array(jsonb_build_object('mode', 'especes', 'montant_fcfa', 1000))
)) ->> 'reference';
SQL
}
vente 1 TEST-COMPTOIR-1 > /tmp/gd-vente-1 & vente 2 TEST-COMPTOIR-1 > /tmp/gd-vente-2 & wait
succes=$(grep -lE '^GD-V-' /tmp/gd-vente-1 /tmp/gd-vente-2 | wc -l)
refus=$(grep -l 'STOCK_INSUFFISANT' /tmp/gd-vente-1 /tmp/gd-vente-2 | wc -l)
etat=$("${PSQL[@]}" -t -A -c "select physique || '/' || reserve from public.stocks s join public.variantes v on v.id = s.variante_id where v.sku = 'TEST-COMPTOIR-1'")
rm -f /tmp/gd-vente-1 /tmp/gd-vente-2
if [ "$succes" = 1 ] && [ "$refus" = 1 ] && [ "$etat" = "0/0" ]; then
  echo " TEST CONCURRENCE VENTE BOUTIQUE PASSÉ (1 vente acceptée, 1 refusée, stock 0/0)"
else
  echo " ECHEC concurrence vente boutique : succès=$succes refus=$refus stock=$etat" >&2
  exit 1
fi
commande_mixte() {
  "${PSQL[@]}" -t -A <<SQL 2>&1 || true
set role anon;
select public.creer_commande(jsonb_build_object(
  'cle_idempotence', 'test-concurrence-mixte',
  'cliente', jsonb_build_object('nom', 'Cliente mixte', 'telephone', '+237690000888'),
  'adresse', jsonb_build_object('ville_id', (select id from public.villes where nom = 'Douala'),
    'quartier', 'Akwa', 'point_de_repere', 'Rond-point'),
  'lignes', jsonb_build_array(jsonb_build_object(
    'variante_id', (select id from public.variantes where sku = 'TEST-MIXTE-1'), 'quantite', 1))
)) ->> 'reference';
SQL
}
vente 3 TEST-MIXTE-1 > /tmp/gd-mixte-1 & commande_mixte > /tmp/gd-mixte-2 & wait
vendu=$(grep -cE '^GD-V-' /tmp/gd-mixte-1 || true)
commande=$(grep -cE '^GD-' /tmp/gd-mixte-2 || true)
etat=$("${PSQL[@]}" -t -A -c "select physique || '/' || reserve from public.stocks s join public.variantes v on v.id = s.variante_id where v.sku = 'TEST-MIXTE-1'")
rm -f /tmp/gd-mixte-1 /tmp/gd-mixte-2
attendu=$([ "$vendu" = 1 ] && echo "0/0" || echo "1/1")
if [ $((vendu + commande)) = 1 ] && [ "$etat" = "$attendu" ]; then
  echo " TEST CONCURRENCE BOUTIQUE/EN LIGNE PASSÉ (vente=$vendu, commande=$commande, stock $etat : jamais les deux)"
else
  echo " ECHEC concurrence boutique/en ligne : vente=$vendu commande=$commande stock=$etat" >&2
  exit 1
fi

# Lot 2.0 — Versements simultanés sur une même commande en ligne (double clic, deux téléphones) :
# même clé → un seul versement ; même référence Wave → un seul ; deux versements dépassant le dû → un seul.
"${PSQL[@]}" >/dev/null <<'SQL'
insert into public.produits (sku, slug, nom, categorie_id, type, prix_fcfa, publie)
select 'TEST-VERSEMENT', 'test-versement', 'Produit test versements', id, 'produit', 10000, true
from public.categories where slug = 'coiffage';
insert into public.variantes (produit_id, sku, libelle)
select id, 'TEST-VERSEMENT-1', 'Unique' from public.produits where sku = 'TEST-VERSEMENT';
select private.appliquer_mouvement_stock(id, 'entree', 3, 0, 'manuel', null, null, 'test-entree-versement')
from public.variantes where sku = 'TEST-VERSEMENT-1';
set role anon;
select public.creer_commande(jsonb_build_object('cle_idempotence', 'test-concurrence-versement-' || n,
  'cliente', jsonb_build_object('nom', 'Cliente versement ' || n, 'telephone', '+23769000077' || n),
  'adresse', jsonb_build_object('ville_id', (select id from public.villes where nom = 'Douala'),
    'quartier', 'Akwa', 'point_de_repere', 'Rond-point'),
  'lignes', jsonb_build_array(jsonb_build_object(
    'variante_id', (select id from public.variantes where sku = 'TEST-VERSEMENT-1'), 'quantite', 1)))) ->> 'reference'
from generate_series(1, 3) n;
reset role;
set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000c0c1';
select public.confirmer_commande(id) from public.commandes where cle_idempotence like 'test-concurrence-versement-%';
SQL
verser() { # $1 n° de commande, $2 clé, $3 montant, $4 mode, $5 référence
  "${PSQL[@]}" -t -A <<SQL 2>&1 || true
set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000c0c1';
select 'OK-' || (public.ajouter_paiement(jsonb_build_object(
  'commande_id', (select id from public.commandes where cle_idempotence = 'test-concurrence-versement-$1'),
  'montant_fcfa', $3, 'mode', '$4', 'reference', nullif('$5', ''), 'cle_idempotence', '$2')) ->> 'statut_paiement');
SQL
}
nb_versements() {
  "${PSQL[@]}" -t -A -c "select count(*) from public.paiements p join public.commandes c on c.id = p.commande_id
    where c.cle_idempotence = 'test-concurrence-versement-$1' and p.statut = 'valide'"
}
verser 1 test-versement-double-clic 5000 especes '' > /tmp/gd-versement-1 &
verser 1 test-versement-double-clic 5000 especes '' > /tmp/gd-versement-2 & wait
verser 2 test-versement-wave-a 4000 wave WV-COURSE-1 > /tmp/gd-versement-3 &
verser 3 test-versement-wave-b 4000 wave wv-course-1 > /tmp/gd-versement-4 & wait
verser 2 test-versement-depasse-a 6000 especes '' > /tmp/gd-versement-5 &
verser 2 test-versement-depasse-b 6000 especes '' > /tmp/gd-versement-6 & wait
double=$(nb_versements 1)
wave=$(( $(nb_versements 2) + $(nb_versements 3) - $(grep -c '^OK-' /tmp/gd-versement-5 /tmp/gd-versement-6 | awk -F: '{s+=$2} END {print s}') ))
depasse=$(grep -h '^OK-' /tmp/gd-versement-5 /tmp/gd-versement-6 | wc -l)
total2=$("${PSQL[@]}" -t -A -c "select coalesce(sum(p.montant_fcfa), 0) from public.paiements p join public.commandes c on c.id = p.commande_id
  where c.cle_idempotence = 'test-concurrence-versement-2' and p.statut = 'valide'")
rm -f /tmp/gd-versement-[1-6]
if [ "$double" = 1 ] && [ "$wave" = 1 ] && [ "$depasse" -le 1 ] && [ "$total2" -le 10000 ]; then
  echo " TEST CONCURRENCE VERSEMENTS PASSÉ (double clic=$double, même référence Wave=$wave, reçu commande 2=$total2 ≤ 10000)"
else
  echo " ECHEC concurrence versements : double=$double wave=$wave dépassement=$depasse reçu=$total2" >&2
  exit 1
fi

# Lot 2.1 — Inventaire d'ouverture (en dernier : il remet tout le stock à zéro).
# Une commande pendant l'ouverture : jamais les deux (commande acceptée ET stock remis à zéro sous sa réservation).
# Deux ouvertures simultanées (deux appareils) : une seule séance, une seule remise à zéro par article.
"${PSQL[@]}" >/dev/null <<'SQL'
insert into auth.users (id, email) values ('00000000-0000-0000-0000-00000000c0c2', 'proprietaire-course@test.local') on conflict do nothing;
insert into public.profiles (id, nom, role) values ('00000000-0000-0000-0000-00000000c0c2', 'Propriétaire', 'owner') on conflict do nothing;
insert into public.produits (sku, slug, nom, categorie_id, type, prix_fcfa, publie)
select 'TEST-INVENTAIRE', 'test-inventaire', 'Produit test inventaire', id, 'produit', 1000, true
from public.categories where slug = 'coiffage';
insert into public.variantes (produit_id, sku, libelle)
select id, 'TEST-INVENTAIRE-1', 'Unique' from public.produits where sku = 'TEST-INVENTAIRE';
select private.appliquer_mouvement_stock(id, 'entree', 2, 0, 'manuel', null, null, 'test-entree-inventaire')
from public.variantes where sku = 'TEST-INVENTAIRE-1';
-- Les commandes des tests précédents sont annulées : l'inventaire exige qu'aucune ne soit en cours.
set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000c0c2';
select public.annuler_commande(id, 'Test : avant inventaire') from public.commandes where statut in ('nouvelle', 'confirmee');
SQL
ouvrir() {
  "${PSQL[@]}" -t -A <<SQL 2>&1 || true
set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000c0c2';
select 'OUVERT-' || (public.ouvrir_inventaire_ouverture('$1') ->> 'etat');
SQL
}
commander_inventaire() {
  "${PSQL[@]}" -t -A <<SQL 2>&1 || true
set role anon;
select public.creer_commande(jsonb_build_object('cle_idempotence', 'test-concurrence-inventaire',
  'cliente', jsonb_build_object('nom', 'Cliente inventaire', 'telephone', '+237690000990'),
  'adresse', jsonb_build_object('ville_id', (select id from public.villes where nom = 'Douala'), 'quartier', 'Akwa', 'point_de_repere', 'Rond-point'),
  'lignes', jsonb_build_array(jsonb_build_object('variante_id', (select id from public.variantes where sku = 'TEST-INVENTAIRE-1'), 'quantite', 1)))) ->> 'reference';
SQL
}
commander_inventaire > /tmp/gd-inventaire-1 & ouvrir test-ouverture-course-1 > /tmp/gd-inventaire-2 & wait
commande=$(grep -cE '^GD-' /tmp/gd-inventaire-1 || true)
ouverte=$(grep -c '^OUVERT-en_cours' /tmp/gd-inventaire-2 || true)
etat=$("${PSQL[@]}" -t -A -c "select physique || '/' || reserve from public.stocks s join public.variantes v on v.id = s.variante_id where v.sku = 'TEST-INVENTAIRE-1'")
attendu=$([ "$ouverte" = 1 ] && echo "0/0" || echo "2/1")
if [ $((commande + ouverte)) = 1 ] && [ "$etat" = "$attendu" ]; then
  premier="commande=$commande, ouverture=$ouverte, stock $etat"
else
  echo " ECHEC concurrence inventaire/commande : commande=$commande ouverture=$ouverte stock=$etat" >&2
  cat /tmp/gd-inventaire-1 /tmp/gd-inventaire-2 >&2; exit 1
fi
if [ "$commande" = 1 ]; then # la commande est passée d'abord : on l'annule, comme l'exige l'ouverture
  "${PSQL[@]}" >/dev/null <<'SQL'
set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000c0c2';
select public.annuler_commande(id, 'Test : avant inventaire') from public.commandes where cle_idempotence = 'test-concurrence-inventaire';
SQL
fi
ouvrir test-ouverture-course-2 > /tmp/gd-inventaire-3 & ouvrir test-ouverture-course-3 > /tmp/gd-inventaire-4 & wait
seances=$("${PSQL[@]}" -t -A -c "select count(*) from public.inventaire_ouverture")
doubles=$("${PSQL[@]}" -t -A -c "select count(*) from (select variante_id from public.mouvements_stock
  where cle_idempotence like 'inv-ouverture-zero:%' group by 1 having count(*) > 1) x")
reste=$("${PSQL[@]}" -t -A -c "select coalesce(sum(physique), 0) from public.stocks")
ok=$(cat /tmp/gd-inventaire-3 /tmp/gd-inventaire-4 | grep -c '^OUVERT-en_cours' || true)
rm -f /tmp/gd-inventaire-[1-4]
if [ "$seances" = 1 ] && [ "$doubles" = 0 ] && [ "$reste" = 0 ] && [ "$ok" = 2 ]; then
  echo " TEST CONCURRENCE INVENTAIRE D'OUVERTURE PASSÉ ($premier ; 2 ouvertures simultanées → 1 séance, 0 double remise à zéro, stock $reste)"
else
  echo " ECHEC concurrence inventaire : séances=$seances doubles=$doubles reste=$reste ouvertures=$ok" >&2
  exit 1
fi

# Lot 2.1 — pendant la séance : saisie du comptage et commande du même article au même instant.
# Soit la commande passe avant (article non compté : refusée), soit après (article compté : acceptée) ;
# jamais une réservation au-delà du stock compté, jamais de stock inventé.
saisir_inventaire() {
  "${PSQL[@]}" -t -A <<SQL 2>&1 || true
set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000c0c2';
select 'COMPTE-' || (public.saisir_inventaire_ouverture(jsonb_build_object('variante_id',
  (select id from public.variantes where sku = 'TEST-INVENTAIRE-1'), 'quantite', 2, 'cle_idempotence', 'test-saisie-course')) ->> 'statut');
SQL
}
commander_pendant() {
  "${PSQL[@]}" -t -A <<SQL 2>&1 || true
set role anon;
select public.creer_commande(jsonb_build_object('cle_idempotence', 'test-concurrence-saisie',
  'cliente', jsonb_build_object('nom', 'Cliente pendant inventaire', 'telephone', '+237690000991'),
  'adresse', jsonb_build_object('ville_id', (select id from public.villes where nom = 'Douala'), 'quartier', 'Akwa', 'point_de_repere', 'Rond-point'),
  'lignes', jsonb_build_array(jsonb_build_object('variante_id', (select id from public.variantes where sku = 'TEST-INVENTAIRE-1'), 'quantite', 1)))) ->> 'reference';
SQL
}
commander_pendant > /tmp/gd-inventaire-5 & saisir_inventaire > /tmp/gd-inventaire-6 & wait
commande=$(grep -cE '^GD-' /tmp/gd-inventaire-5 || true)
refus=$(grep -c 'STOCK_INSUFFISANT' /tmp/gd-inventaire-5 || true)
compte=$(grep -c '^COMPTE-inventorie' /tmp/gd-inventaire-6 || true)
etat=$("${PSQL[@]}" -t -A -c "select physique || '/' || reserve from public.stocks s join public.variantes v on v.id = s.variante_id where v.sku = 'TEST-INVENTAIRE-1'")
attendu=$([ "$commande" = 1 ] && echo "2/1" || echo "2/0")
if [ "$compte" = 1 ] && [ $((commande + refus)) = 1 ] && [ "$etat" = "$attendu" ]; then
  echo " TEST CONCURRENCE SAISIE/COMMANDE PENDANT L'INVENTAIRE PASSÉ (saisie=$compte, commande=$commande, refus=$refus, stock $etat)"
else
  echo " ECHEC concurrence saisie/commande : saisie=$compte commande=$commande refus=$refus stock=$etat" >&2
  cat /tmp/gd-inventaire-5 /tmp/gd-inventaire-6 >&2; exit 1
fi
rm -f /tmp/gd-inventaire-[5-6]
