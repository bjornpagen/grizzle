||| The installation's authority: every grant, row security enable and policy, built from the principals' typed views
||| (Access.Views: the rows) and the privileges their served programs' proofs touch (Access.Privileges: the operations and
||| attributes), so the database enforces exactly the views the access proofs are decided against, and grants nothing no
||| program uses.
module Grizzle.Ddl.Access

import Data.List
import Data.List1
import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.Types
import Grizzle.Name
import Grizzle.Encoding.Sha256
import Grizzle.Sql.Ast
import Grizzle.Sql.PlPgSql
import Grizzle.Logical.Sql
import Grizzle.Check.Catalogue
import Grizzle.Schema.Env
import Grizzle.Schema.Names
import Grizzle.Logical.Build
import Grizzle.Refusal
import Grizzle.Ddl.Role
import Grizzle.Ddl.Object
import Grizzle.Access.Views
import Grizzle.Access.Privileges
import Grizzle.Scalar.Sql
import Grizzle.Ddl.Claims
import Grizzle.Ddl.Outcomes

%default total

-- ---------------------------------------------------------------------------------------------------------------
-- The installation's authority: grants, row security and policies, from the principals' typed views

-- A view's rows as a policy's condition on one claims side: every row is `true`; a claim-bound view's rows are those
-- whose every bound column equals its claim's accessor on the side of the role the policy is for (Ddl.Claims), or the
-- value a scope's mapping gives for it, so a missing claim raises in its accessor and never reads as every row.
rowsCondition : (CatalogRender r) -> ClaimSide -> (ViewRows r) -> Outcome (SqlExpr 0 NotNull)
rowsCondition _ _ EveryRow = Done (ELit (LitBool True))
rowsCondition cat side (ClaimBound (MkNonEmpty b bs)) = Done (foldl (\acc, x => EBinOp OpAnd acc (bound x)) (bound b) bs)
  where
    -- the claim's folds, outermost first, spelled as every statement spells them (Scalar.Sql)
    folded : List ClaimFold -> SqlExpr 0 NotNull -> SqlExpr 0 NotNull
    folded [] e = e
    folded (FoldLowerAscii :: fs) e = lowerAsciiSql (folded fs e)
    folded (FoldLowercase :: fs) e = lowercaseSql (folded fs e)
    claimOf : (ClaimBinding r) -> SqlExpr 0 NotNull
    claimOf x = folded x.folds (accessorCall (cat.sqlNames.root) side x.claim)
    -- through a mapping: the one target its key gives for the claim, `ANY (ARRAY (SELECT target FROM mapping m WHERE
    -- m.source = claim))`, an uncorrelated InitPlan, one key probe per statement, never per row
    bound : (ClaimBinding r) -> SqlExpr 0 NotNull
    bound x = case x.via of
      ViaClaim => EBinOp OpEq (EUnqualCol (catAttribute cat x.attribute)) (claimOf x)
      ViaMapping m src tgt =>
        let a = cat.catAlias 0 in
        EEqAny (EUnqualCol (catAttribute cat x.attribute))
          (EArraySubquery (MkSelectStmt []
             (BodySingle (MkSelectCore SelectAll (SelectExpr (ECol a (catAttribute cat tgt)) DerivedLabel ::: [])
                [FromTable (Named (catTable cat m)) a]
                (WhereExpr (Holds (EBinOp OpEq (ECol a (catAttribute cat src)) (claimOf x)) ::: [])) [] NoHaving))
             [] NoLimit NoOffset))

user : String -> Outcome UserName
user s = case userName s of
  IsUserName u => Done u
  NotUserName _ _ => Internal (MkIce InDdlAccess (Unadmitted (AdmittedName WholeInstallation)))

