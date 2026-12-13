module Grizzle.Program

import Data.List
import Data.List1
import Data.String
import Grizzle.Base.Prelude
import Grizzle.Base.Bytes
import Grizzle.Types
import Grizzle.Encoding.Sha256
import Grizzle.Name
import Grizzle.Sql.Ast
import Grizzle.Sql.Advice
import Grizzle.Sql.PlPgSql
import Grizzle.Sql.Print
import Grizzle.Sql.Prepared
import Grizzle.Logical.Rel
import Grizzle.Logical.Write
import Grizzle.Logical.Build
import Grizzle.Plan.Node
import Grizzle.Plan.Rel
import Grizzle.Plan.Entry

%default total

-- What a generated module's exports hold, as data (packages/run/src/program.ts is its TypeScript form): the programs
-- and the login. Emit.Contract prints it; Emit.Codecs prints the
-- encoders and decoders from the layouts beside it. Every call is one pipelined transaction (BEGIN [READ ONLY], the
-- login's prologue, the program's statement, COMMIT); a load adds its COPY on a client out of pipeline mode.
--
-- A program is indexed by the logical program it was lowered from, and holds each statement by its typed source: a
-- planned statement (Plan.Entry's `Stmt`, of its term), a role's call of its write function (`CallStmt`), or one of
-- the login's protocol statements (`ProtocolStmt`). Nothing else makes a statement a program sends.

------------------------------------------------------------------------------------------------------------------------
-- Statements

||| A planned statement of some term: a page's arm, a refusal's read, a watch's snapshot or refresh (each indexed by its
||| own term once the program types do: SPINE layer L9).
public export
data PlannedStmt : Type where
  MkPlannedStmt : {0 h : Heading} -> {0 ps : List ParamSpec} -> {0 q : Rel [] [] h} -> {0 ord : OrderReq h}
               -> {0 rk : RowsKind} -> Stmt ps q ord rk -> PlannedStmt

export
plannedPrepared : PlannedStmt -> Prepared
plannedPrepared (MkPlannedStmt s) = stmtPrepared s

||| A role's call of write `w`'s function: `SELECT * FROM fn($1, ..)`. Made only by `callStmt`.
export
data CallStmt : (0 w : WriteIR) -> Type where
  MkCallStmt : Prepared -> CallStmt w

