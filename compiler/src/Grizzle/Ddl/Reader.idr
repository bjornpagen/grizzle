||| The installation's read-only psql surface (Bjorn's rulings of 10-11 Dec): one-off reads by people and agents under
||| the read-only psql logins the schema declares (`Layer.psqlLogin(name, principals)`, a login of its own kind, so the
||| schema is the one source of an installation's logins), whose only privileges are CONNECT on the database, EXECUTE on
||| the surface's entries of their principals' reads and USAGE on its schema; no write path. A schema that declares none
||| has no surface.
|||
||| The surface is a function of the principals' typed views (Access.Views, built once from the checked policies and
||| the logical set), so it holds exactly the reads the policies grant and keeps no list of its own. Each principal's
||| read of a relation (`ReadGranted rows`) is one entry in the reader schema, named `<principal>__<relation>`:
||| a STABLE SQL function of no argument returning every column of every row (a policy states rows alone), SECURITY DEFINER owned by the reader
||| owner. A psql caller holds no verified claim (no token reaches a psql session), so no entry takes a claim, as an
||| argument or otherwise: a psql login's principal whose read is bound to a claim is refused at generate
||| (PsqlReadClaimBound, GZ0715), naming the relation and the claim, and its entry is never made.
|||
||| The two roles' privileges are what their kinds allow: the reader owner (NOLOGIN, NOINHERIT, NOBYPASSRLS) holds
||| SELECT on exactly the columns some entry reads, USAGE on their schemas and a FOR SELECT policy USING true on their
||| tables; the psql login (LOGIN, a member of no role) holds CONNECT on the database, USAGE on the reader schema and
||| EXECUTE on the entries
||| (PUBLIC's EXECUTE revoked by each function's print). No TableWriter names either kind, so no table write privilege
||| to them can be stated. Stock PostgreSQL lets every login write large objects, which persist: EXECUTE on lo_create
||| and the other writers is PUBLIC's, and creating one checks no privilege (PostgreSQL 19's inv_create). The surface
||| closes them in three layers. Where the installer is PostgreSQL's bootstrap superuser it revokes them from PUBLIC
||| (DbPublicRevoke LargeObjectWrites), which prevents them outright; a managed administrator (PlanetScale, RDS) does not
||| own pg_catalog's functions, so its REVOKE revokes nothing and none is stated. Every psql login's sessions open their
||| transactions read-only (`default_transaction_read_only`), and each writer refuses a read-only transaction
||| (PreventCommandIfReadOnly, 25006), so no write happens by accident; the setting is the session's to change, so a
||| login that sets it back can write. And every entry reads only while the database stores no large object (the
||| reader schema's guard, `no_large_object`, a one-time filter of each entry's rows): grizzle writes none, so a stored
||| one is a breach, and every entry then refuses its call (GZ003) until the object is removed. On a primary without
||| superuser nothing stronger exists (no trigger fires on a system catalog, and an event trigger needs a superuser);
||| only a hot standby refuses every write outright. Applying the revoke to a real installation is a migration Bjorn
||| attends. A login's TEMP tables hold nothing past its session and touch no relation, and are left as PostgreSQL
||| grants them.
module Grizzle.Ddl.Reader

import Data.List
import Data.List1
import Data.Fin
import Decidable.Equality
import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.Base.Bytes
import Grizzle.PgAxiom
import Grizzle.Types
import Grizzle.Desc.Ast as Desc
import Grizzle.Name
import Grizzle.Refusal
import Grizzle.Sql.Ast
import Grizzle.Sql.PlPgSql
import Grizzle.Scalar.Sql
import Grizzle.Logical.Sql
import Grizzle.Logical.Build
import Grizzle.Ddl.Role
import Grizzle.Ddl.Function
import Grizzle.Ddl.Object
import Grizzle.Ddl.Key
import Grizzle.Access.Views
import Grizzle.Logical.Claim
import Grizzle.Logical.Expr
import Grizzle.Check.Catalogue
import Grizzle.Check.Published
import Grizzle.Schema.Env
import Grizzle.Schema.Names

%default total

-- ---------------------------------------------------------------------------------------------------------------
-- Entries

||| One principal's read of one relation, as the psql login reads it.
public export
record ReaderEntry (0 sch : CheckedSchema) where
  constructor MkReaderEntry
  principal : DeclPath
  relation : RelationIR sch
  columns : NonEmpty (Attribute (rosterOf (envOf sch)))
  constFilters : List (ConstBinding (rosterOf (envOf sch)))

ice : Fault -> Outcome a
ice f = Internal (MkIce InDdlReader f)

-- The granted columns as the relation's attributes, in the grant's order; an attribute the relation lacks is the
-- pipeline's own error (the views were built from this logical set).
grantedColumns : {sch : CheckedSchema} -> RelationIR sch -> List String -> Outcome (NonEmpty (Attribute (rosterOf (envOf sch))))
grantedColumns r cs = case attrs cs of
  Found (a :: as) => Done (MkNonEmpty a as)
  Found [] => ice (WasEmpty (EmptyOf MColumn) (SubjectRelation (relationName r)))
  Missing => ice (Missed (LookupMember MAttribute (SubjectRelation (relationName r))))
  where
    attr : String -> Lookup (Attribute (rosterOf (envOf sch)))
    attr n = findFirst (\a => attrNameText (attributeName a) == n) (attributes (relationHeading r))
    attrs : List String -> Lookup (List (Attribute (rosterOf (envOf sch))))
    attrs [] = Found []
    attrs (n :: ns) = case (attr n, attrs ns) of
      (Found a, Found as) => Found (a :: as)
      _ => Missing

