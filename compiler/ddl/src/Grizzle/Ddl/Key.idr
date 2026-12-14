module Grizzle.Ddl.Key

-- Object identity in PostgreSQL's namespaces (ObjKey) and the walker of the SQL AST collecting the keys a statement
-- names. The walker threads an accumulator (each key consed once), so it runs in time linear in the statement.

import Data.List
import Data.List1
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Name
import Grizzle.Sql.Ast
import Grizzle.Ddl.Role

%default total

-- PostgreSQL's namespaces: pg_type and pg_class overlap on tables and views (each has a row type), so domains,
-- composite types, tables and views are one class (a domain or composite named like a table collides); indexes are
-- their own (an index is in pg_class only, named apart from tables by Name). Installed functions are not
-- overloaded (Name spells each once), so a function is keyed by its name. The tags order Ddl.Plan's ready objects.
public export
data ObjClass = KeySchema | KeyRole | KeyMembership | KeyTypeRel | KeyIndex | KeyConstraint | KeyFunction
              | KeyGrant | KeyRlsEnable | KeyPolicy

export
objClassTag : ObjClass -> Bits8
objClassTag KeySchema      = 0
objClassTag KeyRole        = 1
objClassTag KeyMembership  = 2
objClassTag KeyTypeRel     = 3
objClassTag KeyIndex       = 4
objClassTag KeyConstraint  = 5
objClassTag KeyFunction    = 6
objClassTag KeyGrant       = 7
objClassTag KeyRlsEnable   = 8
objClassTag KeyPolicy      = 9

||| An object's identity: its namespace and the identifier texts that name it within it, outermost first.
public export
record ObjKey where
  constructor MkObjKey
  objClass : ObjClass
  parts    : List String

export
Eq ObjKey where
  MkObjKey c1 p1 == MkObjKey c2 p2 = if objClassTag c1 == objClassTag c2 then p1 == p2 else False

export
Ord ObjKey where
  compare (MkObjKey c1 p1) (MkObjKey c2 p2) =
    case compare (objClassTag c1) (objClassTag c2) of
      EQ  => compare p1 p2
      ord => ord

||| A column privilege: one column's SELECT, INSERT or UPDATE (PostgreSQL's attacl bits grizzle grants).
public export
data ColumnPrivilege = PrivSelect | PrivInsert | PrivUpdate

export
privilegeText : ColumnPrivilege -> String
privilegeText PrivSelect = "SELECT"
privilegeText PrivInsert = "INSERT"
privilegeText PrivUpdate = "UPDATE"

||| A grant's identity, typed: CONNECT on this database, USAGE on a schema, DELETE on a table, or one privilege on one
||| column of a table; each with its grantee. There is no table-wide SELECT, INSERT or UPDATE, so no key can stand for one
||| (its REVOKE would cascade over every column grant of the table).
public export
data GrantKey : Type where
  ||| CONNECT on the database the statement runs in: its login, read back only as a login role's name.
  ConnectKey : RoleRef LoginRole -> GrantKey
  ||| USAGE on a schema: grantee, schema.
  UsageKey : (role : String) -> (schema : String) -> GrantKey
  ||| DELETE on a table: grantee, schema, table.
  DeleteKey : (role : String) -> (schema : String) -> (table : String) -> GrantKey
  ||| One privilege on one column: grantee, privilege, schema, table, column.
  ColumnKey : (role : String) -> ColumnPrivilege -> (schema : String) -> (table : String) -> (column : String) -> GrantKey

classTagText : ObjClass -> String
classTagText c = show (cast {to = Nat} (objClassTag c))

||| A grant key's parts: grantee, privilege, its target's class tag, the target's parts, the column.
export
grantKeyParts : GrantKey -> List String
grantKeyParts (ConnectKey r) = [identText (roleIdent r), "CONNECT"]
grantKeyParts (UsageKey r s) = [r, "USAGE", classTagText KeySchema, s]
grantKeyParts (DeleteKey r s t) = [r, "DELETE", classTagText KeyTypeRel, s, t]
grantKeyParts (ColumnKey r p s t c) = [r, privilegeText p, classTagText KeyTypeRel, s, t, c]

