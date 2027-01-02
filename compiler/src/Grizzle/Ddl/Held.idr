||| Compile-time verification that every emitted SQL statement, installed function body, and barrier view executes
||| strictly within its executing role's granted DDL privileges (`heldBy`).
|||
||| Because privileges are derived from the proved logical IR strictly before physical planning and SQL projection run
||| (never from the emitted SQL AST), `heldBy` is an independent check over the final lowered SQL AST and DDL objects:
||| any bug in physical planning, fence narrowing, DML projection, or grant emission that causes an emitted statement,
||| PL/pgSQL write/apply function, SECURITY DEFINER helper/judge/maintenance/reader function, or barrier view to name a
||| table, column, row lock, COPY column, or schema outside its executing role's DDL grants fails compilation with
||| `Ice.NamedBeyondGrants` rather than failing at run time with PostgreSQL 42501.
|||
||| Complexity: indexing `objects` into balanced `TotalMap`s takes `O(|objects| log |grants|)`; extracting all uses and
||| table/column/lock/usage requirements takes `O(|AST nodes|)` via difference lists; checking every requirement takes
||| `O(|AST refs| log |grants|)`.
module Grizzle.Ddl.Held

import Data.List
import Data.List1
import Data.Vect
import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.Types
import Grizzle.Name
import Grizzle.Ice
import Grizzle.Refusal
import Grizzle.Sql.Ast
import Grizzle.Sql.Scope
import Grizzle.Sql.PlPgSql
import Grizzle.Sql.Rank
import Grizzle.Program
import Grizzle.Ddl.Role
import Grizzle.Ddl.Function
import Grizzle.Ddl.Object

%default total

------------------------------------------------------------------------------------------------------------------------
-- Public inputs

||| One prepared statement emitted for a program, paired with the executing role (`ReadRole`) that runs it.
public export
record RoleStmt (0 ev : Evidence) where
  constructor MkRoleStmt
  role : SqlIdent
  program : DeclPath
  stmt : Stmt ev

||| One COPY FROM STDIN emitted for a load program, paired with the executing role (`ReadRole`) that runs it.
public export
record RoleCopy where
  constructor MkRoleCopy
  role : SqlIdent
  program : DeclPath
  copy : StagingTableCopy

------------------------------------------------------------------------------------------------------------------------
-- Indexed DDL grants per role (O(|objects| log |grants|) build, O(log |grants|) lookup)

record RoleGrants where
  constructor MkRoleGrants
  usage : TotalMap SqlIdent ()
  selectCols : TotalMap (QualIdent, SqlIdent) ()
  selectAny : TotalMap QualIdent ()
  selectAll : TotalMap QualIdent ()
  insertCols : TotalMap (QualIdent, SqlIdent) ()
  updateCols : TotalMap (QualIdent, SqlIdent) ()
  updateAny : TotalMap QualIdent ()
  deleteTables : TotalMap QualIdent ()

emptyGrants : RoleGrants
emptyGrants = MkRoleGrants emptyMap emptyMap emptyMap emptyMap emptyMap emptyMap emptyMap emptyMap

record HeldIndex where
  constructor MkHeldIndex
  byRole : TotalMap SqlIdent RoleGrants
  tableCols : TotalMap QualIdent (List SqlIdent)

emptyIndex : HeldIndex
emptyIndex = MkHeldIndex emptyMap emptyMap

updateRole : SqlIdent -> (RoleGrants -> RoleGrants) -> HeldIndex -> HeldIndex
updateRole r f ix =
  let cur = case lookupMap r ix.byRole of
              Found g => g
              Missing => emptyGrants in
  { byRole := insertMap r (f cur) ix.byRole } ix

addGrant : GrantObj k -> HeldIndex -> HeldIndex
addGrant (GrantUsage sch r) =
  updateRole (roleIdent r) (\g => { usage := insertMap sch () g.usage } g)
addGrant (GrantUsageOption sch r) =
  updateRole (roleIdent r) (\g => { usage := insertMap sch () g.usage } g)
addGrant (GrantSelect q col r) =
  updateRole (roleIdent r) (\g =>
    { selectCols := insertMap (q, col) () g.selectCols
    , selectAny := insertMap q () g.selectAny } g)
addGrant (GrantSelectOption q col r) =
  updateRole (roleIdent r) (\g =>
    { selectCols := insertMap (q, col) () g.selectCols
    , selectAny := insertMap q () g.selectAny } g)
addGrant (GrantExternalSelect q col r) =
  updateRole (roleIdent r) (\g =>
    { selectCols := insertMap (q, col) () g.selectCols
    , selectAny := insertMap q () g.selectAny } g)
addGrant (GrantReferences _ _ _) = id
addGrant (GrantLockShare q r) =
  updateRole (roleIdent r) (\g =>
    { selectAll := insertMap q () g.selectAll
    , selectAny := insertMap q () g.selectAny } g)
addGrant (GrantStagingTableInsert q col r) =
  updateRole (roleIdent r) (\g => { insertCols := insertMap (q, col) () g.insertCols } g)
addGrant (GrantInsert _ q col r) =
  updateRole (roleIdent r) (\g => { insertCols := insertMap (q, col) () g.insertCols } g)
