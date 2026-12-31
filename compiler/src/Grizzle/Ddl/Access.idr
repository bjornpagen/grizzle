||| The installation's authority: every grant, row security enable and policy, built from the principals' typed views
||| (Access.Views: the rows) and the privileges their served programs' proofs touch (Access.Privileges: the operations and
||| attributes), so the database enforces exactly the views the access proofs are decided against, and grants nothing no
||| program uses.
module Grizzle.Ddl.Access

import Data.List
import Data.List1
import Grizzle.Base.Prelude
import Grizzle.Base.Bytes
import Grizzle.Base.Collections
import Grizzle.Types
import Grizzle.Name
import Grizzle.Encoding.Sha256
import Grizzle.Sql.Ast
import Grizzle.Sql.PlPgSql
import Grizzle.Sql.Print
import Grizzle.Logical.Sql
import Grizzle.Check.Catalogue
import Grizzle.Schema.Env
import Grizzle.Schema.Names
import Grizzle.Logical.Build
import Grizzle.Logical.Claim
import Grizzle.Refusal
import Grizzle.Ddl.Role
import Grizzle.Ddl.Function
import Grizzle.Ddl.Object
import Grizzle.Access.Views
import Grizzle.Access.Privileges
import Grizzle.Scalar.Sql
import Grizzle.Ddl.Claims
import Grizzle.Ddl.Outcomes
import Grizzle.Analysis.Catalogue as AC

%default total

-- ---------------------------------------------------------------------------------------------------------------
-- The installation's authority: grants, row security and policies, from the principals' typed views

user : String -> Outcome IdentName
user s = case identName s of
  IsIdentName u => Done u
  NotIdentName _ => Internal (MkIce InDdlAccess (Unadmitted (AdmittedName WholeInstallation)))

-- Every declared user layer schema hosting a named type (enumeration, set, refinement, refined range, or sum with
-- its tag enumeration and arm fields) reachable from a scalar type. Built-ins (pg_catalog) and extension types
-- (TyVector in __grizzle__shared__extensions) name no user schema.
tySchemasOf : (sch : CheckedSchema) -> CatalogRender (rosterOf (envOf sch)) -> Nat -> ScalarTy (rosterOf (envOf sch)) -> List SchemaName
tySchemasOf _ _ Z _ = []
tySchemasOf sch cat (S k) (TyRefinement d) =
  (cat.catSpell.slotName d).schema :: tySchemasOf sch cat k (refinementBaseTy sch (MkDecl d))
tySchemasOf _ cat (S _) (TyEnum d) = [(cat.catSpell.slotName d).schema]
tySchemasOf _ cat (S _) (TySet d) = [(cat.catSpell.slotName d).schema]
tySchemasOf sch cat (S k) (TySum d) =
  (cat.catSpell.slotName d).schema
    :: (declName (envOf sch) (sumTags sch (MkDecl d))).schema
    :: concatMap (\(_, fs) => concatMap (\(_, t) => tySchemasOf sch cat k t) fs) (neToList (sumArms (envOf sch) (MkDecl d)))
tySchemasOf sch cat (S k) (TyRange (RangeRefined d _ _)) =
  (cat.catSpell.slotName d).schema :: tySchemasOf sch cat k (refinementBaseTy sch (MkDecl d))
tySchemasOf _ _ _ _ = []

-- One PolicyReaderRole helper function (`pr__<hash>()`) and the PolicyReaderRole reach objects it requires (schema
-- USAGE, column SELECT on the roster table, and the FOR SELECT RLS policy on the roster table).
record RosterHelper where
  constructor MkRosterHelper
  helperRef : ObjRef
  helperFn : FunctionObj
  rosterTable : QualIdent
  rosterCols : List SqlIdent
  usageSchemas : List SqlIdent
  policyName : SqlIdent

nubSqlIdents : List SqlIdent -> List SqlIdent
nubSqlIdents = go emptyMap
  where
    go : TotalMap SqlIdent () -> List SqlIdent -> List SqlIdent
    go _ [] = []
    go seen (x :: xs) = if memberMap x seen then go seen xs else x :: go (insertMap x () seen) xs

-- Build one PolicyReaderRole STABLE SECURITY DEFINER helper function and its `(SELECT pr__<hash>())` InitPlan call
-- for one roster gate on one claims side and caller role.
buildRosterGate : {sch : CheckedSchema} -> (CatalogRender (rosterOf (envOf sch))) -> AdviceMode -> ClaimSide -> SqlIdent
               -> RosterGate (rosterOf (envOf sch)) -> Outcome (SqlExpr 0 NotNull, RosterHelper)
