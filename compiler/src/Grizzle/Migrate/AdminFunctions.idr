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
import Grizzle.PgAxiom
import Grizzle.Types
import Grizzle.Name
import Grizzle.Sql.Ast
import Grizzle.Sql.PlPgSql
import Grizzle.Sql.Print
import Grizzle.Ddl.Role
import Grizzle.Ddl.Function
import Grizzle.Ddl.Object
import Grizzle.Ddl.Key
import Grizzle.Ddl.Codec
import Grizzle.Ddl.Print
import Grizzle.Migrate.Admin
import Data.List1
import Data.List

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
reasonLit : StaleReason -> SqlExpr 0 NotNull
reasonLit Behind = lit "Behind"
reasonLit Migrating = lit "Migrating"
reasonLit Migrated = lit "Migrated"
reasonLit NotInstalled = lit "NotInstalled"

param : Bits32 -> SqlType -> FnParam
param n ty = MkFnParam (spell (ParamName n)) ty

var : Bits32 -> SqlExpr 0 NotNull
var n = EVar (spell (ParamName n))

text : SqlType
text = TyBuiltin TText

bytea : SqlType
bytea = TyBuiltin TBytea

g0 : SqlIdent
g0 = spell (Alias 0)

g1 : SqlIdent
g1 = spell (Alias 1)

col : SqlIdent -> InternalColumn -> SqlExpr 0 NotNull
col a c = ECol a (colOf c)

from : RootName -> InternalTable -> SqlIdent -> FromItem 0
from r t a = FromTable (tableRef r t) a

selectWhere : List1 (SelectItem 0) -> List (FromItem 0) -> WhereClause 0 -> SelectStmt 0
selectWhere items fs w = MkSelectStmt [] (BodySingle (MkSelectCore SelectAll items fs w [] NoHaving)) [] NoLimit NoOffset

trueItem : SelectItem 0
trueItem = SelectExpr (ELit (LitBool True)) DerivedLabel

bool : SqlType
bool = TyBuiltin TBool

g2 : SqlIdent
g2 = spell (Alias 2)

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

||| The guard of an accepted binding: the installation's lifecycle tag is serving (`ready`, `staging`, or
||| `applying_serving`), accepting a contract that has the calling login with the member.
export
acceptedWhileServing : RootName -> (member : SqlExpr 0 NotNull) -> SelectStmt 0
acceptedWhileServing r c =
  selectWhere (trueItem ::: []) [from r TableInstallation g0]
    (WhereExpr (Holds (EInList (EFieldAccess (col g0 ColLifecycle) (spell (Fixed ArmTagCol)))
                         (tagLit TagReady ::: [tagLit TagStaging, tagLit TagApplyingServing]))
                ::: [ExistsIn (membership r TableAcceptedContract c (trueItem ::: []))]))

||| Who calls an internals function: every login, or `grizzle migrate` alone.
public export
data InternalCaller = CalledByLogins | CalledByMigrate

||| An internals function's spec: its name, parameters, result and body, and who calls it.
public export
record InternalFn where
  constructor MkInternalFn
  fn       : FixedObj
  params   : List FnParam
  result   : FnResult
  0 fits   : (length params + outColumns result <= 100) = True
  body     : InternalBody
  calledBy : InternalCaller

||| `fence(p_0 member)`: true when the binding is accepted in a serving arm, else GZ001. The prologue calls it last.
export
fence : RootName -> InternalFn
fence r = MkInternalFn FenceFn [param 0 bytea] (ResultType bool) Refl (Refuses FenceRefused (Fenced (acceptedWhileServing r (var 0)))) CalledByLogins

||| `lease_binding(p_0 deployment, p_1 member)`: registers the binding's lease under the calling login, then refuses it
||| (GZ001, the write rolled back) unless the binding is accepted in a serving arm; a lease already standing is left as it is.
export
leaseBinding : RootName -> InternalFn
leaseBinding r =
  MkInternalFn LeaseBindingFn [param 0 text, param 1 bytea] (ResultType bool) Refl
    (Refuses FenceRefused (WriteFenced (leaseInsert r (var 0) (var 1)) (acceptedWhileServing r (var 1)))) CalledByLogins

