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

import Grizzle.Ddl.Key
import Grizzle.Base.Prelude
import Grizzle.Base.Bytes
import Grizzle.Types
import Grizzle.Encoding.Sha256
import Grizzle.Name
import Grizzle.Sql.Ast
import Grizzle.Sql.PlPgSql
import Grizzle.Program
import Grizzle.Ddl.Object
import Grizzle.Ddl.Print
import Grizzle.Sql.Print
import Grizzle.Ddl.Snapshot
import Data.List1
import Data.Vect
import Grizzle.Base.Collections

%default total

||| A utility statement: run as itself, never prepared (PostgreSQL cannot PREPARE it: 42601), with no parameter and no
||| result. N-EMIT prints it as text alone.
public export
record UtilityStmt where
  constructor MkUtilityStmt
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

||| `grizzle migrate`'s statements over the installation's internals tables.
public export
record AdminHistory where
  constructor MkAdminHistory
  ||| LOCK TABLE every internals table the folder reads or writes IN SHARE ROW EXCLUSIVE MODE NOWAIT (55P03 when held):
  ||| a lease registered meanwhile waits for the migration's COMMIT, so `live` read under it is every lease there is.
  lock            : UtilityStmt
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

||| An internals table as a statement names it: an internals object of the installation, never a checked relation.
export
tableRef : RootName -> InternalTable -> ObjRef
tableRef r t = Internals r (Fixed (internalTable t))

export
colOf : InternalColumn -> SqlIdent
colOf c = spell (Fixed (internalColumn c))

conName : InternalTable -> InternalConstraintName -> SqlIdent
conName t n = spell (InternalConstraint t n)

column : InternalTable -> InternalColumn -> SqlType -> ColumnObj
column t c ty = StoredColumn (colOf c) ty (conName t (InternalNotNull c)) Supplied

text : SqlType
text = TyBuiltin TText

int4 : SqlType
int4 = TyBuiltin TInt4

int8 : SqlType
int8 = TyBuiltin TInt8

bytea : SqlType
bytea = TyBuiltin TBytea

boolTy : SqlType
boolTy = TyBuiltin TBool

-- A text literal the code itself states.
export
lit : {0 ar : Nat} -> (s : String) -> {auto 0 ok : hasNul s = False} -> SqlExpr ar NotNull
lit s = ELit (LitText (MkPgText s ok))

||| The current internals format version recorded in `installation.internals_version` and `format_history.version`.
export
internalsFormatVersion : Integer
internalsFormatVersion = 2

||| The canonical SHA-256 digest of internals format v2, seeded identically in `format_history` on fresh v2 and
||| migrated v1 installations.
export
internalsFormatV2Digest : Digest
internalsFormatV2Digest = sha256Utf8 "grizzle.internals.format.v2"

export
internalsFormatV2Bytes : Bytes
internalsFormatV2Bytes = digestBytes internalsFormatV2Digest

export
internalsFormatV2Hex : String
internalsFormatV2Hex = digestHex internalsFormatV2Digest

-- Internals format v2 sum-cell types and domains (all in `<internals>`).
export
digest32Domain : RootName -> QualIdent
digest32Domain r = spellIn (internalsOf r) (Fixed Digest32Domain)

export
nfcIdentDomain : RootName -> QualIdent
nfcIdentDomain r = spellIn (internalsOf r) (Fixed NfcIdentDomain)

export
lifecycleTagDomain : RootName -> QualIdent
lifecycleTagDomain r = spellIn (internalsOf r) (Fixed LifecycleTagDomain)

export
stagingArmType : RootName -> QualIdent
stagingArmType r = spellIn (internalsOf r) (Fixed StagingArmType)

export
applyingArmType : RootName -> QualIdent
applyingArmType r = spellIn (internalsOf r) (Fixed ApplyingArmType)

export
lifecycleCellType : RootName -> QualIdent
lifecycleCellType r = spellIn (internalsOf r) (Fixed LifecycleCellType)

export
installationLifecycleDomain : RootName -> QualIdent
installationLifecycleDomain r = spellIn (internalsOf r) (Fixed InstallationLifecycleDomain)

||| All five arms of `<internals>.installation.lifecycle`.
public export
data LifecycleTag = TagReady | TagMigratingCrossing | TagStaging | TagApplyingServing | TagApplyingFenced

export
tagLit : {0 ar : Nat} -> LifecycleTag -> SqlExpr ar NotNull
tagLit TagReady             = lit "ready"
tagLit TagMigratingCrossing = lit "migrating_crossing"
tagLit TagStaging           = lit "staging"
tagLit TagApplyingServing   = lit "applying_serving"
tagLit TagApplyingFenced    = lit "applying_fenced"

||| An installation's crossing-level state: ready (serving its accepted contracts) or migrating_crossing (fenced by a
||| parallel crossing). Each is written as its one literal, never a text a caller supplies.
public export
data InstallationState = Ready | MigratingCrossing

