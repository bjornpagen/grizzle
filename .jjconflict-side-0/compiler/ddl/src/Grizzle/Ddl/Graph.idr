module Grizzle.Ddl.Graph

-- The DDL object graph: each object's key (Ddl.Key) and the objects its CREATE resolves at creation time (objDeps),
-- which Ddl.Plan orders a fresh install by and Migrate.Graph diffs by.

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
import Data.List
import Data.List1
=======
import Data.Vect
import Data.List1
import Data.List
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Name
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import Data.Vect
import Data.List1
import Data.List
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Name
import Grizzle.Sql.Rank
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import Grizzle.Sql.Ast
import Grizzle.Sql.PlPgSql
import Grizzle.Ddl.Role
import Grizzle.Ddl.Function
import Grizzle.Ddl.Object
import Grizzle.Ddl.Key

%default total

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
-- Grants: by grantee, privilege, target (with its class) and the columns, sorted, so two grants on different columns
-- of one table are two keys and a permutation is one.
grantTarget : GrantObj k -> ObjKey
grantTarget (GrantUsage s _)                = schemaKey s
grantTarget (GrantSelect t _ _)             = typeRelKey t
grantTarget (GrantStagingTableInsert t _ _) = typeRelKey t
grantTarget (GrantInsert _ t _ _)           = typeRelKey t
grantTarget (GrantUpdate _ t _ _)           = typeRelKey t
grantTarget (GrantDelete _ t _)             = typeRelKey t

grantee : GrantObj k -> SqlIdent
grantee (GrantUsage _ r)                = roleIdent r
grantee (GrantSelect _ _ r)             = roleIdent r
grantee (GrantStagingTableInsert _ _ r) = roleIdent r
grantee (GrantInsert _ _ _ r)           = roleIdent r
grantee (GrantUpdate _ _ _ r)           = roleIdent r
grantee (GrantDelete _ _ r)             = roleIdent r

grantPrivCols : GrantObj k -> (String, List SqlIdent)
grantPrivCols (GrantUsage _ _)                 = ("USAGE", [])
grantPrivCols (GrantSelect _ cs _)             = ("SELECT", neToList cs)
grantPrivCols (GrantStagingTableInsert _ cs _) = ("INSERT", neToList cs)
grantPrivCols (GrantInsert _ _ cs _)           = ("INSERT", neToList cs)
grantPrivCols (GrantUpdate _ _ cs _)           = ("UPDATE", neToList cs)
grantPrivCols (GrantDelete _ _ _)              = ("DELETE", [])

classText : ObjClass -> String
classText c = show (cast {to = Nat} (objClassTag c))

grantKey : GrantObj k -> ObjKey
grantKey g =
  let MkObjKey cls target = grantTarget g
      (priv, cols) = grantPrivCols g
   in MkObjKey KeyGrant (identText (grantee g) :: priv :: classText cls :: target ++ sort (map identText cols))
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| A grant's key (Ddl.Key.GrantKey): a column privilege is keyed independently of every other column on its table.
public export
grantKeyOf : GrantObj k -> GrantKey
grantKeyOf (GrantConnect r)                = ConnectKey (catalogName (roleIdent r))
grantKeyOf (GrantUsage s r)                = UsageKey (catalogName (roleIdent r)) (catalogName s)
grantKeyOf (GrantSelect t c r)             = ColumnKey (catalogName (roleIdent r)) PrivSelect (catalogQual t) (catalogName c)
grantKeyOf (GrantStagingTableInsert t c r) = ColumnKey (catalogName (roleIdent r)) PrivInsert (catalogQual t) (catalogName c)
grantKeyOf (GrantInsert _ t c r)           = ColumnKey (catalogName (roleIdent r)) PrivInsert (catalogQual t) (catalogName c)
grantKeyOf (GrantUpdate _ t c r)           = ColumnKey (catalogName (roleIdent r)) PrivUpdate (catalogQual t) (catalogName c)
grantKeyOf (GrantDelete _ t r)             = DeleteKey (catalogName (roleIdent r)) (catalogQual t)
grantKeyOf (GrantLockShare t r)            = LockShareKey (catalogName (roleIdent r)) (catalogQual t)

