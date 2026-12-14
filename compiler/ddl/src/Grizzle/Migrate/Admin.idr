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
||| generation (`generation`), runs the folder's files, writes one receipt per file (`receipt`: ordinal, folder, file,
||| SHA-256 of the text), and states the contracts it accepts (`withdraw`, `accept`), all before COMMIT. The leases are
||| what the engine's admission re-checks against the next publications before any file runs.
module Grizzle.Migrate.Admin

import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Encoding.Sha256
import Grizzle.Name
import Grizzle.Sql.Ast
import Grizzle.Program
import Grizzle.Ddl.Object
import Data.List1
import Grizzle.Base.Collections

%default total

||| A utility statement: run as itself, never prepared (PostgreSQL cannot PREPARE it: 42601), with no parameter and no
||| result. N-EMIT prints it as text alone.
public export
record UtilityStmt where
  constructor MkUtilityStmt
  statement : SqlStmt

||| One admin statement, run prepared: the statement, its `$n` parameters' types in order, and its result columns.
public export
record AdminStmt where
  constructor MkAdminStmt
  statement : SqlStmt
  params    : List SqlType
  columns   : List Column

||| `grizzle migrate`'s statements over the installation's internals tables.
public export
record AdminHistory where
  constructor MkAdminHistory
  ||| LOCK TABLE every internals table the folder reads or writes IN SHARE ROW EXCLUSIVE MODE NOWAIT (55P03 when held):
  ||| a lease registered meanwhile waits for the migration's COMMIT, so `live` read under it is every lease there is.
  lock            : UtilityStmt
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
  ||| Accepts one contract (`text`), which a generation must record (its foreign key).
  accept          : AdminStmt
  ||| Writes the folder's generation (ordinal, folder, contract) in the transaction that applies it: one row per folder,
  ||| a folder of no file included. The contract is the key, so a contract has exactly one generation (a repeat 23505).
  generation      : AdminStmt
  ||| Every lease row (deployment, fingerprint), read as it stands: no join, no window. A lease is live while its row exists.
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
  ||| Every accepted contract (`text`), in order: a rollback-eligible one with no lease included.
  accepted        : AdminStmt
  ||| Every generation (contract, folder, ordinal) in order: what each lease or accepted contract resolves to, exactly.
  generations     : AdminStmt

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

-- A text literal the code itself states.
export
lit : (s : String) -> {auto 0 ok : hasNul s = False} -> SqlExpr NotNull
lit s = ELit (LitText s ok)

||| An installation's state: ready (serving its accepted contracts) or migrating (fenced before a breaking change).
||| Each is written as its one literal, never a text a caller supplies.
public export
data InstallationState = Ready | Migrating

export
stateLit : InstallationState -> SqlExpr NotNull
stateLit Ready = lit "ready"
stateLit Migrating = lit "migrating"

||| What `grizzle migrate` does to an installed installation, each under the internals lock and each one `transition`:
||| - Fence: Ready to Migrating, before a breaking folder (`fence`);
||| - Apply: the next folder from Ready, staying Ready (`serveFromReady`);
||| - Retry: the fenced folder from Migrating (its first attempt or a retry), ending Ready (`serveRetry`);
||| - Rollback: Migrating to Ready with nothing applied, giving a failed folder up (`rollback`).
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

-- One internal table: its columns (each NOT NULL under its own name), its primary key and its other constraints.
table : RootName -> InternalTable -> NonEmpty (InternalColumn, SqlType) -> (pk : KeyShape) -> List TableConstraint -> TableObj
table r t cols pk more =
  MkTableObj (tableOf r t) Logged (neMap (\(c, ty) => column t c ty) cols) (conName t InternalPrimaryKey, pk) more

unique : InternalTable -> NonEmpty InternalColumn -> KeyShape -> TableConstraint
unique t cs k = UniqueKey (conName t (InternalUnique cs)) k

check : InternalTable -> InternalColumn -> SqlExpr NotNull -> TableConstraint
check t c e = RowCheck (conName t (InternalCheck c)) e

unqual : InternalColumn -> SqlExpr NotNull
unqual c = EUnqualCol (colOf c)

nonNegative : InternalTable -> TableConstraint
nonNegative t = check t ColOrdinal (EBinOp OpGte (unqual ColOrdinal) (ELit (LitInt 0)))

one : InternalColumn -> KeyShape
one c = PlainKey (MkNonEmpty (colOf c) []) Refl

