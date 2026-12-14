||| The internals functions, as typed specs over the internals tables (Migrate.Admin): those a login calls itself (the
||| fence, its diagnosis, the handshake and the binding's lease) and the one `grizzle migrate` moves the installation's
||| state by (`transition`). N-EMIT's Ddl.Functions prints each (its AdminPl for a guarded one): the specs
||| state what each reads, writes and refuses, and nothing else states it.
|||
||| A binding is accepted exactly when the installation is ready and accepts its contract. The fence refuses any other
||| call, and the lease refuses to register a binding that is not accepted, both raising GZ001 under the fence's
||| constraint, so the runtime's one diagnosis covers both. Registration and migration are safe in either order: a lease
||| registered first stands in `live` under the migration's lock; one arriving during a migration waits for its COMMIT
||| (its insert takes the lock) and is then refused if the migration stopped accepting its contract (its guard reads
||| after the insert).
module Grizzle.Migrate.AdminFunctions

import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Name
import Grizzle.Sql.Ast
import Grizzle.Migrate.Admin
import Data.List1

%default total

||| Why the installation does not serve a binding, as `diagnose` answers it (packages/run's StaleReason, arm for arm).
||| - Behind: its contract is accepted while ready, but the catalog it prepared against changed (reconnect);
||| - Migrating: the installation is fenced for a migration;
||| - Migrated: a generation holds its contract, which the installation no longer accepts (deploy the newer binding);
||| - NotInstalled: no generation holds its contract: its migration has not run here, or it is another
|||   installation's binding. The database cannot tell which, so the reason claims neither.
public export
data StaleReason = Behind | Migrating | Migrated | NotInstalled

||| Each reason's one literal, the text `diagnose` answers.
export
reasonLit : StaleReason -> SqlExpr NotNull
reasonLit Behind = lit "Behind"
reasonLit Migrating = lit "Migrating"
reasonLit Migrated = lit "Migrated"
reasonLit NotInstalled = lit "NotInstalled"

||| A function's parameter: its name (`p_<n>`) and type.
public export
record LoginParam where
  constructor MkLoginParam
  name : SqlIdent
  type : SqlType

param : Bits32 -> SqlType -> LoginParam
param n ty = MkLoginParam (spell (ParamName n)) ty

var : Bits32 -> SqlExpr NotNull
var n = EVar (spell (ParamName n))

text : SqlType
text = TyBuiltin TText

||| A function's body. A refusing one raises its InternalRaise (its SQLSTATE and constraint, Name.raiseSqlstate and
||| raiseConstraint, from the one value) and otherwise answers true.
||| - `Answer q`: a read (STABLE), its one value `q`'s, or its rows for a function returning rows;
||| - `Fenced raise guard`: when the guard answers no row, raise (STABLE);
||| - `WriteFenced raise write guard`: the write first, then the guard (VOLATILE). The write waits for a migration
|||   holding the internals lock, and the guard, a later statement, reads in a snapshot taken after it: so a write contending with
|||   a migration is checked against what the migration committed, and a refusal rolls the write back with its call;
||| - `Moved raise update`: the update; when it moved no row, raise (VOLATILE), rolling back its whole transaction.
public export
data LoginBody
  = Answer SelectStmt
  | Fenced InternalRaise SelectStmt
  | WriteFenced InternalRaise InsertStmt SelectStmt
  | Moved InternalRaise UpdateStmt

||| What a function answers: one value of a type, or rows of named, typed columns (`RETURNS TABLE`).
public export
data LoginResult = OneValue SqlType | Rows (List1 (SqlIdent, SqlType))

||| An internals function: its fixed name, parameters, result and body.
public export
record LoginFn where
  constructor MkLoginFn
  fn     : FixedObj
  params : List LoginParam
  result : LoginResult
  body   : LoginBody

g0 : SqlIdent
g0 = spell (Alias 0)

g1 : SqlIdent
g1 = spell (Alias 1)

col : SqlIdent -> InternalColumn -> SqlExpr NotNull
col a c = ECol a (colOf c)

from : RootName -> InternalTable -> SqlIdent -> FromItem
from r t a = FromTable (tableOf r t) a

selectWhere : List1 SelectItem -> List FromItem -> WhereClause -> SelectStmt
selectWhere items fs w = MkSelectStmt False [] (BodySingle (MkSelectCore SelectAll items fs w [] NoHaving)) [] NoLimit NoOffset NoRowLock

trueItem : SelectItem
trueItem = SelectExpr (ELit (LitBool True)) DerivedLabel

bool : SqlType
bool = TyBuiltin TBool

accepts : RootName -> SqlExpr NotNull -> SqlExpr NotNull
accepts r c = EExists (selectWhere (trueItem ::: []) [from r TableAcceptedContract g1] (WhereExpr (EBinOp OpEq (col g1 ColContract) c)))

||| The guard of an accepted binding: the installation's row, ready, accepting the contract.
export
acceptedWhileReady : RootName -> (contract : SqlExpr NotNull) -> SelectStmt
acceptedWhileReady r c =
  selectWhere (trueItem ::: []) [from r TableInstallation g0]
    (WhereExpr (EBinOp OpAnd (EBinOp OpEq (col g0 ColState) (stateLit Ready)) (accepts r c)))

||| `fence(p_0 contract)`: true when the binding is accepted, else GZ001. The prologue calls it last.
export
fence : RootName -> LoginFn
fence r = MkLoginFn FenceFn [param 0 text] (OneValue bool) (Fenced FenceRefused (acceptedWhileReady r (var 0)))

||| `lease_binding(p_0 deployment, p_1 fingerprint)`: registers the binding's lease, then refuses it (GZ001, the write
||| rolled back) unless the binding is accepted; a lease already standing is left as it is. It has no lifetime: it stands
||| until drained.
export
leaseBinding : RootName -> LoginFn
leaseBinding r =
  MkLoginFn LeaseBindingFn [param 0 text, param 1 text] (OneValue bool)
    (WriteFenced FenceRefused (leaseInsert r (var 0) (var 1)) (acceptedWhileReady r (var 1)))

