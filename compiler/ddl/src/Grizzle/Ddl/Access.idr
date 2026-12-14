||| The publisher side of a publication (XINST): the provider projection a consumer reads, and the one grant across
||| installations. A projection is built only from Access.Published's proof for the publication's heading, so it reads
||| exactly the published columns of exactly the published relation. It is an owner-rights view
||| (Ddl.Object.ProviderViewObj, security_barrier, no security_invoker) owned by the publisher principal's own read role,
||| so that role's RLS policies hold at run time for every row a consumer reads, and a revocation in the publisher's
||| policy takes effect at once. The one grant to another installation's role is SELECT on that view's published
||| columns, built only from a projection: no grant across installations names a base table.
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
import Grizzle.Logical.Build
import Grizzle.Refusal
import Grizzle.Ddl.Role
import Grizzle.Ddl.Object
import Grizzle.Access.Views
import Grizzle.Access.Published
import Grizzle.Migrate.Installation
import Grizzle.Migrate.Published

%default total

||| A read edge's published heading: its relation and exactly the published attributes.
export
edgeHeading : ReadEdge -> Heading
edgeHeading e = withReadEdge e (\_, _, _, h, _ => h)

||| Why no projection is built: the publication's binding is refused (Migrate.Published), or the holder of the
||| publisher's policy has no grizzle role (the pipeline's error: every principal has one).
public export
data ProjectionError = BindingRefused PublicationError | NoRoleOf DeclPath

||| One publication's provider view and its binding. Built only by `providerProjection`.
export
data ProviderProjection : Type where
  MkProviderProjection : ProviderViewObj -> Binding -> ProviderProjection

||| The projection of `edge`'s heading, from the publisher's proof that `holder` may read it at every row: the view
||| `SELECT <published columns> FROM <the relation's table>` at the binding's source name, owned by `holder`'s read role.
export
providerProjection : CatalogRender -> DdlRoles -> (edge : ReadEdge) -> (holder : DeclPath)
                  -> (0 ok : PublishedWithin views holder (edgeHeading edge)) -> Either ProjectionError ProviderProjection
providerProjection cat roles edge holder _ = case (bindRead edge, rolesOf roles holder) of
  (Left why, _) => Left (BindingRefused why)
  (_, Missing) => Left (NoRoleOf holder)
  (Right b, Found (owner, _)) =>
    let h = edgeHeading edge
        rel = spell (Alias 0)
        item = \a => let col = catAttribute cat a.attributeName in SelectExpr (ECol rel col) (Labelled col) in
    case h.attributes of
      [] => Left (BindingRefused (EmptyProjection h.relation))
      (a :: as) =>
        Right (MkProviderProjection
                 (MkProviderViewObj (sourceName b)
                    (MkSelectStmt False []
                       (BodySingle (MkSelectCore SelectAll (item a ::: map item as) [FromTable (catTable cat h.relation) rel]
                                      NoWhere [] NoHaving))
                       [] NoLimit NoOffset NoRowLock)
                    owner)
                 b)

||| The provider view a projection installs.
export
providerView : ProviderProjection -> ProviderViewObj
providerView (MkProviderProjection v _) = v

||| The one grant across installations: SELECT on the provider view's published columns to the consumer's reader role.
export
publishedGrant : ProviderProjection -> GrantObj ReadRole
publishedGrant (MkProviderProjection v b) = GrantSelect v.name (readColumns b) (readerRole b)

-- ---------------------------------------------------------------------------------------------------------------
-- The installation's authority: grants, row security and policies, from the principals' typed views

-- A view's rows as a policy's condition: every row is `true`. A claim-bound view is not printed yet (its accessor
-- of the caller's claims is the lowering's): refused by name.
rowsCondition : ViewRows -> Outcome (SqlExpr NotNull)
rowsCondition EveryRow = Done (ELit (LitBool True))
rowsCondition (ClaimBound _) =
  Refused (MkNonEmpty (MkRefusal (InDescription []) (NotImplemented "row security for a claim-bound policy")) [])

user : String -> Outcome UserName
user s = case userName s of
  IsUserName u => Done u
  NotUserName _ _ => Internal (MkIce ("Ddl.Access: not a name the checker admits: " ++ s))

-- One relation policy's objects for one principal: each granted operation's grant to the role that runs it (a read to
-- the read role, and to the writer role whose functions read; a write to the writer role) and its policy, named
-- `<principal>__<operation>__policy` in the table's own namespace (a read's policy for the writer role is its
-- `writer_select`).
relationObjects : CatalogRender -> List RelationIR -> DeclPath -> (RoleRef ReadRole, RoleRef WriterRole)
               -> (QualName, RelationPolicy) -> Outcome (List (DbObject lockEv))