addGrant (GrantUpdate _ q col r) =
  updateRole (roleIdent r) (\g =>
    { updateCols := insertMap (q, col) () g.updateCols
    , updateAny := insertMap q () g.updateAny } g)
addGrant (GrantDelete _ q r) =
  updateRole (roleIdent r) (\g => { deleteTables := insertMap q () g.deleteTables } g)
addGrant (GrantConnect _) = id

indexObject : HeldIndex -> DbObject ev -> HeldIndex
indexObject ix (DbTable t) =
  { tableCols := insertMap t.name (map columnName (neToList t.columns)) ix.tableCols } ix
indexObject ix (DbGrant _ g) = addGrant g ix
indexObject ix _ = ix

buildIndex : List (DbObject ev) -> HeldIndex
buildIndex = foldl indexObject emptyIndex

------------------------------------------------------------------------------------------------------------------------
-- Privilege requirements extracted from SQL ASTs (O(|AST|) single-pass difference lists)

data Req : Type where
  ReqUsage : SqlIdent -> Req
  ReqSelect : QualIdent -> SqlIdent -> Req
  ReqSelectWhole : QualIdent -> Req
  ReqSelectAny : QualIdent -> Req
  ReqInsert : QualIdent -> SqlIdent -> Req
  ReqUpdate : QualIdent -> SqlIdent -> Req
  ReqDelete : QualIdent -> Req
  ReqLock : QualIdent -> Req

-- Schemas PostgreSQL grants USAGE to PUBLIC on (built-ins and the shared extensions schema).
builtinSchema : SqlIdent -> Bool
builtinSchema s =
  let t = identText s in
  t == "pg_catalog" || t == "__grizzle__shared__extensions"

addUsage : SqlIdent -> List Req -> List Req
addUsage sch acc = if builtinSchema sch then acc else ReqUsage sch :: acc

reqsType : SqlType -> List Req -> List Req
reqsType (TyNamed q) acc = addUsage q.schema acc
reqsType (TyArray t) acc = reqsType t acc
reqsType (TyBuiltin _) acc = acc
reqsType (TyNumeric _ _) acc = acc
reqsType (TyVector _) acc = acc

reqsTypes : List SqlType -> List Req -> List Req
reqsTypes [] acc = acc
reqsTypes (t :: ts) acc = reqsType t (reqsTypes ts acc)

reqsUse : Use -> List Req -> List Req
reqsUse (ReadColumn _ (Stored ref) col) acc =
  let q = objIdent ref in
  if builtinSchema q.schema then acc else ReqUsage q.schema :: ReqSelect q col :: acc
reqsUse (ReadWhole _ (Stored ref)) acc =
  let q = objIdent ref in
  if builtinSchema q.schema then acc else ReqUsage q.schema :: ReqSelectWhole q :: acc
reqsUse _ acc = acc

reqsUses : List Use -> List Req -> List Req
reqsUses [] acc = acc
reqsUses (u :: us) acc = reqsUse u (reqsUses us acc)

reqsConflictTarget : QualIdent -> ConflictTarget -> List Req -> List Req
reqsConflictTarget q (ConflictCols (c ::: cs)) acc = foldr (\col, a => ReqSelect q col :: a) acc (c :: cs)
reqsConflictTarget _ (ConflictConstraint _) acc = acc

lockedInFrom : SqlIdent -> FromItem p -> Lookup ObjRef
lockedInFrom target (FromTable ref a) = if a == target then Found ref else Missing
lockedInFrom target (FromJoin _ l r) = case lockedInFrom target l of
  Found ref => Found ref
  Missing => lockedInFrom target r
lockedInFrom _ _ = Missing

lockedInFroms : SqlIdent -> List (FromItem p) -> Lookup ObjRef
lockedInFroms _ [] = Missing
lockedInFroms target (f :: fs) = case lockedInFrom target f of
  Found ref => Found ref
  Missing => lockedInFroms target fs

