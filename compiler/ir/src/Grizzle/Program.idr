module Grizzle.Program

import Data.List
import Data.List1
import Data.Fin
import Data.Vect
import Data.String
import Grizzle.Base.Prelude
import Grizzle.Base.Bytes
import Grizzle.Types
import Grizzle.Desc.Ast
import Grizzle.PgAxiom
import Grizzle.Encoding.Sha256
import Grizzle.Name
import Grizzle.Sql.Ast
import Grizzle.Sql.Advice
import Grizzle.Sql.PlPgSql
import Grizzle.Sql.Print
import Grizzle.CallGate
import Grizzle.Json

%default total

-- What a generated module's exports hold, as data (packages/run/src/program.ts is its TypeScript form): its statements,
-- staging tables and login. A program is Emit.Codecs' ProgramSpec (the one lowering's); Emit.LoginData prints each login's data
-- files from it, Emit.Codecs the encoders and decoders from the layouts beside it. Every call is one pipelined
-- transaction (BEGIN [READ ONLY], the login's prologue, the program's statement, COMMIT); a load adds its COPY on a client
-- out of pipeline mode.

------------------------------------------------------------------------------------------------------------------------
-- Statements

||| A result column: the name PostgreSQL reports for it and its type.
public export
record Column where
  constructor MkColumn
  name : String
  type : SqlType

||| A named prepared statement, sent by the extended protocol under its name. Opaque: made only by `mkStmt`, so its
||| text is Sql.Print's and its name is the content address of what it holds. Its body binds exactly its parameters,
||| one type each, so its text casts every `$n` it states and states none past them.
export
data Stmt : (0 ev : Evidence) -> Type where
  MkStmt : (content : ContentName) -> (text : String) -> {arity : Nat} -> (params : Vect arity SqlType)
        -> (body : SqlBody arity) -> Advised ev body -> (columns : List Column) -> Stmt ev

||| The statement's protocol name: `s_` and its content name.
export
stmtName : Stmt ev -> SqlIdent
stmtName (MkStmt c _ _ _ _ _) = spell (Content Statement c)

export
stmtText : Stmt ev -> String
stmtText (MkStmt _ t _ _ _ _) = t

export
stmtAdvice : Stmt ev -> Advice
stmtAdvice (MkStmt _ _ _ _ a _) = adviceOf a

||| Each `$n`'s type, in order: the type the server infers for it (the text casts every parameter to it).
export
stmtParams : Stmt ev -> List SqlType
stmtParams (MkStmt _ _ ps _ _ _) = toList ps

export
stmtColumns : Stmt ev -> List Column
stmtColumns (MkStmt _ _ _ _ _ cs) = cs

||| `PREPARE name(types) AS text`: the statement prepared under another name, its parameters typed.
export
stmtPrepareText : SqlIdent -> Stmt ev -> String
stmtPrepareText n (MkStmt _ _ ps b _ _) = printSql (StmtPrepare n ps b)

||| A type as the contract writes it: a built-in by `format_type`'s name, an installation's type as `"schema"."name"`,
||| both parts quoted.
export
wireTypeText : SqlType -> String
wireTypeText (TyNamed (MkQualIdent s n)) = quoted (identText s) ++ "." ++ quoted (identText n)
  where
    quoted : String -> String
    quoted t = "\"" ++ pack (concatMap (\c => if c == '"' then ['"', '"'] else [c]) (unpack t)) ++ "\""
wireTypeText (TyArray t) = wireTypeText t ++ "[]"
wireTypeText t = printType t

-- A length-framed field, so the concatenation hashed is injective.
framed : String -> Bytes
framed s = let b = bytesFromUtf8 s in concatBytesList [bytesFromUtf8 (show (byteLen b)), bytesFromList [58], b]

stmtContent : String -> Advice -> List SqlType -> List Column -> Bytes
stmtContent text advice params columns =
  concatBytesList
    ([framed text, framed (printAdvice advice), framed (show (length params))]
      ++ map (framed . wireTypeText) params
      ++ [framed (show (length columns))]
      ++ concatMap (\c => [framed (name c), framed (wireTypeText (type c))]) columns)

