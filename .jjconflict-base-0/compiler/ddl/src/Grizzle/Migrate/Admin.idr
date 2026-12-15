||| An installation's admin value: every statement the deploy verbs run against its database, as `admin/<root>.ts`
||| holds them (packages/run/src/admin.ts's `Admin`, field for field; N-EMIT's Emit.Admin prints it). Each statement is
||| a typed SQL statement with its parameter types and result columns, never text: N-EMIT makes each a content-named
||| Program.Stmt by its one constructor when it prints.
|||
||| `grizzle migrate` applies one committed folder as ONE transaction (Migrate.Draft): it takes the lock over every
||| internals table (`lock`, a utility statement, NOWAIT; the CLI retries a 55P03 in a fresh transaction until its bounded
||| wait ends, then refuses typed), so no lease is registered while it runs; reads the applied receipts (`applied`), the
||| leases (`live`), the installation (`installation`, `accepted`) and the generations (`generations`) under it; moves the
||| installation's state through `transition` (raising GZ002 from any state but the move's own); holds the folder's
||| installation contract and its members (`contract`, `member`) and its generation (`generation`), runs the folder's
||| files, writes one receipt per file (`receipt`: ordinal, folder, file, SHA-256 of the text), and states the contracts
||| it accepts (`withdraw`, `accept`), all before COMMIT. The leases are
||| what the engine's admission re-checks against the next publications before any file runs.
module Grizzle.Migrate.Admin

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
import Grizzle.Ddl.Key
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
import Grizzle.Ddl.Key
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
import Grizzle.Ddl.Key
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
import Grizzle.Ddl.Key
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Encoding.Sha256
import Grizzle.Name
import Grizzle.Sql.Ast
import Grizzle.Program
import Grizzle.Ddl.Object
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
import Grizzle.Ddl.Snapshot
import Data.List1
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import Grizzle.Ddl.Print
import Grizzle.Sql.Print
import Grizzle.Ddl.Snapshot
import Data.List1
import Data.Vect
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
import Grizzle.Base.Collections

%default total

||| A utility statement: run as itself, never prepared (PostgreSQL cannot PREPARE it: 42601), with no parameter and no
||| result. N-EMIT prints it as text alone.
public export
record UtilityStmt where
  constructor MkUtilityStmt
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  statement : SqlStmt

||| One admin statement, run prepared: the statement, its `$n` parameters' types in order, and its result columns.
public export
record AdminStmt where
  constructor MkAdminStmt
  statement : SqlBody
  params    : List SqlType
  columns   : List Column
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  statement : SqlStmt 0

||| A utility statement's text, as the runtime runs it.
export
utilityText : UtilityStmt -> String
utilityText u = printSql u.statement

||| One admin statement, run prepared: its `$n` parameters' types in order, the statement over exactly those, and its
||| result columns.
public export
record AdminStmt where
  constructor MkAdminStmt
  {arity : Nat}
  params    : Vect arity SqlType
  statement : SqlBody arity
  columns   : List Column
  ||| It names no object but the installation's internals (proved by its form, so it is advised by none).
  {auto 0 internalsOnly : relationsNamed statement = []}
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