||| `diagnose(p_0 member)`: why the installation does not accept the calling login's binding of that member, read from
||| the installation's lifecycle cell, the accepted contracts and the generations (StaleReason, in that order of precedence).
||| `applying_fenced` and `migrating_crossing` answer `Migrating`; serving arms answer `Behind`, `Migrated` or `NotInstalled`.
export
diagnose : RootName -> InternalFn
diagnose r =
  let accepted = spell (Alias 3)
      generated = spell (Alias 4)
      fenced = EInList (EFieldAccess (col g0 ColLifecycle) (spell (Fixed ArmTagCol)))
                       (tagLit TagApplyingFenced ::: [tagLit TagMigratingCrossing])
      reason = ECase ((fenced, reasonLit Migrating)
                       ::: [ (ECol accepted (spell (FenceColumn 0)), reasonLit Behind)
                           , (ECol generated (spell (FenceColumn 0)), reasonLit Migrated) ])
                     (reasonLit NotInstalled) in
  MkInternalFn DiagnoseFn [param 0 bytea] (ResultType text) Refl
    (Answer (selectWhere (SelectExpr reason DerivedLabel ::: [])
               [ from r TableInstallation g0
               , FromSubquery NonLateral (held r TableAcceptedContract (var 0)) accepted
               , FromSubquery NonLateral (held r TableGeneration (var 0)) generated ] NoWhere)) CalledByLogins

||| `handshake()`: the installation's recorded advice mode, the one handshake fact that needs the internals row. Every
||| other fact describes the calling session and is read where Program.handshakeStmt runs, never inside this definer.
export
handshake : RootName -> InternalFn
handshake r =
  let recorded = spell (HandshakeColumn HandshakeRecorded) in
  MkInternalFn HandshakeFn [] (ResultTable (MkNonEmpty (MkCompositeField recorded text) [])) Refl
    (Answer (selectWhere (SelectExpr (col g0 ColAdviceMode) (Labelled recorded) ::: []) [from r TableInstallation g0] NoWhere)) CalledByLogins

||| `transition(p_0 from, p_1 to)`: moves the installation's lifecycle along one of the three crossing edges
||| (`ready -> ready`, `ready -> migrating_crossing`, `migrating_crossing -> ready`), or raises GZ002 (`TransitionRefused`).
export
transition : RootName -> InternalFn
transition r =
  let curTag = EFieldAccess (col g0 ColLifecycle) (spell (Fixed ArmTagCol))
      legal = EBinOp OpOr
                (EBinOp OpAnd (EBinOp OpEq (var 0) (tagLit TagReady))
                              (EInList (var 1) (tagLit TagReady ::: [tagLit TagMigratingCrossing])))
                (EBinOp OpAnd (EBinOp OpEq (var 0) (tagLit TagMigratingCrossing))
                              (EBinOp OpEq (var 1) (tagLit TagReady))) in
  MkInternalFn TransitionFn [param 0 text, param 1 text] (ResultType bool) Refl
    (Refuses TransitionRefused (Moved
      (MkUpdateStmt [] (tableRef r TableInstallation) g0
        (MkSetAssign (colOf ColLifecycle) (emptyLifecycleExpr r (var 1)) ::: []) []
        (dmlHolds (EBinOp OpAnd (EBinOp OpEq curTag (var 0)) legal))
        NoReturning))) CalledByMigrate

int8 : SqlType
int8 = TyBuiltin TInt8