export
preparedStmt : {n : Nat} -> (q : SqlBody n) -> Advised ev q -> Vect n SqlType -> List Column -> Stmt ev
preparedStmt q advised params columns =
  let text = printTypedBody params q in
  MkStmt (contentNameOf (sha256Domain (digestDomain "grizzle.statement.v1" Refl) (stmtContent text (adviceOf advised) (toList params) columns)))
    text params q advised columns

||| A prepared select: its text printed, its name `s_` and the base32 SHA-256 of its text, parameter types,
||| columns and advice (domain-separated), so one name never denotes two statements.
export
mkStmt : {n : Nat} -> (q : SelectStmt n) -> Advised ev (BodySelect q) -> Vect n SqlType -> List Column -> Stmt ev
mkStmt q advised params columns = preparedStmt (BodySelect q) advised params columns

-- The verifier's prepared name of a statement: `v_` and the statement's own content name.
verifyName : Stmt ev -> SqlIdent
verifyName (MkStmt c _ _ _ _ _) = spell (Content VerifyPrepared c)

------------------------------------------------------------------------------------------------------------------------
-- Staging tables

||| A staging table a load fills: `COPY "__grizzle_<root>".st_… (columns) FROM STDIN (FORMAT binary)`.
public export
record StagingTableCopy where
  constructor MkStagingTableCopy
  table : QualIdent
  columns : List1 (SqlIdent, SqlType)

export
copyText : StagingTableCopy -> String
copyText (MkStagingTableCopy t cs) = printSql (StmtCopyFromStdin t (map fst cs))

------------------------------------------------------------------------------------------------------------------------
-- The login

||| One statement the elected verifier plans: PREPARE under its `v__` name with its parameter types, then EXPLAIN
||| EXECUTE with typed literals (planning only), then DEALLOCATE in the same transaction, so no prepared statement of the
||| verifier's outlives it on the session (a transaction pooler lends that session to its next client), one text per
||| plan-advice mode (PLAN_ADVICE is an EXPLAIN option only
||| with pg_plan_advice loaded), the runtime running the server's mode's; and the plan it is decided against (the chosen
||| plan's nodes as EXPLAIN names them, the data `R.kit.verdictOf` reads). The one verifier case of the contract, the
||| login data file and the module.
public export
record VerifyCase where
  constructor MkVerifyCase
  statement : SqlIdent
  prepare : String
  explainOff : String
  explainOn : String
  ||| The name it is prepared under, which its DEALLOCATE names.
  prepared : SqlIdent
  expected : Json

||| The answer of `verifyCase`: the case, or the statement's parameter count and the number of literals given.
public export
data VerifyCaseCheck : Type where
  CaseOk : VerifyCase -> VerifyCaseCheck
  ArgumentsDiffer : (expected : Nat) -> (given : Nat) -> VerifyCaseCheck

-- A list of exactly k elements, as a Vect, or another length.
data ExactLength : Nat -> Type -> Type where
  Exactly : Vect k a -> ExactLength k a
  OtherLength : ExactLength k a

exactLength : (k : Nat) -> List a -> ExactLength k a
exactLength Z [] = Exactly []
exactLength (S k) (x :: xs) = case exactLength k xs of
  Exactly v => Exactly (x :: v)
  OtherLength => OtherLength
exactLength _ _ = OtherLength

||| The verifier's case for a statement, given one literal per parameter (of the parameter's type, accepted by its
||| input function; the plan is generic, so the values are never used) and the plan it is decided against.
export
verifyCase : Stmt ev -> List SqlLit -> Json -> VerifyCaseCheck
verifyCase s@(MkStmt _ _ {arity} ps b _ _) args expected = case exactLength arity args of
  OtherLength => ArgumentsDiffer arity (length args)
  Exactly ls =>
    let v = verifyName s in
    CaseOk (MkVerifyCase (stmtName s) (printSql (StmtPrepare v ps b))
      (printSql (StmtExplainExecute ExplainPlain v ls))
      (printSql (StmtExplainExecute ExplainWithAdvice v ls)) v expected)

||| A grizzle role a login may enter: its name and the PostgreSQL read role its calls run as (`r_<role>`).
public export
record RoleBinding where
  constructor MkRoleBinding
  role : UserName
  dbRole : SqlIdent

||| A domain constraint an input can break, and the domain it belongs to: PostgreSQL names a domain CHECK's failure by
||| its schema, data type and constraint, and only the three together tell two domains' (or a table's) same-named CHECK
||| apart.
public export
record DomainCheck where
  constructor MkDomainCheck
  schema : SqlIdent
  constraint : SqlIdent
  domain : SqlIdent