||| `diagnose(p_0 contract)`: why the installation does not accept it, read from the installation's one row, the
||| accepted contracts and the generations (StaleReason, in that order of precedence).
export
diagnose : RootName -> LoginFn
diagnose r =
  let recorded = selectWhere (trueItem ::: []) [from r TableGeneration g1]
                   (WhereExpr (EBinOp OpEq (col g1 ColContract) (var 0)))
      reason = ECase ((EBinOp OpEq (col g0 ColState) (stateLit Migrating), reasonLit Migrating)
                       ::: [ (accepts r (var 0), reasonLit Behind)
                           , (EExists recorded, reasonLit Migrated) ])
                     (reasonLit NotInstalled) in
  MkLoginFn DiagnoseFn [param 0 text] (OneValue text)
    (Answer (selectWhere (SelectExpr reason DerivedLabel ::: []) [from r TableInstallation g0] NoWhere))

-- Each handshake fact: its value and type, read from the server's settings or the installation's row.
fact : HandshakeFact -> (SqlExpr NotNull, SqlType)
fact HandshakeMode =
  (ECase ((EBinOp OpEq (ECoalesce (ECurrentSettingMissingOk FeedbackWarnings) (lit "")) (lit ""), adviceLit AdviceOffText) ::: [])
         (adviceLit AdviceOnText), text)
fact HandshakeRecorded = (col g0 ColAdviceMode, text)
fact HandshakeServerVersionNum = (ECast (ECurrentSetting ServerVersionNum) (TyBuiltin TInt4), TyBuiltin TInt4)
fact HandshakePlanCacheMode = (ECurrentSetting PlanCacheMode, text)
fact HandshakeJit = (ECast (ECurrentSetting Jit) bool, bool)
fact HandshakeGeqo = (ECast (ECurrentSetting Geqo) bool, bool)
fact HandshakeGeqoThreshold = (ECast (ECurrentSetting GeqoThreshold) (TyBuiltin TInt4), TyBuiltin TInt4)
fact HandshakeJoinCollapseLimit = (ECast (ECurrentSetting JoinCollapseLimit) (TyBuiltin TInt4), TyBuiltin TInt4)
fact HandshakeFromCollapseLimit = (ECast (ECurrentSetting FromCollapseLimit) (TyBuiltin TInt4), TyBuiltin TInt4)
fact HandshakeStash = (ECoalesce (ECurrentSettingMissingOk StashName) (lit ""), text)

||| `handshake()`: one row of the server's facts and the installation's recorded advice mode, every column named by its
||| HandshakeFact, in allHandshakeFacts' order (the order packages/run reads).
export
handshake : RootName -> LoginFn
handshake r =
  let facts = HandshakeMode ::: [ HandshakeRecorded, HandshakeServerVersionNum, HandshakePlanCacheMode, HandshakeJit
                                , HandshakeGeqo, HandshakeGeqoThreshold, HandshakeJoinCollapseLimit
                                , HandshakeFromCollapseLimit, HandshakeStash ]
      name = \f => spell (HandshakeColumn f) in
  MkLoginFn HandshakeFn [] (Rows (map (\f => (name f, snd (fact f))) facts))
    (Answer (selectWhere (map (\f => SelectExpr (fst (fact f)) (Labelled (name f))) facts) [from r TableInstallation g0] NoWhere))

||| `transition(p_0 from, p_1 to)`: the installation's state moved from `from` to `to` along one of the machine's three
||| edges (from or to ready: never migrating to migrating, whatever text a caller passes), or GZ002 (TransitionRefused),
||| rolling back the transaction that called it: `grizzle migrate`'s fence, rollback and both serving moves, never a
||| login's.
export
transition : RootName -> LoginFn
transition r =
  MkLoginFn TransitionFn [param 0 text, param 1 text] (OneValue bool)
    (Moved TransitionRefused
      (MkUpdateStmt [] (tableOf r TableInstallation) g0 (MkSetAssign (colOf ColState) (var 1) ::: []) []
        (DmlWhereExpr (EBinOp OpAnd (EBinOp OpEq (col g0 ColState) (var 0))
                                    (EBinOp OpOr (EBinOp OpEq (var 0) (stateLit Ready)) (EBinOp OpEq (var 1) (stateLit Ready)))))
        NoReturning))

||| The functions a login calls itself (EXECUTE granted to logins).
export
loginFunctions : RootName -> List LoginFn
loginFunctions r = [fence r, leaseBinding r, diagnose r, handshake r]

||| The functions `grizzle migrate` calls (no login's EXECUTE).
export
migrateFunctions : RootName -> List LoginFn
migrateFunctions r = [transition r]