mutual
  reqsExpr : SqlExpr p n -> List Req -> List Req
  reqsExpr (ELit _) acc = acc
  reqsExpr (EParam _) acc = acc
  reqsExpr (ECol _ _) acc = acc
  reqsExpr (EUnqualCol _) acc = acc
  reqsExpr (EVar _) acc = acc
  reqsExpr EDomainValue acc = acc
  reqsExpr ESessionUser acc = acc
  reqsExpr (EExcluded _) acc = acc
  reqsExpr (EFieldAccess e _) acc = reqsExpr e acc
  reqsExpr (ESumArm e _) acc = reqsExpr e acc
  reqsExpr (EArrayFirst e) acc = reqsExpr e acc
  reqsExpr (EUnOp _ e) acc = reqsExpr e acc
  reqsExpr (EBinOp _ a b) acc = reqsExpr a (reqsExpr b acc)
  reqsExpr (ECast e ty) acc = reqsType ty (reqsExpr e acc)
  reqsExpr (EFnCall (Catalog _) as) acc = reqsExprs as acc
  reqsExpr (EFnCall (Installed ref) as) acc = addUsage (objIdent ref).schema (reqsExprs as acc)
  reqsExpr (ESetConfig _ _ v) acc = reqsExpr v acc
  reqsExpr (ECurrentSetting _) acc = acc
  reqsExpr (ECurrentSettingMissingOk _) acc = acc
  reqsExpr (EArrayLower e) acc = reqsExpr e acc
  reqsExpr (EArrayNdims e) acc = reqsExpr e acc
  reqsExpr (EArrayNoNulls _ e) acc = reqsExpr e acc
  reqsExpr EAggCountStar acc = acc
  reqsExpr (EAggNullable c) acc = reqsAgg c acc
  reqsExpr (EAggOfGroup c) acc = reqsAgg c acc
  reqsExpr (ECoalesce a b) acc = reqsExpr a (reqsExpr b acc)
  reqsExpr (ECase ((c, v) ::: ws) e) acc = reqsExpr c (reqsExpr v (reqsPairs ws (reqsExpr e acc)))
  reqsExpr (ECaseSimple x ((c, v) ::: ws) e) acc = reqsExpr x (reqsExpr c (reqsExpr v (reqsPairs ws (reqsExpr e acc))))
  reqsExpr (EArray ty es) acc = reqsType ty (reqsExprs es acc)
  reqsExpr (ERow (f ::: fs)) acc = reqsExpr f (reqsExprs fs acc)
  reqsExpr (EArraySubquery q) acc = reqsSelect q acc
  reqsExpr (EInitPlan e) acc = reqsExpr e acc
  reqsExpr (EEqAny a b) acc = reqsExpr a (reqsExpr b acc)
  reqsExpr (EInList a (b ::: bs)) acc = reqsExpr a (reqsExpr b (reqsExprs bs acc))
  reqsExpr (EBetween a b c) acc = reqsExpr a (reqsExpr b (reqsExpr c acc))
  reqsExpr (ELike a b c) acc = reqsExpr a (reqsExpr b (reqsExpr c acc))
  reqsExpr (EIsNfc e) acc = reqsExpr e acc
  reqsExpr (ERunning a ps (MkOrderItem e _ ::: os)) acc = reqsRunning a (reqsExprs ps (reqsExpr e (reqsOrders os acc)))
  reqsExpr (ERunningBefore a ps (MkOrderItem e _ ::: os)) acc = reqsRunning a (reqsExprs ps (reqsExpr e (reqsOrders os acc)))
  reqsExpr (EWindow a ps) acc = reqsPartition a (reqsExprs ps acc)

  reqsRunning : RunningAgg p -> List Req -> List Req
  reqsRunning RunCount acc = acc
  reqsRunning (RunSum e) acc = reqsExpr e acc
  reqsRunning (RunMin e) acc = reqsExpr e acc
  reqsRunning (RunMax e) acc = reqsExpr e acc
  reqsRunning (RunMaxWhere e c) acc = reqsExpr e (reqsExpr c acc)
  reqsRunning (RunRangeAgg e) acc = reqsExpr e acc
  reqsRunning (RunFirst e) acc = reqsExpr e acc

  reqsPartition : PartitionAgg p -> List Req -> List Req
  reqsPartition PartCount acc = acc
  reqsPartition (PartSum e) acc = reqsExpr e acc
  reqsPartition (PartMin e) acc = reqsExpr e acc
  reqsPartition (PartMax e) acc = reqsExpr e acc
  reqsPartition (PartBoolOr e) acc = reqsExpr e acc

  reqsExprs : List (SqlExpr p NotNull) -> List Req -> List Req
  reqsExprs [] acc = acc
  reqsExprs (e :: es) acc = reqsExpr e (reqsExprs es acc)

  reqsExprsV : Vect k (SqlExpr p NotNull) -> List Req -> List Req
  reqsExprsV [] acc = acc
  reqsExprsV (e :: es) acc = reqsExpr e (reqsExprsV es acc)

  reqsPairs : List (SqlExpr p NotNull, SqlExpr p NotNull) -> List Req -> List Req
  reqsPairs [] acc = acc
  reqsPairs ((a, b) :: rest) acc = reqsExpr a (reqsExpr b (reqsPairs rest acc))

  reqsOrders : List (OrderItem p) -> List Req -> List Req
  reqsOrders [] acc = acc
  reqsOrders (MkOrderItem e _ :: rest) acc = reqsExpr e (reqsOrders rest acc)

  reqsAgg : AggCall p -> List Req -> List Req
  reqsAgg (AggUnary _ _ a os) acc = reqsExpr a (reqsOrders os acc)
  reqsAgg (AggStringAgg a sep os) acc = reqsExpr a (reqsExpr sep (reqsOrders os acc))

  reqsConj : Conjunct p -> List Req -> List Req
  reqsConj (Holds e) acc = reqsExpr e acc
  reqsConj (ExistsIn q) acc = reqsSelect q acc
  reqsConj (NotExistsIn q) acc = reqsSelect q acc
  reqsConj (AtOrPast _ (c ::: cs) q) acc = reqsExpr c (reqsExprs cs (reqsSelect q acc))

  reqsConjs : List (Conjunct p) -> List Req -> List Req
  reqsConjs [] acc = acc
  reqsConjs (c :: cs) acc = reqsConj c (reqsConjs cs acc)

  reqsWhere : WhereClause p -> List Req -> List Req
  reqsWhere NoWhere acc = acc
  reqsWhere (WhereExpr (c ::: cs)) acc = reqsConj c (reqsConjs cs acc)

  reqsDmlWhere : DmlWhere p -> List Req -> List Req
  reqsDmlWhere DmlNoWhere acc = acc
  reqsDmlWhere (DmlWhereExpr (c ::: cs)) acc = reqsConj c (reqsConjs cs acc)

  reqsItemExpr : ItemExpr p -> List Req -> List Req
  reqsItemExpr (ItemPlain e) acc = reqsExpr e acc
  reqsItemExpr (ItemMark q) acc = reqsSelect q acc
  reqsItemExpr (ItemNot x) acc = reqsItemExpr x acc
  reqsItemExpr (ItemAnd a b) acc = reqsItemExpr a (reqsItemExpr b acc)
  reqsItemExpr (ItemOr a b) acc = reqsItemExpr a (reqsItemExpr b acc)
  reqsItemExpr (ItemCase ((c, v) ::: ws) e) acc = reqsItemExpr c (reqsItemExpr v (reqsItemWhens ws (reqsItemExpr e acc)))

  reqsItemWhens : List (ItemExpr p, ItemExpr p) -> List Req -> List Req
  reqsItemWhens [] acc = acc
  reqsItemWhens ((c, v) :: rest) acc = reqsItemExpr c (reqsItemExpr v (reqsItemWhens rest acc))

  reqsItem : SelectItem p -> List Req -> List Req
  reqsItem (SelectExpr e _) acc = reqsExpr e acc
  reqsItem (SelectTerm i _) acc = reqsItemExpr i acc
  reqsItem SelectStar acc = acc

  reqsItems : List (SelectItem p) -> List Req -> List Req
  reqsItems [] acc = acc
  reqsItems (i :: is) acc = reqsItem i (reqsItems is acc)

  reqsFrom : FromItem p -> List Req -> List Req
  reqsFrom (FromTable ref _) acc =
    let q = objIdent ref in
    if builtinSchema q.schema then acc else ReqUsage q.schema :: ReqSelectAny q :: acc
  reqsFrom (FromCte _ _) acc = acc
  reqsFrom (FromSubquery _ q _) acc = reqsSelect q acc
  reqsFrom (FromUnnest (a ::: as) _ _) acc = reqsExpr a (reqsExprs as acc)
  reqsFrom (FromSnapshotXip s _ _) acc = reqsExpr s acc
  reqsFrom (FromOwnedOutside _ _ _) acc = acc
  reqsFrom (FromLargeObjects _ _ _) acc = acc
  reqsFrom (FromInstallerRole _ _ _) acc = acc
  reqsFrom (FromUnadministered n _ _) acc = reqsExpr n acc
  reqsFrom (FromExtensionsAbsent _ _ _ _) acc = acc
  reqsFrom (FromInstalled ref as _ _) acc = addUsage (objIdent ref).schema (reqsExprs as acc)
  reqsFrom (FromRowsFrom _ as _) acc = reqsExprsV as acc
  reqsFrom (FromJoin (InnerJoin on) l r) acc = reqsFrom l (reqsFrom r (reqsExpr on acc))
  reqsFrom (FromJoin CrossJoin l r) acc = reqsFrom l (reqsFrom r acc)

  reqsFroms : List (FromItem p) -> List Req -> List Req
  reqsFroms [] acc = acc
  reqsFroms (f :: fs) acc = reqsFrom f (reqsFroms fs acc)

  reqsHaving : HavingClause p -> List Req -> List Req
  reqsHaving NoHaving acc = acc
  reqsHaving (HavingExpr e) acc = reqsExpr e acc

  reqsCore : SelectCore p -> List Req -> List Req
  reqsCore (MkSelectCore _ (i ::: is) fr wh gb hv) acc =
    reqsFroms fr (reqsItem i (reqsItems is (reqsWhere wh (reqsExprs gb (reqsHaving hv acc)))))

  reqsCores : List (SelectCore p) -> List Req -> List Req
  reqsCores [] acc = acc
  reqsCores (c :: cs) acc = reqsCore c (reqsCores cs acc)

  reqsLimit : LimitClause p -> List Req -> List Req
  reqsLimit NoLimit acc = acc
  reqsLimit (LimitExpr e) acc = reqsExpr e acc

  reqsCtes : List (Cte p) -> List Req -> List Req
  reqsCtes [] acc = acc
  reqsCtes (MkCte _ _ _ b :: cs) acc = reqsBody b (reqsCtes cs acc)
  reqsCtes (MkRecursiveCte _ _ b s :: cs) acc = reqsCore b (reqsCore s (reqsCtes cs acc))
  reqsCtes (MkLockCte _ (i ::: is) fr wh (MkOrderItem oe _ ::: os) _ locked :: cs) acc =
    let lockReq : List Req -> List Req
        lockReq a = case lockedInFroms locked fr of
          Found ref =>
            let q = objIdent ref in
            if builtinSchema q.schema then a else ReqUsage q.schema :: ReqLock q :: a
          Missing => a in
    lockReq (reqsFroms fr (reqsItem i (reqsItems is (reqsWhere wh (reqsExpr oe (reqsOrders os (reqsCtes cs acc)))))))

  reqsSelect : SelectStmt p -> List Req -> List Req
  reqsSelect (MkSelectStmt cs (BodySingle c) os l _) acc =
    reqsCtes cs (reqsCore c (reqsOrders os (reqsLimit l acc)))
  reqsSelect (MkSelectStmt cs (BodyUnion _ c (d ::: ds)) os l _) acc =
    reqsCtes cs (reqsCore c (reqsCore d (reqsCores ds (reqsOrders os (reqsLimit l acc)))))

  reqsSets : QualIdent -> List (SetAssign p) -> List Req -> List Req
  reqsSets _ [] acc = acc
  reqsSets q (MkSetAssign col e :: rest) acc = ReqUpdate q col :: reqsExpr e (reqsSets q rest acc)

  reqsReturning : ReturningClause p -> List Req -> List Req
  reqsReturning NoReturning acc = acc
  reqsReturning (ReturningItems _ (i ::: is)) acc = reqsItem i (reqsItems is acc)

  reqsRowsReturning : RowsReturning p -> List Req -> List Req
  reqsRowsReturning NoRowsReturned acc = acc
  reqsRowsReturning (ReturningRows (i ::: is)) acc = reqsItem i (reqsItems is acc)

  reqsRow : List1 (SqlExpr p NotNull) -> List Req -> List Req
  reqsRow (e ::: es) acc = reqsExpr e (reqsExprs es acc)

  reqsRows : List (List1 (SqlExpr p NotNull)) -> List Req -> List Req
  reqsRows [] acc = acc
  reqsRows (r :: rs) acc = reqsRow r (reqsRows rs acc)

  reqsConflict : QualIdent -> OnConflict p -> List Req -> List Req
  reqsConflict _ NoConflict acc = acc
  reqsConflict _ ConflictSkip acc = acc
  reqsConflict q (ConflictNothing tgt) acc = reqsConflictTarget q tgt acc
  reqsConflict q (ConflictUpdate tgt (MkSetAssign col e ::: ss) wh) acc =
    reqsConflictTarget q tgt (ReqUpdate q col :: reqsExpr e (reqsSets q ss (reqsWhere wh acc)))
  reqsConflict q (ConflictDoSelect tgt lock) acc =
    let lReq = case lock of
          DoSelectNoLock => acc
          DoSelectKeyShare => ReqLock q :: acc in
    reqsConflictTarget q tgt lReq

  reqsSource : InsertSource p -> List Req -> List Req
  reqsSource (InsertValues (r ::: rs)) acc = reqsRow r (reqsRows rs acc)
  reqsSource (InsertSelect q) acc = reqsSelect q acc

  reqsBody : SqlBody p -> List Req -> List Req
  reqsBody (BodySelect q) acc = reqsSelect q acc
  reqsBody (BodyInsert (MkInsertStmt cs table _ (c0 ::: csCols) src oc ret)) acc =
    let q = objIdent table
        insReqs = foldr (\col, a => ReqInsert q col :: a) (reqsSource src (reqsConflict q oc (reqsRowsReturning ret acc))) (c0 :: csCols) in
    addUsage q.schema (reqsCtes cs insReqs)
  reqsBody (BodyUpdate (MkUpdateStmt cs table _ (MkSetAssign col e ::: ss) fr wh ret)) acc =
    let q = objIdent table in
    addUsage q.schema (reqsCtes cs (reqsFroms fr (ReqUpdate q col :: reqsExpr e (reqsSets q ss (reqsDmlWhere wh (reqsReturning ret acc))))))
  reqsBody (BodyDelete (MkDeleteStmt cs table _ us wh ret)) acc =
    let q = objIdent table in
    addUsage q.schema (ReqDelete q :: reqsCtes cs (reqsFroms us (reqsDmlWhere wh (reqsRowsReturning ret acc))))