buildRosterGate cat advice side caller gate =
  let root = cat.sqlNames.root
      policyReader = roleRef (MkRoleObj (spell (Grizzle.Name.PolicyReaderRole root)) Grizzle.Ddl.Role.PolicyReaderRole ())
      tbl = catTable cat gate.roster
      alias = cat.catAlias 0
      typeFuel = S (declarationCount (envOf sch) KSum + declarationCount (envOf sch) KRefinement)
      tySc = tySchemasOf sch cat typeFuel
      claimSchemas = concatMap (\x => tySc x.ty ++ tySc (claimType x.claim) ++ tySc (claimBase x.claim)) (neToList gate.claims)
      constSchemas = concatMap (\x => tySc x.ty) gate.consts
      rosterCols = nubSqlIdents (map (catAttribute cat . (.attribute)) (neToList gate.claims)
                                 ++ map (catAttribute cat . (.attribute)) gate.consts) in
  andThen (claimCond alias (neHead gate.claims)) $ \c0 =>
  andThen (gatherAll (claimCond alias) (neTail gate.claims)) $ \cs =>
  andThen (gatherAll (constCond alias) gate.consts) $ \ks =>
  andThen (gatherAll (\sc => mapOutcome (spell . UserSchema) (case pgSchemaFor (envOf sch) sc of { Found u => Done u; Missing => user (schemaText sc) })) (claimSchemas ++ constSchemas)) $ \typeIdents =>
  andThen (user gate.roster.name.userNameText) $ \t =>
  andThen (user "policy") $ \pu =>
  andThen (user "policy_reader") $ \ou =>
    let combined = foldl (\acc, x => EBinOp OpAnd acc x) c0 (cs ++ ks)
        innerSelect = MkSelectStmt []
          (BodySingle (MkSelectCore SelectAll (SelectExpr (ELit (LitInt 1)) DerivedLabel ::: [])
            [FromTable (Named tbl) alias] (WhereExpr (Holds combined ::: [])) [] NoHaving))
          [] NoLimit NoOffset
        outerSelect = MkSelectStmt []
          (BodySingle (MkSelectCore SelectAll (SelectTerm (ItemMark innerSelect) DerivedLabel ::: [])
            [] NoWhere [] NoHaving))
          [] NoLimit NoOffset
        usageSchemas = nubSqlIdents (tbl.schema :: spell (InternalsSchema root) :: typeIdents)
        polName = spell (TableConstraint t (PolicyOf pu ou))
        sideTag = case side of { ReaderClaims => "r"; WriterClaims => "w" }
        keyText = sideTag ++ "\n" ++ identText caller ++ "\n" ++ Grizzle.Sql.Print.render (selectSql outerSelect)
        cname = contentOf PolicyReaderFn (bytesFromUtf8 keyText)
        fnQual = spellIn (InternalsSchema root) (Content PolicyReaderFn cname)
        fnObj = mintPolicyReader fnQual policyReader outerSelect tbl rosterCols usageSchemas polName caller advice
        ref = Internals root (Content PolicyReaderFn cname)
        callExpr = EInitPlan (EFnCall (Installed ref) []) in
    Done (callExpr, MkRosterHelper ref fnObj tbl rosterCols usageSchemas polName)
  where
    folded : List ClaimFold -> SqlExpr 0 NotNull -> SqlExpr 0 NotNull
    folded [] e = e
    folded (FoldLowerAscii :: fs) e = lowerAsciiSql (folded fs e)
    folded (FoldLowercase :: fs) e = lowercaseSql (folded fs e)
    claimCond : SqlIdent -> ClaimBinding (rosterOf (envOf sch)) -> Outcome (SqlExpr 0 NotNull)
    claimCond a x =
      mapOutcome (\val => EBinOp OpEq (ECol a (catAttribute cat x.attribute)) (folded x.folds val))
        (accessorExpr cat.catSpell cat.sqlNames side x.claim)
    constCond : SqlIdent -> ConstBinding (rosterOf (envOf sch)) -> Outcome (SqlExpr 0 NotNull)
    constCond a x =
      mapOutcome (\lit => EBinOp OpEq (ECol a (catAttribute cat x.attribute)) lit)
        (sqlLit cat.catSpell cat.sqlNames x.ty x.value)

-- Each write admission of a principal as its writer role calls it: the policy reader's helper on the writer's claims.
admissionHelpers : {sch : CheckedSchema} -> CatalogRender (rosterOf (envOf sch)) -> AdviceMode -> PolicyViews (rosterOf (envOf sch))
                -> DeclPath -> RoleRef WriterRole -> Outcome (List RosterHelper)
admissionHelpers cat advice views p writer =
  mapOutcome (map snd) (gatherAll (buildRosterGate cat advice WriterClaims (roleIdent writer)) (writeAdmissionsOf views p))

||| The helpers a principal's write functions call before their lock, each answering whether one roster row its write
||| admissions name stands: created and granted to the writer role by `authorityObjects`.
export
writeAdmissionCalls : {sch : CheckedSchema} -> CatalogRender (rosterOf (envOf sch)) -> AdviceMode -> PolicyViews (rosterOf (envOf sch))
                   -> DeclPath -> RoleRef WriterRole -> Outcome (List ObjRef)
