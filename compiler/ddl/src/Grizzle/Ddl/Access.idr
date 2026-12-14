||| The installation's authority: every grant, row security enable and policy the checked policies state, built from
||| the principals' typed views (Access.Views), so the database enforces exactly the views the access proofs are decided
||| against.
module Grizzle.Ddl.Access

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
import Grizzle.Scalar.Sql
import Grizzle.Ddl.Claims
import Grizzle.Ddl.Outcomes

%default total

-- ---------------------------------------------------------------------------------------------------------------
-- The installation's authority: grants, row security and policies, from the principals' typed views

-- A view's rows as a policy's condition on one claims side: every row is `true`; a claim-bound view's rows are those
-- whose every bound column equals its claim's accessor on the side of the role the policy is for (Ddl.Claims), so a
-- missing claim raises in its accessor and never reads as every row.
rowsCondition : (CatalogRender r) -> ClaimSide -> (ViewRows r) -> Outcome (SqlExpr 0 NotNull)
rowsCondition _ _ EveryRow = Done (ELit (LitBool True))
rowsCondition cat side (ClaimBound (MkNonEmpty b bs)) = Done (foldl (\acc, x => EBinOp OpAnd acc (bound x)) (bound b) bs)
  where
    -- the claim's folds, outermost first, spelled as every statement spells them (Scalar.Sql)
    folded : List ClaimFold -> SqlExpr 0 NotNull -> SqlExpr 0 NotNull
    folded [] e = e
    folded (FoldLowerAscii :: fs) e = lowerAsciiSql (folded fs e)
    folded (FoldLowercase :: fs) e = lowercaseSql (folded fs e)
    bound : (ClaimBinding r) -> SqlExpr 0 NotNull
    bound x = EBinOp OpEq (EUnqualCol (catAttribute cat x.attribute)) (folded x.folds (accessorCall (cat.sqlNames.root) side x.claim))

user : String -> Outcome UserName
user s = case userName s of
  IsUserName u => Done u
  NotUserName _ _ => Internal (MkIce InDdlAccess (Unadmitted (AdmittedName WholeInstallation)))

-- One relation policy's objects for one principal: each granted operation's grant to the role that runs it (a read to
-- the read role, and to the writer role whose functions read; a write to the writer role) and its policy, named
-- `<principal>__<operation>__policy` in the table's own namespace (a read's policy for the writer role is its
-- `writer_select`).
relationObjects : {sch : CheckedSchema} -> (CatalogRender (rosterOf (envOf sch))) -> List (RelationIR sch) -> DeclPath -> (RoleRef ReadRole, RoleRef WriterRole)
               -> (QualName, RelationPolicy (rosterOf (envOf sch))) -> Outcome (List (DbObject ev))