||| Every read of every relation by a principal some psql login serves (`served`), one entry each, read off the
||| principals' typed views; each such read bound to a claim refused (GZ0715), every refusal gathered.
export
readerEntries : {sch : CheckedSchema} -> List DeclPath -> List (RelationIR sch) -> (PolicyViews (rosterOf (envOf sch))) -> Outcome (List (ReaderEntry sch))
readerEntries served rels views = mapOutcome concat (gatherAll principal (filter (\(p, _) => elem p served) (principalPolicies views)))
  where
    entry : DeclPath -> (QualName, (RelationPolicy (rosterOf (envOf sch)))) -> Outcome (List (ReaderEntry sch))
    entry p (q, pol) = case policyRead pol of
      NoRead => Done []
      -- a derived relation's read has no reader view in this cut: its body is the base relations', read there
      ReadThroughBody => Done []
      -- a released relation's entry is its planned read (Plan.Catalogue plannedDerivedReads), made beside these
      ReadReleased _ => Done []
      ReadThroughImport => Done []
      ReadGranted vr => case findFirst (\r => relationName r == q) rels of
        Missing => ice (Missed (LookupDecl (MkDeclPath DeclRelation q)))
        Found r => case vr of
          EveryRow => andThen (grantedColumns r (map (attrNameText . attributeName) (attributes (relationHeading r)))) (\cols => Done [MkReaderEntry p r cols []])
          ConstBound (MkNonEmpty c cs) =>
            andThen (grantedColumns r (map (attrNameText . attributeName) (attributes (relationHeading r)))) (\cols => Done [MkReaderEntry p r cols (c :: cs)])
          ClaimBound (MkNonEmpty b bs) _ =>
            Refused (neMap (\x => MkRefusal (InDescription (relationAt r)) (PsqlReadClaimBound p q (claimDeclaration x.claim) (claimField x.claim)))
                           (MkNonEmpty b bs))
          RosterBound (MkNonEmpty g gs) bs _ =>
            let MkNonEmpty c0 cs0 = g.claims
                allClaims = MkNonEmpty c0 (cs0 ++ concatMap (neToList . (.claims)) gs ++ bs) in
            Refused (neMap (\x => MkRefusal (InDescription (relationAt r)) (PsqlReadClaimBound p q (claimDeclaration x.claim) (claimField x.claim)))
                           allClaims)
    principal : (DeclPath, List (QualName, (RelationPolicy (rosterOf (envOf sch))))) -> Outcome (List (ReaderEntry sch))
    principal (p, pols) = mapOutcome concat (gatherAll (entry p) pols)

||| One principal's read of one imported relation, through its consumer barrier view in ImportsSchema.
public export
record ImportedReaderEntry (0 r : Roster) where
  constructor MkImportedReaderEntry
  principal : DeclPath
  relation : QualName
  at : JsonPath
  barrierView : QualIdent
  columns : NonEmpty (Attribute r)

||| Every imported relation read by a principal some psql login serves (`served`), derived from the bundle's checked
||| import contracts (Check.Published.barrierViews), each bound to its consumer barrier view in ImportsSchema.
export
importedEntries : (s : CheckedSchema) -> List DeclPath -> PolicyViews (rosterOf (envOf s)) -> List ImportContract
               -> Outcome (List (ImportedReaderEntry (rosterOf (envOf s))))
importedEntries s served views contracts =
  let root = schemaRoot (envOf s)
      mine = filter (\k => contractConsumer k == root) contracts in
  mapOutcome concat (gatherAll forContract mine)
  where
    principalFor : IdentName -> Lookup DeclPath
    principalFor u = mapLookup (declPath (envOf s)) (findFirst (\d => declIdent (envOf s) d == u) (declarations (envOf s) KPrincipal))

    forBarrier : (k : ImportContract) -> QualName -> JsonPath -> NonEmpty (Attribute (rosterOf (envOf s)))
              -> (u : IdentName ** BarrierViewRef u k) -> Outcome (List (ImportedReaderEntry (rosterOf (envOf s))))
    forBarrier _ q at cols (u ** bv) = case principalFor u of
      Missing => ice (Missed (LookupDecl (MkDeclPath DeclPrincipal (MkQualName (MkSchemaName (identNameText (schemaRoot (envOf s)))) (identUser u)))))
      Found p =>
        if not (elem p served) then Done []
        else case viewsOf views p of
          NoViews => ice (Missed (LookupDecl p))
          ViewsFound vf => case readGrant vf q of
            ReadThroughImport => Done [MkImportedReaderEntry p q at (barrierViewName bv) cols]
            _ => Done []

    forContract : ImportContract -> Outcome (List (ImportedReaderEntry (rosterOf (envOf s))))
    forContract k =
      let q = contractRelation k in
      case relationNamed s q of
        Missing => ice (Missed (LookupDecl (MkDeclPath DeclRelation q)))
        Found r => case attributes (Grizzle.Schema.Env.heading (envOf s) r) of
          [] => ice (WasEmpty (EmptyOf MColumn) (SubjectRelation q))
          (a :: as) => mapOutcome concat (gatherAll (forBarrier k q (declAt (envOf s) r) (MkNonEmpty a as)) (barrierViews k))

