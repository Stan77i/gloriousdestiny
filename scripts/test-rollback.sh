#!/usr/bin/env bash
# Vérifie que les retours arrière de la phase 1, des lots 2.0 et 2.1 et du lot caisse et statistiques ramènent exactement au schéma d'avant,
# que les anciens tests passent sur ce schéma, puis que les migrations se réappliquent.
# Prérequis : PostgreSQL 16+ local (comme scripts/test-db.sh).
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
PGBIN="${PGBIN:-$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | sort -V | tail -1)}"
WORK="$(mktemp -d)"
PORT="${PGPORT_TEST:-54332}"
PHASE='20261206100'
LOT20='20261207090000' # lot 2.0 (encaissements), appliqué après la phase 1
LOT21='20261208090000' # lot 2.1 (inventaire d'ouverture)
LOTCS='20261209090000' # prix de la caisse et ventes en boutique dans les statistiques
cleanup() { "$PGBIN/pg_ctl" -D "$WORK/data" -m immediate stop >/dev/null 2>&1 || true; rm -rf "$WORK"; }
trap cleanup EXIT
if [ "$(id -u)" = "0" ]; then RUN=(runuser -u postgres --); chown -R postgres "$WORK"; else RUN=(); fi
"${RUN[@]}" "$PGBIN/initdb" -D "$WORK/data" -A trust -U postgres >/dev/null
"${RUN[@]}" "$PGBIN/pg_ctl" -D "$WORK/data" -o "-p $PORT -k $WORK -c listen_addresses=''" -l "$WORK/log" -w start >/dev/null
base() { psql -h "$WORK" -p "$PORT" -U postgres -d "$1" -v ON_ERROR_STOP=1 -q -X "${@:2}"; }
schema() {
  # Schéma public + private, hors schémas d'archive ; colonnes triées pour ignorer leur ordre physique.
  "$PGBIN/pg_dump" -h "$WORK" -p "$PORT" -U postgres -d "$1" --schema-only --no-owner --no-privileges \
    --schema=public --schema=private | grep -vE '^(--|SET |SELECT pg_catalog|\\(un)?restrict )' | sed '/^$/d' | sort
  base "$1" -t -A -c "select p.oid::regprocedure || ' ' || coalesce(array_to_string(p.proacl, ','), '') from pg_proc p
    where pronamespace in ('public'::regnamespace, 'private'::regnamespace) order by 1"
  # Droits sur les tables et les colonnes (qui lit quoi).
  base "$1" -t -A -c "select c.oid::regclass || ' ' || coalesce(array_to_string(c.relacl, ','), '') from pg_class c
    where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'v', 'S') order by 1"
  base "$1" -t -A -c "select a.attrelid::regclass || '.' || a.attname || ' ' || array_to_string(a.attacl, ',') from pg_attribute a
    join pg_class c on c.oid = a.attrelid where c.relnamespace = 'public'::regnamespace and a.attacl is not null order by 1"
}
for db in avant cycle; do
  base postgres -c "create database $db"
  base "$db" -f "$ROOT/supabase/tests/local_supabase_stubs.sql"