bodyRequirements : SqlBody p -> List Req
bodyRequirements b = reqsUses (usesOfBody b) (reqsBody b [])

exprRequirements : SqlExpr p n -> List Req
exprRequirements e = reqsUses (usesOfExpr e) (reqsExpr e [])

------------------------------------------------------------------------------------------------------------------------
-- Checking requirements against the indexed DDL grants

identDoc : SqlIdent -> Doc
identDoc s = Quote (QName (identText s))

qualDoc : QualIdent -> Doc
qualDoc q = Quote (QName (identText q.schema ++ "." ++ identText q.name))

pathDoc : DeclPath -> Doc
pathDoc p = Quote (QQual p.declName)

beyond : SqlIdent -> Doc -> Doc -> NeededPrivilege -> Outcome ()
beyond role stmtDoc relDoc need =
  Internal (MkIce InDdlHeld (NamedBeyondGrants (identDoc role) stmtDoc relDoc need))

checkReq : HeldIndex -> SqlIdent -> Doc -> RoleGrants -> Req -> Outcome ()
checkReq _ role stmtDoc g (ReqUsage sch) =
  if builtinSchema sch || memberMap sch g.usage
    then Done ()
    else beyond role stmtDoc (identDoc sch) (NeedUsage (identDoc sch))
checkReq _ role stmtDoc g (ReqSelect q col) =
  if builtinSchema q.schema || memberMap q g.selectAll || memberMap (q, col) g.selectCols
    then Done ()
    else beyond role stmtDoc (qualDoc q) (NeedSelect (identDoc col))
