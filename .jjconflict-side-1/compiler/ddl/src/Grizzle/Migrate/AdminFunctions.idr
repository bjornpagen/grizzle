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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
reasonLit : StaleReason -> SqlExpr NotNull
=======
reasonLit : StaleReason -> SqlExpr 0 NotNull
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
reasonLit : StaleReason -> SqlExpr 0 NotNull
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
reasonLit : StaleReason -> SqlExpr 0 NotNull
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
reasonLit : StaleReason -> SqlExpr 0 NotNull
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
reasonLit Behind = lit "Behind"
reasonLit Migrating = lit "Migrating"
reasonLit Migrated = lit "Migrated"
reasonLit NotInstalled = lit "NotInstalled"

param : Bits32 -> SqlType -> FnParam
param n ty = MkFnParam (spell (ParamName n)) ty

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
var : Bits32 -> SqlExpr NotNull
=======
var : Bits32 -> SqlExpr 0 NotNull
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
var : Bits32 -> SqlExpr 0 NotNull
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
var : Bits32 -> SqlExpr 0 NotNull
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
var : Bits32 -> SqlExpr 0 NotNull
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
var n = EVar (spell (ParamName n))

text : SqlType
text = TyBuiltin TText

bytea : SqlType
bytea = TyBuiltin TBytea

g0 : SqlIdent
g0 = spell (Alias 0)

g1 : SqlIdent
g1 = spell (Alias 1)

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
col : SqlIdent -> InternalColumn -> SqlExpr NotNull
col a c = ECol a (colOf c)

from : RootName -> InternalTable -> SqlIdent -> FromItem
from r t a = FromTable (tableOf r t) a

selectWhere : List1 SelectItem -> List FromItem -> WhereClause -> SelectStmt
selectWhere items fs w = MkSelectStmt False [] (BodySingle (MkSelectCore SelectAll items fs w [] NoHaving)) [] NoLimit NoOffset NoRowLock

trueItem : SelectItem
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
col : SqlIdent -> InternalColumn -> SqlExpr 0 NotNull
col a c = ECol a (colOf c)

from : RootName -> InternalTable -> SqlIdent -> FromItem 0
from r t a = FromTable (tableRef r t) a

selectWhere : List1 (SelectItem 0) -> List (FromItem 0) -> WhereClause 0 -> SelectStmt 0
selectWhere items fs w = MkSelectStmt [] (BodySingle (MkSelectCore SelectAll items fs w [] NoHaving)) [] NoLimit NoOffset

trueItem : SelectItem 0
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
trueItem = SelectExpr (ELit (LitBool True)) DerivedLabel

bool : SqlType
bool = TyBuiltin TBool

g2 : SqlIdent
g2 = spell (Alias 2)

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
-- Whether a contract of `t` (accepted_contract or generation) has the calling login as a member with `member`.
holds : RootName -> InternalTable -> SqlExpr NotNull -> SqlExpr NotNull
holds r t m =
  EExists (selectWhere (trueItem ::: []) [from r t g1, from r TableContractMember g2]
    (WhereExpr (EBinOp OpAnd (EBinOp OpEq (col g2 ColContract) (col g1 ColContract))
                (EBinOp OpAnd (EBinOp OpEq (col g2 ColLogin) (ECast ESessionUser text)) (EBinOp OpEq (col g2 ColMember) m)))))

accepts : RootName -> SqlExpr NotNull -> SqlExpr NotNull
accepts r m = holds r TableAcceptedContract m
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
-- The contracts of `t` (accepted_contract or generation) that have the calling login as a member with `member`, each
-- read as `select` states.
membership : RootName -> InternalTable -> SqlExpr 0 NotNull -> List1 (SelectItem 0) -> SelectStmt 0
membership r t m select =
  selectWhere select [from r t g1, from r TableContractMember g2]
    (whereHolds (EBinOp OpAnd (EBinOp OpEq (col g2 ColContract) (col g1 ColContract))
                (EBinOp OpAnd (EBinOp OpEq (col g2 ColLogin) (ECast ESessionUser text)) (EBinOp OpEq (col g2 ColMember) m))))

