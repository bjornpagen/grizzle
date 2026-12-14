module Grizzle.Ddl.Graph

-- The DDL object graph: each object's key (Ddl.Key) and the objects its CREATE resolves at creation time (objDeps),
-- which Ddl.Plan orders a fresh install by and Migrate.Graph diffs by.

import Data.List
import Data.List1
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Name
import Grizzle.Sql.Ast
import Grizzle.Sql.PlPgSql
import Grizzle.Ddl.Role
import Grizzle.Ddl.Function
import Grizzle.Ddl.Object
import Grizzle.Ddl.Key

%default total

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

clausesRefs : RlsClauses c -> Acc
clausesRefs (SelectUsing u)        acc = exprRefs u acc
clausesRefs (InsertCheck k)        acc = exprRefs k acc
clausesRefs (UpdateUsingCheck u k) acc = exprRefs u (exprRefs k acc)
clausesRefs (DeleteUsing u)        acc = exprRefs u acc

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
objKey (DbProviderView v)  = typeRelKey v.name
objKey (DbFunction f)      = fnKey (fnName f)
objKey (DbWriteFunction w) = fnKey (writeSpec w).name
objKey (DbGrant _ g)       = grantKey g
objKey (DbRlsEnable t)     = MkObjKey KeyRlsEnable (qualParts t)
objKey (DbRlsPolicy p@(MkRlsPolicyObj n t _ _ _ _ _)) = MkObjKey KeyPolicy (qualParts t ++ [identText n])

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
indexKeysRefs (KeyColumn _ _ :: ks) acc = indexKeysRefs ks acc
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
resultRefs (ResultSetOf q)  acc = typeRelKey q :: acc
resultRefs (ResultTable fs) acc = fieldsRefs (neToList fs) acc

returnsRefs : FnReturns -> Acc
returnsRefs ReturnsVoid      acc = acc
returnsRefs (Returns t)      acc = typeRefs t acc
returnsRefs (ReturnsSetOf q) acc = typeRelKey q :: acc

-- A SQL body is analyzed at CREATE FUNCTION (check_function_bodies), so its references are dependencies. A declared
-- body is its author's text, which grizzle does not parse: functions come after every type, relation and index by
-- their class's tag, so it may name those; a declared function calling another must name it in Desc (Check.Schema).
sourceRefs : FnSource -> Acc
sourceRefs (SqlSource b) acc = sqlBodyRefs b acc
sourceRefs _             acc = acc

securityRefs : FnSecurity -> Acc
securityRefs (DefinerOwnedBy o) acc = roleKey o :: acc
securityRefs Invoker            acc = acc

||| The objects that must exist before this one is created: what CREATE resolves at creation time (types, the
||| relations and functions its expressions, view, SQL body, foreign key, index or policy name, roles named as owner,
||| grantee, member or caller). A function calling itself names itself; Ddl.Plan drops such a self-edge.
export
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
objDeps (DbProviderView v)  = schemaKey v.name.schema :: roleKey (roleIdent v.owner) :: selectRefs v.query []
objDeps (DbFunction f)      =
  schemaKey (fnName f).schema :: paramsRefs (fnParams f) (resultRefs (fnResult f) (sourceRefs (fnSource f)
    (securityRefs (fnSecurity f) (map roleKey (fnCallers f)))))
objDeps (DbWriteFunction w) =
  schemaKey (writeSpec w).name.schema :: paramsRefs (writeSpec w).params (returnsRefs (fnReturns (writeSpec w).body)
    [roleKey (writeOwner w), roleKey (writeCaller w)])
objDeps (DbGrant _ g)       = [grantTarget g, roleKey (grantee g)]
objDeps (DbRlsEnable t)     = [typeRelKey t]
objDeps (DbRlsPolicy (MkRlsPolicyObj _ t _ _ _ r cl)) = typeRelKey t :: roleKey (roleIdent r) :: clausesRefs cl []