||| The installation's internals tables, created by its first folder:
||| - `generation`: one row per applied folder, a folder of no file included; the contract the key, ordinal and folder
|||   each unique, the ordinal never negative: the one record a lease or accepted contract resolves to;
||| - `migration_history`: one receipt per applied file, in order (ordinal, never negative), its folder (a generation's)
|||   and file unique together, and the SHA-256 digest of its text;
||| - `installation`: one row (its key `true`, by CHECK), its state (ready or migrating) and advice mode (Off or On);
||| - `accepted_contract`: the contracts the installation accepts, each a generation's;
||| - `binding_lease`: one row per leased binding (deployment, fingerprint = the contract's hex), live while it exists;
||| - `plan_verdict`: the verifier's verdict per mode and statement.
export
internalTables : RootName -> List TableObj
internalTables r =
  [ table r TableGeneration (MkNonEmpty (ColOrdinal, int8) [(ColFolder, text), (ColContract, text)]) (one ColContract)
      [ unique TableGeneration (MkNonEmpty ColOrdinal []) (one ColOrdinal), unique TableGeneration (MkNonEmpty ColFolder []) (one ColFolder)
      , nonNegative TableGeneration ]
  , table r TableMigrationHistory (MkNonEmpty (ColOrdinal, int8) [(ColFolder, text), (ColFile, text), (ColDigest, TyBuiltin TBytea)])
      (one ColOrdinal)
      [ unique TableMigrationHistory (MkNonEmpty ColFolder [ColFile]) (PlainKey (MkNonEmpty (colOf ColFolder) [colOf ColFile]) Refl)
      , nonNegative TableMigrationHistory ]
  , table r TableInstallation (MkNonEmpty (ColId, TyBuiltin TBool) [(ColState, text), (ColAdviceMode, text)]) (one ColId)
      [ check TableInstallation ColId (unqual ColId)
      , check TableInstallation ColState (EInList (unqual ColState) (stateLit Ready ::: [stateLit Migrating]))
      , check TableInstallation ColAdviceMode (EInList (unqual ColAdviceMode) (adviceLit AdviceOffText ::: [adviceLit AdviceOnText])) ]
  , table r TableAcceptedContract (MkNonEmpty (ColContract, text) []) (one ColContract) []
  , table r TableBindingLease (MkNonEmpty (ColDeployment, text) [(ColFingerprint, text)])
      (PlainKey (MkNonEmpty (colOf ColDeployment) [colOf ColFingerprint]) Refl) []
  , table r TablePlanVerdict (MkNonEmpty (ColMode, text) [(ColStatement, text), (ColVerdict, text), (ColNotes, TyArray text)])
      (PlainKey (MkNonEmpty (colOf ColMode) [colOf ColStatement]) Refl) [] ]

fkey : RootName -> InternalTable -> InternalColumn -> InternalTable -> ForeignKeyObj
fkey r t c target =
  MkForeignKeyObj (conName t (InternalForeignKey (MkNonEmpty c []))) (tableOf r t) (tableOf r target)
    (PlainRef (MkNonEmpty (colOf c, colOf c) []) Refl NoAction)

||| The internals' foreign keys, created after their tables: a receipt's folder is a generation's, and an accepted
||| contract is a generation's.
export
internalForeignKeys : RootName -> List ForeignKeyObj
internalForeignKeys r =
  [ fkey r TableMigrationHistory ColFolder TableGeneration, fkey r TableAcceptedContract ColContract TableGeneration ]

alias : SqlIdent
alias = spell (Alias 0)

item : SqlIdent -> InternalColumn -> SelectItem
item a c = SelectExpr (ECol a (colOf c)) (Labelled (colOf c))

select : List1 SelectItem -> List FromItem -> WhereClause -> List OrderItem -> SelectStmt
select items from w order = MkSelectStmt False [] (BodySingle (MkSelectCore SelectAll items from w [] NoHaving)) order NoLimit NoOffset NoRowLock

-- A read of one table's given columns, in the given order: its select items and its result columns from one list, so
-- they cannot differ.
readOf : RootName -> InternalTable -> List1 (InternalColumn, SqlType) -> List OrderItem -> AdminStmt
readOf r t cols order =
  MkAdminStmt
    (StmtSelect (select (map (\(c, _) => item alias c) cols) [FromTable (tableOf r t) alias] NoWhere order))
    [] (map (\(c, ty) => MkColumn (identText (colOf c)) ty) (forget cols))

ascBy : InternalColumn -> OrderItem
ascBy c = MkOrderItem (ECol alias (colOf c)) SortAsc

insertOf : RootName -> InternalTable -> List1 InternalColumn -> List1 (SqlExpr NotNull) -> InsertStmt
insertOf r t cs vs = MkInsertStmt [] (tableOf r t) alias (map colOf cs) (InsertValues (vs ::: [])) NoConflict NoRowsReturned

||| LOCK every internals table the folder reads or writes SHARE ROW EXCLUSIVE NOWAIT, in one statement and one order: a
||| held lock answers 55P03 at once (the CLI retries in a fresh transaction until its bounded wait ends), and a lease's
||| registration (ROW EXCLUSIVE) waits for the folder's COMMIT, so the leases read under it are every lease there is.
export
historyLock : RootName -> UtilityStmt
historyLock r =
  MkUtilityStmt (StmtLockTable (map (tableOf r) (TableMigrationHistory ::: [TableGeneration, TableInstallation, TableAcceptedContract, TableBindingLease]))
                               ShareRowExclusive NoWait)

||| Every receipt, in application order: folder, file, digest.
export
historyApplied : RootName -> AdminStmt
historyApplied r =
  readOf r TableMigrationHistory ((ColFolder, text) ::: [(ColFile, text), (ColDigest, TyBuiltin TBytea)]) [ascBy ColOrdinal]

||| One receipt: ordinal, folder, file, digest ($1..$4), in the transaction that applies the file.
export
historyReceipt : RootName -> AdminStmt
historyReceipt r =
  MkAdminStmt (StmtInsert (insertOf r TableMigrationHistory (ColOrdinal ::: [ColFolder, ColFile, ColDigest]) (EParam 0 ::: [EParam 1, EParam 2, EParam 3])))
    [int8, text, text, TyBuiltin TBytea] []

||| The first folder's installation row: ready, under the advice mode ($1). A second meets the key (23505).
export
historyInstall : RootName -> AdminStmt
historyInstall r =
  MkAdminStmt (StmtInsert (insertOf r TableInstallation (ColId ::: [ColState, ColAdviceMode]) (ELit (LitBool True) ::: [stateLit Ready, EParam 0])))
    [text] []

-- `transition(from, to)` for one move: its states from moveStates, so no caller can state an edge the machine lacks.
moveCall : RootName -> Move -> AdminStmt
moveCall r m =
  let (from, to) = moveStates m in
  MkAdminStmt
    (StmtSelect (select (SelectExpr (EFnCall (Installed (spellIn (internalsOf r) (Fixed TransitionFn))) [stateLit from, stateLit to]) DerivedLabel ::: [])
                        [] NoWhere []))
    [] [MkColumn (identText (spell (Fixed TransitionFn))) (TyBuiltin TBool)]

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
  MkAdminStmt
    (StmtUpdate (MkUpdateStmt [] (tableOf r TableInstallation) alias (MkSetAssign (colOf ColAdviceMode) (EParam 0) ::: []) [] DmlNoWhere NoReturning))
    [text] []

||| Every accepted contract withdrawn, before the folder accepts its set.
export
historyWithdraw : RootName -> AdminStmt
historyWithdraw r = MkAdminStmt (StmtDelete (MkDeleteStmt [] (tableOf r TableAcceptedContract) alias [] DmlNoWhere NoRowsReturned)) [] []

||| One contract ($1) accepted; a generation must record it.
export
historyAccept : RootName -> AdminStmt
historyAccept r = MkAdminStmt (StmtInsert (insertOf r TableAcceptedContract (ColContract ::: []) (EParam 0 ::: []))) [text] []

||| Every lease row as it stands (deployment, fingerprint), in key order: never joined, never inferred.
export
historyLive : RootName -> AdminStmt
historyLive r = readOf r TableBindingLease ((ColDeployment, text) ::: [(ColFingerprint, text)]) [ascBy ColDeployment, ascBy ColFingerprint]

||| The lease insert of a deployment and a fingerprint, whatever binds them: `leaseRegister`'s `$1`, `$2`, or
||| `lease_binding`'s parameters (Migrate.AdminFunctions). A lease already standing is left as it is.
export
leaseInsert : RootName -> (deployment : SqlExpr NotNull) -> (fingerprint : SqlExpr NotNull) -> InsertStmt
leaseInsert r d f =
  MkInsertStmt [] (tableOf r TableBindingLease) alias (colOf ColDeployment ::: [colOf ColFingerprint])
    (InsertValues ((d ::: [f]) ::: []))
    (ConflictNothing (ConflictCols (colOf ColDeployment ::: [colOf ColFingerprint]))) NoRowsReturned

||| A binding's lease: deployment ($1), fingerprint ($2), registered once and standing until drained; registering it
||| again changes nothing. The body of the login-facing `lease_binding`.
export
leaseRegister : RootName -> AdminStmt
leaseRegister r = MkAdminStmt (StmtInsert (leaseInsert r (EParam 0) (EParam 1))) [text, text] []

||| Every lease of the deployment ($1) ended.
export
historyDrain : RootName -> AdminStmt
historyDrain r =
  MkAdminStmt
    (StmtDelete (MkDeleteStmt [] (tableOf r TableBindingLease) alias []
       (DmlWhereExpr (EBinOp OpEq (ECol alias (colOf ColDeployment)) (EParam 0))) NoRowsReturned))
    [text] []

||| Whether the installer may grant CONNECT on the database the statement runs in (one `bool` column): every login's
||| CONNECT is granted (and revoked) by name in the folder, so the CLI refuses, naming the database, when this is false.
export
historyConnectGrantable : AdminStmt
historyConnectGrantable =
  MkAdminStmt
    (StmtSelect (select (SelectExpr (EFnCall (Catalog FnHasDatabasePrivilege)
                           [EFnCall (Catalog FnCurrentDatabase) [], lit "CONNECT WITH GRANT OPTION"]) (Labelled (spell (Alias 0))) ::: [])
                        [] NoWhere []))
    [] [MkColumn (identText (spell (Alias 0))) (TyBuiltin TBool)]

||| The installation's one row: its state and advice mode.
export
historyInstallation : RootName -> AdminStmt
historyInstallation r = readOf r TableInstallation ((ColState, text) ::: [(ColAdviceMode, text)]) []

||| Every accepted contract, in order.
export
historyAccepted : RootName -> AdminStmt
historyAccepted r = readOf r TableAcceptedContract ((ColContract, text) ::: []) [ascBy ColContract]

||| One generation row: ordinal ($1), folder ($2), contract ($3).
export
historyGeneration : RootName -> AdminStmt
historyGeneration r =
  MkAdminStmt (StmtInsert (insertOf r TableGeneration (ColOrdinal ::: [ColFolder, ColContract]) (EParam 0 ::: [EParam 1, EParam 2])))
    [int8, text, text] []

||| Every generation in order: contract, folder, ordinal.
export
historyGenerations : RootName -> AdminStmt
historyGenerations r = readOf r TableGeneration ((ColContract, text) ::: [(ColFolder, text), (ColOrdinal, int8)]) [ascBy ColOrdinal]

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

||| One lease row as `live` reads it.
public export
record LeaseRow where
  constructor MkLeaseRow
  deployment : Deployment
  contract   : Contract

||| A generation as `generations` reads it: its contract, folder and ordinal.
public export
record GenerationRow where
  constructor MkGenerationRow
  contract : Contract
  folder   : String
  ordinal  : Nat

||| The generations keyed by contract, each contract at most once (indexGenerations).
export
record GenerationIndex where
  constructor MkGenerationIndex
  byContract : TotalMap Contract GenerationRow

||| Two generations of one contract: the table's key refuses it, so a read that answers it is not of the internals.
public export
data IndexFault = RepeatedContract Contract

||| The generations as read, keyed by contract, or every contract that appears twice, refused.
export
indexGenerations : List GenerationRow -> Either (NonEmpty IndexFault) GenerationIndex
indexGenerations gens =
  case go emptyMap [] gens of
    (_, f :: fs) => Left (MkNonEmpty f fs)
    (m, []) => Right (MkGenerationIndex m)
  where
    go : TotalMap Contract GenerationRow -> List IndexFault -> List GenerationRow -> (TotalMap Contract GenerationRow, List IndexFault)
    go m faults [] = (m, faults)
    go m faults (g :: gs) = case lookupMap g.contract m of
      Found _ => go m (faults ++ [RepeatedContract g.contract]) gs
      Missing => go (insertMap g.contract g m) faults gs

||| A contract that must stay accepted: a lease's (by deployment) or an accepted one with no lease (rollback-eligible).
public export
data Holder = Leased Deployment | AcceptedOnly

||| Why a held contract does not resolve: no generation holds it (a missing manifest), never guessed.
public export
data Unresolved = NoGeneration Holder Contract

||| Every lease and every accepted contract (an installed installation accepts at least one) resolved to its exact
||| generation, or every one that resolves to none, refused. Leases are read as they stand, never inferred from receipts.
export
resolveLive : (leases : List LeaseRow) -> (accepted : NonEmpty Contract) -> GenerationIndex
           -> Either (NonEmpty Unresolved) (List (Holder, GenerationRow))
resolveLive leases accepted gens =
  let held = map (\l => (Leased l.deployment, l.contract)) leases
               ++ map (\c => (AcceptedOnly, c)) (filter (\c => not (any (\l => l.contract == c) leases)) (neToList accepted))
      one = \(h, c) => case lookupMap c gens.byContract of
                         Found g => Right (h, g)
                         Missing => Left (NoGeneration h c)
      results = map one held in
  case concatMap (\x => case x of { Left u => [u]; Right _ => [] }) results of
    (u :: us) => Left (MkNonEmpty u us)
    [] => Right (concatMap (\x => case x of { Right r => [r]; Left _ => [] }) results)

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