-- The claims declarations gates read, each once, in first-read order, after those already gathered.
addClaim : QualName -> List QualName -> List QualName
addClaim q qs = if elem q qs then qs else qs ++ [q]

mutual
  keyClaims : ExprKey r -> List QualName -> List QualName
  keyClaims (KClaim q _ _) acc = addClaim q acc
  keyClaims (KStamp _ _ xs) acc = keysClaims xs acc
  keyClaims (KApply _ xs) acc = keysClaims xs acc
  keyClaims (KCall _ _ ns) acc = namedClaims ns acc
  keyClaims (KAnd a b xs) acc = keysClaims xs (keyClaims b (keyClaims a acc))
  keyClaims (KOr a b xs) acc = keysClaims xs (keyClaims b (keyClaims a acc))
  keyClaims (KNot a) acc = keyClaims a acc
  keyClaims (KCond a b c) acc = keyClaims c (keyClaims b (keyClaims a acc))
  keyClaims (KIn a _ _) acc = keyClaims a acc
  keyClaims (KSumTag _ a) acc = keyClaims a acc
  keyClaims (KSumField a _ _ _) acc = keyClaims a acc
  keyClaims (KSumMake _ _ ns) acc = namedClaims ns acc
  keyClaims (KCases a arms) acc = armClaims arms (keyClaims a acc)
  keyClaims (KCol _ _) acc = acc
  keyClaims (KParam _ _) acc = acc
  keyClaims (KLit _ _) acc = acc
  keyClaims KTransactionTime acc = acc

  keysClaims : List (ExprKey r) -> List QualName -> List QualName
  keysClaims [] acc = acc
  keysClaims (x :: xs) acc = keysClaims xs (keyClaims x acc)

  namedClaims : List (NamedKey r) -> List QualName -> List QualName
  namedClaims [] acc = acc
  namedClaims (MkNamedKey _ _ x :: xs) acc = namedClaims xs (keyClaims x acc)

  armClaims : List (ArmKey r) -> List QualName -> List QualName
  armClaims [] acc = acc
  armClaims (MkArmKey _ x :: xs) acc = armClaims xs (keyClaims x acc)

||| A psql entry's proof that the relation it reads stands under no gate, which is what Plan's PsqlEntry holds
||| (`MkPsqlEntry e <$> ungatedEntry at p q e.gates`): a gated relation's entry is refused, GZ0714 GatedUnderPsql at
||| `at` (the psql login's declaration), naming the principal, the relation and the claims its gates read. A psql
||| caller's claims are its own choice, never a verified token's, so no gate, claim-reading or constant, stands in a
||| psql entry (the ruling of 14 Dec; Plan's PsqlEntry admits no gate either).
export
ungatedEntry : JsonPath -> (principal : DeclPath) -> (relation : QualName) -> (gates : List (Expr {r} [] TyBool)) -> Outcome (gates = [])
ungatedEntry _ _ _ [] = Done Refl
ungatedEntry at p q gs@(_ :: _) =
  Refused (MkNonEmpty (MkRefusal (InDescription at) (ReleaseRefused p q (GatedUnderPsql (keysClaims (map exprKey gs) [])))) [])

-- ---------------------------------------------------------------------------------------------------------------
-- Objects

user : String -> Outcome IdentName
user s = case identName s of
  IsIdentName u => Done u
  NotIdentName _ => ice (Unadmitted (AdmittedName WholeInstallation))

||| A read-only psql login the schema declares (`Layer.psqlLogin(name, principals)`), as the checked catalogue holds it:
||| its name, the principals whose policy-granted reads it reads (at least one), its connection limit, its DB-enforced
||| statement timeout in milliseconds, and its declaration's node. Made only by psqlReaders, from the catalogue, so the
||| schema is the one source of an installation's logins.
export
record PsqlReader where
  constructor MkPsqlReader
  name : IdentName
  principals : NonEmpty DeclPath
  connections : ConnLimit
  statementTimeoutMillis : Desc.PositiveInt
  at : JsonPath

||| Every psql login the checked catalogue holds.
export
psqlReaders : (s : CheckedSchema) -> Outcome (List PsqlReader)
psqlReaders s = gatherAll one (declarations (envOf s) KPsqlLogin)
  where
    one : Decl (envOf s) KPsqlLogin -> Outcome PsqlReader
    one d = Done (MkPsqlReader (declIdent (envOf s) d) (neMap (declPath (envOf s)) (psqlLoginPrincipals s d))
                    (psqlLoginConnections s d) (psqlLoginStatementTimeoutMillis s d) (declAt (envOf s) d))

-- The installation's reader owner, and a declared psql login's role, created from these objects alone.
ownerObj : RootName -> RoleObj
ownerObj root = MkRoleObj (spell (ReaderOwnerRole root)) ReaderOwnerRole ()

||| The installation's reader owner where its kind matters (a helper's EXECUTE: a released entry it runs calls one).
export
readerOwnerRef : RootName -> RoleRef ReaderOwnerRole
readerOwnerRef root = roleRef (ownerObj root)

loginObj : RootName -> PsqlReader -> RoleObj
loginObj root l = MkRoleObj (spell (PsqlLoginRole root l.name)) PsqlLoginRole (MkPsqlSession l.connections l.statementTimeoutMillis)

-- A declared psql login's role, named where its kind matters (its grants, a function's callers).
loginRef : RootName -> PsqlReader -> RoleRef PsqlLoginRole
loginRef root l = roleRef (loginObj root l)