||| `advance_staging(p_0 ordinal, p_1 folder, p_2 digest, p_3 step)`: CAS helper advancing Stage 2 (`staging_arm`) with
||| explicit `pending_no_tx` claim/effect/clear-and-append (`p_3 IN ('commit_tx', 'claim_no_tx', 'complete_no_tx')`),
||| raising GZ002 (`TransitionRefused`) on any mismatch.
export
advanceStaging : RootName -> InternalFn
advanceStaging r =
  let d32 = TyNamed (digest32Domain r)
      d32Arr = TyArray d32
      nfc = TyNamed (nfcIdentDomain r)
      stTy = TyNamed (stagingArmType r)
      apTy = TyNamed (applyingArmType r)
      lc = col g0 ColLifecycle
      curTag = EFieldAccess lc (spell (Fixed ArmTagCol))
      st1 = ESumArm lc (spell (Fixed ArmStagingCol))
      stOrd = EFieldAccess st1 (colOf ColOrdinal)
      stFolder = EFieldAccess st1 (colOf ColFolder)
      stDigs = EFieldAccess st1 (spell (Fixed ArmSegmentDigestsCol))
      stPend = EFieldAccess st1 (spell (Fixed ArmPendingNoTxCol))
      sameStaging = EBinOp OpAnd (EBinOp OpEq curTag (tagLit TagStaging))
                      (EBinOp OpAnd (EBinOp OpEq stOrd (var 0)) (EBinOp OpEq stFolder (var 1)))
      noPend = EBinOp OpEq stPend (EArray d32 [])
      canAdvance = EBinOp OpOr (EBinOp OpEq curTag (tagLit TagReady)) (EBinOp OpAnd sameStaging noPend)
      pendMatch = EBinOp OpEq (ECast stPend (TyArray bytea)) (EArray bytea [var 2])
      guard = EBinOp OpOr
                (EBinOp OpAnd (EInList (var 3) (lit "commit_tx" ::: [lit "claim_no_tx"])) canAdvance)
                (EBinOp OpAnd (EBinOp OpEq (var 3) (lit "complete_no_tx")) (EBinOp OpAnd sameStaging pendMatch))
      d2Elem = EArray d32 [ECast (var 2) d32]
      nextDigs = ECaseSimple (var 3)
                   ( (lit "commit_tx",
                       ECaseSimple curTag ((tagLit TagReady, d2Elem) ::: []) (EBinOp OpConcat stDigs d2Elem))
                   ::: [ (lit "claim_no_tx",
                           ECaseSimple curTag ((tagLit TagReady, EArray d32 []) ::: []) stDigs) ] )
                   (EBinOp OpConcat stDigs d2Elem)
      nextPend = ECaseSimple (var 3) ((lit "claim_no_tx", d2Elem) ::: []) (EArray d32 [])
      armRow = ECast (ERow (var 0 ::: [ECast (var 1) nfc, nextDigs, nextPend])) stTy
      nextCell = ECast (ERow (ECast (tagLit TagStaging) (TyNamed (lifecycleTagDomain r))
                              ::: [EArray stTy [armRow], EArray apTy []]))
                       (TyNamed (installationLifecycleDomain r)) in
  MkInternalFn AdvanceStagingFn [param 0 int8, param 1 text, param 2 bytea, param 3 text] (ResultType bool) Refl
    (Refuses TransitionRefused (Moved
      (MkUpdateStmt [] (tableRef r TableInstallation) g0
        (MkSetAssign (colOf ColLifecycle) nextCell ::: []) [] (dmlHolds guard) NoReturning))) CalledByMigrate

||| `enter_applying(p_0 target_tag, p_1 ordinal, p_2 folder, p_3 retirement_set, p_4 revoked_logins, p_5 first_digest,
||| p_6 pending_no_tx, p_7 first_is_stage2)`: CAS helper entering `applying_serving` or `applying_fenced` from `ready`,
||| `staging` (preserving `stage2_count` and Stage 2 digests, requiring empty `pending_no_tx`), or `migrating_crossing`
||| (into `applying_fenced` only), raising GZ002 (`TransitionRefused`) on any mismatch.
export
enterApplying : RootName -> InternalFn
enterApplying r =
  let d32 = TyNamed (digest32Domain r)
      d32Arr = TyArray d32
      nfcArr = TyArray (TyNamed (nfcIdentDomain r))
      stTy = TyNamed (stagingArmType r)
      apTy = TyNamed (applyingArmType r)
      lc = col g0 ColLifecycle
      curTag = EFieldAccess lc (spell (Fixed ArmTagCol))
      st1 = ESumArm lc (spell (Fixed ArmStagingCol))
      stOrd = EFieldAccess st1 (colOf ColOrdinal)
      stFolder = EFieldAccess st1 (colOf ColFolder)
      stDigs = EFieldAccess st1 (spell (Fixed ArmSegmentDigestsCol))
      stPend = EFieldAccess st1 (spell (Fixed ArmPendingNoTxCol))
      card = \e => EFnCall (Catalog FnCardinality) [e]
      fromReady = EBinOp OpAnd (EBinOp OpEq curTag (tagLit TagReady)) (EUnOp OpNot (var 7))
      fromStaging = EBinOp OpAnd (EBinOp OpEq curTag (tagLit TagStaging))
                      (EBinOp OpAnd (EUnOp OpNot (var 7))
                        (EBinOp OpAnd (EBinOp OpEq stOrd (var 1))
                          (EBinOp OpAnd (EBinOp OpEq stFolder (var 2))
                                        (EBinOp OpEq stPend (EArray d32 [])))))
      fromCrossing = EBinOp OpAnd (EBinOp OpEq curTag (tagLit TagMigratingCrossing))
                       (EBinOp OpAnd (EBinOp OpEq (var 0) (tagLit TagApplyingFenced))
                                     (EBinOp OpOr (EUnOp OpNot (var 7)) (EBinOp OpEq (card (var 5)) (ELit (LitInt 1)))))
      argsOk = EBinOp OpAnd (EInList (var 0) (tagLit TagApplyingServing ::: [tagLit TagApplyingFenced]))
                 (EBinOp OpAnd (EBinOp OpLte (card (var 5)) (ELit (LitInt 1)))
                   (EBinOp OpAnd (EBinOp OpLte (card (var 6)) (ELit (LitInt 1)))
                                 (EUnOp OpNot (EBinOp OpAnd (EBinOp OpGt (card (var 5)) (ELit (LitInt 0)))
                                                            (EBinOp OpGt (card (var 6)) (ELit (LitInt 0)))))))
      guard = EBinOp OpAnd argsOk (EBinOp OpOr fromReady (EBinOp OpOr fromStaging fromCrossing))
      nextS2 = ECaseSimple curTag
                 ( (tagLit TagStaging, card stDigs)
                 ::: [ (tagLit TagMigratingCrossing,
                         ECase ((var 7, card (var 5)) ::: []) (ELit (LitInt 0))) ] )
                 (ELit (LitInt 0))
      nextDigs = ECaseSimple curTag
                   ((tagLit TagStaging, EBinOp OpConcat stDigs (ECast (var 5) d32Arr)) ::: [])
                   (ECast (var 5) d32Arr)
      armRow = ECast (ERow (var 1 ::: [ ECast (var 2) (TyNamed (nfcIdentDomain r))
                                      , nextS2
                                      , ECast (var 3) d32Arr
                                      , ECast (var 4) nfcArr
                                      , nextDigs
                                      , ECast (var 6) d32Arr ])) apTy
      nextCell = ECast (ERow (ECast (var 0) (TyNamed (lifecycleTagDomain r))
                              ::: [EArray stTy [], EArray apTy [armRow]]))
                       (TyNamed (installationLifecycleDomain r)) in
  MkInternalFn EnterApplyingFn
    [ param 0 text, param 1 int8, param 2 text, param 3 (TyArray bytea), param 4 (TyArray text)
    , param 5 (TyArray bytea), param 6 (TyArray bytea), param 7 bool ]
    (ResultType bool) Refl
    (Refuses TransitionRefused (Moved
      (MkUpdateStmt [] (tableRef r TableInstallation) g0
        (MkSetAssign (colOf ColLifecycle) nextCell ::: []) [] (dmlHolds guard) NoReturning))) CalledByMigrate