-- Whether a contract of `t` has the calling login as a member with `member`, as one row of one boolean column
-- (`count(*) > 0`, an aggregate, so the row is there whatever the contracts hold).
held : RootName -> InternalTable -> SqlExpr 0 NotNull -> SelectStmt 0
held r t m = membership r t m (SelectExpr (EBinOp OpGt EAggCountStar (ELit (LitInt 0))) (Labelled heldColumn) ::: [])
  where
    heldColumn : SqlIdent
    heldColumn = spell (FenceColumn 0)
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

||| The guard of an accepted binding: the installation's row, ready, accepting a contract that has the calling login
||| with the member.
export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
acceptedWhileReady : RootName -> (member : SqlExpr NotNull) -> SelectStmt
acceptedWhileReady r c =
  selectWhere (trueItem ::: []) [from r TableInstallation g0]
    (WhereExpr (EBinOp OpAnd (EBinOp OpEq (col g0 ColState) (stateLit Ready)) (accepts r c)))

||| An internals function's spec: its name, parameters, result and body, and whether logins call it.
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
acceptedWhileReady : RootName -> (member : SqlExpr 0 NotNull) -> SelectStmt 0
acceptedWhileReady r c =
  selectWhere (trueItem ::: []) [from r TableInstallation g0]
    (WhereExpr (Holds (EBinOp OpEq (col g0 ColState) (stateLit Ready))
                ::: [ExistsIn (membership r TableAcceptedContract c (trueItem ::: []))]))

||| Who calls an internals function: every login, or `grizzle migrate` alone.
public export
data InternalCaller = CalledByLogins | CalledByMigrate

||| An internals function's spec: its name, parameters, result and body, and who calls it.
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
public export
record InternalFn where
  constructor MkInternalFn
  fn       : FixedObj
  params   : List FnParam
  result   : FnResult
  0 fits   : (length params + outColumns result <= 100) = True
  body     : InternalBody
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  byLogins : Bool
=======
  calledBy : InternalCaller
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
  calledBy : InternalCaller
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  calledBy : InternalCaller
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  calledBy : InternalCaller
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

||| `fence(p_0 member)`: true when the binding is accepted, else GZ001. The prologue calls it last.
export
fence : RootName -> InternalFn
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
fence r = MkInternalFn FenceFn [param 0 bytea] (ResultType bool) Refl (Refuses FenceRefused (Fenced (acceptedWhileReady r (var 0)))) True
=======
fence r = MkInternalFn FenceFn [param 0 bytea] (ResultType bool) Refl (Refuses FenceRefused (Fenced (acceptedWhileReady r (var 0)))) CalledByLogins
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
fence r = MkInternalFn FenceFn [param 0 bytea] (ResultType bool) Refl (Refuses FenceRefused (Fenced (acceptedWhileReady r (var 0)))) CalledByLogins
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
fence r = MkInternalFn FenceFn [param 0 bytea] (ResultType bool) Refl (Refuses FenceRefused (Fenced (acceptedWhileReady r (var 0)))) CalledByLogins
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
fence r = MkInternalFn FenceFn [param 0 bytea] (ResultType bool) Refl (Refuses FenceRefused (Fenced (acceptedWhileReady r (var 0)))) CalledByLogins
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

||| `lease_binding(p_0 deployment, p_1 member)`: registers the binding's lease under the calling login, then refuses it
||| (GZ001, the write rolled back) unless the binding is accepted; a lease already standing is left as it is. It has no
||| lifetime: it stands until drained.
export
leaseBinding : RootName -> InternalFn
leaseBinding r =
  MkInternalFn LeaseBindingFn [param 0 text, param 1 bytea] (ResultType bool) Refl
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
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
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    (Refuses FenceRefused (WriteFenced (leaseInsert r (var 0) (var 1)) (acceptedWhileReady r (var 1)))) CalledByLogins