||| A grant key read back from its parts strictly: exactly one of the four shapes, its privilege and its target's class
||| as the shape states them, and nothing else (a table-wide SELECT, INSERT or UPDATE key is none of them).
export
readGrantKey : List String -> Lookup GrantKey
readGrantKey ps = case ps of
  [r, "CONNECT"] => case parse RoleSpace r of
    Found (Name.LoginRole root u) => Found (ConnectKey (roleRef (MkRoleObj (spell (Name.LoginRole root u)) Role.LoginRole)))
    _ => Missing
  [r, "USAGE", cls, s] => if cls == classTagText KeySchema then Found (UsageKey r s) else Missing
  [r, "DELETE", cls, s, t] => if cls == classTagText KeyTypeRel then Found (DeleteKey r s t) else Missing
  [r, priv, cls, s, t, c] => case (privOf priv, cls == classTagText KeyTypeRel) of
    (Found p, True) => Found (ColumnKey r p s t c)
    _ => Missing
  _ => Missing
  where
    privOf : String -> Lookup ColumnPrivilege
    privOf "SELECT" = Found PrivSelect
    privOf "INSERT" = Found PrivInsert
    privOf "UPDATE" = Found PrivUpdate
    privOf _ = Missing


export
qualParts : QualIdent -> List String
qualParts q = [identText q.schema, identText q.name]

export
typeRelKey : QualIdent -> ObjKey
typeRelKey q = MkObjKey KeyTypeRel (qualParts q)

export
fnKey : QualIdent -> ObjKey
fnKey q = MkObjKey KeyFunction (qualParts q)

export
roleKey : SqlIdent -> ObjKey
roleKey r = MkObjKey KeyRole [identText r]

export
schemaKey : SqlIdent -> ObjKey
schemaKey s = MkObjKey KeySchema [identText s]

public export
Acc : Type
Acc = List ObjKey -> List ObjKey

-- A named type is a domain, a composite, or a table's or view's row type: one class.
export
typeRefs : SqlType -> Acc
typeRefs (TyNamed q) acc = typeRelKey q :: acc
typeRefs (TyArray t) acc = typeRefs t acc
typeRefs _           acc = acc

litRefs : SqlLit -> Acc
litRefs (LitTyped t _ _)  acc = typeRefs t acc
litRefs (LitEmptyArray t) acc = typeRefs t acc
litRefs _                 acc = acc

-- pg_catalog's functions are PostgreSQL's own; an installed one is an object of the install.
fnRefKeys : FnRef -> Acc
fnRefKeys (Catalog _)   acc = acc
fnRefKeys (Installed q) acc = fnKey q :: acc

rowFnKeys : RowFn -> Acc
rowFnKeys SrfUnnest         acc = acc
rowFnKeys SrfPgSnapshotXip  acc = acc
rowFnKeys (InstalledRows q) acc = fnKey q :: acc