writeAdmissionCalls cat advice views p writer = mapOutcome (map (.helperRef)) (admissionHelpers cat advice views p writer)

-- A view's rows as a policy's condition on one claims side, together with any PolicyReaderRole helper functions
-- needed for roster gates: every row is `true`; a claim-bound view's rows are those whose every bound column equals
-- its claim's accessor on the side of the role the policy is for (Ddl.Claims), wrapped in an InitPlan `(SELECT ...)`
-- so PostgreSQL evaluates the claim once per query rather than per row, or the value a scope's mapping gives for it
-- (its source bound by the same InitPlan), conjoined with any constant column equalities; a constant-bound view's rows
-- are those whose bound columns equal their typed SQL literals; a roster-bound view's rows are gated by
-- `(SELECT pr__<hash>())` InitPlan calls owned by PolicyReaderRole, optionally conjoined with InitPlan-wrapped claim
-- and/or constant equalities on the governed row.
rowsCondition : {sch : CheckedSchema} -> (CatalogRender (rosterOf (envOf sch))) -> AdviceMode -> ClaimSide -> SqlIdent
             -> (ViewRows (rosterOf (envOf sch))) -> Outcome (SqlExpr 0 NotNull, List RosterHelper)
rowsCondition _ _ _ _ EveryRow = Done (ELit (LitBool True), [])
rowsCondition cat _ side _ (ClaimBound (MkNonEmpty b bs) cs) =
  mapOutcome (\ces => (foldl (\acc, x => EBinOp OpAnd acc x) (bound b) (map bound bs ++ ces), []))
    (gatherAll constBound cs)
  where
    folded : List ClaimFold -> SqlExpr 0 NotNull -> SqlExpr 0 NotNull
    folded [] e = e
    folded (FoldLowerAscii :: fs) e = lowerAsciiSql (folded fs e)
    folded (FoldLowercase :: fs) e = lowercaseSql (folded fs e)
    claimOf : (ClaimBinding (rosterOf (envOf sch))) -> SqlExpr 0 NotNull
    claimOf x = folded x.folds (accessorCall (cat.sqlNames.root) side x.claim)
    bound : (ClaimBinding (rosterOf (envOf sch))) -> SqlExpr 0 NotNull
    bound x = case x.via of
      ViaClaim => EBinOp OpEq (EUnqualCol (catAttribute cat x.attribute)) (EInitPlan (claimOf x))
      ViaMapping m src tgt =>
        let a = cat.catAlias 0 in
        EEqAny (EUnqualCol (catAttribute cat x.attribute))
          (EArraySubquery (MkSelectStmt []
             (BodySingle (MkSelectCore SelectAll (SelectExpr (ECol a (catAttribute cat tgt)) DerivedLabel ::: [])
                [FromTable (Named (catTable cat m)) a]
                (WhereExpr (Holds (EBinOp OpEq (ECol a (catAttribute cat src)) (EInitPlan (claimOf x))) ::: [])) [] NoHaving))
             [] NoLimit NoOffset))
    constBound : ConstBinding (rosterOf (envOf sch)) -> Outcome (SqlExpr 0 NotNull)
    constBound x =
      mapOutcome (\lit => EBinOp OpEq (EUnqualCol (catAttribute cat x.attribute)) lit)
        (sqlLit cat.catSpell cat.sqlNames x.ty x.value)
rowsCondition cat _ _ _ (ConstBound (MkNonEmpty c cs)) =
  andThen (constBound c) $ \first =>
  mapOutcome (\rest => (foldl (\acc, x => EBinOp OpAnd acc x) first rest, []))
    (gatherAll constBound cs)
  where
    constBound : ConstBinding (rosterOf (envOf sch)) -> Outcome (SqlExpr 0 NotNull)
    constBound x =
      mapOutcome (\lit => EBinOp OpEq (EUnqualCol (catAttribute cat x.attribute)) lit)
        (sqlLit cat.catSpell cat.sqlNames x.ty x.value)