||| The call of function `fn` with the parameters Lower.Write laid out for it (one per scalar, one array per relation
||| parameter's attribute), each `$n` cast to its parameter's type, its columns the function's result, so the call and
||| the function cannot disagree. (L9 ties it to `w` by type: SPINE's CallStmt over FnSpec.)
export
callStmt : (fn : QualIdent) -> (params : List FnParam) -> (columns : List Column) -> CallStmt w
callStmt fn params columns =
  let g = spell (Alias 0)
      args = zipWith (\i, fp => ECast (EParam i) fp.type) [0 .. length params] params
      q = MkSelectStmt False [] (BodySingle (MkSelectCore SelectAll (SelectStar ::: [])
            [FromFn False (InstalledRows fn) args g []] NoWhere [] NoHaving)) [] NoLimit NoOffset NoRowLock in
  MkCallStmt (MkPrepared (printSelect q) noAdvice (map type params) columns)

export
callPrepared : CallStmt w -> Prepared
callPrepared (MkCallStmt p) = p

------------------------------------------------------------------------------------------------------------------------
-- The five programs

||| A refusal's violating rows: raised in the error's DETAIL by a set-wise check (one key per line), or read after the
||| rollback, under the same principal, by a statement (a native constraint's).
public export
data Violating = InDetail | ReadAfter PlannedStmt

||| A refusal a write or load can raise for a constraint its compile left checked: matched by SQLSTATE and constraint
||| name (pg's `code` and `constraint`); `constraintId` is the constraint's id in the schema.
public export
record RefusalEntry where
  constructor MkRefusalEntry
  sqlstate : String
  constraint : SqlIdent
  constraintId : String
  violating : Violating

||| One role's call of a write's (or a load's apply) function: each role's writer owns its own function, under that
||| role's policies.
public export
record RoleCall (0 w : WriteIR) where
  constructor MkRoleCall
  role : UserName
  call : CallStmt w

||| A staging table a load fills: `COPY "__grizzle_<root>".st_… (columns) FROM STDIN (FORMAT binary)`.
public export
record StagingTableCopy where
  constructor MkStagingTableCopy
  table : QualIdent
  columns : List1 (SqlIdent, SqlType)

export
copyText : StagingTableCopy -> String
copyText (MkStagingTableCopy t cs) = printSql (StmtCopyFromStdin t (map fst cs))

||| A page's statements, one per start, each asking for size + 1 rows. `Positioned` seeks a dense position column.
public export
data PageForm : Type where
  Keyset : (first : PlannedStmt) -> (after : PlannedStmt) -> PageForm
  Bidirectional : (first : PlannedStmt) -> (after : PlannedStmt) -> (last : PlannedStmt) -> (before : PlannedStmt) -> PageForm
  Positioned : (at : PlannedStmt) -> PageForm

||| A watched relation's replication facts: the relation (`schema.table`), the positions of its key columns in a
||| pgoutput tuple, and the statement that re-reads changed rows by their keys under the watcher's principal. The
||| slot and publication are the login's.
public export
record LiveSpec where
  constructor MkLiveSpec
  relation : QualIdent
  key : List Nat
  refresh : PlannedStmt

||| What every program states: its export's name, the roles that may run it, and the most bytes its input may hold.
public export
record ProgramMeta where
  constructor MkProgramMeta
  name : String
  roles : List1 UserName
  maxInputBytes : Bits64

-- The heading of a nested plan's root.
public export
nodeHeading : OutTy -> Heading
nodeHeading (OutNode h _) = h

-- The root relation of a nested plan.
public export
planRoot : NestedPlan [] [] t -> Rel [] [] (nodeHeading t)
planRoot (MkNestedPlan root _ _) = root

||| The heading of a read's root relation.
public export
readHeading : ReadIR -> Heading
readHeading r = nodeHeading (readTy r)

||| A read's root relation: the term its statement plans.
public export
readRootRel : (r : ReadIR) -> Rel [] [] (readHeading r)
readRootRel r = planRoot (readPlan r)

||| A program, indexed by the logical program it was lowered from, so a proof about one program cannot be passed with
||| another: a read's statement is a plan of that read's own root term over its own parameters. Every case runs under
||| READ COMMITTED: no other isolation can be stated anywhere.
public export
data Program : (0 lp : LogicalProgram) -> Type where
  ReadProgram : ProgramMeta -> {0 ord : OrderReq (readHeading r)} -> {0 rk : RowsKind}
             -> Stmt (readParams r) (readRootRel r) ord rk -> Cardinality -> Program (ReadLogical r)
  PageProgram : ProgramMeta -> PageForm -> Program (ReadLogical r)
  WriteProgram : ProgramMeta -> (calls : List1 (RoleCall w)) -> List RefusalEntry -> Program (WriteLogical w)
  LoadProgram : ProgramMeta -> List1 StagingTableCopy -> (calls : List1 (RoleCall w)) -> List RefusalEntry
             -> Program (WriteLogical w)
  WatchProgram : ProgramMeta -> (snapshot : PlannedStmt) -> LiveSpec -> Program (WatchLogical wa)

export
programMeta : Program lp -> ProgramMeta
programMeta (ReadProgram m _ _) = m
programMeta (PageProgram m _) = m
programMeta (WriteProgram m _ _) = m
programMeta (LoadProgram m _ _ _) = m
programMeta (WatchProgram m _ _) = m

||| The errors a program's call can answer beyond the runtime's own: a read none; a write or load the ids of the
||| constraints it can be refused for (empty when every constraint is proved), and CommitUnknown.
public export
data CallErrorSet = ReadErrors | WriteErrors (List String)

-- The constraint ids, sorted and each once (two native constraints of one inclusion dependency share an id).
distinctIds : List RefusalEntry -> List String
distinctIds rs = dedup (sort (map constraintId rs))
  where
    dedup : List String -> List String
    dedup (a :: rest@(b :: _)) = if a == b then dedup rest else a :: dedup rest
    dedup xs = xs

export
callErrors : Program lp -> CallErrorSet
callErrors (WriteProgram _ _ rs) = WriteErrors (distinctIds rs)
callErrors (LoadProgram _ _ _ rs) = WriteErrors (distinctIds rs)
callErrors _ = ReadErrors

readAfters : List RefusalEntry -> List Prepared
readAfters [] = []
readAfters (MkRefusalEntry _ _ _ (ReadAfter s) :: rest) = plannedPrepared s :: readAfters rest
readAfters (_ :: rest) = readAfters rest

||| Every statement a program sends, for the verifier's cases and the manifest: each role's call, then each
||| ReadAfter refusal's statement, in order.
export
programStmts : Program lp -> List Prepared
programStmts (ReadProgram _ s _) = [stmtPrepared s]
programStmts (PageProgram _ (Keyset f a)) = map plannedPrepared [f, a]
programStmts (PageProgram _ (Bidirectional f a l b)) = map plannedPrepared [f, a, l, b]
programStmts (PageProgram _ (Positioned s)) = [plannedPrepared s]
programStmts (WriteProgram _ cs rs) = map (callPrepared . call) (forget cs) ++ readAfters rs
programStmts (LoadProgram _ _ cs rs) = map (callPrepared . call) (forget cs) ++ readAfters rs
programStmts (WatchProgram _ s l) = [plannedPrepared s, plannedPrepared (refresh l)]

------------------------------------------------------------------------------------------------------------------------
-- The login

||| One statement the elected verifier plans: PREPARE under its `v_` name with its parameter types, then EXPLAIN
||| EXECUTE with typed literals (planning only), one text per plan-advice mode (PLAN_ADVICE is an EXPLAIN option only
||| with pg_plan_advice loaded); the runtime runs the server's mode's.
public export
record VerifyCase where
  constructor MkVerifyCase
  statement : SqlIdent
  prepare : String
  explainOff : String
  explainOn : String

||| The answer of `verifyCase`: the case, or the statement's parameter count and the number of literals given.
public export
data VerifyCaseCheck : Type where
  CaseOk : VerifyCase -> VerifyCaseCheck
  ArgumentsDiffer : (expected : Nat) -> (given : Nat) -> VerifyCaseCheck

||| The verifier's case for a statement, given one literal per parameter (of the parameter's type, accepted by its
||| input function; the plan is generic, so the values are never used).
export
verifyCase : Prepared -> List SqlLit -> VerifyCaseCheck
verifyCase s args =
  if length args /= length s.params then ArgumentsDiffer (length s.params) (length args)
  else
    let v = verifyName s in
    CaseOk (MkVerifyCase (preparedName s)
      ("PREPARE " ++ printIdent v ++ paramList s.params ++ " AS " ++ s.text)
      (printSql (StmtExplainExecute ExplainPlain v args))
      (printSql (StmtExplainExecute ExplainWithAdvice v args)))
  where
    paramList : List SqlType -> String
    paramList [] = ""
    paramList ts = "(" ++ joinBy ", " (map printType ts) ++ ")"

||| A grizzle role a login may enter: its name and the PostgreSQL read role its calls run as (`r_<role>`).
public export
record RoleBinding where
  constructor MkRoleBinding
  role : UserName
  dbRole : SqlIdent

||| A domain constraint an input can break, and the domain it belongs to.
public export
record DomainCheck where
  constructor MkDomainCheck
  constraint : SqlIdent
  domain : SqlIdent

||| A login: the PostgreSQL login role the runtime connects as and everything its sessions need. Its fixed statements
||| (the prologue, the fence's diagnosis, the handshake, the cache probe, the lease and the verdict record) are made
||| here, from the installation's root, by `mkLogin`.
public export
record Login where
  constructor MkLogin
  name : SqlIdent
  fingerprint : String
  contractId : Digest
  connections : Bits32
  loadConnections : Bits32
  slaMillis : Bits32
  diagnose : Prepared
  domains : List DomainCheck
  prologue : Prepared
  handshake : Prepared
  cacheProbeRead : Prepared
  cacheProbeBump : Prepared
  lease : Prepared
  leaseTtlMillis : Bits32
  verifierLockKey : Int64
  recordVerdict : Prepared
  cases : List VerifyCase
  roles : List RoleBinding
  liveSlot : SqlIdent
  livePublication : SqlIdent

text : SqlType
text = TyBuiltin TText

-- The column PostgreSQL names after a fixed function or column a statement selects bare.
fixedColumn : FixedObj -> String
fixedColumn f = identText (spell (Fixed f))

param : Nat -> SqlExpr NotNull
param = EParam

setConfig : (s : Setting) -> (0 ok : Assignable s) -> SqlExpr NotNull -> SelectItem
setConfig s ok v = SelectExpr (ESetConfig s ok v) DerivedLabel

selectOnly : List1 SelectItem -> SelectStmt
selectOnly is = MkSelectStmt False [] (BodySingle (MkSelectCore SelectAll is [] NoWhere [] NoHaving)) [] NoLimit NoOffset NoRowLock

-- A protocol statement's prepared form; its advice is none (it reads no table a plan chooses for).
fixedStmt : SelectStmt -> Advice -> List SqlType -> List Column -> Prepared
fixedStmt q advice params columns = MkPrepared (printSelect q) advice params columns

internalFn : RootName -> FixedObj -> FnRef
internalFn root f = Installed (spellIn (InternalsSchema root) (Fixed f))

||| The prologue: the one SELECT after BEGIN of every call, run as the login: `$1` the role (SET ROLE into its read
||| role), `$2` the remaining deadline in whole milliseconds (statement and lock timeouts: no transaction_timeout,
||| because PostgreSQL 19 arms the statement timer only below the transaction's, and the transaction's expiry is a FATAL
||| that kills the pooled connection where the statement's is a 57014 cancel), `$3` the
||| claims' JSON, `$4` the statement's advice, `$5` the contract id, which the fence (last) checks, raising GZ001.
||| A plain SELECT of set_config calls, never one SECURITY DEFINER function: PostgreSQL refuses SET ROLE inside one.
prologueStmt : RootName -> Prepared
prologueStmt root =
  fixedStmt
    (selectOnly
      (setConfig SetRole AssignRole (param 0) :::
        [ setConfig StatementTimeout AssignStatementTimeout (param 1)
        , setConfig LockTimeout AssignLockTimeout (param 1)
        , setConfig ClaimsRead AssignClaimsRead (param 2), setConfig PlanAdvice AssignPlanAdvice (param 3)
        , SelectExpr (EFnCall (internalFn root FenceFn) [param 4]) DerivedLabel ]))
    noAdvice [text, text, text, text, text]
    [ MkColumn "set_config" text, MkColumn "set_config" text, MkColumn "set_config" text, MkColumn "set_config" text
    , MkColumn "set_config" text, MkColumn (fixedColumn FenceFn) (TyBuiltin TBool) ]

||| `diagnose($1 contract)`: one text column, Behind | Migrating | Migrated | Incompatible.
diagnoseStmt : RootName -> Prepared
diagnoseStmt root =
  fixedStmt (selectOnly (SelectExpr (EFnCall (internalFn root DiagnoseFn) [param 0]) DerivedLabel ::: []))
    noAdvice [text] [MkColumn (fixedColumn DiagnoseFn) text]

||| The handshake's one row of the server's facts: mode, recorded mode, server_version_num, plan_cache_mode, jit, geqo,
||| geqo_threshold, join_collapse_limit, from_collapse_limit and the stash name, which the runtime checks before any call.
handshakeStmt : RootName -> Prepared
handshakeStmt root =
  fixedStmt
    (MkSelectStmt False [] (BodySingle (MkSelectCore SelectAll (SelectStar ::: [])
      [FromFn False (InstalledRows (spellIn (InternalsSchema root) (Fixed HandshakeFn))) [] (spell (Alias 0)) []] NoWhere [] NoHaving))
      [] NoLimit NoOffset NoRowLock)
    noAdvice []
    [ MkColumn "mode" text, MkColumn "recorded" text, MkColumn "server_version_num" (TyBuiltin TInt4)
    , MkColumn "plan_cache_mode" text, MkColumn "jit" (TyBuiltin TBool), MkColumn "geqo" (TyBuiltin TBool)
    , MkColumn "geqo_threshold" (TyBuiltin TInt4), MkColumn "join_collapse_limit" (TyBuiltin TInt4)
    , MkColumn "from_collapse_limit" (TyBuiltin TInt4), MkColumn "stash" text ]

||| The cache probe's read: one cacheable row of a counter.
cacheProbeReadStmt : RootName -> Prepared
cacheProbeReadStmt root =
  let g = spell (Alias 0) in
  fixedStmt
    (MkSelectStmt False [] (BodySingle (MkSelectCore SelectAll (SelectExpr (ECol g (spell (Fixed CacheProbeCount))) DerivedLabel ::: [])
      [FromTable (spellIn (InternalsSchema root) (Fixed CacheProbeTable)) g] NoWhere [] NoHaving)) [] NoLimit NoOffset NoRowLock)
    noAdvice [] [MkColumn (fixedColumn CacheProbeCount) (TyBuiltin TInt8)]

cacheProbeBumpStmt : RootName -> Prepared
cacheProbeBumpStmt root =
  fixedStmt (selectOnly (SelectExpr (EFnCall (internalFn root CacheProbeBumpFn) []) DerivedLabel ::: []))
    noAdvice [] [MkColumn (fixedColumn CacheProbeBumpFn) (TyBuiltin TInt8)]

||| `lease_binding($1 deployment id, $2 fingerprint)`.
leaseStmt : RootName -> Prepared
leaseStmt root =
  fixedStmt (selectOnly (SelectExpr (EFnCall (internalFn root LeaseBindingFn) [param 0, param 1]) DerivedLabel ::: []))
    noAdvice [text, text] [MkColumn (fixedColumn LeaseBindingFn) (TyBuiltin TBool)]

||| `record_plan_verdict($1 mode, $2 statement name, $3 verdict tag, $4 notes)`.
recordVerdictStmt : RootName -> Prepared
recordVerdictStmt root =
  fixedStmt
    (selectOnly (SelectExpr (EFnCall (internalFn root RecordPlanVerdictFn)
      [param 0, param 1, param 2, ECast (param 3) (TyArray text)]) DerivedLabel ::: []))
    noAdvice [text, text, text, TyArray text] [MkColumn (fixedColumn RecordPlanVerdictFn) (TyBuiltin TBool)]

||| The login's fixed statements, each made here from the installation's root alone.
public export
data ProtocolStmt = Prologue | Diagnose | Handshake | CacheProbeRead | CacheProbeBump | Lease | RecordVerdict

export
protocolStmt : RootName -> ProtocolStmt -> Prepared
protocolStmt root Prologue = prologueStmt root
protocolStmt root Diagnose = diagnoseStmt root
protocolStmt root Handshake = handshakeStmt root
protocolStmt root CacheProbeRead = cacheProbeReadStmt root
protocolStmt root CacheProbeBump = cacheProbeBumpStmt root
protocolStmt root Lease = leaseStmt root
protocolStmt root RecordVerdict = recordVerdictStmt root

||| What a login's declaration states; the rest of the Login is made from the installation's root.
public export
record LoginDecl where
  constructor MkLoginDecl
  name : UserName
  fingerprint : String
  contractId : Digest
  connections : Bits32
  loadConnections : Bits32
  slaMillis : Bits32
  leaseTtlMillis : Bits32
  verifierLockKey : Int64
  domains : List DomainCheck
  cases : List VerifyCase
  roles : List UserName

export
mkLogin : RootName -> LoginDecl -> Login
mkLogin root d =
  MkLogin (spell (LoginRole root (name d))) (fingerprint d) (contractId d) (connections d) (loadConnections d) (slaMillis d)
    (protocolStmt root Diagnose) (domains d) (protocolStmt root Prologue) (protocolStmt root Handshake)
    (protocolStmt root CacheProbeRead) (protocolStmt root CacheProbeBump) (protocolStmt root Lease) (leaseTtlMillis d)
    (verifierLockKey d) (protocolStmt root RecordVerdict)
    (cases d) (map (\r => MkRoleBinding r (spell (ReadRole root r))) (roles d))
    (spell (ReplicationSlot root)) (spell (Publication root))