-- The current database is already present. Only the login must precede its CONNECT.
grantDeps : GrantKey -> List ObjKey
grantDeps (ConnectKey r) = [RoleKey r]
grantDeps (UsageKey r s) = [SchemaKey s, RoleKey r]
grantDeps (ColumnKey r _ t _) = [TypeRelKey t, RoleKey r]
grantDeps (DeleteKey r t) = [TypeRelKey t, RoleKey r]
grantDeps (LockShareKey r t) = [TypeRelKey t, RoleKey r]
grantDeps (PublicRevokeKey _) = []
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

clausesRefs : RlsClauses c -> Acc
clausesRefs (SelectUsing u)        acc = exprRefs u acc
clausesRefs (InsertCheck k)        acc = exprRefs k acc
clausesRefs (UpdateUsingCheck u k) acc = exprRefs u (exprRefs k acc)
clausesRefs (DeleteUsing u)        acc = exprRefs u acc

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
policyTable : RlsPolicyObj -> QualIdent
policyTable (MkRlsPolicyObj _ t _ _ _ _ _) = t

||| An object's identity within PostgreSQL's namespaces.
export
objKey : DbObject lockEv -> ObjKey
objKey (DbSchema s)        = schemaKey s
objKey (DbRole r)          = roleKey r.name
objKey (DbMembership m)    = MkObjKey KeyMembership [identText (roleIdent m.readRole), identText (roleIdent m.login)]
objKey (DbDomain d)        = typeRelKey d.name
objKey (DbComposite c)     = typeRelKey c.name
objKey (DbTable t)         = typeRelKey t.name
objKey (DbForeignKey fk)   = MkObjKey KeyConstraint (qualParts fk.table ++ [identText fk.name])
objKey (DbIndex i)         = MkObjKey KeyIndex [identText i.table.schema, identText i.name]
objKey (DbView v)          = typeRelKey v.name
objKey (DbFunction f)      = fnKey (fnName f)
objKey (DbWriteFunction w) = fnKey (writeSpec w).name
objKey (DbGrant _ g)       = grantKey g
objKey (DbRlsEnable t)     = MkObjKey KeyRlsEnable (qualParts t)
objKey (DbRlsPolicy p@(MkRlsPolicyObj n t _ _ _ _ _)) = MkObjKey KeyPolicy (qualParts t ++ [identText n])
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| An object's identity within PostgreSQL's namespaces.
public export
objKey : DbObject ev -> ObjKey
objKey (DbSchema s)        = schemaKey s
objKey (DbRole r)          = roleKey r.name
objKey (DbMembership m)    = MembershipKey (catalogName (roleIdent m.readRole)) (catalogName (roleIdent m.login))
objKey (DbDomain d)        = typeRelKey d.name
objKey (DbComposite c)     = typeRelKey c.name
objKey (DbTable t)         = typeRelKey t.name
objKey (DbForeignKey fk)   = ConstraintKey (catalogQual fk.table) (catalogName fk.name)
objKey (DbIndex i)         = IndexKey (MkQualCatalog (catalogName i.table.schema) (catalogName i.name))
objKey (DbView v)          = typeRelKey v.name
objKey (DbFunction f)      = fnKey (fnName f)
objKey (DbWriteFunction w) = fnKey (writeSpec w).name
objKey (DbGrant _ g)       = GrantObjKey (grantKeyOf g)
objKey (DbRlsEnable t)     = RlsEnableKey (catalogQual t)
objKey (DbRlsPolicy (MkRlsPolicyObj n t _ _ _ _ _)) = PolicyKey (catalogQual t) (catalogName n)
objKey (DbPublicRevoke _ r) = GrantObjKey (PublicRevokeKey r)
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

-- What each object's CREATE resolves ---------------------------------------------------------------------------------