relationObjects cat rels principal (readRole, writerRole) (rel, pol) =
  let table = catTable cat rel
      cols = \ns => map (catAttribute cat) ns in
  andThen (user rel.name) $ \t =>
  andThen (user principal.declName.name) $ \p =>
  let policyName = \op => andThen (user op) (\o => Done (spell (TableConstraint t (PolicyOf p o)))) in
  andThen (reads policyName table cols) $ \r =>
  andThen (inserts policyName table) $ \i =>
  andThen (updates policyName table cols) $ \u =>
  mapOutcome (\d => r ++ i ++ u ++ d) (deletes policyName table)
  where
    allColumns : List SqlIdent
    allColumns = case findFirst (\ri => ri.relName == rel) rels of
      Found ri => map (\a => catAttribute cat a.attributeName) (attributes ri.relHeading)
      Missing => []
    nonEmpty : List SqlIdent -> Outcome (NonEmpty SqlIdent)
    nonEmpty (c :: cs) = Done (MkNonEmpty c cs)
    nonEmpty [] = Internal (MkIce ("Ddl.Access: a grant of no column on " ++ rel.name))
    reads : (String -> Outcome SqlIdent) -> QualIdent -> (List String -> List SqlIdent) -> Outcome (List (DbObject lockEv))
    reads name table cols = case policyRead pol of
      NoRead => Done []
      ReadGranted cs rows =>
        andThen (nonEmpty (cols cs)) $ \grant =>
        andThen (rowsCondition rows) $ \cond =>
        andThen (name "select") $ \n =>
        andThen (name "writer_select") $ \wn =>
        Done [ DbGrant ReadRole (GrantSelect table grant readRole)
             , DbGrant WriterRole (GrantSelect table grant writerRole)
             , DbRlsPolicy (MkRlsPolicyObj n table ForSelect ReadRole ReadsAsRead readRole (SelectUsing cond))
             , DbRlsPolicy (MkRlsPolicyObj wn table ForSelect WriterRole WriterCommand writerRole (SelectUsing cond)) ]
    inserts : (String -> Outcome SqlIdent) -> QualIdent -> Outcome (List (DbObject lockEv))
    inserts name table = case policyInsert pol of
      NoInsert => Done []
      InsertGranted rows =>
        andThen (nonEmpty allColumns) $ \grant =>
        andThen (rowsCondition rows) $ \cond =>
        andThen (name "insert") $ \n =>
        Done [ DbGrant WriterRole (GrantInsert WriterWrites table grant writerRole)
             , DbRlsPolicy (MkRlsPolicyObj n table ForInsert WriterRole WriterCommand writerRole (InsertCheck cond)) ]
    updates : (String -> Outcome SqlIdent) -> QualIdent -> (List String -> List SqlIdent) -> Outcome (List (DbObject lockEv))
    updates name table cols = case policyUpdate pol of
      NoUpdate => Done []
      UpdateGranted v =>
        andThen (nonEmpty (cols v.cols)) $ \grant =>
        andThen (rowsCondition v.oldRows) $ \old =>
        andThen (rowsCondition v.newRows) $ \new =>
        andThen (name "update") $ \n =>
        Done [ DbGrant WriterRole (GrantUpdate WriterWrites table grant writerRole)
             , DbRlsPolicy (MkRlsPolicyObj n table ForUpdate WriterRole WriterCommand writerRole (UpdateUsingCheck old new)) ]
    deletes : (String -> Outcome SqlIdent) -> QualIdent -> Outcome (List (DbObject lockEv))
    deletes name table = case policyDelete pol of
      NoDelete => Done []
      DeleteGranted rows =>
        andThen (rowsCondition rows) $ \cond =>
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
authorityObjects : CatalogRender -> List RelationIR -> DdlRoles -> PolicyViews -> Outcome (List (DbObject lockEv))
authorityObjects cat rels roles views =
  andThen (gatherAll principalObjects (principalPolicies views)) $ \per =>
  let objs = concat per
      tables = nubTables [] (concatMap tableOf objs) in
  Done (map DbRlsEnable tables ++ usage [] objs ++ objs)
  where
    principalObjects : (DeclPath, List (QualName, RelationPolicy)) -> Outcome (List (DbObject lockEv))
    principalObjects (p, pols) = case rolesOf roles p of
      Missing => Internal (MkIce ("Ddl.Access: principal " ++ p.declName.name ++ " has no grizzle role"))
      Found rs => mapOutcome concat (gatherAll (relationObjects cat rels p rs) pols)
    tableOf : DbObject lockEv -> List QualIdent
    tableOf (DbRlsPolicy (MkRlsPolicyObj _ t _ _ _ _ _)) = [t]
    tableOf _ = []
    nubTables : List QualIdent -> List QualIdent -> List QualIdent
    nubTables _ [] = []
    nubTables seen (t :: ts) =
      if any (\u => u.schema == t.schema && u.name == t.name) seen then nubTables seen ts else t :: nubTables (t :: seen) ts
    -- USAGE on a schema to exactly the roles holding a grant on one of its tables, once each.
    usage : List (SqlIdent, SqlIdent) -> List (DbObject lockEv) -> List (DbObject lockEv)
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
