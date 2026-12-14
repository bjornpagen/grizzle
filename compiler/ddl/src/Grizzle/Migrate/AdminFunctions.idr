||| The internals functions, as typed specs over the internals tables (Migrate.Admin): those a login calls itself (the
||| fence, its diagnosis, the handshake and the binding's lease) and the one `grizzle migrate` moves the installation's
||| state by (`transition`), each a FunctionObj minted by Ddl.Function.mintInternal over its Sql.PlPgSql.InternalBody, and
||| internalsObjects, every object an installation's internals are: the specs state what each reads, writes and refuses,
||| and nothing else states it.
|||
||| A binding is accepted exactly when the installation is ready and accepts an installation contract that has the calling
||| login (`session_user`) as a member with the binding's member (its contract id). The fence refuses any other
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
import Grizzle.Sql.PlPgSql
import Grizzle.Ddl.Role
import Grizzle.Ddl.Function
import Grizzle.Ddl.Object
import Grizzle.Migrate.Admin
import Data.List1

%default total

||| Why the installation does not serve a binding, as `diagnose` answers it (packages/run's StaleReason, arm for arm).
||| - Behind: an accepted contract has the calling login with its member while ready, but the catalog it prepared against
|||   changed (reconnect);
||| - Migrating: the installation is fenced for a migration;
||| - Migrated: a generation's contract has the calling login with its member, and no accepted one does (deploy the newer
|||   binding);
||| - NotInstalled: no generation's contract has the calling login with its member: its migration has not run here, or it
|||   is another installation's binding. The database cannot tell which, so the reason claims neither.
public export
data StaleReason = Behind | Migrating | Migrated | NotInstalled

||| Each reason's one literal, the text `diagnose` answers.
export
reasonLit : StaleReason -> SqlExpr NotNull
reasonLit Behind = lit "Behind"
reasonLit Migrating = lit "Migrating"
reasonLit Migrated = lit "Migrated"
reasonLit NotInstalled = lit "NotInstalled"

param : Bits32 -> SqlType -> FnParam
param n ty = MkFnParam (spell (ParamName n)) ty

var : Bits32 -> SqlExpr NotNull
var n = EVar (spell (ParamName n))

text : SqlType
text = TyBuiltin TText

bytea : SqlType
bytea = TyBuiltin TBytea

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

g2 : SqlIdent
g2 = spell (Alias 2)

-- Whether a contract of `t` (accepted_contract or generation) has the calling login as a member with `member`.
holds : RootName -> InternalTable -> SqlExpr NotNull -> SqlExpr NotNull
holds r t m =
  EExists (selectWhere (trueItem ::: []) [from r t g1, from r TableContractMember g2]
    (WhereExpr (EBinOp OpAnd (EBinOp OpEq (col g2 ColContract) (col g1 ColContract))
                (EBinOp OpAnd (EBinOp OpEq (col g2 ColLogin) (ECast ESessionUser text)) (EBinOp OpEq (col g2 ColMember) m)))))

accepts : RootName -> SqlExpr NotNull -> SqlExpr NotNull
accepts r m = holds r TableAcceptedContract m

||| The guard of an accepted binding: the installation's row, ready, accepting a contract that has the calling login
||| with the member.
export
acceptedWhileReady : RootName -> (member : SqlExpr NotNull) -> SelectStmt
acceptedWhileReady r c =
  selectWhere (trueItem ::: []) [from r TableInstallation g0]
    (WhereExpr (EBinOp OpAnd (EBinOp OpEq (col g0 ColState) (stateLit Ready)) (accepts r c)))

||| An internals function's spec: its name, parameters, result and body, and whether logins call it.
public export
record InternalFn where
  constructor MkInternalFn
  fn       : FixedObj
  params   : List FnParam
  result   : FnResult
  0 fits   : (length params + outColumns result <= 100) = True
  body     : InternalBody
  byLogins : Bool

||| `fence(p_0 member)`: true when the binding is accepted, else GZ001. The prologue calls it last.
export
fence : RootName -> InternalFn
fence r = MkInternalFn FenceFn [param 0 bytea] (ResultType bool) Refl (Refuses FenceRefused (Fenced (acceptedWhileReady r (var 0)))) True

||| `lease_binding(p_0 deployment, p_1 member)`: registers the binding's lease under the calling login, then refuses it
||| (GZ001, the write rolled back) unless the binding is accepted; a lease already standing is left as it is. It has no
||| lifetime: it stands until drained.
export
leaseBinding : RootName -> InternalFn
leaseBinding r =
  MkInternalFn LeaseBindingFn [param 0 text, param 1 bytea] (ResultType bool) Refl
    (Refuses FenceRefused (WriteFenced (leaseInsert r (var 0) (var 1)) (acceptedWhileReady r (var 1)))) True

||| `diagnose(p_0 member)`: why the installation does not accept the calling login's binding of that member, read from
||| the installation's one row, the accepted contracts and the generations' (StaleReason, in that order of precedence).
export
diagnose : RootName -> InternalFn
diagnose r =
  let reason = ECase ((EBinOp OpEq (col g0 ColState) (stateLit Migrating), reasonLit Migrating)
                       ::: [ (accepts r (var 0), reasonLit Behind)
                           , (holds r TableGeneration (var 0), reasonLit Migrated) ])
                     (reasonLit NotInstalled) in
  MkInternalFn DiagnoseFn [param 0 bytea] (ResultType text) Refl
    (Answer (selectWhere (SelectExpr reason DerivedLabel ::: []) [from r TableInstallation g0] NoWhere)) True

||| `handshake()`: the installation's recorded advice mode, the one handshake fact that needs the internals row. Every
||| other fact describes the calling session and is read where Program.handshakeStmt runs, never inside this definer.
export
handshake : RootName -> InternalFn
handshake r =
  let recorded = spell (HandshakeColumn HandshakeRecorded) in
  MkInternalFn HandshakeFn [] (ResultTable (MkNonEmpty (MkCompositeField recorded text) [])) Refl
    (Answer (selectWhere (SelectExpr (col g0 ColAdviceMode) (Labelled recorded) ::: []) [from r TableInstallation g0] NoWhere)) True

||| `transition(p_0 from, p_1 to)`: the installation's state moved from `from` to `to` along one of the machine's three
||| edges (from or to ready: never migrating to migrating, whatever text a caller passes), or GZ002 (TransitionRefused),
||| rolling back the transaction that called it: `grizzle migrate`'s fence, rollback and both serving moves, never a
||| login's.
export
transition : RootName -> InternalFn
transition r =
  MkInternalFn TransitionFn [param 0 text, param 1 text] (ResultType bool) Refl
    (Refuses TransitionRefused (Moved
      (MkUpdateStmt [] (tableOf r TableInstallation) g0 (MkSetAssign (colOf ColState) (var 1) ::: []) []
        (DmlWhereExpr (EBinOp OpAnd (EBinOp OpEq (col g0 ColState) (var 0))
                                    (EBinOp OpOr (EBinOp OpEq (var 0) (stateLit Ready)) (EBinOp OpEq (var 1) (stateLit Ready)))))
        NoReturning))) False

||| Every internals function: the four a login calls itself, and the transition `grizzle migrate` alone calls.
export
internalFunctions : RootName -> List InternalFn
internalFunctions r = [fence r, leaseBinding r, diagnose r, handshake r, transition r]

||| An internals function's object: SECURITY DEFINER owned by the internals role, EXECUTE to every login when logins
||| call it, to none otherwise.
export
functionObject : RootName -> RoleRef InternalsRole -> List (RoleRef LoginRole) -> InternalFn -> FunctionObj
functionObject r owner logins f =
  mintInternal (spellIn (InternalsSchema r) (Fixed f.fn)) f.params f.result f.fits owner f.body (if f.byLogins then logins else [])

-- The internals role's privileges on the tables its functions read and write: SELECT on every column of installation,
-- accepted_contract, generation and binding_lease; INSERT on a lease's columns; UPDATE of the state.
internalsGrants : RootName -> RoleRef InternalsRole -> List (DbObject lockEv)
internalsGrants r owner =
  let sel : InternalTable -> List InternalColumn -> List (DbObject lockEv)
      sel t cs = map (\c => DbGrant InternalsRole (GrantSelect (tableOf r t) (colOf c) owner)) cs in
  sel TableInstallation [ColState, ColAdviceMode] ++ sel TableAcceptedContract [ColContract]
  ++ sel TableContractMember [ColContract, ColLogin, ColMember] ++ sel TableGeneration [ColContract] ++ sel TableBindingLease [ColDeployment, ColLogin, ColMember]
  ++ map (\c => DbGrant InternalsRole (GrantInsert InternalsWrites (tableOf r TableBindingLease) (colOf c) owner)) [ColDeployment, ColLogin, ColMember]
  ++ [DbGrant InternalsRole (GrantUpdate InternalsWrites (tableOf r TableInstallation) (colOf ColState) owner)]

||| Every object an installation's internals are, from its root and its logins (the installation's, as the
||| lowering makes their roles): the internals schema; the internals role, with USAGE on it and its column grants; the
||| internals tables and their foreign keys; the internals functions (the four login ones callable by every login, the
||| transition by none); and each login's USAGE on the schema, so its handshake, fence, lease and diagnosis resolve.
export
internalsObjects : (root : RootName) -> (logins : List (RoleRef LoginRole)) -> List (DbObject lockEv)
internalsObjects r logins =
  let schema = spell (InternalsSchema r)
      roleObj = MkRoleObj (spell (InternalsRole r)) InternalsRole
      owner = the (RoleRef InternalsRole) (roleRef (MkRoleObj (spell (InternalsRole r)) InternalsRole)) in
  [DbSchema schema, DbRole roleObj, DbGrant InternalsRole (GrantUsage schema owner)]
    ++ map DbTable (internalTables r) ++ map DbForeignKey (internalForeignKeys r)
    ++ internalsGrants r owner
    ++ map (DbFunction . functionObject r owner logins) (internalFunctions r)
    ++ map (\l => DbGrant LoginRole (GrantUsage schema l)) logins