checkReq ix role stmtDoc g (ReqSelectWhole q) =
  if builtinSchema q.schema || memberMap q g.selectAll
    then Done ()
    else case lookupMap q ix.tableCols of
      Found cols => checkCols cols
      Missing => if memberMap q g.selectAny then Done () else beyond role stmtDoc (qualDoc q) NeedSelectWhole
  where
    checkCols : List SqlIdent -> Outcome ()
    checkCols [] = Done ()
    checkCols (c :: cs) =
      if memberMap (q, c) g.selectCols
        then checkCols cs
        else beyond role stmtDoc (qualDoc q) (NeedSelect (identDoc c))
checkReq _ role stmtDoc g (ReqSelectAny q) =
  if builtinSchema q.schema || memberMap q g.selectAll || memberMap q g.selectAny
    then Done ()
    else beyond role stmtDoc (qualDoc q) NeedSelectAny
checkReq _ role stmtDoc g (ReqInsert q col) =
  if memberMap (q, col) g.insertCols
    then Done ()
    else beyond role stmtDoc (qualDoc q) (NeedInsert (identDoc col))
checkReq _ role stmtDoc g (ReqUpdate q col) =
  if memberMap (q, col) g.updateCols
    then Done ()
    else beyond role stmtDoc (qualDoc q) (NeedUpdate (identDoc col))