||| `grizzle migrate`'s statements over the installation's internals tables.
public export
record AdminHistory where
  constructor MkAdminHistory
  ||| LOCK TABLE every internals table the folder reads or writes IN SHARE ROW EXCLUSIVE MODE NOWAIT (55P03 when held):
  ||| a lease registered meanwhile waits for the migration's COMMIT, so `live` read under it is every lease there is.
  lock            : UtilityStmt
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
  ||| The running role's standing (`bool` superuser, `bool` may create roles, `bool` may create in the database, `text`
  ||| the plan-advice mode the server gives it, `text` the database): read before any folder, checked against the
  ||| installer and the plan-advice switch the configuration states.
  installer       : AdminStmt
  ||| The role `$1` (`text`, one of the committed snapshot's) if it stands and the running role holds no ADMIN OPTION on it
  ||| (`text`): a managed administrator acts for each role it owns objects through (Ddl.Print.actingFor).
  unadministered  : AdminStmt
  ||| Every stored large object (`int8` id, `text` owner): grizzle writes none, so `grizzle migrate` refuses, naming each,
  ||| its owner and the statement that removes it, before any folder; it never removes one itself.
  largeObjects    : AdminStmt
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
  ||| After a refused lock: per table, a waiting SHARE UPDATE EXCLUSIVE request; a row names each table still held.
  autovacuumProbe : AdminStmt
  ||| Every applied file: folder, file, digest, in application order.
  applied         : AdminStmt
  ||| Writes one file's receipt (ordinal `int8`, folder `text`, file `text`, digest `bytea`) in the transaction that
  ||| applies it, after its folder's generation (the receipt's folder references it).
  receipt         : AdminStmt
  ||| The first folder's installation row, ready, under the detected advice mode (`text`, Off or On). A second install
  ||| meets the row's key (23505).
  install         : AdminStmt
  ||| Ready to Migrating, in a transaction of its own before a breaking folder's first change (`transition`): any other
  ||| state raises GZ002 and the transaction commits nothing.
  fence           : AdminStmt
  ||| Migrating to Ready with nothing applied, a failed folder given up (`transition`); from Ready, GZ002.
  rollback        : AdminStmt
  ||| A later folder's move from Ready, staying Ready (`transition`); from Migrating, GZ002, its whole folder undone.
  serveFromReady  : AdminStmt
  ||| A fenced folder's (or its retry's) move from Migrating to Ready (`transition`); from Ready, GZ002.
  serveRetry      : AdminStmt
  ||| Sets the installation's advice mode (`text`, Off or On) in the folder's transaction.
  adviceMode      : AdminStmt
  ||| Withdraws every accepted contract, in the folder's transaction, before `accept` states the new set.
  withdraw        : AdminStmt
  ||| Accepts one installation contract (its id, `bytea`), one the internals hold (its foreign key); accepting it again
  ||| changes nothing.
  accept          : AdminStmt
  ||| Holds one installation contract (its id, `bytea`): an id is the digest of its members, so holding it again (a
  ||| return to a prior contract, or a generation that changes no login's member) changes nothing.
  contract        : AdminStmt
  ||| Holds one member of an installation contract (its id `bytea`, the login `text`, its member `bytea`), after the
  ||| contract; holding it again changes nothing.
  member          : AdminStmt
  ||| Writes the folder's generation (ordinal `int8`, folder `text`, contract `bytea`) in the transaction that applies
  ||| it: one row per folder, a folder of no file included. The ordinal is the key and the folder unique; the contract is
  ||| not, so a folder that changes no contract, or returns to a prior one, is a generation of its own.
  generation      : AdminStmt
  ||| Every lease row (deployment `text`, login `text`, member `bytea`), read as it stands: no join, no window. A lease is
  ||| live while its row exists.
  live            : AdminStmt
  ||| Ends a deployment's leases (`$1` its id, `text`): the one explicit drain, run when the deployment is gone. A lease
  ||| ends here and nowhere else.
  drain           : AdminStmt
  ||| Whether the installer may grant CONNECT on this database (`bool`): read before any folder that installs or retires a
  ||| login, which grants or revokes its CONNECT; false refuses the migration, naming the database, before it runs.
  connectGrantable : AdminStmt
  ||| The installation's one row: its state (`text`) and advice mode (`text`). readInstallation types it with the
  ||| accepted contracts; a committed Migrating left by a failed folder reads as itself.
  installation    : AdminStmt
  ||| Every accepted installation contract's id (`bytea`), in order: a rollback-eligible one with no lease included.
  accepted        : AdminStmt
  ||| Every generation (contract `bytea`, folder, ordinal) in ordinal order: the latest is the one the committed
  ||| snapshot holds.
  generations     : AdminStmt
  ||| Every member of every installation contract the internals hold (contract `bytea`, login `text`, member `bytea`),
  ||| in key order: read under the lock after a folder's contract and member inserts, which leave a row already held
  ||| as it is, so the CLI confirms the rows are exactly the snapshot's members before it treats a repeat as verified.
  members         : AdminStmt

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

||| An installation's admin value (format grizzle.admin, version 1, fixed by the printer). Its internals schema is
||| `spell (InternalsSchema root)`, derived by the printer, never a second field.
public export
record Admin where
  constructor MkAdmin
  root         : RootName
  ||| The digest of the schema description this value was generated from.
  description  : Digest
  serverChecks : AdminStmt
  history      : AdminHistory
  drift        : AdminStmt
  verify       : AdminVerify
  gc           : AdminGc
  uninstall    : AdminStmt

-- The builders ------------------------------------------------------------------------------------------------------
--
-- The internals tables and the history statements over them, every name spelled by Name.spell over the internals'
-- typed tables and columns (no text name anywhere). Leases have no window (the lead's ruling), so `live` is every lease
-- row; the installation's state moves only through `transition`, which raises GZ002 when no row moves.

internalsOf : RootName -> Obj
internalsOf = InternalsSchema

export
tableOf : RootName -> InternalTable -> QualIdent
tableOf r t = spellIn (internalsOf r) (Fixed (internalTable t))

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
||| An internals table as a statement names it: an internals object of the installation, never a checked relation.
export
tableRef : RootName -> InternalTable -> ObjRef
tableRef r t = Internals r (Fixed (internalTable t))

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
colOf : InternalColumn -> SqlIdent
colOf c = spell (Fixed (internalColumn c))

conName : InternalTable -> InternalConstraintName -> SqlIdent
conName t n = spell (InternalConstraint t n)

column : InternalTable -> InternalColumn -> SqlType -> ColumnObj
column t c ty = StoredColumn (colOf c) ty (conName t (InternalNotNull c)) Supplied

text : SqlType
text = TyBuiltin TText

int8 : SqlType
int8 = TyBuiltin TInt8

bytea : SqlType
bytea = TyBuiltin TBytea

-- A text literal the code itself states.
export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
lit : (s : String) -> {auto 0 ok : hasNul s = False} -> SqlExpr NotNull
lit s = ELit (LitText s ok)
=======
lit : {0 ar : Nat} -> (s : String) -> {auto 0 ok : hasNul s = False} -> SqlExpr ar NotNull
lit s = ELit (LitText (MkPgText s ok))
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
lit : {0 ar : Nat} -> (s : String) -> {auto 0 ok : hasNul s = False} -> SqlExpr ar NotNull
lit s = ELit (LitText (MkPgText s ok))
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
lit : {0 ar : Nat} -> (s : String) -> {auto 0 ok : hasNul s = False} -> SqlExpr ar NotNull
lit s = ELit (LitText (MkPgText s ok))
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
lit : {0 ar : Nat} -> (s : String) -> {auto 0 ok : hasNul s = False} -> SqlExpr ar NotNull
lit s = ELit (LitText (MkPgText s ok))
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

||| An installation's state: ready (serving its accepted contracts) or migrating (fenced before a breaking change).
||| Each is written as its one literal, never a text a caller supplies.
public export
data InstallationState = Ready | Migrating

export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
stateLit : InstallationState -> SqlExpr NotNull
=======
stateLit : {0 ar : Nat} -> InstallationState -> SqlExpr ar NotNull
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
stateLit : {0 ar : Nat} -> InstallationState -> SqlExpr ar NotNull
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
stateLit : {0 ar : Nat} -> InstallationState -> SqlExpr ar NotNull
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
stateLit : {0 ar : Nat} -> InstallationState -> SqlExpr ar NotNull
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
stateLit Ready = lit "ready"
stateLit Migrating = lit "migrating"

||| What `grizzle migrate` does to an installed installation, each under the internals lock and each one `transition`:
||| - Fence: Ready to Migrating, before a breaking folder (`fence`);
||| - Apply: the next folder from Ready, staying Ready (`serveFromReady`);
||| - Retry: the fenced folder from Migrating (its first attempt or a retry), ending Ready (`serveRetry`);
||| - Rollback: Migrating to Ready with nothing applied, giving a failed folder up (`rollback`).
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
public export
data Move = Fence | Apply | Retry | Rollback

||| A move's source and destination states: the three edges the state machine has (a fence, an apply staying ready,
||| a retry or rollback leaving migrating), and no other.
export
moveStates : Move -> (InstallationState, InstallationState)
moveStates Fence = (Ready, Migrating)
moveStates Apply = (Ready, Ready)
moveStates Retry = (Migrating, Ready)
moveStates Rollback = (Migrating, Ready)
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| A move is indexed by the state it leaves and the state it reaches: the three edges the state machine has (a fence,
||| an apply staying ready, a retry or rollback leaving migrating), and no other is writable.
public export
data Move : InstallationState -> InstallationState -> Type where
  Fence    : Move Ready Migrating
  Apply    : Move Ready Ready
  Retry    : Move Migrating Ready
  Rollback : Move Migrating Ready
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

-- One internal table: its columns (each NOT NULL under its own name), its primary key and its other constraints.
table : RootName -> InternalTable -> NonEmpty (InternalColumn, SqlType) -> (pk : KeyShape) -> List TableConstraint -> TableObj
table r t cols pk more =
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  MkTableObj (tableOf r t) Logged (neMap (\(c, ty) => column t c ty) cols) (conName t InternalPrimaryKey, pk) more
=======
  MkTableObj (tableOf r t) Logged (neMap (\(c, ty) => column t c ty) cols) (conName t InternalPrimaryKey, pk) more Written
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
  MkTableObj (tableOf r t) Logged (neMap (\(c, ty) => column t c ty) cols) (conName t InternalPrimaryKey, pk) more Written FullPages
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  MkTableObj (tableOf r t) Logged (neMap (\(c, ty) => column t c ty) cols) (conName t InternalPrimaryKey, pk) more Written FullPages
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  MkTableObj (tableOf r t) Logged (neMap (\(c, ty) => column t c ty) cols) (conName t InternalPrimaryKey, pk) more Written FullPages
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

unique : InternalTable -> NonEmpty InternalColumn -> KeyShape -> TableConstraint
unique t cs k = UniqueKey (conName t (InternalUnique cs)) k

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
check : InternalTable -> InternalColumn -> SqlExpr NotNull -> TableConstraint
check t c e = RowCheck (conName t (InternalCheck c)) e

unqual : InternalColumn -> SqlExpr NotNull
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
check : InternalTable -> InternalColumn -> SqlExpr 0 NotNull -> TableConstraint
check t c e = RowCheck (conName t (InternalCheck c)) e

unqual : {0 ar : Nat} -> InternalColumn -> SqlExpr ar NotNull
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
unqual c = EUnqualCol (colOf c)

nonNegative : InternalTable -> TableConstraint
nonNegative t = check t ColOrdinal (EBinOp OpGte (unqual ColOrdinal) (ELit (LitInt 0)))

one : InternalColumn -> KeyShape
one c = PlainKey (MkNonEmpty (colOf c) []) Refl

-- A digest column holds exactly SHA-256's 32 bytes.
digestLength : InternalTable -> InternalColumn -> TableConstraint
digestLength t c = check t c (EBinOp OpEq (EFnCall (Catalog FnOctetLength) [unqual c]) (ELit (LitInt 32)))

||| The installation's internals tables, created by its first folder:
||| - `contract`: one row per installation contract the installation has held, its id (32 bytes, the framed SHA-256 of
|||   its members, Ddl.Snapshot.contractId);
||| - `contract_member`: each contract's members, one per login (contract, login), each the login's own contract id (32
|||   bytes); a contract's members are fixed by its id, so its rows are written once and never changed;
||| - `generation`: one row per applied folder, a folder of no file included: its ordinal the key (never negative), its
|||   folder unique, its installation contract (not unique: a folder may keep or return to a contract);
||| - `migration_history`: one receipt per applied file, in order (ordinal, never negative), its folder (a generation's)
|||   and file unique together, and the SHA-256 digest of its text;
||| - `installation`: one row (its key `true`, by CHECK), its state (ready or migrating) and advice mode (Off or On);
||| - `accepted_contract`: the installation contracts the installation accepts;
||| - `binding_lease`: one row per leased binding (deployment, login, member), live while it exists;
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| - `plan_verdict`: the verifier's verdict per mode and statement.
=======
||| - `plan_verdict`: the verifier's verdict per mode and statement;
||| - `cache_probe`: one row (its key `true`, by CHECK), the counter `n` the cache probe reads and `cache_probe_bump`
|||   moves, written at install and by nothing else, so a binding that answers the same `n` across a bump caches reads.
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
||| - `plan_verdict`: the verifier's verdict per mode and statement;
||| - `cache_probe`: one row (its key `true`, by CHECK), the counter `n` the cache probe reads and `cache_probe_bump`
|||   moves, written at install and by nothing else, so a binding that answers the same `n` across a bump caches reads.
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
||| - `plan_verdict`: the verifier's verdict per mode and statement;
||| - `cache_probe`: one row (its key `true`, by CHECK), the counter `n` the cache probe reads and `cache_probe_bump`
|||   moves, written at install and by nothing else, so a binding that answers the same `n` across a bump caches reads.
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
||| - `plan_verdict`: the verifier's verdict per mode and statement;
||| - `cache_probe`: one row (its key `true`, by CHECK), the counter `n` the cache probe reads and `cache_probe_bump`
|||   moves, written at install and by nothing else, so a binding that answers the same `n` across a bump caches reads.
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
export
internalTables : RootName -> List TableObj
internalTables r =
  [ table r TableContract (MkNonEmpty (ColId, bytea) []) (one ColId) [digestLength TableContract ColId]
  , table r TableContractMember (MkNonEmpty (ColContract, bytea) [(ColLogin, text), (ColMember, bytea)])
      (PlainKey (MkNonEmpty (colOf ColContract) [colOf ColLogin]) Refl) [digestLength TableContractMember ColMember]
  , table r TableGeneration (MkNonEmpty (ColOrdinal, int8) [(ColFolder, text), (ColContract, bytea)]) (one ColOrdinal)
      [ unique TableGeneration (MkNonEmpty ColFolder []) (one ColFolder), nonNegative TableGeneration ]
  , table r TableMigrationHistory (MkNonEmpty (ColOrdinal, int8) [(ColFolder, text), (ColFile, text), (ColDigest, bytea)])
      (one ColOrdinal)
      [ unique TableMigrationHistory (MkNonEmpty ColFolder [ColFile]) (PlainKey (MkNonEmpty (colOf ColFolder) [colOf ColFile]) Refl)
      , nonNegative TableMigrationHistory ]
  , table r TableInstallation (MkNonEmpty (ColId, TyBuiltin TBool) [(ColState, text), (ColAdviceMode, text)]) (one ColId)
      [ check TableInstallation ColId (unqual ColId)
      , check TableInstallation ColState (EInList (unqual ColState) (stateLit Ready ::: [stateLit Migrating]))
      , check TableInstallation ColAdviceMode (EInList (unqual ColAdviceMode) (adviceLit AdviceOffText ::: [adviceLit AdviceOnText])) ]
  , table r TableAcceptedContract (MkNonEmpty (ColContract, bytea) []) (one ColContract) []
  , table r TableBindingLease (MkNonEmpty (ColDeployment, text) [(ColLogin, text), (ColMember, bytea)])
      (PlainKey (MkNonEmpty (colOf ColDeployment) [colOf ColLogin, colOf ColMember]) Refl) []
  , table r TablePlanVerdict (MkNonEmpty (ColMode, text) [(ColStatement, text), (ColVerdict, text), (ColNotes, TyArray text)])
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
      (PlainKey (MkNonEmpty (colOf ColMode) [colOf ColStatement]) Refl) [] ]
=======
      (PlainKey (MkNonEmpty (colOf ColMode) [colOf ColStatement]) Refl) [] 
  , table r TableCacheProbe (MkNonEmpty (ColId, TyBuiltin TBool) [(ColCount, int8)]) (one ColId) [check TableCacheProbe ColId (unqual ColId)] ]
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
      (PlainKey (MkNonEmpty (colOf ColMode) [colOf ColStatement]) Refl) [] 
  , table r TableCacheProbe (MkNonEmpty (ColId, TyBuiltin TBool) [(ColCount, int8)]) (one ColId) [check TableCacheProbe ColId (unqual ColId)] ]
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
      (PlainKey (MkNonEmpty (colOf ColMode) [colOf ColStatement]) Refl) [] 
  , table r TableCacheProbe (MkNonEmpty (ColId, TyBuiltin TBool) [(ColCount, int8)]) (one ColId) [check TableCacheProbe ColId (unqual ColId)] ]
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
      (PlainKey (MkNonEmpty (colOf ColMode) [colOf ColStatement]) Refl) [] 
  , table r TableCacheProbe (MkNonEmpty (ColId, TyBuiltin TBool) [(ColCount, int8)]) (one ColId) [check TableCacheProbe ColId (unqual ColId)] ]
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