||| `advance_applying(p_0 ordinal, p_1 folder, p_2 digest, p_3 step, p_4 is_stage2)`: CAS helper advancing `applying_arm`
||| (`commit_tx`, `claim_no_tx`, `complete_no_tx`), keeping `stage2_count` fixed for Stage 4 (`p_4 = false`) and
||| incrementing it only for fenced Stage 2 commits/completions entered from `migrating_crossing`, raising GZ002 on mismatch.
export
advanceApplying : RootName -> InternalFn
advanceApplying r =
  let d32 = TyNamed (digest32Domain r)
      stTy = TyNamed (stagingArmType r)
      apTy = TyNamed (applyingArmType r)
      lc = col g0 ColLifecycle
      curTag = EFieldAccess lc (spell (Fixed ArmTagCol))
      ap1 = ESumArm lc (spell (Fixed ArmApplyingCol))
      apOrd = EFieldAccess ap1 (colOf ColOrdinal)
      apFolder = EFieldAccess ap1 (colOf ColFolder)
      apS2 = EFieldAccess ap1 (spell (Fixed ArmStage2CountCol))
      apRet = EFieldAccess ap1 (spell (Fixed ArmRetirementSetCol))
      apRev = EFieldAccess ap1 (spell (Fixed ArmRevokedLoginsCol))
      apDigs = EFieldAccess ap1 (spell (Fixed ArmSegmentDigestsCol))
      apPend = EFieldAccess ap1 (spell (Fixed ArmPendingNoTxCol))
      card = \e => EFnCall (Catalog FnCardinality) [e]
      stage2Ok = EBinOp OpOr (EUnOp OpNot (var 4))
                   (EBinOp OpAnd (EBinOp OpEq curTag (tagLit TagApplyingFenced))
                                 (EBinOp OpEq apS2 (card apDigs)))
      stepOk = EBinOp OpOr
                 (EBinOp OpAnd (EInList (var 3) (lit "commit_tx" ::: [lit "claim_no_tx"]))
                               (EBinOp OpEq apPend (EArray d32 [])))
                 (EBinOp OpAnd (EBinOp OpEq (var 3) (lit "complete_no_tx"))
                               (EBinOp OpEq (ECast apPend (TyArray bytea)) (EArray bytea [var 2])))
      guard = EBinOp OpAnd (EInList curTag (tagLit TagApplyingServing ::: [tagLit TagApplyingFenced]))
                (EBinOp OpAnd (EBinOp OpEq apOrd (var 0))
                  (EBinOp OpAnd (EBinOp OpEq apFolder (var 1))
                    (EBinOp OpAnd stage2Ok stepOk)))
      d2Elem = EArray d32 [ECast (var 2) d32]
      nextS2 = EBinOp OpAdd apS2
                 (ECase ((EBinOp OpAnd (var 4) (EBinOp OpNeq (var 3) (lit "claim_no_tx")), ELit (LitInt 1)) ::: [])
                        (ELit (LitInt 0)))
      nextDigs = ECaseSimple (var 3) ((lit "claim_no_tx", apDigs) ::: []) (EBinOp OpConcat apDigs d2Elem)
      nextPend = ECaseSimple (var 3) ((lit "claim_no_tx", d2Elem) ::: []) (EArray d32 [])
      armRow = ECast (ERow (apOrd ::: [apFolder, nextS2, apRet, apRev, nextDigs, nextPend])) apTy
      nextCell = ECast (ERow (curTag ::: [EArray stTy [], EArray apTy [armRow]]))
                       (TyNamed (installationLifecycleDomain r)) in
  MkInternalFn AdvanceApplyingFn [param 0 int8, param 1 text, param 2 bytea, param 3 text, param 4 bool] (ResultType bool) Refl
    (Refuses TransitionRefused (Moved
      (MkUpdateStmt [] (tableRef r TableInstallation) g0
        (MkSetAssign (colOf ColLifecycle) nextCell ::: []) [] (dmlHolds guard) NoReturning))) CalledByMigrate