checkRefs : CheckPred -> Acc
checkRefs (PredCheck e) acc = exprRefs e acc
checkRefs _             acc = acc

columnsRefs : List ColumnObj -> Acc
columnsRefs []                                          acc = acc
columnsRefs (StoredColumn _ t _ Supplied :: cs)         acc = typeRefs t (columnsRefs cs acc)
columnsRefs (StoredColumn _ t _ (GeneratedStored e) :: cs) acc = typeRefs t (exprRefs e (columnsRefs cs acc))
columnsRefs (XactColumn _ _ :: cs)                      acc = columnsRefs cs acc

constraintsRefs : List TableConstraint -> Acc
constraintsRefs []                                acc = acc
constraintsRefs (RowCheck _ e :: cs)              acc = exprRefs e (constraintsRefs cs acc)
constraintsRefs (ColumnCheck _ _ _ p :: cs)   acc = checkRefs p (constraintsRefs cs acc)
constraintsRefs (UniqueKey _ _ :: cs)             acc = constraintsRefs cs acc

indexKeysRefs : List IndexKey -> Acc
indexKeysRefs []                    acc = acc
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
indexKeysRefs (KeyColumn _ _ :: ks) acc = indexKeysRefs ks acc
=======
indexKeysRefs (KeyColumn _ _ _ :: ks) acc = indexKeysRefs ks acc
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
indexKeysRefs (KeyColumn _ _ _ :: ks) acc = indexKeysRefs ks acc
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
indexKeysRefs (KeyColumn _ _ _ :: ks) acc = indexKeysRefs ks acc
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
indexKeysRefs (KeyColumn _ _ _ :: ks) acc = indexKeysRefs ks acc
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
indexKeysRefs (KeyExpr e _ :: ks)   acc = exprRefs e (indexKeysRefs ks acc)

specKeys : IndexSpec -> List IndexKey
specKeys (BtreeIndex _ ks _ _) = neToList ks
specKeys (HashIndex k)         = [k]
specKeys (GistIndex ks _ _)    = neToList ks
specKeys (GinIndex ks _)       = neToList ks

rowsRefs' : IndexRows -> Acc
rowsRefs' AllRows     acc = acc
rowsRefs' (Partial e) acc = exprRefs e acc

paramsRefs : List FnParam -> Acc
paramsRefs []        acc = acc
paramsRefs (p :: ps) acc = typeRefs p.type (paramsRefs ps acc)

fieldsRefs : List CompositeField -> Acc
fieldsRefs []        acc = acc
fieldsRefs (f :: fs) acc = typeRefs f.type (fieldsRefs fs acc)

resultRefs : FnResult -> Acc
resultRefs ResultVoid       acc = acc
resultRefs (ResultType t)   acc = typeRefs t acc
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
resultRefs (ResultSetOf q)  acc = typeRelKey q :: acc
resultRefs (ResultTable fs) acc = fieldsRefs (neToList fs) acc

returnsRefs : FnReturns -> Acc
returnsRefs ReturnsVoid      acc = acc
returnsRefs (Returns t)      acc = typeRefs t acc
returnsRefs (ReturnsSetOf q) acc = typeRelKey q :: acc
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
resultRefs (ResultSetOf q)  acc = OnObject (typeRelKey q) :: acc
resultRefs (ResultTable fs) acc = fieldsRefs (neToList fs) acc

-- A function's answer's types: a write's OUT parameters (its commit mark, its read-backs' arrays), a load apply's table.
returnsRefs : FnReturns -> Acc
returnsRefs (ReturnsOuts os) acc = foldr typeRefs acc (map snd (forget os))
returnsRefs (ReturnsTableOf cs) acc = foldr typeRefs acc (map (.type) (forget cs))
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

-- A SQL body is analyzed at CREATE FUNCTION (check_function_bodies), so its references are dependencies. A declared
-- body is its author's text, which grizzle does not parse: functions come after every type, relation and index by
-- their class's tag, so it may name those; a declared function calling another must name it in Desc (Check.Schema).
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
sourceRefs : FnSource -> Acc
sourceRefs (SqlSource b) acc = sqlBodyRefs b acc
sourceRefs _             acc = acc

