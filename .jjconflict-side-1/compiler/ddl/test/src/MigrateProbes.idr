||| The probes that hold every row of the lock and rewrite table (Migrate.Axioms) on stock PostgreSQL 19.0: per
||| statement kind, the SQL a harness runs against a fixed fixture, the locks it must observe in `pg_locks`, and the
||| cost observation (`relfilenode`, and a counterexample row the statement refuses exactly when it reads the rows).
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| `grizzle-ddl-test probes` prints them as one JSON array (`probesJson`), which the oracle's PostgreSQL 19 axiom
||| runner executes in release.sh's database tier, failing on any mismatch.
=======
||| `grizzle-ddl-test probes` prints them as one JSON array (`probesJson`), held equal to golden/migrate.probes.json by
||| grizzle-ddl-test's run; test/pg/migrate/probes.test.ts runs every one of them on PostgreSQL 19.
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
||| `grizzle-ddl-test probes` prints them as one JSON array (`probesJson`), held equal to golden/migrate.probes.json by
||| grizzle-ddl-test's run; test/pg/migrate/probes.test.ts runs every one of them on PostgreSQL 19.
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
||| `grizzle-ddl-test probes` prints them as one JSON array (`probesJson`), held equal to golden/migrate.probes.json by
||| grizzle-ddl-test's run; test/pg/migrate/probes.test.ts runs every one of them on PostgreSQL 19.
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
||| `grizzle-ddl-test probes` prints them as one JSON array (`probesJson`), held equal to golden/migrate.probes.json by
||| grizzle-ddl-test's run; test/pg/migrate/probes.test.ts runs every one of them on PostgreSQL 19.
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
module MigrateProbes

import Grizzle.Base.Prelude
import Grizzle.Json
import Grizzle.Sql.Ast
import Grizzle.Migrate.Locks
import Grizzle.Migrate.Kinds
import Grizzle.Migrate.Axioms

%default total

-- The probes on stock PostgreSQL 19.0

||| The tables every probe runs against, created fresh in an empty database before each probe:
||| `probe_p` (referenced), `probe_t` (the target, 100 rows, a column `d` of the constrained domain `probe_pos`, a
||| foreign key column `r` to `probe_p`, an index `probe_t_a` on `a`, a CHECK `probe_t_a_bound`, a trigger function).
public export
probeFixture : List String
probeFixture =
  [ "CREATE DOMAIN probe_pos AS int8 CHECK (VALUE > 0)"
  , "CREATE DOMAIN probe_free AS int8"
  , "CREATE TABLE probe_p (k int8 NOT NULL PRIMARY KEY)"
  , "CREATE TABLE probe_t (k int8 NOT NULL PRIMARY KEY, a int8 NOT NULL, d probe_pos NOT NULL, r int8 NOT NULL, v varchar(10) NOT NULL)"
  , "INSERT INTO probe_p SELECT g FROM generate_series(1, 100) AS g"
  , "INSERT INTO probe_t SELECT g, g, g, g, 'x' FROM generate_series(1, 100) AS g"
  , "CREATE INDEX probe_t_a ON probe_t (a)"
  , "CREATE UNIQUE INDEX probe_t_ak ON probe_t (k, a)"
  , "ALTER TABLE probe_t ADD CONSTRAINT probe_t_a_bound CHECK (a > 0)"
  , "ALTER TABLE probe_t ADD CONSTRAINT probe_t_r_fk FOREIGN KEY (r) REFERENCES probe_p (k)"
  , "CREATE FUNCTION probe_noop() RETURNS trigger LANGUAGE plpgsql AS $$BEGIN RETURN NULL; END$$"
  , "CREATE TRIGGER probe_t_noop AFTER INSERT ON probe_t FOR EACH STATEMENT EXECUTE FUNCTION probe_noop()"
  , "CREATE POLICY probe_t_read ON probe_t FOR SELECT USING (true)"
  , "CREATE VIEW probe_v AS SELECT k, a FROM probe_t"
  , "CREATE SCHEMA probe_s"
  ]