-- The psql surface's large-object guard, in the reader schema: true while the database stores no large object, else
-- it raises LargeObjectStored (GZ003). Its select answers a row exactly when pg_largeobject_metadata holds none.
export
guardName : RootName -> QualIdent
guardName root = spellIn (ReaderSchema root) (Fixed LargeObjectGuardFn)

guardFunction : RootName -> (CatalogRender r) -> NonEmpty PsqlReader -> FunctionObj
guardFunction root cat logins =
  let stored = MkSelectStmt [] (BodySingle (MkSelectCore SelectAll (trueItem ::: []) [FromLargeObjects (catAlias cat 0) (spell (Alias 1)) (spell (Alias 2))]
                                                         NoWhere [] NoHaving)) [] NoLimit NoOffset
      unbreached = MkSelectStmt [] (BodySingle (MkSelectCore SelectAll (trueItem ::: []) [] (WhereExpr (NotExistsIn stored ::: []))
                                                             [] NoHaving)) [] NoLimit NoOffset
  in mintReaderGuard (guardName root) unbreached (roleRef (ownerObj root)) (map (loginRef root) (neToList logins))
  where
    trueItem : SelectItem 0
    trueItem = SelectExpr (ELit (LitBool True)) DerivedLabel

-- The guard's call, a conjunct of every entry's rows: no Var, so PostgreSQL evaluates it once per call (a one-time
-- filter), before the entry reads any row.
export
guardCall : {0 p : Nat} -> RootName -> SqlExpr p NotNull
guardCall root = EFnCall (Installed (Named (guardName root))) []

-- The schema of a consumer-local sum type, if `ty` is a `TySum`: `reader_owner` needs USAGE on that schema when
-- declaring an imported SRF's `RETURNS TABLE` carrying that sum type.
sumTypeSchemas : CatalogRender r -> NonEmpty (Attribute r) -> List SqlIdent
sumTypeSchemas cat columns = concatMap one (neToList columns)
  where
    one : Attribute r -> List SqlIdent
    one a = case attributeTy a of
      TySum _ => case sqlTypeOf cat.catSpell (sqlNames cat) (attributeTy a) of
        TyNamed q => [q.schema]
        _ => []
      _ => []

-- User type schemas referenced by a constant-bound reader policy's literals (enums and refinements, walking nested
-- refinements so reader_owner holds USAGE on every schema named by the entry's WHERE casts).
constTypeSchemas : {sch : CheckedSchema} -> CatalogRender (rosterOf (envOf sch)) -> List (ConstBinding (rosterOf (envOf sch))) -> List SqlIdent
constTypeSchemas cat = concatMap (\c => go (S (declarationCount (envOf sch) KRefinement)) c.ty)
  where
    go : Nat -> ScalarTy (rosterOf (envOf sch)) -> List SqlIdent
    go Z _ = []
    go (S k) t@(TyRefinement d) =
      let own = case sqlTypeOf cat.catSpell (sqlNames cat) t of { TyNamed q => [q.schema]; _ => [] } in
      own ++ go k (refinementBaseTy sch (MkDecl d))
    go (S _) t = case sqlTypeOf cat.catSpell (sqlNames cat) t of
      TyNamed q => [q.schema]
      _ => []

-- Constant policy equalities as SQL conjuncts over `alias`.
constFilterSqls : CatalogRender r -> SqlIdent -> List (ConstBinding r) -> Outcome (List (SqlExpr 0 NotNull))
constFilterSqls cat alias = gatherAll one
  where
    one : ConstBinding r -> Outcome (SqlExpr 0 NotNull)
    one x =
      mapOutcome (\lit => EBinOp OpEq (ECol alias (catAttribute cat x.attribute)) lit)
        (sqlLit cat.catSpell cat.sqlNames x.ty x.value)

-- An entry's SELECT of `columns`, each labelled as its attribute, from `source` (alias catAlias 0), where the guard
-- and any constant policy equalities hold. Imported `TySum` columns are already projected at the consumer's own sum
-- domain and codebook by `ConsumerBarrierView` (`Ddl.Published`), so every column is selected directly while
-- preserving B-tree index pushdown.
entrySelectFiltered : RootName -> CatalogRender r -> NonEmpty (Attribute r) -> (SqlIdent -> FromItem 0)
                   -> List (SqlExpr 0 NotNull) -> SelectStmt 0
entrySelectFiltered root cat columns source filters =
  let alias = catAlias cat 0
      items = neMap (\a => SelectExpr (ECol alias (catAttribute cat (attributeName a))) (Labelled (catAttribute cat (attributeName a)))) columns
  in MkSelectStmt [] (BodySingle (MkSelectCore SelectAll (toList1 items) [source alias]
                       (WhereExpr (Holds (guardCall root) ::: map Holds filters)) [] NoHaving))
                   [] NoLimit NoOffset
  where
    toList1 : NonEmpty x -> List1 x
    toList1 (MkNonEmpty x xs) = x ::: xs