fkey : RootName -> InternalTable -> InternalColumn -> InternalTable -> InternalColumn -> ForeignKeyObj
fkey r t c target tc =
  MkForeignKeyObj (conName t (InternalForeignKey (MkNonEmpty c []))) (tableOf r t) (tableOf r target)
    (PlainRef (MkNonEmpty (colOf c, colOf tc) []) Refl NoAction)

||| The internals' foreign keys, created after their tables: a member's, a generation's and an accepted contract are
||| contracts the internals hold, and a receipt's folder is a generation's.
export
internalForeignKeys : RootName -> List ForeignKeyObj
internalForeignKeys r =
  [ fkey r TableContractMember ColContract TableContract ColId, fkey r TableGeneration ColContract TableContract ColId
  , fkey r TableMigrationHistory ColFolder TableGeneration ColFolder, fkey r TableAcceptedContract ColContract TableContract ColId ]

alias : SqlIdent
alias = spell (Alias 0)

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
item : SqlIdent -> InternalColumn -> SelectItem
item a c = SelectExpr (ECol a (colOf c)) (Labelled (colOf c))

select : List1 SelectItem -> List FromItem -> WhereClause -> List OrderItem -> SelectStmt
select items from w order = MkSelectStmt False [] (BodySingle (MkSelectCore SelectAll items from w [] NoHaving)) order NoLimit NoOffset NoRowLock

