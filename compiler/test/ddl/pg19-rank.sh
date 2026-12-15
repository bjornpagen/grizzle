#!/bin/bash
# A rank index on PostgreSQL 19 (grizzle-ddl-rank's DDL): the fixture table Qti.entry of 300,000 rows in three kinds,
# the printed node table filled from it, then a write mix (inserts, moves of the order key, deletes, each its own
# transaction, each kept by one Apply call as a write function makes it). Then every node's count is the table's rows
# in its range, no node holds more than `fan` children or a leaf more than `leaf` rows, and Select at random positions
# of either direction is the row OFFSET reads there; and a page at any depth reads the same few index tuples.
# Usage (after the Idris gate built grizzle-ddl-rank), with PGHOST/PGPORT naming a PostgreSQL 19 server.
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
ddl=$("$here/build/exec/grizzle-ddl-rank" | sed '/^-- caps/d')
db="gz_rank_$$"
psql -X -q -d postgres -c "CREATE DATABASE $db"
trap 'psql -X -q -d postgres -c "DROP DATABASE $db"' EXIT
P="psql -X -q -At -d $db -v ON_ERROR_STOP=1"
psql -X -q -d postgres -c "DO \$\$ BEGIN IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'Qti__internals') THEN CREATE ROLE \"Qti__internals\" NOLOGIN; END IF; END \$\$"
$P <<'SQL'
CREATE SCHEMA "Qti"; CREATE SCHEMA "__grizzle__Qti";
CREATE TABLE "Qti".entry (kind text NOT NULL, "updatedAt" int8 NOT NULL, "ordinal" int8 NOT NULL, identifier text NOT NULL, PRIMARY KEY (identifier, kind));
CREATE INDEX ON "Qti".entry (kind, "updatedAt", "ordinal", identifier);
SELECT setseed(0.3);
INSERT INTO "Qti".entry SELECT 'k' || (j % 3), (random() * 1e9)::int8, j, 'https://qti.example/items/' || encode(sha256(j::text::bytea), 'hex') FROM generate_series(1, 300000) j;
GRANT USAGE ON SCHEMA "Qti", "__grizzle__Qti" TO "Qti__internals"; GRANT SELECT ON "Qti".entry TO "Qti__internals";
SQL
$P <<<"$ddl"
nodes=$($P -c "select '\"__grizzle__Qti\".' || relname from pg_class where relnamespace='\"__grizzle__Qti\"'::regnamespace and relkind='r'")
fn() { $P -c "select '\"__grizzle__Qti\".' || p.proname from pg_proc p where pronamespace='\"__grizzle__Qti\"'::regnamespace and $1"; }
apply=$(fn "pronargs = 8")
asc=$(fn "pronargs = 2 and prosrc not like '%x__2 - 1 - p__1%'")
desc=$(fn "pronargs = 2 and prosrc like '%x__2 - 1 - p__1%'")
$P -c "grant select, insert, update, delete on $nodes to \"Qti__internals\""
$P <<SQL
create or replace procedure mix(n int, seed float8) language plpgsql as \$\$
declare j int; r int8; k text; id text; old record;
begin
  perform setseed(seed);
  for j in 1..n loop
    r := (random() * 299999)::int8 + 1; k := 'k' || (r % 3);
    id := 'https://qti.example/items/' || encode(sha256(r::text::bytea), 'hex');
    case j % 3
      when 0 then
        insert into "Qti".entry values (k, (random() * 1e9)::int8, 1000000 + j, id || '/n' || seed || '/' || j);
        perform $apply(array[]::text[], array[]::int8[], array[]::int8[], array[]::text[], array[k], array[(select e."updatedAt" from "Qti".entry e where e.identifier = id || '/n' || seed || '/' || j)], array[(1000000 + j)::int8], array[id || '/n' || seed || '/' || j]);
      when 1 then
        select * into old from "Qti".entry e where e.kind = k and e.identifier = id;
        if found then
          update "Qti".entry e set "updatedAt" = 2000000000 + j where e.kind = k and e.identifier = id;
          perform $apply(array[k], array[old."updatedAt"], array[old."ordinal"], array[id], array[k], array[(2000000000 + j)::int8], array[old."ordinal"], array[id]);
        end if;
      else
        delete from "Qti".entry e where e.kind = k and e.identifier = id returning * into old;
        if found then
          perform $apply(array[k], array[old."updatedAt"], array[old."ordinal"], array[id], array[]::text[], array[]::int8[], array[]::int8[], array[]::text[]);
        end if;
    end case;
    commit;
  end loop;