done
for f in "$ROOT"/supabase/migrations/*.sql; do
  case "$(basename "$f")" in $PHASE*|$LOT20*|$LOT21*|$LOTCS*) ;; *) base avant -f "$f" ;; esac
  base cycle -f "$f"
done
for db in avant cycle; do base "$db" -f "$ROOT/supabase/seed.sql" >/dev/null; done

echo "retour arrière (ordre inverse)"
for f in $(ls "$ROOT"/supabase/rollback/$PHASE*.down.sql "$ROOT"/supabase/rollback/$LOT20*.down.sql "$ROOT"/supabase/rollback/$LOT21*.down.sql "$ROOT"/supabase/rollback/$LOTCS*.down.sql | sort -r); do echo "  $(basename "$f")"; base cycle -f "$f" 2>&1 | grep -v NOTICE || true; done
if diff <(schema avant) <(schema cycle) > "$WORK/diff"; then
  echo " SCHÉMA IDENTIQUE À CELUI D'AVANT LA PHASE 1"
else
  echo " ECHEC : le schéma diffère après retour arrière" >&2; head -40 "$WORK/diff" >&2; exit 1
fi
lancer() { # Lance un fichier de test et échoue s'il n'affiche pas son message de réussite.
  local sortie; sortie=$(base cycle -f "$1" 2>&1) || { echo "$sortie" | grep -E 'ERROR|ECHEC' >&2; exit 1; }
  echo "$sortie" | grep -E 'PASSÉS' || { echo " ECHEC : $1" >&2; exit 1; }
}
for t in "$ROOT"/supabase/tests/*.test.sql; do
  case "$(basename "$t")" in fondation_commerciale.test.sql|verification_phase1.test.sql|rapprochement_financier.test.sql|valorisation_differee.test.sql|encaissements_commandes.test.sql|inventaire_ouverture.test.sql|caisse_statistiques.test.sql) continue ;; esac  # tests de la phase 1 et des lots 2.x
  # Tests dont les règles ont changé avec la phase 1 (valeur du stock masquée au rôle ventes, coûts d'achat
  # interdits au rôle stock) : on rejoue leur version d'origine, tirée de git.
  case "$(basename "$t")" in tableau_de_bord.test.sql|stock.test.sql)
    avant=$(git -C "$ROOT" log --diff-filter=A --format=%H -- supabase/migrations/20261206100000_permissions.sql | tail -1)
    git -C "$ROOT" show "${avant:-HEAD}^:supabase/tests/$(basename "$t")" > "$ROOT/supabase/tests/.avant_phase1.sql"
    t="$ROOT/supabase/tests/.avant_phase1.sql" ;;
  esac
  lancer "$t"
done
rm -f "$ROOT/supabase/tests/.avant_phase1.sql"

echo "réapplication de la phase 1, des lots 2.0 et 2.1 et du lot caisse et statistiques"
for f in "$ROOT"/supabase/migrations/$PHASE*.sql "$ROOT"/supabase/migrations/$LOT20*.sql "$ROOT"/supabase/migrations/$LOT21*.sql "$ROOT"/supabase/migrations/$LOTCS*.sql; do base cycle -f "$f"; done
for t in "$ROOT"/supabase/tests/*.test.sql; do lancer "$t"; done

echo "lot 2.0 seul : retour arrière avec des versements enregistrés, puis réapplication"
base postgres -c "create database sanslot20"
base sanslot20 -f "$ROOT/supabase/tests/local_supabase_stubs.sql"
for f in "$ROOT"/supabase/migrations/*.sql; do
  case "$(basename "$f")" in $LOT20*) ;; *) base sanslot20 -f "$f" ;; esac
done
base sanslot20 -f "$ROOT/supabase/seed.sql" >/dev/null
schema cycle > "$WORK/schema_lot20"
base cycle -f "$ROOT/supabase/rollback/${LOT20}_lot_2_0_encaissements.down.sql" 2>&1 | grep -v NOTICE || true
if diff <(schema sanslot20) <(schema cycle) > "$WORK/diff"; then
  echo " SCHÉMA IDENTIQUE À CELUI D'AVANT LE LOT 2.0"
else
  echo " ECHEC : le schéma diffère après retour arrière du lot 2.0" >&2; head -40 "$WORK/diff" >&2; exit 1
fi
# Avec des données (base séparée, pour ne pas fausser les tests) : versements conservés, réapplication possible.
base postgres -c "create database donnees"
base donnees -f "$ROOT/supabase/tests/local_supabase_stubs.sql"
for f in "$ROOT"/supabase/migrations/*.sql; do base donnees -f "$f"; done
base donnees -f "$ROOT/supabase/seed.sql" >/dev/null
base donnees >/dev/null <<'SQL'
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000020b1', 'rb-lot20@test.local');
insert into public.profiles (id, nom, role) values ('00000000-0000-0000-0000-0000000020b1', 'Propriétaire lot 2.0', 'owner');
set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000020b1';
select public.receptionner(jsonb_build_object('cle_idempotence', 'rb-lot20-reception', 'lignes', jsonb_build_array(
  jsonb_build_object('variante_id', (select id from public.variantes where sku = 'GD-LG-60'), 'quantite', 2, 'cout_unitaire_fcfa', 3000))));
reset role;
set role anon;
select public.creer_commande(jsonb_build_object('cle_idempotence', 'rb-lot20-commande',
  'cliente', jsonb_build_object('nom', 'Cliente retour arrière', 'telephone', '+237690009020'),
  'adresse', jsonb_build_object('ville_id', (select id from public.villes where nom = 'Douala'), 'quartier', 'Akwa', 'point_de_repere', 'Rond-point'),
  'lignes', jsonb_build_array(jsonb_build_object('variante_id', (select id from public.variantes where sku = 'GD-LG-60'), 'quantite', 1))));
reset role;
set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000020b1';
select public.confirmer_commande(id) from public.commandes where cle_idempotence = 'rb-lot20-commande';
select public.ajouter_paiement(jsonb_build_object('commande_id', (select id from public.commandes where cle_idempotence = 'rb-lot20-commande'),
  'montant_fcfa', 1000, 'mode', 'wave', 'reference', 'RB-LOT20-1', 'cle_idempotence', 'rb-lot20-versement'));
SQL
versements() { base donnees -t -A -c "select count(*) || ':' || md5(string_agg(p::text, '' order by p.id)) from public.paiements p"; }
c_avant=$(versements)
base donnees -f "$ROOT/supabase/rollback/${LOT20}_lot_2_0_encaissements.down.sql" 2>&1 | grep -v NOTICE || true
[ "$(versements)" = "$c_avant" ] && [ "${c_avant%%:*}" = 1 ] && echo " VERSEMENTS CONSERVÉS APRÈS RETOUR ARRIÈRE DU LOT 2.0 ($c_avant)" || { echo " ECHEC : versements modifiés ($c_avant)" >&2; exit 1; }
refs=$(base donnees -t -A -c "select string_agg(code || '=' || exige_reference, ',' order by code) from public.modes_paiement where code in ('wave', 'orange_money', 'mtn_momo')")
[ "$refs" = "mtn_momo=false,orange_money=false,wave=false" ] && echo " MODES MOBILES REVENUS À L'ÉTAT D'AVANT ($refs)" || { echo " ECHEC modes : $refs" >&2; exit 1; }
base donnees -f "$ROOT"/supabase/migrations/${LOT20}_lot_2_0_encaissements.sql
[ "$(versements)" = "$c_avant" ] && echo " LOT 2.0 RÉAPPLIQUÉ SUR UNE BASE CONTENANT DES VERSEMENTS" || { echo " ECHEC réapplication avec données" >&2; exit 1; }
for t in "$ROOT"/supabase/tests/*.test.sql; do
  case "$(basename "$t")" in encaissements_commandes.test.sql) continue ;; esac
  # Avant le lot 2.0, Wave, Orange Money et MTN MoMo n'exigeaient pas de référence : les tests en fournissent une, sans effet.
  lancer "$t"
done
base cycle -f "$ROOT"/supabase/migrations/${LOT20}_lot_2_0_encaissements.sql
if diff "$WORK/schema_lot20" <(schema cycle) > "$WORK/diff"; then
  echo " LOT 2.0 RÉAPPLIQUÉ : SCHÉMA IDENTIQUE"
else
  echo " ECHEC : le schéma diffère après réapplication du lot 2.0" >&2; head -40 "$WORK/diff" >&2; exit 1
fi
for t in "$ROOT"/supabase/tests/*.test.sql; do lancer "$t"; done
base cycle -f "$ROOT/supabase/rollback/${LOT20}_lot_2_0_encaissements.down.sql" 2>&1 | grep -v NOTICE || true

echo "lot 2.1 seul : retour arrière (avec une séance d'inventaire réelle), puis réapplication"
base cycle -f "$ROOT"/supabase/migrations/${LOT20}_lot_2_0_encaissements.sql
base postgres -c "create database sanslot21"
base sanslot21 -f "$ROOT/supabase/tests/local_supabase_stubs.sql"
for f in "$ROOT"/supabase/migrations/*.sql; do
  case "$(basename "$f")" in $LOT21*) ;; *) base sanslot21 -f "$f" ;; esac
done
base sanslot21 -f "$ROOT/supabase/seed.sql" >/dev/null
schema cycle > "$WORK/schema_lot21"
base cycle -f "$ROOT/supabase/rollback/${LOT21}_lot_2_1_inventaire_ouverture.down.sql" 2>&1 | grep -v NOTICE || true
if diff <(schema sanslot21) <(schema cycle) > "$WORK/diff"; then
  echo " SCHÉMA IDENTIQUE À CELUI D'AVANT LE LOT 2.1"
else
  echo " ECHEC : le schéma diffère après retour arrière du lot 2.1" >&2; head -40 "$WORK/diff" >&2; exit 1
fi
base cycle -f "$ROOT"/supabase/migrations/${LOT21}_lot_2_1_inventaire_ouverture.sql
if diff "$WORK/schema_lot21" <(schema cycle) > "$WORK/diff"; then
  echo " LOT 2.1 RÉAPPLIQUÉ : SCHÉMA IDENTIQUE"
else
  echo " ECHEC : le schéma diffère après réapplication du lot 2.1" >&2; head -40 "$WORK/diff" >&2; exit 1
fi
# Avec une séance (base « donnees ») : mouvements, stock et coûts conservés, séance archivée, réapplication possible.
base donnees >/dev/null <<'SQL'
set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000020b1';
select public.annuler_commande(id, 'Retour arrière : avant inventaire') from public.commandes where statut in ('nouvelle', 'confirmee');
select public.ouvrir_inventaire_ouverture('rb-lot21-ouverture');
select public.saisir_inventaire_ouverture(jsonb_build_object('variante_id', (select id from public.variantes where sku = 'GD-LG-60'),
  'quantite', 3, 'cout_unitaire_fcfa', 2500, 'cle_idempotence', 'rb-lot21-saisie'));
SQL
stock_l21() { base donnees -t -A -c "select (select count(*) || ':' || md5(string_agg(m.id || '/' || m.delta_physique || '/' || coalesce(m.motif, ''), '' order by m.id)) from public.mouvements_stock m)
  || '|' || (select md5(string_agg(s.variante_id || '/' || s.physique || '/' || s.reserve, '' order by s.variante_id)) from public.stocks s)
  || '|' || (select count(*) || ':' || coalesce(sum(cout_moyen_fcfa), 0) from public.couts_variantes where cout_moyen_fcfa is not null)"; }
s_avant=$(stock_l21)
base donnees -f "$ROOT/supabase/rollback/${LOT21}_lot_2_1_inventaire_ouverture.down.sql" 2>&1 | grep -v NOTICE || true
archive=$(base donnees -t -A -c "select n.nspname || ':' || (select count(*) from pg_class c where c.relnamespace = n.oid and c.relkind = 'r')
  from pg_namespace n where n.nspname like 'archive_lot21_%'")
lignes=$(base donnees -t -A -c "select count(*) from ${archive%%:*}.inventaire_ouverture_saisies")
if [ "$(stock_l21)" = "$s_avant" ] && [ "${archive##*:}" = 3 ] && [ "$lignes" = 1 ]; then
  echo " LOT 2.1 : RETOUR ARRIÈRE SANS PERTE (mouvements, stock et coûts inchangés ; séance archivée dans ${archive%%:*})"
else
  echo " ECHEC retour arrière lot 2.1 avec données : archive=$archive saisies=$lignes" >&2; exit 1
fi
base donnees -f "$ROOT"/supabase/migrations/${LOT21}_lot_2_1_inventaire_ouverture.sql
[ "$(stock_l21)" = "$s_avant" ] && echo " LOT 2.1 RÉAPPLIQUÉ SUR UNE BASE CONTENANT UN INVENTAIRE ARCHIVÉ" || { echo " ECHEC réapplication lot 2.1 avec données" >&2; exit 1; }
for t in "$ROOT"/supabase/tests/*.test.sql; do lancer "$t"; done
echo "lot caisse et statistiques seul : retour arrière (avec des ventes en boutique), puis réapplication"
base postgres -c "create database sanslotcs"
base sanslotcs -f "$ROOT/supabase/tests/local_supabase_stubs.sql"
for f in "$ROOT"/supabase/migrations/*.sql; do
  case "$(basename "$f")" in $LOTCS*) ;; *) base sanslotcs -f "$f" ;; esac
done
base sanslotcs -f "$ROOT/supabase/seed.sql" >/dev/null
schema cycle > "$WORK/schema_lotcs"
base cycle -f "$ROOT/supabase/rollback/${LOTCS}_caisse_prix_statistiques.down.sql" 2>&1 | grep -v NOTICE || true
if diff <(schema sanslotcs) <(schema cycle) > "$WORK/diff"; then
  echo " SCHÉMA IDENTIQUE À CELUI D'AVANT LE LOT CAISSE ET STATISTIQUES"
else
  echo " ECHEC : le schéma diffère après retour arrière du lot caisse et statistiques" >&2; head -40 "$WORK/diff" >&2; exit 1
fi
for t in "$ROOT"/supabase/tests/*.test.sql; do
  case "$(basename "$t")" in caisse_statistiques.test.sql) continue ;; esac
  lancer "$t"
done
base cycle -f "$ROOT"/supabase/migrations/${LOTCS}_caisse_prix_statistiques.sql
if diff "$WORK/schema_lotcs" <(schema cycle) > "$WORK/diff"; then
  echo " LOT CAISSE ET STATISTIQUES RÉAPPLIQUÉ : SCHÉMA IDENTIQUE"
else
  echo " ECHEC : le schéma diffère après réapplication du lot caisse et statistiques" >&2; head -40 "$WORK/diff" >&2; exit 1
fi
# Avec des ventes en boutique (base « donnees », séance d'inventaire réappliquée) : aucune donnée modifiée.
base donnees >/dev/null <<'SQL'
set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000020b1';
select public.enregistrer_vente(jsonb_build_object('cle_idempotence', 'rb-lotcs-vente', 'nom_client', 'Cliente retour arrière',
  'lignes', jsonb_build_array(jsonb_build_object('variante_id', (select id from public.variantes where sku = 'GD-LG-60'), 'quantite', 1)),
  'paiements', jsonb_build_array(jsonb_build_object('mode', 'especes', 'montant_fcfa', 1000))));
SQL
donnees_cs() { base donnees -t -A -c "select (select count(*) || ':' || md5(string_agg(v::text, '' order by v.id)) from public.ventes v)
  || '|' || (select count(*) || ':' || md5(string_agg(l::text, '' order by l.id)) from public.vente_lignes l)
  || '|' || (select count(*) || ':' || md5(string_agg(p::text, '' order by p.id)) from public.paiements p)
  || '|' || (select count(*) || ':' || md5(string_agg(m.id || '/' || m.type || '/' || m.delta_physique, '' order by m.id)) from public.mouvements_stock m)
  || '|' || (select md5(string_agg(s.variante_id || '/' || s.physique || '/' || s.reserve, '' order by s.variante_id)) from public.stocks s)
  || '|' || (select md5(coalesce(string_agg(i::text, '' order by i.variante_id), '')) from public.inventaire_ouverture_lignes i)"; }
d_avant=$(donnees_cs)
base donnees -f "$ROOT/supabase/rollback/${LOTCS}_caisse_prix_statistiques.down.sql" 2>&1 | grep -v NOTICE || true
[ "$(donnees_cs)" = "$d_avant" ] && [ "$(base donnees -t -A -c "select count(*) from public.ventes")" -ge 1 ] \
  && echo " LOT CAISSE ET STATISTIQUES : RETOUR ARRIÈRE SANS PERTE (ventes, paiements, mouvements, stock, inventaire inchangés)" \
  || { echo " ECHEC retour arrière lot caisse et statistiques avec données" >&2; exit 1; }
base donnees -f "$ROOT"/supabase/migrations/${LOTCS}_caisse_prix_statistiques.sql
[ "$(donnees_cs)" = "$d_avant" ] && echo " LOT CAISSE ET STATISTIQUES RÉAPPLIQUÉ SUR UNE BASE CONTENANT DES VENTES" || { echo " ECHEC réapplication lot caisse et statistiques avec données" >&2; exit 1; }
for t in "$ROOT"/supabase/tests/*.test.sql; do lancer "$t"; done
base cycle -f "$ROOT/supabase/rollback/${LOTCS}_caisse_prix_statistiques.down.sql" 2>&1 | grep -v NOTICE || true
base cycle -f "$ROOT/supabase/rollback/${LOT21}_lot_2_1_inventaire_ouverture.down.sql" 2>&1 | grep -v NOTICE || true
base cycle -f "$ROOT/supabase/rollback/${LOT20}_lot_2_0_encaissements.down.sql" 2>&1 | grep -v NOTICE || true

echo "avec des données réelles : ventes archivées, jamais supprimées ; retour des contraintes refusé"
archives() { base cycle -t -A -c "select count(*) from pg_namespace where nspname like 'archive_phase1_%'"; }
ventes_archivees() { base cycle -t -A -c "select count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where c.relname = 'ventes' and n.nspname like 'archive_phase1_%'"; }
a0=$(archives); v0=$(ventes_archivees)
base cycle >/dev/null <<'SQL'
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000b1', 'rb-owner@test.local');
insert into public.profiles (id, nom, role) values ('00000000-0000-0000-0000-0000000000b1', 'Propriétaire', 'owner');
set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000b1';
select public.receptionner(jsonb_build_object('cle_idempotence', 'rb-reception-1', 'frais_annexes_fcfa', 500,
  'lignes', jsonb_build_array(jsonb_build_object('variante_id', (select id from public.variantes where sku = 'GD-LG-STD'),
    'quantite', 5, 'cout_unitaire_fcfa', 4000))));
select public.enregistrer_vente(jsonb_build_object('cle_idempotence', 'rb-vente-0001',
  'lignes', jsonb_build_array(jsonb_build_object('variante_id', (select id from public.variantes where sku = 'GD-LG-STD'), 'quantite', 1)),
  'paiements', jsonb_build_array(jsonb_build_object('mode', 'especes', 'montant_fcfa', (select coalesce(v.prix_fcfa, p.prix_fcfa)
    from public.variantes v join public.produits p on p.id = v.produit_id where v.sku = 'GD-LG-STD')))));
SQL
# Empreinte des données existantes avant la phase 1 (nombre de lignes et contenu) : doit rester identique.
empreinte() { base cycle -t -A -c "select string_agg(t || ':' || n || ':' || h, ' ' order by t) from (
  select 'commandes' t, count(*) n, md5(string_agg(c::text, '' order by c.id)) h from public.commandes c
  union all select 'commande_lignes', count(*), md5(string_agg(c::text, '' order by c.id)) from public.commande_lignes c
  union all select 'mouvements_stock', count(*), md5(string_agg(m.id || '/' || m.type || '/' || m.delta_physique, '' order by m.id)) from public.mouvements_stock m
  union all select 'stocks', count(*), md5(string_agg(s.variante_id || '/' || s.physique || '/' || s.reserve, '' order by s.variante_id)) from public.stocks s
  union all select 'receptions', count(*), md5(string_agg(r.id || '/' || r.date_reception, '' order by r.id)) from public.receptions r
  union all select 'reception_lignes', count(*), md5(string_agg(l.reception_id || '/' || l.variante_id || '/' || l.quantite || '/' || coalesce(l.cout_unitaire_fcfa, -1), '' order by l.reception_id, l.variante_id)) from public.reception_lignes l
  union all select 'clientes', count(*), md5(string_agg(c::text, '' order by c.id)) from public.clientes c
  union all select 'produits', count(*), md5(string_agg(p::text, '' order by p.id)) from public.produits p
  union all select 'variantes', count(*), md5(string_agg(v::text, '' order by v.id)) from public.variantes v
  union all select 'audit_logs', count(*), md5(string_agg(a.id::text, '' order by a.id)) from public.audit_logs a
) x"; }
avant_rb=$(empreinte)
base cycle -f "$ROOT/supabase/rollback/20261206100300_ventes_paiements_depenses.down.sql" 2>/dev/null
base cycle -f "$ROOT/supabase/rollback/20261206100200_couts.down.sql" 2>/dev/null
if [ "$(empreinte)" = "$avant_rb" ]; then
  echo " DONNÉES EXISTANTES INTACTES APRÈS RETOUR ARRIÈRE (commandes, stock, réceptions, clientes, catalogue, journal)"
else
  echo " ECHEC : des données existantes ont changé pendant le retour arrière" >&2
  diff <(echo "$avant_rb" | tr ' ' '\n') <(empreinte | tr ' ' '\n') >&2; exit 1
fi
if base cycle -f "$ROOT/supabase/rollback/20261206100100_referentiels_commerce.down.sql" 2>"$WORK/refus"; then
  echo " ECHEC : le retour arrière des contraintes aurait dû être refusé" >&2; exit 1
fi
grep -q RETOUR_IMPOSSIBLE "$WORK/refus" || { cat "$WORK/refus" >&2; exit 1; }
etat=$(( $(archives) - a0 ))/$(( $(ventes_archivees) - v0 ))/$(base cycle -t -A -c "select
  (select count(*) from information_schema.columns where table_name = 'receptions' and column_name like 'frais_annexes_fcfa_phase1_%') || '/' ||
  (select count(*) from information_schema.columns where table_name = 'reception_lignes' and column_name like 'cout_revient_unitaire_fcfa_phase1_%') || '/' ||
  (select count(*) from pg_constraint where conname = 'commandes_mode_paiement_fk')")
# 2 nouveaux schémas d'archive (ventes, coûts), la vente archivée, colonnes conservées renommées, contraintes de la phase 1 toujours en place.
if [ "$etat" = "2/1/1/1/1" ]; then
  echo " RETOUR ARRIÈRE PROTÉGÉ PASSÉ (données archivées, contraintes inchangées tant que des ventes existent)"
else
  echo " ECHEC retour arrière avec données : $etat" >&2; exit 1
fi
echo " TESTS RETOUR ARRIÈRE PASSÉS"