-- A read of one table's given columns, in the given order: its select items and its result columns from one list, so
-- they cannot differ.
readOf : RootName -> InternalTable -> List1 (InternalColumn, SqlType) -> List OrderItem -> AdminStmt
readOf r t cols order =
  MkAdminStmt
    (BodySelect (select (map (\(c, _) => item alias c) cols) [FromTable (tableOf r t) alias] NoWhere order))
    [] (map (\(c, ty) => MkColumn (identText (colOf c)) ty) (forget cols))

ascBy : InternalColumn -> OrderItem
ascBy c = MkOrderItem (ECol alias (colOf c)) SortAsc

insertOf : RootName -> InternalTable -> List1 InternalColumn -> List1 (SqlExpr NotNull) -> InsertStmt
insertOf r t cs vs = MkInsertStmt [] (tableOf r t) alias (map colOf cs) (InsertValues (vs ::: [])) NoConflict NoRowsReturned

-- An insert that leaves a row already standing under the key `k` as it is.
insertKept : RootName -> InternalTable -> List1 InternalColumn -> List1 (SqlExpr NotNull) -> (k : List1 InternalColumn) -> InsertStmt
insertKept r t cs vs k =
  MkInsertStmt [] (tableOf r t) alias (map colOf cs) (InsertValues (vs ::: [])) (ConflictNothing (ConflictCols (map colOf k))) NoRowsReturned
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
item : {0 ar : Nat} -> SqlIdent -> InternalColumn -> SelectItem ar
item a c = SelectExpr (ECol a (colOf c)) (Labelled (colOf c))

select : {0 ar : Nat} -> List1 (SelectItem ar) -> List (FromItem ar) -> WhereClause ar -> List (OrderItem ar) -> SelectStmt ar
select items from w order = MkSelectStmt [] (BodySingle (MkSelectCore SelectAll items from w [] NoHaving)) order NoLimit NoOffset

-- A read of one table's given columns, in the given order.
readBody : {0 ar : Nat} -> RootName -> InternalTable -> List1 (InternalColumn, SqlType) -> List (OrderItem ar) -> SqlBody ar
readBody r t cols order = BodySelect (select (map (\(c, _) => item alias c) cols) [FromTable (tableRef r t) alias] NoWhere order)

-- A read of one table's given columns, in the given order: its select items and its result columns from one list, so
-- they cannot differ. That it names the internals alone is decided at each read, where its columns and order are
-- stated (an abstract list of items or order keys could hold anything).
readOf : (r : RootName) -> (t : InternalTable) -> (cols : List1 (InternalColumn, SqlType)) -> (order : List (OrderItem 0))
      -> {auto 0 internalsOnly : relationsNamed (readBody r t cols order) = []} -> AdminStmt
readOf r t cols order =
  MkAdminStmt []
    (readBody r t cols order)
    (map (\(c, ty) => MkColumn (identText (colOf c)) ty) (forget cols))

ascBy : {0 ar : Nat} -> InternalColumn -> OrderItem ar
ascBy c = MkOrderItem (ECol alias (colOf c)) SortAsc

insertOf : {0 ar : Nat} -> RootName -> InternalTable -> List1 InternalColumn -> List1 (SqlExpr ar NotNull) -> InsertStmt ar
insertOf r t cs vs = MkInsertStmt [] (tableRef r t) alias (map colOf cs) (InsertValues (vs ::: [])) NoConflict NoRowsReturned

-- An insert that leaves a row already standing under the key `k` as it is.
insertKept : {0 ar : Nat} -> RootName -> InternalTable -> List1 InternalColumn -> List1 (SqlExpr ar NotNull) -> (k : List1 InternalColumn) -> InsertStmt ar
insertKept r t cs vs k =
  MkInsertStmt [] (tableRef r t) alias (map colOf cs) (InsertValues (vs ::: [])) (ConflictNothing (ConflictCols (map colOf k))) NoRowsReturned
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

||| LOCK every internals table the folder reads or writes SHARE ROW EXCLUSIVE NOWAIT, in one statement and one order: a
||| held lock answers 55P03 at once (the CLI retries in a fresh transaction until its bounded wait ends), and a lease's
||| registration (ROW EXCLUSIVE) waits for the folder's COMMIT, so the leases read under it are every lease there is.
export
historyLock : RootName -> UtilityStmt
historyLock r =
  MkUtilityStmt (StmtLockTable (map (tableOf r) (TableMigrationHistory ::: [TableGeneration, TableContract, TableContractMember, TableInstallation, TableAcceptedContract, TableBindingLease]))
                               ShareRowExclusive NoWait)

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
||| The retirement barrier: `LOCK TABLE <internals>.accepted_contract, <internals>.binding_lease IN ACCESS EXCLUSIVE MODE
||| NOWAIT`, run first in a folder's transaction when the folder retires a contract (its accepted set loses one). A call
||| holding the call gate (Program.callGate) or a lease registration in flight makes it fail at once (55P03), never wait;
||| once held, every call after it locks the gate after its COMMIT and reads the retirement.
export
historyRetirementLock : RootName -> UtilityStmt
historyRetirementLock r =
  MkUtilityStmt (StmtLockTable (map (tableOf r) (TableAcceptedContract ::: [TableBindingLease])) AccessExclusive NoWait)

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
||| Every receipt, in application order: folder, file, digest.
export
historyApplied : RootName -> AdminStmt
historyApplied r =
  readOf r TableMigrationHistory ((ColFolder, text) ::: [(ColFile, text), (ColDigest, bytea)]) [ascBy ColOrdinal]