||| `diagnose(p_0 member)`: why the installation does not accept the calling login's binding of that member, read from
||| the installation's one row, the accepted contracts and the generations' (StaleReason, in that order of precedence).
||| Each membership is one row of its own beside the installation's (`held`, a count, so a sublink stands only as a
||| WHERE conjunct).
export
diagnose : RootName -> InternalFn
diagnose r =
  let accepted = spell (Alias 3)
      generated = spell (Alias 4)
      reason = ECase ((EBinOp OpEq (col g0 ColState) (stateLit Migrating), reasonLit Migrating)
                       ::: [ (ECol accepted (spell (FenceColumn 0)), reasonLit Behind)
                           , (ECol generated (spell (FenceColumn 0)), reasonLit Migrated) ])
                     (reasonLit NotInstalled) in
  MkInternalFn DiagnoseFn [param 0 bytea] (ResultType text) Refl
    (Answer (selectWhere (SelectExpr reason DerivedLabel ::: [])
               [ from r TableInstallation g0
               , FromSubquery NonLateral (held r TableAcceptedContract (var 0)) accepted
               , FromSubquery NonLateral (held r TableGeneration (var 0)) generated ] NoWhere)) CalledByLogins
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

||| `handshake()`: the installation's recorded advice mode, the one handshake fact that needs the internals row. Every
||| other fact describes the calling session and is read where Program.handshakeStmt runs, never inside this definer.
export
handshake : RootName -> InternalFn
handshake r =
  let recorded = spell (HandshakeColumn HandshakeRecorded) in
  MkInternalFn HandshakeFn [] (ResultTable (MkNonEmpty (MkCompositeField recorded text) [])) Refl
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
    (Answer (selectWhere (SelectExpr (col g0 ColAdviceMode) (Labelled recorded) ::: []) [from r TableInstallation g0] NoWhere)) True
=======
    (Answer (selectWhere (SelectExpr (col g0 ColAdviceMode) (Labelled recorded) ::: []) [from r TableInstallation g0] NoWhere)) CalledByLogins
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
    (Answer (selectWhere (SelectExpr (col g0 ColAdviceMode) (Labelled recorded) ::: []) [from r TableInstallation g0] NoWhere)) CalledByLogins
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
    (Answer (selectWhere (SelectExpr (col g0 ColAdviceMode) (Labelled recorded) ::: []) [from r TableInstallation g0] NoWhere)) CalledByLogins
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
    (Answer (selectWhere (SelectExpr (col g0 ColAdviceMode) (Labelled recorded) ::: []) [from r TableInstallation g0] NoWhere)) CalledByLogins
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

||| `transition(p_0 from, p_1 to)`: the installation's state moved from `from` to `to` along one of the machine's three
||| edges (from or to ready: never migrating to migrating, whatever text a caller passes), or GZ002 (TransitionRefused),
||| rolling back the transaction that called it: `grizzle migrate`'s fence, rollback and both serving moves, never a
||| login's.
export
transition : RootName -> InternalFn
transition r =
  MkInternalFn TransitionFn [param 0 text, param 1 text] (ResultType bool) Refl
    (Refuses TransitionRefused (Moved
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
      (MkUpdateStmt [] (tableOf r TableInstallation) g0 (MkSetAssign (colOf ColState) (var 1) ::: []) []
        (DmlWhereExpr (EBinOp OpAnd (EBinOp OpEq (col g0 ColState) (var 0))
                                    (EBinOp OpOr (EBinOp OpEq (var 0) (stateLit Ready)) (EBinOp OpEq (var 1) (stateLit Ready)))))
        NoReturning))) False
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
      (MkUpdateStmt [] (tableRef r TableInstallation) g0 (MkSetAssign (colOf ColState) (var 1) ::: []) []
        (dmlHolds (EBinOp OpAnd (EBinOp OpEq (col g0 ColState) (var 0))
                                    (EBinOp OpOr (EBinOp OpEq (var 0) (stateLit Ready)) (EBinOp OpEq (var 1) (stateLit Ready)))))
        NoReturning))) CalledByMigrate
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