checkReq _ role stmtDoc g (ReqDelete q) =
  if memberMap q g.deleteTables
    then Done ()
    else beyond role stmtDoc (qualDoc q) NeedDelete
checkReq _ role stmtDoc g (ReqLock q) =
  if memberMap q g.updateAny
    then Done ()
    else beyond role stmtDoc (qualDoc q) NeedLock

checkReqs : HeldIndex -> SqlIdent -> Doc -> List Req -> Outcome ()
checkReqs ix role stmtDoc reqs =
  let g = case lookupMap role ix.byRole of
            Found rg => rg
            Missing => emptyGrants in
  go g reqs
  where
    go : RoleGrants -> List Req -> Outcome ()
    go _ [] = Done ()
    go g (r :: rs) = andThen (checkReq ix role stmtDoc g r) (\_ => go g rs)

checkBody : HeldIndex -> SqlIdent -> Doc -> SqlBody p -> Outcome ()
checkBody ix role stmtDoc b = checkReqs ix role stmtDoc (bodyRequirements b)

checkExpr : HeldIndex -> SqlIdent -> Doc -> SqlExpr p n -> Outcome ()
checkExpr ix role stmtDoc e = checkReqs ix role stmtDoc (exprRequirements e)

------------------------------------------------------------------------------------------------------------------------
-- Checking every installed write/apply function, definer/invoker function, barrier view, prepared statement, and COPY

checkNative : HeldIndex -> SqlIdent -> Doc -> NativeRefusal ev ar -> Outcome ()
checkNative ix role stmtDoc (MkNativeRefusal _ _ _ probe _) = checkBody ix role stmtDoc (BodySelect probe)
checkNative ix role stmtDoc (JudgeNativeRefusal _ _ call) = checkExpr ix role stmtDoc call

mutual
  checkPlStmt : HeldIndex -> SqlIdent -> Doc -> PlStmt ev ar -> Outcome ()
  checkPlStmt ix role stmtDoc (PlRun b _ _) = checkBody ix role stmtDoc b
  checkPlStmt ix role stmtDoc (PlAssign _ e) = checkExpr ix role stmtDoc e
  checkPlStmt ix role stmtDoc (PlNative b _ _ (r0 ::: rs)) =
    andThen (checkBody ix role stmtDoc b) (\_ =>
    andThen (checkNative ix role stmtDoc r0) (\_ => checkNatives rs))
    where
      checkNatives : List (NativeRefusal ev ar) -> Outcome ()
      checkNatives [] = Done ()
      checkNatives (r :: more) = andThen (checkNative ix role stmtDoc r) (\_ => checkNatives more)
  checkPlStmt ix role stmtDoc (PlCheck _ (MkCheckSpec _ _ _ v _)) = checkBody ix role stmtDoc (BodySelect v)
  checkPlStmt ix role stmtDoc (PlJudgeCheck _ _ _ call) = checkExpr ix role stmtDoc call
  checkPlStmt ix role stmtDoc (PlKeyed b _ _ _ _ rs) =
    andThen (checkBody ix role stmtDoc b) (\_ => checkNatives rs)
    where
      checkNatives : List (NativeRefusal ev ar) -> Outcome ()
      checkNatives [] = Done ()
      checkNatives (r :: more) = andThen (checkNative ix role stmtDoc r) (\_ => checkNatives more)
  checkPlStmt ix role stmtDoc (PlFill (MkSplitFill q _ _ _)) = checkBody ix role stmtDoc (BodySelect q)
  checkPlStmt ix role stmtDoc (PlLoop (h ::: hs) (MkLoopExit test _) tail) =
    andThen (checkPlStmt ix role stmtDoc h) (\_ =>
    andThen (checkPlStmts ix role stmtDoc hs) (\_ =>
    andThen (checkExpr ix role stmtDoc test) (\_ => checkPlStmts ix role stmtDoc tail)))
  checkPlStmt ix role stmtDoc (PlMaintainCall call) = checkExpr ix role stmtDoc call

  checkPlStmts : HeldIndex -> SqlIdent -> Doc -> List (PlStmt ev ar) -> Outcome ()
  checkPlStmts _ _ _ [] = Done ()
  checkPlStmts ix role stmtDoc (s :: ss) =
    andThen (checkPlStmt ix role stmtDoc s) (\_ => checkPlStmts ix role stmtDoc ss)