||| One receipt: ordinal, folder, file, digest ($1..$4), in the transaction that applies the file.
export
historyReceipt : RootName -> AdminStmt
historyReceipt r =
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  MkAdminStmt (BodyInsert (insertOf r TableMigrationHistory (ColOrdinal ::: [ColFolder, ColFile, ColDigest]) (EParam 0 ::: [EParam 1, EParam 2, EParam 3])))
    [int8, text, text, bytea] []

||| The first folder's installation row: ready, under the advice mode ($1). A second meets the key (23505).
export
historyInstall : RootName -> AdminStmt
historyInstall r =
  MkAdminStmt (BodyInsert (insertOf r TableInstallation (ColId ::: [ColState, ColAdviceMode]) (ELit (LitBool True) ::: [stateLit Ready, EParam 0])))
    [text] []

-- `transition(from, to)` for one move: its states from moveStates, so no caller can state an edge the machine lacks.
moveCall : RootName -> Move -> AdminStmt
moveCall r m =
  let (from, to) = moveStates m in
  MkAdminStmt
    (BodySelect (select (SelectExpr (EFnCall (Installed (spellIn (internalsOf r) (Fixed TransitionFn))) [stateLit from, stateLit to]) DerivedLabel ::: [])
                        [] NoWhere []))
    [] [MkColumn (identText (spell (Fixed TransitionFn))) (TyBuiltin TBool)]
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  MkAdminStmt [int8, text, text, bytea] (BodyInsert (insertOf r TableMigrationHistory (ColOrdinal ::: [ColFolder, ColFile, ColDigest]) (EParam 0 ::: [EParam 1, EParam 2, EParam 3])))
    []

||| The first folder's installation row, ready, under the advice mode ($1), and the cache probe's one row at 0, in one
||| statement. A second meets either key (23505).
-- The cache probe's one row at 0, a CTE of the installation's first insert.
cacheProbeCte : RootName -> Cte 1
cacheProbeCte r =
  MkCte (spell (SubplanName 1)) [] CteDefault
    (BodyInsert (insertOf r TableCacheProbe (ColId ::: [ColCount]) (ELit (LitBool True) ::: [ELit (LitInt 0)])))

export
historyInstall : RootName -> AdminStmt
historyInstall r =
  MkAdminStmt [text] (BodyInsert (MkInsertStmt [cacheProbeCte r] (tableRef r TableInstallation) alias (map colOf (ColId ::: [ColState, ColAdviceMode]))
    (InsertValues ((ELit (LitBool True) ::: [stateLit Ready, EParam 0]) ::: [])) NoConflict NoRowsReturned))
    []

-- `transition(from, to)` for one move: its states its type's, so no caller can state an edge the machine lacks.
moveBody : {0 ar : Nat} -> RootName -> InstallationState -> InstallationState -> SqlBody ar
moveBody r from to =
  BodySelect (select (SelectExpr (EFnCall (Installed (Internals r (Fixed TransitionFn))) [stateLit from, stateLit to]) DerivedLabel ::: [])
                     [] NoWhere [])

-- That it names the internals alone is decided at each move, where its states are known.
moveCall : {from, to : InstallationState} -> (r : RootName) -> Move from to
        -> {auto 0 internalsOnly : relationsNamed (moveBody {ar = 0} r from to) = []} -> AdminStmt
moveCall r _ =
  MkAdminStmt []
    (moveBody r from to)
    [MkColumn (identText (spell (Fixed TransitionFn))) (TyBuiltin TBool)]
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
historyFence : RootName -> AdminStmt
historyFence r = moveCall r Fence

export
historyRollback : RootName -> AdminStmt
historyRollback r = moveCall r Rollback

export
historyServeFromReady : RootName -> AdminStmt
historyServeFromReady r = moveCall r Apply

export
historyServeRetry : RootName -> AdminStmt
historyServeRetry r = moveCall r Retry

||| The installation's advice mode ($1), in the folder's transaction.
export
historyAdviceMode : RootName -> AdminStmt
historyAdviceMode r =
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  MkAdminStmt
    (BodyUpdate (MkUpdateStmt [] (tableOf r TableInstallation) alias (MkSetAssign (colOf ColAdviceMode) (EParam 0) ::: []) [] DmlNoWhere NoReturning))
    [text] []
=======
  MkAdminStmt [text]
    (BodyUpdate (MkUpdateStmt [] (tableRef r TableInstallation) alias (MkSetAssign (colOf ColAdviceMode) (EParam 0) ::: []) [] DmlNoWhere NoReturning))
    []
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
  MkAdminStmt [text]
    (BodyUpdate (MkUpdateStmt [] (tableRef r TableInstallation) alias (MkSetAssign (colOf ColAdviceMode) (EParam 0) ::: []) [] DmlNoWhere NoReturning))
    []
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  MkAdminStmt [text]
    (BodyUpdate (MkUpdateStmt [] (tableRef r TableInstallation) alias (MkSetAssign (colOf ColAdviceMode) (EParam 0) ::: []) [] DmlNoWhere NoReturning))
    []
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  MkAdminStmt [text]
    (BodyUpdate (MkUpdateStmt [] (tableRef r TableInstallation) alias (MkSetAssign (colOf ColAdviceMode) (EParam 0) ::: []) [] DmlNoWhere NoReturning))
    []
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

||| Every accepted contract withdrawn, before the folder accepts its set.
export
historyWithdraw : RootName -> AdminStmt
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
historyWithdraw r = MkAdminStmt (BodyDelete (MkDeleteStmt [] (tableOf r TableAcceptedContract) alias [] DmlNoWhere NoRowsReturned)) [] []
=======
historyWithdraw r = MkAdminStmt [] (BodyDelete (MkDeleteStmt [] (tableRef r TableAcceptedContract) alias [] DmlNoWhere NoRowsReturned)) []
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
historyWithdraw r = MkAdminStmt [] (BodyDelete (MkDeleteStmt [] (tableRef r TableAcceptedContract) alias [] DmlNoWhere NoRowsReturned)) []
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
historyWithdraw r = MkAdminStmt [] (BodyDelete (MkDeleteStmt [] (tableRef r TableAcceptedContract) alias [] DmlNoWhere NoRowsReturned)) []
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
historyWithdraw r = MkAdminStmt [] (BodyDelete (MkDeleteStmt [] (tableRef r TableAcceptedContract) alias [] DmlNoWhere NoRowsReturned)) []
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