-- An entry's SELECT of `columns`, each labelled as its attribute, from `source` (alias catAlias 0), every row, where the
-- guard holds.
entrySelect : RootName -> CatalogRender r -> NonEmpty (Attribute r) -> (SqlIdent -> FromItem 0) -> SelectStmt 0
entrySelect root cat columns source = entrySelectFiltered root cat columns source []
nubSchemas : List SqlIdent -> List SqlIdent -> List SqlIdent
nubSchemas _ [] = []
nubSchemas seen (s :: ss) = if elem s seen then nubSchemas seen ss else s :: nubSchemas (s :: seen) ss

-- One reader entry's built function together with the direct SELECT and reader-owner grants needed to mirror it as a
-- bare ReaderBarrierView (`WITH (security_barrier = true)` owned by `<root>__reader_owner`) when unambiguous.
record BuiltEntry where
  constructor MkBuiltEntry
  principal : DeclPath
  relation : IdentName
  fn : FunctionObj
  columns : NonEmpty SqlIdent
  viewQuery : SelectStmt 0
  reach : List (GrantObj ReaderOwnerRole)

-- An entry's function `<principal>__<relation>`: no argument, its columns as RETURNS TABLE, its SELECT, callable by the
-- declared psql logins serving its principal; refused at `at` where its name or width passes PostgreSQL's.
entryObject : (0 ax : Holds AxNameDataLen) -> AdviceMode -> RootName -> CatalogRender r -> NonEmpty PsqlReader -> JsonPath
           -> DeclPath -> QualName -> NonEmpty (Attribute r) -> SelectStmt 0 -> List (GrantObj ReaderOwnerRole) -> Outcome BuiltEntry
entryObject _ advice root cat logins at principal relation columns q reach =
  andThen (user principal.declName.name.userNameText) (\p =>
  andThen (user relation.name.userNameText) (\r =>
  andThen (callers (filter (\l => elem principal (neToList l.principals)) (neToList logins))) (\cs =>
  let names = sqlNames cat
      colIdents = neMap (catAttribute cat . attributeName) columns
      result = ResultTable (neMap (\a => MkCompositeField (catAttribute cat (attributeName a))
                                                          (sqlTypeOf cat.catSpell names (attributeTy a))) columns)
      name = spellIn (ReaderSchema root) (ReaderEntry p r)
  in if utf8Length (identText name.name) > cast pgMaxIdentifierBytes
       then Refused (MkNonEmpty (MkRefusal (InDescription at) (DerivedNameTooLong relation.name.userNameText (identText name.name))) [])
     else case decEq (length (the (List FnParam) []) + outColumns result <= 100) True of
       Yes fits => Done (MkBuiltEntry principal r (mintReader name [] result fits (roleRef (ownerObj root)) q cs advice) colIdents q reach)
       No _ => Refused (MkNonEmpty (MkRefusal (InDescription at) (NotImplemented (ReaderEntryTooWide (identText name.name)))) []))))
  where
    callers : List PsqlReader -> Outcome (NonEmpty (RoleRef PsqlLoginRole))
    callers (l :: ls) = Done (neMap (\x => loginRef root x) (MkNonEmpty l ls))
    callers [] = ice (WasEmpty (EmptyOf MPrincipal) (SubjectDecl principal))

-- A policy-granted read's function and view query: its granted columns of its table, filtered by any constant policy
-- equalities.
entryFunction : {sch : CheckedSchema} -> (0 ax : Holds AxNameDataLen) -> AdviceMode -> RootName -> (CatalogRender (rosterOf (envOf sch))) -> NonEmpty PsqlReader -> ReaderEntry sch -> Outcome BuiltEntry
entryFunction ax advice root cat logins e =
  let table = catTable cat (relationName e.relation)
      owner = roleRef (ownerObj root)
      cols = neMap (catAttribute cat . attributeName) e.columns
      usageSchemas = nubSchemas [] (table.schema :: spell (ReaderSchema root) :: constTypeSchemas cat e.constFilters)
      reach = map (\s => GrantUsage s owner) usageSchemas
              ++ map (\c => GrantSelect table c owner) (neToList cols) in
  andThen (constFilterSqls cat (catAlias cat 0) e.constFilters) $ \filters =>
  entryObject ax advice root cat logins (relationAt e.relation) e.principal (relationName e.relation) e.columns
    (entrySelectFiltered root cat e.columns (FromTable (Named table)) filters) reach