||| A login: the PostgreSQL login role the runtime connects as and everything its sessions need. Its fixed statements
||| (the prologue, the fence's diagnosis, the handshake, the cache probe, the lease and the verdict record) are made
||| here, from the installation's root, by `mkLogin`.
public export
record Login where
  constructor MkLogin
  ||| Its declared name, the name its data file and module export go by.
  declared : UserName
  ||| Its PostgreSQL login role.
  name : SqlIdent
  fingerprint : String
  contractId : Digest
  connections : ConnLimit
  loadConnections : Bits32
  slaMillis : PositiveInt
  diagnose : Stmt NoBodies
  domains : List DomainCheck
  ||| The call gate every call locks right after BEGIN, before its prologue: `LOCK <internals>.call_gate IN ACCESS SHARE
  ||| MODE` (a view of no rows over the accepted contracts, owned as they are, so the lock reaches them). LOCK sets no snapshot (PostgreSQL 19 pquery.c PlannedStmtRequiresSnapshot), so the prologue's fence reads
  ||| the accepted contracts in a snapshot taken after the lock is held, in every transaction form: READ COMMITTED takes
  ||| a statement snapshot after it, REPEATABLE READ READ ONLY its transaction snapshot at the prologue, after it. A
  ||| retirement holds ACCESS EXCLUSIVE on the accepted contracts until it commits, so a call either sees the retirement
  ||| or blocks it (and a retirement's NOWAIT refuses while a call holds the gate).
  callGate : SqlStmt 0
  prologue : Stmt NoBodies
  handshake : Stmt NoBodies
  cacheProbeRead : Stmt NoBodies
  cacheProbeBump : Stmt NoBodies
  lease : Stmt NoBodies
  verifierLockKey : Int64
  recordVerdict : Stmt NoBodies
  cases : List VerifyCase
  roles : List RoleBinding

text : SqlType
text = TyBuiltin TText

-- The column PostgreSQL names after a fixed function or column a statement selects bare.
fixedColumn : FixedObj -> String
fixedColumn f = identText (spell (Fixed f))

param : {0 ar : Nat} -> Fin ar -> SqlExpr ar NotNull
param = EParam

setConfig : {0 ar : Nat} -> (s : Setting) -> (0 ok : Assignable s) -> SqlExpr ar NotNull -> SelectItem ar
setConfig s ok v = SelectExpr (ESetConfig s ok v) DerivedLabel

-- A login's fixed statement: a SELECT of the login's own protocol over the installation's internals alone (proved by
-- its form), no program's, so under no planner's evidence (NoBodies) and advised by none.
fixedStmt : {n : Nat} -> RootName -> (q : SelectStmt n) -> {auto 0 only : relationsNamed (BodySelect q) = []} -> Vect n SqlType
         -> List Column -> Stmt NoBodies
fixedStmt _ q params columns = mkStmt q (Internal only) params columns


||| A SELECT of items alone, from no relation.
export
selectOnly : {0 ar : Nat} -> List1 (SelectItem ar) -> SelectStmt ar
selectOnly is = MkSelectStmt [] (BodySingle (MkSelectCore SelectAll is [] NoWhere [] NoHaving)) [] NoLimit NoOffset

||| What a call of an internals function answers: its OUT columns, each as itself (`SELECT *`), or, for a function of no
||| result (`RETURNS void`, whose one column no wire type reads), the one row its call ran, as `true`.
public export
data CallAnswer = OutColumns (List Column) | Ran

-- The `$1 .. $k` of a call, in order.
finsBelow : (k : Nat) -> List (Fin k)
finsBelow Z = []
finsBelow (S k) = FZ :: map FS (finsBelow k)

||| A call of an internals function on `$1 .. $n`, as a prepared statement answering its one row:
||| `SELECT * FROM <internals>.f($1, …) AS __c` for its OUT columns (a FROM function runs once; `(f(…)).*` would run it
||| per column), `SELECT true FROM <internals>.f($1, …) AS __c` for a void one; advised by none, its body naming the
||| internals alone.
export
internalCallStmt : {n : Nat} -> RootName -> Obj -> Vect n SqlType -> CallAnswer -> Stmt ev
internalCallStmt root fn types (OutColumns columns) =
  mkStmt (MkSelectStmt [] (BodySingle (MkSelectCore SelectAll (SelectStar ::: [])
            [FromInstalled (Internals root fn) (paramExprs (finsBelow n)) (spell (Fixed LocalC)) (FnCols [])] NoWhere [] NoHaving))
            [] NoLimit NoOffset)
    (Internal (rewrite paramsWalkNone {p = n} (finsBelow n) in Refl)) types columns
internalCallStmt root fn types Ran =
  mkStmt (MkSelectStmt [] (BodySingle (MkSelectCore SelectAll (SelectExpr (ELit (LitBool True)) DerivedLabel ::: [])
            [FromInstalled (Internals root fn) (paramExprs (finsBelow n)) (spell (Fixed LocalC)) (FnCols [])] NoWhere [] NoHaving))
            [] NoLimit NoOffset)
    (Internal (rewrite paramsWalkNone {p = n} (finsBelow n) in Refl)) types [MkColumn "bool" (TyBuiltin TBool)]

internalFn : RootName -> FixedObj -> FnRef
internalFn root f = Installed (Internals root (Fixed f))

||| The prologue: the one SELECT after BEGIN of every call, run as the login: `$1` the role (SET ROLE into its read
||| role), `$2` the remaining deadline in whole milliseconds (statement and lock timeouts: no transaction_timeout,
||| because PostgreSQL 19 arms the statement timer only below the transaction's, and the transaction's expiry is a FATAL
||| that kills the pooled connection where the statement's is a 57014 cancel), `$3` the
||| claims' JSON, `$4` the statement's advice, `$5` the login's member (its contract id's 32 bytes), which the fence
||| (last) checks against the accepted installation contracts' members for the calling login, raising GZ001.
||| A plain SELECT of set_config calls, never one SECURITY DEFINER function: PostgreSQL refuses SET ROLE inside one.
export
prologueStmt : RootName -> Stmt NoBodies
prologueStmt root =
  fixedStmt root
    (selectOnly
      (setConfig SetRole AssignRole (param 0) :::
        [ setConfig StatementTimeout AssignStatementTimeout (param 1)
        , setConfig LockTimeout AssignLockTimeout (param 1)
        , setConfig ClaimsRead AssignClaimsRead (param 2), setConfig PlanAdvice AssignPlanAdvice (param 3)
        , SelectExpr (EFnCall (internalFn root FenceFn) [param 4]) DerivedLabel ]))
    [text, text, text, text, TyBuiltin TBytea]
    [ MkColumn "set_config" text, MkColumn "set_config" text, MkColumn "set_config" text, MkColumn "set_config" text
    , MkColumn "set_config" text, MkColumn (fixedColumn FenceFn) (TyBuiltin TBool) ]

||| `diagnose($1 member)`: one text column, Behind | Migrating | Migrated | NotInstalled.
export
diagnoseStmt : RootName -> Stmt NoBodies
diagnoseStmt root =
  fixedStmt root (selectOnly (SelectExpr (EFnCall (internalFn root DiagnoseFn) [param 0]) DerivedLabel ::: []))
    [TyBuiltin TBytea] [MkColumn (fixedColumn DiagnoseFn) text]

||| The plan-advice mode an installation holds, as the handshake answers it.
public export
data AdviceText = AdviceOffText | AdviceOnText

public export
adviceLit : {0 ar : Nat} -> AdviceText -> SqlExpr ar NotNull
adviceLit AdviceOffText = ELit (LitText (pgText "Off"))
adviceLit AdviceOnText = ELit (LitText (pgText "On"))

||| The plan-advice mode the server gives the session reading it: On where pg_plan_advice is loaded (its
||| feedback_warnings setting defined, as only the module defines it), Off otherwise. The handshake and `grizzle migrate`'s
||| installer check read it alike.
public export
serverAdviceMode : {0 ar : Nat} -> SqlExpr ar NotNull
serverAdviceMode =
  ECase ((EBinOp OpEq (ECoalesce (ECurrentSettingMissingOk FeedbackWarnings) (ELit (LitText (pgText "")))) (ELit (LitText (pgText ""))), adviceLit AdviceOffText) ::: [])
        (adviceLit AdviceOnText)

-- Each handshake fact read where the handshake statement runs, as the calling session: a SECURITY DEFINER function
-- runs under its own pinned settings (its plan_cache_mode among them), so a session's settings are never read inside
-- one. Only the installation's recorded advice mode needs the internals function (the definer reads its row).
fact : {0 ar : Nat} -> HandshakeFact -> (SqlExpr ar NotNull, SqlType)
fact HandshakeMode = (serverAdviceMode, text)
fact HandshakeRecorded = (ECol (spell (Alias 0)) (spell (HandshakeColumn HandshakeRecorded)), text)
fact HandshakeServerVersionNum = (ECast (ECurrentSetting ServerVersionNum) (TyBuiltin TInt4), TyBuiltin TInt4)
fact HandshakePlanCacheMode = (ECurrentSetting PlanCacheMode, text)
fact HandshakeJit = (ECast (ECurrentSetting Jit) (TyBuiltin TBool), TyBuiltin TBool)
fact HandshakeGeqo = (ECast (ECurrentSetting Geqo) (TyBuiltin TBool), TyBuiltin TBool)
fact HandshakeGeqoThreshold = (ECast (ECurrentSetting GeqoThreshold) (TyBuiltin TInt4), TyBuiltin TInt4)
fact HandshakeJoinCollapseLimit = (ECast (ECurrentSetting JoinCollapseLimit) (TyBuiltin TInt4), TyBuiltin TInt4)
fact HandshakeFromCollapseLimit = (ECast (ECurrentSetting FromCollapseLimit) (TyBuiltin TInt4), TyBuiltin TInt4)
fact HandshakeStash = (ECoalesce (ECurrentSettingMissingOk StashName) (ELit (LitText (pgText ""))), text)
fact HandshakeMaxLocksPerTransaction = (ECast (ECurrentSetting MaxLocksPerTransaction) (TyBuiltin TInt4), TyBuiltin TInt4)

-- Each fact selected under its column's name, in order (a walk the statement's proof reduces through).
projected : List1 HandshakeFact -> List1 (SelectItem 0)
projected (f ::: fs) = project f ::: go fs
  where
    project : HandshakeFact -> SelectItem 0
    project g = SelectExpr (fst (fact g)) (Labelled (spell (HandshakeColumn g)))
    go : List HandshakeFact -> List (SelectItem 0)
    go [] = []
    go (g :: gs) = project g :: go gs