export
stateLit : {0 ar : Nat} -> InstallationState -> SqlExpr ar NotNull
stateLit Ready = tagLit TagReady
stateLit MigratingCrossing = tagLit TagMigratingCrossing

||| The empty `ready` (or `migrating_crossing`) value of `<internals>.installation_lifecycle`.
export
emptyLifecycleExpr : {0 ar : Nat} -> RootName -> SqlExpr ar NotNull -> SqlExpr ar NotNull
emptyLifecycleExpr r tag =
  ECast (ERow (ECast tag (TyNamed (lifecycleTagDomain r))
               ::: [EArray (TyNamed (stagingArmType r)) [], EArray (TyNamed (applyingArmType r)) []]))
        (TyNamed (installationLifecycleDomain r))

export
readyLifecycleExpr : {0 ar : Nat} -> RootName -> SqlExpr ar NotNull
readyLifecycleExpr r = emptyLifecycleExpr r (tagLit TagReady)

-- Array shape check: empty `'{}'::T[]`, or 1-D with lower bound 1 and zero NULL elements (closes PostgreSQL's
-- subscripted gap-fill hole where assigning past the end fills intermediate slots with NULL without checking
-- the element domain's NOT NULL constraint).
oneDimOrEmpty : SqlType -> SqlType -> SqlExpr 0 NotNull -> SqlExpr 0 NotNull
oneDimOrEmpty ty baseTy arr =
  EBinOp OpOr
    (EBinOp OpEq arr (EArray ty []))
    (EBinOp OpAnd
      (EBinOp OpAnd
        (EBinOp OpEq (ECoalesce (EArrayNdims arr) (ELit (LitInt 0))) (ELit (LitInt 1)))
        (EBinOp OpEq (ECoalesce (EArrayLower arr) (ELit (LitInt 0))) (ELit (LitInt 1))))
      (EArrayNoNulls baseTy arr))

conjAll : SqlExpr 0 NotNull -> List (SqlExpr 0 NotNull) -> SqlExpr 0 NotNull
conjAll x xs = foldl (EBinOp OpAnd) x xs

||| The CHECK predicate on `<internals>.installation_lifecycle`: zero-NULL tagged sum cell over the five lifecycle arms,
||| carrying `pending_no_tx` (cardinality 0 or 1) on both `staging_arm` and `applying_arm` and `stage2_count` on
||| `applying_arm`.
export
installationLifecycleCheck : RootName -> NamedCheck
installationLifecycleCheck r =
  let d32 = TyNamed (digest32Domain r)
      nfc = TyNamed (nfcIdentDomain r)
      stTy = TyNamed (stagingArmType r)
      apTy = TyNamed (applyingArmType r)
      tagField = EFieldAccess EDomainValue (spell (Fixed ArmTagCol))
      stArr = EFieldAccess EDomainValue (spell (Fixed ArmStagingCol))
      apArr = EFieldAccess EDomainValue (spell (Fixed ArmApplyingCol))
      stEmpty = EBinOp OpEq stArr (EArray stTy [])
      apEmpty = EBinOp OpEq apArr (EArray apTy [])
      st1 = ESumArm EDomainValue (spell (Fixed ArmStagingCol))
      stOrd = EFieldAccess st1 (colOf ColOrdinal)
      stFolder = EFieldAccess st1 (colOf ColFolder)
      stDigests = EFieldAccess st1 (spell (Fixed ArmSegmentDigestsCol))
      stPending = EFieldAccess st1 (spell (Fixed ArmPendingNoTxCol))
      ap1 = ESumArm EDomainValue (spell (Fixed ArmApplyingCol))
      apOrd = EFieldAccess ap1 (colOf ColOrdinal)
      apFolder = EFieldAccess ap1 (colOf ColFolder)
      apS2 = EFieldAccess ap1 (spell (Fixed ArmStage2CountCol))
      apRet = EFieldAccess ap1 (spell (Fixed ArmRetirementSetCol))
      apRev = EFieldAccess ap1 (spell (Fixed ArmRevokedLoginsCol))
      apDigests = EFieldAccess ap1 (spell (Fixed ArmSegmentDigestsCol))
      apPending = EFieldAccess ap1 (spell (Fixed ArmPendingNoTxCol))
      card = \e => EFnCall (Catalog FnCardinality) [e]
      noNulls = \es => EBinOp OpEq (EFnCall (Catalog FnNumNulls) es) (ELit (LitInt 0))
      singleArm = \arr =>
        [ EBinOp OpEq (card arr) (ELit (LitInt 1))
        , EBinOp OpEq (ECoalesce (EArrayNdims arr) (ELit (LitInt 0))) (ELit (LitInt 1))
        , EBinOp OpEq (ECoalesce (EArrayLower arr) (ELit (LitInt 0))) (ELit (LitInt 1)) ]
      fieldless = EBinOp OpAnd stEmpty apEmpty
      stagingOk =
        conjAll apEmpty
          (singleArm stArr ++
           [ noNulls [stOrd, stFolder, stDigests, stPending]
           , EBinOp OpGte stOrd (ELit (LitInt 1))
           , EBinOp OpOr (EBinOp OpGte (card stDigests) (ELit (LitInt 1))) (EBinOp OpEq (card stPending) (ELit (LitInt 1)))
           , EBinOp OpLte (card stPending) (ELit (LitInt 1))
           , oneDimOrEmpty d32 bytea stDigests
           , oneDimOrEmpty d32 bytea stPending ])
      applyingOk =
        conjAll stEmpty
          (singleArm apArr ++
           [ noNulls [apOrd, apFolder, apS2, apRet, apRev, apDigests, apPending]
           , EBinOp OpGte apOrd (ELit (LitInt 1))
           , EBinOp OpGte apS2 (ELit (LitInt 0))
           , EBinOp OpLte apS2 (card apDigests)
           , EBinOp OpOr (EBinOp OpGte (card apRet) (ELit (LitInt 1)))
               (EBinOp OpOr (EBinOp OpGte (card apDigests) (ELit (LitInt 1))) (EBinOp OpEq (card apPending) (ELit (LitInt 1))))
           , EBinOp OpLte (card apPending) (ELit (LitInt 1))
           , oneDimOrEmpty d32 bytea apRet
           , oneDimOrEmpty nfc text apRev
           , oneDimOrEmpty d32 bytea apDigests
           , oneDimOrEmpty d32 bytea apPending ])
      pred = EBinOp OpAnd
               (noNulls [tagField, stArr, apArr])
               (ECaseSimple tagField
                 ((tagLit TagReady, fieldless)
                  ::: [ (tagLit TagMigratingCrossing, fieldless)
                      , (tagLit TagStaging, stagingOk)
                      , (tagLit TagApplyingServing, applyingOk)
                      , (tagLit TagApplyingFenced, applyingOk) ])
                 (ELit (LitBool False))) in
  MkNamedCheck (spell (Fixed InstallationLifecycleArmsCheck)) (PredCheck pred)

export
digest32DomainObj : RootName -> DomainObj
digest32DomainObj r =
  MkDomainObj (digest32Domain r) bytea
    [MkNamedCheck (spell (Fixed Digest32LenCheck)) (ByteLengthCheck 32)]

export
nfcIdentDomainObj : RootName -> DomainObj
nfcIdentDomainObj r =
  MkDomainObj (nfcIdentDomain r) text
    [MkNamedCheck (spell (Fixed NfcIdentNfcCheck)) (PredCheck (EBinOp OpAnd (EBinOp OpNeq EDomainValue (lit "")) (EIsNfc EDomainValue)))]

export
lifecycleTagDomainObj : RootName -> DomainObj
lifecycleTagDomainObj r =
  MkDomainObj (lifecycleTagDomain r) text
    [MkNamedCheck (spell (Fixed LifecycleTagArmCheck))
       (PredCheck (EInList EDomainValue (tagLit TagReady ::: [tagLit TagMigratingCrossing, tagLit TagStaging, tagLit TagApplyingServing, tagLit TagApplyingFenced])))]

export
stagingArmObj : RootName -> CompositeObj
stagingArmObj r =
  MkCompositeObj (stagingArmType r)
    (MkNonEmpty (MkCompositeField (colOf ColOrdinal) int8)
      [ MkCompositeField (colOf ColFolder) (TyNamed (nfcIdentDomain r))
      , MkCompositeField (spell (Fixed ArmSegmentDigestsCol)) (TyArray (TyNamed (digest32Domain r)))
      , MkCompositeField (spell (Fixed ArmPendingNoTxCol)) (TyArray (TyNamed (digest32Domain r))) ])

export
applyingArmObj : RootName -> CompositeObj
applyingArmObj r =
  MkCompositeObj (applyingArmType r)
    (MkNonEmpty (MkCompositeField (colOf ColOrdinal) int8)
      [ MkCompositeField (colOf ColFolder) (TyNamed (nfcIdentDomain r))
      , MkCompositeField (spell (Fixed ArmStage2CountCol)) int4
      , MkCompositeField (spell (Fixed ArmRetirementSetCol)) (TyArray (TyNamed (digest32Domain r)))
      , MkCompositeField (spell (Fixed ArmRevokedLoginsCol)) (TyArray (TyNamed (nfcIdentDomain r)))
      , MkCompositeField (spell (Fixed ArmSegmentDigestsCol)) (TyArray (TyNamed (digest32Domain r)))
      , MkCompositeField (spell (Fixed ArmPendingNoTxCol)) (TyArray (TyNamed (digest32Domain r))) ])

export
lifecycleCellObj : RootName -> CompositeObj
lifecycleCellObj r =
  MkCompositeObj (lifecycleCellType r)
    (MkNonEmpty (MkCompositeField (spell (Fixed ArmTagCol)) (TyNamed (lifecycleTagDomain r)))
      [ MkCompositeField (spell (Fixed ArmStagingCol)) (TyArray (TyNamed (stagingArmType r)))
      , MkCompositeField (spell (Fixed ArmApplyingCol)) (TyArray (TyNamed (applyingArmType r))) ])

export
installationLifecycleDomainObj : RootName -> DomainObj
installationLifecycleDomainObj r =
  MkDomainObj (installationLifecycleDomain r) (TyNamed (lifecycleCellType r)) [installationLifecycleCheck r]

||| The seven hand-declared domains and composites forming the v2 lifecycle sum cell, in dependency order.
export
internalLifecycleTypeObjects : RootName -> List (DbObject ev)
internalLifecycleTypeObjects r =
  [ DbDomain (digest32DomainObj r)
  , DbDomain (nfcIdentDomainObj r)
  , DbDomain (lifecycleTagDomainObj r)
  , DbComposite (stagingArmObj r)
  , DbComposite (applyingArmObj r)
  , DbComposite (lifecycleCellObj r)
  , DbDomain (installationLifecycleDomainObj r) ]

||| What `grizzle migrate` does to an installed installation through `transition`, each under the internals lock:
||| - Fence: Ready to MigratingCrossing, before a parallel crossing (`fence`);
||| - Apply: the next folder from Ready, staying Ready (`serveFromReady`);
||| - Retry: a successor folder from MigratingCrossing, ending Ready (`serveRetry`);
||| - Rollback: MigratingCrossing to Ready with nothing applied (`rollback`).
public export
data Move : InstallationState -> InstallationState -> Type where
  Fence    : Move Ready MigratingCrossing
  Apply    : Move Ready Ready
  Retry    : Move MigratingCrossing Ready
  Rollback : Move MigratingCrossing Ready

-- One internal table: its columns (each NOT NULL under its own name), its primary key and its other constraints.
table : RootName -> InternalTable -> NonEmpty (InternalColumn, SqlType) -> (pk : KeyShape) -> List TableConstraint -> TableObj
table r t cols pk more =
  MkTableObj (tableOf r t) Logged (neMap (\(c, ty) => column t c ty) cols) (conName t InternalPrimaryKey, pk) more Written FullPages

unique : InternalTable -> NonEmpty InternalColumn -> KeyShape -> TableConstraint
unique t cs k = UniqueKey (conName t (InternalUnique cs)) k

check : InternalTable -> InternalColumn -> SqlExpr 0 NotNull -> TableConstraint
check t c e = RowCheck (conName t (InternalCheck c)) e

unqual : {0 ar : Nat} -> InternalColumn -> SqlExpr ar NotNull
unqual c = EUnqualCol (colOf c)

nonNegativeCol : InternalTable -> InternalColumn -> TableConstraint
nonNegativeCol t c = check t c (EBinOp OpGte (unqual c) (ELit (LitInt 0)))

one : InternalColumn -> KeyShape
one c = PlainKey (MkNonEmpty (colOf c) []) Refl

-- A digest column holds exactly SHA-256's 32 bytes.
digestLength : InternalTable -> InternalColumn -> TableConstraint
digestLength t c = check t c (EBinOp OpEq (EFnCall (Catalog FnOctetLength) [unqual c]) (ELit (LitInt 32)))

||| The `<internals>.format_history` table (version int4 PK CHECK (version >= 2), digest digest32 NOT NULL).
export
formatHistoryTableObj : RootName -> TableObj
formatHistoryTableObj r =
  table r TableFormatHistory (MkNonEmpty (ColVersion, int4) [(ColDigest, TyNamed (digest32Domain r))]) (one ColVersion)
    [ check TableFormatHistory ColVersion (EBinOp OpGte (unqual ColVersion) (ELit (LitInt internalsFormatVersion))) ]

||| The CHECK constraint `installation__internals_version__check CHECK (internals_version = 2)`.
export
installationVersionCheck : TableConstraint
installationVersionCheck = check TableInstallation ColInternalsVersion (EBinOp OpEq (unqual ColInternalsVersion) (ELit (LitInt internalsFormatVersion)))

||| The installation's internals tables, created by its first folder:
||| - `contract`: one row per installation contract the installation has held, its id (32 bytes);
||| - `contract_member`: each contract's members, one per login (contract, login), each 32 bytes;
||| - `generation`: one row per applied folder (`generation_ordinal`, `folder`, `contract`);
||| - `migration_history`: one receipt per applied file (`ordinal`, `folder`, `file`, `digest`);
||| - `installation`: one row (`id`, `advice_mode`, `lifecycle` sum cell, `internals_version = 2`);
||| - `format_history`: one row per applied internals format version (`version >= 2`, `digest`);
||| - `accepted_contract`: the installation contracts the installation accepts;
||| - `binding_lease`: one row per leased binding (`deployment`, `login`, `member`);
||| - `plan_verdict`: the verifier's verdict per mode and statement;
||| - `cache_probe`: one row (`id`, `n`).
export
internalTables : RootName -> List TableObj
internalTables r =
  [ table r TableContract (MkNonEmpty (ColId, bytea) []) (one ColId) [digestLength TableContract ColId]
  , table r TableContractMember (MkNonEmpty (ColContract, bytea) [(ColLogin, text), (ColMember, bytea)])
      (PlainKey (MkNonEmpty (colOf ColContract) [colOf ColLogin]) Refl) [digestLength TableContractMember ColMember]
  , table r TableGeneration (MkNonEmpty (ColGenerationOrdinal, int8) [(ColFolder, text), (ColContract, bytea)]) (one ColGenerationOrdinal)
      [ unique TableGeneration (MkNonEmpty ColFolder []) (one ColFolder), nonNegativeCol TableGeneration ColGenerationOrdinal ]
  , table r TableMigrationHistory (MkNonEmpty (ColOrdinal, int8) [(ColFolder, text), (ColFile, text), (ColDigest, bytea)])
      (one ColOrdinal)
      [ unique TableMigrationHistory (MkNonEmpty ColFolder [ColFile]) (PlainKey (MkNonEmpty (colOf ColFolder) [colOf ColFile]) Refl)
      , nonNegativeCol TableMigrationHistory ColOrdinal ]
  , table r TableInstallation
      (MkNonEmpty (ColId, boolTy) [(ColAdviceMode, text), (ColLifecycle, TyNamed (installationLifecycleDomain r)), (ColInternalsVersion, int4)])
      (one ColId)
      [ check TableInstallation ColId (unqual ColId)
      , check TableInstallation ColAdviceMode (EInList (unqual ColAdviceMode) (adviceLit AdviceOffText ::: [adviceLit AdviceOnText]))
      , installationVersionCheck ]
  , formatHistoryTableObj r
  , table r TableAcceptedContract (MkNonEmpty (ColContract, bytea) []) (one ColContract) []
  , table r TableBindingLease (MkNonEmpty (ColDeployment, text) [(ColLogin, text), (ColMember, bytea)])
      (PlainKey (MkNonEmpty (colOf ColDeployment) [colOf ColLogin, colOf ColMember]) Refl) []
  , table r TablePlanVerdict (MkNonEmpty (ColMode, text) [(ColStatement, text), (ColVerdict, text), (ColNotes, TyArray text)])
      (PlainKey (MkNonEmpty (colOf ColMode) [colOf ColStatement]) Refl) []
  , table r TableCacheProbe (MkNonEmpty (ColId, boolTy) [(ColCount, int8)]) (one ColId) [check TableCacheProbe ColId (unqual ColId)] ]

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

||| LOCK every v2 internals table the folder reads or writes SHARE ROW EXCLUSIVE NOWAIT, in one statement and one order.
export
historyLock : RootName -> UtilityStmt
historyLock r =
  MkUtilityStmt (StmtLockTable (map (tableOf r) (TableMigrationHistory ::: [TableGeneration, TableContract, TableContractMember, TableInstallation, TableAcceptedContract, TableBindingLease, TableFormatHistory]))
                               ShareRowExclusive NoWait)

||| LOCK every v1 internals table SHARE ROW EXCLUSIVE NOWAIT (used only during the v1 -> v2 format migration).
export
v1HistoryLock : RootName -> UtilityStmt
v1HistoryLock r =
  MkUtilityStmt (StmtLockTable (map (tableOf r) (TableMigrationHistory ::: [TableGeneration, TableContract, TableContractMember, TableInstallation, TableAcceptedContract, TableBindingLease]))
                               ShareRowExclusive NoWait)

||| `LOCK TABLE <internals>.installation, <internals>.generation IN ACCESS EXCLUSIVE MODE NOWAIT`, taken during the
||| v1 -> v2 format migration so neither `installation` DDL nor `generation` renames ever wait on a lock upgrade while
||| holding `installation`.
export
installationExclusiveLock : RootName -> UtilityStmt
installationExclusiveLock r =
  MkUtilityStmt (StmtLockTable (tableOf r TableInstallation ::: [tableOf r TableGeneration]) AccessExclusive NoWait)

||| The retirement barrier: `LOCK TABLE <internals>.accepted_contract, <internals>.binding_lease IN ACCESS EXCLUSIVE MODE
||| NOWAIT`, run first in a folder's transaction when the folder retires a contract (its accepted set loses one). A call
||| holding the call gate (Program.callGate) or a lease registration in flight makes it fail at once (55P03), never wait;
||| once held, every call after it locks the gate after its COMMIT and reads the retirement.
export
historyRetirementLock : RootName -> UtilityStmt
historyRetirementLock r =
  MkUtilityStmt (StmtLockTable (map (tableOf r) (TableAcceptedContract ::: [TableBindingLease])) AccessExclusive NoWait)

||| Every receipt, in application order: folder, file, digest.
export
historyApplied : RootName -> AdminStmt
historyApplied r =
  readOf r TableMigrationHistory ((ColFolder, text) ::: [(ColFile, text), (ColDigest, bytea)]) [ascBy ColOrdinal]

||| One receipt: ordinal, folder, file, digest ($1..$4), in the transaction that applies the file.
export
historyReceipt : RootName -> AdminStmt
historyReceipt r =
  MkAdminStmt [int8, text, text, bytea] (BodyInsert (insertOf r TableMigrationHistory (ColOrdinal ::: [ColFolder, ColFile, ColDigest]) (EParam 0 ::: [EParam 1, EParam 2, EParam 3])))
    []

||| The first folder's installation row (`ready`, `internals_version = 2`), cache probe row at 0, and `format_history`
||| row `(2, v2_digest)`, in one statement. A second meets any key (23505).
cacheProbeCte : RootName -> Cte 1
cacheProbeCte r =
  MkCte (spell (SubplanName 1)) [] CteDefault
    (BodyInsert (insertOf r TableCacheProbe (ColId ::: [ColCount]) (ELit (LitBool True) ::: [ELit (LitInt 0)])))

formatHistoryInsertStmt : {0 ar : Nat} -> RootName -> InsertStmt ar
formatHistoryInsertStmt r =
  insertOf r TableFormatHistory (ColVersion ::: [ColDigest])
    (ELit (LitInt internalsFormatVersion) ::: [ECast (ELit (LitBytes internalsFormatV2Bytes)) (TyNamed (digest32Domain r))])

export
formatHistoryInsertBody : RootName -> SqlBody 0
formatHistoryInsertBody r = BodyInsert (formatHistoryInsertStmt r)

formatHistoryCte : RootName -> Cte 1
formatHistoryCte r =
  MkCte (spell (SubplanName 2)) [] CteDefault (BodyInsert (formatHistoryInsertStmt r))

export
historyInstall : RootName -> AdminStmt
historyInstall r =
  MkAdminStmt [text]
    (BodyInsert (MkInsertStmt [cacheProbeCte r, formatHistoryCte r] (tableRef r TableInstallation) alias
      (map colOf (ColId ::: [ColAdviceMode, ColLifecycle, ColInternalsVersion]))
      (InsertValues ((ELit (LitBool True) ::: [EParam 0, readyLifecycleExpr r, ELit (LitInt internalsFormatVersion)]) ::: []))
      NoConflict NoRowsReturned))
    []

||| Inserts the v1 first-folder `cache_probe` and `installation(id, state, advice_mode)` rows when applying a committed
||| v1-drafted folder prefix on a fresh database before running the v1 -> v2 format upgrade.
export
v1HistoryInstall : RootName -> AdminStmt
v1HistoryInstall r =
  MkAdminStmt [text]
    (BodyInsert (MkInsertStmt [cacheProbeCte r] (tableRef r TableInstallation) alias
      (map colOf (ColId ::: [ColState, ColAdviceMode]))
      (InsertValues ((ELit (LitBool True) ::: [tagLit TagReady, EParam 0]) ::: []))
      NoConflict NoRowsReturned))
    []

||| Updates the existing v1 installation row in place to v2 (`lifecycle = ready`, `internals_version = 2`), used only
||| inside the v1 -> v2 format migration transaction after adding nullable columns (zero table rewrite).
export
formatUpgradeUpdateRowBody : RootName -> SqlBody 0
formatUpgradeUpdateRowBody r =
  BodyUpdate (MkUpdateStmt [] (tableRef r TableInstallation) alias
    (MkSetAssign (colOf ColLifecycle) (readyLifecycleExpr r)
     ::: [MkSetAssign (colOf ColInternalsVersion) (ELit (LitInt internalsFormatVersion))])
    [] DmlNoWhere NoReturning)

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

||| Calls `<internals>.advance_staging($1 ordinal, $2 folder, $3 digest, $4 step)`.
export
historyAdvanceStaging : RootName -> AdminStmt
historyAdvanceStaging r =
  MkAdminStmt [int8, text, bytea, text]
    (BodySelect (select (SelectExpr (EFnCall (Installed (Internals r (Fixed AdvanceStagingFn))) [EParam 0, EParam 1, EParam 2, EParam 3]) DerivedLabel ::: []) [] NoWhere []))
    [MkColumn (identText (spell (Fixed AdvanceStagingFn))) boolTy]

||| Calls `<internals>.enter_applying($1 target_tag, $2 ordinal, $3 folder, $4 retirement_set, $5 revoked_logins, $6 first_digest, $7 pending_no_tx, $8 first_is_stage2)`.
export
historyEnterApplying : RootName -> AdminStmt
historyEnterApplying r =
  MkAdminStmt [text, int8, text, TyArray bytea, TyArray text, TyArray bytea, TyArray bytea, boolTy]
    (BodySelect (select (SelectExpr (EFnCall (Installed (Internals r (Fixed EnterApplyingFn)))
       [EParam 0, EParam 1, EParam 2, EParam 3, EParam 4, EParam 5, EParam 6, EParam 7]) DerivedLabel ::: []) [] NoWhere []))
    [MkColumn (identText (spell (Fixed EnterApplyingFn))) boolTy]

||| Calls `<internals>.advance_applying($1 ordinal, $2 folder, $3 digest, $4 step, $5 is_stage2)`.
export
historyAdvanceApplying : RootName -> AdminStmt
historyAdvanceApplying r =
  MkAdminStmt [int8, text, bytea, text, boolTy]
    (BodySelect (select (SelectExpr (EFnCall (Installed (Internals r (Fixed AdvanceApplyingFn)))
       [EParam 0, EParam 1, EParam 2, EParam 3, EParam 4]) DerivedLabel ::: []) [] NoWhere []))
    [MkColumn (identText (spell (Fixed AdvanceApplyingFn))) boolTy]

||| Calls `<internals>.finish_applying($1 ordinal, $2 folder)`.
export
historyFinishApplying : RootName -> AdminStmt
historyFinishApplying r =
  MkAdminStmt [int8, text]
    (BodySelect (select (SelectExpr (EFnCall (Installed (Internals r (Fixed FinishApplyingFn)))
       [EParam 0, EParam 1]) DerivedLabel ::: []) [] NoWhere []))
    [MkColumn (identText (spell (Fixed FinishApplyingFn))) boolTy]

||| The installation's advice mode ($1), in the folder's transaction.
export
historyAdviceMode : RootName -> AdminStmt
historyAdviceMode r =
  MkAdminStmt [text]
    (BodyUpdate (MkUpdateStmt [] (tableRef r TableInstallation) alias (MkSetAssign (colOf ColAdviceMode) (EParam 0) ::: []) [] DmlNoWhere NoReturning))
    []

||| Every accepted contract withdrawn, before the folder accepts its set.
export
historyWithdraw : RootName -> AdminStmt
historyWithdraw r = MkAdminStmt [] (BodyDelete (MkDeleteStmt [] (tableRef r TableAcceptedContract) alias [] DmlNoWhere NoRowsReturned)) []

||| One installation contract ($1, its id) accepted; one the internals hold. Accepting it again changes nothing.
export
historyAccept : RootName -> AdminStmt
historyAccept r = MkAdminStmt [bytea] (BodyInsert (insertKept r TableAcceptedContract (ColContract ::: []) (EParam 0 ::: []) (ColContract ::: []))) []

||| One installation contract ($1, its id) held; holding it again changes nothing.
export
historyContract : RootName -> AdminStmt
historyContract r = MkAdminStmt [bytea] (BodyInsert (insertKept r TableContract (ColId ::: []) (EParam 0 ::: []) (ColId ::: []))) []

||| One member of an installation contract held: contract ($1), login ($2), member ($3); holding it again changes nothing.
export
historyMember : RootName -> AdminStmt
historyMember r =
  MkAdminStmt [bytea, text, bytea] (BodyInsert (insertKept r TableContractMember (ColContract ::: [ColLogin, ColMember]) (EParam 0 ::: [EParam 1, EParam 2]) (ColContract ::: [ColLogin])))
    []

||| Every lease row as it stands (deployment, login, member), in key order: never joined, never inferred.
export
historyLive : RootName -> AdminStmt
historyLive r =
  readOf r TableBindingLease ((ColDeployment, text) ::: [(ColLogin, text), (ColMember, bytea)]) [ascBy ColDeployment, ascBy ColLogin, ascBy ColMember]

||| The lease of a deployment's binding, its login the session's (`session_user`, never a value the caller states) and
||| its member: `lease_binding`'s body (Migrate.AdminFunctions). A lease already standing is left as it is.
export
leaseInsert : {0 ar : Nat} -> RootName -> (deployment : SqlExpr ar NotNull) -> (member : SqlExpr ar NotNull) -> InsertStmt ar
leaseInsert r d m =
  insertKept r TableBindingLease (ColDeployment ::: [ColLogin, ColMember]) (d ::: [ECast ESessionUser text, m]) (ColDeployment ::: [ColLogin, ColMember])

||| Every lease of the deployment ($1) ended.
export
historyDrain : RootName -> AdminStmt
historyDrain r =
  MkAdminStmt [text]
    (BodyDelete (MkDeleteStmt [] (tableRef r TableBindingLease) alias []
       (dmlHolds (EBinOp OpEq (ECol alias (colOf ColDeployment)) (EParam 0))) NoRowsReturned))
    []

||| The schemas outside `own` (the schemas of every installation of the bundle one migration installs, connected or
||| not: Compile.Pipeline's fenceOf) that the migrating role owns, or holds an object it owns in, itself or through a
||| role it is a member of (one `text` column, each once): the owner fence the CLI runs first in the migration's
||| transaction, before its lock, refusing the migration and naming those schemas when it answers any row, so the one
||| role that installs the bundle owns nothing that belongs to no installation of it (QTI-service GRZ-2349).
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

||| Whether the installer may grant CONNECT on the database the statement runs in (one `bool` column): every login's
||| CONNECT is granted (and revoked) by name in the folder, so the CLI refuses, naming the database, when this is false.
export
historyConnectGrantable : AdminStmt
historyConnectGrantable =
  MkAdminStmt []
    (BodySelect (select (SelectExpr (EFnCall (Catalog FnHasDatabasePrivilege)
                           [EFnCall (Catalog FnCurrentDatabase) [], lit "CONNECT WITH GRANT OPTION"]) (Labelled (spell (Alias 0))) ::: [])
                        [] NoWhere []))
    [MkColumn (identText (spell (Alias 0))) (TyBuiltin TBool)]

||| The v2 installation's one row: its lifecycle tag (`text`), advice mode (`text`), internals version (`int4`),
||| and active folder (`text`, empty in `ready` and `migrating_crossing`).
export
historyInstallation : RootName -> AdminStmt
historyInstallation r =
  MkAdminStmt []
    (BodySelect (select
      (SelectExpr (ECast (EFieldAccess (ECol alias (colOf ColLifecycle)) (spell (Fixed ArmTagCol))) text) (Labelled (spell (Fixed ArmTagCol)))
       ::: [ item alias ColAdviceMode
           , item alias ColInternalsVersion
           , SelectExpr
               (ECaseSimple (EFieldAccess (ECol alias (colOf ColLifecycle)) (spell (Fixed ArmTagCol)))
                 ((tagLit TagStaging, ECast (EFieldAccess (ESumArm (ECol alias (colOf ColLifecycle)) (spell (Fixed ArmStagingCol))) (colOf ColFolder)) text)
                  ::: [ (tagLit TagApplyingServing, ECast (EFieldAccess (ESumArm (ECol alias (colOf ColLifecycle)) (spell (Fixed ArmApplyingCol))) (colOf ColFolder)) text)
                      , (tagLit TagApplyingFenced, ECast (EFieldAccess (ESumArm (ECol alias (colOf ColLifecycle)) (spell (Fixed ArmApplyingCol))) (colOf ColFolder)) text) ])
                 (lit ""))
               (Labelled (colOf ColFolder)) ])
      [FromTable (tableRef r TableInstallation) alias] NoWhere []))
    [ MkColumn (identText (spell (Fixed ArmTagCol))) text
    , MkColumn (identText (colOf ColAdviceMode)) text
    , MkColumn (identText (colOf ColInternalsVersion)) int4
    , MkColumn (identText (colOf ColFolder)) text ]

||| Reads the v1 installation row (`state`, `advice_mode`), used only during the v1 -> v2 format migration.
export
v1HistoryInstallation : RootName -> AdminStmt
v1HistoryInstallation r = readOf r TableInstallation ((ColState, text) ::: [(ColAdviceMode, text)]) []

||| Every accepted installation contract's id, in order.
export
historyAccepted : RootName -> AdminStmt
historyAccepted r = readOf r TableAcceptedContract ((ColContract, bytea) ::: []) [ascBy ColContract]

||| One generation row: generation_ordinal ($1), folder ($2), installation contract ($3, its id).
export
historyGeneration : RootName -> AdminStmt
historyGeneration r =
  MkAdminStmt [int8, text, bytea] (BodyInsert (insertOf r TableGeneration (ColGenerationOrdinal ::: [ColFolder, ColContract]) (EParam 0 ::: [EParam 1, EParam 2])))
    []

||| Every generation in ordinal order: contract, folder, generation_ordinal.
export
historyGenerations : RootName -> AdminStmt
historyGenerations r = readOf r TableGeneration ((ColContract, bytea) ::: [(ColFolder, text), (ColGenerationOrdinal, int8)]) [ascBy ColGenerationOrdinal]

||| Inserts one v1 generation row (`ordinal`, `folder`, `contract`), used only when applying committed v1-drafted
||| folders before the v1 -> v2 format upgrade.
export
v1HistoryGeneration : RootName -> AdminStmt
v1HistoryGeneration r =
  MkAdminStmt [int8, text, bytea]
    (BodyInsert (insertOf r TableGeneration (ColOrdinal ::: [ColFolder, ColContract]) (EParam 0 ::: [EParam 1, EParam 2])))
    []

||| Reads v1 generations (`contract`, `folder`, `ordinal`), used only during the v1 -> v2 format migration.
export
v1HistoryGenerations : RootName -> AdminStmt
v1HistoryGenerations r = readOf r TableGeneration ((ColContract, bytea) ::: [(ColFolder, text), (ColOrdinal, int8)]) [ascBy ColOrdinal]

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

||| One lease row as `live` reads it: its deployment, its login and its member's digest.
public export
record LeaseRow where
  constructor MkLeaseRow
  deployment : Deployment
  login      : String
  member     : Digest

-- Whether an installation contract has the lease's login with the lease's member.
covers : LeaseRow -> InstallationContract -> Bool
covers l c = any (\m => catalogText m.login == l.login && m.member == l.member) (forget (contractMembers c))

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
    stateOf "migrating_crossing" = Right MigratingCrossing
    stateOf other = Left (UnknownState other)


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