mutual
  checkBackChild : HeldIndex -> SqlIdent -> Doc -> BackChild ev ar -> Outcome ()
  checkBackChild ix role stmtDoc (MkBackChild _ q _ _ _ kids) =
    andThen (checkBody ix role stmtDoc (BodySelect q)) (\_ => checkBackChildren ix role stmtDoc kids)

  checkBackChildren : HeldIndex -> SqlIdent -> Doc -> List (BackChild ev ar) -> Outcome ()
  checkBackChildren _ _ _ [] = Done ()
  checkBackChildren ix role stmtDoc (c :: cs) =
    andThen (checkBackChild ix role stmtDoc c) (\_ => checkBackChildren ix role stmtDoc cs)

checkBackOut : HeldIndex -> SqlIdent -> Doc -> BackOut ev ar -> Outcome ()
checkBackOut ix role stmtDoc (MkBackOut q _ _ kids) =
  andThen (checkBody ix role stmtDoc (BodySelect q)) (\_ => checkBackChildren ix role stmtDoc kids)

checkFnCheck : HeldIndex -> SqlIdent -> Doc -> FnCheck ev ar -> Outcome ()
checkFnCheck ix role stmtDoc (RunCheck _ (MkCheckSpec _ _ _ v _)) = checkBody ix role stmtDoc (BodySelect v)
checkFnCheck ix role stmtDoc (JudgeCheck _ _ _ call) = checkExpr ix role stmtDoc call

checkWriteFunction : HeldIndex -> WriteFunctionObj ev -> Outcome ()
checkWriteFunction ix wf =
  let role = writeOwner wf
      spec = writeSpec wf
      stmtDoc = qualDoc spec.name
      b = spec.body
      typeReqs = reqsTypes (map (.type) (toList spec.params) ++ map snd b.decls) [] in
  andThen (checkReqs ix role stmtDoc typeReqs) (\_ =>
  andThen (checkAll (\e => checkExpr ix role stmtDoc e) b.gates) (\_ =>
  andThen (checkAll (\(MkSplitFill q _ _ _) => checkBody ix role stmtDoc (BodySelect q)) b.before) (\_ =>
  andThen (checkAll (\lk => checkBody ix role stmtDoc (BodySelect lk.keys)) b.lock.keys) (\_ =>
  andThen (checkPlStmts ix role stmtDoc b.statements) (\_ =>
  andThen (checkAll (checkFnCheck ix role stmtDoc) b.checks) (\_ =>
  case b.result of
    ReturnsOut bs => checkAll (checkBackOut ix role stmtDoc) bs
    ReturnsTable cs q _ =>
      andThen (checkReqs ix role stmtDoc (reqsTypes (map (.type) (forget cs)) [])) (\_ =>
      checkBody ix role stmtDoc (BodySelect q))))))))
  where
    checkAll : (a -> Outcome ()) -> List a -> Outcome ()
    checkAll _ [] = Done ()
    checkAll f (x :: xs) = andThen (f x) (\_ => checkAll f xs)

checkRankSource : HeldIndex -> SqlIdent -> Doc -> RankShape -> RankFn -> Outcome ()
checkRankSource ix role stmtDoc sh fn =
  let tblCols = map (.name) (sh.scope ++ forget sh.order)
      readReqs = addUsage sh.table.schema (addUsage sh.nodes.schema (map (ReqSelect sh.table) tblCols ++ [ReqSelectAny sh.nodes])) in
  case fn of
    RankSelect _ => checkReqs ix role stmtDoc readReqs
    RankCount _ => checkReqs ix role stmtDoc readReqs
    RankInsert => checkReqs ix role stmtDoc (ReqDelete sh.nodes :: readReqs)
    RankDelete => checkReqs ix role stmtDoc (ReqDelete sh.nodes :: readReqs)
    RankApply ins del => checkReqs ix role stmtDoc (addUsage ins.schema (addUsage del.schema []))

checkFnSourceAs : HeldIndex -> SqlIdent -> Doc -> FnSource ar -> Outcome ()
checkFnSourceAs ix role stmtDoc (SqlSource b _) = checkBody ix role stmtDoc b
checkFnSourceAs ix role stmtDoc (RefusingSource _ (Fenced q)) = checkBody ix role stmtDoc (BodySelect q)
checkFnSourceAs ix role stmtDoc (RefusingSource _ (WriteFenced ins q)) =
  andThen (checkBody ix role stmtDoc (BodyInsert ins)) (\_ => checkBody ix role stmtDoc (BodySelect q))