||| The handshake's one row, every column one of allHandshakeFacts in its order, from one list: the projection and the
||| wire columns cannot differ. The session's settings are read as the calling session; the recorded advice mode is the
||| internals `handshake()` function's one column.
export
handshakeStmt : RootName -> Stmt NoBodies
handshakeStmt root =
  let column = \f => MkColumn (handshakeText f) (snd (fact {ar = 0} f)) in
  fixedStmt root
    (MkSelectStmt [] (BodySingle (MkSelectCore SelectAll (projected allHandshakeFacts)
      [FromInstalled (Internals root (Fixed HandshakeFn)) [] (spell (Alias 0)) (FnCols [])] NoWhere [] NoHaving))
      [] NoLimit NoOffset)
    [] (map column (forget allHandshakeFacts))

||| The cache probe's read: one cacheable row of a counter.
export
cacheProbeReadStmt : RootName -> Stmt NoBodies
cacheProbeReadStmt root =
  let g = spell (Alias 0) in
  fixedStmt root
    (MkSelectStmt [] (BodySingle (MkSelectCore SelectAll (SelectExpr (ECol g (spell (Fixed CacheProbeCount))) DerivedLabel ::: [])
      [FromTable (Internals root (Fixed CacheProbeTable)) g] NoWhere [] NoHaving)) [] NoLimit NoOffset)
    [] [MkColumn (fixedColumn CacheProbeCount) (TyBuiltin TInt8)]