rowsCondition cat advice side caller (RosterBound (MkNonEmpty g gs) bs cs) =
  andThen (buildRosterGate cat advice side caller g) $ \(call0, h0) =>
  andThen (gatherAll (buildRosterGate cat advice side caller) gs) $ \moreGates =>
  mapOutcome (\ces =>
    let allExprs = map fst moreGates ++ map bound bs ++ ces
        allHelpers = h0 :: map snd moreGates in
    (foldl (\acc, x => EBinOp OpAnd acc x) call0 allExprs, allHelpers))
    (gatherAll constBound cs)
  where
    folded : List ClaimFold -> SqlExpr 0 NotNull -> SqlExpr 0 NotNull
    folded [] e = e
    folded (FoldLowerAscii :: fs) e = lowerAsciiSql (folded fs e)
    folded (FoldLowercase :: fs) e = lowercaseSql (folded fs e)
    claimOf : (ClaimBinding (rosterOf (envOf sch))) -> SqlExpr 0 NotNull
    claimOf x = folded x.folds (accessorCall (cat.sqlNames.root) side x.claim)
    bound : (ClaimBinding (rosterOf (envOf sch))) -> SqlExpr 0 NotNull
    bound x = case x.via of
      ViaClaim => EBinOp OpEq (EUnqualCol (catAttribute cat x.attribute)) (EInitPlan (claimOf x))
      ViaMapping m src tgt =>
        let a = cat.catAlias 0 in
        EEqAny (EUnqualCol (catAttribute cat x.attribute))
          (EArraySubquery (MkSelectStmt []
             (BodySingle (MkSelectCore SelectAll (SelectExpr (ECol a (catAttribute cat tgt)) DerivedLabel ::: [])
                [FromTable (Named (catTable cat m)) a]
                (WhereExpr (Holds (EBinOp OpEq (ECol a (catAttribute cat src)) (EInitPlan (claimOf x))) ::: [])) [] NoHaving))
             [] NoLimit NoOffset))
    constBound : ConstBinding (rosterOf (envOf sch)) -> Outcome (SqlExpr 0 NotNull)
    constBound x =
      mapOutcome (\lit => EBinOp OpEq (EUnqualCol (catAttribute cat x.attribute)) lit)
        (sqlLit cat.catSpell cat.sqlNames x.ty x.value)

-- One relation's objects for one principal: each privilege its served programs need, granted to the role that runs
-- them (a read program's reads to the read role; a write program's reads, inserts, updates and deletes to the writer
-- role), each operation under one row security policy of the relation's rows (its view's), named
-- `<principal>__<operation>__policy` in the table's own namespace (the writer role's read is `writer_select`).
-- Roster helper functions are collected only for sides that hold at least one active privilege on the relation.
relationObjects : {sch : CheckedSchema} -> (CatalogRender (rosterOf (envOf sch))) -> AdviceMode -> DeclPath
               -> (RoleRef ReadRole, RoleRef WriterRole) -> ViewRows (rosterOf (envOf sch)) -> (QualName, Privileges)
               -> Outcome (List (DbObject ev), List RosterHelper)
relationObjects cat advice principal (readRole, writerRole) rows (rel, pv) =
  let table = catTable cat rel
      cols = \ns => Done (map (catAttribute cat) ns)
      hasRead = not (null pv.reads)
      hasWrite = not (null pv.writerReads) || not (null pv.inserts) || not (null pv.updates) || pv.deletes in
  andThen (user rel.name.userNameText) $ \t =>
  andThen (user principal.declName.name.userNameText) $ \p =>
  let policyName = \op => andThen (user op) (\o => Done (spell (TableConstraint t (PolicyOf p o)))) in
  andThen (if hasRead then rowsCondition cat advice ReaderClaims (roleIdent readRole) rows else Done (ELit (LitBool True), [])) $ \(readerCond, readerHelpers) =>
  andThen (if hasWrite then rowsCondition cat advice WriterClaims (roleIdent writerRole) rows else Done (ELit (LitBool True), [])) $ \(cond, writerHelpers) =>
  andThen (cols pv.reads) $ \rs =>
  andThen (cols pv.writerReads) $ \ws =>
  andThen (cols pv.inserts) $ \is =>
  andThen (cols pv.updates) $ \us =>
  andThen (policyName "select") $ \selectName =>
  andThen (policyName "writer_select") $ \writerSelectName =>
  andThen (policyName "insert") $ \insertName =>
  andThen (policyName "update") $ \updateName =>
  andThen (policyName "delete") $ \deleteName =>
  Done (when rs (map (\c => DbGrant ReadRole (GrantSelect table c readRole)) rs
                   ++ [DbRlsPolicy (MkRlsPolicyObj selectName table ForSelect ReadRole ReadsAsRead readRole (SelectUsing readerCond))])
        ++ when ws (map (\c => DbGrant WriterRole (GrantSelect table c writerRole)) ws
                   ++ [DbRlsPolicy (MkRlsPolicyObj writerSelectName table ForSelect WriterRole WriterCommand writerRole (SelectUsing cond))])
        ++ when is (map (\c => DbGrant WriterRole (GrantInsert WriterWrites table c writerRole)) is
                   ++ [DbRlsPolicy (MkRlsPolicyObj insertName table ForInsert WriterRole WriterCommand writerRole (InsertCheck cond))])
        ++ when us (map (\c => DbGrant WriterRole (GrantUpdate WriterWrites table c writerRole)) us
                   ++ [DbRlsPolicy (MkRlsPolicyObj updateName table ForUpdate WriterRole WriterCommand writerRole (UpdateUsingCheck cond cond))])
        ++ (if pv.deletes then [ DbGrant WriterRole (GrantDelete WriterWrites table writerRole)
                               , DbRlsPolicy (MkRlsPolicyObj deleteName table ForDelete WriterRole WriterCommand writerRole (DeleteUsing cond)) ]
            else []),
        readerHelpers ++ writerHelpers)
  where
    when : List SqlIdent -> List (DbObject ev) -> List (DbObject ev)
    when [] _ = []
    when (_ :: _) os = os