relationObjects cat rels principal (readRole, writerRole) (rel, pol) =
  let table = catTable cat rel
      cols = \ns => traverseO (\n => mapOutcome (catAttribute cat . Authored) (user n)) ns in
  andThen (user rel.name) $ \t =>
  andThen (user principal.declName.name) $ \p =>
  let policyName = \op => andThen (user op) (\o => Done (spell (TableConstraint t (PolicyOf p o)))) in
  andThen (reads policyName table cols) $ \r =>
  andThen (inserts policyName table) $ \i =>
  andThen (updates policyName table cols) $ \u =>
  mapOutcome (\d => r ++ i ++ u ++ d) (deletes policyName table)
  where
    allColumns : List SqlIdent
    allColumns = case findFirst (\ri => relationName ri == rel) rels of
      Found ri => map (\a => catAttribute cat a.attributeName) (attributes (relationHeading ri))
      Missing => []
    nonEmpty : List SqlIdent -> Outcome (NonEmpty SqlIdent)
    nonEmpty (c :: cs) = Done (MkNonEmpty c cs)
    nonEmpty [] = Internal (MkIce InDdlAccess (WasEmpty (EmptyOf MColumn) (SubjectRelation rel)))
    reads : (String -> Outcome SqlIdent) -> QualIdent -> (List String -> Outcome (List SqlIdent)) -> Outcome (List (DbObject ev))
    reads name table cols = case policyRead pol of
      NoRead => Done []
      -- a derived relation's rows are read through its body, under the base relations' own grants: no object
      ReadThroughBody _ => Done []
      -- a released relation is read through the reader owner's entry alone (Ddl.Reader): no object here
      ReadReleased _ => Done []
      -- an import is read through its barrier view (Ddl.Published): no object here
      ReadThroughImport _ => Done []
      ReadGranted cs rows =>
        andThen (andThen (cols cs) nonEmpty) $ \grant =>
        andThen (rowsCondition cat ReaderClaims rows) $ \cond =>
        andThen (rowsCondition cat WriterClaims rows) $ \wcond =>
        andThen (name "select") $ \n =>
        andThen (name "writer_select") $ \wn =>
        Done (concatMap (\c => [ DbGrant ReadRole (GrantSelect table c readRole)
                               , DbGrant WriterRole (GrantSelect table c writerRole) ]) (neToList grant)
              ++ [ DbRlsPolicy (MkRlsPolicyObj n table ForSelect ReadRole ReadsAsRead readRole (SelectUsing cond))
                 , DbRlsPolicy (MkRlsPolicyObj wn table ForSelect WriterRole WriterCommand writerRole (SelectUsing wcond)) ])
    inserts : (String -> Outcome SqlIdent) -> QualIdent -> Outcome (List (DbObject ev))
    inserts name table = case policyInsert pol of
      NoInsert => Done []
      InsertGranted rows =>
        andThen (nonEmpty allColumns) $ \grant =>
        andThen (rowsCondition cat WriterClaims rows) $ \cond =>
        andThen (name "insert") $ \n =>
        Done (map (\c => DbGrant WriterRole (GrantInsert WriterWrites table c writerRole)) (neToList grant)
              ++ [ DbRlsPolicy (MkRlsPolicyObj n table ForInsert WriterRole WriterCommand writerRole (InsertCheck cond)) ])
    updates : (String -> Outcome SqlIdent) -> QualIdent -> (List String -> Outcome (List SqlIdent)) -> Outcome (List (DbObject ev))
    updates name table cols = case policyUpdate pol of
      NoUpdate => Done []
      UpdateGranted v =>
        andThen (andThen (cols v.cols) nonEmpty) $ \grant =>
        andThen (rowsCondition cat WriterClaims v.oldRows) $ \old =>
        andThen (rowsCondition cat WriterClaims v.newRows) $ \new =>
        andThen (name "update") $ \n =>
        Done (map (\c => DbGrant WriterRole (GrantUpdate WriterWrites table c writerRole)) (neToList grant)
              ++ [ DbRlsPolicy (MkRlsPolicyObj n table ForUpdate WriterRole WriterCommand writerRole (UpdateUsingCheck old new)) ])
    deletes : (String -> Outcome SqlIdent) -> QualIdent -> Outcome (List (DbObject ev))
    deletes name table = case policyDelete pol of
      NoDelete => Done []
      DeleteGranted rows =>
        andThen (rowsCondition cat WriterClaims rows) $ \cond =>
        andThen (name "delete") $ \n =>
        Done [ DbGrant WriterRole (GrantDelete WriterWrites table writerRole)
             , DbRlsPolicy (MkRlsPolicyObj n table ForDelete WriterRole WriterCommand writerRole (DeleteUsing cond)) ]