export
cacheProbeBumpStmt : RootName -> Stmt NoBodies
cacheProbeBumpStmt root =
  fixedStmt root (selectOnly (SelectExpr (EFnCall (internalFn root CacheProbeBumpFn) []) DerivedLabel ::: []))
    [] [MkColumn (fixedColumn CacheProbeBumpFn) (TyBuiltin TInt8)]

||| `lease_binding($1 deployment id, $2 member)`: the login's member, its contract id's 32 bytes.
export
leaseStmt : RootName -> Stmt NoBodies
leaseStmt root =
  fixedStmt root (selectOnly (SelectExpr (EFnCall (internalFn root LeaseBindingFn) [param 0, param 1]) DerivedLabel ::: []))
    [text, TyBuiltin TBytea] [MkColumn (fixedColumn LeaseBindingFn) (TyBuiltin TBool)]

||| `record_plan_verdict($1 mode, $2 statement name, $3 verdict tag, $4 notes)`.
export
recordVerdictStmt : RootName -> Stmt NoBodies
recordVerdictStmt root =
  fixedStmt root
    (selectOnly (SelectExpr (EFnCall (internalFn root RecordPlanVerdictFn)
      [param 0, param 1, param 2, param 3]) DerivedLabel ::: []))
    [text, text, text, TyArray text] [MkColumn (fixedColumn RecordPlanVerdictFn) (TyBuiltin TBool)]