||| One installation contract ($1, its id) accepted; one the internals hold. Accepting it again changes nothing.
export
historyAccept : RootName -> AdminStmt
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
historyAccept r = MkAdminStmt (BodyInsert (insertKept r TableAcceptedContract (ColContract ::: []) (EParam 0 ::: []) (ColContract ::: []))) [bytea] []
=======
historyAccept r = MkAdminStmt [bytea] (BodyInsert (insertKept r TableAcceptedContract (ColContract ::: []) (EParam 0 ::: []) (ColContract ::: []))) []
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
historyAccept r = MkAdminStmt [bytea] (BodyInsert (insertKept r TableAcceptedContract (ColContract ::: []) (EParam 0 ::: []) (ColContract ::: []))) []
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
historyAccept r = MkAdminStmt [bytea] (BodyInsert (insertKept r TableAcceptedContract (ColContract ::: []) (EParam 0 ::: []) (ColContract ::: []))) []
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
historyAccept r = MkAdminStmt [bytea] (BodyInsert (insertKept r TableAcceptedContract (ColContract ::: []) (EParam 0 ::: []) (ColContract ::: []))) []
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

||| One installation contract ($1, its id) held; holding it again changes nothing.
export
historyContract : RootName -> AdminStmt
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
historyContract r = MkAdminStmt (BodyInsert (insertKept r TableContract (ColId ::: []) (EParam 0 ::: []) (ColId ::: []))) [bytea] []
=======
historyContract r = MkAdminStmt [bytea] (BodyInsert (insertKept r TableContract (ColId ::: []) (EParam 0 ::: []) (ColId ::: []))) []
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
historyContract r = MkAdminStmt [bytea] (BodyInsert (insertKept r TableContract (ColId ::: []) (EParam 0 ::: []) (ColId ::: []))) []
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
historyContract r = MkAdminStmt [bytea] (BodyInsert (insertKept r TableContract (ColId ::: []) (EParam 0 ::: []) (ColId ::: []))) []
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
historyContract r = MkAdminStmt [bytea] (BodyInsert (insertKept r TableContract (ColId ::: []) (EParam 0 ::: []) (ColId ::: []))) []
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

||| One member of an installation contract held: contract ($1), login ($2), member ($3); holding it again changes nothing.
export
historyMember : RootName -> AdminStmt
historyMember r =
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  MkAdminStmt (BodyInsert (insertKept r TableContractMember (ColContract ::: [ColLogin, ColMember]) (EParam 0 ::: [EParam 1, EParam 2]) (ColContract ::: [ColLogin])))
    [bytea, text, bytea] []
=======
  MkAdminStmt [bytea, text, bytea] (BodyInsert (insertKept r TableContractMember (ColContract ::: [ColLogin, ColMember]) (EParam 0 ::: [EParam 1, EParam 2]) (ColContract ::: [ColLogin])))
    []
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
  MkAdminStmt [bytea, text, bytea] (BodyInsert (insertKept r TableContractMember (ColContract ::: [ColLogin, ColMember]) (EParam 0 ::: [EParam 1, EParam 2]) (ColContract ::: [ColLogin])))
    []
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  MkAdminStmt [bytea, text, bytea] (BodyInsert (insertKept r TableContractMember (ColContract ::: [ColLogin, ColMember]) (EParam 0 ::: [EParam 1, EParam 2]) (ColContract ::: [ColLogin])))
    []
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  MkAdminStmt [bytea, text, bytea] (BodyInsert (insertKept r TableContractMember (ColContract ::: [ColLogin, ColMember]) (EParam 0 ::: [EParam 1, EParam 2]) (ColContract ::: [ColLogin])))
    []
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

||| Every lease row as it stands (deployment, login, member), in key order: never joined, never inferred.
export
historyLive : RootName -> AdminStmt
historyLive r =
  readOf r TableBindingLease ((ColDeployment, text) ::: [(ColLogin, text), (ColMember, bytea)]) [ascBy ColDeployment, ascBy ColLogin, ascBy ColMember]

||| The lease of a deployment's binding, its login the session's (`session_user`, never a value the caller states) and
||| its member: `lease_binding`'s body (Migrate.AdminFunctions). A lease already standing is left as it is.
export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
leaseInsert : RootName -> (deployment : SqlExpr NotNull) -> (member : SqlExpr NotNull) -> InsertStmt
=======
leaseInsert : {0 ar : Nat} -> RootName -> (deployment : SqlExpr ar NotNull) -> (member : SqlExpr ar NotNull) -> InsertStmt ar
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
leaseInsert : {0 ar : Nat} -> RootName -> (deployment : SqlExpr ar NotNull) -> (member : SqlExpr ar NotNull) -> InsertStmt ar
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
leaseInsert : {0 ar : Nat} -> RootName -> (deployment : SqlExpr ar NotNull) -> (member : SqlExpr ar NotNull) -> InsertStmt ar
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
leaseInsert : {0 ar : Nat} -> RootName -> (deployment : SqlExpr ar NotNull) -> (member : SqlExpr ar NotNull) -> InsertStmt ar
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
leaseInsert r d m =
  insertKept r TableBindingLease (ColDeployment ::: [ColLogin, ColMember]) (d ::: [ECast ESessionUser text, m]) (ColDeployment ::: [ColLogin, ColMember])

||| Every lease of the deployment ($1) ended.
export
historyDrain : RootName -> AdminStmt
historyDrain r =
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  MkAdminStmt
    (BodyDelete (MkDeleteStmt [] (tableOf r TableBindingLease) alias []
       (DmlWhereExpr (EBinOp OpEq (ECol alias (colOf ColDeployment)) (EParam 0))) NoRowsReturned))
    [text] []
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  MkAdminStmt [text]
    (BodyDelete (MkDeleteStmt [] (tableRef r TableBindingLease) alias []
       (dmlHolds (EBinOp OpEq (ECol alias (colOf ColDeployment)) (EParam 0))) NoRowsReturned))
    []

||| The schemas outside the installation's own (`own`) that the migrating role owns, or holds an object it owns in,
||| itself or through a role it is a member of (one `text` column, each once): the owner fence the CLI runs first in
||| every folder's transaction, before its lock, refusing the folder and naming the other installation when it answers
||| any row, so no shared owner bridges two installations by ownership (QTI-service GRZ-2349).
export
historyOwnerForeign : List1 SqlIdent -> AdminStmt
historyOwnerForeign own =
  MkAdminStmt []
    (BodySelect (select (SelectExpr (ECol alias (spell (Alias 1))) (Labelled (spell (Alias 1))) ::: [])
                        [FromOwnedOutside own alias (spell (Alias 1))] NoWhere [MkOrderItem (ECol alias (spell (Alias 1))) SortAsc]))
    [MkColumn (identText (spell (Alias 1))) text]

