#!/usr/bin/env bash
# Vérifie que les retours arrière de la phase 1 ramènent exactement au schéma d'avant,
# que les anciens tests passent sur ce schéma, puis que les migrations se réappliquent.
# Prérequis : PostgreSQL 16+ local (comme scripts/test-db.sh).
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
PGBIN="${PGBIN:-$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | sort -V | tail -1)}"
WORK="$(mktemp -d)"
PORT="${PGPORT_TEST:-54332}"
PHASE='20261206100'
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
  case "$(basename "$f")" in $PHASE*) ;; *) base avant -f "$f" ;; esac
  base cycle -f "$f"
done
for db in avant cycle; do base "$db" -f "$ROOT/supabase/seed.sql" >/dev/null; done

echo "retour arrière (ordre inverse)"
for f in $(ls "$ROOT"/supabase/rollback/$PHASE*.down.sql | sort -r); do echo "  $(basename "$f")"; base cycle -f "$f" 2>&1 | grep -v NOTICE || true; done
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
  case "$(basename "$t")" in fondation_commerciale.test.sql|verification_phase1.test.sql|rapprochement_financier.test.sql|valorisation_differee.test.sql) continue ;; esac  # tests de la phase 1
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

echo "réapplication de la phase 1"
for f in "$ROOT"/supabase/migrations/$PHASE*.sql; do base cycle -f "$f"; done
for t in "$ROOT"/supabase/tests/*.test.sql; do lancer "$t"; done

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