securityRefs : FnSecurity -> Acc
securityRefs (DefinerOwnedBy o) acc = roleKey o :: acc
securityRefs Invoker            acc = acc

=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
-- What a function's body reads and calls: every statement it runs (a refusing body's fenced read, its insert and its
-- update included), so every relation, type and installed function its body names is an edge of the one dependency
-- sort (Migrate.Sequence). A declared body is its author's text, which PostgreSQL itself resolves at CREATE; a cursor
-- body names only pg_catalog.
sourceRefs : FnSource n -> Acc
sourceRefs (SqlSource b _) acc = sqlBodyRefs b acc
sourceRefs (RefusingSource _ (Fenced q)) acc = selectRefs q acc
sourceRefs (RefusingSource _ (WriteFenced i q)) acc = insertRefs i (selectRefs q acc)
sourceRefs (RefusingSource _ (Moved u)) acc = updateRefs u acc
sourceRefs (DeclaredBody _ _ _) acc = acc
sourceRefs (CursorSource _ _) acc = acc
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
sourceRefs (MaintainSource stmts) acc = foldr (\(b, _) => sqlBodyRefs b) acc (forget stmts)
sourceRefs (JudgeSource v _ _) acc = selectRefs v acc
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
sourceRefs (MaintainSource m _) acc = foldr (\(b, _, _) => sqlBodyRefs b) acc (forget m.statements)
sourceRefs (JudgeSource v _ _) acc = selectRefs v acc
sourceRefs (RankSource sh f) acc = OnObject (typeRelKey sh.table) :: OnObject (typeRelKey sh.nodes) :: rankCalls f acc
  where
    rankCalls : RankFn -> Acc
    rankCalls (RankApply ins del) a = OnObject (fnKey ins) :: OnObject (fnKey del) :: a
    rankCalls _ a = a
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

securityRefs : FnSecurity -> Acc
securityRefs (DefinerOwnedBy o _) acc = OnObject (roleKey o) :: acc
securityRefs Invoker            acc = acc

-- A barrier view's owner role, which creates it, and the grants its creation relies on.
ownerRefs : ViewOwner s -> List Ref -> List Ref
ownerRefs InstallerOwns acc = acc
ownerRefs GateOwns acc = acc
ownerRefs (PublisherOwns r reach) acc = OnObject (roleKey (roleIdent r)) :: map (OnObject . GrantObjKey . grantKeyOf) reach ++ acc
ownerRefs (ImporterOwns r reach) acc = OnObject (roleKey (roleIdent r)) :: map (OnObject . GrantObjKey . grantKeyOf) reach ++ acc

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
-- A filled table follows every table its fill reads.
fillRefs : TableFill -> List Ref
fillRefs Written = []
fillRefs (FilledBy reads _) = map (OnObject . typeRelKey) reads
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
-- A filled table follows every table its fill reads, and every function its fill's statement calls (a helper its
-- definition's computed head calls: a digest of a text reads the text's UTF-8 bytes).
fillRefs : TableFill -> List Ref
fillRefs Written = []
fillRefs (FilledBy reads s) = map (OnObject . typeRelKey) reads ++ sqlBodyRefs (BodySelect s) []
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

-- What an object's CREATE resolves, objects and extensions: every type it names is walked once, by typeRefs.
objRefs : DbObject ev -> List Ref
objRefs (DbSchema _)        = []
objRefs (DbRole _)          = []
objRefs (DbMembership m)    = [OnObject (roleKey (roleIdent m.readRole)), OnObject (roleKey (roleIdent m.login))]
objRefs (DbDomain d)        = OnObject (schemaKey d.name.schema) :: typeRefs d.base (foldr (\c => checkRefs c.pred) [] d.checks)
objRefs (DbComposite c)     = OnObject (schemaKey c.name.schema) :: fieldsRefs (neToList c.fields) []
objRefs (DbTable t)         =
  OnObject (schemaKey t.name.schema) :: columnsRefs (neToList t.columns) (constraintsRefs t.constraints (fillRefs t.fill))