||| `cache_probe_bump()`: the cache probe's counter moved by one, its new value answered (one UPDATE ... RETURNING). The
||| login reads the counter itself (Program.cacheProbeReadStmt), so a binding answering one value on both sides of a
||| bump caches reads.
export
cacheProbeBump : RootName -> InternalFn
cacheProbeBump r =
  MkInternalFn CacheProbeBumpFn [] (ResultType (TyBuiltin TInt8)) Refl
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
    (Writes (BodyUpdate (MkUpdateStmt [] (tableOf r TableCacheProbe) g0
      (MkSetAssign (colOf ColCount) (EBinOp OpAdd (col g0 ColCount) (ELit (LitInt 1))) ::: []) [] DmlNoWhere
      (ReturningItems DefaultReturningAliases (SelectExpr (col g0 ColCount) (Labelled (colOf ColCount)) ::: []))))) True
=======
    (Writes (BodyUpdate (MkUpdateStmt [] (tableRef r TableCacheProbe) g0
      (MkSetAssign (colOf ColCount) (EBinOp OpAdd (col g0 ColCount) (ELit (LitInt 1))) ::: []) [] DmlNoWhere
      (ReturningItems DefaultReturningAliases (SelectExpr (col g0 ColCount) (Labelled (colOf ColCount)) ::: []))))) CalledByLogins
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
    (Writes (BodyUpdate (MkUpdateStmt [] (tableRef r TableCacheProbe) g0
      (MkSetAssign (colOf ColCount) (EBinOp OpAdd (col g0 ColCount) (ELit (LitInt 1))) ::: []) [] DmlNoWhere
      (ReturningItems DefaultReturningAliases (SelectExpr (col g0 ColCount) (Labelled (colOf ColCount)) ::: []))))) CalledByLogins
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
    (Writes (BodyUpdate (MkUpdateStmt [] (tableRef r TableCacheProbe) g0
      (MkSetAssign (colOf ColCount) (EBinOp OpAdd (col g0 ColCount) (ELit (LitInt 1))) ::: []) [] DmlNoWhere
      (ReturningItems DefaultReturningAliases (SelectExpr (col g0 ColCount) (Labelled (colOf ColCount)) ::: []))))) CalledByLogins
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
    (Writes (BodyUpdate (MkUpdateStmt [] (tableRef r TableCacheProbe) g0
      (MkSetAssign (colOf ColCount) (EBinOp OpAdd (col g0 ColCount) (ELit (LitInt 1))) ::: []) [] DmlNoWhere
      (ReturningItems DefaultReturningAliases (SelectExpr (col g0 ColCount) (Labelled (colOf ColCount)) ::: []))))) CalledByLogins
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