||| The running role's standing, one row by name: whether it is a superuser, whether it may create roles, whether it
||| may create in the database the statement runs in (three `bool`), the plan-advice mode its session has from the server
||| (`text`, Off or On: Program.serverAdviceMode, as the handshake reads it) and the database's name (`text`). `grizzle migrate` reads it before any
||| folder and refuses, naming each standing the configuration's installer lacks: the bootstrap superuser installs only
||| as a superuser (its large-object revoke takes effect only then); a managed administrator needs CREATEROLE and CREATE
||| on the database; and an installation planned under plan advice On needs the server to load pg_plan_advice for the
||| database, which its definer functions' SET clauses name.
export
historyInstaller : AdminStmt
historyInstaller =
  MkAdminStmt []
    (BodySelect (select (SelectExpr (ECol alias (spell (Alias 1))) (Labelled (spell (Alias 1)))
                         ::: [ SelectExpr (ECol alias (spell (Alias 2))) (Labelled (spell (Alias 2)))
                             , SelectExpr (EFnCall (Catalog FnHasDatabasePrivilege) [EFnCall (Catalog FnCurrentDatabase) [], lit "CREATE"])
                                          (Labelled (spell (Alias 3)))
                             , SelectExpr serverAdviceMode (Labelled (spell (Alias 4)))
                             , SelectExpr (EFnCall (Catalog FnCurrentDatabase) []) (Labelled (spell (Alias 5))) ])
                        [FromInstallerRole alias (spell (Alias 1)) (spell (Alias 2))] NoWhere []))
    [ MkColumn (identText (spell (Alias 1))) (TyBuiltin TBool), MkColumn (identText (spell (Alias 2))) (TyBuiltin TBool)
    , MkColumn (identText (spell (Alias 3))) (TyBuiltin TBool), MkColumn (identText (spell (Alias 4))) text
    , MkColumn (identText (spell (Alias 5))) text ]