objRefs (DbForeignKey fk)   = [OnObject (typeRelKey fk.table), OnObject (typeRelKey fk.target)]
objRefs (DbIndex i)         = OnObject (typeRelKey i.table) :: indexKeysRefs (specKeys i.spec) (rowsRefs' i.rows [])
objRefs (DbView v)          = OnObject (schemaKey v.name.schema) :: ownerRefs v.owner (selectRefs v.query [])
objRefs (DbFunction f)      =
  OnObject (schemaKey (fnName f).schema) :: paramsRefs (fnParams f) (resultRefs (fnResult f) (sourceRefs (fnSource f)
    (securityRefs (fnSecurity f) (map (OnObject . roleKey) (fnCallers f)))))
objRefs (DbWriteFunction w) =
  OnObject (schemaKey (writeSpec w).name.schema) :: paramsRefs (toList (writeSpec w).params) (returnsRefs (fnReturns (writeSpec w).body)
    [OnObject (roleKey (writeOwner w)), OnObject (roleKey (writeCaller w))])
objRefs (DbGrant _ g)       = map OnObject (grantDeps (grantKeyOf g))
objRefs (DbRlsEnable t)     = [OnObject (typeRelKey t)]
objRefs (DbRlsPolicy (MkRlsPolicyObj _ t _ _ _ r cl)) = OnObject (typeRelKey t) :: OnObject (roleKey (roleIdent r)) :: clausesRefs cl []
objRefs (DbPublicRevoke _ _) = []

-- What a PL/pgSQL write function's body runs (its gates, split reads, lock statement's key queries, statements,
-- checks and result), every statement walked: PostgreSQL resolves none of it at CREATE (PL/pgSQL plans a statement at
-- its first run), so these are no creation dependencies, but they are what the function's owner must reach.
writeBodyRefs : FnSpec ev -> Acc
writeBodyRefs (MkFnSpec _ _ _ _ _ _ b) acc =
  exprsList b.gates (fillsRefs b.before (locksRefs b.lock.keys (stmtsRefs b.statements (checksRefs b.checks (resultRefs' b.result acc)))))
  where
    exprsList : List (SqlExpr ar NotNull) -> Acc
    exprsList [] a = a
    exprsList (e :: es) a = exprRefs e (exprsList es a)
    fillsRefs : List (SplitFill ev' ar) -> Acc
    fillsRefs [] a = a
    fillsRefs (f :: fs) a = selectRefs f.query (fillsRefs fs a)
    locksRefs : List LockKey -> Acc
    locksRefs [] a = a
    locksRefs (k :: ks) a = selectRefs k.keys (locksRefs ks a)
    -- a check run in the function reads its violation query; a law's judge is called by name over the body's parameters
    checkRefs' : FnCheck ev' ar -> Acc
    checkRefs' (RunCheck c) a = selectRefs c.violation a
    checkRefs' (JudgeCheck _ _ call) a = exprRefs call a
    checksRefs : List (FnCheck ev' ar) -> Acc
    checksRefs [] a = a
    checksRefs (c :: cs) a = checkRefs' c (checksRefs cs a)
    nativesRefs : List (NativeRefusal ev' ar) -> Acc
    nativesRefs [] a = a
    nativesRefs (n :: ns) a = selectRefs n.probe (nativesRefs ns a)
    mutual
      stmtRefs : PlStmt ev' ar -> Acc
      stmtRefs (PlRun body _ _) a = sqlBodyRefs body a
      stmtRefs (PlAssign _ e) a = exprRefs e a
      stmtRefs (PlNative body _ _ rs) a = sqlBodyRefs body (nativesRefs (forget rs) a)
      stmtRefs (PlCheck c) a = checkRefs' (RunCheck c) a
      stmtRefs (PlKeyed body _ _ _ _) a = sqlBodyRefs body a
      stmtRefs (PlFill f) a = selectRefs f.query a
      stmtRefs (PlLoop (h ::: hs) e t) a = stmtRefs h (stmtsRefs hs (exprRefs e.test (stmtsRefs t a)))
      stmtsRefs : List (PlStmt ev' ar) -> Acc
      stmtsRefs [] a = a
      stmtsRefs (x :: xs) a = stmtRefs x (stmtsRefs xs a)
    resultRefs' : PlResult ev' ar -> Acc
    resultRefs' (ReturnsOut bs) a = foldr (\b => selectRefs b.query) a bs
    resultRefs' (ReturnsTable _ q _) a = selectRefs q a

||| The installed functions a generated function's body calls: for a SQL function its source's references (Ddl.Graph's
||| sourceRefs, which CREATE resolves), for a write function every statement its PL/pgSQL body runs. What its owner
||| must hold EXECUTE on, and the internals helpers among them are what the installation must install
||| (Lower.Program's helperObjects).
export
calledFunctions : DbObject ev -> List ObjKey
calledFunctions (DbFunction f) = objectRefs (sourceRefs (fnSource f) [])
calledFunctions (DbWriteFunction w) = objectRefs (writeBodyRefs (writeSpec w) [])
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
calledFunctions _ = []

>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
calledFunctions (DbTable t) = case t.fill of
  FilledBy _ s => objectRefs (sqlBodyRefs (BodySelect s) [])
  Written => []
calledFunctions _ = []

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| The objects that must exist before this one is created: what CREATE resolves at creation time (types, the
||| relations and functions its expressions, view, SQL body, foreign key, index or policy name, roles named as owner,
||| grantee, member or caller). A function calling itself names itself; Ddl.Plan drops such a self-edge.
export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
objDeps : DbObject lockEv -> List ObjKey
objDeps (DbSchema _)        = []
objDeps (DbRole _)          = []
objDeps (DbMembership m)    = [roleKey (roleIdent m.readRole), roleKey (roleIdent m.login)]
objDeps (DbDomain d)        = schemaKey d.name.schema :: typeRefs d.base (foldr (\c => checkRefs c.pred) [] d.checks)
objDeps (DbComposite c)     = schemaKey c.name.schema :: fieldsRefs (neToList c.fields) []
objDeps (DbTable t)         =
  schemaKey t.name.schema :: columnsRefs (neToList t.columns) (constraintsRefs t.constraints [])
objDeps (DbForeignKey fk)   = [typeRelKey fk.table, typeRelKey fk.target]
objDeps (DbIndex i)         = typeRelKey i.table :: indexKeysRefs (specKeys i.spec) (rowsRefs' i.rows [])
objDeps (DbView v)          = schemaKey v.name.schema :: selectRefs v.query []
objDeps (DbFunction f)      =
  schemaKey (fnName f).schema :: paramsRefs (fnParams f) (resultRefs (fnResult f) (sourceRefs (fnSource f)
    (securityRefs (fnSecurity f) (map roleKey (fnCallers f)))))
objDeps (DbWriteFunction w) =
  schemaKey (writeSpec w).name.schema :: paramsRefs (writeSpec w).params (returnsRefs (fnReturns (writeSpec w).body)
    [roleKey (writeOwner w), roleKey (writeCaller w)])
objDeps (DbGrant _ g)       = [grantTarget g, roleKey (grantee g)]
objDeps (DbRlsEnable t)     = [typeRelKey t]
objDeps (DbRlsPolicy (MkRlsPolicyObj _ t _ _ _ r cl)) = typeRelKey t :: roleKey (roleIdent r) :: clausesRefs cl []
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
objDeps : DbObject ev -> List ObjKey
objDeps o = objectRefs (objRefs o)

||| The extensions the types the objects name live in, each once: what a migration installing these objects installs
||| first (Ddl.Alter InstallExtensions).
export
objExtensions : List (DbObject ev) -> List Extension
objExtensions os = nub (concatMap (extensionRefs . objRefs) os)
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