-- An imported relation's read function and view query: its columns from the consumer's ImportsSchema barrier view
-- (which already projects any imported `TySum` columns at the consumer's own sum domain and codebook).
importedFunction : (0 ax : Holds AxNameDataLen) -> AdviceMode -> RootName -> CatalogRender r -> NonEmpty PsqlReader -> ImportedReaderEntry r -> Outcome BuiltEntry
importedFunction ax advice root cat logins e =
  let owner = roleRef (ownerObj root)
      cols = neMap (catAttribute cat . attributeName) e.columns
      typeSchemas = nubSchemas [] (sumTypeSchemas cat e.columns)
      usageSchemas = nubSchemas [] (spell (ImportsSchema root) :: spell (ReaderSchema root) :: typeSchemas)
      reach = map (\s => GrantUsage s owner) usageSchemas
              ++ map (\c => GrantSelect e.barrierView c owner) (neToList cols) in
  entryObject ax advice root cat logins e.at e.principal e.relation e.columns
    (entrySelect root cat e.columns (FromTable (Named e.barrierView))) reach

||| A principal's released derived relation as Lower hands it to the surface: its principal and relation, its heading,
||| its planned read's gates and statement (Plan.Catalogue derivedReadEntry: the statement is reachable only beside its
||| gates), and each base table's attributes the statement reads (the reader owner's SELECT grants).
public export
record ReleasedRead (0 r : Roster) where
  constructor MkReleasedRead
  principal : DeclPath
  relation : QualName
  heading : List (Attribute r)
  gates : List (Expr {r} [] TyBool)
  statement : SelectStmt 0
  reads : List (QualName, List (Attribute r))