||| `record_plan_verdict(p_0 mode, p_1 statement, p_2 verdict, p_3 notes)`: the verifier's verdict on one statement
||| under one advice mode, replacing the one it stands over (one upsert, answering true).
export
recordPlanVerdict : RootName -> InternalFn
recordPlanVerdict r =
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  let replaced = \c => MkSetAssign (colOf c) (EExcluded (colOf c)) in
  MkInternalFn RecordPlanVerdictFn [param 0 text, param 1 text, param 2 text, param 3 (TyArray text)] (ResultType bool) Refl
    (Writes (BodyInsert (MkInsertStmt [] (tableOf r TablePlanVerdict) g0 (map colOf (ColMode ::: [ColStatement, ColVerdict, ColNotes]))
      (InsertValues ((var 0 ::: [var 1, var 2, var 3]) ::: []))
      (ConflictUpdate (ConflictCols (map colOf (ColMode ::: [ColStatement]))) (replaced ColVerdict ::: [replaced ColNotes]) NoWhere)
      (ReturningRows (trueItem ::: []))))) True
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  let replaced : InternalColumn -> SetAssign 0
      replaced c = MkSetAssign (colOf c) (EExcluded (colOf c)) in
  MkInternalFn RecordPlanVerdictFn [param 0 text, param 1 text, param 2 text, param 3 (TyArray text)] (ResultType bool) Refl
    (Writes (BodyInsert (MkInsertStmt [] (tableRef r TablePlanVerdict) g0 (map colOf (ColMode ::: [ColStatement, ColVerdict, ColNotes]))
      (InsertValues ((var 0 ::: [var 1, var 2, var 3]) ::: []))
      (ConflictUpdate (ConflictCols (map colOf (ColMode ::: [ColStatement]))) (replaced ColVerdict ::: [replaced ColNotes]) NoWhere)
      (ReturningRows (trueItem ::: []))))) CalledByLogins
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

||| Every internals function: the six a login calls itself, and the transition `grizzle migrate` alone calls.
export
internalFunctions : RootName -> List InternalFn
internalFunctions r = [fence r, leaseBinding r, diagnose r, handshake r, cacheProbeBump r, recordPlanVerdict r, transition r]

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| An internals function's object: SECURITY DEFINER owned by the internals role, EXECUTE to every login when logins
||| call it, to none otherwise.
export
functionObject : RootName -> RoleRef InternalsRole -> List (RoleRef LoginRole) -> InternalFn -> FunctionObj
functionObject r owner logins f =
  mintInternal (spellIn (InternalsSchema r) (Fixed f.fn)) f.params f.result f.fits owner f.body (if f.byLogins then logins else [])

-- The internals role's privileges on the tables its functions read and write: SELECT on every column of installation,
-- accepted_contract, generation and binding_lease it reads; INSERT on a lease's columns; UPDATE of the state; the
-- cache probe's counter read and moved; a verdict's columns inserted and its verdict and notes replaced, each column
-- read too: PostgreSQL 19 requires SELECT of the upsert's arbiter columns and of every column its EXCLUDED reads.
internalsGrants : RootName -> RoleRef InternalsRole -> List (DbObject lockEv)
internalsGrants r owner =
  let sel : InternalTable -> List InternalColumn -> List (DbObject lockEv)
      sel t cs = map (\c => DbGrant InternalsRole (GrantSelect (tableOf r t) (colOf c) owner)) cs
      ins : InternalTable -> List InternalColumn -> List (DbObject lockEv)
      ins t cs = map (\c => DbGrant InternalsRole (GrantInsert InternalsWrites (tableOf r t) (colOf c) owner)) cs
      upd : InternalTable -> List InternalColumn -> List (DbObject lockEv)
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| An internals function's object: one the logins call is SECURITY DEFINER owned by the internals role, EXECUTE to every
||| login; the one `grizzle migrate` alone calls is SECURITY INVOKER, run with the migrating role's rights.
export
functionObject : RootName -> RoleRef InternalsRole -> List (RoleRef LoginRole) -> AdviceMode -> InternalFn -> FunctionObj
functionObject r owner logins advice f = case f.calledBy of
  CalledByLogins => mintInternal (spellIn (InternalsSchema r) (Fixed f.fn)) f.params f.result f.fits owner f.body logins advice
  CalledByMigrate => mintMigrateInternal (spellIn (InternalsSchema r) (Fixed f.fn)) f.params f.result f.fits f.body