-- One relation's objects for one principal: each privilege its served programs need, granted to the role that runs
-- them (a read program's reads to the read role; a write program's reads, inserts, updates and deletes to the writer
-- role), each operation under one row security policy of the relation's rows (its view's), named
-- `<principal>__<operation>__policy` in the table's own namespace (the writer role's read is `writer_select`).
relationObjects : {sch : CheckedSchema} -> (CatalogRender (rosterOf (envOf sch))) -> DeclPath -> (RoleRef ReadRole, RoleRef WriterRole)
               -> ViewRows (rosterOf (envOf sch)) -> (QualName, Privileges) -> Outcome (List (DbObject ev))
relationObjects cat principal (readRole, writerRole) rows (rel, pv) =
  let table = catTable cat rel
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
      cols = \ns => traverseO (\n => mapOutcome (catAttribute cat . Authored) (user n)) ns in
=======
      cols = \ns => Done (map (catAttribute cat) ns) in
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
      cols = \ns => Done (map (catAttribute cat) ns) in
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
      cols = \ns => Done (map (catAttribute cat) ns) in
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  andThen (user rel.name) $ \t =>
  andThen (user principal.declName.name) $ \p =>
  let policyName = \op => andThen (user op) (\o => Done (spell (TableConstraint t (PolicyOf p o)))) in
  andThen (rowsCondition cat ReaderClaims rows) $ \readerCond =>
  andThen (rowsCondition cat WriterClaims rows) $ \cond =>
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
            else []))
  where
    when : List SqlIdent -> List (DbObject ev) -> List (DbObject ev)
    when [] _ = []
    when (_ :: _) os = os

||| The installation's authority objects: for each principal and relation its served programs touch, the privileges
||| those programs need (Access.Privileges, derived from their proved touches: least privilege by construction, no grant
||| no program uses) under one row security policy per operation, of the rows its view reaches (Access.Views: its
||| policy, scope rule or opened layer); USAGE on each schema those relations live in to each role holding a grant
||| there; and row security enabled on every relation a policy governs. The roles themselves and their memberships are
||| the installation DDL's (N-EMIT's), named by Ddl.Role.
export
authorityObjects : {sch : CheckedSchema} -> (CatalogRender (rosterOf (envOf sch))) -> DdlRoles -> (PolicyViews (rosterOf (envOf sch)))
                -> DerivedPrivileges -> Outcome (List (DbObject ev))
authorityObjects cat roles views privileges =
  andThen (gatherAll principalObjects (principalPolicies views)) $ \per =>
  let objs = concat per
      tables = nubTables [] (concatMap tableOf objs) in
  Done (map DbRlsEnable tables ++ usage (explicitUsage objs) objs ++ objs)
  where
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
    -- a family's members a principal inserts: its writer's functions advance their owners, each owner's key and