||| `finish_applying(p_0 ordinal, p_1 folder)`: CAS helper finishing a staged or applying folder back to `ready`,
||| requiring matching ordinal/folder and empty `pending_no_tx`, raising GZ002 (`TransitionRefused`) otherwise.
export
finishApplying : RootName -> InternalFn
finishApplying r =
  let d32 = TyNamed (digest32Domain r)
      lc = col g0 ColLifecycle
      curTag = EFieldAccess lc (spell (Fixed ArmTagCol))
      st1 = ESumArm lc (spell (Fixed ArmStagingCol))
      ap1 = ESumArm lc (spell (Fixed ArmApplyingCol))
      fromStaging = EBinOp OpAnd (EBinOp OpEq curTag (tagLit TagStaging))
                      (EBinOp OpAnd (EBinOp OpEq (EFieldAccess st1 (colOf ColOrdinal)) (var 0))
                        (EBinOp OpAnd (EBinOp OpEq (EFieldAccess st1 (colOf ColFolder)) (var 1))
                                      (EBinOp OpEq (EFieldAccess st1 (spell (Fixed ArmPendingNoTxCol))) (EArray d32 []))))
      fromApplying = EBinOp OpAnd (EInList curTag (tagLit TagApplyingServing ::: [tagLit TagApplyingFenced]))
                       (EBinOp OpAnd (EBinOp OpEq (EFieldAccess ap1 (colOf ColOrdinal)) (var 0))
                         (EBinOp OpAnd (EBinOp OpEq (EFieldAccess ap1 (colOf ColFolder)) (var 1))
                                       (EBinOp OpEq (EFieldAccess ap1 (spell (Fixed ArmPendingNoTxCol))) (EArray d32 [])))) in
  MkInternalFn FinishApplyingFn [param 0 int8, param 1 text] (ResultType bool) Refl
    (Refuses TransitionRefused (Moved
      (MkUpdateStmt [] (tableRef r TableInstallation) g0
        (MkSetAssign (colOf ColLifecycle) (readyLifecycleExpr r) ::: []) []
        (dmlHolds (EBinOp OpOr fromStaging fromApplying))
        NoReturning))) CalledByMigrate

||| `cache_probe_bump()`: the cache probe's counter moved by one, its new value answered (one UPDATE ... RETURNING). The
||| login reads the counter itself (Program.cacheProbeReadStmt), so a binding answering one value on both sides of a
||| bump caches reads.
export
cacheProbeBump : RootName -> InternalFn
cacheProbeBump r =
  MkInternalFn CacheProbeBumpFn [] (ResultType (TyBuiltin TInt8)) Refl
    (Writes (BodyUpdate (MkUpdateStmt [] (tableRef r TableCacheProbe) g0
      (MkSetAssign (colOf ColCount) (EBinOp OpAdd (col g0 ColCount) (ELit (LitInt 1))) ::: []) [] DmlNoWhere
      (ReturningItems DefaultReturningAliases (SelectExpr (col g0 ColCount) (Labelled (colOf ColCount)) ::: []))))) CalledByLogins