||| How a probe shows what a statement costs on the rows of `probe_t`.
public export
data CostObservation : Type where
  ||| `relfilenode` of every table of the fixture before the statement and after its COMMIT: changed exactly for the
  ||| tables a row of the table says `RewriteHeap` of.
  RelfilenodeOnly : CostObservation
  ||| As `RelfilenodeOnly`, and a second run on a fresh database: the fixture, then `counterexample` (rows the
  ||| statement's rule refuses, written before any setup adds that rule NOT VALID, which would refuse them), then the
  ||| probe's setup, then the statement, which fails with
  ||| SQLSTATE `sqlstate` exactly when it reads the rows and succeeds (`00000`) when it does not. The lock observation runs
  ||| without the counterexample, so its statement succeeds and its transaction can still read `pg_locks`.
  CounterexampleRow : (counterexample : List String) -> (sqlstate : String) -> CostObservation

||| How a probe reads the locks of a statement. Each names the fixture table every subject of the statement's row falls
||| on; the modes it must observe are the row's (`expectedLocks`), never restated here, so a probe tests the row. A table
||| name is resolved to its OID before the statement runs where the table exists then (a statement that renames, moves
||| or drops its table is read by the table it started on), and after it otherwise. `relfilenode` is compared for every
||| table and index that exists both before and after.
public export
data LockObservation : Type where
  ||| `BEGIN; <statement>;` then, in the same transaction, the `pg_locks` rows of its own pid on relations: each named
  ||| table holds the mode `expectedLocks` gives it, every other mode held on it is covered by that mode, and no
  ||| relation of the fixture not named is locked beyond ACCESS SHARE.
  SameTransaction : (subjects : List (LockSubject, String)) -> LockObservation
  ||| For a statement that runs outside a transaction: a holder session opens a transaction holding `holder` on
  ||| `probe_t`; the statement runs in a second session and, past its own lock, waits for the holder; a third session
  ||| reads every `pg_locks` row of the second, granted or waiting: the granted ones must be exactly `expectedLocks`,
  ||| and no waiting request may be on a relation's lock.
  WhileWaiting : (holder : TableLockMode) -> (subjects : List (LockSubject, String)) -> LockObservation

mergeMode : String -> TableLockMode -> List (String, TableLockMode) -> List (String, TableLockMode)
mergeMode t m [] = [(t, m)]
mergeMode t m ((u, n) :: rest) = if t == u then (u, lockJoin m n) :: rest else (u, n) :: mergeMode t m rest

lookupName : LockSubject -> List (LockSubject, String) -> List String
lookupName _ [] = []
lookupName x ((y, t) :: rest) = if x == y then [t] else lookupName x rest

||| The modes a statement of `kind` must hold on each fixture table, read off its row: each effect's mode on the table
||| its subject falls on, a table named by two subjects at the join of both.
export
expectedLocks : DdlOpKind -> List (LockSubject, String) -> List (String, TableLockMode)
expectedLocks kind subjects =
  foldl (\acc, e => case lookupName e.subject subjects of
                       [t] => mergeMode t e.mode acc
                       _   => acc) [] (axiomOf kind).effects

||| What every probe run leaves behind it: the roles it may create are cluster-wide or outlive a
||| rolled-back probe's database, so the harness runs these after each probe, whatever it did.
export
probeTeardown : List String
probeTeardown =
  [ "DROP ROLE IF EXISTS probe_r", "DROP ROLE IF EXISTS probe_l" ]

||| The probe of one row of the table.
public export
record DdlProbe where
  constructor MkDdlProbe
  probeSetup     : List String
  probeStatement : String
  probeLocks     : LockObservation
  probeCost      : CostObservation

sameTx : String -> TableLockMode -> List String -> String -> CostObservation -> DdlProbe
sameTx tbl _ setup stmt c = MkDdlProbe setup stmt (SameTransaction [(Target, tbl)]) c

onT : TableLockMode -> String -> DdlProbe
onT m stmt = sameTx "probe_t" m [] stmt RelfilenodeOnly

||| The probe of each statement kind. A probe passes when the observed locks equal the row's effects and its cost
||| observation agrees with the row's cost; a probe that cannot be run (a refused statement) fails.
public export
ddlProbe : DdlOpKind -> DdlProbe
ddlProbe CreateTable =
  sameTx "probe_n" AccessExclusive [] "CREATE TABLE probe_n (k int8 NOT NULL PRIMARY KEY)" RelfilenodeOnly
ddlProbe DropTable =
  MkDdlProbe ["DROP VIEW probe_v"] "DROP TABLE probe_t"
    (SameTransaction [(Target, "probe_t"), (Referenced, "probe_p")])
    RelfilenodeOnly
ddlProbe RenameTable = onT AccessExclusive "ALTER TABLE probe_t RENAME TO probe_t2"
ddlProbe SetSchema = onT AccessExclusive "ALTER TABLE probe_t SET SCHEMA probe_s"
ddlProbe (AddColumn MissingValueDefault) =
  onT AccessExclusive "ALTER TABLE probe_t ADD COLUMN n probe_free NOT NULL DEFAULT 7"
ddlProbe (AddColumn VirtualGenerated) =
  sameTx "probe_t" AccessExclusive [] "ALTER TABLE probe_t ADD COLUMN n int8 GENERATED ALWAYS AS (NULLIF(a, 5000)) VIRTUAL"
    (CounterexampleRow ["INSERT INTO probe_t VALUES (5000, 5000, 5000, 1, 'x')"] "00000")
ddlProbe (AddColumn StoredGenerated) =
  onT AccessExclusive "ALTER TABLE probe_t ADD COLUMN n int8 GENERATED ALWAYS AS (a + 1) STORED NOT NULL"
ddlProbe DropColumn = onT AccessExclusive "ALTER TABLE probe_t DROP COLUMN v"
ddlProbe RenameColumn = onT AccessExclusive "ALTER TABLE probe_t RENAME COLUMN v TO w"
ddlProbe (AlterColumnType BinaryCoercible) = onT AccessExclusive "ALTER TABLE probe_t ALTER COLUMN v TYPE varchar(20)"
ddlProbe (AlterColumnType Rewritten) =
  sameTx "probe_t" AccessExclusive ["ALTER TABLE probe_t ADD COLUMN n int8 NOT NULL DEFAULT 1"]
    "ALTER TABLE probe_t ALTER COLUMN n TYPE numeric" RelfilenodeOnly
ddlProbe SetDefault = onT AccessExclusive "ALTER TABLE probe_t ALTER COLUMN a SET DEFAULT 1"
ddlProbe DropDefault = onT AccessExclusive "ALTER TABLE probe_t ALTER COLUMN a DROP DEFAULT"
ddlProbe (SetExpression VirtualExpression) =
  sameTx "probe_t" AccessExclusive
    ["ALTER TABLE probe_t ADD COLUMN n int8 GENERATED ALWAYS AS (a + 1) VIRTUAL NOT NULL"]
    "ALTER TABLE probe_t ALTER COLUMN n SET EXPRESSION AS (NULLIF(a, 5000))"
    (CounterexampleRow ["INSERT INTO probe_t VALUES (5000, 5000, 5000, 1, 'x')"] "23502")
ddlProbe (SetExpression StoredExpression) =
  sameTx "probe_t" AccessExclusive
    ["ALTER TABLE probe_t ADD COLUMN n int8 GENERATED ALWAYS AS (a + 1) STORED NOT NULL"]
    "ALTER TABLE probe_t ALTER COLUMN n SET EXPRESSION AS (a + 2)"
    RelfilenodeOnly
ddlProbe (AddCheck NotValid) =
  sameTx "probe_t" AccessExclusive [] "ALTER TABLE probe_t ADD CONSTRAINT probe_t_small CHECK (a < 1000) NOT VALID"
    (CounterexampleRow ["INSERT INTO probe_t VALUES (5000, 5000, 5000, 1, 'x')"] "00000")
ddlProbe (AddCheck Validated) =
  sameTx "probe_t" AccessExclusive [] "ALTER TABLE probe_t ADD CONSTRAINT probe_t_small CHECK (a < 1000)"
    (CounterexampleRow ["INSERT INTO probe_t VALUES (5000, 5000, 5000, 1, 'x')"] "23514")
ddlProbe (AddForeignKey NotValid) =
  MkDdlProbe []
    "ALTER TABLE probe_t ADD CONSTRAINT probe_t_a_fk FOREIGN KEY (a) REFERENCES probe_p (k) NOT VALID"
    (SameTransaction [(Target, "probe_t"), (Referenced, "probe_p")])
    (CounterexampleRow ["INSERT INTO probe_t VALUES (5000, 5000, 5000, 1, 'x')"] "00000")
ddlProbe (AddForeignKey Validated) =
  MkDdlProbe []
    "ALTER TABLE probe_t ADD CONSTRAINT probe_t_a_fk FOREIGN KEY (a) REFERENCES probe_p (k)"
    (SameTransaction [(Target, "probe_t"), (Referenced, "probe_p")])
    (CounterexampleRow ["INSERT INTO probe_t VALUES (5000, 5000, 5000, 1, 'x')"] "23503")
ddlProbe ValidateCheck =
  sameTx "probe_t" ShareUpdateExclusive
    ["ALTER TABLE probe_t ADD CONSTRAINT probe_t_small CHECK (a < 1000) NOT VALID"]
    "ALTER TABLE probe_t VALIDATE CONSTRAINT probe_t_small"
    (CounterexampleRow ["INSERT INTO probe_t VALUES (5000, 5000, 5000, 1, 'x')"] "23514")
ddlProbe ValidateForeignKey =
  MkDdlProbe
    [ "ALTER TABLE probe_t ADD CONSTRAINT probe_t_a_fk FOREIGN KEY (a) REFERENCES probe_p (k) NOT VALID" ]
    "ALTER TABLE probe_t VALIDATE CONSTRAINT probe_t_a_fk"
    (SameTransaction [(Target, "probe_t"), (Referenced, "probe_p")])
    (CounterexampleRow ["INSERT INTO probe_t VALUES (5000, 5000, 5000, 1, 'x')"] "23503")
ddlProbe (AddNotNull NotValid) =
  sameTx "probe_t" AccessExclusive ["ALTER TABLE probe_t ADD COLUMN n int8 GENERATED ALWAYS AS (NULLIF(a, 5000)) VIRTUAL"]
    "ALTER TABLE probe_t ADD CONSTRAINT probe_t_n_not_null NOT NULL n NOT VALID"
    (CounterexampleRow ["INSERT INTO probe_t VALUES (5000, 5000, 5000, 1, 'x')"] "00000")
ddlProbe (AddNotNull Validated) =
  sameTx "probe_t" AccessExclusive ["ALTER TABLE probe_t ADD COLUMN n int8 GENERATED ALWAYS AS (NULLIF(a, 5000)) VIRTUAL"]
    "ALTER TABLE probe_t ADD CONSTRAINT probe_t_n_not_null NOT NULL n"
    (CounterexampleRow ["INSERT INTO probe_t VALUES (5000, 5000, 5000, 1, 'x')"] "23502")
ddlProbe ValidateNotNull =
  sameTx "probe_t" ShareUpdateExclusive
    [ "ALTER TABLE probe_t ADD COLUMN n int8 GENERATED ALWAYS AS (NULLIF(a, 5000)) VIRTUAL"
    , "ALTER TABLE probe_t ADD CONSTRAINT probe_t_n_not_null NOT NULL n NOT VALID" ]
    "ALTER TABLE probe_t VALIDATE CONSTRAINT probe_t_n_not_null"
    (CounterexampleRow ["INSERT INTO probe_t VALUES (5000, 5000, 5000, 1, 'x')"] "23502")
ddlProbe AddUniqueUsingIndex =
  onT AccessExclusive "ALTER TABLE probe_t ADD CONSTRAINT probe_t_ak_unique UNIQUE USING INDEX probe_t_ak"
ddlProbe AddPrimaryKeyUsingIndex =
  sameTx "probe_t" AccessExclusive
    [ "ALTER TABLE probe_t DROP CONSTRAINT probe_t_pkey CASCADE" ]
    "ALTER TABLE probe_t ADD CONSTRAINT probe_t_pk PRIMARY KEY USING INDEX probe_t_ak"
    RelfilenodeOnly
ddlProbe AddKeyBuildingIndex =
  onT AccessExclusive "ALTER TABLE probe_t ADD CONSTRAINT probe_t_a_unique UNIQUE (a)"
ddlProbe DropConstraint = onT AccessExclusive "ALTER TABLE probe_t DROP CONSTRAINT probe_t_a_bound"
ddlProbe DropForeignKey =
  MkDdlProbe [] "ALTER TABLE probe_t DROP CONSTRAINT probe_t_r_fk"
    (SameTransaction [(Target, "probe_t"), (Referenced, "probe_p")]) RelfilenodeOnly
ddlProbe RenameConstraint =
  onT AccessExclusive "ALTER TABLE probe_t RENAME CONSTRAINT probe_t_a_bound TO probe_t_a_positive"
ddlProbe CreateIndex = onT Share "CREATE INDEX probe_t_d ON probe_t (d)"
ddlProbe CreateIndexConcurrently =
  MkDdlProbe [] "CREATE INDEX CONCURRENTLY probe_t_d ON probe_t (d)"
    (WhileWaiting RowExclusive [(Target, "probe_t")]) RelfilenodeOnly
ddlProbe DropIndex = onT AccessExclusive "DROP INDEX probe_t_a"
ddlProbe DropIndexConcurrently =
  MkDdlProbe [] "DROP INDEX CONCURRENTLY probe_t_a"
    (WhileWaiting RowExclusive [(Target, "probe_t")]) RelfilenodeOnly
ddlProbe RenameIndex =
  MkDdlProbe [] "ALTER INDEX probe_t_a RENAME TO probe_t_a2" (SameTransaction []) RelfilenodeOnly
ddlProbe CreateTrigger =
  onT ShareRowExclusive "CREATE TRIGGER probe_t_noop2 AFTER UPDATE ON probe_t FOR EACH STATEMENT EXECUTE FUNCTION probe_noop()"
ddlProbe DropTrigger = onT AccessExclusive "DROP TRIGGER probe_t_noop ON probe_t"
ddlProbe EnableRowSecurity = onT AccessExclusive "ALTER TABLE probe_t ENABLE ROW LEVEL SECURITY"
ddlProbe DisableRowSecurity =
  sameTx "probe_t" AccessExclusive ["ALTER TABLE probe_t ENABLE ROW LEVEL SECURITY"]
    "ALTER TABLE probe_t DISABLE ROW LEVEL SECURITY" RelfilenodeOnly
ddlProbe ForceRowSecurity = onT AccessExclusive "ALTER TABLE probe_t FORCE ROW LEVEL SECURITY"
ddlProbe CreatePolicy =
  MkDdlProbe [] "CREATE POLICY probe_t_write ON probe_t FOR UPDATE USING (EXISTS (SELECT FROM probe_p WHERE probe_p.k = r))"
    (SameTransaction [(Target, "probe_t"), (Source, "probe_p")]) RelfilenodeOnly
ddlProbe AlterPolicy =
  MkDdlProbe [] "ALTER POLICY probe_t_read ON probe_t USING (EXISTS (SELECT FROM probe_p WHERE probe_p.k = r))"
    (SameTransaction [(Target, "probe_t"), (Source, "probe_p")]) RelfilenodeOnly
ddlProbe DropPolicy = onT AccessExclusive "DROP POLICY probe_t_read ON probe_t"
ddlProbe GrantOnTable = onT AccessShare "GRANT SELECT ON probe_t TO PUBLIC"
ddlProbe RevokeOnTable = onT AccessShare "REVOKE SELECT ON probe_t FROM PUBLIC"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
ddlProbe GrantOnDatabase =
  MkDdlProbe ["CREATE ROLE probe_l LOGIN"]
    "DO $$BEGIN EXECUTE pg_catalog.format('GRANT CONNECT ON DATABASE %I TO probe_l', pg_catalog.current_database()); END$$"
    (SameTransaction []) RelfilenodeOnly
ddlProbe RevokeOnDatabase =
  MkDdlProbe ["CREATE ROLE probe_l LOGIN",
              "DO $$BEGIN EXECUTE pg_catalog.format('GRANT CONNECT ON DATABASE %I TO probe_l', pg_catalog.current_database()); END$$"]
    "DO $$BEGIN EXECUTE pg_catalog.format('REVOKE CONNECT ON DATABASE %I FROM probe_l', pg_catalog.current_database()); END$$"
    (SameTransaction []) RelfilenodeOnly
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
ddlProbe GrantOnSchema =
  MkDdlProbe [] "GRANT USAGE ON SCHEMA probe_s TO PUBLIC" (SameTransaction []) RelfilenodeOnly
ddlProbe RevokeOnSchema =
  MkDdlProbe [] "REVOKE USAGE ON SCHEMA probe_s FROM PUBLIC" (SameTransaction []) RelfilenodeOnly
ddlProbe CreateView =
  MkDdlProbe [] "CREATE VIEW probe_w AS SELECT k FROM probe_t"
    (SameTransaction [(Target, "probe_w"), (Source, "probe_t")]) RelfilenodeOnly
ddlProbe ReplaceView =
  MkDdlProbe [] "CREATE OR REPLACE VIEW probe_v AS SELECT k, a FROM probe_t WHERE a > 0"
    (SameTransaction [(Target, "probe_v"), (Source, "probe_t")]) RelfilenodeOnly
ddlProbe DropView =
  MkDdlProbe [] "DROP VIEW probe_v" (SameTransaction [(Target, "probe_v")]) RelfilenodeOnly
ddlProbe CreateDomain =
  MkDdlProbe [] "CREATE DOMAIN probe_q AS int8 CHECK (VALUE < 1000)" (SameTransaction []) RelfilenodeOnly
ddlProbe DropDomain =
  MkDdlProbe ["CREATE DOMAIN probe_q AS int8"] "DROP DOMAIN probe_q" (SameTransaction []) RelfilenodeOnly
ddlProbe (AddDomainCheck NotValid) =
  MkDdlProbe [] "ALTER DOMAIN probe_pos ADD CONSTRAINT probe_pos_small CHECK (VALUE < 1000) NOT VALID"
    (SameTransaction []) (CounterexampleRow ["INSERT INTO probe_t VALUES (5000, 5000, 5000, 1, 'x')"] "00000")
ddlProbe (AddDomainCheck Validated) =
  MkDdlProbe [] "ALTER DOMAIN probe_pos ADD CONSTRAINT probe_pos_small CHECK (VALUE < 1000)"
    (SameTransaction [(TablesUsingDomain, "probe_t")]) (CounterexampleRow ["INSERT INTO probe_t VALUES (5000, 5000, 5000, 1, 'x')"] "23514")
ddlProbe ValidateDomainCheck =
  MkDdlProbe ["ALTER DOMAIN probe_pos ADD CONSTRAINT probe_pos_small CHECK (VALUE < 1000) NOT VALID"]
    "ALTER DOMAIN probe_pos VALIDATE CONSTRAINT probe_pos_small"
    (SameTransaction [(TablesUsingDomain, "probe_t")]) (CounterexampleRow ["INSERT INTO probe_t VALUES (5000, 5000, 5000, 1, 'x')"] "23514")
ddlProbe DropDomainCheck =
  MkDdlProbe [] "ALTER DOMAIN probe_pos DROP CONSTRAINT probe_pos_check" (SameTransaction []) RelfilenodeOnly
ddlProbe CreateCompositeType =
  MkDdlProbe [] "CREATE TYPE probe_c AS (k int8, a int8)" (SameTransaction []) RelfilenodeOnly
ddlProbe DropCompositeType =
  MkDdlProbe ["CREATE TYPE probe_c AS (k int8, a int8)"] "DROP TYPE probe_c" (SameTransaction []) RelfilenodeOnly
ddlProbe CreateFunction =
  MkDdlProbe [] "CREATE FUNCTION probe_f() RETURNS int8 LANGUAGE sql AS $$DELETE FROM probe_t WHERE false RETURNING k$$"
    (SameTransaction [(Source, "probe_t")]) RelfilenodeOnly
ddlProbe ReplaceFunction =
  MkDdlProbe ["CREATE FUNCTION probe_f() RETURNS int8 LANGUAGE sql AS $$SELECT 1::int8$$"]
    "CREATE OR REPLACE FUNCTION probe_f() RETURNS int8 LANGUAGE sql AS $$DELETE FROM probe_t WHERE false RETURNING k$$"
    (SameTransaction [(Source, "probe_t")]) RelfilenodeOnly
ddlProbe DropFunction =
  MkDdlProbe ["CREATE FUNCTION probe_g() RETURNS int8 LANGUAGE sql AS $$SELECT 1::int8$$"] "DROP FUNCTION probe_g()"
    (SameTransaction []) RelfilenodeOnly
ddlProbe GrantOnFunction =
  MkDdlProbe [] "GRANT EXECUTE ON FUNCTION probe_noop() TO PUBLIC" (SameTransaction []) RelfilenodeOnly
ddlProbe RevokeOnFunction =
  MkDdlProbe [] "REVOKE EXECUTE ON FUNCTION probe_noop() FROM PUBLIC" (SameTransaction []) RelfilenodeOnly
ddlProbe CreateSchema =
  MkDdlProbe [] "CREATE SCHEMA probe_s2" (SameTransaction []) RelfilenodeOnly
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
ddlProbe CreateExtension =
  MkDdlProbe [] "CREATE EXTENSION IF NOT EXISTS btree_gist SCHEMA probe_s" (SameTransaction []) RelfilenodeOnly
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
ddlProbe CreateExtension =
  MkDdlProbe [] "CREATE EXTENSION IF NOT EXISTS btree_gist SCHEMA probe_s" (SameTransaction []) RelfilenodeOnly
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
ddlProbe CreateExtension =
  MkDdlProbe [] "CREATE EXTENSION IF NOT EXISTS btree_gist SCHEMA probe_s" (SameTransaction []) RelfilenodeOnly
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
ddlProbe CreateExtension =
  MkDdlProbe [] "CREATE EXTENSION IF NOT EXISTS btree_gist SCHEMA probe_s" (SameTransaction []) RelfilenodeOnly
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
ddlProbe DropSchema =
  MkDdlProbe ["CREATE SCHEMA probe_s2"] "DROP SCHEMA probe_s2" (SameTransaction []) RelfilenodeOnly
ddlProbe CreateRole =
  MkDdlProbe [] "CREATE ROLE probe_r NOLOGIN NOINHERIT NOBYPASSRLS" (SameTransaction []) RelfilenodeOnly
ddlProbe AlterRole =
  MkDdlProbe ["CREATE ROLE probe_r NOLOGIN"] "ALTER ROLE probe_r NOINHERIT" (SameTransaction []) RelfilenodeOnly
ddlProbe DropRole =
  MkDdlProbe ["CREATE ROLE probe_r NOLOGIN"] "DROP ROLE probe_r" (SameTransaction []) RelfilenodeOnly
ddlProbe GrantMembership =
  MkDdlProbe ["CREATE ROLE probe_r NOLOGIN", "CREATE ROLE probe_l LOGIN"]
    "GRANT probe_r TO probe_l WITH INHERIT FALSE, SET TRUE" (SameTransaction []) RelfilenodeOnly
ddlProbe RevokeMembership =
  MkDdlProbe ["CREATE ROLE probe_r NOLOGIN", "CREATE ROLE probe_l LOGIN", "GRANT probe_r TO probe_l"]
    "REVOKE probe_r FROM probe_l" (SameTransaction []) RelfilenodeOnly
ddlProbe UpdateRows =
  MkDdlProbe [] "UPDATE probe_t SET v = 'y' WHERE k IN (SELECT k FROM probe_p WHERE k < 10)"
    (SameTransaction [(Target, "probe_t"), (Source, "probe_p")]) RelfilenodeOnly
ddlProbe InsertSelect =
  MkDdlProbe ["CREATE TABLE probe_n (k int8 NOT NULL PRIMARY KEY)"]
    "INSERT INTO probe_n SELECT k FROM probe_t"
    (SameTransaction [(Target, "probe_n"), (Source, "probe_t")]) RelfilenodeOnly

-- The probes as the oracle's runner reads them

||| A mode as `pg_locks.mode` names it.
pgLocksMode : TableLockMode -> String
pgLocksMode AccessShare          = "AccessShareLock"
pgLocksMode RowShare             = "RowShareLock"
pgLocksMode RowExclusive         = "RowExclusiveLock"
pgLocksMode ShareUpdateExclusive = "ShareUpdateExclusiveLock"
pgLocksMode Share                = "ShareLock"
pgLocksMode ShareRowExclusive    = "ShareRowExclusiveLock"
pgLocksMode Exclusive            = "ExclusiveLock"
pgLocksMode AccessExclusive      = "AccessExclusiveLock"

subjectsOfObservation : LockObservation -> List (LockSubject, String)
subjectsOfObservation (SameTransaction ss) = ss
subjectsOfObservation (WhileWaiting _ ss)  = ss

observationJson : LockObservation -> Json
observationJson (SameTransaction _) = JObject [("kind", JString "sameTransaction")]
observationJson (WhileWaiting h _)  = JObject [("holder", JString (pgLocksMode h)), ("kind", JString "whileWaiting")]

costJson : CostObservation -> Json
costJson RelfilenodeOnly = JObject [("kind", JString "relfilenode")]
costJson (CounterexampleRow rows st) =
  JObject [("kind", JString "counterexample"), ("rows", JArray (map JString rows)), ("sqlstate", JString st)]

||| The fixture tables a row says the statement rewrites.
rewrites : DdlOpKind -> List (LockSubject, String) -> List String
rewrites kind subjects =
  concatMap (\e => case e.cost of
                      RewriteHeap => lookupName e.subject subjects
                      _ => []) (axiomOf kind).effects

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| One probe: `op` the kind's number (Migrate.Kinds ddlOpNumber), `setup` the fixture then the probe's own setup,
||| `statement`, `observe` how its locks are read, `expected` the locks (`locktype` relation, `mode`, `relation`) and
||| the rewritten relations its row states, `cost` its cost observation and `teardown` what runs after it whatever it
||| did. A relation not named in `expected.locks` may hold at most ACCESS SHARE.
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| One probe: `op` the kind's number (Migrate.Kinds ddlOpNumber), `fixture` the tables every probe starts from,
||| `setup` the probe's own, `statement`, `observe` how its locks are read, `expected` the locks (`locktype` relation,
||| `mode`, `relation`) and the rewritten relations its row states, `cost` its cost observation and `teardown` what runs
||| after it whatever it did. A relation not named in `expected.locks` may hold at most ACCESS SHARE.
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
export
probeJson : DdlOpKind -> Json
probeJson k =
  let p = ddlProbe k
      subjects = subjectsOfObservation p.probeLocks in
  JObject
    [ ("cost", costJson p.probeCost)
    , ("expected", JObject
        [ ("locks", JArray (map (\tm => JObject [ ("locktype", JString "relation"), ("mode", JString (pgLocksMode (snd tm)))
                                                 , ("relation", JString (fst tm)) ]) (expectedLocks k subjects)))
        , ("rewrites", JArray (map JString (rewrites k subjects))) ])
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
    , ("observe", observationJson p.probeLocks)
    , ("op", JInt (cast (ddlOpNumber k)))
    , ("setup", JArray (map JString (probeFixture ++ p.probeSetup)))
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    , ("fixture", JArray (map JString probeFixture))
    , ("observe", observationJson p.probeLocks)
    , ("op", JInt (cast (ddlOpNumber k)))
    , ("setup", JArray (map JString p.probeSetup))
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    , ("statement", JString p.probeStatement)
    , ("teardown", JArray (map JString probeTeardown))
    ]

||| Every probe, one per statement kind, as one JSON array.
export
probesJson : String
probesJson = printJson (JArray (map probeJson allDdlOpKinds))