=======
    -- a family's members a principal inserts (a sequence's, or a hierarchy's, its relation its own members' owner): its
    -- writer's functions advance their owners, each owner's key and
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
    -- a family's members a principal inserts (a sequence's, or a hierarchy's, its relation its own members' owner): its
    -- writer's functions advance their owners, each owner's key and
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
    -- a family's members a principal inserts (a sequence's, or a hierarchy's, its relation its own members' owner): its
    -- writer's functions advance their owners, each owner's key and
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    -- accumulators read and its accumulators updated, and read the members' keys (the new members), under policies of
    -- their own (`<principal>__append_select__policy`, `<principal>__append__policy`): the accumulators no caller writes.
    -- A policy is the principal's purpose on one table, so each is stated once per table however many families reach
    -- it (a table owning several families, or an owner that is another family's member): its name is its identity.
    changesMembers : Privileges -> Bool
    changesMembers pv = pv.deletes || not (null pv.inserts)
    -- one family a principal's inserts reach: its owner's and member's tables and the columns each is read or updated at
    familyOf : (QualName, Privileges) -> Outcome (List ((QualName, QualIdent), (QualName, QualIdent), List SqlIdent, List SqlIdent, List SqlIdent))
    familyOf (rel, pv) = case changesMembers pv of
     False => Done []
     True => case relationNamed sch rel of
      Missing => Internal (MkIce InDdlAccess (Missed (LookupDecl (MkDeclPath DeclRelation rel))))
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
      Found r => case sequenceOf sch r of
=======
      Found r => mapOutcome (++ grows r) $ case sequenceOf sch r of
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
      Found r => mapOutcome (++ grows r) $ case sequenceOf sch r of
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
      Found r => mapOutcome (++ grows r) $ case sequenceOf sch r of
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
        Missing => Done []
        Found sq =>
          let oq = declName (envOf sch) sq.owner
              accs = catAttribute cat (Authored $ columnName sch sq.count) :: map (\f => catAttribute cat (Authored $ columnName sch f.end)) (foldsOver sch sq)
              okey = map (\c => catAttribute cat (Authored $ columnName sch c)) (neToList (primaryKey sch sq.owner))
              mkey = map (\c => catAttribute cat (Authored $ columnName sch c)) (neToList (primaryKey sch r)) in
          Done [((oq, catTable cat oq), (rel, catTable cat rel), okey ++ accs, accs, mkey)]
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
      where
        -- a hierarchy's relation is its own members' owner: an insert advances its parents' count, each parent read by
        -- its key and its count
        grows : Decl (envOf sch) KRelation -> List ((QualName, QualIdent), (QualName, QualIdent), List SqlIdent, List SqlIdent, List SqlIdent)
        grows r = case hierarchyOf sch r of
          Missing => []
          Found (q ** _) =>
            let count = [catAttribute cat (Authored $ columnName sch q.count)]
                key = map (\c => catAttribute cat (Authored $ columnName sch c)) (neToList (primaryKey sch r)) in
            [((rel, catTable cat rel), (rel, catTable cat rel), key ++ count, count, key)]
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    appendObjects : DeclPath -> RoleRef WriterRole -> List (QualName, Privileges) -> Outcome (List (DbObject ev))
    appendObjects p w pvs =
      andThen (mapOutcome concat (gatherAll familyOf pvs)) $ \fams =>
      let selects = nub (concatMap (\(o, m, oc, _, mc) => map (\c => (snd o, c)) oc ++ map (\c => (snd m, c)) mc) fams)
          updates = nub (concatMap (\(o, _, _, ac, _) => map (\c => (snd o, c)) ac) fams)
          readTables = nub (concatMap (\(o, m, _, _, _) => [o, m]) fams)
          ownerTables = nub (map (\(o, _, _, _, _) => o) fams)
          yes = ELit (LitBool True) in
      andThen (user p.declName.name) $ \pu =>
      andThen (user "append_select") $ \sel =>
      andThen (user "append") $ \app =>
      andThen (gatherAll (\(q, t) => mapOutcome (\tu => DbRlsPolicy (MkRlsPolicyObj (spell (TableConstraint tu (PolicyOf pu sel))) t ForSelect WriterRole WriterCommand w (SelectUsing yes))) (user q.name)) readTables) $ \selPolicies =>
      andThen (gatherAll (\(q, t) => mapOutcome (\tu => DbRlsPolicy (MkRlsPolicyObj (spell (TableConstraint tu (PolicyOf pu app))) t ForUpdate WriterRole WriterCommand w (UpdateUsingCheck yes yes))) (user q.name)) ownerTables) $ \updPolicies =>
      Done (map (\(t, c) => DbGrant WriterRole (GrantSelect t c w)) selects
            ++ map (\(t, c) => DbGrant WriterRole (GrantUpdate WriterWrites t c w)) updates
            ++ selPolicies ++ updPolicies)
    -- one relation's objects: its view's rows (a relation a proof admitted is one the principal reaches; one it reaches
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
    -- through a body, a release or an import holds no privilege, Access.Privileges standing its base relations for it)
    oneRelation : DeclPath -> (RoleRef ReadRole, RoleRef WriterRole) -> List (QualName, RelationPolicy (rosterOf (envOf sch)))
               -> (QualName, Privileges) -> Outcome (List (DbObject ev))
    oneRelation p rs pols (rel, pv) = case lookupAssoc rel pols of
      Found rp => case policyRows rp of
        Found rows => relationObjects cat p rs rows (rel, pv)
        Missing => Internal (MkIce InDdlAccess (Missed (LookupDecl (MkDeclPath DeclRelation rel))))
      Missing => Internal (MkIce InDdlAccess (Missed (LookupDecl (MkDeclPath DeclRelation rel))))
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    -- through a body, a release or an import holds no privilege, Access.Privileges standing its base relations for it;
    -- a stored derived relation is read as its table, under the rows Access.Views resolves for it, StoredRows).
    oneRelation : DeclPath -> (RoleRef ReadRole, RoleRef WriterRole) -> List (QualName, RelationPolicy (rosterOf (envOf sch)))
               -> (QualName, Privileges) -> Outcome (List (DbObject ev))
    oneRelation p rs pols (rel, pv) = case mapLookup policyRows (lookupAssoc rel pols) of
      Found (Found rows) => relationObjects cat p rs rows (rel, pv)
      _ => Internal (MkIce InDdlAccess (Missed (LookupDecl (MkDeclPath DeclRelation rel))))
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    principalObjects : (DeclPath, List (QualName, (RelationPolicy (rosterOf (envOf sch))))) -> Outcome (List (DbObject ev))
    principalObjects (p, pols) = case rolesOf roles p of
      Missing => Internal (MkIce InDdlAccess (Missed (LookupMember MPrincipal (SubjectDecl p))))
      Found (readRole, writerRole) =>
        let pvs = privilegesOf privileges p in
        andThen (gatherAll (oneRelation p (readRole, writerRole) pols) pvs) (\objs =>
        andThen (gatherAll (\sc => mapOutcome (\u => let i = spell (UserSchema u) in
                                     [DbGrant ReadRole (GrantUsage i readRole), DbGrant WriterRole (GrantUsage i writerRole)])
                                   (user (schemaText sc))) (usageOf privileges p)) (\typeUsage =>
          mapOutcome (\appends => concat objs ++ appends ++ concat typeUsage) (appendObjects p writerRole pvs)))
    tableOf : DbObject ev -> List QualIdent
    tableOf (DbRlsPolicy (MkRlsPolicyObj _ t _ _ _ _ _)) = [t]
    tableOf _ = []
    nubTables : List QualIdent -> List QualIdent -> List QualIdent
    nubTables _ [] = []
    nubTables seen (t :: ts) =
      if any (\u => u.schema == t.schema && u.name == t.name) seen then nubTables seen ts else t :: nubTables (t :: seen) ts
    -- The USAGE grants a principal's call parameters' types already state, each (schema, role) once.
    explicitUsage : List (DbObject ev) -> List (SqlIdent, SqlIdent)
    explicitUsage [] = []
    explicitUsage (DbGrant _ (GrantUsage sch role) :: rest) = (sch, roleIdent role) :: explicitUsage rest
    explicitUsage (_ :: rest) = explicitUsage rest
    -- USAGE on a schema to exactly the roles holding a grant on one of its tables, once each (none a parameter's type
    -- already granted).
    usage : List (SqlIdent, SqlIdent) -> List (DbObject ev) -> List (DbObject ev)
    usage _ [] = []
    usage seen (DbGrant k g :: rest) = case grantOn g of
      Found (sch, role) =>
        if any (\(a, b) => a == sch && b == roleIdent role) seen then usage seen rest
        else DbGrant k (GrantUsage sch role) :: usage ((sch, roleIdent role) :: seen) rest
      Missing => usage seen rest
      where
        grantOn : GrantObj k -> Lookup (SqlIdent, RoleRef k)
        grantOn (GrantSelect t _ r) = Found (t.schema, r)
        grantOn (GrantInsert _ t _ r) = Found (t.schema, r)
        grantOn (GrantUpdate _ t _ r) = Found (t.schema, r)
        grantOn (GrantDelete _ t r) = Found (t.schema, r)
        grantOn _ = Missing
    usage seen (_ :: rest) = usage seen rest