||| `record_plan_verdict(p_0 mode, p_1 statement, p_2 verdict, p_3 notes)`: the verifier's verdict on one statement
||| under one advice mode, replacing the one it stands over (one upsert, answering true).
export
recordPlanVerdict : RootName -> InternalFn
recordPlanVerdict r =
  let replaced : InternalColumn -> SetAssign 0
      replaced c = MkSetAssign (colOf c) (EExcluded (colOf c)) in
  MkInternalFn RecordPlanVerdictFn [param 0 text, param 1 text, param 2 text, param 3 (TyArray text)] (ResultType bool) Refl
    (Writes (BodyInsert (MkInsertStmt [] (tableRef r TablePlanVerdict) g0 (map colOf (ColMode ::: [ColStatement, ColVerdict, ColNotes]))
      (InsertValues ((var 0 ::: [var 1, var 2, var 3]) ::: []))
      (ConflictUpdate (ConflictCols (map colOf (ColMode ::: [ColStatement]))) (replaced ColVerdict ::: [replaced ColNotes]) NoWhere)
      (ReturningRows (trueItem ::: []))))) CalledByLogins

||| Every internals function: the six a login calls itself, and the five `grizzle migrate` alone calls.
export
internalFunctions : RootName -> List InternalFn
internalFunctions r =
  [ fence r, leaseBinding r, diagnose r, handshake r, cacheProbeBump r, recordPlanVerdict r
  , transition r, advanceStaging r, enterApplying r, advanceApplying r, finishApplying r ]

||| An internals function's object: one the logins call is SECURITY DEFINER owned by the internals role, EXECUTE to every
||| login; the ones `grizzle migrate` alone calls are SECURITY INVOKER, run with the migrating role's rights.
export
functionObject : RootName -> RoleRef InternalsRole -> List (RoleRef LoginRole) -> AdviceMode -> InternalFn -> FunctionObj
functionObject r owner logins advice f = case f.calledBy of
  CalledByLogins => mintInternal (spellIn (InternalsSchema r) (Fixed f.fn)) f.params f.result f.fits owner f.body logins advice
  CalledByMigrate => mintMigrateInternal (spellIn (InternalsSchema r) (Fixed f.fn)) f.params f.result f.fits f.body

-- The internals role's privileges on the tables its functions read and write.
internalsGrants : RootName -> RoleRef InternalsRole -> List (DbObject ev)
internalsGrants r owner =
  let sel : InternalTable -> List InternalColumn -> List (DbObject ev)
      sel t cs = map (\c => DbGrant InternalsRole (GrantSelect (tableOf r t) (colOf c) owner)) cs
      ins : InternalTable -> List InternalColumn -> List (DbObject ev)
      ins t cs = map (\c => DbGrant InternalsRole (GrantInsert InternalsWrites (tableOf r t) (colOf c) owner)) cs
      upd : InternalTable -> List InternalColumn -> List (DbObject ev)
      upd t cs = map (\c => DbGrant InternalsRole (GrantUpdate InternalsWrites (tableOf r t) (colOf c) owner)) cs in
  sel TableInstallation [ColAdviceMode, ColLifecycle, ColInternalsVersion] ++ sel TableAcceptedContract [ColContract]
  ++ sel TableContractMember [ColContract, ColLogin, ColMember] ++ sel TableGeneration [ColContract] ++ sel TableBindingLease [ColDeployment, ColLogin, ColMember]
  ++ ins TableBindingLease [ColDeployment, ColLogin, ColMember]
  ++ sel TableCacheProbe [ColCount] ++ upd TableCacheProbe [ColCount]
  ++ sel TablePlanVerdict [ColMode, ColStatement, ColVerdict, ColNotes] ++ ins TablePlanVerdict [ColMode, ColStatement, ColVerdict, ColNotes]
  ++ upd TablePlanVerdict [ColVerdict, ColNotes]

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
      callGate = MkViewObj (callGateName r) CallGateView Barriered GateOwns
        (selectWhere (trueItem ::: []) [from r TableAcceptedContract g0] (WhereExpr (Holds (ELit (LitBool False)) ::: []))) absurd in
  [DbSchema schema, DbRole roleObj, DbGrant InternalsRole (GrantUsage schema owner)]
    ++ internalLifecycleTypeObjects r
    ++ map DbTable (internalTables r) ++ map DbForeignKey (internalForeignKeys r)
    ++ internalsGrants r owner
    ++ map (DbFunction . functionObject r owner logins advice) (internalFunctions r)
    ++ [DbView callGate]
    ++ concatMap (\l => [DbGrant LoginRole (GrantUsage schema l), DbGrant LoginRole (GrantSelect (tableOf r TableCacheProbe) (colOf ColCount) l), DbGrant LoginRole (GrantLockShare (callGateName r) l)]) logins