||| The installation's authority objects: for each principal and relation its served programs touch, the privileges
||| those programs need (Access.Privileges, derived from their proved touches: least privilege by construction, no grant
||| no program uses) under one row security policy per operation, of the rows its view reaches (Access.Views: its
||| policy, scope rule or opened layer); when any active view is roster-bound, the PolicyReaderRole, its minimal column
||| SELECT / USAGE grants and FOR SELECT policies on the roster tables, and its content-addressed STABLE SECURITY
||| DEFINER helper functions; USAGE on each user schema holding a table the role holds a grant on or a type
||| its parameters, held claims (gates, accessors, policies), touched columns or policy bindings reference (never on the
||| shared extensions schema, which is database-shared and not owned by the installation); and row security enabled on
||| every relation a policy governs. The roles themselves and their memberships are the installation DDL's (N-EMIT's),
||| named by Ddl.Role.
export
authorityObjects : {sch : CheckedSchema} -> (CatalogRender (rosterOf (envOf sch))) -> DdlRoles -> (PolicyViews (rosterOf (envOf sch)))
                -> DerivedPrivileges -> AdviceMode -> Outcome (List (DbObject ev))
authorityObjects cat roles views privileges advice =
  andThen (gatherAll principalObjects (principalPolicies views)) $ \per =>
  let objs = concat (map fst per)
      helpers = concat (map snd per)
      prObjs = policyReaderObjects helpers
      tables = nubTables emptyMap (concatMap tableOf (prObjs ++ objs)) in
  Done (map DbRlsEnable tables ++ prObjs ++ usage (explicitUsage (prObjs ++ objs)) objs ++ objs)
  where
    nubPairs : Ord a => Ord b => List (a, b) -> List (a, b)
    nubPairs = go emptyMap
      where
        go : TotalMap (a, b) () -> List (a, b) -> List (a, b)
        go _ [] = []
        go seen (x :: xs) = if memberMap x seen then go seen xs else x :: go (insertMap x () seen) xs

    nubFns : List FunctionObj -> List FunctionObj
    nubFns = go emptyMap
      where
        go : TotalMap QualIdent () -> List FunctionObj -> List FunctionObj
        go _ [] = []
        go seen (f :: fs) =
          let k = fnName f in
          if memberMap k seen then go seen fs else f :: go (insertMap k () seen) fs

    policyReaderObjects : List RosterHelper -> List (DbObject ev)
    policyReaderObjects [] = []
    policyReaderObjects hs@(_ :: _) =
      let prRoleObj : RoleObj
          prRoleObj = MkRoleObj (spell (Grizzle.Name.PolicyReaderRole cat.sqlNames.root)) Grizzle.Ddl.Role.PolicyReaderRole ()
          prRef : RoleRef Grizzle.Ddl.Role.PolicyReaderRole
          prRef = roleRef (MkRoleObj (spell (Grizzle.Name.PolicyReaderRole cat.sqlNames.root)) Grizzle.Ddl.Role.PolicyReaderRole ())
          prUsage : List (DbObject ev)
          prUsage = map (\s => DbGrant Grizzle.Ddl.Role.PolicyReaderRole (GrantUsage s prRef))
                      (nubSqlIdents (concatMap (.usageSchemas) hs))
          prSelect : List (DbObject ev)
          prSelect = map (\(t, c) => DbGrant Grizzle.Ddl.Role.PolicyReaderRole (GrantSelect t c prRef))
                       (nubPairs (concatMap (\h => map (\c => (h.rosterTable, c)) h.rosterCols) hs))
          prPolicies : List (DbObject ev)
          prPolicies = map (\(t, n) => DbRlsPolicy (MkRlsPolicyObj n t ForSelect Grizzle.Ddl.Role.PolicyReaderRole ReadsAsPolicyReader prRef (SelectUsing (ELit (LitBool True)))))
                         (nubPairs (map (\h => (h.rosterTable, h.policyName)) hs))
          prFns : List (DbObject ev)
          prFns = map DbFunction (nubFns (map (.helperFn) hs)) in
      DbRole prRoleObj :: prUsage ++ prSelect ++ prPolicies ++ prFns

    held : List (ClaimSpec (rosterOf (envOf sch)), DeclPath)
    held = heldBy sch

    typeFuel : Nat
    typeFuel = S (declarationCount (envOf sch) KSum + declarationCount (envOf sch) KRefinement)

    tySchemas : Nat -> ScalarTy (rosterOf (envOf sch)) -> List SchemaName
    tySchemas = tySchemasOf sch cat

    claimSchemas : DeclPath -> List SchemaName
    claimSchemas p =
      concatMap (\(c, holder) => if holder == p then tySchemas typeFuel (claimType c) ++ tySchemas typeFuel (claimBase c) else []) held

    -- a family's members a principal inserts (a sequence's, or a hierarchy's, its relation its own members' owner): its
    -- writer's functions advance their owners, each owner's key and
    -- accumulators read and its accumulators updated, and read the members' keys (the new members), under policies of
    -- their own (`<principal>__append_select__policy`, `<principal>__append__policy`): the accumulators no caller writes.
    -- A policy is the principal's purpose on one table, so each is stated once per table however many families reach
    -- it (a table owning several families, or an owner that is another family's member): its name is its identity.
    changesMembers : Privileges -> Bool
    changesMembers pv = pv.deletes || not (null pv.inserts)

    -- Whether `pv` advances `sq`'s count and which folds over `sq` it advances: inserts/deletes advance the count and
    -- every fold; in-place updates advance only the folds whose step or filter columns `pv.updates` touches (or the
    -- count and every fold if a group column is updated), granting nothing for updates of unrelated columns.
    familyTouched : Decl (envOf sch) KRelation -> Privileges -> CheckedSequence sch -> (Bool, List (CheckedFold sch))
    familyTouched r pv sq =
      if changesMembers pv then (True, foldsOver sch sq)
      else if null pv.updates then (False, [])
      else
        let updPos : List Nat
            updPos = concatMap (\c => if elem (Authored (columnName sch c)) pv.updates then [columnPos c] else []) (neToList (columns sch r))
            groupPos : List Nat
            groupPos = map (columnPos . childColumn) (neToList (nativePairs sq.inclusion))
            folds = foldsOver sch sq in
        if any (\p => elem p groupPos) updPos
          then (True, folds)
          else (False, filter (\f => any (\p => elem p updPos) (AC.foldTouchPositions sch f)) folds)

    -- User type schemas referenced by columns a role touches (read role: pv.reads; writer role: writerReads, inserts,
    -- updates, deletes, and sequence/hierarchy owner keys and accumulators).
    columnSchemas : Bool -> List (QualName, Privileges) -> List SchemaName
    columnSchemas isReader = concatMap one
      where
        touchedCol : Privileges -> AttrName -> Bool
        touchedCol pv a =
          if isReader then elem a pv.reads
          else pv.deletes || elem a pv.writerReads || elem a pv.inserts || elem a pv.updates
        familySchemas : Decl (envOf sch) KRelation -> Privileges -> List SchemaName
        familySchemas r pv =
          if isReader || (not (changesMembers pv) && null pv.updates) then []
          else concatMap (\sq => case familyTouched r pv sq of
                 (False, []) => []
                 (withCount, fs) =>
                   (if withCount then tySchemas typeFuel (columnType sch sq.count) else [])
                     ++ concatMap (\c => tySchemas typeFuel (columnType sch c)) (neToList (primaryKey sch sq.owner))
                     ++ concatMap (\f => tySchemas typeFuel (columnType sch f.end)) fs) (memberSequences sch r)
               ++ (if not (changesMembers pv) then [] else case hierarchyOf sch r of
                     Missing => []
                     Found (q ** _) =>
                       tySchemas typeFuel (columnType sch q.count)
                         ++ concatMap (\c => tySchemas typeFuel (columnType sch c)) (neToList (primaryKey sch r)))
        one : (QualName, Privileges) -> List SchemaName
        one (rel, pv) = case relationNamed sch rel of
          Missing => []
          Found r =>
            concatMap (\c => if touchedCol pv (Authored (columnName sch c)) then tySchemas typeFuel (columnType sch c) else [])
                      (neToList (columns sch r))
            ++ familySchemas r pv

    -- User schemas referenced by active claim-bound policies (bound types, claim types, and mapping tables).
    policySchemas : Bool -> List (QualName, RelationPolicy (rosterOf (envOf sch))) -> List (QualName, Privileges) -> List SchemaName
    policySchemas isReader pols = concatMap one
      where
        active : Privileges -> Bool
        active pv = if isReader then not (null pv.reads)
                    else pv.deletes || not (null pv.writerReads) || not (null pv.inserts) || not (null pv.updates)
        viaSchema : ClaimVia -> List SchemaName
        viaSchema ViaClaim = []
        viaSchema (ViaMapping m _ _) = [m.schema]
        bindingSchemas : ClaimBinding (rosterOf (envOf sch)) -> List SchemaName
        bindingSchemas x =
          tySchemas typeFuel x.ty ++ tySchemas typeFuel (claimType x.claim) ++ tySchemas typeFuel (claimBase x.claim) ++ viaSchema x.via
        constSchemas : ConstBinding (rosterOf (envOf sch)) -> List SchemaName
        constSchemas x = tySchemas typeFuel x.ty
        one : (QualName, Privileges) -> List SchemaName
        one (rel, pv) = if not (active pv) then [] else case mapLookup policyRows (lookupAssoc rel pols) of
          Found (Found (ClaimBound (MkNonEmpty b bs) cs)) => concatMap bindingSchemas (b :: bs) ++ concatMap constSchemas cs
          Found (Found (ConstBound (MkNonEmpty c cs))) => concatMap constSchemas (c :: cs)
          Found (Found (RosterBound _ bs cs)) => concatMap bindingSchemas bs ++ concatMap constSchemas cs
          _ => []

    nubSchemas : List SchemaName -> List SchemaName -> List SchemaName
    nubSchemas _ [] = []
    nubSchemas seen (s :: ss) = if elem s seen then nubSchemas seen ss else s :: nubSchemas (s :: seen) ss

    pgSchemaIdent : SchemaName -> Outcome IdentName
    pgSchemaIdent sc = case pgSchemaFor (envOf sch) sc of
      Found u => Done u
      Missing => user (schemaText sc)

    nubIdentList : List IdentName -> List IdentName -> List IdentName
    nubIdentList _ [] = []
    nubIdentList seen (u :: us) = if elem u seen then nubIdentList seen us else u :: nubIdentList (u :: seen) us

    usageGrants : (k : RoleKind) -> RoleRef k -> List SchemaName -> Outcome (List (DbObject ev))
    usageGrants k role scs =
      mapOutcome (\us => map (\u => DbGrant k (GrantUsage (spell (UserSchema u)) role)) (nubIdentList [] us))
        (gatherAll pgSchemaIdent scs)

    -- Tables and columns read or updated for every family reached by a principal's writes.
    familyOf : (QualName, Privileges) -> Outcome (List ((QualName, QualIdent), (QualName, QualIdent), List SqlIdent, List SqlIdent, List SqlIdent))
    familyOf (rel, pv) = if not (changesMembers pv) && null pv.updates then Done [] else case relationNamed sch rel of
      Missing => Internal (MkIce InDdlAccess (Missed (LookupDecl (MkDeclPath DeclRelation rel))))
      Found r => Done (concatMap (family r) (memberSequences sch r) ++ (if changesMembers pv then grows r else []))
      where
        family : Decl (envOf sch) KRelation -> CheckedSequence sch -> List ((QualName, QualIdent), (QualName, QualIdent), List SqlIdent, List SqlIdent, List SqlIdent)
        family r sq = case familyTouched r pv sq of
          (False, []) => []
          (withCount, fs) =>
            let oq = declName (envOf sch) sq.owner
                accs = (if withCount then [catAttribute cat (Authored $ columnName sch sq.count)] else [])
                         ++ map (\f => catAttribute cat (Authored $ columnName sch f.end)) fs
                okey = map (\c => catAttribute cat (Authored $ columnName sch c)) (neToList (primaryKey sch sq.owner))
                mkey = map (\c => catAttribute cat (Authored $ columnName sch c)) (neToList (primaryKey sch r)) in
            [((oq, catTable cat oq), (rel, catTable cat rel), okey ++ accs, accs, mkey)]
        -- a hierarchy's relation is its own members' owner: an insert advances its parents' count, each parent read by
        -- its key and its count
        grows : Decl (envOf sch) KRelation -> List ((QualName, QualIdent), (QualName, QualIdent), List SqlIdent, List SqlIdent, List SqlIdent)
        grows r = case hierarchyOf sch r of
          Missing => []
          Found (q ** _) =>
            let count = [catAttribute cat (Authored $ columnName sch q.count)]
                key = map (\c => catAttribute cat (Authored $ columnName sch c)) (neToList (primaryKey sch r)) in
            [((rel, catTable cat rel), (rel, catTable cat rel), key ++ count, count, key)]
    appendObjects : DeclPath -> RoleRef WriterRole -> List (QualName, Privileges) -> Outcome (List (DbObject ev))
    appendObjects p w pvs =
      andThen (mapOutcome concat (gatherAll familyOf pvs)) $ \fams =>
      let selects = nub (concatMap (\(o, m, oc, _, mc) => map (\c => (snd o, c)) oc ++ map (\c => (snd m, c)) mc) fams)
          updates = nub (concatMap (\(o, _, _, ac, _) => map (\c => (snd o, c)) ac) fams)
          readTables = nub (concatMap (\(o, m, _, _, _) => [o, m]) fams)
          ownerTables = nub (map (\(o, _, _, _, _) => o) fams)
          yes = ELit (LitBool True) in
      andThen (user p.declName.name.userNameText) $ \pu =>
      andThen (user "append_select") $ \sel =>
      andThen (user "append") $ \app =>
      andThen (gatherAll (\(q, t) => mapOutcome (\tu => DbRlsPolicy (MkRlsPolicyObj (spell (TableConstraint tu (PolicyOf pu sel))) t ForSelect WriterRole WriterCommand w (SelectUsing yes))) (user q.name.userNameText)) readTables) $ \selPolicies =>
      andThen (gatherAll (\(q, t) => mapOutcome (\tu => DbRlsPolicy (MkRlsPolicyObj (spell (TableConstraint tu (PolicyOf pu app))) t ForUpdate WriterRole WriterCommand w (UpdateUsingCheck yes yes))) (user q.name.userNameText)) ownerTables) $ \updPolicies =>
      Done (map (\(t, c) => DbGrant WriterRole (GrantSelect t c w)) selects
            ++ map (\(t, c) => DbGrant WriterRole (GrantUpdate WriterWrites t c w)) updates
            ++ selPolicies ++ updPolicies)
    -- one relation's objects: its view's rows (a relation a proof admitted is one the principal reaches; one it reaches
    -- through a body, a release or an import holds no privilege, Access.Privileges standing its base relations for it;
    -- a stored derived relation is read as its table, under the rows Access.Views resolves for it, StoredRows).
    oneRelation : DeclPath -> (RoleRef ReadRole, RoleRef WriterRole) -> List (QualName, RelationPolicy (rosterOf (envOf sch)))
               -> (QualName, Privileges) -> Outcome (List (DbObject ev), List RosterHelper)
    oneRelation p rs pols (rel, pv) = case mapLookup policyRows (lookupAssoc rel pols) of
      Found (Found rows) => relationObjects cat advice p rs rows (rel, pv)
      _ => Internal (MkIce InDdlAccess (Missed (LookupDecl (MkDeclPath DeclRelation rel))))
    principalObjects : (DeclPath, List (QualName, (RelationPolicy (rosterOf (envOf sch))))) -> Outcome (List (DbObject ev), List RosterHelper)
    principalObjects (p, pols) = case rolesOf roles p of
      Missing => Internal (MkIce InDdlAccess (Missed (LookupMember MPrincipal (SubjectDecl p))))
      Found (readRole, writerRole) =>
        let pvs = privilegesOf privileges p
            shared = usageOf privileges p ++ claimSchemas p
            readSchemas = nubSchemas [] (shared ++ columnSchemas True pvs ++ policySchemas True pols pvs)
            writerSchemas = nubSchemas [] (shared ++ columnSchemas False pvs ++ policySchemas False pols pvs) in
        andThen (gatherAll (oneRelation p (readRole, writerRole) pols) pvs) (\relPairs =>
        let objs = concat (map fst relPairs)
            policyHelpers = concat (map snd relPairs) in
        andThen (admissionHelpers cat advice views p writerRole) (\admitHelpers =>
        let helpers = policyHelpers ++ admitHelpers in
        andThen (usageGrants ReadRole readRole readSchemas) (\readUsage =>
        andThen (usageGrants WriterRole writerRole writerSchemas) (\writerUsage =>
          mapOutcome (\appends => (objs ++ appends ++ readUsage ++ writerUsage, helpers)) (appendObjects p writerRole pvs)))))
    tableOf : DbObject ev -> List QualIdent
    tableOf (DbRlsPolicy (MkRlsPolicyObj _ t _ _ _ _ _)) = [t]
    tableOf _ = []
    nubTables : TotalMap QualIdent () -> List QualIdent -> List QualIdent
    nubTables _ [] = []
    nubTables seen (t :: ts) =
      if memberMap t seen then nubTables seen ts else t :: nubTables (insertMap t () seen) ts
    -- The USAGE grants a principal's parameters, claims, touched columns and policies already state, each (schema, role) once.
    explicitUsage : List (DbObject ev) -> TotalMap (SqlIdent, SqlIdent) ()
    explicitUsage = foldl (\m, o => case o of
      DbGrant _ (GrantUsage sch role) => insertMap (sch, roleIdent role) () m
      _ => m) emptyMap
    -- USAGE on a schema to exactly the roles holding a grant on one of its tables, once each (none already granted
    -- by a parameter, claim, column or policy type).
    usage : TotalMap (SqlIdent, SqlIdent) () -> List (DbObject ev) -> List (DbObject ev)
    usage _ [] = []
    usage seen (DbGrant k g :: rest) = case grantOn g of
      Found (sch, role) =>
        let key = (sch, roleIdent role) in
        if memberMap key seen then usage seen rest
        else DbGrant k (GrantUsage sch role) :: usage (insertMap key () seen) rest
      Missing => usage seen rest
      where
        grantOn : GrantObj k -> Lookup (SqlIdent, RoleRef k)
        grantOn (GrantSelect t _ r) = Found (t.schema, r)
        grantOn (GrantInsert _ t _ r) = Found (t.schema, r)
        grantOn (GrantUpdate _ t _ r) = Found (t.schema, r)
        grantOn (GrantDelete _ t r) = Found (t.schema, r)
        grantOn _ = Missing
    usage seen (_ :: rest) = usage seen rest