end \$\$;
SQL
$P -c "CALL mix(6000, 0.5)"
out=$($P <<SQL
with items as (
  select r.kind, r.__level + 1 as level, r."updatedAt" u, r."ordinal" o, r.identifier i, r.__count w, false as fence from $nodes r
  union all select e.kind, 0, e."updatedAt", e."ordinal", e.identifier, 1, false from "Qti".entry e
  union all select r.kind, r.__level, r."updatedAt", r."ordinal", r.identifier, r.__count, true from $nodes r),
numbered as (select t.*, count(*) filter (where t.fence) over (partition by t.kind, t.level order by t.u, t.o, t.i, t.fence desc rows unbounded preceding) as node from items t),
sums as (select n.kind, n.level, n.node, sum(n.w) filter (where n.fence) as stated, coalesce(sum(n.w) filter (where not n.fence), 0) as held
  from numbered n where exists (select 1 from $nodes r where r.kind = n.kind and r.__level = n.level) group by 1, 2, 3)
select 'bad nodes ' || count(*) from sums where node = 0 or stated is distinct from held;
-- each node's children, by one sorted merge a level: its own fence and every fence of the level below, numbered by the
-- fences of its level up to them
with kids as (
  select f.kind, f.level, count(*) filter (where not f.parent) as c, count(*) filter (where f.parent) as p from (
    select m.*, count(*) filter (where m.parent) over (partition by m.kind, m.level order by m.u, m.o, m.i, m.parent desc rows unbounded preceding) as node
    from (select r.kind, r.__level as level, r."updatedAt" u, r."ordinal" o, r.identifier i, true as parent from $nodes r where r.__level > 0
          union all select r.kind, r.__level + 1, r."updatedAt", r."ordinal", r.identifier, false from $nodes r) m) f
  group by f.kind, f.level, f.node having count(*) filter (where f.parent) = 1)
select 'max children ' || coalesce(max(c), 0) from kids;
select 'max leaf ' || max(__count) filter (where __level = 0) || ', levels ' || max(__level) from $nodes;
select 'asc differs ' || count(*) from (select k, p from (values ('k0'), ('k1'), ('k2')) v(k), lateral (select (random() * (select count(*) + 2 from "Qti".entry e where e.kind = v.k))::int8 as p from generate_series(1, 25)) s) t
 where (select row(s.*) from $asc(t.k, t.p) s) is distinct from (select row(e."updatedAt", e."ordinal", e.identifier) from "Qti".entry e where e.kind = t.k order by e."updatedAt", e."ordinal", e.identifier offset t.p limit 1);
select 'desc differs ' || count(*) from (select k, p from (values ('k0'), ('k1'), ('k2')) v(k), lateral (select (random() * (select count(*) + 2 from "Qti".entry e where e.kind = v.k))::int8 as p from generate_series(1, 25)) s) t
 where (select row(s.*) from $desc(t.k, t.p) s) is distinct from (select row(e."updatedAt", e."ordinal", e.identifier) from "Qti".entry e where e.kind = t.k order by e."updatedAt" desc, e."ordinal" desc, e.identifier desc offset t.p limit 1);
SQL
)
echo "$out"
grep -qx "bad nodes 0" <<<"$out" || { echo "pg19-rank: a node's count is not its range's rows" >&2; exit 1; }
grep -qx "asc differs 0" <<<"$out" || { echo "pg19-rank: an ascending position's row is not OFFSET's" >&2; exit 1; }
grep -qx "desc differs 0" <<<"$out" || { echo "pg19-rank: a descending position's row is not OFFSET's" >&2; exit 1; }
caps=$("$here/build/exec/grizzle-ddl-rank" | sed -n "s/^-- caps: leaf \([0-9]*\), fan \([0-9]*\).*/\1 \2/p")
read -r leaf fan <<<"$caps"
read -r children <<<"$(sed -n "s/^max children //p" <<<"$out")"
read -r maxleaf levels <<<"$(sed -n "s/^max leaf \([0-9]*\), levels \([0-9]*\)/\1 \2/p" <<<"$out")"
[ "$children" -le "$fan" ] && [ "$maxleaf" -le "$leaf" ] || { echo "pg19-rank: a node past its caps (children $children of $fan, leaf $maxleaf of $leaf)" >&2; exit 1; }
# a page of 51 at any depth: the rank walk reads at most (levels + 1) * (fan + 1) nodes and leaf entries, the page 52
bound=$(( (levels + 1) * (fan + 1) + leaf + 52 ))
stat() { $P -c "SELECT pg_stat_force_next_flush()" >/dev/null; $P -c "SELECT coalesce(sum(idx_tup_read), 0) FROM pg_stat_user_indexes WHERE schemaname IN ('Qti', '__grizzle__Qti')"; }
for p in 0 1000 50000 99000; do
  before=$(stat)
  $P -c "SELECT e.* FROM \"Qti\".entry e WHERE e.kind = 'k1' AND (e.\"updatedAt\", e.\"ordinal\", e.identifier) >= (SELECT s.* FROM $asc('k1', $p) s) ORDER BY e.\"updatedAt\", e.\"ordinal\", e.identifier LIMIT 51" >/dev/null
  read=$(( $(stat) - before ))
  echo "position $p: $read index tuples read (bound $bound)"
  [ "$read" -le "$bound" ] || { echo "pg19-rank: a page at $p read $read index tuples, past $bound" >&2; exit 1; }
done
echo "pg19-rank: ok"