-- The relations, functions and types a statement names; CTE names are local and name nothing. Every recursion is
-- on a direct subterm (a non-empty list is matched, never converted), so it is structural.
mutual
  export
  exprRefs : SqlExpr n -> Acc
  exprRefs (ELit l)                     acc = litRefs l acc
  exprRefs (EParam _)                   acc = acc
  exprRefs (ECol _ _)                   acc = acc
  exprRefs (EUnqualCol _)               acc = acc
  exprRefs (EVar _)                     acc = acc
  exprRefs EDomainValue                 acc = acc
  exprRefs ESessionUser                 acc = acc
  exprRefs (EExcluded _)                acc = acc
  exprRefs (EFieldAccess e _)           acc = exprRefs e acc
  exprRefs (EUnOp _ e)                  acc = exprRefs e acc
  exprRefs (EBinOp _ a b)               acc = exprRefs a (exprRefs b acc)
  exprRefs (ECast e t)                  acc = exprRefs e (typeRefs t acc)
  exprRefs (EFnCall f as)               acc = fnRefKeys f (exprsRefs as acc)
  exprRefs (ESetConfig _ _ e)           acc = exprRefs e acc
  exprRefs (ECurrentSetting _)          acc = acc
  exprRefs (ECurrentSettingMissingOk _) acc = acc
  exprRefs EAggCountStar                acc = acc
  exprRefs (EAggCount _ e)              acc = exprRefs e acc
  exprRefs (EAggGrouped a)              acc = aggRefs a acc
  exprRefs (EAggNullable a)             acc = aggRefs a acc
  exprRefs (ECoalesce a b)              acc = exprRefs a (exprRefs b acc)
  exprRefs (ECase (w ::: ws) e)         acc = whenRefs w (whensRefs ws (exprRefs e acc))
  exprRefs (ECaseSimple x (w ::: ws) e) acc = exprRefs x (whenRefs w (whensRefs ws (exprRefs e acc)))
  exprRefs (EArray t es)                acc = typeRefs t (exprsRefs es acc)
  exprRefs (ERow (e ::: es))            acc = exprRefs e (exprsRefs es acc)
  exprRefs (EArraySubquery q)           acc = selectRefs q acc
  exprRefs (EExists q)                  acc = selectRefs q acc
  exprRefs (ENotExists q)               acc = selectRefs q acc
  exprRefs (EEqAny a b)                 acc = exprRefs a (exprRefs b acc)
  exprRefs (EInList a (b ::: bs))       acc = exprRefs a (exprRefs b (exprsRefs bs acc))
  exprRefs (EBetween a b c)             acc = exprRefs a (exprRefs b (exprRefs c acc))
  exprRefs (EIsNfc e)                   acc = exprRefs e acc
  exprRefs (EWindow _ ps (MkOrderItem e _ ::: os)) acc = exprsRefs ps (exprRefs e (ordersRefs os acc))

  exprsRefs : List (SqlExpr NotNull) -> Acc
  exprsRefs []        acc = acc
  exprsRefs (e :: es) acc = exprRefs e (exprsRefs es acc)

  whenRefs : (SqlExpr NotNull, SqlExpr NotNull) -> Acc
  whenRefs (c, v) acc = exprRefs c (exprRefs v acc)

  whensRefs : List (SqlExpr NotNull, SqlExpr NotNull) -> Acc
  whensRefs []        acc = acc
  whensRefs (w :: ws) acc = whenRefs w (whensRefs ws acc)

  whereRefs : WhereClause -> Acc
  whereRefs NoWhere       acc = acc
  whereRefs (WhereExpr e) acc = exprRefs e acc

  aggRefs : AggCall -> Acc
  aggRefs (AggUnary _ _ a os)      acc = exprRefs a (ordersRefs os acc)
  aggRefs (AggStringCall _ v d os) acc = exprRefs v (exprRefs d (ordersRefs os acc))

  ordersRefs : List OrderItem -> Acc
  ordersRefs []                      acc = acc
  ordersRefs (MkOrderItem e _ :: os) acc = exprRefs e (ordersRefs os acc)

  export
  selectRefs : SelectStmt -> Acc
  selectRefs (MkSelectStmt _ ctes body os NoLimit _ _)       acc = ctesRefs ctes (bodyRefs body (ordersRefs os acc))
  selectRefs (MkSelectStmt _ ctes body os (LimitExpr e) _ _) acc =
    ctesRefs ctes (bodyRefs body (ordersRefs os (exprRefs e acc)))

  ctesRefs : List Cte -> Acc
  ctesRefs []                    acc = acc
  ctesRefs (MkCte _ _ _ b :: cs) acc = sqlBodyRefs b (ctesRefs cs acc)

  export
  sqlBodyRefs : SqlBody -> Acc
  sqlBodyRefs (BodySelect q) acc = selectRefs q acc
  sqlBodyRefs (BodyInsert i) acc = insertRefs i acc
  sqlBodyRefs (BodyUpdate u) acc = updateRefs u acc
  sqlBodyRefs (BodyDelete d) acc = deleteRefs d acc

  bodyRefs : SelectBody -> Acc
  bodyRefs (BodySingle c)              acc = coreRefs c acc
  bodyRefs (BodyUnion _ c (d ::: ds)) acc = coreRefs c (coreRefs d (coresRefs ds acc))

  coresRefs : List SelectCore -> Acc
  coresRefs []        acc = acc
  coresRefs (c :: cs) acc = coreRefs c (coresRefs cs acc)

  coreRefs : SelectCore -> Acc
  coreRefs (MkSelectCore d (i ::: is) from w gs NoHaving) acc =
    distinctRefs d (itemRefs i (itemsRefs is (fromsRefs from (whereRefs w (exprsRefs gs acc)))))
  coreRefs (MkSelectCore d (i ::: is) from w gs (HavingExpr h)) acc =
    distinctRefs d (itemRefs i (itemsRefs is (fromsRefs from (whereRefs w (exprsRefs gs (exprRefs h acc))))))

  distinctRefs : SelectDistinct -> Acc
  distinctRefs (SelectDistinctOn (e ::: es)) acc = exprRefs e (exprsRefs es acc)
  distinctRefs _                             acc = acc

  itemRefs : SelectItem -> Acc
  itemRefs (SelectExpr e _) acc = exprRefs e acc
  itemRefs _                acc = acc

  itemsRefs : List SelectItem -> Acc
  itemsRefs []        acc = acc
  itemsRefs (i :: is) acc = itemRefs i (itemsRefs is acc)

  fromsRefs : List FromItem -> Acc
  fromsRefs []        acc = acc
  fromsRefs (f :: fs) acc = fromRefs f (fromsRefs fs acc)

  fromRefs : FromItem -> Acc
  fromRefs (FromTable t _)                  acc = typeRelKey t :: acc
  fromRefs (FromCte _ _)                    acc = acc
  fromRefs (FromSubquery _ q _)             acc = selectRefs q acc
  fromRefs (FromFn _ f as _ _)              acc = rowFnKeys f (exprsRefs as acc)
  fromRefs (FromValues (r ::: rs) _ _)      acc = rowRefs r (rowsRefs rs acc)
  fromRefs (FromJoin (InnerJoin e) l r)     acc = exprRefs e (fromRefs l (fromRefs r acc))
  fromRefs (FromJoin CrossJoin l r)         acc = fromRefs l (fromRefs r acc)

  rowRefs : List1 (SqlExpr NotNull) -> Acc
  rowRefs (e ::: es) acc = exprRefs e (exprsRefs es acc)

  rowsRefs : List (List1 (SqlExpr NotNull)) -> Acc
  rowsRefs []        acc = acc
  rowsRefs (r :: rs) acc = rowRefs r (rowsRefs rs acc)

  setsRefs : List SetAssign -> Acc
  setsRefs []                      acc = acc
  setsRefs (MkSetAssign _ e :: ss) acc = exprRefs e (setsRefs ss acc)

  returningRefs : ReturningClause -> Acc
  returningRefs NoReturning                   acc = acc
  returningRefs (ReturningItems _ (i ::: is)) acc = itemRefs i (itemsRefs is acc)

  rowsReturningRefs : RowsReturning -> Acc
  rowsReturningRefs NoRowsReturned             acc = acc
  rowsReturningRefs (ReturningRows (i ::: is)) acc = itemRefs i (itemsRefs is acc)

  conflictRefs : OnConflict -> Acc
  conflictRefs (ConflictUpdate _ (MkSetAssign _ e ::: ss) w) acc = exprRefs e (setsRefs ss (whereRefs w acc))
  conflictRefs _                                             acc = acc

  dmlWhereRefs : DmlWhere -> Acc
  dmlWhereRefs (DmlWhereExpr e) acc = exprRefs e acc
  dmlWhereRefs _                acc = acc

  insertRefs : InsertStmt -> Acc
  insertRefs (MkInsertStmt ctes t _ _ (InsertValues (r ::: rs)) oc ret) acc =
    ctesRefs ctes (typeRelKey t :: rowRefs r (rowsRefs rs (conflictRefs oc (rowsReturningRefs ret acc))))
  insertRefs (MkInsertStmt ctes t _ _ (InsertSelect q) oc ret) acc =
    ctesRefs ctes (typeRelKey t :: selectRefs q (conflictRefs oc (rowsReturningRefs ret acc)))

  updateRefs : UpdateStmt -> Acc
  updateRefs (MkUpdateStmt ctes t _ (MkSetAssign _ e ::: ss) from w ret) acc =
    ctesRefs ctes (typeRelKey t :: exprRefs e (setsRefs ss (fromsRefs from (dmlWhereRefs w (returningRefs ret acc)))))

  deleteRefs : DeleteStmt -> Acc
  deleteRefs (MkDeleteStmt ctes t _ us w ret) acc =
    ctesRefs ctes (typeRelKey t :: fromsRefs us (dmlWhereRefs w (rowsReturningRefs ret acc)))