||| Compiler-printed two-transaction v1 -> v2 internals format migration statements for `root`: TX 1 runs
||| `ddlBeforeUpdate`, `updateRow`, `ddlAfterUpdate`, `functionsOff`/`functionsOn`, and `invokerFunctions` (zero table
||| rewrite — `installation` and `generation` keep their `relfilenode`s — and `CREATE OR REPLACE FUNCTION` preserves
||| OIDs and ACLs while keeping `installation.state` alive for any in-flight pre-cutover frames); after the lock-free
||| pre-cutover `virtualxid` drain barrier, TX 2 runs `ddlPhase2` (`DROP COLUMN state`).
public export
record FormatUpgradeSql where
  constructor MkFormatUpgradeSql
  ddlBeforeUpdate  : List String
  updateRow        : List String
  ddlAfterUpdate   : List String
  ddlPhase2        : List String
  functionsOff     : List String
  functionsOn      : List String
  invokerFunctions : List String

export
formatUpgradeSql : RootName -> FormatUpgradeSql
formatUpgradeSql r =
  let owner = the (RoleRef InternalsRole) (roleRef (MkRoleObj (spell (InternalsRole r)) InternalsRole ()))
      instTbl = tableOf r TableInstallation
      genTbl = tableOf r TableGeneration
      ddlsOf : DbObject NoBodies -> List String
      ddlsOf o = map render (neToList (ddlSql o))
      before =
        ddlsOf (DbDomain (digest32DomainObj r))
          ++ ddlsOf (DbDomain (nfcIdentDomainObj r))
          ++ ddlsOf (DbDomain (lifecycleTagDomainObj r))
          ++ ddlsOf (DbComposite (stagingArmObj r))
          ++ ddlsOf (DbComposite (applyingArmObj r))
          ++ ddlsOf (DbComposite (lifecycleCellObj r))
          ++ [ render (domainBareSql (installationLifecycleDomainObj r)) ]
          ++ ddlsOf (DbTable (formatHistoryTableObj r))
          ++ [ render (alterTableAddColumnNullableSql instTbl (colOf ColLifecycle) (TyNamed (installationLifecycleDomain r)))
             , render (alterTableAddColumnNullableSql instTbl (colOf ColInternalsVersion) (TyBuiltin TInt4)) ]
      upd =
        [ printBody (formatHistoryInsertBody r)
        , printBody (formatUpgradeUpdateRowBody r) ]
      after =
        [ render (alterDomainSetNotNullSql (installationLifecycleDomain r))
        , render (alterDomainAddCheckSql (installationLifecycleDomain r) (installationLifecycleCheck r))
        , render (alterTableAddNotNullSql instTbl (spell (InternalConstraint TableInstallation (InternalNotNull ColLifecycle))) (colOf ColLifecycle))
        , render (alterTableAddNotNullSql instTbl (spell (InternalConstraint TableInstallation (InternalNotNull ColInternalsVersion))) (colOf ColInternalsVersion))
        , render (alterTableAddConstraintSql instTbl installationVersionCheck)
        , render (alterTableRenameColumnSql genTbl (colOf ColOrdinal) (colOf ColGenerationOrdinal))
        , render (alterTableRenameConstraintSql genTbl (spell (InternalConstraint TableGeneration (InternalNotNull ColOrdinal))) (spell (InternalConstraint TableGeneration (InternalNotNull ColGenerationOrdinal))))
        , render (alterTableRenameConstraintSql genTbl (spell (InternalConstraint TableGeneration (InternalCheck ColOrdinal))) (spell (InternalConstraint TableGeneration (InternalCheck ColGenerationOrdinal)))) ]
          ++ ddlsOf (DbGrant InternalsRole (GrantSelect instTbl (colOf ColLifecycle) owner))
          ++ ddlsOf (DbGrant InternalsRole (GrantSelect instTbl (colOf ColInternalsVersion) owner))
      phase2 =
        [ render (alterTableDropColumnSql instTbl (colOf ColState)) ]
      replaceDefiner : AdviceMode -> List String
      replaceDefiner adv =
        concatMap (\f => map render (neToList (replaceFunctionBodyOnlySql (functionObject r owner [] adv f))))
                  [fence r, leaseBinding r, diagnose r]
      invokers =
        map render (neToList (replaceFunctionBodyOnlySql (functionObject r owner [] AdviceOff (transition r))))
          ++ concatMap (\f => map render (neToList (functionSql CreateNew (functionObject r owner [] AdviceOff f))))
                       [advanceStaging r, enterApplying r, advanceApplying r, finishApplying r] in
  MkFormatUpgradeSql before upd after phase2 (replaceDefiner AdviceOff) (replaceDefiner AdviceOn) invokers