checkFnSourceAs ix role stmtDoc (RefusingSource _ (Moved upd)) = checkBody ix role stmtDoc (BodyUpdate upd)
checkFnSourceAs _ _ _ (DeclaredBody _ _ _) = Done ()
checkFnSourceAs _ _ _ (CursorSource _ _) = Done ()
checkFnSourceAs ix role stmtDoc (MaintainSource m _) =
  andThen (goBodies (forget m.statements)) (\_ =>
  checkReqs ix role stmtDoc (foldr (\(h, _), acc => addUsage h.schema acc) [] m.hooks))
  where
    goBodies : List (SqlBody (m.own + length m.arrays), Advice, Capture) -> Outcome ()
    goBodies [] = Done ()
    goBodies ((b, _, _) :: rest) = andThen (checkBody ix role stmtDoc b) (\_ => goBodies rest)
checkFnSourceAs ix role stmtDoc (JudgeSource q _ _) = checkBody ix role stmtDoc (BodySelect q)
checkFnSourceAs ix role stmtDoc (MaintainCallSource q _) = checkBody ix role stmtDoc (BodySelect q)
checkFnSourceAs ix role stmtDoc (RankSource sh fn) = checkRankSource ix role stmtDoc sh fn
checkFnSourceAs ix role stmtDoc (PolicyReaderSource q _ _ _ _) = checkBody ix role stmtDoc (BodySelect q)

checkFunction : HeldIndex -> FunctionObj -> Outcome ()
checkFunction ix f =
  let stmtDoc = qualDoc (fnName f)
      src = fnSource f in
  case fnSecurity f of
    DefinerOwnedBy owner _ =>
      let paramReqs = reqsTypes (map (.type) (fnParams f)) [] in
      andThen (checkReqs ix owner stmtDoc paramReqs) (\_ => checkFnSourceAs ix owner stmtDoc src)
    Invoker => checkCallers stmtDoc src (fnCallers f)
  where
    checkCallers : Doc -> FnSource ar -> List SqlIdent -> Outcome ()
    checkCallers _ _ [] = Done ()
    checkCallers sd s (c :: cs) = andThen (checkFnSourceAs ix c sd s) (\_ => checkCallers sd s cs)

checkView : HeldIndex -> ViewObj -> Outcome ()
checkView ix (MkViewObj name _ _ owner query _) = case owner of
  InstallerOwns => Done ()
  GateOwns => Done ()
  PublisherOwns r _ => checkBody ix (roleIdent r) (qualDoc name) (BodySelect query)
  ImporterOwns r _ => checkBody ix (roleIdent r) (qualDoc name) (BodySelect query)
  ReaderOwns r _ => checkBody ix (roleIdent r) (qualDoc name) (BodySelect query)

checkObject : HeldIndex -> DbObject ev -> Outcome ()
checkObject ix (DbWriteFunction wf) = checkWriteFunction ix wf
checkObject ix (DbFunction f) = checkFunction ix f
checkObject ix (DbView v) = checkView ix v
checkObject _ _ = Done ()

checkObjects : HeldIndex -> List (DbObject ev) -> Outcome ()
checkObjects _ [] = Done ()
checkObjects ix (o :: os) = andThen (checkObject ix o) (\_ => checkObjects ix os)

checkRoleStmt : HeldIndex -> RoleStmt ev -> Outcome ()
checkRoleStmt ix (MkRoleStmt role prog st) =
  let stmtDoc = pathDoc prog
      paramReqs = reqsTypes (stmtParams st) []
      (_ ** body) = stmtBody st in
  andThen (checkReqs ix role stmtDoc paramReqs) (\_ => checkBody ix role stmtDoc body)

checkRoleStmts : HeldIndex -> List (RoleStmt ev) -> Outcome ()
checkRoleStmts _ [] = Done ()
checkRoleStmts ix (s :: ss) = andThen (checkRoleStmt ix s) (\_ => checkRoleStmts ix ss)

checkRoleCopy : HeldIndex -> RoleCopy -> Outcome ()
checkRoleCopy ix (MkRoleCopy role prog (MkStagingTableCopy table cols)) =
  let stmtDoc = pathDoc prog
      reqs = addUsage table.schema (map (\(c, _) => ReqInsert table c) (forget cols)) in
  checkReqs ix role stmtDoc reqs

checkRoleCopies : HeldIndex -> List RoleCopy -> Outcome ()
checkRoleCopies _ [] = Done ()
checkRoleCopies ix (c :: cs) = andThen (checkRoleCopy ix c) (\_ => checkRoleCopies ix cs)

------------------------------------------------------------------------------------------------------------------------
-- Entry point

||| Verify that every installed write/apply function, definer/invoker function, barrier view, prepared program
||| statement, and load COPY in the installation names only privileges (`SELECT`, `INSERT`, `UPDATE`, `DELETE`, row
||| lock, schema `USAGE`) held by its executing role in `objects`. Fails with `Ice.NamedBeyondGrants` on the first
||| unheld privilege.
export
heldBy : List (DbObject ev) -> List (RoleStmt ev) -> List RoleCopy -> Outcome ()
heldBy objects stmts copies =
  let ix = buildIndex objects in
  andThen (checkObjects ix objects) (\_ =>
  andThen (checkRoleStmts ix stmts) (\_ =>
  checkRoleCopies ix copies))