-- The internals role's privileges on the tables its functions read and write: SELECT on every column of installation,
-- accepted_contract, generation and binding_lease it reads; INSERT on a lease's columns; the
-- cache probe's counter read and moved; a verdict's columns inserted and its verdict and notes replaced, each column
-- read too: PostgreSQL 19 requires SELECT of the upsert's arbiter columns and of every column its EXCLUDED reads.
internalsGrants : RootName -> RoleRef InternalsRole -> List (DbObject ev)
internalsGrants r owner =
  let sel : InternalTable -> List InternalColumn -> List (DbObject ev)
      sel t cs = map (\c => DbGrant InternalsRole (GrantSelect (tableOf r t) (colOf c) owner)) cs
      ins : InternalTable -> List InternalColumn -> List (DbObject ev)
      ins t cs = map (\c => DbGrant InternalsRole (GrantInsert InternalsWrites (tableOf r t) (colOf c) owner)) cs
      upd : InternalTable -> List InternalColumn -> List (DbObject ev)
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
      upd t cs = map (\c => DbGrant InternalsRole (GrantUpdate InternalsWrites (tableOf r t) (colOf c) owner)) cs in
  sel TableInstallation [ColState, ColAdviceMode] ++ sel TableAcceptedContract [ColContract]
  ++ sel TableContractMember [ColContract, ColLogin, ColMember] ++ sel TableGeneration [ColContract] ++ sel TableBindingLease [ColDeployment, ColLogin, ColMember]
  ++ ins TableBindingLease [ColDeployment, ColLogin, ColMember]
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  ++ upd TableInstallation [ColState]
=======
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  ++ sel TableCacheProbe [ColCount] ++ upd TableCacheProbe [ColCount]
  ++ sel TablePlanVerdict [ColMode, ColStatement, ColVerdict, ColNotes] ++ ins TablePlanVerdict [ColMode, ColStatement, ColVerdict, ColNotes]
  ++ upd TablePlanVerdict [ColVerdict, ColNotes]

||| Every object an installation's internals are, from its root and its logins (the installation's, as the
||| lowering makes their roles): the internals schema; the internals role, with USAGE on it and its column grants; the
||| internals tables and their foreign keys; the internals functions (the six login ones callable by every login, the
||| transition by none); and each login's USAGE on the schema, so its handshake, fence, lease, diagnosis, cache probe
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| and verdict resolve, and its SELECT of the cache probe's counter, which it reads itself.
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
    ++ concatMap (\l => [DbGrant LoginRole (GrantUsage schema l), DbGrant LoginRole (GrantSelect (tableOf r TableCacheProbe) (colOf ColCount) l)]) logins
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| and verdict resolve, its SELECT of the cache probe's counter, which it reads itself, and its SELECT of the call gate, the view
||| every call locks in ACCESS SHARE mode right after BEGIN (Program.callGate).
||| The call gate's name: `<internals>.call_gate`.
export
callGateName : RootName -> QualIdent
callGateName r = spellIn (InternalsSchema r) (Fixed CallGateView)

export
internalsObjects : (root : RootName) -> (logins : List (RoleRef LoginRole)) -> AdviceMode -> List (DbObject ev)
internalsObjects r logins advice =
  let schema = spell (InternalsSchema r)
      roleObj = MkRoleObj (spell (InternalsRole r)) InternalsRole ()
      owner = the (RoleRef InternalsRole) (roleRef (MkRoleObj (spell (InternalsRole r)) InternalsRole ()))
      callGate = MkViewObj (callGateName r) CallGateView GateOwns
        (selectWhere (trueItem ::: []) [from r TableAcceptedContract g0] (WhereExpr (Holds (ELit (LitBool False)) ::: []))) in
  [DbSchema schema, DbRole roleObj, DbGrant InternalsRole (GrantUsage schema owner)]
    ++ map DbTable (internalTables r) ++ map DbForeignKey (internalForeignKeys r)
    ++ internalsGrants r owner
    ++ map (DbFunction . functionObject r owner logins advice) (internalFunctions r)
    ++ [DbView callGate]
    ++ concatMap (\l => [DbGrant LoginRole (GrantUsage schema l), DbGrant LoginRole (GrantSelect (tableOf r TableCacheProbe) (colOf ColCount) l), DbGrant LoginRole (GrantLockShare (callGateName r) l)]) logins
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