||| Projects a committed v5 snapshot's v1 internals object list to its exact post-v1->v2-format-migration v2 object
||| list (leaving already-v2 snapshots and every user object untouched). Because `grizzle migrate` applies all pending
||| v1-drafted folders before running the two-transaction v1 -> v2 format migration, `grizzle check` and
||| `grizzle migrate new` diff against the post-format-migration v2 internals state rather than attempting to alter
||| `<internals>.installation` or `generation` inside a user folder.
public export
upgradeInternalsV1ToV2 : RootName -> AdviceMode -> List StoredObject -> List StoredObject
upgradeInternalsV1ToV2 r advice olds =
  let instKey = typeRelKey (tableOf r TableInstallation)
      genKey = typeRelKey (tableOf r TableGeneration)
      fhKey = typeRelKey (tableOf r TableFormatHistory)
      fenceKey = fnKey (spellIn (InternalsSchema r) (Fixed FenceFn))
      isV1Inst : StoredObject -> Bool
      isV1Inst (MkStoredObject k KTable _ _ _ (TableParts _ cols _ _ _) _ _ _) =
        k == instKey && any (\c => catalogText c.name == "state") (neToList cols)
      isV1Inst _ = False
      hasFormatHistory = any (\o => o.key == fhKey) olds in
  if not (any isV1Inst olds) || hasFormatHistory
    then olds
    else
      let loginCallers : List (RoleRef LoginRole)
          loginCallers = concatMap (\o => case o of
            MkStoredObject k KFunction _ _ _ (FunctionParts _ callers) _ _ _ =>
              if k == fenceKey
                then concatMap (\cn => case parse RoleSpace (catalogText cn) of
                       Found obj@(LoginRole _ _) => [roleRef (MkRoleObj (spell obj) LoginRole (MkConnLimit 1 Refl Refl))]
                       _ => []) callers
                else []
            _ => []) olds
          owner = the (RoleRef InternalsRole) (roleRef (MkRoleObj (spell (InternalsRole r)) InternalsRole ()))
          ownerCat = catalogName (roleIdent owner)
          instQualCat = catalogQual (tableOf r TableInstallation)
          v1StateGrantKey : ObjKey
          v1StateGrantKey = GrantObjKey (ColumnKey ownerCat PrivSelect instQualCat (catalogName (colOf ColState)))
          v1ReplacedKeys : List ObjKey
          v1ReplacedKeys =
            [ instKey, genKey, v1StateGrantKey
            , fnKey (spellIn (InternalsSchema r) (Fixed FenceFn))
            , fnKey (spellIn (InternalsSchema r) (Fixed LeaseBindingFn))
            , fnKey (spellIn (InternalsSchema r) (Fixed DiagnoseFn))
            , fnKey (spellIn (InternalsSchema r) (Fixed TransitionFn)) ]
          v2TableSet : List TableObj
          v2TableSet = filter (\t => t.name == tableOf r TableInstallation
                                     || t.name == tableOf r TableGeneration
                                     || t.name == tableOf r TableFormatHistory) (internalTables r)
          v2ReplacementDb : List (DbObject NoBodies)
          v2ReplacementDb =
            internalLifecycleTypeObjects r
              ++ map DbTable v2TableSet
              ++ [ DbGrant InternalsRole (GrantSelect (tableOf r TableInstallation) (colOf ColLifecycle) owner)
                 , DbGrant InternalsRole (GrantSelect (tableOf r TableInstallation) (colOf ColInternalsVersion) owner) ]
              ++ map (DbFunction . functionObject r owner loginCallers advice)
                     [ fence r, leaseBinding r, diagnose r, transition r
                     , advanceStaging r, enterApplying r, advanceApplying r, finishApplying r ]
          v2Stored = map (storedOf {ev = NoBodies}) v2ReplacementDb
          kept = filter (\o => not (elem o.key v1ReplacedKeys)) olds in
      sortBy (\a, b => compare a.key b.key) (kept ++ v2Stored)
