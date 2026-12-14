||| An installation's admin value: every statement the deploy verbs run against its database, as `admin/<root>.ts`
||| holds them (packages/run/src/admin.ts's `Admin`, field for field; N-EMIT's Emit.Admin prints it). Each statement is
||| a typed SQL statement with its parameter types and result columns, never text: N-EMIT makes each a content-named
||| Program.Stmt by its one constructor when it prints.
|||
||| `grizzle migrate` applies one committed folder as ONE transaction (Migrate.Draft): it takes the history lock
||| (`lock`, NOWAIT; the CLI retries a 55P03 in a fresh transaction until its bounded wait ends, then refuses typed), reads
||| the applied receipts (`applied`) and the live leases (`live`) under it, runs the folder's files, writes one receipt
||| per file (`record`: folder, file, SHA-256 of the text), and sets the binding it serves (`serve`), all before COMMIT.
||| The live leases are what the engine's admission re-checks against the next publications before any file runs.
module Grizzle.Migrate.Admin

import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Encoding.Sha256
import Grizzle.Name
import Grizzle.Sql.Ast
import Grizzle.Program

%default total

||| One admin statement: the statement, its `$n` parameters' types in order, and its result columns.
public export
record AdminStmt where
  constructor MkAdminStmt
  statement : SqlStmt
  params    : List SqlType
  columns   : List Column

||| `grizzle migrate`'s statements over the installation's migration history (MigrationHistoryTable) and leases.
public export
record AdminHistory where
  constructor MkAdminHistory
  ||| LOCK TABLE the history IN SHARE ROW EXCLUSIVE MODE NOWAIT (55P03 when held).
  lock            : AdminStmt
  ||| After a refused lock: per table, a waiting SHARE UPDATE EXCLUSIVE request; a row names each table still held.
  autovacuumProbe : AdminStmt
  ||| Every applied file: folder, file, digest, in application order.
  applied         : AdminStmt
  ||| Writes one receipt per file (folder, file, digest) as applied, in the transaction that applied it (admin.ts `record`; a
  ||| keyword here).
  receipt         : AdminStmt
  ||| Sets the installation migrating, in a transaction of its own before a breaking migration's first change.
  fence           : AdminStmt
  ||| Serves the given contracts (`text[]`) under the detected advice mode (`text`): the migration's last statement.
  serve           : AdminStmt
  ||| Every unexpired lease: contract (sha256 hex) and the folder whose snapshot holds its generation, by contract.
  live            : AdminStmt

||| `grizzle verify`: the server's plan-advice mode, and every planned statement's case (Program.VerifyCase, built from
||| N-PLANAUTH's planned statements).
public export
record AdminVerify where
  constructor MkAdminVerify
  adviceMode : AdminStmt
  cases      : List VerifyCase

||| `grizzle gc`: the objects no live binding references, and their drop.
public export
record AdminGc where
  constructor MkAdminGc
  mark  : AdminStmt
  sweep : AdminStmt

||| An installation's admin value (format grizzle.admin, version 1, fixed by the printer).
public export
record Admin where
  constructor MkAdmin
  root         : RootName
  internals    : SqlIdent
  ||| The digest of the schema description this value was generated from.
  description  : Digest
  serverChecks : AdminStmt
  history      : AdminHistory
  drift        : AdminStmt
  verify       : AdminVerify
  gc           : AdminGc
  uninstall    : AdminStmt