||| What a login's declaration states; the rest of the Login is made from the installation's root.
public export
record LoginDecl where
  constructor MkLoginDecl
  name : UserName
  fingerprint : String
  contractId : Digest
  connections : ConnLimit
  loadConnections : Bits32
  slaMillis : PositiveInt
  verifierLockKey : Int64
  domains : List DomainCheck
  cases : List VerifyCase
  roles : List UserName

-- A declared role's binding: the role and its read role.
roleBindingOf : RootName -> UserName -> RoleBinding
roleBindingOf root r = MkRoleBinding r (spell (ReadRole root r))

export
mkLogin : RootName -> LoginDecl -> Login
mkLogin root d =
  MkLogin (name d) (spell (LoginRole root (name d))) (fingerprint d) (contractId d) (connections d) (loadConnections d)
    (slaMillis d)
    (diagnoseStmt root) (domains d) (callGateStmt root) (prologueStmt root) (handshakeStmt root) (cacheProbeReadStmt root)
    (cacheProbeBumpStmt root) (leaseStmt root) (verifierLockKey d) (recordVerdictStmt root)
    (cases d) (map (roleBindingOf root) (roles d))

||| Per-role data of a login's declaration carried to the login mkLogin makes of it: one role a declared role, in order.
export
alongRoles : (root : RootName) -> (d : LoginDecl) -> Vect (length d.roles) c -> Vect (length (mkLogin root d).roles) c
alongRoles root d v = rewrite lengthMap {f = roleBindingOf root} d.roles in v

------------------------------------------------------------------------------------------------------------------------
-- The watch hub

||| One scan the hub polls, as its runtime registers a watch's routes against it: how many route columns it binds
||| (none: any change of its relation wakes it).
public export
record HubScan where
  constructor MkHubScan
  boundColumns : Nat

||| The hub's statements (packages/run's Hub): `watch_poll`'s call (its parameters S1, then per polled scan its
||| subscriptions' ids and one array per bound route column; its one row S2, whether S1 lies below the floor, the matched
||| subscriptions and their transactions), `watch_gc`'s (its one parameter the window), and the polled scans in the
||| poll's order; its call gate, which every round and collection takes right after BEGIN, is its root's
||| (CallGate.callGateStmt). Made by Emit.Hub.hubOf from the very functions the install mints, never written by hand.
public export
record HubCalls where
  constructor MkHubCalls
  hubPoll : Stmt NoBodies
  hubGc : Stmt NoBodies
  hubScans : List HubScan

||| The hub's login (`<root>__hub`) as its runtime binds it: its PostgreSQL role, its member of the installation
||| contract (the content address of the hub's statements and this login's own members but the member itself:
||| Emit.Contract.mkHub), the deadline of each round (the least freshness of the installation's watches), and the
||| fence's diagnosis it runs when a statement meets a catalog it was not prepared against: only the diagnosis
||| confirming that the installation no longer serves its member makes the hub Stale.
public export
record HubLogin where
  constructor MkHubLogin
  hubRole : SqlIdent
  hubMember : Digest
  hubSlaMillis : PositiveInt
  hubDiagnose : Stmt NoBodies

||| An installation's watch hub as its generated module exports it (`<root>$Hub`): its statements and its login.
public export
record Hub where
  constructor MkHub
  hubRoot : RootName
  hubStatements : HubCalls
  hubLogin : HubLogin

||| Whether an installation runs a hub: none where no watch scans a relation, else its one hub.
public export
data WatchHub = Unwatched | Watched Hub