||| The role `$1` (`text`: one of the installation's, as its committed snapshot names them) if it stands and the running
||| role holds no ADMIN OPTION on it (one `text` column, no row otherwise): a managed administrator creates, replaces and
||| drops each definer function acting for its owner (Ddl.Print.actingFor), which needs that option, so `grizzle
||| migrate` asks it of each role and refuses, naming each it lacks, before any folder.
export
historyUnadministered : AdminStmt
historyUnadministered =
  MkAdminStmt [text]
    (BodySelect (select (SelectExpr (ECol alias (spell (Alias 1))) (Labelled (spell (Alias 1))) ::: [])
                        [FromUnadministered (EParam 0) alias (spell (Alias 1))] NoWhere []))
    [MkColumn (identText (spell (Alias 1))) text]

||| Every stored large object, its id (`int8`) and its owner (`text`), in id order: grizzle writes none (Ddl.Reader), so
||| `grizzle migrate` refuses, naming every one, its owner and the statement that removes it, before any folder: removing
||| data is the operator's, never grizzle's.
export
historyLargeObjects : AdminStmt
historyLargeObjects =
  MkAdminStmt []
    (BodySelect (select (SelectExpr (ECol alias (spell (Alias 1))) (Labelled (spell (Alias 1)))
                         ::: [SelectExpr (ECol alias (spell (Alias 2))) (Labelled (spell (Alias 2)))])
                        [FromLargeObjects alias (spell (Alias 1)) (spell (Alias 2))] NoWhere
                        [MkOrderItem (ECol alias (spell (Alias 1))) SortAsc]))
    [MkColumn (identText (spell (Alias 1))) (TyBuiltin TInt8), MkColumn (identText (spell (Alias 2))) text]

||| The superuser-only extensions (Sql.Ast extensionTrust) the installation's types live in that the database's
||| extensions schema does not hold, each as its name and that schema (two `text` columns, by name): `grizzle migrate`
||| reads it before any folder's transaction and refuses, naming each, when it answers a row, since only a superuser may
||| create such an extension, and the folder's own CREATE EXTENSION would fail mid-transaction.
export
historyExtensionsAbsent : List Extension -> AdminStmt
historyExtensionsAbsent es =
  MkAdminStmt []
    (BodySelect (select (SelectExpr (ECol alias (spell (Alias 1))) (Labelled (spell (Alias 1)))
                         ::: [SelectExpr (ECol alias (spell (Alias 2))) (Labelled (spell (Alias 2)))])
                        [FromExtensionsAbsent (filter superuserOnly es) alias (spell (Alias 1)) (spell (Alias 2))] NoWhere
                        [MkOrderItem (ECol alias (spell (Alias 1))) SortAsc]))
    [MkColumn (identText (spell (Alias 1))) text, MkColumn (identText (spell (Alias 2))) text]
  where
    superuserOnly : Extension -> Bool
    superuserOnly e = case extensionTrust e of
      SuperuserOnly => True
      Trusted => False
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

||| Whether the installer may grant CONNECT on the database the statement runs in (one `bool` column): every login's
||| CONNECT is granted (and revoked) by name in the folder, so the CLI refuses, naming the database, when this is false.
export
historyConnectGrantable : AdminStmt
historyConnectGrantable =
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  MkAdminStmt
    (BodySelect (select (SelectExpr (EFnCall (Catalog FnHasDatabasePrivilege)
                           [EFnCall (Catalog FnCurrentDatabase) [], lit "CONNECT WITH GRANT OPTION"]) (Labelled (spell (Alias 0))) ::: [])
                        [] NoWhere []))
    [] [MkColumn (identText (spell (Alias 0))) (TyBuiltin TBool)]
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  MkAdminStmt []
    (BodySelect (select (SelectExpr (EFnCall (Catalog FnHasDatabasePrivilege)
                           [EFnCall (Catalog FnCurrentDatabase) [], lit "CONNECT WITH GRANT OPTION"]) (Labelled (spell (Alias 0))) ::: [])
                        [] NoWhere []))
    [MkColumn (identText (spell (Alias 0))) (TyBuiltin TBool)]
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

||| The installation's one row: its state and advice mode.
export
historyInstallation : RootName -> AdminStmt
historyInstallation r = readOf r TableInstallation ((ColState, text) ::: [(ColAdviceMode, text)]) []

||| Every accepted installation contract's id, in order.
export
historyAccepted : RootName -> AdminStmt
historyAccepted r = readOf r TableAcceptedContract ((ColContract, bytea) ::: []) [ascBy ColContract]

||| One generation row: ordinal ($1), folder ($2), installation contract ($3, its id).
export
historyGeneration : RootName -> AdminStmt
historyGeneration r =
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  MkAdminStmt (BodyInsert (insertOf r TableGeneration (ColOrdinal ::: [ColFolder, ColContract]) (EParam 0 ::: [EParam 1, EParam 2])))
    [int8, text, bytea] []
=======
  MkAdminStmt [int8, text, bytea] (BodyInsert (insertOf r TableGeneration (ColOrdinal ::: [ColFolder, ColContract]) (EParam 0 ::: [EParam 1, EParam 2])))
    []
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
  MkAdminStmt [int8, text, bytea] (BodyInsert (insertOf r TableGeneration (ColOrdinal ::: [ColFolder, ColContract]) (EParam 0 ::: [EParam 1, EParam 2])))
    []
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  MkAdminStmt [int8, text, bytea] (BodyInsert (insertOf r TableGeneration (ColOrdinal ::: [ColFolder, ColContract]) (EParam 0 ::: [EParam 1, EParam 2])))
    []
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  MkAdminStmt [int8, text, bytea] (BodyInsert (insertOf r TableGeneration (ColOrdinal ::: [ColFolder, ColContract]) (EParam 0 ::: [EParam 1, EParam 2])))
    []
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

||| Every generation in ordinal order: contract, folder, ordinal.
export
historyGenerations : RootName -> AdminStmt
historyGenerations r = readOf r TableGeneration ((ColContract, bytea) ::: [(ColFolder, text), (ColOrdinal, int8)]) [ascBy ColOrdinal]

||| Every contract member as it stands, in key order: contract, login, member.
export
historyMembers : RootName -> AdminStmt
historyMembers r =
  readOf r TableContractMember ((ColContract, bytea) ::: [(ColLogin, text), (ColMember, bytea)]) [ascBy ColContract, ascBy ColLogin]

-- Resolving what is live ----------------------------------------------------------------------------------------------

||| A contract as the internals hold it (its hex digest).
public export
record Contract where
  constructor MkContract
  hex : String

export
Eq Contract where
  a == b = a.hex == b.hex

export
Ord Contract where
  compare a b = compare a.hex b.hex

||| A deployment's id, as its lease holds it.
public export
record Deployment where
  constructor MkDeployment
  id : String

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
||| One lease row as `live` reads it: its deployment, its login and its member (the member's hex digest).
=======
||| One lease row as `live` reads it: its deployment, its login and its member's digest.
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
||| One lease row as `live` reads it: its deployment, its login and its member's digest.
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
||| One lease row as `live` reads it: its deployment, its login and its member's digest.
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
public export
record LeaseRow where
  constructor MkLeaseRow
  deployment : Deployment
  login      : String
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
  member     : String

-- Whether an installation contract has the lease's login with the lease's member.
covers : LeaseRow -> InstallationContract -> Bool
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
covers l c = any (\m => m.login == l.login && digestHex m.member == l.member) (forget (contractMembers c))
=======
covers l c = any (\m => catalogText m.login == l.login && digestHex m.member == l.member) (forget (contractMembers c))
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  member     : Digest

-- Whether an installation contract has the lease's login with the lease's member.
covers : LeaseRow -> InstallationContract -> Bool
covers l c = any (\m => catalogText m.login == l.login && m.member == l.member) (forget (contractMembers c))
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

||| Every live lease covered by an installation contract the folder accepts (its snapshot's `accepted`): a lease whose
||| login and member no accepted contract holds would lose its binding, so each such lease is refused, never guessed. A
||| prior contract stays accepted only where the folder's snapshot keeps it; no withdrawn contract is read.
export
resolveLive : (leases : List LeaseRow) -> (accepted : List InstallationContract) -> Either (NonEmpty LeaseRow) ()
resolveLive leases accepted =
  case filter (\l => not (any (covers l) accepted)) leases of
    [] => Right ()
    (u :: us) => Left (MkNonEmpty u us)

-- The installation's state, typed --------------------------------------------------------------------------------------

||| The installation as `installation` and `accepted` read it, typed: its state and the contracts it accepts (at least
||| one: an installed installation accepts its current contract).
public export
record InstallationRow where
  constructor MkInstallationRow
  state    : InstallationState
  accepted : NonEmpty Contract

||| A read that is not of the internals: a state no statement writes, or an installation accepting none.
public export
data InstallationFault = UnknownState String | AcceptsNothing

||| The row as read (state text) and the accepted contracts, typed, or why it is not the internals'.
export
readInstallation : (state : String) -> (accepted : List String) -> Either InstallationFault InstallationRow
readInstallation st cs =
  case (stateOf st, map MkContract cs) of
    (Left f, _) => Left f
    (Right _, []) => Left AcceptsNothing
    (Right s, c :: more) => Right (MkInstallationRow s (MkNonEmpty c more))
  where
    stateOf : String -> Either InstallationFault InstallationState
    stateOf "ready" = Right Ready
    stateOf "migrating" = Right Migrating
    stateOf other = Left (UnknownState other)

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| A move the installation's state does not allow.
public export
data Refused = AlreadyMigrating | MigrationPending | NotMigrating

||| Whether the state read under the lock allows the move, naming the refusal before any statement runs. Migrating is
||| left only by Retry or Rollback. No move's correctness rests on this read: each move's `transition` raises GZ002 from
||| any other state, so its transaction commits nothing.
export
decide : InstallationState -> Move -> Either Refused ()
decide Ready Fence = Right ()
decide Ready Apply = Right ()
decide Ready Retry = Left NotMigrating
decide Ready Rollback = Left NotMigrating
decide Migrating Fence = Left AlreadyMigrating
decide Migrating Apply = Left MigrationPending
decide Migrating Retry = Right ()
decide Migrating Rollback = Right ()
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

||| The server's lock table's capacity, the entries every transaction shares (one `int8` column): PostgreSQL 19.0's
||| lock.c NLOCKENTS, max_locks_per_transaction x (MaxBackends + max_prepared_transactions), MaxBackends postinit.c's
||| max_connections + autovacuum_worker_slots + max_worker_processes + max_wal_senders + NUM_SPECIAL_WORKER_PROCS (2,
||| proc.h), each setting read in this one statement. One transaction may hold any share of it while the others leave
||| room, so `grizzle migrate` refuses, before BEGIN, only a first install whose `migrationLocks` (Migrate.Demand) passes
||| it, which no server state could run; below it the transaction runs, and a table other sessions crowd rolls it back
||| whole with 53200.
export
historyLockCapacity : AdminStmt
historyLockCapacity =
  MkAdminStmt []
    (BodySelect (select (SelectExpr (EBinOp OpMul (setting MaxLocksPerTransaction)
                                       (foldl (EBinOp OpAdd) (ELit (LitInt 2))
                                          (map setting backends)))
                                     (Labelled (spell (Alias 1))) ::: [])
                        [] NoWhere []))
    [MkColumn (identText (spell (Alias 1))) (TyBuiltin TInt8)]
  where
    setting : Setting -> SqlExpr 0 NotNull
    setting s = ECast (ECurrentSetting s) (TyBuiltin TInt8)
    backends : List Setting
    backends = [MaxConnections, AutovacuumWorkerSlots, MaxWorkerProcesses, MaxWalSenders, MaxPreparedTransactions]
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