-- A released read a psql login serves, its gates proved none (ungatedEntry, the proof Plan's PsqlEntry holds): only
-- such a read becomes an entry, so no gate, and no claim, ever stands in a psql entry.
record ReleasedEntry (0 r : Roster) where
  constructor MkReleasedEntry
  read : ReleasedRead r
  login : PsqlReader
  columns : NonEmpty (Attribute r)
  0 ungated : read.gates = []

-- The released reads of the principals the psql logins serve, each refused at its login where it is gated (GZ0714
-- GatedUnderPsql); a release of a principal no psql login serves makes no psql entry.
releasedEntries : List PsqlReader -> List (ReleasedRead r) -> Outcome (List (ReleasedEntry r))
releasedEntries logins rs = mapOutcome concat (gatherAll one rs)
  where
    one : ReleasedRead r -> Outcome (List (ReleasedEntry r))
    one x = case findFirst (\l => elem x.principal (neToList l.principals)) logins of
      Missing => Done []
      Found l => andThen (ungatedEntry l.at x.principal x.relation x.gates) (\none => case x.heading of
        (a :: as) => Done [MkReleasedEntry x l (MkNonEmpty a as) none]
        [] => ice (WasEmpty (EmptyOf MColumn) (SubjectRelation x.relation)))

-- A released read's function and view query: its heading over its planned, ungated statement, which the reader owner runs.
releasedFunction : (0 ax : Holds AxNameDataLen) -> AdviceMode -> RootName -> CatalogRender r -> NonEmpty PsqlReader -> ReleasedEntry r
                -> Outcome BuiltEntry
releasedFunction ax advice root cat logins e =
  let owner = roleRef (ownerObj root)
      internals = spell (InternalsSchema root)
      usesInternals = any (\k => case k of { FunctionKey qc => qc.schema == catalogName internals; _ => False })
                          (objectRefs (selectRefs e.read.statement []))
      schemas = nubSchemas [] (map (\(q, _) => (catTable cat q).schema) e.read.reads
                               ++ [spell (ReaderSchema root)]
                               ++ (if usesInternals then [internals] else []))
      selects = concatMap (\(q, as) => map (\a => GrantSelect (catTable cat q) (catAttribute cat (attributeName a)) owner) as) e.read.reads
      reach = map (\s => GrantUsage s owner) schemas ++ selects in
  entryObject ax advice root cat logins e.login.at e.read.principal e.read.relation e.columns
    (entrySelect root cat e.columns (FromSubquery NonLateral e.read.statement)) reach

-- Read-only barrier views `"<relation>"` in the reader schema owned by `<root>__reader_owner` (`WITH (security_barrier = true)`,
-- no `security_invoker`), querying the base table, consumer barrier view, or released subquery directly with
-- `WHERE no_large_object()`, with column-level SELECT granted to each single-principal psql login serving `principal`.
-- Because the view does not wrap a `SECURITY DEFINER SET ...` SRF, PostgreSQL pushes leakproof predicates into B-tree
-- indexes (including through ConsumerBarrierView -> SourceBarrierView for cross-installation imports) while keeping
-- `information_schema.table_privileges` empty. Emitted only when at least one single-principal login serves `principal`
-- and no other such entry shares `<relation>`, so bare names never collide or blur two principals' policies.
bareViewObjects : RootName -> NonEmpty PsqlReader -> List BuiltEntry -> List (DbObject ev)
bareViewObjects root logins built =
  let singleLogins = filter isSingle (neToList logins)
      withReaders = concatMap (candidate singleLogins) built
      counts = foldl (\m, (e, _) => insertWithMap (+) e.relation (the Nat 1) m) emptyMap withReaders
  in concatMap (emit counts) withReaders
  where
    isSingle : PsqlReader -> Bool
    isSingle l = case l.principals of
      MkNonEmpty _ [] => True
      MkNonEmpty _ (_ :: _) => False

    candidate : List PsqlReader -> BuiltEntry -> List (BuiltEntry, NonEmpty (RoleRef PsqlLoginRole))
    candidate singleLogins e = case map (loginRef root) (filter (\l => neHead l.principals == e.principal) singleLogins) of
      [] => []
      (r :: rs) => [(e, MkNonEmpty r rs)]

    uniqueName : TotalMap IdentName Nat -> IdentName -> Bool
    uniqueName counts rel = case lookupMap rel counts of
      Found 1 => True
      _ => False

    emit : TotalMap IdentName Nat -> (BuiltEntry, NonEmpty (RoleRef PsqlLoginRole)) -> List (DbObject ev)
    emit counts (e, readers) =
      if not (uniqueName counts e.relation) then []
      else
        let viewName = spellIn (ReaderSchema root) (UserRelation e.relation)
            view = DbView (MkViewObj viewName ReaderBarrierView Barriered (ReaderOwns (roleRef (ownerObj root)) e.reach) e.viewQuery absurd)
            grants = concatMap (\reader => map (\col => DbGrant PsqlLoginRole (GrantSelect viewName col reader)) (neToList e.columns)) (neToList readers)
        in view :: grants

-- The tables the entries read, each with the columns some entry reads there (its grant to the reader owner): a
-- policy-granted entry its granted columns of its table, a released one every column its planned statement reads.
readColumns : {sch : CheckedSchema} -> (CatalogRender (rosterOf (envOf sch))) -> List (ReaderEntry sch) -> List (ReleasedEntry (rosterOf (envOf sch)))
           -> List (QualName, List SqlIdent)
readColumns cat entries released =
  let (revOrder, byRel) =
        foldl add (the (List QualName) [], the (TotalMap QualName (TotalMap SqlIdent (), List SqlIdent)) emptyMap)
          (map (\e => (relationName e.relation, spelled (neToList e.columns))) entries
            ++ concatMap (\e => map (\(q, as) => (q, spelled as)) e.read.reads) released) in
  concatMap (\q => case lookupMap q byRel of
    Found (_, revCols) => [(q, reverse revCols)]
    Missing => []) (reverse revOrder)
  where
    spelled : List (Attribute (rosterOf (envOf sch))) -> List SqlIdent
    spelled = map (catAttribute cat . attributeName)
    addCols : (TotalMap SqlIdent (), List SqlIdent) -> List SqlIdent -> (TotalMap SqlIdent (), List SqlIdent)
    addCols acc [] = acc
    addCols (seen, revCs) (y :: ys) =
      if memberMap y seen then addCols (seen, revCs) ys
      else addCols (insertMap y () seen, y :: revCs) ys
    add : (List QualName, TotalMap QualName (TotalMap SqlIdent (), List SqlIdent))
       -> (QualName, List SqlIdent)
       -> (List QualName, TotalMap QualName (TotalMap SqlIdent (), List SqlIdent))
    add (revOrd, m) (q, cols) = case lookupMap q m of
      Found cur => (revOrd, insertMap q (addCols cur cols) m)
      Missing => (q :: revOrd, insertMap q (addCols (emptyMap, []) cols) m)

||| The large-object revoke an installer can make take effect: the bootstrap superuser's REVOKE of PUBLIC's EXECUTE on
||| every large-object writer; none from a managed administrator, whose REVOKE on pg_catalog revokes nothing (WARNING
||| 01006), so its surface stands on the read-only sessions and the guard alone.
catalogRevokes : InstallerPrivilege -> List (DbObject ev)
catalogRevokes installer = case catalogReach installer of
  CatalogRevocable authority => [ DbPublicRevoke authority LargeObjectWrites ]
  CatalogOutOfReach => []

||| A surface's objects from its entries (readerObjects reads them off the principals' typed views and import contracts):
||| the reader schema, the reader owner and each declared psql login (its sessions read-only with its declared
||| statement_timeout), the large-object revoke where the installer can make it take effect, each table's SELECT and
||| FOR SELECT policy for the reader owner (with USAGE on its schema, on the imports schema when imported entries exist,
||| and on the reader schema), each imported consumer barrier view's SELECT for the reader owner, CONNECT on the database
||| and USAGE on the reader schema for each login, the large-object guard, each entry's function, and each unambiguous
||| bare ReaderBarrierView with column-level SELECT for its single-principal psql logins.
surfaceWith : {sch : CheckedSchema} -> (0 ax : Holds AxNameDataLen) -> InstallerPrivilege -> AdviceMode -> RootName
           -> (CatalogRender (rosterOf (envOf sch))) -> NonEmpty PsqlReader
           -> List (ReaderEntry sch) -> List (ImportedReaderEntry (rosterOf (envOf sch)))
           -> List (ReleasedEntry (rosterOf (envOf sch)))
           -> Outcome (List (DbObject ev))