||| The installation's authority objects, from its principals' typed views (Access.Views, the views every access proof
||| is decided against): for each principal and relation, its granted operations' grants to its read and writer roles
||| and one row security policy each; USAGE on each schema those relations live in to each role holding a grant there;
||| and row security enabled on every relation a policy governs. A grant or policy exists exactly where a checked
||| policy grants, so the database enforces the views the proofs assume. The roles themselves and their memberships are
||| the installation DDL's (N-EMIT's), named by Ddl.Role.
export
authorityObjects : {sch : CheckedSchema} -> (CatalogRender (rosterOf (envOf sch))) -> List (RelationIR sch) -> DdlRoles -> (PolicyViews (rosterOf (envOf sch))) -> Outcome (List (DbObject ev))
authorityObjects cat rels roles views =
  andThen (gatherAll principalObjects (principalPolicies views)) $ \per =>
  let objs = concat per
      tables = nubTables [] (concatMap tableOf objs) in
  Done (map DbRlsEnable tables ++ usage [] objs ++ objs)
  where
    -- a family's members a principal inserts: its writer's functions advance their owners, each owner's key and
    -- accumulators read and its accumulators updated, and read the members' keys (the new members), under policies of
    -- their own (`<principal>__append_select__policy`, `<principal>__append__policy`): the accumulators no caller writes
    -- a policy that appends or removes members: an insert or a delete
    changesMembers : (RelationPolicy (rosterOf (envOf sch))) -> Bool
    changesMembers pol = case (policyInsert pol, policyDelete pol) of
      (InsertGranted _, _) => True
      (_, DeleteGranted _) => True
      _ => False
    appendObjects : DeclPath -> (RoleRef ReadRole, RoleRef WriterRole) -> (QualName, (RelationPolicy (rosterOf (envOf sch)))) -> Outcome (List (DbObject ev))
    appendObjects p (_, w) (rel, pol) = case changesMembers pol of
     True => case relationNamed sch rel of
      Missing => Internal (MkIce InDdlAccess (Missed (LookupDecl (MkDeclPath DeclRelation rel))))
      Found r => case sequenceOf sch r of
        Missing => Done []
        Found sq =>
          let ot = catTable cat (declName (envOf sch) sq.owner)
              mt = catTable cat rel
              accs = catAttribute cat (Authored $ columnName sch sq.count) :: map (\f => catAttribute cat (Authored $ columnName sch f.end)) (foldsOver sch sq)
              okey = map (\c => catAttribute cat (Authored $ columnName sch c)) (neToList (primaryKey sch sq.owner))
              mkey = map (\c => catAttribute cat (Authored $ columnName sch c)) (neToList (primaryKey sch r))
              yes = ELit (LitBool True) in
          andThen (user p.declName.name) $ \pu =>
          andThen (user (declName (envOf sch) sq.owner).name) $ \ou =>
          andThen (user rel.name) $ \mu =>
          andThen (user "append_select") $ \sel =>
          andThen (user "append") $ \app =>
          Done (map (\c => DbGrant WriterRole (GrantSelect ot c w)) (okey ++ accs)
                ++ map (\c => DbGrant WriterRole (GrantUpdate WriterWrites ot c w)) accs
                ++ map (\c => DbGrant WriterRole (GrantSelect mt c w)) mkey
                ++ [ DbRlsPolicy (MkRlsPolicyObj (spell (TableConstraint ou (PolicyOf pu sel))) ot ForSelect WriterRole WriterCommand w (SelectUsing yes))
                   , DbRlsPolicy (MkRlsPolicyObj (spell (TableConstraint ou (PolicyOf pu app))) ot ForUpdate WriterRole WriterCommand w (UpdateUsingCheck yes yes))
                   , DbRlsPolicy (MkRlsPolicyObj (spell (TableConstraint mu (PolicyOf pu sel))) mt ForSelect WriterRole WriterCommand w (SelectUsing yes)) ])
     False => Done []
    principalObjects : (DeclPath, List (QualName, (RelationPolicy (rosterOf (envOf sch))))) -> Outcome (List (DbObject ev))
    principalObjects (p, pols) = case rolesOf roles p of
      Missing => Internal (MkIce InDdlAccess (Missed (LookupMember MPrincipal (SubjectDecl p))))
      Found rs => andThen (gatherAll (relationObjects cat rels p rs) pols) (\objs =>
                    mapOutcome (\appends => concat objs ++ concat appends) (gatherAll (appendObjects p rs) pols))
    tableOf : DbObject ev -> List QualIdent
    tableOf (DbRlsPolicy (MkRlsPolicyObj _ t _ _ _ _ _)) = [t]
    tableOf _ = []
    nubTables : List QualIdent -> List QualIdent -> List QualIdent
    nubTables _ [] = []
    nubTables seen (t :: ts) =
      if any (\u => u.schema == t.schema && u.name == t.name) seen then nubTables seen ts else t :: nubTables (t :: seen) ts
    -- USAGE on a schema to exactly the roles holding a grant on one of its tables, once each.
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