surfaceWith ax installer advice root cat logins entries imported released =
  andThen (gatherAll (entryFunction ax advice root cat logins) entries) (\granted =>
  andThen (gatherAll (importedFunction ax advice root cat logins) imported) (\fromImports =>
  andThen (gatherAll (releasedFunction ax advice root cat logins) released) (\declassified =>
  let built = granted ++ fromImports ++ declassified
      fns = map (.fn) built
      views = bareViewObjects root logins built
      columns = readColumns cat entries released
      owner = roleRef (ownerObj root)
      importSelects = map (\(v, c) => DbGrant ReaderOwnerRole (GrantSelect v c owner))
                        (nubSelects (concatMap (\e => map (\a => (e.barrierView, catAttribute cat (attributeName a))) (neToList e.columns)) imported)) in
  andThen (user "psql") (\pu =>
  andThen (user "reader") (\ru =>
  andThen (gatherAll (tableObjects pu ru) columns) (\perTable =>
  let schema = spell (ReaderSchema root)
      importSchemas = case imported of { [] => []; _ :: _ => [spell (ImportsSchema root)] }
      importTypeSchemas = concatMap (sumTypeSchemas cat . (.columns)) imported
      constSchemas = concatMap (constTypeSchemas cat . (.constFilters)) entries
      schemas = nubSchemas [] (map (\(q, _) => (catTable cat q).schema) columns ++ importSchemas ++ importTypeSchemas ++ constSchemas ++ [schema])
      roles = map (loginObj root) (neToList logins)
  in Done ([ DbSchema schema, DbRole (ownerObj root) ] ++ map DbRole roles
           ++ catalogRevokes installer
           ++ map (\s => DbGrant ReaderOwnerRole (GrantUsage s owner)) schemas
           ++ concat perTable
           ++ importSelects
           ++ concatMap (\l => [ DbGrant PsqlLoginRole (GrantConnect (loginRef root l))
                               , DbGrant PsqlLoginRole (GrantUsage schema (loginRef root l)) ]) (neToList logins)
           ++ [ DbFunction (guardFunction root cat logins) ]
           ++ map DbFunction fns
           ++ views)))))))
  where
    nubSelects : List (QualIdent, SqlIdent) -> List (QualIdent, SqlIdent)
    nubSelects xs = reverse (fst (foldl (\(acc, seen), x =>
      if memberMap x seen then (acc, seen) else (x :: acc, insertMap x () seen))
      (the (List (QualIdent, SqlIdent)) [], the (TotalMap (QualIdent, SqlIdent) ()) emptyMap) xs))
    -- A table's SELECT on the columns entries read and its FOR SELECT policy, both the reader owner's; the policy is
    -- named `psql__reader__policy` in the table's own namespace (no principal's policy is: their operations are the
    -- program operations, never `reader`).
    tableObjects : IdentName -> IdentName -> (QualName, List SqlIdent) -> Outcome (List (DbObject ev))
    tableObjects pu ru (q, []) = ice (WasEmpty (EmptyOf MColumn) (SubjectRelation q))
    tableObjects pu ru (q, c :: cs) =
      andThen (user q.name.userNameText) (\t =>
      let table = catTable cat q
          owner = roleRef (ownerObj root) in
      Done (map (\col => DbGrant ReaderOwnerRole (GrantSelect table col owner)) (c :: cs)
           ++ [ DbRlsPolicy (MkRlsPolicyObj (spell (TableConstraint t (PolicyOf pu ru))) table ForSelect ReaderOwnerRole
                                            ReadsAsReaderOwner owner (SelectUsing (ELit (LitBool True)))) ]))

||| A surface's objects from its entries, by the psql logins the schema declares: none without one; with some, the
||| surface under the installer the installation states (a deployment fact). Only the entries of a declared login's
||| principals are made.
export
surfaceObjects : {sch : CheckedSchema} -> (0 ax : Holds AxNameDataLen) -> List PsqlReader -> InstallerPrivilege -> AdviceMode -> RootName
              -> (CatalogRender (rosterOf (envOf sch))) -> List (ReaderEntry sch) -> List (ImportedReaderEntry (rosterOf (envOf sch)))
              -> List (ReleasedEntry (rosterOf (envOf sch))) -> Outcome (List (DbObject ev))
surfaceObjects _ [] _ _ _ _ _ _ _ = Done []
surfaceObjects ax (l :: ls) installer advice root cat entries imported released =
  surfaceWith ax installer advice root cat (MkNonEmpty l ls)
    (filter (\e => any (\x => elem e.principal (neToList x.principals)) (l :: ls)) entries)
    (filter (\e => any (\x => elem e.principal (neToList x.principals)) (l :: ls)) imported)
    released

||| The read-only psql surface's objects, its entries read off the principals' typed views and import contracts, by the
||| psql logins the checked catalogue holds and the installation's installer, with an entry for each released read
||| (`released`, the planned catalogue's) and each imported relation offered to a served principal (`contracts`, the
||| bundle's). A schema that declares no psql login has no surface, and its entries are not derived.
export
readerObjects : (s : CheckedSchema) -> InstallerPrivilege -> AdviceMode -> (CatalogRender (rosterOf (envOf s))) -> List (RelationIR s)
             -> (PolicyViews (rosterOf (envOf s))) -> List (ReleasedRead (rosterOf (envOf s))) -> List ImportContract
             -> Outcome (List (DbObject ev))
readerObjects s installer advice cat rels views released contracts = andThen (psqlReaders s) (\logins => case logins of
  [] => Done []
  _ => let served = concatMap (\l => neToList l.principals) logins in
       andThen (readerEntries served rels views) (\entries =>
       andThen (importedEntries s served views contracts) (\imported =>
       andThen (releasedEntries logins released) (\rels' =>
         surfaceObjects (schemaAxiom s AxNameDataLen) logins installer advice (schemaRoot (envOf s)) cat entries imported rels'))))
